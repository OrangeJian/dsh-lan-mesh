/**
 * Host-side wiring for explicit Runner reclamation (R2).
 *
 * The controller is the only place that decides whether a resource bound to an
 * execution may be reclaimed at all:
 *  - it refuses before touching anything when the Host cannot prove that the
 *    execution's process tree exited;
 *  - it retains the workspace for every non-terminal, cancelled or uncertain
 *    execution and waits for a manual reconcile;
 *  - it records a readable Chinese reason for every decision in a local report
 *    file that a panel can show.
 * Nothing here is scheduled and nothing is deleted on an unproven path.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openTeamStore} from '../lib/team-store.mjs';
import {executionResourceKey, prepareExecutionWorkspace} from '../lib/runner-resources.mjs';
import {createHostReclaimController} from '../lib/host-reclaim.mjs';

const NODE = 'node-b';
const HOST_INSTANCE = 'host-runtime-9a1f';
const git = (cwd, ...args) => execFileSync('git', args, {cwd, encoding: 'utf8', timeout: 15000, windowsHide: true}).trim();
const identity = ['-c', 'user.name=Host Reclaim Test', '-c', 'user.email=host-reclaim@example.invalid', '-c', 'commit.gpgsign=false'];
const normalize = value => process.platform === 'win32' ? value.replace(/\\/g, '/').toLowerCase() : value;

const provenSource = () => ({
  instance: {id: HOST_INSTANCE, startedAt: new Date().toISOString()},
  descendantProofAvailable: true,
  // Exactly the fixed attestation shape the adapter binds; no extra keys.
  async readStopProof({executionId, generation, key, resultHash, hostInstanceId}) {
    return {executionId, generation, key, resultHash, hostInstanceId, stopped: true, source: `host:process-tree:${HOST_INSTANCE}`};
  },
});

const unprovenSource = () => ({
  instance: {id: HOST_INSTANCE, startedAt: new Date().toISOString()},
  descendantProofAvailable: false,
  async readStopProof() { throw Object.assign(new Error('DESCENDANTS_UNPROVEN'), {code: 'DESCENDANTS_UNPROVEN'}); },
});

async function makeContext(label) {
  const dir = await fs.mkdtemp(join(await fs.realpath(tmpdir()), `host-reclaim-${label}-`));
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
  const binding = {repoId: `host-${label}`, root: repo};
  const ledgerDirectory = join(dir, 'ledger');
  const store = await openTeamStore({directory: ledgerDirectory});
  const executionId = `exec-${label}`;
  const descriptor = {
    roomId: `room-${label}`, taskId: `task-${label}`, executionId, generation: 1,
    leaderKey: 'node-a/leader', actorKey: 'node-a/leader', workerKey: `${NODE}/worker`,
    title: 'Host reclaim', detail: '',
  };
  await store.transact(state => {
    state.workerExecutions[executionId] = {descriptor, state: 'received', started: false, seq: 1, result: null};
    return {state};
  });
  const key = executionResourceKey(executionId, 1);
  const reportFile = join(dir, 'host-reclaim-report.json');
  const ctx = {
    dir, repo, resourcesRoot, baseCommit, binding, store, executionId, key, reportFile,
    workspace: join(resourcesRoot, key, 'workspace'),
    request(extra = {}) {
      return {executionId, generation: 1, repoRoot: repo, resourcesRoot, ...extra};
    },
    controller(stopProofSource, extra = {}) {
      return createHostReclaimController({
        nodeId: NODE, hostInstanceId: HOST_INSTANCE,
        ledgerFile: join(ledgerDirectory, 'team.json'),
        store, stopProofSource, reportFile,
        authorizeExecution: async () => true,
        ...extra,
      });
    },
    async complete(state = 'succeeded', result = {status: 'succeeded', summary: 'done'}) {
      await store.transact(s => {
        const e = s.workerExecutions[executionId];
        e.state = state;
        e.started = state !== 'received';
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
  await prepareExecutionWorkspace({
    store, executionId, generation: 1, binding, baseCommit, resourcesRoot,
    authorize: () => true,
  });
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

test('without a process-tree exit proof the workspace is kept and the reason is recorded', async () => {
  await withContext('unproven', async ctx => {
    await ctx.complete();
    const report = await ctx.controller(unprovenSource()).reclaim(ctx.request());
    assert.equal(report.reclaimed, false);
    assert.equal(report.retained, true);
    assert.equal(report.code, 'DESCENDANTS_UNPROVEN');
    assert.match(report.reason, /进程树退出证明/);
    assert.ok(await fs.realpath(ctx.workspace));
    assert.equal(ctx.registered(), true);
    assert.equal(ctx.store.read().workerExecutions[ctx.executionId].workspaceResource.reclaim, undefined);

    const stored = JSON.parse(await fs.readFile(ctx.reportFile, 'utf8'));
    const entry = stored.entries[ctx.executionId];
    assert.equal(entry.code, 'DESCENDANTS_UNPROVEN');
    assert.equal(entry.workspaceRetained, true);
    assert.match(entry.reason, /进程树退出证明/);
  });
});

test('a proven stop reclaims the workspace and records the reclaimed decision', async () => {
  await withContext('proven', async ctx => {
    await ctx.complete();
    const controller = ctx.controller(provenSource());
    const report = await controller.reclaim(ctx.request());
    assert.equal(report.reclaimed, true);
    assert.equal(ctx.reclaimOf().phase, 'verified');
    await assert.rejects(fs.realpath(ctx.workspace), {code: 'ENOENT'});
    assert.equal(ctx.registered(), false);

    const stored = JSON.parse(await fs.readFile(ctx.reportFile, 'utf8'));
    assert.equal(stored.entries[ctx.executionId].status, 'RECLAIMED');

    // A second explicit call is refused without touching anything.
    const again = await controller.reclaim(ctx.request());
    assert.equal(again.reclaimed, false);
    assert.equal(again.code, 'RECLAIM_ALREADY_DONE');
    const retry = await controller.retry(ctx.request());
    assert.equal(retry.status, 'ALREADY_VERIFIED');
    assert.equal(retry.idempotent, true);
  });
});

test('cancelled and uncertain executions are retained for a manual reconcile', async () => {
  await withContext('cancelled', async ctx => {
    await ctx.complete('cancelled', null);
    const report = await ctx.controller(provenSource()).reclaim(ctx.request());
    assert.equal(report.reclaimed, false);
    assert.equal(report.retained, true);
    assert.equal(report.code, 'EXECUTION_CANCELLED');
    assert.match(report.reason, /人工/);
    assert.ok(await fs.realpath(ctx.workspace));
    assert.equal(ctx.reclaimOf(), undefined);
  });
  await withContext('uncertain', async ctx => {
    await ctx.complete('uncertain', null);
    const report = await ctx.controller(provenSource()).reclaim(ctx.request());
    assert.equal(report.reclaimed, false);
    assert.equal(report.code, 'EXECUTION_UNCERTAIN');
    assert.match(report.reason, /不确定/);
    assert.ok(await fs.realpath(ctx.workspace));
    assert.equal(ctx.reclaimOf(), undefined);
  });
});

test('a non-terminal execution is never reclaimed', async () => {
  await withContext('running', async ctx => {
    await ctx.complete('running', null);
    const report = await ctx.controller(provenSource()).reclaim(ctx.request());
    assert.equal(report.code, 'EXECUTION_NOT_TERMINAL');
    assert.ok(await fs.realpath(ctx.workspace));
  });
});

test('a failed reclamation is retried only on an explicit request', async () => {
  await withContext('retry', async ctx => {
    await ctx.complete();
    await fs.writeFile(join(ctx.workspace, 'untracked.txt'), 'work in progress\n');
    const controller = ctx.controller(provenSource());
    const failed = await controller.reclaim(ctx.request());
    assert.equal(failed.reclaimed, false);
    assert.equal(failed.code, 'WORKSPACE_DIRTY');
    assert.equal(ctx.reclaimOf().phase, 'reserved');
    assert.ok(await fs.realpath(ctx.workspace));

    await fs.rm(join(ctx.workspace, 'untracked.txt'));
    const retried = await controller.retry(ctx.request());
    assert.equal(retried.reclaimed, true);
    assert.equal(ctx.reclaimOf().phase, 'verified');
    await assert.rejects(fs.realpath(ctx.workspace), {code: 'ENOENT'});
  });
});

test('a retry without a proof backend keeps the reserved record and the workspace', async () => {
  await withContext('retry-unproven', async ctx => {
    await ctx.complete();
    await fs.writeFile(join(ctx.workspace, 'untracked.txt'), 'work in progress\n');
    await ctx.controller(provenSource()).reclaim(ctx.request());
    await fs.rm(join(ctx.workspace, 'untracked.txt'));
    const report = await ctx.controller(unprovenSource()).retry(ctx.request());
    assert.equal(report.reclaimed, false);
    assert.equal(report.code, 'DESCENDANTS_UNPROVEN');
    assert.equal(ctx.reclaimOf().phase, 'reserved');
    assert.ok(await fs.realpath(ctx.workspace));
  });
});

test('a crash after release is backfilled without deleting anything again', async () => {
  await withContext('crash', async ctx => {
    await ctx.complete();
    const controller = ctx.controller(provenSource());
    await controller.reclaim(ctx.request());
    await ctx.store.transact(s => {
      s.workerExecutions[ctx.executionId].workspaceResource.reclaim.phase = 'released';
      return {state: s};
    });
    const report = await controller.reconcile(ctx.request());
    assert.equal(report.status, 'BACKFILLED');
    assert.equal(ctx.reclaimOf().phase, 'verified');
    await assert.rejects(fs.realpath(ctx.workspace), {code: 'ENOENT'});
  });
});

test('a swapped generation, an unknown execution and a mismatched host instance are refused', async () => {
  await withContext('identity', async ctx => {
    await ctx.complete();
    const controller = ctx.controller(provenSource());
    const stale = await controller.reclaim(ctx.request({generation: 2}));
    assert.equal(stale.code, 'STALE_EXECUTION');
    const unknown = await controller.reclaim(ctx.request({executionId: 'exec-missing'}));
    assert.equal(unknown.code, 'EXECUTION_UNKNOWN');
    const mismatched = await ctx.controller(provenSource(), {hostInstanceId: 'host-runtime-other'}).reclaim(ctx.request());
    assert.equal(mismatched.code, 'INSTANCE_MISMATCH');
    assert.ok(await fs.realpath(ctx.workspace));
    assert.equal(ctx.reclaimOf(), undefined);
  });
});

test('the report stays bounded and readable through the controller', async () => {
  await withContext('report', async ctx => {
    await ctx.complete();
    const controller = ctx.controller(unprovenSource());
    await controller.reclaim(ctx.request());
    const report = await controller.readReport();
    assert.equal(report.version, 1);
    assert.equal(report.entries[ctx.executionId].executionId, ctx.executionId);
    assert.equal(typeof report.entries[ctx.executionId].at, 'string');
  });
});
