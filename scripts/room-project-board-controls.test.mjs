import test from 'node:test';
import assert from 'node:assert/strict';
import {roomTaskBoardView} from '../ui/models/room-task-board.mjs';
import {RoomTaskBoard,RemoteProjectBoard} from '../ui/tasks/room-task-board.mjs';

const room={id:'app',name:'客户端',members:[
  {key:'a/human',nodeId:'a',sessionId:'human',name:'负责人'},
  {key:'b/qa',nodeId:'b',sessionId:'qa',name:'测试员'},
  {key:'c/dev',nodeId:'c',sessionId:'dev',name:'开发'},
],tasks:[]};

const project={
  id:'p1',roomId:'app',title:'新版发布',goal:'交付安装包',leaderKey:'c/dev',revision:7,status:'active',
  canManage:true,canClaim:true,canAssign:true,canReinvite:true,
  candidates:['b/qa','c/dev'],
  stall:{code:'CAPACITY',message:'成员正在执行其他任务，暂时无法承接。',attempts:3,at:'2026-12-16T00:00:00Z'},
  deliveryGap:{code:'PARTIAL_DELIVERY',attempts:1},
  items:[
    {id:'1',title:'兼容性验证',detail:'跑回归',workerKey:'b/qa',status:'review',summary:'验证通过',artifacts:[{type:'path',value:'logs/qa.txt'}],
      canAcceptItem:true,canRejectItem:true,canReport:false,canAssign:false},
    {id:'2',title:'打包',detail:'出安装包',workerKey:'',status:'claiming',dependsOn:['1'],
      canAcceptItem:false,canRejectItem:false,canReport:false,canAssign:true},
  ],
  history:[{at:'2026-12-15T10:00:00Z',round:1,summary:'首次交付',reason:'缺少报告'}],
};

/** A tiny hook harness: enough for these components, no DOM required.
 * Function components must actually be invoked, so every element is expanded
 * once and hook state is kept per component instance (path + key), which is
 * what lets a decision survive from one render to the next. */
function harness() {
  const stores = new Map();
  const cursor = new Map();
  let stack = [];
  const alloc = () => {
    const key = stack[stack.length - 1] ?? 'root';
    const idx = cursor.get(key) ?? 0;
    cursor.set(key, idx + 1);
    if (!stores.has(key)) stores.set(key, []);
    return {arr: stores.get(key), idx};
  };
  const React = {
    useState(init) {
      const {arr, idx} = alloc();
      if (arr.length <= idx) arr[idx] = typeof init === 'function' ? init() : init;
      return [arr[idx], v => { arr[idx] = typeof v === 'function' ? v(arr[idx]) : v; }];
    },
    useRef(init) {
      const {arr, idx} = alloc();
      if (arr.length <= idx) arr[idx] = {current: init};
      return arr[idx];
    },
    useEffect() {},
  };
  const h = (type, props, ...children) => ({type, props: props ?? {}, children: children.flat()});
  const expand = (node, path) => {
    if (node === null || node === undefined || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map((child, i) => expand(child, path + '/' + i));
    if (typeof node.type === 'function') {
      const key = path + '/' + (node.type.name || 'component') + ':' + (node.props?.key ?? '');
      if (!stores.has(key)) stores.set(key, []);
      cursor.set(key, 0);
      stack.push(key);
      let out;
      try { out = node.type({...node.props, h, React}); }
      finally { stack.pop(); }
      return expand(out, key);
    }
    return {...node, children: (node.children ?? []).map((child, i) => expand(child, path + '/' + i))};
  };
  const walk = node => {
    if (node === null || node === undefined || typeof node !== 'object') return [];
    if (Array.isArray(node)) return node.flatMap(walk);
    return [node, ...(node.children ?? []).flatMap(walk)];
  };
  const render = fn => {
    cursor.clear();
    stack = ['root'];
    try { return expand(fn(), 'root'); }
    finally { stack = []; }
  };
  const labels = tree => walk(tree).filter(n => n.type === 'button').map(n => n.children.flat().join(''));
  return {React, h, walk, render, labels};
}

function board(extra={}) {
  const kit=harness();
  const tree=kit.render(()=>RoomTaskBoard({h:kit.h,React:kit.React,modelOf:roomTaskBoardView,room,
    projects:[{...project,...extra}],self:{nodeId:'a',name:'本机'},onAction:async()=>({ok:true}),onRefresh:()=>{}}));
  return {...kit,tree};
}

test('item-level decisions and the two ways out of "nobody claimed" follow the server flags',()=>{
  const {tree,labels}=board();
  const all=labels(tree);
  assert.ok(all.includes('验收这项'),'an item the server allows accepting offers the control');
  assert.ok(all.includes('退回这项'));
  assert.ok(all.includes('指定承接人'),'an unclaimed item can be handed to a named承接人');
  assert.ok(all.includes('重新邀请认领'));
  // A project that is not in review must not offer project-level acceptance.
  assert.ok(!all.includes('验收通过'));
});

test('the assign confirmation names the authorized candidates and sends the chosen key',async()=>{
  const kit=harness();
  const sent=[];
  const tree=kit.render(()=>RoomTaskBoard({h:kit.h,React:kit.React,modelOf:roomTaskBoardView,room,projects:[project],
    self:{nodeId:'a',name:'本机'},onAction:async(action,p,input)=>{sent.push({action,input});return {ok:true};}}));
  const assign=kit.walk(tree).find(n=>n.type==='button'&&n.children.flat().join('')==='指定承接人');
  assert.ok(assign);
  assign.props.onClick();
  const confirm=kit.render(()=>RoomTaskBoard({h:kit.h,React:kit.React,modelOf:roomTaskBoardView,room,projects:[project],
    self:{nodeId:'a',name:'本机'},onAction:async(action,p,input)=>{sent.push({action,input});return {ok:true};}}));
  const select=kit.walk(confirm).find(n=>n.type==='select'&&n.props['aria-label']===undefined&&n.props.required===true);
  assert.ok(select,'the assign confirmation renders a picker');
  assert.deepEqual(select.children.filter(n=>n.type==='option').map(n=>n.props.value),['','b/qa','c/dev']);
  select.props.onChange({target:{value:'b/qa'}});
  const ready=kit.render(()=>RoomTaskBoard({h:kit.h,React:kit.React,modelOf:roomTaskBoardView,room,projects:[project],
    self:{nodeId:'a',name:'本机'},onAction:async(action,p,input)=>{sent.push({action,input});return {ok:true};}}));
  const submit=kit.walk(ready).find(n=>n.type==='button'&&n.children.flat().join('')==='确认指定');
  assert.ok(submit,'the confirmation is enabled once a承接人 is chosen');
  await submit.props.onClick();
  assert.equal(sent.length,1);
  assert.equal(sent[0].action,'assign');
  assert.equal(sent[0].input.workerKey,'b/qa');
  assert.equal(sent[0].input.itemId,'2');
});

test('a dependency shows its prerequisite and whether it has been accepted',()=>{
  const {tree,walk}=board();
  const text=walk(tree).map(n=>n.children.flat().filter(c=>typeof c==='string').join('')).join('|');
  assert.match(text,/前置分工：兼容性验证（待验收）/);
  const accepted=board({items:[{...project.items[0],status:'accepted'},{...project.items[1]}]});
  const after=accepted.walk(accepted.tree).map(n=>n.children.flat().filter(c=>typeof c==='string').join('')).join('|');
  assert.match(after,/前置分工：兼容性验证（已验收）/);
});

test('the ledger reason for a wait and a delivery gap is shown, never invented',()=>{
  const {tree,walk}=board();
  const text=walk(tree).map(n=>n.children.flat().filter(c=>typeof c==='string').join('')).join('|');
  assert.match(text,/等待恢复：成员正在执行其他任务，暂时无法承接。（已重试 3 次）/);
  assert.match(text,/目标卡片未送达全部成员（PARTIAL_DELIVERY）/);
  const quiet=board({stall:null,deliveryGap:null});
  const quietText=quiet.walk(quiet.tree).map(n=>n.children.flat().filter(c=>typeof c==='string').join('')).join('|');
  assert.ok(!/等待恢复/.test(quietText));
  assert.ok(!/未送达全部成员/.test(quietText));
});

test('a remote board offers only a version-pinned claim and never an acceptance',async()=>{
  const kit=harness();
  const claimed=[];
  const remote={id:'p1',roomId:'app',title:'新版发布',goal:'交付安装包',leaderKey:'c/dev',ownerKey:'a/human',
    status:'claiming',revision:9,generation:1,
    items:[
      {id:'1',title:'兼容性验证',workerKey:null,status:'claiming',canClaim:true,artifacts:[]},
      {id:'2',title:'打包',workerKey:'b/qa',status:'active',canClaim:false,summary:'进行中',artifacts:[]},
    ]};
  const tree=kit.render(()=>RemoteProjectBoard({h:kit.h,React:kit.React,room,projects:[remote],
    onRefresh:()=>{},onClaim:async(p,item)=>{claimed.push({id:p.id,itemId:item.id,generation:p.generation,revision:p.revision});}}));
  const all=kit.labels(tree);
  assert.deepEqual(all.filter(l=>l!=='刷新'),['认领'],'only the claimable item offers a control');
  for (const forbidden of ['验收通过','退回修改','批准方案','归档','提交成果','指定承接人']) {
    assert.ok(!all.includes(forbidden),forbidden+' must stay on the Leader device');
  }
  const claim=kit.walk(tree).find(n=>n.type==='button'&&n.children.flat().join('')==='认领');
  await claim.props.onClick();
  assert.deepEqual(claimed,[{id:'p1',itemId:'1',generation:1,revision:9}]);
});

test('a remote board states that acceptance belongs to the Leader and surfaces a read failure',()=>{
  const kit=harness();
  const tree=kit.render(()=>RemoteProjectBoard({h:kit.h,React:kit.React,room,projects:[],error:'连接不上负责人设备',refreshing:false,onRefresh:()=>{}}));
  const text=kit.walk(tree).map(n=>n.children.flat().filter(c=>typeof c==='string').join('')).join('|');
  assert.match(text,/验收由负责人完成/);
  assert.match(text,/看板读取失败：连接不上负责人设备/);
  const alert=kit.walk(tree).find(n=>n.props.role==='alert');
  assert.ok(alert,'a read failure is announced, not hidden');
});

test('a remote board explains a waiting item and names a project it could not read',()=>{
  const kit=harness();
  const remote={id:'p1',roomId:'app',title:'新版发布',status:'claiming',revision:9,generation:1,
    items:[
      {id:'1',title:'兼容性验证',workerKey:'b/qa',status:'review',dependsOn:[],artifacts:[]},
      {id:'2',title:'打包',workerKey:null,status:'waiting',dependsOn:['1'],canClaim:false,artifacts:[]},
    ]};
  const tree=kit.render(()=>RemoteProjectBoard({h:kit.h,React:kit.React,room,projects:[remote],
    skipped:[{id:'p0',code:'STALE_GENERATION'}],onRefresh:()=>{},onClaim:async()=>{}}));
  const text=kit.walk(tree).map(n=>n.children.flat().filter(c=>typeof c==='string').join('')).join('|');
  assert.match(text,/前置分工：兼容性验证（待验收）/);
  assert.match(text,/有 1 个项目暂时读不到（STALE_GENERATION）/);
  assert.deepEqual(kit.labels(tree).filter(l=>l!=='刷新'),[],'a waiting item offers nothing to press');
});

test('a project the read did not expand is listed without pretending to have items',()=>{
  const kit=harness();
  const tree=kit.render(()=>RemoteProjectBoard({h:kit.h,React:kit.React,room,
    projects:[{id:'p9',title:'历史项目',status:'accepted',revision:3,generation:1,items:[],itemCount:4,brief:true}],
    onRefresh:()=>{},onClaim:async()=>{}}));
  const text=kit.walk(tree).map(n=>n.children.flat().filter(c=>typeof c==='string').join('')).join('|');
  assert.match(text,/4 项分工/);
  assert.match(text,/未展开/);
  assert.deepEqual(kit.labels(tree).filter(l=>l!=='刷新'),[]);
});
