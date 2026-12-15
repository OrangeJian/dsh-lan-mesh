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

const PLAN=JSON.stringify({items:[{title:'开发',workerKey:'b/agent'},{title:'验证',workerKey:'c/agent'}]});

/**
 * Three coordinators on one room. `control` lets a test revoke authority or drop
 * a member without touching ledger code; `cards` records every room record.
 */
async function fixture(t,{text='做一个试验',notify}={}) {
  const root=await mkdtemp(join(tmpdir(),'goal-recovery-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const members=['a','b','c'].map(nodeId=>({nodeId,sessionId:nodeId==='a'?'human':'agent',key:nodeId+'/'+(nodeId==='a'?'human':'agent'),name:nodeId}));
  const room={id:'room-test',name:'Test',leader:members[0],members,tasks:[]};
  const control={authorize:true,members};
  const nodes={};
  for(const id of ['a','b','c']) nodes[id]=new TeamCoordinator({nodeId:id,store:await openTeamStore({directory:join(root,id)}),
    getRoom:()=>({...room,members:control.members}),
    authorize:()=>control.authorize,
    wake:()=>true,
    send:(target,request)=>nodes[target].handle(request)});
  const node=new MeshNode({config:{teamEnabled:true,teamPlanScheduling:true}});
  const cards=[];
  Object.assign(node,{started:true,identity:{nodeId:'a'},team:nodes.a,
    sayInRoom:async (request,id)=>{
      const verdict=notify?await notify(request,id):{delivered:[]};
      if(verdict.throw) throw Object.assign(new Error(verdict.throw),{code:verdict.code??'SEND_FAILED'});
      cards.push({id,text:request.text});
      return {delivered:verdict.delivered??[]};
    }});
  node.roomsDoc.rooms[room.id]=room;
  const request={room:room.id,text,messageId:randomUUID(),mentions:[{memberKey:'c/agent'}]};
  const project=()=>nodes.a.store.read().projects[request.messageId];
  const row=()=>roomBoard(nodes.a.store.read(),room,'a/human')[0];
  const act=(action,extra={})=>node.roomProjectAction({...row(),roomId:room.id,projectId:request.messageId,action,...extra});
  async function report(id,summary) {
    const n=nodes[id];
    await n.tick();
    const e=Object.values(n.store.read().workerExecutions).find(x=>x.state==='running');
    assert.ok(e,'no running job on '+id);
    await n.report({executionId:e.descriptor.executionId,actorKey:id+'/agent',result:{status:'succeeded',summary}});
    await n.tick();
  }
  return {row,act,report,nodes,node,room,control,cards,request,root,project,
    advance:()=>node.advanceRoomProjects(),
    restart:async()=>{nodes.a.store=await openTeamStore({directory:join(root,'a')});node.team=nodes.a;},
    executions:()=>Object.keys(nodes.a.store.read().executions).length};
}

test('a goal card persisted before a crash is resumed exactly once after restart',async t=>{
  // The send dies mid-flight, exactly like a process that persisted `sending`
  // and never got to record the card. Nothing in this process resumes it.
  let alive=false;
  const f=await fixture(t,{notify:async()=>alive?{delivered:[]}:{throw:'process died mid-send',code:'STORAGE'}});
  const real=f.node.advanceRoomProjects.bind(f.node);
  f.node.advanceRoomProjects=async()=>{};
  await f.node.startRoomProject(f.request);
  f.node.advanceRoomProjects=real;
  assert.equal(f.project().status,'sending');
  assert.equal(f.row(),undefined,'a sending project stays off the board');
  assert.equal(f.cards.length,0,'the goal card was never recorded');
  assert.equal(f.executions(),0,'nothing was dispatched while the project was still sending');
  alive=true;
  await f.restart();
  await f.advance();
  assert.equal(f.project().status,'planning');
  assert.equal(f.cards.filter(c=>c.id===f.request.messageId).length,1);
  await f.advance();
  assert.equal(f.cards.filter(c=>c.id===f.request.messageId).length,1,'a second pass must not record it again');
  assert.equal(f.executions(),1,'resuming dispatches the plan exactly once');
});

test('a goal card that can never be recorded stops with a reason instead of retrying forever',async t=>{
  const f=await fixture(t,{notify:async()=>({throw:'room is gone',code:'ROOM_ARCHIVED'})});
  await f.node.startRoomProject(f.request);
  for(let i=0;i<6;i++) await f.advance();
  assert.equal(f.project().status,'blocked');
  assert.match(f.project().reason,/目标卡片无法写入房间/);
  assert.equal(f.executions(),0,'no subtask may be dispatched for a project that never started');
});

test('concurrent resends of one messageId record the goal card once',async t=>{
  const f=await fixture(t);
  const results=await Promise.all([f.node.startRoomProject(f.request),f.node.startRoomProject(f.request),f.node.startRoomProject(f.request)]);
  assert.equal(f.cards.filter(c=>c.id===f.request.messageId).length,1);
  assert.equal(results.filter(r=>r.pending===true).length,2);
  const again=await f.node.startRoomProject(f.request);
  assert.equal(again.pending,true,'a resend after the project left `sending` is a no-op');
  assert.equal(f.cards.filter(c=>c.id===f.request.messageId).length,1);
});

test('a restarted pending project wakes the goal once and dispatches zero subtasks',async t=>{
  const f=await fixture(t,{text:'先给我方案，做一个试验'});
  await f.node.startRoomProject(f.request);
  await f.report('c',PLAN);
  await f.advance();
  assert.equal(f.row().status,'pending');
  const before=f.executions();
  assert.equal(before,1,'only the planning execution exists while the plan awaits approval');
  await f.restart();
  await f.advance();
  await f.advance();
  assert.equal(f.row().status,'pending');
  assert.equal(f.executions(),before,'a pending plan must never spawn subtasks across a restart');
  assert.equal(f.cards.filter(c=>c.id===f.request.messageId).length,1);
  await f.act('approve');
  assert.ok(f.executions()>before);
});

test('an offline member no longer blocks the notices queued behind it',async t=>{
  const f=await fixture(t);
  await f.node.startRoomProject(f.request);
  await f.report('c',PLAN);
  await f.advance();
  await f.nodes.a.store.transact(state=>{
    state.projects[f.request.messageId].notices=[
      {id:randomUUID(),text:'第一条',attempts:0},
      {id:randomUUID(),text:'第二条',attempts:0},
      {id:randomUUID(),text:'第三条',attempts:0},
    ];
    return {state};
  });
  f.node.sayInRoom=async (request,id)=>{
    f.cards.push({id,text:request.text});
    return {delivered:request.text==='第一条'?[{ok:false,error:'peer offline'}]:[{ok:true}]};
  };
  await f.advance();
  assert.deepEqual(f.cards.map(c=>c.text).filter(t=>t==='第二条'||t==='第三条').sort(),['第二条','第三条'].sort(),
    'notices behind a failing one must still be delivered');
  assert.equal(f.project().notices.length,1);
  assert.equal(f.project().notices[0].text,'第一条');
  assert.equal(f.project().notices[0].attempts,1);
  assert.equal(f.project().notices[0].lastError,'peer offline');
  for(let i=0;i<8;i++) await f.advance();
  assert.equal(f.project().notices.length,0,'an exhausted notice is dropped, not retried forever');
});

test('a revoked authority waits a bounded number of passes, then stops with a reason',async t=>{
  const f=await fixture(t);
  await f.node.startRoomProject(f.request);
  const before=f.executions();
  f.control.authorize=false;
  for(let i=0;i<8;i++) await f.advance();
  assert.equal(f.project().status,'blocked');
  assert.match(f.project().reason,/无法继续推进/);
  assert.equal(f.executions(),before,'a revoked authority must not dispatch anything new');
  assert.equal(f.row().stall.code,'FORBIDDEN','the recorded reason survives the terminal state');
  assert.equal(f.row().stall.attempts,6);
  await assert.rejects(f.act('rework'),/FORBIDDEN/);
});

test('a paused Team waits without burning attempts and resumes when unpaused',async t=>{
  const f=await fixture(t);
  await f.node.startRoomProject(f.request);
  const before=f.executions();
  await f.nodes.a.store.transact(state=>{state.teams[f.room.id].paused=true;return {state};});
  for(let i=0;i<10;i++) await f.advance();
  assert.equal(f.project().status,'planning');
  assert.equal(f.project().stall?.code,'PAUSED');
  assert.equal(f.executions(),before);
  await f.nodes.a.store.transact(state=>{state.teams[f.room.id].paused=false;return {state};});
  await f.advance();
  assert.equal(f.project().stall,undefined,'the stall clears once the Team resumes');
  assert.equal(f.executions(),before,'the plan was already dispatched and is not duplicated');
});

test('an uncertain execution is never silently re-dispatched and cannot be reworked',async t=>{
  const f=await fixture(t);
  await f.node.startRoomProject(f.request);
  await f.report('c',PLAN);
  await f.advance();
  const before=f.executions();
  const running=Object.values(f.nodes.a.store.read().executions).find(e=>e.workerKey==='b/agent');
  await f.nodes.a.command({type:'cancel',roomId:f.room.id,actorKey:'a/human',leaderKey:'a/human',generation:1,
    taskId:running.taskId,executionId:running.executionId});
  await f.advance();
  assert.equal(f.project().status,'blocked');
  assert.match(f.project().reason,/执行状态不确定/);
  assert.equal(f.executions(),before,'an uncertain execution must not be replaced by a new one');
  assert.equal(f.row().canRework,false);
  await assert.rejects(f.act('rework'),/UNRESOLVED_EXECUTION/);
});

test('a failed execution is not re-dispatched until the human asks for a rework',async t=>{
  const f=await fixture(t);
  await f.node.startRoomProject(f.request);
  await f.report('c',PLAN);
  await f.advance();
  await f.nodes.b.tick();
  const running=Object.values(f.nodes.b.store.read().workerExecutions).find(x=>x.state==='running');
  await f.nodes.b.report({executionId:running.descriptor.executionId,actorKey:'b/agent',result:{status:'failed',summary:'构建失败'}});
  await f.nodes.b.tick();
  await f.advance();
  assert.equal(f.project().status,'blocked');
  const before=f.executions();
  await f.advance();await f.advance();
  assert.equal(f.executions(),before,'a failed execution is never retried on its own');
  await f.act('rework');
  assert.ok(f.executions()>before,'an explicit rework mints a new execution');
});

test('a member that left the room stops its item with a reason',async t=>{
  const f=await fixture(t);
  await f.node.startRoomProject(f.request);
  await f.report('c',PLAN);
  await f.advance();
  f.control.members=f.control.members.filter(m=>m.key!=='b/agent');
  await f.advance();
  assert.equal(f.project().status,'blocked');
  assert.match(f.project().reason,/承接人已离开房间/);
});

test('an invalid plan blocks without dispatching and can be safely re-planned',async t=>{
  const f=await fixture(t);
  await f.node.startRoomProject(f.request);
  await f.report('c','这不是 JSON');
  await f.advance();
  assert.equal(f.project().status,'blocked');
  assert.match(f.project().reason,/方案格式或成员无效/);
  assert.equal(f.executions(),1,'an invalid plan must not dispatch any subtask');
  await f.act('rework');
  assert.equal(f.project().status,'planning');
});

test('approval and review still require the pinned fingerprint and unchanged evidence',async t=>{
  const f=await fixture(t,{text:'先给我方案，做一个试验'});
  await f.node.startRoomProject(f.request);
  await f.report('c',PLAN);
  await f.advance();
  await assert.rejects(f.act('approve',{planHash:'0'.repeat(64)}));
  await f.act('approve');
  await f.report('b','完成开发');
  await f.report('c','通过验证');
  await f.advance();
  await f.report('c','交付');
  await f.advance();
  assert.equal(f.row().status,'review');
  await assert.rejects(f.act('accept',{reviewHash:'0'.repeat(64)}));
  // Evidence that changed after the review hash was pinned must refuse the decision.
  await f.nodes.a.store.transact(state=>{
    const p=state.projects[f.request.messageId];
    const e=state.executions[p.items[0].executionId];
    e.result={...e.result,summary:'被篡改的成果'};
    return {state};
  });
  await assert.rejects(f.act('accept'),/RESULT_CHANGED/);
});
