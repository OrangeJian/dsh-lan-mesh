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

const MEMBER=(nodeId,sessionId)=>({nodeId,sessionId,key:nodeId+'/'+sessionId,name:nodeId+sessionId});

async function fixture(t,{text='做一个试验',config={}}={}) {
  const root=await mkdtemp(join(tmpdir(),'goal-delivery-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const members=[MEMBER('a','human'),MEMBER('b','agent'),MEMBER('c','agent')];
  const room={id:'room-test',name:'Test',leader:members[0],members,tasks:[]};
  const nodes={};
  for(const id of ['a','b','c']) nodes[id]=new TeamCoordinator({nodeId:id,store:await openTeamStore({directory:join(root,id)}),
    getRoom:()=>room,authorize:()=>true,wake:()=>true,send:(target,request)=>nodes[target].handle(request)});
  const node=new MeshNode({config:{teamEnabled:true,teamPlanScheduling:true,...config}});
  const cards=[];
  Object.assign(node,{started:true,identity:{nodeId:'a'},team:nodes.a,
    sayInRoom:async (request,id)=>{cards.push({id,text:request.text});return {delivered:[]};}});
  node.roomsDoc.rooms[room.id]=room;
  const request={room:room.id,text,messageId:randomUUID(),mentions:[{memberKey:'c/agent'}]};
  await node.startRoomProject(request);
  const projectId=request.messageId;
  const row=()=>roomBoard(nodes.a.store.read(),room,'a/human')[0];
  const act=(action,extra={})=>node.roomProjectAction({...row(),roomId:room.id,projectId,action,...extra});
  async function report(id,summary) {
    const n=nodes[id];
    await n.tick();
    const e=Object.values(n.store.read().workerExecutions).find(x=>x.state==='running');
    assert.ok(e,'no running job on '+id);
    await n.report({executionId:e.descriptor.executionId,actorKey:id+'/agent',result:{status:'succeeded',summary}});
    await n.tick();
  }
  return {node,nodes,room,request,projectId,row,act,report,cards,root,
    advance:()=>node.advanceRoomProjects(),
    project:()=>nodes.a.store.read().projects[projectId],
    item:id=>nodes.a.store.read().projects[projectId].items.find(i=>i.id===id),
    dispatchedTo:workerKey=>Object.values(nodes.a.store.read().executions).filter(e=>e.workerKey===workerKey).length};
}

const DEPS=JSON.stringify({items:[{title:'开发',workerKey:'b/agent'},{title:'验证',workerKey:'c/agent',dependsOn:['1']}]});

test('a dependent item waits until its prerequisite is explicitly accepted',async t=>{
  const f=await fixture(t);
  await f.report('c',DEPS);
  await f.advance();
  assert.equal(f.item('1').status,'active');
  assert.equal(f.item('2').status,'waiting');
  assert.equal(f.dispatchedTo('c/agent'),1,'only the planning job reached c so far');
  await f.report('b','完成开发');
  await f.advance();
  assert.equal(f.item('1').status,'review');
  assert.equal(f.item('2').status,'waiting','a submitted result is not acceptance');
  assert.equal(f.dispatchedTo('c/agent'),1,'the dependent item must not be dispatched yet');
  assert.equal(f.row().items[0].canAcceptItem,true);
  await f.act('acceptItem',{itemId:'1'});
  assert.equal(f.item('1').status,'accepted');
  await f.advance();
  assert.equal(f.item('2').status,'active');
  assert.equal(f.dispatchedTo('c/agent'),2,'the dependent item starts once the prerequisite is accepted');
  await f.report('c','通过验证');
  await f.advance();
  await f.report('c','交付');
  await f.advance();
  assert.equal(f.project().status,'review');
});

test('sending back one item also resets everything that depends on it',async t=>{
  const f=await fixture(t);
  await f.report('c',DEPS);
  await f.advance();
  await f.report('b','完成开发');
  await f.advance();
  await f.act('acceptItem',{itemId:'1'});
  await f.advance();
  await f.report('c','通过验证');
  await f.advance();
  const before=f.item('1').executionId;
  assert.equal(f.item('2').status,'review');
  await f.act('rejectItem',{itemId:'1',reason:'接口签名变了'});
  assert.equal(f.item('1').status,'active','the rejected item is re-dispatched with a new execution');
  assert.equal(f.item('2').status,'waiting','a dependent item loses its evidence when its prerequisite changes');
  assert.notEqual(f.item('1').executionId,before,'the rejected item gets a new execution');
  assert.equal(f.item('1').reason,'接口签名变了');
  await f.advance();
  assert.equal(f.item('2').status,'waiting','the dependent stays gated until the prerequisite is accepted again');
  assert.equal(f.nodes.a.store.read().executions[f.item('2').executionId],undefined,
    'the dependent item is not re-dispatched on its own');
});

test('a partial reject redoes only the named items and keeps the other evidence',async t=>{
  const f=await fixture(t);
  await f.report('c',JSON.stringify({items:[{title:'开发',workerKey:'b/agent'},{title:'验证',workerKey:'c/agent'}]}));
  await f.advance();
  await f.report('b','完成开发');
  await f.report('c','通过验证');
  await f.advance();
  await f.report('c','交付');
  await f.advance();
  assert.equal(f.project().status,'review');
  const kept=f.item('1');
  // A named item that does not exist is refused without touching anything.
  await assert.rejects(f.act('reject',{reason:'x',itemIds:['9']}),e=>e.code==='BAD_REQUEST');
  assert.equal(f.project().status,'review');
  await f.act('reject',{reason:'只重做验证',itemIds:['2']});
  assert.equal(f.item('1').executionId,kept.executionId,'the untouched item keeps its execution');
  assert.equal(f.item('1').status,'review','and keeps its submitted evidence');
  assert.equal(f.item('1').summary,'完成开发');
  assert.notEqual(f.item('2').executionId,kept.executionId);
  assert.equal(f.item('2').status,'active');
  assert.equal(f.project().final,undefined,'the delivery summary must be redone');
  assert.equal(f.project().history.at(-1).itemIds[0],'2');
  assert.equal(f.project().history.at(-1).round,1);
});

test('an invalid dependency graph blocks the plan without dispatching anything',async t=>{
  for (const [label,plan] of [
    ['self reference',JSON.stringify({items:[{title:'开发',workerKey:'b/agent',dependsOn:['1']}]})],
    ['cycle',JSON.stringify({items:[{title:'开发',workerKey:'b/agent',dependsOn:['2']},{title:'验证',workerKey:'c/agent',dependsOn:['1']}]})],
    ['unknown id',JSON.stringify({items:[{title:'开发',workerKey:'b/agent',dependsOn:['9']}]})],
    ['duplicate',JSON.stringify({items:[{title:'开发',workerKey:'b/agent'},{title:'验证',workerKey:'c/agent',dependsOn:['1','1']}]})],
  ]) {
    const f=await fixture(t);
    await f.report('c',plan);
    await f.advance();
    assert.equal(f.project().status,'blocked',label);
    assert.match(f.project().reason,/方案格式或成员无效/,label);
    assert.equal(f.dispatchedTo('b/agent'),0,label+' must not dispatch a subtask');
  }
});

test('a long delivery is split into readable notices instead of one wall',async t=>{
  const f=await fixture(t);
  await f.report('c',JSON.stringify({items:[{title:'开发',workerKey:'b/agent'}]}));
  await f.advance();
  await f.report('b','完成开发');
  await f.advance();
  await f.report('c','结论'.repeat(1500));
  await f.advance();
  assert.equal(f.project().status,'review');
  const parts=f.cards.filter(c=>/（\d+\/\d+）/.test(c.text));
  assert.ok(parts.length>1,'a long result must be segmented');
  assert.match(parts[0].text,/（1\/\d+）/);
  for (const part of parts) assert.ok(Array.from(part.text).length<=1300,'each part stays readable');
});

test('a local Agent needs its own precise admission and is refused by default',async t=>{
  const root=await mkdtemp(join(tmpdir(),'local-worker-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const members=[MEMBER('a','human'),MEMBER('a','agent')];
  const room={id:'room-local',name:'Local',leader:members[0],members,tasks:[]};
  const build=async admission=>new TeamCoordinator({nodeId:'a',store:await openTeamStore({directory:join(root,randomUUID())}),
    getRoom:()=>room,authorize:()=>true,wake:()=>true,send:()=>{throw new Error('no network for a local worker');},
    ...(admission?{localWorkerAdmission:admission}:{})});
  const input={roomId:room.id,actorKey:'a/human',workerKey:'a/agent',title:'本地任务',detail:''};

  const off=await build();
  await off.create({roomId:room.id,actorKey:'a/human'});
  await assert.rejects(off.dispatch(input),e=>e.code==='REMOTE_WORKER_REQUIRED','a local worker is refused unless it is explicitly admitted');

  const refused=await build(async()=>false);
  await refused.create({roomId:room.id,actorKey:'a/human'});
  await assert.rejects(refused.dispatch(input),e=>e.code==='REMOTE_WORKER_REQUIRED');

  const granted=await build(async({workerKey,leaderKey})=>workerKey==='a/agent'&&leaderKey==='a/human');
  await granted.create({roomId:room.id,actorKey:'a/human'});
  const body=await granted.dispatch(input);
  assert.equal(body.workerKey,'a/agent');
  await granted.tick();
  const worker=Object.values(granted.store.read().workerExecutions);
  assert.equal(worker.length,1,'the local worker went through the unchanged worker-side path');
  assert.equal(worker[0].descriptor.executionId,body.executionId);

  // Defense in depth: an in-process loopback cannot widen the admission.
  const guarded=await build(async()=>false);
  await guarded.create({roomId:room.id,actorKey:'a/human'});
  await assert.rejects(guarded.handle({operation:'dispatch',body:{...body,actorKey:'a/human',leaderKey:'a/human',generation:1}}),
    e=>e.code==='FORBIDDEN');
});

test('the candidate report explains online state, load, capability and the exact refusal',async t=>{
  const f=await fixture(t,{config:{teamCapabilities:[{roomId:'room-test',memberKey:'b/agent',capabilities:['java','test']}]}});
  const report=await f.node.roomProjectCandidates({room:'room-test'});
  assert.equal(report.localLeader,true);
  const human=report.candidates.find(r=>r.key==='a/human');
  assert.equal(human.eligible,false);
  assert.equal(human.reason,'HUMAN_SESSION');
  const worker=report.candidates.find(r=>r.key==='b/agent');
  assert.equal(worker.eligible,true);
  assert.deepEqual(worker.capabilities,['java','test']);
  assert.equal(worker.load,0);
  assert.equal(typeof worker.online,'boolean');
  // The eligible members come first, so the picker never buries a usable Agent.
  const firstIneligible=report.candidates.findIndex(r=>!r.eligible);
  assert.ok(report.candidates.slice(0,firstIneligible).every(r=>r.eligible));
  // A refusal names the missing configuration instead of a bare "forbidden".
  for (const row of report.candidates.filter(r=>!r.eligible)) {
    assert.ok(typeof row.reason==='string' && row.reason.length>0);
  }
});
