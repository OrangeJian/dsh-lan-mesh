import test from 'node:test';
import assert from 'node:assert/strict';
import { sessionHandoffPreview } from '../ui/shell/workspace-surfaces.mjs';

test('handoff scopes projects and unfinished tasks to exact local session, preserves history', () => {
  const source = { nodeId: 'local', sessionId: 'old', role: 'leader' };
  const other = { ...source, nodeId: 'peer' };
  const target = { nodeId: 'local', sessionId: 'new' };
  const tasks = ['open', 'doing', 'blocked', 'done'].map(status => ({ status, assignee: source }));
  const human = { nodeId: 'local', sessionId: 'human' };
  const project = { id: 'a', leader: { key: 'local/old' }, members: [human,source,target], tasks: [...tasks,
    { status: 'open', assignee: other }, { status: 'doing', assignee: source, deleted: true }] };
  const rooms = [project, { ...project, id: 'b', members: [human] },
    { ...project, id: 'c', lifecycle: { status: 'archived' } },
    { id: 'd', members: [other], tasks: [] }];
  const copy = structuredClone(rooms);
  const rows = sessionHandoffPreview(rooms, 'local', 'old', 'new');
  assert.deepEqual(rows.map(r => r.id), ['a', 'b']);
  assert.deepEqual(rows[0].tasks, tasks.slice(0, 3));
  assert.ok(rows[0].leader && rows[0].overlap && rows[1].missing);
  assert.deepEqual(sessionHandoffPreview(rooms, 'local', 'old', 'old'), []);
  assert.deepEqual(rooms, copy);
});

import { HandoffPreview } from '../ui/shell/workspace-surfaces.mjs';
test('preview picker restricts target sessions by workspace and node', () => {
  const local = { nodeId: 'local', cwd: '/one' };
  const agents = ['old', 'new', 'human'].map(id => ({ ...local, id }));
  agents.push({ ...local, id: 'other', cwd: '/two' }, { ...local, id: 'remote', nodeId: 'remote' });
  const state = ['old', 'new'];
  const tree = HandoffPreview({
    h: (type, props, ...children) => ({ type, props, children }),
    React: { useState: () => [state.shift(), () => {}] },
    self: local, localAgents: agents, rooms: [],
  });
  const picks = tree.children.filter(item => item?.type === 'label');
  const options = picks.map(label => label.children[1].children.map(option => option.props.value));
  assert.deepEqual(options, [['', 'old', 'new', 'other'], ['', 'new']]);
});

test('handoff requires a fresh preview and uses the server token for confirmation', async () => {
  const state = [], calls = [];
  const agents = ['old','new'].map(id=>({id,nodeId:'local',cwd:'/work'}));
  const rooms = [{id:'a',name:'Alpha',leader:{key:'local/old'},members:[{nodeId:'local',sessionId:'human'},{nodeId:'local',sessionId:'old'}],tasks:[]}];
  const render = () => {
    let pos=0;
    return HandoffPreview({
      h:(type, props, ...children)=>({type,props,children}),
      React:{useState(init){const i=pos++; if(!(i in state))state[i]=init;return [state[i],v=>{state[i]=v;}];}},
      localAgents:agents,self:{nodeId:'local'},rooms,agentsStatus:'ready',
      call:async (method,args)=>{
        calls.push([method,args]);
        if(method==='handoffPreview')return {token:'ticket',rows:sessionHandoffPreview(rooms,'local','old','new'),excerpt:{text:'旧对话摘录',chars:5,skipped:0}};
        return {projects:1,tasks:0,skipped:0};
      },
    });
  };
  const select=(index,value)=>render().children.filter(c=>c?.type==='label')[index].children[1]
    .props.onChange({target:{value}});
  const action=()=>render().children.at(-1).children.find(c=>c?.type==='button');
  select(0,'old');select(1,'new');
  assert.equal(action().children[0],'核对交接范围');
  await action().props.onClick();
  assert.equal(action().children[0],'确认交接并继续任务');
  await action().props.onClick();
  assert.deepEqual(calls,[['handoffPreview',{source:'old',target:'new'}],['handoffConfirm',{token:'ticket'}]]);
  assert.match(JSON.stringify(render()),/已交接 1 个项目/);
});
