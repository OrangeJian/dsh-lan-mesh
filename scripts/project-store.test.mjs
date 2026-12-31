import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, mkdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { normalizeContent } from '../lib/shared-doc-state.mjs';
import { MeshNode } from '../lib/service.mjs';
import { createRoom, joinRoom, assignTask } from '../lib/rooms.mjs';
import { meshRootDir, saveRoomState } from '../lib/store.mjs';
import { openAgentRegistry } from '../lib/agent-registry-store.mjs';
import { ProjectStore, retryAllowed } from '../lib/project-store.mjs';

async function setup(t) {
  const previous = process.env.DSH_HOME;
  const home = await mkdtemp(join(tmpdir(), 'projects-'));
  process.env.DSH_HOME = home;
  const nodes = [];
  const secret = randomUUID();
  t.after(async () => {
    for (const node of nodes) await node.close();
    if (previous === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previous;
    await rm(home, { recursive: true, force: true });
  });
  return async (port = 0) => {
    const node = new MeshNode({ config: { port, discoveryPort: 0, clusterSecret: secret,
      trustedPeers: [], autoWake: false } });
    nodes.push(node);
    await node.start();
    await node.syncRooms();
    node.resolvePeers = () => [];
    return node;
  };
}
const inspect = action => {
  const db = new DatabaseSync(join(meshRootDir(0), 'projects.sqlite'));
  try { return action(db); } finally { db.close(); }
};

test('migrates rooms, binds exact local identities, persists documents and private context', async t => {
  const start = await setup(t);
  const a = await start();
  const leader = { nodeId: a.nodeId, sessionId: 'human' };
  const worker = { nodeId: a.nodeId, sessionId: 'worker' };
  const room = createRoom(a.roomsDoc, { name: 'Project', leader }, randomUUID);
  joinRoom(a.roomsDoc,room.id,worker);
  assignTask(a.roomsDoc, room.id, { title:'Build', assignee: worker, assigner: leader }, randomUUID);
  await saveRoomState(a.roomsDoc, { port:0 });
  const registry = await openAgentRegistry({ directory: meshRootDir(0), nodeId:a.nodeId,
    authorize: () => true, projects:a.projects });
  await registry.command({ type:'define', agentId:'worker1', name:'Builder' });
  await registry.command({ type:'bind', agentId:'worker1', sessionId:'worker', workspaceId:'ws',
    localPath:'/private/workspace', expectedRevision:1 });
  const created = await a.documentOperation('createDocument', {
    roomId:room.id, title:'Plan', content:'hello\n', via:'panel' });
  await a.contextCardStore().add({draftId:'draft', roomId:room.id, authorKey:a.nodeId+'/worker',
    sessionTitle:'Worker', workspace:'Project', status:'pending', createdAt:new Date().toISOString(),
    goal:'Build', decisions:[], openQuestions:[], references:[]});
  await a.contextDeliveryStore().record({deliveryId:'delivery',recipient:a.nodeId+'/worker',packet:{roomId:room.id}});
  await a.contextDeliveryStore().mark('delivery',{status:'delivered'});
  await a.close();
  const b = await start();
  assert.equal(b.projects.status().mode,'sqlite');
  assert.equal(b.roomsDoc.rooms[room.id].tasks[0].title,'Build');
  const doc = await b.documentOperation('getDocument',{documentId:created.document.documentId,via:'panel'});
  assert.equal(doc.document.content,normalizeContent('hello\n'));
  assert.equal(doc.document.headRevisionId,created.document.headRevisionId);
  const snapshot = b.snapshot({sessionId:'human',workCenter:true});
  assert.equal(snapshot.rooms.mine[0].tasks[0].assignee.agentId,'worker1');
  inspect(db => {
    assert.equal(db.prepare('SELECT assignee_agent_id FROM tasks').get().assignee_agent_id,'worker1');
    assert.equal(db.prepare('SELECT count(*) n FROM members WHERE agent_id IS NOT NULL').get().n,1);
    assert.equal(db.prepare('SELECT count(*) n FROM document_versions').get().n,1);
    assert.equal(db.prepare("SELECT count(*) n FROM records WHERE area='drafts'").get().n,1);
    assert.ok(!db.prepare("SELECT body FROM records WHERE area='bindings'").get().body.includes('/private'));
    assert.equal(JSON.parse(db.prepare('SELECT body FROM context_history').get().body).status,'delivered');
  });
});

test('offline room chat and task survive restart and signed sync without repeat delivery', async t => {
  const start = await setup(t);
  const a = await start();
  const b = await start(39967);
  const room = createRoom(a.roomsDoc,{name:'Test',leader:{nodeId:a.nodeId,sessionId:'human'}},randomUUID);
  joinRoom(a.roomsDoc,room.id,{nodeId:b.nodeId,sessionId:'human'});
  const args = {room:room.id,sessionId:'human'};
  const chat = await a.sayInRoom({...args,text:'queued'});
  assert.equal(chat.delivered[0].queued,true);
  const task = await a.assignTask({...args,title:'Offline',assignee:b.nodeId+'/human'});
  assert.equal(task.delivered[0].queued,true);
  assert.equal(a.projects.status().pending,2);
  await a.close();
  const sender = await start();
  assert.equal(sender.projects.status().pending,2);
  const replay=inspect(db => {
    db.exec('UPDATE pending SET due=0');
    return db.prepare('SELECT * FROM pending ORDER BY seq').all();
  });
  const peer = {nodeId:b.nodeId,name:'B',httpPort:b.server.port,address:'127.0.0.1'};
  sender.resolvePeers = () => [peer];
  const result = await sender.syncRooms([b.nodeId]);
  assert.ok(result.synced[0].ok,JSON.stringify(result));
  assert.equal(sender.projects.status().pending,0);
  // Simulate a crash after the receiver commits but before local acknowledgement.
  inspect(db => {
    for (const row of replay)
      db.prepare('INSERT INTO pending VALUES(?,?,?,?,?,?,?,?)').run(...Object.values(row));
  });
  await sender.syncRooms([b.nodeId]);
  assert.equal(sender.projects.status().pending,0);
  assert.deepEqual(b.messages.map(m=>m.kind),['room-message','room-task']);
  assert.equal(b.messages[0].text,'queued');
});

test('retry cancels on recipient change, archive, task completion and expires after one day', async t => {
  await setup(t);
  const dir=meshRootDir(0);
  await mkdir(dir,{recursive:true});
  const db=new ProjectStore(dir,()=>{});
  t.after(()=>db.close());
  const from={nodeId:'local',sessionId:'x'}, to={nodeId:'peer',sessionId:'y'};
  const room={id:'a',members:[from,to],tasks:[{id:'task',assignee:to,status:'open'}]};
  const msg={id:'m',room:'a',from,to:'peer/y',kind:'room-task'};
  for(let i=0;i<2;i++) assert.ok(db.enqueue(msg,'peer',room,'task',0));
  assert.equal(db.status().pending,1);
  const [row]=db.due(30000);
  assert.equal(retryAllowed(row,room,'local'),true);
  assert.equal(retryAllowed(row,{...room,lifecycle:{status:'archived'}},'local'),false);
  assert.equal(retryAllowed(row,{...room,members:[from,{...to,joinedAt:'later'}]},'local'),false);
  room.tasks[0].status='done';
  assert.equal(retryAllowed(row,room,'local'),false);
  assert.deepEqual(db.due(86400000),[]);
  assert.equal(db.status().pending,0);
});

test('unavailable project database keeps JSON projects usable and never promises retries', async t => {
  const start = await setup(t);
  const file = join(meshRootDir(0), 'projects.sqlite');
  await mkdir(file, {recursive:true});
  const a = await start();
  assert.equal(a.projects,undefined);
  const room = createRoom(a.roomsDoc,{name:'Fallback',leader:{nodeId:a.nodeId,sessionId:'human'}},randomUUID);
  joinRoom(a.roomsDoc,room.id,{nodeId:'remote',sessionId:'human'});
  const result = await a.sayInRoom({room:room.id,sessionId:'human',text:'test'});
  assert.equal(result.delivered[0].ok,false);
  assert.equal(result.delivered[0].queued,undefined);
  await a.close();
  await rm(file,{recursive:true});
  const b = await start();
  assert.equal(b.roomsDoc.rooms[room.id].name,'Fallback');
  assert.equal(b.projects.status().pending,0);
  assert.equal(inspect(db=>db.prepare('SELECT count(*) n FROM projects').get().n),1);
});

test('an unavailable peer cannot monopolize the retry batch or advance another peer’s backoff', async t => {
  await setup(t);
  const dir = meshRootDir(0);
  await mkdir(dir,{recursive:true});
  const store = new ProjectStore(dir,()=>{});
  try {
    const from = {nodeId:'local',sessionId:'x'};
    const room = {id:'a', members:[from,{nodeId:'offline',sessionId:'a'},{nodeId:'online',sessionId:'b'}]};
    for (let i=0;i<23;i++) {
      const to=i<22?'offline':'online';
      store.enqueue({id:String(i),room:'a',from,to,kind:'room-message'},to,room,undefined,0);
    }
    const [eligible]=store.due(30000,new Set(['online']));
    assert.equal(eligible.message,'22');
    store.defer(eligible.seq,eligible.attempts,30000);
    assert.equal(store.due(30001,new Set(['online'])).length,0);
    assert.equal(store.due(30001,new Set(['offline'])).length,20);
    assert.equal(store.due(60000,new Set(['online']))[0].attempts,1);
  } finally { store.close(); }
});

test('projects database file is owner-only', async t => {
  const previous = process.env.DSH_HOME;
  const home = await mkdtemp(join(tmpdir(), 'projects-mode-'));
  process.env.DSH_HOME = home;
  t.after(async () => {
    if (previous === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previous;
    await rm(home, { recursive: true, force: true });
  });
  await mkdir(meshRootDir(0), { recursive: true });
  const db = new ProjectStore(meshRootDir(0), () => {});
  try {
    assert.equal((await stat(join(meshRootDir(0), 'projects.sqlite'))).mode & 0o777, 0o600);
  } finally { db.close?.(); }
});
