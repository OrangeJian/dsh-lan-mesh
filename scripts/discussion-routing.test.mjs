import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MeshNode } from '../lib/service.mjs';
import { createRoom, emptyState, joinRoom } from '../lib/rooms.mjs';
import { projectMessage, projectMessageText } from '../lib/project-discussion.mjs';
import { randomUUID } from 'node:crypto';

const topicA = '10000000-0000-4000-8000-000000000001';
const topicB = '20000000-0000-4000-8000-000000000002';

async function setup(t, { legacy = false } = {}) {
  const home = await mkdtemp(join(tmpdir(), 'mesh-discussion-'));
  const previous = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  t.after(async () => {
    if (previous === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previous;
    await rm(home, { recursive: true, force: true });
  });
  function agent(id) {
    const queue = [], events = [];
    // A legacy Host session exposes no readEvents at all: the node cannot see
    // which turn the agent is answering.
    const session = legacy
      ? { id, get seq() { return events.length; } }
      : { id, get seq() { return events.length; }, readEvents: async (a,b) => events.slice(a,b) };
    return {
      id, queue, session,
      followup: message => queue.push(message),
      turn(...messages) {
        if (events.length) events.push({ type: 'turn/end' });
        events.push({ type: 'turn/start' }, ...messages.map(data => ({ type: 'user/message', data })));
      },
    };
  }
  const worker = agent('worker'), peer = agent('peer');
  const agents = new Map([[worker.id,worker],[peer.id,peer]]);
  const node = new MeshNode({config:{port:0,autoWake:true,clusterSecret:''},agents:{get:id=>agents.get(id),list:()=>[...agents.values()]}});
  node.started = true;
  node.identity = {nodeId:'node-a',name:'Local'};
  node.roomsDoc = emptyState();
  function room(name) {
    const target = createRoom(node.roomsDoc,{name,leader:{nodeId:'node-a',sessionId:'human',name:'Owner'}},randomUUID);
    for (const sessionId of agents.keys()) joinRoom(node.roomsDoc,target.id,{nodeId:'node-a',sessionId,name:sessionId});
    return target;
  }
  const main = room('主项目'), other = room('另一个项目');
  const human = (text, extra) => node.sayInRoom({room:main.id,sessionId:'human',text,...extra});
  const start = (messageId,text) => human(text,{projectMode:'discussion',messageId});
  const say = (room,text,extra) => node.sayInRoom({room,sessionId:worker.id,text,...extra},undefined,worker);
  return {node,main,other,human,start,say,worker,peer};
}

test('ordinary room_say uses the claimed host turn, never the most recently queued topic', async t => {
  const {node,main,other,start,say,worker,peer,human} = await setup(t);
  await start(topicA,'first');
  await start(topicB,'second');
  await human('regular');
  const [first,second,regular] = worker.queue;
  worker.turn(first);
  await assert.rejects(node.assertNotDiscussionTurn(worker),{code:'DISCUSSION_ONLY'});
  await assert.rejects(say(other.id,'wrong room'),{code:'DISCUSSION_MISMATCH'});
  await assert.rejects(say(main.id+'#discussion/'+topicB,'wrong topic'),{code:'DISCUSSION_MISMATCH'});
  await say(main.name,'reply A @all',{mentions:[{memberKey:'node-a/peer',label:'peer'}]});
  assert.deepEqual(projectMessage(node.messages.at(-1).text),{kind:'reply',id:topicA,text:'reply A @all'});
  assert.deepEqual(node.messages.at(-1).structuredMentions,[]);
  worker.turn(second);
  await say(main.id,'reply B');
  assert.equal(projectMessage(node.messages.at(-1).text).id,topicB);
  assert.equal(peer.queue.length,3);
  worker.turn(regular);
  await node.assertNotDiscussionTurn(worker);
  await say(main.id,'normal reply');
  assert.equal(node.messages.at(-1).text,'normal reply');
  assert.equal(peer.queue.length,4);
});

test('human follow-ups include only their topic history, even after the root ages out of memory', async t => {
  const {node,main,start,say,worker,human} = await setup(t);
  await start(topicA,'initial question');
  await start(topicB,'unrelated question');
  worker.turn(worker.queue[0]);
  await say(main.id+'#discussion/'+topicA,'initial answer');
  node.messages.length = 0;
  await human('another round',{room:main.id+'#discussion/'+topicA});
  const prompt = worker.queue.at(-1).content[0].text;
  assert.match(prompt,/initial question/);
  assert.match(prompt,/initial answer/);
  assert.match(prompt,/another round/);
  assert.doesNotMatch(prompt,/unrelated question/);
  worker.turn(worker.queue.at(-1));
  await say(main.id,'second answer');
  assert.equal(projectMessage(node.messages.at(-1).text).id,topicA);
});

test('unknown, malformed, cross-room and forged discussion references cannot create orphan replies',async t=>{
  const {node,main,other,start,human} = await setup(t);
  await start(topicA,'topic');
  for (const room of [other.id+'#discussion/'+topicA,main.id+'#discussion/'+topicB,main.id+'#discussion/bad',main.id+'#discussion/']) {
    await assert.rejects(human('do not leak',{room}));
  }
  await assert.rejects(human(projectMessageText('reply',topicB,'bypass')));
  await assert.rejects(human('bypass',{projectMode:'reply',messageId:topicA}));
  assert.equal(node.messages.length,1);
});

test('ambiguous, expired, lost and cross-session turns never downgrade a discussion to chat', async t => {
  const {node,main,start,say,worker,peer} = await setup(t);
  await start(topicA,'first');
  await start(topicB,'second');
  worker.turn(...worker.queue);
  await assert.rejects(say(main.id,'ambiguous'));
  await assert.rejects(node.assertNotDiscussionTurn(worker));
  worker.turn(peer.queue[0]);
  await assert.rejects(say(main.id,'wrong actor'));
  worker.turn({...worker.queue[0],id:worker.queue[0].id+'-lost'});
  await assert.rejects(say(main.id,'lost'));
  worker.turn(worker.queue[0]);
  t.mock.method(Date,'now',()=>new Date().getTime()+24*3600*1000);
  await assert.rejects(say(main.id,'expired'));
  await assert.rejects(node.assertNotDiscussionTurn(worker));
  assert.equal(node.messages.length,2);
});

test('remote legacy replies cannot wake loops, remote human may continue a verified topic',async t=>{
  const {node,main,start,worker} = await setup(t);
  await start(topicA,'talk');
  for(const sessionId of ['agent','human']) joinRoom(node.roomsDoc,main.id,{nodeId:'node-b',sessionId,name:sessionId});
  const receive=(sessionId,id)=>node.receive({kind:'room-message',room:main.id,from:{nodeId:'node-b',sessionId,name:'Remote'},to:'node-a',id:randomUUID(),text:projectMessageText('reply',id,'@all hello')});
  assert.equal((await receive('agent',topicA)).woken,false);
  assert.equal((await receive('human',topicB)).woken,false);
  assert.equal((await receive('human',topicA)).woken,true);
  assert.equal(worker.queue.length,2);
  worker.turn(worker.queue[1]);
  await assert.rejects(node.assertNotDiscussionTurn(worker));
});

// ---------------------------------------------------------------------------
// Older Hosts expose no session.readEvents. An ordinary room message must never
// stay blocked forever because of one undetermined wake.
// ---------------------------------------------------------------------------

test('legacy host: ordinary messages pass when no topic wake is pending',async t=>{
  const {node,main,say,peer} = await setup(t,{legacy:true});
  await say(main.id,'普通消息');
  assert.equal(node.messages.at(-1).text,'普通消息');
  await node.assertNotDiscussionTurn(peer);
});

test('legacy host: a pending topic wake refuses explicitly and never broadcasts to the wrong topic',async t=>{
  const {node,main,start,say,peer} = await setup(t,{legacy:true});
  await start(topicA,'话题');
  const before = node.messages.length, queued = peer.queue.length;
  await assert.rejects(say(main.id,'普通消息'),error=>{
    assert.equal(error.code,'DISCUSSION_CONTEXT_UNKNOWN');
    assert.match(error.message,/旧宿主/);
    return true;
  });
  await assert.rejects(node.assertNotDiscussionTurn(peer));
  // Refused, not silently delivered to the room or to the topic.
  assert.equal(node.messages.length,before);
  assert.equal(peer.queue.length,queued);
});

test('legacy host: an explicit reply to a marked topic still works',async t=>{
  const {node,main,start,say} = await setup(t,{legacy:true});
  await start(topicA,'话题');
  await say(main.id+'#discussion/'+topicA,'显式回复');
  assert.deepEqual(projectMessage(node.messages.at(-1).text),{kind:'reply',id:topicA,text:'显式回复'});
});

test('legacy host: a pending wake stops blocking ordinary messages once it expires',async t=>{
  const {node,main,start,say} = await setup(t,{legacy:true});
  await start(topicA,'话题');
  await assert.rejects(say(main.id,'被拦的普通消息'),{code:'DISCUSSION_CONTEXT_UNKNOWN'});
  const base = Date.now();
  t.mock.method(Date,'now',()=>base+31*60*1000);
  await say(main.id,'恢复后的普通消息');
  assert.equal(node.messages.at(-1).text,'恢复后的普通消息');
  await node.assertNotDiscussionTurn({id:'worker',session:{id:'worker'}});
});

test('legacy host: a wake issued to another session never blocks this session',async t=>{
  const {node,main,start} = await setup(t,{legacy:true});
  await start(topicA,'话题');
  // Only a session that actually received a marked wake may be held back.
  const late = {id:'late',queue:[],session:{id:'late'},followup:message=>late.queue.push(message)};
  joinRoom(node.roomsDoc,main.id,{nodeId:'node-a',sessionId:'late',name:'late'});
  await node.sayInRoom({room:main.id,sessionId:'late',text:'未收到唤醒的会话'},undefined,late);
  assert.equal(node.messages.at(-1).text,'未收到唤醒的会话');
});
