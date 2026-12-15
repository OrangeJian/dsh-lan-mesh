import test from 'node:test';
import assert from 'node:assert/strict';
import { roomTaskBoardView } from '../ui/models/room-task-board.mjs';
import { RoomTaskBoard } from '../ui/tasks/room-task-board.mjs';

const room = {
  id: 'app', name: '客户端',
  members: [
    { key:'a/pm', nodeId:'a', sessionId:'pm', name:'小林' },
    { key:'b/qa', nodeId:'b', sessionId:'qa', name:'测试员' },
  ],
  tasks: [],
};
const project = {
  id:'p1', roomId:'app', title:'新版发布', goal:'交付安装包', leaderKey:'a/pm',
  revision:2, status:'review', canManage:true, canClaim:false,
  items:[{ id:'i1', title:'兼容性验证', workerKey:'b/qa', status:'done', summary:'验证通过',
    artifacts:[{ type:'path', value:'logs/qa.txt' }] }],
  summary:'可以交付', history:[{ at:'2026-11-19T10:00:00Z', summary:'首次交付', reason:'缺少报告' }],
  updatedAt:'2026-11-21T10:00:00Z',
};

test('projects require a single matching room and stay distinct from legacy tasks even with the same id', () => {
  const other = { ...project, roomId:'other', title:'私密项目' };
  const current = { ...room, tasks:[{ id:project.id, title:'旧任务', status:'review' }] };
  const result = roomTaskBoardView({ rooms:[current], projects:[other,project] });
  assert.equal(result.counts.all, 2);
  assert.deepEqual(result.rows.map(row => row.title).sort(), ['旧任务','新版发布'].sort());
  assert.equal(new Set(result.rows.map(row => row.key)).size, 2);
  assert.equal(result.counts.review, 1);
  assert.equal(result.counts.unknown, 1);
  for (const rooms of [[], [room,{ id:'other' }], [{ ...room, deleted:true }]]) {
    assert.equal(roomTaskBoardView({ rooms, projects:[project, other] }).counts.all, 0);
  }
});

test('project states project into room lanes without promoting a submitted result to completed', () => {
  const projects = ['pending','claiming','active','planning','blocked','review','accepted','archived','succeeded']
    .map(status => ({ ...project, status, id:status }));
  const { groups } = roomTaskBoardView({ rooms:[room], projects });
  assert.deepEqual(groups.map(group => [group.label, group.rows.map(row => row.project.id)]), [
    ['待确认',['pending']], ['待认领',['claiming']], ['进行中',['active','planning']], ['受阻',['blocked']],
    ['待验收',['review']], ['已完成',['accepted']], ['已归档',['archived']], ['未知状态',['succeeded']],
  ]);
});

test('queries and owner filters find the parent card by child worker, assignment and evidence', () => {
  const input = { rooms:[room], projects:[project, { ...project, id:'other', title:'另一项', items:[] }] };
  const owner = roomTaskBoardView(input).assignees.find(row => row.label.includes('测试员'));
  assert.ok(owner);
  assert.deepEqual(roomTaskBoardView({ ...input, assignee:owner.key }).rows.map(r => r.title), ['新版发布']);
  for (const query of ['兼容性', '测试员', 'qa.txt', '验证通过']) {
    assert.deepEqual(roomTaskBoardView({ ...input, query }).rows.map(r => r.title), ['新版发布']);
  }
});

test('legacy tasks leave the completed lane once the room confirms an archive', () => {
  const current = { ...room, tasks: [
    { id:'live', status:'done' }, { id:'past', status:'done', archivedAt:'2026-11-21T09:00:00Z' },
  ] };
  const result = roomTaskBoardView({ rooms:[current] });
  assert.deepEqual(result.groups.map(g => [g.id, g.rows[0].task.id]), [['done','live'],['archived','past']]);
});

// Run the component without the DSH host, retaining hooks by keyed subtree
// across renders so a changed room, result or revision resets confirmation.
function board(props = {}) {
  const actions = [], hooks = new Map();
  let path, cursor;
  const React = {
    useState(initial) {
      const key = path+'|'+cursor++;
      if (!hooks.has(key)) hooks.set(key, initial);
      return [hooks.get(key), value => hooks.set(key, value)];
    },
    useRef(initial) { return React.useState({ current:initial })[0]; },
  };
  function h(type, attrs, ...children) {
    if (typeof type !== 'function') return { type, props:attrs ?? {}, children:children.flat() };
    const previous = [path,cursor];
    path += '/'+type.name+'|'+attrs?.key;
    cursor = 0;
    const result = type(attrs);
    [path,cursor] = previous;
    return result;
  }
  const settings = { h, React, room, projects:[project], modelOf:roomTaskBoardView,
    onAction:async (...args) => { actions.push(args); }, ...props };
  function render(changes = {}) {
    Object.assign(settings, changes);
    path = settings.room.id;
    cursor = 0;
    return RoomTaskBoard(settings);
  }
  const walk = n => !n || typeof n !== 'object' ? [] : [n,...n.children.flatMap(walk)];
  const text = n => typeof n === 'string' ? n : (n?.children ?? []).map(text).join('');
  const buttons = () => walk(render()).filter(n => n.type === 'button');
  function click(label) {
    const button = buttons().find(n => text(n) === label);
    assert.ok(button && !button.props.disabled, 'action should be available: '+label);
    return button.props.onClick();
  }
  return { render, actions, text, walk, click, buttons, field:() => walk(render()).find(n => n.type === 'textarea') };
}

test('expandable project cards display the work, results, evidence, and reasons without progress buttons', () => {
  const view = board();
  const card = view.walk(view.render()).find(n => n.type === 'details');
  assert.ok(card);
  for (const word of ['新版发布','交付安装包','小林','兼容性验证','测试员','验证通过','logs/qa.txt','可以交付','首次交付','缺少报告']) {
    assert.ok(view.text(card).includes(word), word);
  }
  assert.deepEqual(view.buttons().map(view.text), ['验收通过','退回修改']);
  for (const changes of [
    { projects:[{ ...project, canManage:false }] },
    { projects:[{ ...project, canManage:'true' }] },
    { room:{ ...room, lifecycle:{ status:'archived' } } },
    { projects:[{ ...project, status:'succeeded' }] },
    { projects:[{ ...project, status:'accepted', canArchive:false }] },
    { onAction:undefined },
  ]) {
    assert.deepEqual(board(changes).buttons(), []);
  }
});

test('approval, acceptance and archive require confirming the current revision and use the exact project', async () => {
  for (const [status,button,confirm,action] of [
    ['pending','批准方案','确认批准','approve'], ['review','验收通过','确认验收','accept'], ['accepted','归档','确认归档','archive'],
  ]) {
    const first = { ...project, status };
    const view = board({ projects:[first] });
    view.click(button);
    assert.equal(view.actions.length, 0);
    const next = { ...first, revision:3 };
    view.render({ projects:[next] });
    assert.ok(!view.buttons().map(view.text).includes(confirm));
    view.click(button);
    await view.click(confirm);
    assert.deepEqual(view.actions, [[action,next,{}]]);
  }
});

test('rejection requires a reason, blocks duplicate clicks and keeps the draft after failure', async () => {
  const calls = [];
  let fail;
  const view = board({ onAction:(...args) => {
    calls.push(args);
    return new Promise((resolve, reject) => { fail = reject; });
  } });
  view.click('退回修改');
  view.field().props.onChange({ target:{ value:'  ' } });
  const confirm = () => view.buttons().find(n => view.text(n) === '确认退回');
  assert.equal(confirm().props.disabled, true);
  view.field().props.onChange({ target:{ value:'  缺少安装包  ' } });
  const submit = confirm().props.onClick;
  const pending = submit();
  await submit();
  assert.deepEqual(calls, [['reject', project, { reason:'缺少安装包' }]]);
  assert.ok(view.buttons().every(button => button.props.disabled));
  fail(new Error('版本冲突'));
  await pending;
  assert.ok(view.walk(view.render()).some(n => n.props.role === 'alert' && view.text(n).includes('版本冲突')));
  assert.equal(view.field().props.value.trim(), '缺少安装包');
  assert.equal(confirm().props.disabled, false);
});

test('only unassigned open claims and authorized reports submit a specific item id', async () => {
  const available = { id:'i2', title:'打包', status:'claiming' };
  const open = { ...project, canManage:false, canClaim:true, status:'claiming', items:[available,...project.items] };
  const view = board({ projects:[open] });
  assert.deepEqual(view.buttons().map(view.text), ['认领']);
  view.click('认领');
  await view.click('确认认领');
  assert.deepEqual(view.actions, [['claim',open,{ itemId:'i2' }]]);
  const active = { ...open, status:'active', revision:3, items:[{ ...available, status:'active', workerKey:'b/qa', canReport:true }] };
  view.render({ projects:[active] });
  assert.deepEqual(view.buttons().map(view.text), ['提交成果']);
  view.click('提交成果');
  assert.equal(view.buttons().find(n => view.text(n) === '确认提交').props.disabled, true);
  view.field().props.onChange({ target:{ value:'打包完毕' } });
  await view.click('确认提交');
  assert.deepEqual(view.actions[1], ['report',active,{ itemId:'i2',summary:'打包完毕' }]);
  assert.deepEqual(board({ projects:[{ ...open, canClaim:false }] }).buttons(), []);
});

test('legacy archive is room-scoped, completed-only and opt-in', async () => {
  const legacy = { ...room, tasks:[{ id:'t', status:'done' },{ id:'busy', status:'doing' },{ id:'past', status:'done', archivedAt:'2026-11-20' }] };
  const props = { projects:[], room:legacy, renderTask:row => row.task.id };
  const view = board(props);
  assert.deepEqual(view.buttons(), []);
  view.render({ canArchiveRoom:true });
  assert.deepEqual(view.buttons().map(view.text), ['归档']);
  view.click('归档');
  await view.click('确认归档');
  assert.deepEqual(view.actions, [['archiveRoom',{ id:'t',roomId:'app' },{}]]);
});

test('re-dispatch is limited to explicitly released work', async () => {
  const blocked = { ...project, status:'blocked', canRework:true };
  const view = board({ projects:[blocked] });
  view.click('重新派发');
  await view.click('确认派发');
  assert.deepEqual(view.actions, [['rework', blocked, {}]]);
  view.render({ projects:[{ ...blocked, canRework:false }] });
  assert.deepEqual(view.buttons(), []);
});

test('a review can be found before scrolling past empty lanes, including on a narrow screen', () => {
  const view = board();
  const tree = view.render();
  const lanes = view.walk(tree).find(n => n.props['aria-label'] === '任务状态泳道');
  const headings = view.walk(lanes).filter(n => n.type === 'h2').map(view.text);
  assert.deepEqual(headings, ['待确认 0','待认领 0','进行中 0','受阻 0','待验收 1','已完成 0','已归档 0']);
  const scope = view.walk(tree).find(n => n.props.className === 'lm-taskBoardScope');
  assert.match(view.text(scope), /待验收 1/);
  const status = view.walk(tree).find(n => n.props['aria-label'] === '任务状态');
  status.props.onChange({target:{value:'review'}});
  assert.deepEqual(view.walk(view.render()).filter(n => n.type === 'h2').map(view.text),['待验收 1']);
  view.click('验收通过');
  assert.ok(view.buttons().some(b => b.props.autoFocus && view.text(b) === '确认验收'));
});

test('claim and report controls disappear when another worker takes the last item or privileges change', () => {
  const item = { id:'i', status:'claiming', title:'生成文档', workerKey:'b/qa' };
  const current = { ...project, status:'active', canClaim:true, items:[item] };
  const view = board({ projects:[current] });
  assert.deepEqual(view.buttons(), []);
  view.render({ projects:[{ ...current, items:[{ ...item, canReport:true }] }] });
  view.click('提交成果');
  assert.equal(view.field().props.autoFocus, true);
  view.render({ projects:[current] });
  assert.deepEqual(view.buttons(), []);
  assert.equal(view.field(), undefined);
});
