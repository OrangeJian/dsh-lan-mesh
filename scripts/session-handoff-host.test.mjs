import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { apply } from '../index.js';
import { loadIdentity, loadRoomState, saveRoomState } from '../lib/store.mjs';
import { emptyState, createRoom, joinRoom } from '../lib/rooms.mjs';

test('registered owner route revalidates preview token and relays only to selected DSH agent', async t => {
  const previous = process.env.DSH_HOME;
  const cwd = await mkdtemp(join(tmpdir(),'handoff-host-'));
  process.env.DSH_HOME = cwd;
  const routes = new Map(), disposers = [], calls = [];
  t.after(async () => {
    for (const dispose of disposers.reverse()) await dispose();
    if (previous === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previous;
    await rm(cwd,{ recursive:true, force:true });
  });
  const port = 39786;
  const {nodeId} = await loadIdentity({port});
  const state = emptyState();
  const room = createRoom(state,{name:'Pilot',leader:{nodeId,sessionId:'human'}},randomUUID);
  joinRoom(state,room.id,{nodeId,sessionId:'old'});
  await saveRoomState(state,{port});
  const agent = { id:'new',status:'idle',session:{header:{cwd,id:'new'}},followup:m=>calls.push(m) };
  const services = {
    agents:{list:()=>[agent],get:id=>id==='new'?agent:undefined},
    sessionPersistence:{list:async()=>['old','new'].map(id=>({header:{id,cwd}}))},
    sessionQuery:{readSurface:async id=>({session:{id,cwd},events:[
      {type:'user/message',data:{source:{kind:'user'},content:[{type:'text',text:'private sample'}]}},
    ]})},
  };
  const ctx = {
    get:key=>services[key],
    effect(fn){const dispose=fn();if(typeof dispose==='function')disposers.push(dispose);},
    inject(names,fn){if(names.includes('connection')) return fn({connection:{fetch:{
      register(route){routes.set(route.path,route);return ()=>{};},
    }}});},
  };
  apply(ctx,{port,discoveryPort:39787,autoWake:false,clusterSecret:randomUUID()});
  async function rpc(method,payload){
    const res=await routes.get('/api/lan-mesh').fetch(new Request('http://localhost/api/lan-mesh',{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({type:'client-request',rpcId:randomUUID(),payload:{method,payload}}),
    }));
    return (await res.json()).result;
  }
  const preview=await rpc('handoffPreview',{source:'old',target:'new'});
  assert.equal(preview.ok,true,JSON.stringify(preview));
  assert.equal(preview.value.rows.length,1);
  assert.equal((await rpc('handoffConfirm',{token:'forged'})).ok,false);
  assert.equal(calls.length,0);
  const result=await rpc('handoffConfirm',{token:preview.value.token,target:'forged'});
  assert.equal(result.ok,true,JSON.stringify(result));
  assert.equal(result.value.projects,1);
  assert.equal(calls.length,1);
  assert.match(calls[0].content[0].text,/private sample/);
  assert.doesNotMatch(JSON.stringify(result),/private sample/);
  const saved=await loadRoomState({port});
  assert.deepEqual(saved.rooms[room.id].members.map(m=>m.sessionId),['human','new']);
});
