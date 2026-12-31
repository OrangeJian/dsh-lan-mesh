import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSessionHandoff, handoffText, transferRooms } from '../lib/session-handoff.mjs';
import { createRegistryPanel } from '../lib/agent-registry-panel.mjs';
import { emptyState, createRoom, joinRoom, assignTask, mergeStates } from '../lib/rooms.mjs';
import { meshRootDir, loadRoomState } from '../lib/store.mjs';

async function fixture(t) {
  const prev = process.env.DSH_HOME;
  const cwd = await mkdtemp(join(tmpdir(),'mesh-handoff-'));
  process.env.DSH_HOME = cwd;
  const live = new Map(), calls = [], reads = [], docs = {idempotency:{}};
  const agents = ['old','new'].map(id=>({nodeId:'local',id,cwd,name:id}));
  const target = {id:'new',status:'idle',followup: msg=>calls.push(msg)};
  const state = emptyState();
  const member = sessionId => ({nodeId:'local',sessionId,name:sessionId});
  const project = (name,leader) => {
    const room = createRoom(state,{name,leader:member(leader)},randomUUID);
    joinRoom(state,room.id,member(leader==='human'?'old':'human'));
    const task = () => assignTask(state,room.id,{title:'work',assignee:member('old'),assigner:member(leader)},randomUUID);
    task().status='doing';
    task().status='done';
    return room;
  };
  const a = project('ordinary','human'), b = project('owner','old');
  joinRoom(state,b.id,member('new'));
  const node = {
    nodeId:'local',config:{port:0}, roomsDoc:state,
    catalogueAgents:async()=>({agents}), agents:{get:id=>live.get(id)},
    importAgent:async()=>live.set('new',target),
    sharedDocumentService:async()=>({store:{state:()=>docs}}), syncRooms:async()=>{},
  };
  const registry = createRegistryPanel({node,directory:meshRootDir(0)});
  t.after(async()=>{
    await registry.close();
    if(prev===undefined)delete process.env.DSH_HOME;else process.env.DSH_HOME=prev;
    await rm(cwd,{recursive:true,force:true});
  });
  await registry.command({type:'define',agentId:'builder',name:'Builder'},randomUUID());
  await registry.command({type:'bind',agentId:'builder',sessionId:'old',expectedRevision:1},randomUUID());
  const snapshot = { session:{id:'old',cwd},events:[
    {type:'system/message',data:{content:[{type:'text',text:'private'}]}},
    {type:'user/message',data:{source:{kind:'user'},content:[{type:'text',text:'continue unit test'}]}},
    {type:'assistant/message',data:{message:{content:[{type:'reasoning',text:'private'},{type:'text',text:'done with part one'}]}}},
  ]};
  const api = createSessionHandoff(node,registry,()=>({readSurface:async id=>{reads.push(id);return snapshot;}}));
  return { api,node,registry,a,b,agents,live,calls,reads,docs,snapshot,target };
}

test('one owner confirmation transfers ordinary and leader projects and wakes once after import',async t=>{
  const {api,node,registry,a,b,calls,reads}=await fixture(t);
  const before=structuredClone(node.roomsDoc);
  const plan=await api.preview('old','new');
  assert.deepEqual(reads,['old']);
  assert.match(plan.excerpt.text,/continue unit test/);
  assert.equal(plan.excerpt.skipped,0);
  assert.equal(plan.bind,'builder');
  const result=await api.apply(plan.token);
  assert.deepEqual(result,{projects:2,tasks:2,skipped:0});
  assert.deepEqual(await api.apply(plan.token),result);
  assert.equal(calls.length,1);
  assert.deepEqual(reads,['old']);
  assert.match(calls[0].content[0].text,/continue unit test/);
  assert.match(calls[0].content[0].text,/done with part one/);
  assert.doesNotMatch(calls[0].content[0].text,/private/);
  assert.equal((await registry.list())[0].bindings.length,2);
  const disk=await loadRoomState({port:0});
  assert.doesNotMatch(JSON.stringify(disk),/continue unit test/);
  for (const replica of [disk,mergeStates(before,disk).state,mergeStates(disk,before).state]) {
    assert.equal(replica.rooms[b.id].leader.sessionId,'new');
    assert.equal(replica.rooms[b.id].members.find(m=>m.sessionId==='new').role,'leader');
    for(const id of [a.id,b.id]) {
      const room=replica.rooms[id];
      assert.equal(room.members.filter(m=>m.sessionId==='new').length,1);
      assert.ok(!room.members.some(m=>m.sessionId==='old'));
      assert.equal(room.tasks[0].assignee.sessionId,'new');
      assert.equal(room.tasks[1].assignee.sessionId,'old');
      assert.equal(room.tasks[0].assigner.sessionId,before.rooms[id].tasks[0].assigner.sessionId);
    }
  }
});
test('blocks changed scope, live work, conflicting workspace and forged source snapshot',async t=>{
  const {api,a,agents,live,calls,reads,snapshot}=await fixture(t);
  const {token}=await api.preview('old','new');
  a.tasks[0].status='done';
  await assert.rejects(api.apply(token),/重新核对/);
  live.set('old',{id:'old',status:'running'});
  await assert.rejects(api.preview('old','new'),/空闲/);
  live.clear();
  await assert.rejects(api.preview('old','old'),/不同/);
  const cwd=agents[1].cwd;
  agents[1].cwd='/different';
  await assert.rejects(api.preview('old','new'),/工作目录/);
  agents[1].cwd=cwd;
  snapshot.session.id='another';
  await assert.rejects(api.preview('old','new'),/重新核对/);
  assert.equal(calls.length,0);
});
test('pinned document authority is skipped and failed wake resumes wake-only on retry',async t=>{
  const {api,docs,node,a,b,registry,target,agents}=await fixture(t);
  docs.idempotency['authority:'+b.id]={leaderKey:b.leader.key};
  const plan=await api.preview('old','new');
  assert.match(plan.rows.find(r=>r.id===b.id).reason,/文档/);
  assert.equal(plan.excerpt.skipped,1);
  let wakes=0;
  target.followup=()=>{wakes++;throw Error('host rejected')};
  await assert.rejects(api.apply(plan.token),/host rejected/);
  // Commit point passed: transfer and binding stay, retry only re-wakes.
  assert.equal(node.roomsDoc.rooms[a.id].tasks[0].assignee.sessionId,'new');
  assert.equal((await loadRoomState({port:0})).rooms[b.id].leader.sessionId,'old');
  target.followup=()=>{wakes++;};
  const resumed=createSessionHandoff(node,registry,()=>({readSurface:async()=>snapshotFor(node)}));
  function snapshotFor(){return {session:{id:'old',cwd:agentsCwd},events:[
    {type:'user/message',data:{source:{kind:'user'},content:[{type:'text',text:'continue unit test'}]}}]};}
  const agentsCwd=agents[0].cwd;
  assert.deepEqual(await resumed.apply(plan.token),{projects:1,tasks:1,skipped:1});
  assert.equal(wakes,2);
  assert.equal((await registry.list())[0].bindings.length,2);
});
test('handoff text is bounded and ignores relayed messages and tools',()=>{
  const events=Array.from({length:100},()=>({type:'user/message',data:{source:{kind:'user'},content:[{type:'text',text:'a'.repeat(5000)}]}}));
  events.push({type:'user/message',data:{source:{kind:'agent-message'},content:[{type:'text',text:'secret'}]}});
  events.push({type:'tool/result',data:{content:[{type:'text',text:'secret'}]}});
  const text=handoffText(events);
  assert.ok(text.length<=12000);
  assert.doesNotMatch(text,/secret/);
});

test('context-only continuation does not change assignments, bindings or room storage',async t=>{
  const {api,node,registry,calls}=await fixture(t);
  node.roomsDoc=emptyState();
  const {token,rows,bind}=await api.preview('old','new');
  assert.equal(rows.length,0);
  assert.equal(bind,undefined);
  assert.equal((await api.apply(token)).projects,0);
  assert.equal(calls.length,1);
  assert.equal((await registry.list())[0].bindings.length,1);
  assert.deepEqual(node.roomsDoc,emptyState());
});

test('live unimported running session fails closed, concurrent apply wakes once',async t=>{
  const {api,agents,calls}=await fixture(t);
  agents[0].live=true; agents[0].status='running';
  await assert.rejects(api.preview('old','new'),/空闲/);
  agents[0].status='';
  await assert.rejects(api.preview('old','new'),/空闲/);
  agents[0].status='idle';
  const {token}=await api.preview('old','new');
  const [one,two]=await Promise.all([api.apply(token),api.apply(token)]);
  assert.deepEqual(one,two);
  assert.equal(calls.length,1);
});
test('paused team without live work does not block, active team does',async t=>{
  const {api,node,a}=await fixture(t);
  node.team={store:{read:()=>({teams:{[a.id]:{paused:true}},tasks:{}})}};
  assert.equal((await api.preview('old','new')).rows.find(r=>r.id===a.id).reason,'');
  node.team={store:{read:()=>({teams:{[a.id]:{paused:false}},tasks:{}})}};
  assert.match((await api.preview('old','new')).rows.find(r=>r.id===a.id).reason,/Team/);
});
test('assistant relay is filtered and truncation keeps the tail',()=>{
  const relay={type:'assistant/message',data:{source:{kind:'agent-message',form:'relay'},
    message:{content:[{type:'text',text:'secret'}]}}};
  const long=Array.from({length:4},(_,i)=>({type:'user/message',
    data:{source:{kind:'user'},content:[{type:'text',text:'x'.repeat(3900)+'END'+i}]}}));
  const text=handoffText([...long,relay]);
  assert.doesNotMatch(text,/secret/);
  assert.match(text,/END3/);
  assert.ok(text.length<=12000);
});
test('future peer timestamps are clamped near local time',async t=>{
  const {node,a}=await fixture(t);
  const future=new Date(Date.now()+365*86400000).toISOString();
  node.roomsDoc.rooms[a.id].updatedAt=future;
  node.roomsDoc.rooms[a.id].tasks[0].updatedAt=future;
  const rows=[{id:a.id,reason:'',leader:false,tasks:[{id:node.roomsDoc.rooms[a.id].tasks[0].id,updatedAt:future}]}];
  const out=transferRooms(node.roomsDoc,'local','old',{id:'new',name:'new'},rows);
  const at=Date.parse(out.rooms[a.id].updatedAt);
  assert.ok(at<=Date.now()+10*60*1000+1000, out.rooms[a.id].updatedAt);
});
