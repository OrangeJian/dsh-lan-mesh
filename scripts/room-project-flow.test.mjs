import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {MeshNode} from '../lib/service.mjs';
import {TeamCoordinator} from '../lib/team-coordinator.mjs';
import {openTeamStore} from '../lib/team-store.mjs';
import {roomBoard} from '../lib/room-projects.mjs';

async function fixture(t,text){
 const root=await mkdtemp(join(tmpdir(),'goal-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const members=['a','b','c'].map(nodeId=>{const sessionId=nodeId==='a'?'human':'agent';return {nodeId,sessionId,key:nodeId+'/'+sessionId,name:nodeId};});
 const room={id:'room-test',name:'Test',leader:members[0],members,tasks:[]};
 const nodes={},messages=[];
 for(const id of ['a','b','c']) nodes[id]=new TeamCoordinator({nodeId:id,store:await openTeamStore({directory:join(root,id)}),getRoom:()=>room,authorize:()=>true,wake:()=>true,send:(target,request)=>nodes[target].handle(request)});
 const node=new MeshNode({config:{teamEnabled:true,teamPlanScheduling:true}});
 Object.assign(node,{started:true,identity:{nodeId:'a'},team:nodes.a,sayInRoom:async r=>{messages.push(r);return {delivered:[]};}});
 node.roomsDoc.rooms[room.id]=room;
 const request={room:room.id,text,messageId:randomUUID(),mentions:[{memberKey:'c/agent'}]};
 await node.startRoomProject(request);
 await node.startRoomProject(request);
 const row=()=>roomBoard(nodes.a.store.read(),room,'a/human')[0];
 const act=(action,extra={})=>node.roomProjectAction({...row(),roomId:room.id,projectId:request.messageId,action,...extra});
 async function report(id,summary){
  const n=nodes[id];await n.tick();
  const e=Object.values(n.store.read().workerExecutions).find(x=>x.state==='running');
  assert.ok(e,'no running job on '+id);
  await n.report({executionId:e.descriptor.executionId,actorKey:id+'/agent',result:{status:'succeeded',summary}});
  await n.tick();
 }
 return {row,act,report,nodes,node,messages,room,advance:()=>node.advanceRoomProjects(),restart:async()=>{nodes.a.store=await openTeamStore({directory:join(root,'a')});}};
}
const plan=JSON.stringify({items:[{title:'开发',workerKey:'b/agent'},{title:'验证',workerKey:'c/agent'}]});
test('goal to approval, execution, consolidated review, rework and archive',async t=>{
 const {row,act,report,nodes,advance,messages,restart,room}=await fixture(t,'先给我方案，做一个试验');
 assert.equal(row().leaderKey,'c/agent');
 await report('c',plan);await advance();await restart();await advance();
 assert.equal(row().status,'pending');
 assert.equal(Object.keys(nodes.a.store.read().tasks).length,1);
 await assert.rejects(act('approve',{planHash:'fake'}));
 await act('approve');
 await assert.rejects(act('approve'));
 for(const round of [1,2]){
  await report('b','完成开发');await report('c','通过验证');await advance();
  await report('c','交付'+round);await advance();
  assert.equal(row().status,'review');assert.equal(row().summary,'交付'+round);
  await assert.rejects(act('accept',{reviewHash:'fake'}));
  if(round===1)await act('reject',{reason:'修改细节'});
 }
 assert.ok(messages.some(m=>m.text.includes('待验收')));
 assert.equal(row().history[0].reason,'修改细节');
 await act('accept');await act('archive');assert.equal(row().status,'archived');
 assert.deepEqual(roomBoard(nodes.a.store.read(),{...room,id:'another'},'a/human'),[]);
});
test('competing claims assign one worker and human can submit remaining work',async t=>{
 const {row,act,report,advance}=await fixture(t,'大家认领');
 await report('c',plan);await advance();
 await report('b','1');await report('c','1');await advance();
 assert.equal(row().items[0].workerKey,'b/agent');
 await assert.rejects(act('claim',{itemId:'1'}));
 await act('claim',{itemId:'2'});await act('report',{itemId:'2',summary:'手工验证'});
 await report('b','交付');await advance();await report('c','汇总');await advance();
 assert.equal(row().status,'review');
});
test('untrusted plan cannot dispatch outside current candidates',async t=>{
 const {row,report,advance}=await fixture(t,'做一个试验');
 await report('c',plan.replace('b/agent','evil/worker'));await advance();
 assert.equal(row().status,'blocked');
});
