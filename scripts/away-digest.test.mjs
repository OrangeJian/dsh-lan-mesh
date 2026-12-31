import test from 'node:test';
import assert from 'node:assert/strict';
import { awayDigestView } from '../ui/models/away-digest.mjs';
import { AwayDigest, loadDigestRooms } from '../ui/shell/away-digest.mjs';

const NOW = Date.parse('2026-12-26T12:00:00+08:00');
const SINCE = NOW - 12 * 3600 * 1000;
const iso = (ms) => new Date(ms).toISOString();
const room = { id: 'r1', name: '需求澄清' };

test('action items ignore age: pending card, pairing, todo, doc conflict', () => {
  const view = awayDigestView({
    since: SINCE,
    rooms: [room],
    draftsByRoom: {
      r1: [
        {
          draftId: 'd1',
          status: 'pending',
          goal: '统一反向通知事件',
          sessionTitle: 'Codex 会话',
          workspace: 'pay-core',
          createdAt: iso(SINCE - 86400000),
        },
        { draftId: 'd2', status: 'shared', goal: '旧卡', createdAt: iso(NOW) },
      ],
    },
    pairing: { pendingIn: [{ nodeId: 'node-b', name: 'Windows 本', requestedAt: iso(SINCE - 3600000) }] },
    todos: [
      {
        key: 'k1',
        roomId: 'r1',
        roomName: '需求澄清',
        id: 't1',
        title: '验收日志整改',
        team: true,
        actions: ['待验收'],
        reason: '',
        time: SINCE - 7200000,
      },
    ],
    documentsByRoom: {
      r1: [
        {
          documentId: 'doc1',
          title: '方案',
          conflictCount: 2,
          updatedAt: iso(SINCE - 1000),
          authorName: '同事',
        },
      ],
    },
  });
  assert.deepEqual(
    view.action.map((item) => item.kind).sort(),
    ['context-card', 'doc-conflict', 'pairing', 'task-action'],
  );
  const card = view.action.find((item) => item.kind === 'context-card');
  assert.match(card.title, /统一反向通知事件/);
  assert.match(card.detail, /Codex 会话/);
  assert.deepEqual(card.target, { tab: 'docs', draftId: 'd1' });
  assert.equal(view.action.find((item) => item.kind === 'pairing').target.view, 'network');
  assert.equal(view.empty, false);
});

test('pending count without draft detail still produces one grouped action item', () => {
  const view = awayDigestView({ since: SINCE, rooms: [room], contextPending: { r1: 3 } });
  assert.equal(view.action.length, 1);
  assert.match(view.action[0].title, /3 张上下文卡/);
});

test('awareness only covers the away window and skips read or own messages', () => {
  const view = awayDigestView({
    since: SINCE,
    selfNodeId: 'me',
    rooms: [room],
    work: [
      { key: 'k2', roomId: 'r1', roomName: '需求澄清', id: 't2', title: '去O迁移', team: false, label: '已完成', owner: '同事', time: NOW - 3600000 },
      { key: 'k3', roomId: 'r1', roomName: '需求澄清', id: 't3', title: '旧任务', team: false, label: '进行中', owner: '同事', time: SINCE - 3600000 },
    ],
    documentsByRoom: {
      r1: [
        { documentId: 'doc2', title: '上下文卡 · 2026-12-26', conflictCount: 0, updatedAt: iso(NOW - 1800000), authorName: '同事' },
        { documentId: 'doc3', title: '旧文档', conflictCount: 0, updatedAt: iso(SINCE - 1800000) },
        { documentId: 'doc4', title: '已归档', conflictCount: 0, updatedAt: iso(NOW), archived: true },
      ],
    },
    messages: [
      { id: 'm1', room: 'r1', from: { nodeId: 'peer', sessionId: 'agent' }, text: '结论已更新', receivedAt: iso(NOW - 600000), attachments: [{ name: '方案.pdf' }] },
      { id: 'm2', room: 'r1', from: { nodeId: 'peer', sessionId: 'human' }, text: '看一下', receivedAt: iso(NOW - 300000) },
      { id: 'm3', room: 'r1', from: { nodeId: 'peer', sessionId: 'human' }, text: '已读的', read: true, receivedAt: iso(NOW - 200000) },
      { id: 'm4', room: 'r1', from: { nodeId: 'me', sessionId: 'human' }, text: '我发的', receivedAt: iso(NOW - 100000) },
      { id: 'm5', room: 'r1', from: { nodeId: 'peer', sessionId: 'human' }, text: '窗口外', receivedAt: iso(SINCE - 100000) },
    ],
  });
  assert.deepEqual(
    view.info.map((item) => item.kind).sort(),
    ['document', 'inbox', 'task-change'],
  );
  assert.deepEqual(view.info.find(item => item.kind === 'document').target,{tab:'docs',documentId:'doc2'});
  const inbox = view.info.find((item) => item.kind === 'inbox');
  assert.match(inbox.title, /2 条未读消息/);
  assert.match(inbox.detail, /方案\.pdf/);
  assert.deepEqual(inbox.target, { tab: 'chat' });
  assert.match(view.info.find((item) => item.kind === 'document').title, /新上下文卡/);
});

test('todo rows are not duplicated as task changes; empty input is empty', () => {
  const row = { key: 'k1', roomId: 'r1', roomName: '需求澄清', id: 't1', title: '验收', team: true, label: '待验收', actions: ['待验收'], time: NOW };
  const view = awayDigestView({ since: SINCE, rooms: [room], work: [row], todos: [row] });
  assert.equal(view.action.length, 1);
  assert.equal(view.info.length, 0);
  assert.equal(awayDigestView().empty, true);
  assert.equal(awayDigestView({ since: SINCE, rooms: [room] }).empty, true);
});

test('component renders groups, empty guidance, and disabled mark-seen reason', () => {
  const h = (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(9) });
  const React = {
    useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
    useEffect: () => {},
  };
  const text = (node) =>
    node === null || node === undefined || node === false
      ? ''
      : typeof node === 'string' || typeof node === 'number'
        ? String(node)
        : (node.children ?? []).map(text).join('');
  const base = {
    h,
    React,
    digestView: awayDigestView,
    rooms: [room],
    work: [],
    todos: [],
    messages: [],
    contextPending: {},
    pairing: { pendingIn: [] },
    selfNodeId: 'me',
    call: async () => ({}),
    onRefresh: () => {},
    onGo: () => {},
    onOpen: () => {},
    onCreate: () => {},
  };
  const empty = AwayDigest(base);
  assert.match(text(empty), /需要我处理/);
  assert.match(text(empty), /只是知会/);
  assert.match(text(empty), /正在读取项目/);
  const markSeen = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'button' && text(node).includes('标记已看')) markSeen.push(node);
    (node.children ?? []).forEach(walk);
  };
  walk(empty);
  assert.equal(markSeen.length, 1);
  assert.equal(markSeen[0].props.disabled, true);
  assert.match(markSeen[0].props.title, /没有新动态/);

  const firstRun = AwayDigest({ ...base, rooms: [] });
  assert.match(text(firstRun), /还没有可汇总的协作/);
  assert.match(text(firstRun), /新建项目/);
});

test('bounded reads expose offline, failed and incomplete projects without dropping good rows', async () => {
  let peak=0, active=0, cards=0;
  const rooms=Array.from({length:20},(_,i)=>({id:'p'+i}));
  const result=await loadDigestRooms(rooms, {p0:1}, async(method,{roomId})=>{
    peak=Math.max(peak,++active);
    await new Promise(resolve=>setImmediate(resolve));
    active--;
    if(method==='contextCardDrafts'){cards++;return {status:'ready',drafts:[]};}
    if(roomId==='p1') throw Error('offline');
    if(roomId==='p2') return {status:'unavailable'};
    return {status:'ready',documents:[{documentId:roomId}],offline:roomId==='p0'};
  });
  assert.equal(peak,4);
  assert.equal(cards,1);
  assert.equal(result.missing.length,3);
  assert.equal(result.documentsByRoom.p0[0].documentId,'p0');
  assert.equal(result.documentsByRoom.p19[0].documentId,'p19');
});

test('twenty rooms survive snapshot ticks, reload on explicit refresh, and block marking stale data', async () => {
  let calls = 0, offline = false, cursor = 0;
  const slots = [];
  const React = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }];
    },
    useEffect(callback, deps) {
      const i = cursor++;
      if (!slots[i] || !deps.every((dep, j) => Object.is(dep, slots[i].deps[j]))) {
        slots[i]?.cleanup?.();
        slots[i] = {deps, cleanup:callback()};
      }
    },
  };
  const h = (type, props, ...children) => ({type, props, children:children.flat()});
  const rooms = Array.from({length:20}, (_,i)=>({id:'r'+i}));
  const call = async (method,{roomId}) => {
    assert.equal(method,'documents');
    calls++;
    return {status:'ready',offline:offline && roomId==='r1',
      documents:[{documentId:roomId, title:roomId, updatedAt:Date.now()}]};
  };
  const render = (tick = 0) => {
    cursor = 0;
    const tree = AwayDigest({h,React,rooms:[...rooms],call,contextPending:{},refreshTick:tick,
      digestView:awayDigestView,onRefresh:async()=>{},selfNodeId:'test'});
    return tree.children[0].children[1].children.map(b=>b.props);
  };
  render();
  await new Promise(resolve=>setImmediate(resolve));
  for (const tick of [1,2,3]) render(tick);
  assert.equal(calls,20);
  const [refresh,mark] = render();
  assert.equal(mark.disabled,false);
  offline = true;
  await refresh.onClick();
  assert.equal(render()[1].disabled,true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls,40);
  assert.equal(render()[1].disabled,true);
});
