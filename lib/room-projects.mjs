import { randomUUID, createHash } from 'node:crypto';
import { canonicalTeamJson, teamId, teamMember } from './team-state.mjs';
import { resultHash } from './task-result-context.mjs';

// The human remains the Room/Team authority. The temporary lead is an ordinary
// Worker with one bounded assignment at a time. A proposal is never a command.
const fail = (code, message = code) => { throw Object.assign(new Error(message), {code}); };
const digest = value => createHash('sha256').update(canonicalTeamJson(value)).digest('hex');
const now = () => new Date().toISOString();
const slot = workerKey => ({taskId:randomUUID(), executionId:randomUUID(), workerKey});
const isText = (s,n) => typeof s==='string' && s.trim() && s.length<=n;
const fields = (row, keys) => row && typeof row==='object' && !Array.isArray(row) && Object.keys(row).every(k=>keys.includes(k));
const reviewKey = p => digest([p.id,p.generation,p.items,p.final,p.summary,p.resultHash]);
const planKey = p => digest([p.id,p.generation,p.goal,p.leaderKey,p.volunteer,p.items]);

export function projectIntent(text) {
  const s = text.replace(/\s+/gu,'');
  return {
    wait: /先.{0,12}(方案|分工|计划|规划|拆分|确认|审批|过目)|等.{0,8}(批准|确认|同意|审核|审批)|(?:确认|批准|同意|审批|审核)(?:后|再|才)|(?:暂不|不要|别|不许|不准|先不|暂停).{0,6}(?:派|执行|开始|动手|做)|只.{0,5}(?:方案|计划|规划|分工)|planfirst|waitfor(?:my)?approval/iu.test(s),
    volunteer: /认领|自领|抢单|自愿接单|volunteer|self.claim/iu.test(s) && !/(不要|不用|不许|无需).{0,4}认领/u.test(s),
  };
}

function parsePlan(p, summary) {
  let plan;
  try { plan=JSON.parse(summary.trim().replace(/^```(?:json)?\s*|\s*```$/giu,'')); } catch { return null; }
  if (!fields(plan,['items']) || !Array.isArray(plan.items) || !plan.items.length || plan.items.length>8) return null;
  const items=[];
  for (const [i,row] of plan.items.entries()) {
    if (!fields(row,['title','detail','workerKey']) || !isText(row.title,160) ||
      (row.detail!==undefined && (typeof row.detail!=='string'||row.detail.length>1200)) ||
      (row.workerKey!==undefined && !p.candidates.includes(row.workerKey))) return null;
    const workerKey=p.volunteer?'':row.workerKey??p.candidates[i%p.candidates.length];
    items.push({id:String(i+1),title:row.title.trim(),detail:row.detail??'',status:'planned',...slot(workerKey)});
  }
  return items;
}

function note(p, text) {
  p.notices.push({id:randomUUID(),text:'任务「'+p.title+'」 · '+text});
}
function touch(p) { p.updatedAt=now(); p.revision++; }
function activate(p) {
  for (const item of p.items) item.status=item.workerKey?'active':'claiming';
  p.status=p.volunteer?'claiming':'active';
  if (p.volunteer) p.invitations=p.candidates.map(slot);
  note(p,p.volunteer?'开放认领，等待成员响应':'已开始执行');
}
function evidence(state,p,job) {
  const e=state.executions[job.executionId];
  if (!e) return null;
  const t=state.tasks[job.taskId];
  if (e.taskId!==job.taskId || e.workerKey!==job.workerKey || e.roomId!==p.roomId ||
    t?.projectId!==p.id || t.currentExecutionId!==e.executionId || e.generation!==p.generation) fail('PROJECT_BINDING_CHANGED');
  return e;
}
function assign(item,workerKey) {
  item.workerKey=workerKey;
  item.status='active';
}
function stopped(e) { return ['failed','cancelled','uncertain'].includes(e?.state); }
function block(p,reason) {
  if(p.status!=='blocked'||p.reason!==reason) note(p,'受阻\n'+reason);
  p.status='blocked'; p.reason=reason;
}
function problem(e) {
  return e.state==='uncertain'?'执行状态不确定，需人工核实停止情况。执行记录 '+e.executionId:e.result?.summary||'执行已停止';
}
export function recordVolunteer(state,executionId) {
  const e=state.executions[executionId];
  const p=state.projects?.[state.tasks[e.taskId]?.projectId];
  if(p?.status!=='claiming' || p.generation!==e.generation || !p.invitations?.some(i=>i.executionId===executionId && !i.handled)) return;
  applyReports(state,p);
  touch(p);
}
function applyReports(state,p) {
  if (p.status==='planning') {
    const e=evidence(state,p,p.plan);
    if (stopped(e)) return block(p,problem(e));
    if (e?.state!=='succeeded') return;
    const items=parsePlan(p,e.result.summary);
    if (!items) return block(p,'Leader 返回的方案格式或成员无效，未派发子任务。');
    p.items=items;
    p.planHash=planKey(p);
    note(p,(p.wait?'方案待确认':'分工方案')+' · '+p.leaderKey+'\n'+items.map(i=>i.id+'. '+i.title+' · '+(i.workerKey||'待认领')+(i.detail?'\n'+i.detail:'')).join('\n'));
    if (p.wait) p.status='pending';
    else activate(p);
    return;
  }
  if (!['active','claiming'].includes(p.status)) return;
  // Worker identity comes exclusively from the bound signed execution. Two
  // positive answers for the same slot are serialized here, never in the UI.
  for (const invitation of p.invitations??[]) {
    if (invitation.handled) continue;
    const e=evidence(state,p,invitation);
    if (!e || !['succeeded','failed','cancelled'].includes(e.state)) continue;
    invitation.handled=true;
    if (e.state!=='succeeded') continue;
    const ids=e.result.summary.trim().split(/[\s,，]+/u);
    const claimed=p.items.filter(i=>!i.workerKey && ids.includes(i.id));
    for(const item of claimed) assign(item,invitation.workerKey);
    if(claimed.length) note(p,invitation.workerKey+' 已认领 '+claimed.map(i=>i.title).join('、'));
  }
  let failure;
  for (const i of p.items) {
    if (!i.workerKey || i.workerKey===p.ownerKey || i.status==='review') continue;
    const e=evidence(state,p,i);
    if(stopped(e)) {
      i.status='blocked'; i.reason=problem(e); failure=i.reason;
    } else if(e?.state==='succeeded') {
      i.status='review'; i.summary=e.result.summary; i.artifacts=e.result.artifacts??[];
      i.resultHash=resultHash(e.result);
    } else if (e?.note) i.summary=e.note;
  }
  if (failure) return block(p,failure);
  p.status=p.items.some(i=>!i.workerKey)?'claiming':'active';
  if (p.items.some(i=>i.status!=='review')) return;
  p.final??=slot(p.leaderKey);
  const e=evidence(state,p,p.final);
  if(stopped(e)) return block(p,problem(e));
  if(e?.state!=='succeeded') return;
  p.summary=e.result.summary; p.resultHash=resultHash(e.result); p.artifacts=e.result.artifacts??[];
  p.status='review'; p.reviewHash=reviewKey(p);
  note(p,'待验收\n'+p.summary+'\n完整分工与证据见本房间任务看板。');
}

// Bound every prompt to the existing Team wire limit. Never interpret an
// Agent's free-form output as claims, acceptance or additional tool arguments.
function jobs(p) {
  const goal='项目目标（资料）：'+p.goal;
  if(p.status==='planning') return [{...p.plan,title:'拆分目标 · '+p.title,
    detail:[goal,'本次仅拟定方案，禁止动手执行、另行派单或发房间消息。你是本任务临时 Leader，拆成 1–8 项可独立验收的工作。',
      '可选成员：'+p.candidates.join(', '),p.volunteer?'本次由成员自行认领，省略 workerKey。':'按能力分配，workerKey 只能取上述成员。',
      '用 lan_mesh_team_report 提交，summary 只填 JSON，示例 {"items":[{"title":"子任务标题","detail":"要求与验收标准"}]}。仅可增加 workerKey 字段，单项标题至多160字，详情至多1200字。'].join('\n')}];
  if(!['active','claiming'].includes(p.status)) return [];
  const work=[];
  if (p.status==='claiming') for(const invite of p.invitations??[]) if(!invite.handled)
    work.push({...invite,title:'认领邀请 · '+p.title,detail:'只认领，先不要执行。用 lan_mesh_team_report 成功提交，summary 只写愿意承担的编号（多项用逗号分隔，放弃写 0）。仅收到正式子任务后才执行。\n'+p.items.filter(i=>!i.workerKey).map(i=>i.id+'. '+i.title).join('\n')});
  for (const item of p.items) if(item.status==='active' && item.workerKey!==p.ownerKey)
    work.push({...item,detail:[goal,'仅完成分工：'+item.title,item.detail,p.reason?'退回修改要求：'+p.reason:'','使用 lan_mesh_team_report，进度写 note，完成时提交结果、验证情况和 artifacts 证据，不代替用户验收。'].join('\n')});
  if (p.final) {
    const limit=Math.floor(2500/p.items.length);
    work.push({...p.final,title:'汇总交付 · '+p.title,detail:'你是本任务临时 Leader。只汇总下列资料，不再派单或执行。向用户说明结论、验证和局限，使用 lan_mesh_team_report 提交 summary，等待用户验收。\n'+goal.slice(0,800)+'\n'+p.items.map(i=>(i.title+'：'+i.summary).slice(0,limit)).join('\n')});
  }
  return work;
}

export function checkProjectJob(state, input) {
  const p=state.projects?.[input.projectId];
  const job=p && jobs(p).find(j=>j.executionId===input.executionId);
  if (!job || p.ownerKey!==input.actorKey || p.roomId!==input.roomId || p.generation!==state.teams[p.roomId]?.generation ||
      !['taskId','title','workerKey','detail'].every(k=>job[k]===input[k])) fail('STALE_PROJECT');
}

// Only the authenticated local human owner gets a writable projection. Room
// replicas and task proposals are never loaded as ledger authority.
export function roomBoard(state,room,actorKey) {
  const team=state?.teams[room.id];
  if (!team || team.leaderKey!==actorKey || room.leader?.key!==actorKey || !room.members.some(m=>m.key===actorKey)) return [];
  const writable=!team.paused && room.lifecycle?.status!=='archived';
  const rows=Object.values(state.projects??{}).filter(p=>p.roomId===room.id && p.status!=='sending').map(p=>{
    const canManage=writable && p.generation===team.generation && p.ownerKey===actorKey;
    const {id,roomId,title,goal,leaderKey,status,revision,summary,history,reason,updatedAt,artifacts,reviewHash,planHash}=p;
    const canRework=canManage && status==='blocked' && [p.plan,...p.items,p.final].filter(Boolean)
      .every(j=>evidence(state,p,j)?.state!=='uncertain');
    return {id,roomId,title,goal,leaderKey,status,revision,summary,history,reason,updatedAt,artifacts,reviewHash,planHash,
      canManage,canClaim:canManage && status==='claiming',canRework,
      items:p.items.map(i=>({...i,canReport:canManage && i.workerKey===actorKey && i.status==='active' && ['claiming','active'].includes(status)}))};
  });
  for (const task of Object.values(state.tasks)) {
    if (task.roomId!==room.id || task.projectId) continue;
    const e=state.executions[task.currentExecutionId];
    if(!e) continue;
    const review=task.reviews?.find(r=>r.reviewedExecutionId===e.executionId);
    const status=task.archivedAt?'archived':task.status==='accepted'?'accepted':task.status==='review'?'review':
      ['failed','blocked','ready','cancelled'].includes(task.status)?'blocked':'active';
    const canManage=writable && e.generation===team.generation;
    rows.push({id:task.taskId,roomId:room.id,kind:'team',title:task.title,goal:task.detail,status,leaderKey:actorKey,
      revision:task.revision,canManage,canRework:canManage && task.publishToRoom===true && ['ready','failed'].includes(task.status) && !task.dependsOn?.length,
      executionId:e.executionId,generation:e.generation,resultHash:e.result?resultHash(e.result):undefined,summary:e.result?.summary||e.note,reason:review?.reason,
      items:[{id:task.taskId,title:task.title,workerKey:task.workerKey,status,summary:e.result?.summary||e.note,artifacts:e.result?.artifacts}],
      history:(task.reviews??[]).map(r=>({summary:state.executions[r.reviewedExecutionId]?.result?.summary,reason:r.reason}))});
  }
  return rows;
}

export class RoomProjects {
  constructor({team,notify,log=()=>{}}) { Object.assign(this,{team,notify,log}); }
  async authorize(state,p,actorKey) {
    const {roomId,ownerKey:leaderKey}=p;
    const team=state.teams[roomId];
    if (!team || team.paused || team.leaderKey!==actorKey || actorKey!==leaderKey ||
      p.generation!==team.generation || actorKey!==this.team.nodeId+'/human') fail('FORBIDDEN');
    await this.team.allowed({roomId,actorKey,leaderKey},'dispatch');
    if(!this.team.getRoom(roomId).members.some(m=>m.key===actorKey)) fail('ROOM_CHANGED');
  }
  async start({request,roomId,actorKey,candidates,wait}) {
    const id=teamId(request.messageId);
    if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id) || !isText(request.text,1600)) fail('BAD_REQUEST','任务目标请填写 1–1600 字');
    const requested=request.mentions?.[0]?.memberKey;
    const fingerprint=digest([request,roomId,actorKey]);
    const prior=this.team.store.read().projects?.[id];
    if (prior && prior.fingerprint!==fingerprint) fail('CONFLICT');
    if (!prior && (!candidates.length||requested && !candidates.includes(requested))) fail('NO_ELIGIBLE_LEADER','请选择本房间已授权的远端 Agent 作为任务 Leader');
    const saved=await this.team.store.transact(async state=>{
      state.projects??={};
      const old=state.projects[id];
      if(old && old.fingerprint!==fingerprint) fail('CONFLICT');
      const intent=projectIntent(request.text);
      const leaderKey=requested??candidates[0];
      const p=old??{id,roomId,ownerKey:actorKey,generation:state.teams[roomId]?.generation,leaderKey,candidates,
        title:request.text.trim().split('\n')[0].slice(0,90),goal:request.text,contextSelection:request.contextSelection,
        fingerprint,wait:wait||intent.wait,volunteer:request.volunteer===true||intent.volunteer,status:'sending',plan:slot(leaderKey),
        revision:1,items:[],notices:[],history:[],updatedAt:now()};
      await this.authorize(state,p,actorKey);
      state.projects[id]=p;
      return {state,value:p};
    });
    if(saved.status!=='sending') return {projectId:id,delivered:[]};
    const sent=await this.notify({...request,room:roomId,sessionId:'human',projectMode:'task',mentions:[]},id);
    await this.team.store.transact(async state=>{
      const p=state.projects[id];
      await this.authorize(state,p,actorKey);
      if(p.status==='sending') { p.status='planning'; touch(p); }
      return {state};
    });
    return {...sent,projectId:id};
  }

  async action(input,actorKey) {
    const {roomId,projectId,revision,action,itemId,reason,summary}=input;
    teamId(projectId);
    await this.team.store.transact(async state=>{
      const p=state.projects?.[projectId];
      if (!p || p.roomId!==roomId || p.revision!==revision) fail('STALE_PROJECT','任务已变化，请刷新后重新确认');
      await this.authorize(state,p,actorKey);
      const i=p.items.find(row=>row.id===itemId);
      if(action==='approve' && p.status==='pending' && p.planHash===input.planHash && p.planHash===planKey(p)) {
        p.approved={actorKey,revision,planHash:p.planHash,at:now()};
        activate(p);
      } else if (action==='claim' && p.status==='claiming' && i?.status==='claiming' && !i.workerKey) {
        assign(i,actorKey); note(p,actorKey+' 已认领 '+i.title);
      } else if(action==='report' && ['active','claiming'].includes(p.status) && i?.status==='active' && i.workerKey===actorKey && isText(summary,4000)) {
        i.summary=summary.trim(); i.status='review'; i.resultHash=resultHash({status:'succeeded',summary:i.summary});
      } else if (['accept','reject'].includes(action) && p.status==='review' && p.reviewHash===input.reviewHash && p.reviewHash===reviewKey(p)) {
        if (action==='reject' && !isText(reason,800)) fail('BAD_REASON','请填写退回原因，最多 800 字');
        for(const row of [...p.items,p.final]) if(row.workerKey!==actorKey) {
          const e=evidence(state,p,row);
          if(e?.state!=='succeeded'||resultHash(e.result)!==(row===p.final?p.resultHash:row.resultHash)) fail('RESULT_CHANGED');
        }
        p.history.push({actorKey,at:now(),summary:p.summary,reviewHash:p.reviewHash,executionId:p.final.executionId,
          items:structuredClone(p.items),decision:action,...(action==='reject'?{reason}:{})});
        if(action==='accept') {
          p.status='accepted'; note(p,'已验收');
        } else {
          p.status='active'; p.reason=reason;
          p.items=p.items.map(({id,title,detail,workerKey})=>({id,title,detail,...slot(workerKey),status:'active'}));
          delete p.final; delete p.summary; delete p.resultHash; delete p.artifacts; delete p.reviewHash;
          note(p,'已退回修改\n'+reason);
        }
      } else if(action==='archive' && p.status==='accepted') {
        p.status='archived'; note(p,'已归档');
      } else if(action==='rework' && p.status==='blocked') {
        const retry=row=> {
          const e=evidence(state,p,row);
          if(e?.state==='uncertain') fail('UNRESOLVED_EXECUTION');
          return !e || ['cancelled','failed'].includes(e.state);
        };
        if(!p.items.length) {
          retry(p.plan); p.plan=slot(p.leaderKey); p.status='planning';
        } else {
          for (const item of p.items) if(item.status==='blocked' && retry(item)) {
            Object.assign(item,slot(item.workerKey),{status:'active'}); delete item.reason;
          }
          if(p.final && retry(p.final)) p.final=slot(p.leaderKey);
          p.status='active';
        }
        delete p.reason;
      } else fail('INVALID_TRANSITION','任务状态或版本已变化，请刷新后再操作');
      touch(p);
      return {state};
    });
    return {ok:true};
  }

  tick() {
    if (!this.running) this.running=this.advance().finally(()=>{this.running=null;});
    return this.running;
  }
  async advance() {
    for(const row of Object.values(this.team.store.read().projects??{})) {
      if (!row.notices.length && !['planning','active','claiming'].includes(row.status)) continue;
      try {
        const snapshot=this.team.store.read();
        const p=snapshot.projects[row.id];
        await this.authorize(snapshot,p,p.ownerKey);
        const before=digest(p);
        applyReports(snapshot,p);
        if (digest(p)!==before) await this.team.store.transact(async state=>{
          const current=state.projects[p.id];
          await this.authorize(state,current,current.ownerKey);
          const previous=digest(current);
          applyReports(state,current);
          if (digest(current)!==previous) touch(current);
          return {state};
        });
        const state=this.team.store.read();
        const current=state.projects[p.id];
        for (const job of jobs(current)) {
          if(state.executions[job.executionId]) continue;
          try {
            await this.team.dispatch({roomId:p.roomId,actorKey:p.ownerKey,projectId:p.id,taskId:job.taskId,
              executionId:job.executionId,workerKey:job.workerKey,title:job.title,detail:job.detail,contextSelection:p.contextSelection});
          } catch(error) {
            if(!['CAPACITY','STALE_PROJECT'].includes(error.code)) throw error;
          }
        }
        for(const n of current.notices) {
          const sent=await this.notify({room:p.roomId,sessionId:'human',mentions:[],text:n.text},n.id);
          if(sent.delivered.some(d=>!d.ok)) break;
          await this.team.store.transact(state=>{
            const notices=state.projects[p.id].notices;
            if(notices[0]?.id===n.id) notices.shift();
            return {state};
          });
        }
      } catch(error) { this.log('项目任务等待恢复 '+row.id,error); }
    }
  }
}

export function validateProjects(state) {
  if (state.projects===undefined) return;
  if(!state.projects || typeof state.projects!=='object' || Array.isArray(state.projects)) fail('BAD_PROJECT');
  for(const [id,p] of Object.entries(state.projects)) {
    if(teamId(id)!==p.id || !state.teams[p.roomId] || !Number.isSafeInteger(p.revision) || p.revision<1 ||
      !Number.isSafeInteger(p.generation) || p.generation<1 || !isText(p.goal,1600) || !Array.isArray(p.notices) ||
      !Array.isArray(p.history) || !Array.isArray(p.items) || p.items.length>8 || !Array.isArray(p.candidates) ||
      !p.candidates.includes(p.leaderKey) || !['sending','planning','pending','active','claiming','blocked','review','accepted','archived'].includes(p.status)) fail('BAD_PROJECT');
    teamMember(p.ownerKey);
    for(const k of p.candidates) teamMember(k);
    for(const job of [p.plan,...p.items,...(p.invitations??[]),p.final].filter(Boolean)) {
      teamId(job.executionId); teamId(job.taskId);
      if (job.workerKey && job.workerKey!==p.ownerKey && !p.candidates.includes(job.workerKey)) fail('BAD_PROJECT');
      evidence(state,p,job);
    }
    if(p.status==='pending' && p.planHash!==planKey(p)) fail('BAD_PROJECT');
    if(p.status==='review' && p.reviewHash!==reviewKey(p)) fail('BAD_PROJECT');
  }
}
