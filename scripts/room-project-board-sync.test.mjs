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

const PLAN=JSON.stringify({items:[{title:'开发'},{title:'验证'}]});
const MEMBER=(nodeId,sessionId)=>({nodeId,sessionId,key:nodeId+'/'+sessionId,name:nodeId+sessionId});

/** Node `a` is the project Leader; `b` and `c` are remote room members. */
async function fixture(t,{text='大家认领',extraRooms=[]}={}) {
  const root=await mkdtemp(join(tmpdir(),'board-sync-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const members=[MEMBER('a','human'),MEMBER('b','agent'),MEMBER('c','agent')];
  const room={id:'room-test',name:'Test',leader:members[0],members,tasks:[]};
  const rooms={[room.id]:room};
  for (const extra of extraRooms) rooms[extra.id]=extra;
  const nodes={};
  for(const id of ['a','b','c']) nodes[id]=new TeamCoordinator({nodeId:id,store:await openTeamStore({directory:join(root,id)}),
    getRoom:id=>rooms[id],authorize:()=>true,wake:()=>true,
    send:(target,request)=>nodes[target].handle(request)});
  const node=new MeshNode({config:{teamEnabled:true,teamPlanScheduling:true}});
  const cards=[];
  Object.assign(node,{started:true,identity:{nodeId:'a'},team:nodes.a,
    sayInRoom:async (request,id)=>{cards.push({id,text:request.text});return {delivered:[]};}});
  node.roomsDoc.rooms[room.id]=room;
  const request={room:room.id,text,messageId:randomUUID(),mentions:[{memberKey:'c/agent'}]};
  await node.startRoomProject(request);
  async function report(id,summary) {
    const n=nodes[id];
    await n.tick();
    const e=Object.values(n.store.read().workerExecutions).find(x=>x.state==='running');
    assert.ok(e,'no running job on '+id);
    await n.report({executionId:e.descriptor.executionId,actorKey:id+'/agent',result:{status:'succeeded',summary}});
    await n.tick();
  }
  const projectId=request.messageId;
  const body=(actorKey,extra={})=>({roomId:room.id,projectId,actorKey,leaderKey:'a/human',workerKey:actorKey,generation:1,...extra});
  const read=(actorKey,extra={})=>nodes.a.handle({operation:'board-read',body:body(actorKey,extra)});
  const claim=(actorKey,extra)=>nodes.a.handle({operation:'board-claim',body:body(actorKey,extra)});
  return {node,nodes,room,rooms,request,projectId,report,cards,body,read,claim,root,
    advance:()=>node.advanceRoomProjects(),
    project:()=>nodes.a.store.read().projects[projectId],
    row:()=>roomBoard(nodes.a.store.read(),room,'a/human')[0],
    restart:async()=>{nodes.a.store=await openTeamStore({directory:join(root,'a')});node.team=nodes.a;}};
}

/** A member device: the same facade the panel calls, on a node that is not the Leader. */
function memberNode(f,nodeId) {
  const node=new MeshNode({config:{teamEnabled:true,teamPlanScheduling:true}});
  Object.assign(node,{started:true,identity:{nodeId},team:f.nodes[nodeId],sayInRoom:async()=>({delivered:[]})});
  node.roomsDoc.rooms[f.room.id]=f.room;
  return node;
}

/** Drive a volunteer project to the point where items are open for claiming. */
async function claiming(t,options) {
  const f=await fixture(t,options);
  await f.report('c',PLAN);
  await f.advance();
  assert.equal(f.project().status,'claiming');
  return f;
}

test('the board a member device renders carries the items it must be able to claim',async t=>{
  const f=await claiming(t);
  const member=memberNode(f,'b');
  const board=await member.roomProjectBoard({room:'room-test',sessionId:'agent'});
  assert.equal(board.projects.length,1);
  const project=board.projects[0];
  assert.equal(project.id,f.projectId);
  // An index without items would render an empty board with nothing to claim.
  assert.deepEqual(project.items.map(i=>[i.id,i.title,i.canClaim]),[['1','开发',true],['2','验证',true]]);
  // The claim travels through the same facade and lands on the Leader ledger.
  const claimed=await member.roomProjectClaim({room:'room-test',sessionId:'agent',projectId:project.id,
    itemId:'1',generation:project.generation,revision:project.revision});
  assert.equal(claimed.workerKey,'b/agent');
  assert.equal(f.project().items.find(i=>i.id==='1').workerKey,'b/agent');
});

test('a remote board explains a waiting item by naming its prerequisite',async t=>{
  const f=await fixture(t);
  await f.report('c',JSON.stringify({items:[{title:'开发'},{title:'验证',dependsOn:['1']}]}));
  await f.advance();
  const board=await memberNode(f,'b').roomProjectBoard({room:'room-test',sessionId:'agent'});
  const project=board.projects[0];
  assert.deepEqual(project.items.map(i=>i.dependsOn),[[],['1']]);
  assert.equal(project.items[1].canClaim,false,'an item behind an unaccepted prerequisite cannot be claimed');
});

test('a remote room member reads a room-scoped projection from the authoritative Leader',async t=>{
  const f=await claiming(t);
  const board=await f.read('b/agent');
  assert.equal(board.id,f.projectId);
  assert.equal(board.roomId,'room-test');
  assert.equal(board.status,'claiming');
  assert.deepEqual(board.items.map(i=>[i.id,i.title,i.canClaim]),[['1','开发',true],['2','验证',true]]);
  assert.deepEqual(board.candidates.map(c=>c.key).sort(),['b/agent','c/agent']);
  // The owner's ledger fields never leave the Leader.
  for (const key of ['history','planHash','reviewHash','approved','fingerprint','notices']) assert.equal(board[key],undefined,key);
  // The list view is scoped to this room as well.
  const list=await f.nodes.a.handle({operation:'board-read',body:{roomId:'room-test',actorKey:'b/agent',leaderKey:'a/human',workerKey:'b/agent',generation:1}});
  assert.equal(list.projects.length,1);
  assert.equal(list.projects[0].id,f.projectId);
  assert.equal(list.projects[0].openItems,2);
});

test('two members racing for one item: exactly one wins and the loser is told so',async t=>{
  const f=await claiming(t);
  const revision=f.project().revision;
  const results=await Promise.allSettled([
    f.claim('b/agent',{revision,itemId:'1'}),
    f.claim('c/agent',{revision,itemId:'1'}),
  ]);
  const won=results.filter(r=>r.status==='fulfilled');
  const lost=results.filter(r=>r.status==='rejected');
  assert.equal(won.length,1,'exactly one claim may succeed');
  assert.equal(lost.length,1);
  assert.equal(lost[0].reason.code,'CLAIM_TAKEN');
  const item=f.project().items.find(i=>i.id==='1');
  assert.equal(item.workerKey,won[0].value.workerKey);
  assert.equal(item.status,'active');
  // The claimer's own invitation turn still occupies its single slot; it is
  // never cancelled behind the member's back. Once that turn ends, the claimed
  // item is dispatched through the unchanged Team path.
  assert.equal(f.project().invitations.find(i=>i.workerKey===item.workerKey).handled,true,
    'a board claim supersedes the claimer\'s own invitation');
  await f.report(item.workerKey.split('/')[0],'0');
  await f.advance();
  const dispatched=Object.values(f.nodes.a.store.read().executions).some(e=>e.workerKey===item.workerKey && e.taskId===item.taskId);
  assert.ok(dispatched,'a claimed item must be dispatched through the unchanged Team path');
});

test('a claim must name the current revision and generation',async t=>{
  const f=await claiming(t);
  const revision=f.project().revision;
  await assert.rejects(f.claim('b/agent',{revision:revision+5,itemId:'1'}),e=>e.code==='STALE_PROJECT');
  await assert.rejects(f.claim('b/agent',{revision,itemId:'1',generation:2}),e=>e.code==='STALE_GENERATION');
  await assert.rejects(f.claim('b/agent',{revision,itemId:'9'}),e=>e.code==='NOT_FOUND');
  assert.ok(!f.project().items[0].workerKey,'a refused claim must not change the ledger');
  // After a successful claim the revision moves, so a replay of the old one is refused.
  await f.claim('b/agent',{revision,itemId:'1'});
  await assert.rejects(f.claim('c/agent',{revision,itemId:'2'}),e=>e.code==='STALE_PROJECT');
});

test('a non-member and a member of another room see nothing',async t=>{
  const other={id:'room-other',name:'Other',leader:MEMBER('a','human'),members:[MEMBER('a','human'),MEMBER('c','agent')],tasks:[]};
  const f=await claiming(t,{extraRooms:[other]});
  await assert.rejects(f.read('d/agent'),e=>e.code==='FORBIDDEN');
  // `b` is a member of room-test only; it must not read room-other.
  await assert.rejects(f.nodes.a.handle({operation:'board-read',body:{roomId:'room-other',projectId:f.projectId,actorKey:'b/agent',leaderKey:'a/human',workerKey:'b/agent',generation:1}}),
    e=>e.code==='FORBIDDEN');
  // A project id from another room is never resolved through this room.
  await assert.rejects(f.nodes.a.handle({operation:'board-read',body:{roomId:'room-test',projectId:'not-a-project',actorKey:'b/agent',leaderKey:'a/human',workerKey:'b/agent',generation:1}}),
    e=>e.code==='NOT_FOUND');
});

test('a member cannot act as another member or as the local Leader',async t=>{
  const f=await claiming(t);
  const revision=f.project().revision;
  await assert.rejects(f.nodes.a.handle({operation:'board-claim',body:{roomId:'room-test',projectId:f.projectId,actorKey:'b/agent',leaderKey:'a/human',workerKey:'c/agent',generation:1,revision,itemId:'1'}}),
    e=>e.code==='FORBIDDEN');
  await assert.rejects(f.nodes.a.handle({operation:'board-claim',body:{roomId:'room-test',projectId:f.projectId,actorKey:'a/human',leaderKey:'a/human',workerKey:'a/human',generation:1,revision,itemId:'1'}}),
    e=>e.code==='FORBIDDEN');
  await assert.rejects(f.nodes.a.handle({operation:'board-claim',body:{roomId:'room-test',projectId:f.projectId,actorKey:'b/agent',leaderKey:'b/agent',workerKey:'b/agent',generation:1,revision,itemId:'1'}}),
    e=>e.code==='ROOM_CHANGED');
});

test('a remote member can never accept, reject or archive on the Leader',async t=>{
  const f=await claiming(t);
  const revision=f.project().revision;
  await f.claim('b/agent',{revision,itemId:'1'});
  // The Leader node rejects every board operation that is not read or claim.
  for (const operation of ['result','dispatch','start','cancel','reconcile','status-query']) {
    await assert.rejects(f.nodes.a.handle({operation,body:{roomId:'room-test',projectId:f.projectId,actorKey:'b/agent',leaderKey:'a/human',workerKey:'b/agent',generation:1,revision,itemId:'1',taskId:f.projectId,executionId:f.projectId,seq:1}}),
      e=>e.code==='BAD_REQUEST'||e.code==='FORBIDDEN',operation);
  }
  assert.equal(f.project().status,'claiming','no remote operation may move the project forward');
});

test('a dropped connection recovers: the next read still answers from the ledger',async t=>{
  const f=await claiming(t);
  const before=await f.read('b/agent');
  await f.restart();
  const after=await f.read('b/agent');
  assert.equal(after.revision,before.revision);
  assert.equal(after.status,before.status);
  assert.deepEqual(after.items.map(i=>i.id),before.items.map(i=>i.id));
  // And a claim issued after the reconnect still lands on the same ledger.
  const claimed=await f.claim('b/agent',{revision:after.revision,itemId:'2'});
  assert.equal(claimed.workerKey,'b/agent');
  assert.equal(f.project().items.find(i=>i.id==='2').workerKey,'b/agent');
});

test('a paused Team or an archived room refuses remote claims but still answers reads',async t=>{
  const f=await claiming(t);
  const revision=f.project().revision;
  await f.nodes.a.store.transact(state=>{state.teams['room-test'].paused=true;return {state};});
  const board=await f.read('b/agent');
  assert.equal(board.items.every(i=>i.canClaim===false),true,'a paused Team offers no claim');
  await assert.rejects(f.claim('b/agent',{revision,itemId:'1'}),e=>e.code==='PAUSED');
  await f.nodes.a.store.transact(state=>{state.teams['room-test'].paused=false;return {state};});
  f.rooms['room-test'].lifecycle={status:'archived'};
  await assert.rejects(f.claim('b/agent',{revision,itemId:'1'}),e=>e.code==='ROOM_ARCHIVED');
  const archived=await f.read('b/agent');
  assert.equal(archived.items.every(i=>i.canClaim===false),true,'an archived room offers no claim');
});

test('nobody claims: the Leader can name a承接人 or re-invite, within a bound',async t=>{
  const f=await claiming(t);
  const row=f.row();
  assert.equal(row.canAssign,true);
  assert.equal(row.canReinvite,true);
  assert.equal(row.items[0].canAssign,true);
  // Naming a worker outside the authorized candidates is refused.
  await assert.rejects(f.node.roomProjectAction({...row,roomId:'room-test',projectId:f.projectId,action:'assign',itemId:'1',workerKey:'evil/worker'}),
    e=>e.code==='INVALID_TRANSITION');
  await f.node.roomProjectAction({...f.row(),roomId:'room-test',projectId:f.projectId,action:'assign',itemId:'1',workerKey:'b/agent'});
  assert.equal(f.project().items[0].workerKey,'b/agent');
  assert.equal(f.row().canReinvite,true,'one open item remains');
  for (let i=0;i<3;i++) {
    await f.node.roomProjectAction({...f.row(),roomId:'room-test',projectId:f.projectId,action:'reinvite'});
  }
  assert.equal(f.project().reinvites,3);
  assert.equal(f.row().canReinvite,false);
  await assert.rejects(f.node.roomProjectAction({...f.row(),roomId:'room-test',projectId:f.projectId,action:'reinvite'}),
    e=>e.code==='REINVITE_LIMIT');
});
