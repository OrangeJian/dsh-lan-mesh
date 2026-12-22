import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, readFile, writeFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {ReclaimReportPane} from '../ui/shell/workspace-surfaces.mjs';

test('independent processes preserve every decision and refuse to overwrite corruption', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'mesh-report-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const file = join(dir,'report.json');
  const source = `
    import {createHostReclaimController} from '${new URL('../lib/host-reclaim.mjs',import.meta.url)}';
    const reportFile = process.argv[1];
    const controller = createHostReclaimController({
      reportFile, ledgerFile:reportFile+'.ledger', nodeId:'local', hostInstanceId:'host',
      store:{read(){},transact(){}}, stopProofSource:{readStopProof(){}}, authorizeExecution:()=>false
    });
    for(let i=0;i<6;i++) await controller.reclaim({executionId:process.argv[2]+'-'+i});
  `;
  const run = n => promisify(execFile)(process.execPath,['--input-type=module','-e',source,file,String(n)]);
  await Promise.all([1,2,3,4].map(run));
  assert.equal(Object.keys(JSON.parse(await readFile(file)).entries).length,24);
  await writeFile(file,'broken');
  await assert.rejects(run(5), /SyntaxError/);
  assert.equal(await readFile(file,'utf8'),'broken');
  await writeFile(file,'{"version":1,"entries":{}}');
  await run(6);
});

test('report only reads on demand and allows retry after an error',async () => {
  const state = [], calls = [];
  let i;
  const React = {useState(initial){const key=i++;return [key in state?state[key]:initial,v=>state[key]=v]}};
  const h = (tag,props,...children)=>({tag,props,children});
  const call = async endpoint => {
    calls.push(endpoint);
    if(calls.length===1) throw Error();
    return [{executionId:'run-a',status:'RETAINED',reason:'保留目录',at:new Date().toISOString()}];
  };
  function render(){i=0;return ReclaimReportPane({React,h,call})}
  const pane = render();
  assert.equal(calls.length,0);
  await pane.children[1].props.onClick();
  assert.match(JSON.stringify(render()),/读取失败/);
  await render().children[1].props.onClick();
  assert.match(JSON.stringify(render()),/保留目录/);
  assert.deepEqual(calls,['teamReclaimReport','teamReclaimReport']);
});
