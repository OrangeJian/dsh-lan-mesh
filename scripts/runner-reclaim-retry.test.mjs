/**
 * Dedicated tests for resuming an explicit reclamation that stopped half-way
 * (a failed release, or a crash between the reserve / release / verify ledger
 * steps). A resume may only finish the remaining steps, must re-prove every
 * bound fact before it removes anything, must be idempotent once verified, and
 * must never delete on a path it cannot prove. Every case uses its own
 * isolated temp source repository, resource root and ledger.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openTeamStore} from '../lib/team-store.mjs';
import {
  executionResourceKey, prepareExecutionWorkspace, reclaimExecutionWorkspace,
  resumeExecutionWorkspaceReclaim,
} from '../lib/runner-resources.mjs';

const git = (cwd, ...args) => execFileSync('git', args, {cwd, encoding: 'utf8', timeout: 15000, windowsHide: true}).trim();
const identity = ['-c', 'user.name=Reclaim Retry Test', '-c', 'user.email=reclaim-retry@example.invalid', '-c', 'commit.gpgsign=false'];
const normalize = value => process.platform === 'win32' ? value.replace(/\\/g, '/').toLowerCase() : value;

const validProvider = ctx => async ({executionId, generation, key, repoId, baseCommit, resultHash}) => {
  assert.equal(executionId, ctx.executionId);
  assert.equal(generation, 1);
  assert.equal(key, ctx.key);
  assert.equal(repoId, ctx.binding.repoId);
  assert.equal(baseCommit, ctx.baseCommit);
  assert.match(resultHash, /^[a-f0-9]{64}$/);
  return {
    quiescence: {stopped: true, source: `local-process-registry:${executionId}`},
    retention: {retained: true, source: `local-immutable-store:${executionId}`, reference: `retained:${resultHash}`, resultHash},
  };
};

async function makeContext(label) {
  const dir = await fs.mkdtemp(join(await fs.realpath(tmpdir()), `r2-retry-${label}-`));
  const repo = join(dir, 'source');
  const resourcesRoot = join(dir, 'resources');
  const hooks = join(dir, 'hooks');
  await Promise.all([
    fs.mkdir(repo, {recursive: true}),
    fs.mkdir(resourcesRoot, {recursive: true}),
    fs.mkdir(hooks, {recursive: true}),
  ]);
  git(repo, 'init', '--quiet');
  await fs.writeFile(join(repo, 'tracked.txt'), 'baseline\n');
  git(repo, 'add', '--', 'tracked.txt');
  git(repo, ...identity, '-c', `core.hooksPath=${hooks}`, 'commit', '--quiet', '-m', 'baseline');
  const baseCommit = git(repo, 'rev-parse', 'HEAD');
  const binding = {repoId: `retry-${label}`, root: repo};
  const ledgerDirectory = join(dir, 'ledger');
  let store = await openTeamStore({directory: ledgerDirectory});
  const executionId = `exec-${label}`;
  const descriptor = {
    roomId: `room-${label}`, taskId: `task-${label}`, executionId, generation: 1,
    leaderKey: 'node-a/leader', actorKey: 'node-a/leader', workerKey: 'node-b/worker',
    title: 'Retry', detail: '',
  };
  await store.transact(state => {
    state.workerExecutions[executionId] = {descriptor, state: 'received', started: false, seq: 1, result: null};
    return {state};
  });
  const key = executionResourceKey(executionId, 1);
  const ctx = {
    dir, repo, resourcesRoot, baseCommit, binding, ledgerDirectory, executionId, key,
    workspace: join(resourcesRoot, key, 'workspace'),
    get store() { return store; },
    options(extra = {}) {
      return {
        store, executionId, generation: 1, binding, baseCommit, resourcesRoot,
        authorize: () => true, evidenceProvider: validProvider(ctx), ...extra,
      };
    },
    async reopen() { store = await openTeamStore({directory: ledgerDirectory}); return store; },
    async complete(state = 'succeeded', result = {status: 'succeeded', summary: 'done'}) {
      await store.transact(s => {
        const e = s.workerExecutions[executionId];
        e.state = state;
        e.started = true;
        e.result = result;
        return {state: s};
      });
    },
    reclaimOf() { return ctx.store.read().workerExecutions[executionId].workspaceResource.reclaim; },
    registered() {
      return git(ctx.repo, 'worktree', 'list', '--porcelain').split('\n')
        .some(line => line.startsWith('worktree ') && normalize(line.slice(9).trim()) === normalize(ctx.workspace));
    },
    async cleanup() {
      for (let attempt = 0; ; attempt++) {
        try { await fs.rm(dir, {recursive: true, force: true}); return; }
        catch (error) {
          if ((error.code !== 'EBUSY' && error.code !== 'EPERM') || attempt >= 5) throw error;
          await new Promise(resolve => setTimeout(resolve, 50));
        }
      }
    },
  };
  await prepareExecutionWorkspace(ctx.options());
  return ctx;
}

async function withContext(label, fn) {
  const ctx = await makeContext(label);
  try {
    await fn(ctx);
  } finally {
    await ctx.cleanup();
  }
}

// Leave a real, bound reservation with the worktree still present.
async function reserveOnly(ctx) {
  let calls = 0;
  await assert.rejects(reclaimExecutionWorkspace(ctx.options({authorize: () => ++calls <= 2})), {code: 'RELEASE_NOT_AUTHORIZED'});
  assert.equal(ctx.reclaimOf().phase, 'reserved');
  return ctx;
}

test('refuses to resume a reclamation that never started', async () => {
  await withContext('notstarted', async ctx => {
    await ctx.complete();
    await assert.rejects(resumeExecutionWorkspaceReclaim(ctx.options()), {code: 'RECLAIM_NOT_STARTED'});
    assert.ok(await fs.realpath(ctx.workspace));
    assert.equal(ctx.registered(), true);
  });
});

test('resumes a reserved-but-unreleased reclamation and removes the workspace once', async () => {
  await withContext('reserved', async ctx => {
    await ctx.complete();
    await reserveOnly(ctx);
    const report = await resumeExecutionWorkspaceReclaim(ctx.options());
    assert.equal(report.reclaimed, true);
    assert.equal(report.status, 'RESUMED');
    assert.equal(report.fromPhase, 'reserved');
    assert.equal(report.toPhase, 'verified');
    assert.equal(ctx.reclaimOf().phase, 'verified');
    assert.equal(ctx.reclaimOf().failureCode, undefined);
    await assert.rejects(fs.realpath(ctx.workspace), {code: 'ENOENT'});
    assert.equal(ctx.registered(), false);
  });
});

test('a released-but-unverified reclamation is only verified, never removed again', async () => {
  await withContext('released', async ctx => {
    await ctx.complete();
    await reclaimExecutionWorkspace(ctx.options());
    // Simulate a crash after the release step was committed but before verify.
    await ctx.store.transact(s => {
      s.workerExecutions[ctx.executionId].workspaceResource.reclaim.phase = 'released';
      return {state: s};
    });
    await ctx.reopen();
    let providerCalls = 0;
    const report = await resumeExecutionWorkspaceReclaim(ctx.options({
      evidenceProvider: async () => { providerCalls++; throw Object.assign(new Error('no proof'), {code: 'QUIESCENCE_UNPROVEN'}); },
    }));
    assert.equal(report.status, 'BACKFILLED');
    assert.equal(report.fromPhase, 'released');
    assert.equal(providerCalls, 0);
    assert.equal(ctx.reclaimOf().phase, 'verified');
    await assert.rejects(fs.realpath(ctx.workspace), {code: 'ENOENT'});
  });
});

test('resuming a verified reclamation is idempotent and mutates nothing', async () => {
  await withContext('idempotent', async ctx => {
    await ctx.complete();
    await reclaimExecutionWorkspace(ctx.options());
    const before = JSON.stringify(ctx.store.read().workerExecutions[ctx.executionId]);
    let providerCalls = 0;
    const report = await resumeExecutionWorkspaceReclaim(ctx.options({
      evidenceProvider: async () => { providerCalls++; throw new Error('must not be asked'); },
    }));
    assert.equal(report.status, 'ALREADY_VERIFIED');
    assert.equal(report.idempotent, true);
    assert.equal(providerCalls, 0);
    assert.equal(JSON.stringify(ctx.store.read().workerExecutions[ctx.executionId]), before);
  });
});

test('a resume without a fresh stop proof keeps the workspace and records the failure', async () => {
  await withContext('unproven', async ctx => {
    await ctx.complete();
    await reserveOnly(ctx);
    const report = await resumeExecutionWorkspaceReclaim(ctx.options({
      evidenceProvider: async ({phase}) => {
        if (phase === 'release') throw Object.assign(new Error('no proof'), {code: 'QUIESCENCE_UNPROVEN'});
        return {
          quiescence: {stopped: true, source: 'local-process-registry'},
          retention: {retained: true, source: 'local-immutable-store', reference: 'retained:x', resultHash: 'x'.repeat(64)},
        };
      },
    })).then(() => null, error => error);
    assert.equal(report.code, 'RELEASE_NOT_AUTHORIZED');
    assert.equal(ctx.reclaimOf().phase, 'reserved');
    assert.equal(ctx.reclaimOf().failureCode, 'RELEASE_NOT_AUTHORIZED');
    assert.ok(await fs.realpath(ctx.workspace));
    assert.equal(ctx.registered(), true);
  });
});

test('a resume after a real release failure succeeds once the cause is gone', async () => {
  await withContext('dirty', async ctx => {
    await ctx.complete();
    await fs.writeFile(join(ctx.workspace, 'untracked.txt'), 'work in progress\n');
    await assert.rejects(reclaimExecutionWorkspace(ctx.options()), {code: 'WORKSPACE_DIRTY'});
    assert.equal(ctx.reclaimOf().phase, 'reserved');
    assert.equal(ctx.reclaimOf().failureCode, 'WORKSPACE_DIRTY');
    // A second plain reclaim must not silently restart the flow.
    await assert.rejects(reclaimExecutionWorkspace(ctx.options()), {code: 'RECLAIM_IN_PROGRESS'});
    await fs.rm(join(ctx.workspace, 'untracked.txt'));
    const report = await resumeExecutionWorkspaceReclaim(ctx.options());
    assert.equal(report.reclaimed, true);
    assert.equal(ctx.reclaimOf().phase, 'verified');
    await assert.rejects(fs.realpath(ctx.workspace), {code: 'ENOENT'});
  });
});

test('a resume refuses a swapped generation, binding or tampered evidence', async () => {
  await withContext('identity', async ctx => {
    await ctx.complete();
    await reserveOnly(ctx);
    await assert.rejects(resumeExecutionWorkspaceReclaim(ctx.options({generation: 2})), {code: 'STALE_EXECUTION'});
    await assert.rejects(resumeExecutionWorkspaceReclaim(ctx.options({binding: {...ctx.binding, repoId: 'other-repo'}})), {code: 'RESOURCE_MISMATCH'});
    await assert.rejects(resumeExecutionWorkspaceReclaim(ctx.options({authorize: () => false})), {code: 'FORBIDDEN'});
    await ctx.store.transact(s => {
      s.workerExecutions[ctx.executionId].workspaceResource.reclaim.evidence.resultHash = 'b'.repeat(64);
      s.workerExecutions[ctx.executionId].workspaceResource.reclaim.evidence.retention.resultHash = 'b'.repeat(64);
      return {state: s};
    });
    await assert.rejects(resumeExecutionWorkspaceReclaim(ctx.options()), {code: 'EVIDENCE_MISMATCH'});
    // Nothing was removed on any refused path.
    assert.ok(await fs.realpath(ctx.workspace));
    assert.equal(ctx.registered(), true);
  });
});

test('a resume refuses a non-terminal execution and keeps the workspace', async () => {
  await withContext('uncertain', async ctx => {
    await ctx.complete('uncertain', {status: 'failed', summary: 'unknown'});
    await assert.rejects(reclaimExecutionWorkspace(ctx.options()), {code: 'NOT_STOPPED'});
    await assert.rejects(resumeExecutionWorkspaceReclaim(ctx.options()), {code: 'RECLAIM_NOT_STARTED'});
    assert.ok(await fs.realpath(ctx.workspace));
    assert.equal(ctx.registered(), true);
  });
});
