/** Scroll one lane into view inside the board; false when it is not rendered.
 * Purely a view move: it never changes which lane a card belongs to. */
export function revealLane(root, laneId) {
  const node = root?.querySelector?.('.lm-taskBoardLanes [data-lane="' + laneId + '"]');
  if (!node) return false;
  node.scrollIntoView?.({ block:'nearest', inline:'start' });
  node.focus?.({ preventScroll:true });
  return true;
}

/** Scroll one project card into view; false when it is not rendered. */
export function revealProject(root, projectId) {
  const node = root?.querySelector?.('.lm-roomTaskBoard [data-project="' + projectId + '"]');
  if (!node) return false;
  node.scrollIntoView?.({ block:'nearest', inline:'start' });
  node.focus?.({ preventScroll:true });
  return true;
}

/** What the reader is waiting for, in the words the ledger already uses.
 * It describes the server state; it never predicts the next one. */
function waitingNote(status) {
  if (status === 'planning') return 'Agent 正在拆分任务，方案出来后在这里等你确认。';
  if (status === 'queued') return '已排队，等待执行。';
  if (status === 'running' || status === 'active') return '执行中，等待 Agent 回报成果。';
  return '';
}

/** Decisions apply to exactly the displayed project snapshot. The parent
 * refreshes from the room after an action. Never advance a lane locally. */
function RoomBoardCardContent({h,React,row,onAction,onRefresh}) {
  const {project,items} = row;
  const [choice,setChoice] = React.useState(null);
  const [draft,setDraft] = React.useState('');
  const [pending,setPending] = React.useState(false);
  const [error,setError] = React.useState('');
  const [expanded,setExpanded] = React.useState({});
  const lock = React.useRef(false);
  const composing = React.useRef(false);
  const text = value => typeof value === 'string' ? value : '';
  // Long text stays readable in a narrow lane: clamped by default, expanded on
  // demand. The full text is always in the DOM, so nothing is ever lost.
  function longText(key,value,className) {
    const body = text(value);
    if (!body) return null;
    const long = body.length > 160 || body.split('\n').length > 4;
    const open = expanded[key] === true;
    return h('div',{key,className:'lm-boardText'},
      h('p',{className:[className,long && !open ? 'lm-boardClamp' : ''].filter(Boolean).join(' ')},body),
      long ? h('button',{type:'button',className:'lm-btn lm-boardMore','aria-expanded':open,
        onClick:() => setExpanded(current => ({...current,[key]:!open}))},open ? '收起' : '展开全部') : null);
  }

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
    return h('div',{className:'lm-boardConfirm','aria-busy':pending,onKeyDown:e => {
      // A Chinese IME owns Enter and Escape while a candidate is open; the
      // confirmation must wait for the composition to finish.
      if (composing.current === true || e.nativeEvent?.isComposing === true || e.nativeEvent?.keyCode === 229 || e.keyCode === 229) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!pending) choose(null); return; }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); void submit(); }
    }},
      h('strong',null,label+' · '+title),
      field ? h('label',null,field+'（必填）',h('textarea',{rows:3,required:true,autoFocus:true,disabled:pending,value:draft,
        'aria-keyshortcuts':'Control+Enter Meta+Enter',
        onCompositionStart:() => { composing.current = true; },
        onCompositionEnd:() => { composing.current = false; },
        onChange:e => setDraft(e.target.value)})) : null,
      error ? h('div',{role:'alert',className:'lm-boardReason'},error,
        // Nothing is advanced locally, so a failed decision is re-read from
        // the room instead of guessed at.
        onRefresh ? h('button',{type:'button',className:'lm-btn',disabled:pending,onClick:onRefresh},'刷新状态') : null) : null,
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
  // Only the planning step is a project-wide wait; per-item waits belong to the
  // item that is actually queued or running.
  const projectWaiting = project.status === 'planning' ? waitingNote('planning') : '';
  return h('div',{className:'lm-boardBody'},
    longText('goal',project.goal),
    projectWaiting ? h('p',{className:'lm-boardWaiting'},projectWaiting) : null,
    text(project.reason) ? h('p',{className:'lm-boardReason'},project.reason) : null,
    items.length ? h('h3',null,'任务分工') : null,
    ...items.map(item => h('div',{key:item.id,className:'lm-boardWork'},
      h('strong',null,text(item.title) || item.id),
      longText('detail-'+item.id,item.detail),
      h('small',{title:text(item.workerKey)},(item.workerName || '未分配')+' · '+(states.get(item.status) || text(item.status) || '状态未知')),
      longText('summary-'+item.id,item.summary),
      text(item.reason) ? h('p',{className:'lm-boardReason'},item.reason) : null,
      ...item.artifacts.map((a,i) => h('div',{key:i,className:'lm-boardArtifact'},
        h('small',null,text(a.type) || '证据'),h('code',null,a.value))),
      !text(item.summary) && waitingNote(item.status) ? h('small',{className:'lm-boardWaiting'},waitingNote(item.status)) : null,
      itemActions(item))),
    text(project.summary) ? h('div',null,h('h3',null,'交付成果'),longText('final',project.summary)) : null,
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
  const [locate,setLocate] = React.useState('');
  const [lane,setLane] = React.useState('');
  const model = props.modelOf({rooms:room ? [room] : props.rooms,projects:room ? props.projects : undefined,self:props.self,query,status,assignee});
  const labels = {all:'全部状态',...model.labels};
  const defaultLanes = room ? ['pending','claiming','doing','blocked','review','done','archived'] : ['open','doing','blocked','done'];
  const lanes = Object.keys(model.labels)
    .filter(id => (defaultLanes.includes(id) || model.counts[id] > 0) && (model.activeStatus === 'all' || model.activeStatus === id))
    .map(id => model.groups.find(group => group.id === id) ?? {id,label:labels[id],rows:[]});
  const onAction = room && room.lifecycle?.status !== 'archived' && typeof props.onAction === 'function' ? props.onAction : undefined;
  const scope = room ? [room.name || room.id, ...Object.keys(model.labels).filter(id => model.counts[id] > 0)
    .map(id => labels[id]+' '+model.counts[id])].join(' · ') : '跨房间任务汇总 · 当前返回的 Room 任务；进入房间查看和核对，不代表 Team 执行或成果验收。';
  // Locating a project only moves the view: it opens the card the server
  // already sent and never changes a lane, a permission or a decision.
  const projectRows = model.rows.filter(row => row.project);
  const focusId = locate === '' ? (props.focusProjectId ?? '') : (locate === 'all' ? '' : locate);
  React.useEffect?.(() => {
    if (!focusId) return;
    try { revealProject(globalThis.document, focusId); } catch { /* view-only */ }
  },[focusId]);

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
        h(RoomBoardCardContent,{key:row.key,h,React,row,onAction,onRefresh:props.onRefresh}));
    }
    // Keep the native card expanded across refreshes. Reset any decision UI
    // if the project, fixed result or permission scope has changed.
    const snapshot = JSON.stringify([row.key,p.revision,p.status,p.executionId,p.resultHash,
      !!onAction,p.canManage,p.canArchive,p.canRework,p.canClaim,row.items.map(i => [i.id,i.status,i.workerKey,i.canReport])]);
    const focused = focusId === p.id;
    return h('details',{key:row.key,className:'lm-boardProject'+(focused ? ' lm-boardFocused' : ''),
      'data-project':p.id,'data-focused':focused ? 'true' : 'false',open:focused ? true : undefined,
      // A reader who folds the located card has left the focus, so the next
      // poll must not fold it back open.
      onToggle:event => { if (focused && event.currentTarget?.open === false) setLocate('all'); }},
      h('summary',null,
        h('strong',null,row.title),
        h('small',{title:p.leaderKey},[row.assigneeName,row.statusLabel,row.items.length ? row.items.length+' 项分工' : ''].filter(Boolean).join(' · ')),
        typeof p.summary === 'string' && p.summary ? h('span',{className:'lm-taskBoardPreview'},p.summary) : null),
      h(RoomBoardCardContent,{key:snapshot,h,React,row,onAction,onRefresh:props.onRefresh}));
  }

  return h('section',{className:'lm-roomTaskBoard'},
    h('header',null,h('h1',null,'任务看板'),props.onRefresh ? h('button',{
      type:'button',className:'lm-btn',disabled:props.refreshing === true,'aria-busy':props.refreshing === true ? 'true' : undefined,
      onClick:props.onRefresh},props.refreshing === true ? '刷新中…' : '刷新') : null),
    props.error ? h('div',{role:'alert',className:'lm-error lm-note'},'看板刷新失败：'+props.error) : null,
    h('p',{className:'lm-taskBoardScope'},scope),
    h('div',{className:'lm-taskBoardFilters'},
      h('input',{type:'search',value:query,'aria-label':'搜索房间任务',placeholder:'搜索任务、成果或负责人',onChange:e => setQuery(e.target.value)}),
      h('select',{value:model.activeStatus,'aria-label':'任务状态',onChange:e => setStatus(e.target.value)},
        ...Object.keys(labels).filter(id => id === 'all' || model.counts[id] > 0).map(id =>
          h('option',{key:id,value:id},labels[id]+' '+model.counts[id]))),
      h('select',{value:model.activeAssignee,'aria-label':'任务负责人',onChange:e => setAssignee(e.target.value)},
        h('option',{value:'all'},'全部负责人'),...model.assignees.map(a => h('option',{key:a.key,value:a.key},a.label))),
      projectRows.length ? h('select',{className:'lm-taskBoardLocate',value:focusId === '' ? 'all' : focusId,'aria-label':'定位项目',
        onChange:event => { const next = event.target.value; setLocate(next); if (next !== 'all') props.onFocusProject?.(next); }},
        h('option',{value:'all'},'全部项目 '+projectRows.length),
        ...projectRows.map(row => h('option',{key:row.key,value:row.project.id},row.title+' · '+row.statusLabel))) : null),
    lanes.length > 1 ? h('nav',{className:'lm-taskBoardJump','aria-label':'泳道导航'},
      ...lanes.map(group => h('button',{key:group.id,type:'button',className:'lm-btn lm-laneJump','data-lane':group.id,
        'aria-current':lane === group.id ? 'true' : undefined,
        'aria-label':'跳到泳道 '+group.label+' '+group.rows.length,
        onClick:event => { setLane(group.id); revealLane(event?.currentTarget?.ownerDocument,group.id); }},
        group.label+' '+group.rows.length))) : null,
    h('div',{className:'lm-taskBoardLanes',role:'region','aria-label':'任务状态泳道',tabIndex:0},
      ...lanes.map(group => h('section',{key:group.id,className:'lm-taskBoardGroup','data-lane':group.id,
        'data-empty':group.rows.length === 0 ? 'true' : 'false',tabIndex:-1},
        h('h2',null,group.label+' '+group.rows.length),
        group.rows.length === 0 ? h('small',{className:'lm-laneEmpty'},'暂无任务') : null,
        ...group.rows.map(renderRow)))));
}
