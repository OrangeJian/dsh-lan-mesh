/** Decisions apply to exactly the displayed project snapshot. The parent
 * refreshes from the room after an action. Never advance a lane locally. */
function RoomBoardCardContent({h,React,row,onAction}) {
  const {project,items} = row;
  const [choice,setChoice] = React.useState(null);
  const [draft,setDraft] = React.useState('');
  const [pending,setPending] = React.useState(false);
  const [error,setError] = React.useState('');
  const lock = React.useRef(false);
  const text = value => typeof value === 'string' ? value : '';
  const labels = {
    approve:['批准方案','确认批准'], accept:['验收通过','确认验收'], reject:['退回修改','确认退回','退回原因'],
    claim:['认领','确认认领'], report:['提交成果','确认提交','成果说明'], rework:['重新派发','确认派发'],
    archive:['归档','确认归档'], archiveRoom:['归档','确认归档'],
  };
  function choose(next) {
    setChoice(next);
    setDraft('');
    setError('');
  }
  async function submit() {
    const {action,itemId} = choice;
    if (lock.current || (labels[action][2] && !draft.trim())) return;
    lock.current = true;
    setPending(true);
    setError('');
    try {
      const input = itemId ? {itemId} : {};
      if (action === 'reject') input.reason = draft.trim();
      if (action === 'report') input.summary = draft.trim();
      const result = await onAction(action,project ?? {id:row.task.id,roomId:row.roomId},input);
      if (result?.ok === false) throw new Error(result.message || result.error?.message || result.code || '提交失败');
      choose(null);
    } catch (err) {
      setError(err?.message || '提交失败，请刷新后核对任务状态。');
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  function actions(available,item) {
    if (!onAction || !available.length) return null;
    const title = item?.title || row.title;
    if (!choice) {
      return h('div',{className:'lm-boardActions'},...available.map(action =>
        h('button',{key:action,type:'button',className:'lm-btn','aria-label':labels[action][0]+' · '+title,
          onClick:() => choose({action,itemId:item?.id})},labels[action][0])));
    }
    if (choice.itemId !== item?.id || !available.includes(choice.action)) return null;
    const [label,confirm,field] = labels[choice.action];
    return h('div',{className:'lm-boardConfirm','aria-busy':pending},
      h('strong',null,label+' · '+title),
      field ? h('label',null,field+'（必填）',h('textarea',{rows:3,required:true,autoFocus:true,disabled:pending,value:draft,
        onChange:e => setDraft(e.target.value)})) : null,
      error ? h('div',{role:'alert',className:'lm-boardReason'},error) : null,
      h('div',{className:'lm-boardActions'},
        h('button',{type:'button',className:'lm-btn',autoFocus:!field,disabled:pending || (!!field && !draft.trim()),onClick:submit},
          pending ? '提交中…' : confirm),
        h('button',{type:'button',className:'lm-btn',disabled:pending,onClick:() => choose(null)},'取消')));
  }
  if (!project) return actions(['archiveRoom']);

  const management = [];
  if (project.canManage === true) {
    if (project.status === 'pending') management.push('approve');
    if (project.status === 'review') management.push('accept','reject');
    if (project.status === 'accepted' && project.canArchive !== false) management.push('archive');
    if (project.canRework === true) management.push('rework');
  }
  function itemActions(item) {
    if (!['claiming','active','blocked'].includes(project.status)) return null;
    if (item.canReport === true) return actions(['report'],item);
    if (project.canClaim === true && item.status === 'claiming' && !item.workerKey) return actions(['claim'],item);
    return null;
  }
  const states = new Map([
    ['planned','待确认'],
    ['pending','待确认'], ['claiming','待认领'], ['ready','待开始'], ['queued','已排队'],
    ['active','进行中'], ['running','执行中'], ['blocked','受阻'], ['failed','失败'],
    ['review','待验收'], ['done','已提交'], ['succeeded','执行成功'], ['accepted','已验收'], ['archived','已归档'],
  ]);
  const history = Array.isArray(project.history) ? project.history.filter(entry => text(entry?.summary) || text(entry?.reason)) : [];
  return h('div',{className:'lm-boardBody'},
    text(project.goal) ? h('p',null,project.goal) : null,
    text(project.reason) ? h('p',{className:'lm-boardReason'},project.reason) : null,
    items.length ? h('h3',null,'任务分工') : null,
    ...items.map(item => h('div',{key:item.id,className:'lm-boardWork'},
      h('strong',null,text(item.title) || item.id),
      text(item.detail) ? h('p',null,item.detail) : null,
      h('small',{title:text(item.workerKey)},(item.workerName || '未分配')+' · '+(states.get(item.status) || text(item.status) || '状态未知')),
      text(item.summary) ? h('p',null,item.summary) : null,
      text(item.reason) ? h('p',{className:'lm-boardReason'},item.reason) : null,
      ...item.artifacts.map((a,i) => h('div',{key:i,className:'lm-boardArtifact'},
        h('small',null,text(a.type) || '证据'),h('code',null,a.value))),
      itemActions(item))),
    text(project.summary) ? h('div',null,h('h3',null,'交付成果'),h('p',null,project.summary)) : null,
    ...(Array.isArray(project.artifacts)?project.artifacts:[]).map((a,i)=>h('div',{key:'final-'+i,className:'lm-boardArtifact'},h('small',null,text(a.type)),h('code',null,text(a.value)))),
    management.length && Number.isSafeInteger(project.revision) ? h('small',null,'当前版本 v'+project.revision) : null,
    management.length && text(project.executionId) ? h('small',null,'执行记录 '+project.executionId) : null,
    management.length && text(project.resultHash) ? h('small',null,'成果指纹 '+project.resultHash) : null,
    actions(management),
    history.length ? h('details',{className:'lm-boardHistory'},
      h('summary',null,'历史记录 · '+history.length),
      ...history.map((entry,i) => h('div',{key:i},
        text(entry.at) ? h('small',null,entry.at) : null,
        text(entry.summary) ? h('p',null,entry.summary) : null,
        text(entry.reason) ? h('p',{className:'lm-boardReason'},'退回原因 · '+entry.reason) : null))) : null);
}

export function RoomTaskBoard(props) {
  const {h,React,room} = props;
  const [query,setQuery] = React.useState('');
  const [status,setStatus] = React.useState('all');
  const [assignee,setAssignee] = React.useState('all');
  const model = props.modelOf({rooms:room ? [room] : props.rooms,projects:room ? props.projects : undefined,self:props.self,query,status,assignee});
  const labels = {all:'全部状态',...model.labels};
  const defaultLanes = room ? ['pending','claiming','doing','blocked','review','done','archived'] : ['open','doing','blocked','done'];
  const lanes = Object.keys(model.labels)
    .filter(id => (defaultLanes.includes(id) || model.counts[id] > 0) && (model.activeStatus === 'all' || model.activeStatus === id))
    .map(id => model.groups.find(group => group.id === id) ?? {id,label:labels[id],rows:[]});
  const onAction = room && room.lifecycle?.status !== 'archived' && typeof props.onAction === 'function' ? props.onAction : undefined;
  const scope = room ? [room.name || room.id, ...Object.keys(model.labels).filter(id => model.counts[id] > 0)
    .map(id => labels[id]+' '+model.counts[id])].join(' · ') : '跨房间任务汇总 · 当前返回的 Room 任务；进入房间查看和核对，不代表 Team 执行或成果验收。';

  function renderRow(row) {
    const p = row.project;
    if (!p) {
      const card = props.renderTask ? props.renderTask(row) : h('button',{
        key:row.key,type:'button',className:'lm-roomRow lm-boardRow lm-taskBoardRow',
        onClick:() => props.onOpenRoom?.(row.roomId),'aria-label':row.title+' · '+row.roomName+' · 进入房间'},
        h('div',{className:'lm-taskBoardRowHead'},h('strong',null,row.title),h('span',null,row.statusLabel)),
        h('div',null,row.roomName+' · '+row.roomId+(row.archived ? ' · 已归档' : '')),
        h('small',null,row.assigneeName+' · '+row.device+' · '+row.updatedAt),
        row.detail ? h('div',{className:'lm-taskBoardPreview'},row.detail) : null);
      if (!onAction || props.canArchiveRoom !== true || row.status !== 'done') return card;
      return h('div',{key:row.key,className:'lm-boardLegacy'},card,
        h(RoomBoardCardContent,{key:row.key,h,React,row,onAction}));
    }
    // Keep the native card expanded across refreshes. Reset any decision UI
    // if the project, fixed result or permission scope has changed.
    const snapshot = JSON.stringify([row.key,p.revision,p.status,p.executionId,p.resultHash,
      !!onAction,p.canManage,p.canArchive,p.canRework,p.canClaim,row.items.map(i => [i.id,i.status,i.workerKey,i.canReport])]);
    return h('details',{key:row.key,className:'lm-boardProject'},
      h('summary',null,
        h('strong',null,row.title),
        h('small',{title:p.leaderKey},[row.assigneeName,row.statusLabel,row.items.length ? row.items.length+' 项分工' : ''].filter(Boolean).join(' · ')),
        typeof p.summary === 'string' && p.summary ? h('span',{className:'lm-taskBoardPreview'},p.summary) : null),
      h(RoomBoardCardContent,{key:snapshot,h,React,row,onAction}));
  }

  return h('section',{className:'lm-roomTaskBoard'},
    h('header',null,h('h1',null,'任务看板'),props.onRefresh ? h('button',{
      type:'button',className:'lm-btn',disabled:props.refreshing === true,'aria-busy':props.refreshing === true ? 'true' : undefined,
      onClick:props.onRefresh},props.refreshing === true ? '刷新中…' : '刷新') : null),
    h('p',{className:'lm-taskBoardScope'},scope),
    h('div',{className:'lm-taskBoardFilters'},
      h('input',{type:'search',value:query,'aria-label':'搜索房间任务',placeholder:'搜索任务、成果或负责人',onChange:e => setQuery(e.target.value)}),
      h('select',{value:model.activeStatus,'aria-label':'任务状态',onChange:e => setStatus(e.target.value)},
        ...Object.keys(labels).filter(id => id === 'all' || model.counts[id] > 0).map(id =>
          h('option',{key:id,value:id},labels[id]+' '+model.counts[id]))),
      h('select',{value:model.activeAssignee,'aria-label':'任务负责人',onChange:e => setAssignee(e.target.value)},
        h('option',{value:'all'},'全部负责人'),...model.assignees.map(a => h('option',{key:a.key,value:a.key},a.label)))),
    h('div',{className:'lm-taskBoardLanes',role:'region','aria-label':'任务状态泳道',tabIndex:0},
      ...lanes.map(group => h('section',{key:group.id,className:'lm-taskBoardGroup','data-lane':group.id},
        h('h2',null,group.label+' '+group.rows.length),
        group.rows.length === 0 ? h('small',{className:'lm-laneEmpty'},'暂无任务') : null,
        ...group.rows.map(renderRow)))));
}
