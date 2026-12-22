import test from 'node:test';
import assert from 'node:assert/strict';
import { workCenterView } from '../ui/models/work-center.mjs';
import { workSummaries } from '../lib/work-center.mjs';
const room = {
  id: 'r',
  name: 'Workspace',
  leader: { key: 'me/human' },
  isLeader: true,
  members: [{ nodeId: 'me', sessionId: 'human', key: 'me/human' }],
};
const project = {
  id: 'p',
  roomId: 'r',
  generation: 1,
  status: 'pending',
  title: 'Plan',
  ownerKey: 'me/human',
  history: ['private'],
  items: [],
  reviewHash: 'private',
};
const state = { teams: { r: { leaderKey: 'me/human', generation: 1 } }, projects: { p: project }, tasks: {} };
test('summary uses current room authority and omits evidence and owner history', () => {
  const [p] = workSummaries(state, [room], 'me/human');
  assert.equal(p.canManage, true);
  assert.ok(!JSON.stringify(p).includes('private'));
  assert.deepEqual(workSummaries(state, [room], 'other/human'), []);
  assert.deepEqual(workSummaries(state, [{ ...room, members: [] }], 'me/human'), []);
  assert.deepEqual(workSummaries(state, [{ ...room, lifecycle: { status: 'archived' } }], 'me/human'), []);
});
test('actions follow current state, not message read flags; one goal counts once', () => {
  const view = (changes = {}) => workCenterView([room], [{ ...project, canManage: true, ...changes }], 'me');
  assert.deepEqual(view({ read: true }).todos[0].actions, ['待审批']);
  assert.equal(view({ canManage: false }).todos.length, 0);
  const row = view({
    status: 'active',
    items: [
      { title: 'Build', id: 'a', status: 'review', canAcceptItem: true },
      { id: 'b', status: 'waiting', dependsOn: ['a'] },
    ],
  }).todos[0];
  assert.deepEqual(row.actions, ['待验收']);
  assert.deepEqual(row.items[1].waiting, ['Build']);
  assert.equal(view({ status: 'accepted' }).todos.length, 0);
  assert.equal(view({ status: 'archived' }).work.length, 0);
  assert.equal(view({ roomId: 'elsewhere' }).work.length, 0);
});
test('human, agent and other-device tasks stay distinct', () => {
  const tasks = ['me/human', 'me/agent', 'other/human'].map((id) => {
    const [nodeId, sessionId] = id.split('/');
    return { id, title: id, status: 'open', assignee: { nodeId, sessionId } };
  });
  assert.deepEqual(
    workCenterView([{ ...room, tasks }], [], 'me').todos.map((x) => x.id),
    ['me/human'],
  );
});

import { reworkImpact } from '../ui/tasks/room-task-board.mjs';
test('rework preview includes transitive dependents and excludes unrelated work', () => {
  const items = [{ id: 'c', dependsOn: ['b'] }, { id: 'b', dependsOn: ['a'] }, { id: 'a' }, { id: 'd' }];
  assert.match(reworkImpact(items, 'a'), /下游 2 项也要重新执行：c、b。/);
  assert.match(reworkImpact(items, 'd'), /仅此项/);
});
