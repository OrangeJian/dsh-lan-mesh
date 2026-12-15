/**
 * Wiring regression for the host-side explicit reclamation entry points.
 * The node must expose them, keep failing closed without a process-tree exit
 * proof, and never delete or mutate anything on a refused path.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MeshNode } from '../lib/service.mjs';
import { meshRootDir } from '../lib/store.mjs';

async function withHome(t) {
  const directory = await mkdtemp(join(tmpdir(), 'host-reclaim-service-'));
  const previous = process.env.DSH_HOME;
  process.env.DSH_HOME = directory;
  t.after(async () => {
    if (previous === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previous;
    await rm(directory, { recursive: true, force: true });
  });
  return directory;
}

test('without a started Team every reclamation entry point refuses and keeps resources', async t => {
  await withHome(t);
  const node = new MeshNode({ config: { teamEnabled: false, port: 0 } });
  const request = { executionId: 'exec-1', generation: 1, repoRoot: '/tmp/repo', resourcesRoot: '/tmp/resources' };
  for (const call of [node.reclaimTeamExecutionWorkspace(request), node.retryTeamExecutionWorkspaceReclaim(request), node.reconcileTeamExecutionWorkspace(request)]) {
    const report = await call;
    assert.equal(report.reclaimed, false);
    assert.equal(report.retained, true);
    assert.equal(report.code, 'TEAM_UNAVAILABLE');
    assert.match(report.reason, /Team 未启动/);
  }
  assert.deepEqual(await node.teamReclaimReport(), { version: 1, entries: {} });
});

test('a started Team wires the stop-proof source and refuses an unknown execution', async t => {
  const directory = await withHome(t);
  const node = new MeshNode({ config: { teamEnabled: true, clusterSecret: 'test-secret', trustedPeers: ['remote-node'], teamAuthorizations: [], port: 0, discoveryPort: 0, displayName: 'test', autoWake: false } });
  t.after(async () => { await node.close(); });
  await node.start();
  // No Owner-provided descendant backend: the source cannot prove a stop.
  assert.equal(node.teamStopEvidence.descendantProofAvailable, false);
  const report = await node.reclaimTeamExecutionWorkspace({ executionId: 'exec-unknown', generation: 1, repoRoot: directory, resourcesRoot: join(directory, 'resources') });
  assert.equal(report.reclaimed, false);
  assert.equal(report.retained, true);
  assert.equal(report.code, 'EXECUTION_UNKNOWN');
  assert.match(report.reason, /账本里找不到/);
  const stored = JSON.parse(await readFile(join(meshRootDir(0), 'host-reclaim-report.json'), 'utf8'));
  assert.equal(stored.entries['exec-unknown'].code, 'EXECUTION_UNKNOWN');
  assert.equal(stored.entries['exec-unknown'].workspaceRetained, true);
});

test('an Owner-provided descendant backend is what enables the proof path', async t => {
  await withHome(t);
  const node = new MeshNode({ config: { teamEnabled: true, clusterSecret: 'test-secret', trustedPeers: ['remote-node'], teamAuthorizations: [], port: 0, discoveryPort: 0, displayName: 'test', autoWake: false }, confirmDescendantsStopped: async () => true });
  t.after(async () => { await node.close(); });
  await node.start();
  assert.equal(node.teamStopEvidence.descendantProofAvailable, true);
});
