import test from 'node:test';
import assert from 'node:assert/strict';
import {NetworkWorkbench} from '../ui/network/network-workbench.mjs';
const h=(type,props,...children)=>({type,props:props??{},children:children.flat(Infinity)});
const walk=n=>n&&typeof n==='object'?[n,...n.children.flatMap(walk)]:[];
const text=n=>n&&typeof n==='object'?n.children.map(text).join(' '):String(n??'');
const model=count=>({nodes:Array.from({length:count},(_,i)=>({id:'node-'+i,name:i<3?'Same':'Device '+i,local:i===0,ageSeconds:i?2:null,sessions:i===0?2:null,running:i===0?1:null})),peerCount:count-1,stale:false});
function app(value,extra={}){const state=[];let cursor=0,refresh=0;const React={useState(initial){const i=cursor++;if(!(i in state))state[i]=typeof initial==='function'?initial():initial;return [state[i],next=>state[i]=typeof next==='function'?next(state[i]):next];}};return {render(){cursor=0;return NetworkWorkbench({h,React,model:value,onRefresh:()=>refresh++,...extra});},refresh:()=>refresh};}
const by=(tree,cls)=>walk(tree).filter(n=>(n.props.className??'').split(' ').includes(cls));
test('small topology draws only observed local spokes and exact same-name identities',()=>{const tree=app(model(3)).render();assert.equal(by(tree,'lm-networkSpoke').length,2);assert.equal(by(tree,'lm-networkNode').length,3);assert.match(text(tree),/不代表连接畅通/);assert.match(text(tree),/node-2/);});
test('30 nodes default to complete searchable list and allow topology switch',()=>{const a=app(model(30));let tree=a.render();assert.equal(by(tree,'lm-networkList').length,1);assert.equal(by(tree,'lm-networkNode').length,30);by(tree,'lm-networkSearch')[0].props.onChange({target:{value:'node-29'}});tree=a.render();assert.equal(by(tree,'lm-networkNode').length,1);assert.match(text(tree),/node-29/);});
test('same-name selection shows exact device and remote execution and permissions stay unknown',()=>{const a=app(model(3));let tree=a.render();by(tree,'lm-networkNode')[2].props.onClick();tree=a.render();assert.match(text(by(tree,'lm-networkDetail')[0]),/node-2/);assert.match(text(tree),/对方运行情况暂未确认/);assert.match(text(tree),/能否派任务：进房间后确认/);assert.equal(by(tree,'lm-networkNode')[2].props['aria-pressed'],true);});
test('stale snapshot never presents live counts or verified execution status',()=>{const value=model(3);value.stale=true;const tree=app(value).render();assert.match(text(tree),/数据已过期/);assert.doesNotMatch(text(tree),/正在运行 1/);assert.match(text(tree),/数量暂未确认/);});
test('missing data, long names and IDs do not invent local center or endpoint addresses',()=>{const value={nodes:[{id:'x'.repeat(600),name:'长名字'.repeat(100),local:false}],peerCount:null};const tree=app(value).render();assert.equal(by(tree,'lm-networkSpoke').length,0);assert.match(text(tree),/本机信息还没读取到/);assert.match(text(tree),/会话数量暂未确认/);assert.doesNotMatch(text(tree),/undefined|NaN/);});
test('refresh action remains explicit and list/topology switching preserves selection',()=>{const a=app(model(1));let tree=a.render();by(tree,'lm-networkRefresh')[0].props.onClick();assert.equal(a.refresh(),1);by(tree,'lm-networkModeList')[0].props.onClick();tree=a.render();assert.equal(by(tree,'lm-networkList').length,1);assert.match(text(by(tree,'lm-networkDetail')[0]),/node-0/);});
test('10 nodes retain complete topology while 30-node topology explicitly points to full list',()=>{const small=app(model(10)).render();assert.equal(by(small,'lm-networkNode').length,10);assert.equal(by(small,'lm-networkSpoke').length,9);const a=app(model(30));let tree=a.render();by(tree,'lm-networkModeTopology')[0].props.onClick();tree=a.render();assert.equal(by(tree,'lm-networkNode').length,10);assert.match(text(tree),/查看全部 30 个/);});
test('a late large snapshot defaults to list until user explicitly chooses a mode',()=>{const value=model(1),a=app(value);a.render();value.nodes=model(30).nodes;value.peerCount=29;assert.equal(by(a.render(),'lm-networkList').length,1);});

import {networkWorkspaceView} from '../ui/models/workspace-surfaces.mjs';
test('local running count stays unknown unless every catalogue state is explicitly running or idle',()=>{
 const project=local=>networkWorkspaceView({self:{nodeId:'local'},agents:{local},agentsStatus:'ready'}).nodes[0];
 for(const local of [[{}],[{status:''}],[{status:'running'},{}],[{status:'busy'}]])assert.equal(project(local).running,null);
 assert.equal(project([]).running,0);assert.equal(project([{status:'idle'},{status:'running'}]).running,1);
});
test('topology exposes narrow-container arrangement notice without relying on window geometry',()=>{const tree=app(model(10)).render();assert.equal(by(tree,'lm-networkCompactNotice').length,1);assert.match(text(by(tree,'lm-networkCompactNotice')[0]),/小窗.*节点排列/);assert.equal(by(tree,'lm-networkNode').length,10);});

// A10 state evidence. The discovery protocol has no authoritative offline signal:
// a peer carries only lastSeen-derived ageSeconds, and `stale` means a snapshot
// read failed so the previous data is retained. These pin the honest wording so
// missing/stale/aged data can never be presented as a definite offline device.
test('an old observation stays an observation and never becomes an offline verdict',()=>{
 const value=model(3);value.nodes[1].ageSeconds=86400;value.nodes[2].ageSeconds=604800;
 const tree=app(value).render();
 assert.match(text(tree),/约 86400 秒前发现/);
 assert.match(text(tree),/约 604800 秒前发现/);
 assert.match(text(tree),/发现其他设备 2 台/);
 assert.doesNotMatch(text(tree),/离线|offline/i);
});
test('a stale snapshot with aged peers explains 未核对 without claiming offline',()=>{
 const value=model(3);value.stale=true;value.nodes.forEach(n=>{n.ageSeconds=86400;});
 const tree=app(value).render();
 assert.match(text(tree),/数据已过期/);
 assert.match(text(tree),/是否在线暂未确认/);
 assert.match(text(tree),/数量暂未确认/);
 assert.doesNotMatch(text(tree),/正在运行 1/);
 assert.doesNotMatch(text(tree),/离线|offline/i);
});
test('a missing observation time reads 未知, not offline or a zero-age reading',()=>{
 const value=model(3);value.nodes[1].ageSeconds=null;value.nodes[2].ageSeconds=undefined;
 const tree=app(value).render();
 assert.match(text(tree),/最近发现时间未知/);
 assert.doesNotMatch(text(tree),/约 0 秒前发现/);
 assert.doesNotMatch(text(tree),/离线|offline/i);
});
test('a partial catalogue leaves remote sessions and execution 未核对, not offline',()=>{
 const value=model(3);value.nodes.forEach(n=>{if(!n.local){n.sessions=null;n.running=null;}});
 const a=app(value);let tree=a.render();
 by(tree,'lm-networkNode')[1].props.onClick();tree=a.render();
 const detail=text(by(tree,'lm-networkDetail')[0]);
 assert.match(detail,/会话数量暂未确认/);
 assert.match(detail,/对方运行情况暂未确认/);
 assert.doesNotMatch(text(tree),/离线|offline/i);
});
test('a missing peer count reads 未核对 rather than an offline or zero conclusion',()=>{
 const value=model(3);delete value.peerCount;
 const tree=app(value).render();
 assert.match(text(tree),/发现其他设备 暂未确认 台/);
 assert.doesNotMatch(text(tree),/离线|offline/i);
});
test('network identities prefer configured names and fall back for older peers', () => {
 const {nodes}=networkWorkspaceView({
  self:{nodeId:'local',name:'DESKTOP-A',selfName:'笔记本'},
  peers:[
   {nodeId:'remote',name:'DESKTOP-B',selfName:'台式机'},
   {nodeId:'legacy',name:'DESKTOP-C'},
  ],
 });
 assert.deepEqual(nodes.map(node=>node.name),['笔记本','台式机','DESKTOP-C']);
});

// Device pairing states: badges, pending banner, inline two-step actions.
const pairingModel=()=>({nodes:[
 {id:'node-self',name:'Self',local:true,ageSeconds:null,sessions:1,running:0,pairing:'self'},
 {id:'node-paired',name:'Paired',local:false,ageSeconds:2,sessions:null,running:null,pairing:'paired'},
 {id:'node-pending',name:'Pending',local:false,ageSeconds:2,sessions:null,running:null,pairing:'pending-in'},
 {id:'node-new',name:'New',local:false,ageSeconds:2,sessions:null,running:null,pairing:'unpaired'},
],peerCount:3,stale:false,pairing:{mode:'required',pairedCount:1,pendingIn:[{nodeId:'node-pending',name:'Pending'}],pendingOut:[],paired:[{nodeId:'node-paired',name:'Paired'}],trustedPeers:[],clusterSecretSet:false}});
test('pairing badges and pending banner show all three states with full node ids',()=>{
 const tree=app(pairingModel()).render();
 assert.equal(by(tree,'lm-networkPairPaired').length,1);
 assert.equal(by(tree,'lm-networkPairPending').length,1);
 assert.equal(by(tree,'lm-networkPairUnpaired').length,1);
 const banner=by(tree,'lm-networkPairBanner');
 assert.equal(banner.length,1);
 assert.match(text(banner[0]),/node-pending/);
 assert.match(text(tree),/需配对模式/);
});
test('pairing actions are inline two-step and report action plus node id',async()=>{
 const calls=[];
 const a=app(pairingModel(),{onPairing:async(action,nodeId)=>calls.push([action,nodeId]),onPairingMode:async(mode)=>calls.push(['mode',mode])});
 let tree=a.render();
 // select the unpaired device, arm request, confirm
 by(tree,'lm-networkNode')[3].props.onClick();tree=a.render();
 by(tree,'lm-networkPairRequest')[0].props.onClick();tree=a.render();
 assert.match(text(by(tree,'lm-networkPairConfirm')[0]),/node-new/);
 assert.match(text(tree),/可信网络/);
 await by(tree,'lm-networkPairExecute')[0].props.onClick();
 assert.deepEqual(calls,[['pairingRequest','node-new']]);
 // switching to open also needs the second step
 tree=a.render();
 by(tree,'lm-networkPairModeSwitch')[0].props.onClick();tree=a.render();
 assert.deepEqual(calls,[['pairingRequest','node-new']]);
 await by(tree,'lm-networkPairExecute')[0].props.onClick();
 assert.deepEqual(calls,[['pairingRequest','node-new'],['mode','open']]);
});
test('pending device detail offers accept and reject; paired offers revoke',()=>{
 const a=app(pairingModel(),{onPairing:async()=>{},onPairingMode:async()=>{}});
 let tree=a.render();
 by(tree,'lm-networkNode')[2].props.onClick();tree=a.render();
 assert.equal(by(tree,'lm-networkDetail')[0]&&by(tree,'lm-networkPairAccept').length>=1,true);
 assert.equal(by(tree,'lm-networkPairReject').length,1);
 by(tree,'lm-networkNode')[1].props.onClick();tree=a.render();
 assert.equal(by(tree,'lm-networkPairRevoke').length,1);
});

test('listener hints use only valid observed ports and never guess defaults', () => {
  const hint = self => networkWorkspaceView({self}).portHint;
  assert.equal(hint({discoveryPort:12345,port:56789}), 'UDP 12345、TCP 56789');
  assert.equal(hint({discoveryPort:null,port:56789}), 'TCP 56789');
  assert.equal(hint({discoveryPort:12345,port:null}), 'UDP 12345');
  assert.equal(hint({discoveryPort:0,port:65536}), '');
  assert.equal(hint(), '');
});
test('open mode still describes the shared secret and allowlist restrictions', () => {
  const value = networkWorkspaceView({self:{nodeId:'here',secured:true},peers:[],pairing:{mode:'open'}});
  const a = app(value);
  assert.match(text(a.render()),/未配对设备需共享口令/);
  value.pairing.trustedPeers=['remote'];
  assert.match(text(a.render()),/白名单.*共享口令/);
});
