import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  assertContextCardFits,
  confirmContextCardDraft,
  contextCardTitle,
  normalizeContextCardFields,
  renderContextCard,
  validateContextCardDraft,
  MAX_CARD_RENDER_BYTES,
} from '../lib/context-card.mjs';
import { ContextCardDraftStore } from '../lib/context-card-store.mjs';
import { buildRoomContextPacket } from '../lib/room-context.mjs';
import { hashContent } from '../lib/shared-doc-state.mjs';

const fields = () => ({
  goal: '把订单接口从轮询改成事件推送',
  decisions: ['事件走现有消息总线', '旧轮询保留一个版本'],
  openQuestions: ['断线重连的补发窗口多长？'],
  references: [
    { kind: 'file', label: '订单服务入口', path: 'src/order/service.ts' },
    { kind: 'document', label: '接口说明', documentId: 'doc-aaaaaaaaaaaa', revisionId: 'rev-aaaaaaaaaaaa' },
  ],
});
const draft = (overrides = {}) => ({
  draftId: 'draft-1',
  roomId: 'room-1',
  authorKey: 'node-a/session-1',
  sessionTitle: '订单重构',
  workspace: 'order-service',
  ...fields(),
  status: 'pending',
  createdAt: '2026-12-25T14:00:00.000Z',
  ...overrides,
});

test('normalises a card and renders provenance, markers and references in order', () => {
  const row = draft();
  validateContextCardDraft(row);
  const text = renderContextCard(row, { confirmedBy: '建哥' });
  assert.ok(text.startsWith('> 来源：由本地会话「订单重构 · order-service」的 Agent 整理，经「建哥」确认分享。'));
  assert.ok(text.includes('# 目标\n\n把订单接口从轮询改成事件推送'));
  assert.ok(text.includes(':::context-decision\n事件走现有消息总线\n:::'));
  assert.ok(text.includes(':::context-question\n断线重连的补发窗口多长？\n:::'));
  // Markers precede references so a bounded packet keeps them.
  assert.ok(text.indexOf(':::context-question') < text.indexOf('## 引用'));
  assert.ok(text.includes('- [file] 订单服务入口 · src/order/service.ts'));
  assert.ok(Buffer.byteLength(text) <= MAX_CARD_RENDER_BYTES);
  assert.equal(contextCardTitle(row, row.createdAt), '上下文卡：把订单接口从轮询改成事件推送（2026-12-25）');
});

test('rendered markers are extracted by the room context packet builder', () => {
  const row = draft();
  const content = renderContextCard(row, { confirmedBy: '建哥' });
  // Mirror service.buildRoomContextPacket's marker extraction exactly.
  const marked = (kind) =>
    [...content.matchAll(new RegExp(':::context-' + kind + '\\s*\\n([\\s\\S]*?)\\n:::', 'g'))].map((m, index) => ({
      block: index,
      text: m[1],
    }));
  const packet = buildRoomContextPacket(
    {
      roomId: 'room-1',
      documents: [
        {
          documentId: 'doc-card',
          revisionId: 'rev-card',
          contentHash: hashContent(content),
          title: contextCardTitle(row, row.createdAt),
          content,
          confirmedDecisions: marked('decision'),
          openQuestions: marked('question'),
        },
      ],
    },
    { maxBytes: 16 * 1024 },
  );
  assert.deepEqual(
    packet.confirmedDecisions.map((row2) => row2.text),
    fields().decisions,
  );
  assert.deepEqual(
    packet.openQuestions.map((row2) => row2.text),
    fields().openQuestions,
  );
  assert.equal(packet.truncated, false);
});

test('limits and control characters are rejected, never truncated silently', () => {
  assert.throws(() => normalizeContextCardFields({ goal: '' }), /goal/);
  assert.throws(() => normalizeContextCardFields({ goal: 'x'.repeat(2001) }), /2000/);
  assert.throws(
    () => normalizeContextCardFields({ goal: 'g', decisions: Array.from({ length: 21 }, () => 'd') }),
    /20 items/,
  );
  assert.throws(() => normalizeContextCardFields({ goal: 'g', openQuestions: ['q'.repeat(501)] }), /500/);
  assert.throws(
    () =>
      normalizeContextCardFields({
        goal: 'g',
        references: Array.from({ length: 33 }, (_, i) => ({ kind: 'other', label: `r${i}` })),
      }),
    /32 items/,
  );
  assert.throws(() => normalizeContextCardFields({ goal: 'bad\u0007goal' }), /control/);
  assert.throws(() => normalizeContextCardFields({ goal: 'g', decisions: ['ok\n:::context-decision\nx'] }), /:::/);
  assert.throws(
    () => normalizeContextCardFields({ goal: 'g', references: [{ kind: 'file', label: 'x', path: '/home/me/secret.ts' }] }),
    /relative/,
  );
  assert.throws(
    () => normalizeContextCardFields({ goal: 'g', references: [{ kind: 'file', label: 'x', path: 'C:\\work\\a.ts' }] }),
    /relative/,
  );
  assert.throws(
    () => normalizeContextCardFields({ goal: 'g', references: [{ kind: 'nope', label: 'x' }] }),
    /kind/,
  );
  assert.throws(
    () => normalizeContextCardFields({ goal: 'g', references: [{ kind: 'file', label: 'x', extra: 1 }] }),
    /unknown field/,
  );
  // Render budget: individually-legal fields can still overflow together.
  const big = draft({
    goal: '目'.repeat(2000),
    decisions: Array.from({ length: 20 }, () => '决'.repeat(500)),
    openQuestions: [],
    references: [],
  });
  assert.throws(() => assertContextCardFits(big), /bytes/);
  // Workspace must be a name, not a path.
  assert.throws(() => validateContextCardDraft(draft({ workspace: '/home/me/proj' })), /workspace/);
  assert.throws(() => validateContextCardDraft(draft({ status: 'shared' })), /shared draft/);
});

test('draft store persists strictly, atomically and only locally', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'context-card-'));
  try {
    const path = join(dir, 'context-card-drafts.json');
    const store = new ContextCardDraftStore(path);
    await store.add(draft());
    const rows = await new ContextCardDraftStore(path).list();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, 'pending');
    if (process.platform !== 'win32') assert.equal((await stat(path)).mode & 0o777, 0o600);
    const raw = JSON.parse(await readFile(path, 'utf8'));
    assert.equal(raw.version, 1);
    await assert.rejects(store.add(draft()), /already exists/);
    const discarded = await store.mutate('draft-1', (row) => ({ ...row, status: 'discarded' }));
    assert.equal(discarded.status, 'discarded');
    await assert.rejects(store.mutate('missing', (row) => row), /not found/);
    await assert.rejects(
      store.mutate('draft-1', (row) => ({ ...row, workspace: '/abs/path' })),
      /workspace/,
    );
    // A torn or hand-edited file fails loudly instead of being shared.
    await writeFile(path, JSON.stringify({ version: 1, drafts: [{ draftId: 'x' }] }));
    await assert.rejects(new ContextCardDraftStore(path).list(), /Invalid context card draft store/);
    await writeFile(path, JSON.stringify({ version: 2, drafts: [] }));
    await assert.rejects(new ContextCardDraftStore(path).list(), /Invalid context card draft store/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

const harness = (overrides = {}) => {
  const saved = [];
  const calls = { create: 0, announce: 0 };
  const deps = {
    save: async (row) => saved.push(structuredClone(row)),
    createDocument: async ({ title, content }) => {
      calls.create += 1;
      return { documentId: 'doc-card', revisionId: 'rev-card', contentHash: hashContent(content), title };
    },
    announce: async () => {
      calls.announce += 1;
    },
    ...overrides,
  };
  return { saved, calls, deps };
};

test('confirm creates the document, announces the pin, then marks shared', async () => {
  const { saved, calls, deps } = harness();
  let announced;
  deps.announce = async (pin) => {
    calls.announce += 1;
    announced = pin;
  };
  const result = await confirmContextCardDraft({ draft: draft(), confirmedBy: '建哥', ...deps });
  assert.equal(result.alreadyShared, false);
  assert.equal(result.draft.status, 'shared');
  assert.equal(result.draft.sharedDocumentId, 'doc-card');
  assert.equal(announced.documentId, 'doc-card');
  assert.equal(announced.revisionId, 'rev-card');
  assert.match(announced.contentHash, /^[a-f0-9]{64}$/);
  assert.equal(calls.create, 1);
  assert.equal(calls.announce, 1);
  // The document pin is persisted before the announcement, shared last.
  assert.equal(saved.at(-2).status, 'pending');
  assert.equal(saved.at(-2).sharedDocumentId, 'doc-card');
  assert.equal(saved.at(-1).status, 'shared');
});

test('confirm is idempotent: a shared draft never re-creates or re-announces', async () => {
  const { calls, deps } = harness();
  const shared = draft({
    status: 'shared',
    sharedDocumentId: 'doc-card',
    sharedRevisionId: 'rev-card',
    sharedContentHash: 'a'.repeat(64),
  });
  const result = await confirmContextCardDraft({ draft: shared, confirmedBy: '建哥', ...deps });
  assert.equal(result.alreadyShared, true);
  assert.equal(calls.create, 0);
  assert.equal(calls.announce, 0);
  await assert.rejects(
    confirmContextCardDraft({ draft: draft({ status: 'discarded' }), confirmedBy: '建哥', ...deps }),
    /only a pending/,
  );
});

test('leader offline keeps the draft pending with edits saved for retry', async () => {
  const offline = Object.assign(new Error('Document Leader unavailable; draft retained'), {
    code: 'DOC_LEADER_UNAVAILABLE',
  });
  const { saved, calls, deps } = harness({
    createDocument: async () => {
      calls.create += 1;
      throw offline;
    },
  });
  const edits = { ...fields(), goal: '改过的目标' };
  await assert.rejects(
    confirmContextCardDraft({ draft: draft(), edits, confirmedBy: '建哥', ...deps }),
    (error) => error.code === 'DOC_LEADER_UNAVAILABLE',
  );
  assert.equal(calls.announce, 0);
  // Only the edit was saved; the row is still pending and unshared.
  assert.equal(saved.length, 1);
  assert.equal(saved[0].status, 'pending');
  assert.equal(saved[0].goal, '改过的目标');
  assert.equal(saved[0].sharedDocumentId, undefined);
});

test('announce failure retries only the announcement, never a second document', async () => {
  let announceAttempts = 0;
  const { saved, calls, deps } = harness({
    announce: async () => {
      announceAttempts += 1;
      if (announceAttempts === 1) throw new Error('peer unreachable');
    },
  });
  await assert.rejects(confirmContextCardDraft({ draft: draft(), confirmedBy: '建哥', ...deps }), /unreachable/);
  const pending = saved.at(-1);
  assert.equal(pending.status, 'pending');
  assert.equal(pending.sharedDocumentId, 'doc-card');
  const result = await confirmContextCardDraft({ draft: pending, confirmedBy: '建哥', ...deps });
  assert.equal(result.draft.status, 'shared');
  assert.equal(calls.create, 1);
  assert.equal(announceAttempts, 2);
  // Edits after the document exists are refused instead of diverging.
  await assert.rejects(
    confirmContextCardDraft({
      draft: pending,
      edits: { ...fields(), goal: '另一版' },
      confirmedBy: '建哥',
      ...deps,
    }),
    /already created/,
  );
});

import { MeshNode } from '../lib/service.mjs';

const serviceNode = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'context-card-service-'));
  const node = new MeshNode({
    config: { port: 0, autoWake: false, clusterSecret: '' },
    agents: {
      get: (id) => (id === 'session-1' ? { id, followup: (msg) => node.woken.push(msg) } : undefined),
      list: () => [{ id: 'session-1', cwd: '/home/me/order-service' }],
    },
  });
  node.woken = [];
  node.started = true;
  node.identity = { nodeId: 'node-a', name: 'Local node' };
  node.contextCardDrafts = new ContextCardDraftStore(join(dir, 'context-card-drafts.json'));
  const member = (sessionId, name) => ({
    nodeId: 'node-a',
    sessionId,
    name,
    key: `node-a/${sessionId}`,
  });
  node.roomsDoc.rooms['room-1'] = {
    id: 'room-1',
    name: 'Alpha room',
    leader: member('human', '建哥'),
    members: [member('human', '建哥'), member('session-1', '订单重构')],
    tasks: [],
  };
  t.after(async () => {
    node.closed = true;
    await rm(dir, { recursive: true, force: true });
  });
  return node;
};

test('service: only a local room-member session may submit a draft', async (t) => {
  const node = await serviceNode(t);
  await assert.rejects(
    node.submitContextCardDraft({ roomId: 'room-1', sessionId: 'stranger', ...fields() }),
    (error) => error.code === 'NOT_ROOM_MEMBER',
  );
  await assert.rejects(
    node.submitContextCardDraft({ roomId: 'room-1', sessionId: 'human', ...fields() }),
    (error) => error.code === 'BAD_REQUEST',
  );
  const submitted = await node.submitContextCardDraft({ roomId: 'room-1', sessionId: 'session-1', ...fields() });
  assert.equal(submitted.status, 'pending');
  const listed = await node.listContextCardDrafts({ roomId: 'room-1' });
  assert.equal(listed.drafts.length, 1);
  // Workspace label only; the absolute cwd never reaches the draft.
  assert.equal(listed.drafts[0].workspace, 'order-service');
  assert.ok(!JSON.stringify(listed.drafts[0]).includes('/home/me'));
  assert.equal(listed.localMembers[0].sessionId, 'session-1');
  assert.equal(node.snapshot({ sessionId: 'human' }).contextCards.pendingByRoom['room-1'], 1);
});

test('service: confirm shares via document + pinned announcement, idempotently', async (t) => {
  const node = await serviceNode(t);
  const { draftId } = await node.submitContextCardDraft({ roomId: 'room-1', sessionId: 'session-1', ...fields() });
  const created = [];
  const announced = [];
  node.documentOperation = async (method, request) => {
    created.push({ method, request });
    return { status: 'clean', document: { documentId: 'doc-card', headRevisionId: 'rev-card', roomId: 'room-1' } };
  };
  node.sayInRoom = async (request) => {
    announced.push(request);
    return { delivered: [] };
  };
  // An Agent cannot confirm its own card; only the panel (the person) can.
  await assert.rejects(node.confirmContextCard({ draftId }), (error) => error.code === 'FORBIDDEN');
  const result = await node.confirmContextCard({ draftId, via: 'panel' });
  assert.equal(result.status, 'shared');
  assert.equal(created.length, 1);
  assert.equal(created[0].method, 'createDocument');
  assert.equal(created[0].request.requestId, `context-card:${draftId}`);
  assert.ok(created[0].request.content.includes(':::context-decision'));
  assert.equal(announced.length, 1);
  assert.equal(announced[0].messageId, `context-card-${draftId}`);
  assert.deepEqual(announced[0].contextSelection.selectedDocumentVersions, [
    { documentId: 'doc-card', revisionId: 'rev-card', contentHash: hashContent(created[0].request.content) },
  ]);
  const again = await node.confirmContextCard({ draftId, via: 'panel' });
  assert.equal(again.alreadyShared, true);
  assert.equal(created.length, 1);
  assert.equal(announced.length, 1);
  assert.equal((await node.listContextCardDrafts({ roomId: 'room-1' })).drafts.length, 0);
  await assert.rejects(node.discardContextCard({ draftId, via: 'panel' }), /已经分享/);
});

test('service: leader offline fails clearly and keeps the draft pending', async (t) => {
  const node = await serviceNode(t);
  const { draftId } = await node.submitContextCardDraft({ roomId: 'room-1', sessionId: 'session-1', ...fields() });
  node.documentOperation = async () => {
    throw Object.assign(new Error('Document Leader unavailable; draft retained'), {
      code: 'DOC_LEADER_UNAVAILABLE',
    });
  };
  node.sayInRoom = async () => assert.fail('must not announce');
  await assert.rejects(
    node.confirmContextCard({ draftId, via: 'panel' }),
    (error) => error.code === 'DOC_LEADER_UNAVAILABLE' && /Leader 当前离线/.test(error.message),
  );
  const listed = await node.listContextCardDrafts({ roomId: 'room-1' });
  assert.equal(listed.drafts.length, 1);
  assert.equal(listed.drafts[0].status, 'pending');
  const discarded = await node.discardContextCard({ draftId, via: 'panel' });
  assert.equal(discarded.status, 'discarded');
  assert.equal((await node.listContextCardDrafts({ roomId: 'room-1' })).drafts.length, 0);
});

test('service: requesting a card wakes the local session and tracks waiting', async (t) => {
  const node = await serviceNode(t);
  await assert.rejects(
    node.requestContextCard({ roomId: 'room-1', sessionId: 'session-9', via: 'panel' }),
    (error) => error.code === 'NOT_ROOM_MEMBER',
  );
  const result = await node.requestContextCard({ roomId: 'room-1', sessionId: 'session-1', via: 'panel' });
  assert.equal(result.status, 'requested');
  assert.equal(node.woken.length, 1);
  assert.ok(node.woken[0].content[0].text.includes('lan_mesh_context_card'));
  assert.ok(node.woken[0].content[0].text.includes('room-1'));
  let listed = await node.listContextCardDrafts({ roomId: 'room-1' });
  assert.equal(listed.requests.length, 1);
  // Submitting the draft clears the waiting state.
  await node.submitContextCardDraft({ roomId: 'room-1', sessionId: 'session-1', ...fields() });
  listed = await node.listContextCardDrafts({ roomId: 'room-1' });
  assert.equal(listed.requests.length, 0);
  assert.equal(listed.drafts.length, 1);
});
