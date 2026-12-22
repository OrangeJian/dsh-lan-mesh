/** Scroll one lane into view inside the board; false when it is not rendered.
 * Purely a view move: it never changes which lane a card belongs to. */
export function revealLane(root: ParentNode, laneId: any) {
  const node = root?.querySelector?.<HTMLElement>('.lm-taskBoardLanes [data-lane="' + laneId + '"]');
  if (!node) return false;
  node.scrollIntoView?.({ block: 'nearest', inline: 'start' });
  node.focus?.({ preventScroll: true });
  return true;
}

/** Scroll one project card into view; false when it is not rendered. */
export function revealProject(root: ParentNode, projectId: string) {
  const node = root?.querySelector?.<HTMLElement>('.lm-roomTaskBoard [data-project="' + projectId + '"]');
  if (!node) return false;
  node.scrollIntoView?.({ block: 'nearest', inline: 'start' });
  node.focus?.({ preventScroll: true });
  return true;
}

/** What the reader is waiting for, in the words the ledger already uses.
 * It describes the server state; it never predicts the next one. */
function waitingNote(status: string) {
  if (status === 'planning') return 'Agent 正在拆分任务，方案出来后在这里等你确认。';
  if (status === 'queued') return '已排队，等待执行。';
  if (status === 'running' || status === 'active') return '执行中，等待 Agent 回报成果。';
  return '';
}

/** Decisions apply to exactly the displayed project snapshot. The parent
 * refreshes from the room after an action. Never advance a lane locally. */
export function reworkImpact(items: { id: string; title?: string; dependsOn?: string[] }[], itemId: string) {
  const affected = new Set([itemId]);
  let before;
  do {
    before = affected.size;
    for (const item of items) if (item.dependsOn?.some((id) => affected.has(id))) affected.add(item.id);
  } while (affected.size !== before);
  const downstream = items.filter((i) => i.id !== itemId && affected.has(i.id)).map((i) => i.title || i.id);
  return downstream.length
    ? '退回后，下游 ' + downstream.length + ' 项也要重新执行：' + downstream.join('、') + '。其他分工保留。'
    : '仅此项需要重做，其他分工保留。';
}
function RoomBoardCardContent({ h, React, row, onAction, onRefresh }: MeshRecord) {
  const { project, items } = row;
  const [choice, setChoice] = React.useState(null);
  const [draft, setDraft] = React.useState('');
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState('');
  const [expanded, setExpanded] = React.useState({});
  const lock = React.useRef(false);
  const composing = React.useRef(false);
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  // Long text stays readable in a narrow lane: clamped by default, expanded on
  // demand. The full text is always in the DOM, so nothing is ever lost.
  function longText(key: string, value: any, className?: any) {
    const body = text(value);
    if (!body) return null;
    const long = body.length > 160 || body.split('\n').length > 4;
    const open = expanded[key] === true;
    return h(
      'div',
      { key, className: 'lm-boardText' },
      h('p', { className: [className, long && !open ? 'lm-boardClamp' : ''].filter(Boolean).join(' ') }, body),
      long
        ? h(
            'button',
            {
              type: 'button',
              className: 'lm-btn lm-boardMore',
              'aria-expanded': open,
              onClick: () => setExpanded((current: any) => ({ ...current, [key]: !open })),
            },
            open ? '收起' : '展开全部',
          )
        : null,
    );
  }

  const labels: MeshRecord = {
    approve: ['批准方案', '确认批准'],
    accept: ['验收通过', '确认验收'],
    reject: ['退回修改', '确认退回', '退回原因'],
    claim: ['认领', '确认认领'],
    report: ['提交成果', '确认提交', '成果说明'],
    rework: ['重新派发', '确认派发'],
    archive: ['归档', '确认归档'],
    archiveRoom: ['归档', '确认归档'],
    // Item-level decisions and the two ways out of "nobody claimed".
    acceptItem: ['验收这项', '确认验收'],
    rejectItem: ['退回这项', '确认退回', '退回原因'],
    assign: ['指定承接人', '确认指定', '承接人', 'select'],
    reinvite: ['重新邀请认领', '确认重新邀请'],
  };
  function choose(next: any) {
    setChoice(next);
    setDraft('');
    setError('');
  }
  async function submit() {
    const { action, itemId } = choice;
    const [, , field, kind] = labels[action];
    if (lock.current || (field && !draft.trim())) return;
    lock.current = true;
    setPending(true);
    setError('');
    try {
      const input: { itemId?: string; reason?: string; summary?: string; workerKey?: string } = itemId
        ? { itemId }
        : {};
      if (action === 'reject' || action === 'rejectItem') input.reason = draft.trim();
      if (action === 'report') input.summary = draft.trim();
      if (kind === 'select') input.workerKey = draft;
      const result = await onAction(action, project ?? { id: row.task.id, roomId: row.roomId }, input);
      if (result?.ok === false)
        throw new Error(result.message || result.error?.message || result.code || '提交失败');
      choose(null);
    } catch (err: any) {
      setError(err?.message || '提交失败，请刷新后核对任务状态。');
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  function actions(available: any, item?: any) {
    if (!onAction || !available.length) return null;
    const title = item?.title || row.title;
    if (!choice) {
      return h(
        'div',
        { className: 'lm-boardActions' },
        ...available.map((action: string) =>
          h(
            'button',
            {
              key: action,
              type: 'button',
              className: 'lm-btn',
              'aria-label': labels[action][0] + ' · ' + title,
              onClick: () => choose({ action, itemId: item?.id }),
            },
            labels[action][0],
          ),
        ),
      );
    }
    if (choice.itemId !== item?.id || !available.includes(choice.action)) return null;
    const [label, confirm, field, kind] = labels[choice.action];
    const options = kind === 'select' ? (row.candidateOptions ?? []) : [];
    const ready = !field || (kind === 'select' ? options.length > 0 && !!draft : !!draft.trim());
    return h(
      'div',
      {
        className: 'lm-boardConfirm',
        'aria-busy': pending,
        onKeyDown: (e: any) => {
          // A Chinese IME owns Enter and Escape while a candidate is open; the
          // confirmation must wait for the composition to finish.
          if (
            composing.current === true ||
            e.nativeEvent?.isComposing === true ||
            e.nativeEvent?.keyCode === 229 ||
            e.keyCode === 229
          )
            return;
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            if (!pending) choose(null);
            return;
          }
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            e.stopPropagation();
            void submit();
          }
        },
      },
      h('strong', null, label + ' · ' + title),
      choice.action === 'rejectItem'
        ? h('p', { className: 'lm-boardReason' }, reworkImpact(items, choice.itemId))
        : null,
      field && kind === 'select'
        ? h(
            'label',
            null,
            field + '（必填）',
            h(
              'select',
              {
                required: true,
                autoFocus: true,
                disabled: pending || options.length === 0,
                value: draft,
                onChange: (e: any) => setDraft(e.target.value),
              },
              h('option', { value: '' }, options.length ? '请选择' : '没有可指定的成员'),
              ...options.map((option: any) =>
                h('option', { key: option.key, value: option.key }, option.name + ' · ' + option.key),
              ),
            ),
          )
        : field
          ? h(
              'label',
              null,
              field + '（必填）',
              h('textarea', {
                rows: 3,
                required: true,
                autoFocus: true,
                disabled: pending,
                value: draft,
                'aria-keyshortcuts': 'Control+Enter Meta+Enter',
                onCompositionStart: () => {
                  composing.current = true;
                },
                onCompositionEnd: () => {
                  composing.current = false;
                },
                onChange: (e: any) => setDraft(e.target.value),
              }),
            )
          : null,
      error
        ? h(
            'div',
            { role: 'alert', className: 'lm-boardReason' },
            error,
            // Nothing is advanced locally, so a failed decision is re-read from
            // the room instead of guessed at.
            onRefresh
              ? h(
                  'button',
                  { type: 'button', className: 'lm-btn', disabled: pending, onClick: onRefresh },
                  '刷新状态',
                )
              : null,
          )
        : null,
      h(
        'div',
        { className: 'lm-boardActions' },
        h(
          'button',
          { type: 'button', className: 'lm-btn', autoFocus: !field, disabled: pending || !ready, onClick: submit },
          pending ? '提交中…' : confirm,
        ),
        h(
          'button',
          { type: 'button', className: 'lm-btn', disabled: pending, onClick: () => choose(null) },
          '取消',
        ),
      ),
    );
  }
  if (!project) return actions(['archiveRoom']);

  const management = [];
  if (project.canManage === true) {
    if (project.status === 'pending') management.push('approve');
    if (project.status === 'review') management.push('accept', 'reject');
    if (project.status === 'accepted' && project.canArchive !== false) management.push('archive');
    if (project.canRework === true) management.push('rework');
    if (project.canReinvite === true) management.push('reinvite');
  }
  function itemActions(item: any) {
    if (item.canAcceptItem === true || item.canRejectItem === true) {
      const available = [];
      if (item.canAcceptItem === true) available.push('acceptItem');
      if (item.canRejectItem === true) available.push('rejectItem');
      const extra = [];
      if (item.canReport === true) extra.push('report');
      if (item.canAssign === true) extra.push('assign');
      return h('div', null, actions([...available, ...extra], item));
    }
    if (!['claiming', 'active', 'blocked'].includes(project.status)) return null;
    if (item.canReport === true) return actions(['report'], item);
    if (item.canAssign === true) return actions(['assign'], item);
    if (project.canClaim === true && item.status === 'claiming' && !item.workerKey)
      return actions(['claim'], item);
    return null;
  }
  const states = new Map([
    ['planned', '待确认'],
    ['pending', '待确认'],
    ['claiming', '待认领'],
    ['ready', '待开始'],
    ['queued', '已排队'],
    ['active', '进行中'],
    ['running', '执行中'],
    ['blocked', '受阻'],
    ['failed', '失败'],
    ['waiting', '等待前置验收'],
    ['review', '待验收'],
    ['done', '已提交'],
    ['succeeded', '执行成功'],
    ['accepted', '已验收'],
    ['archived', '已归档'],
  ]);
  const history = Array.isArray(project.history)
    ? project.history.filter((entry: MeshRecord) => text(entry?.summary) || text(entry?.reason))
    : [];
  // Only the planning step is a project-wide wait; per-item waits belong to the
  // item that is actually queued or running.
  const projectWaiting = project.status === 'planning' ? waitingNote('planning') : '';
  return h(
    'div',
    { className: 'lm-boardBody' },
    h(
      'div',
      { className: 'lm-executionSummary' },
      h('strong', null, '执行详情 · ' + row.statusLabel),
      h(
        'small',
        null,
        project.kind === 'team' ? '单项派发' : '协调者 · ' + (row.assigneeName || project.leaderKey || '待确定'),
      ),
      Number.isFinite(Date.parse(project.updatedAt))
        ? h('small', null, '最近更新 · ' + new Date(project.updatedAt).toLocaleString())
        : null,
      items.length
        ? h(
            'div',
            null,
            h('progress', {
              max: items.length,
              value: items.filter((item: MeshRecord) => item.status === 'accepted').length,
              'aria-label': '已验收分工',
            }),
            ' ' +
              items.filter((item: MeshRecord) => item.status === 'accepted').length +
              ' / ' +
              items.length +
              ' 已验收',
          )
        : null,
    ),
    longText('goal', project.goal),
    projectWaiting ? h('p', { className: 'lm-boardWaiting' }, projectWaiting) : null,
    text(project.reason) ? h('p', { className: 'lm-boardReason' }, project.reason) : null,
    // The ledger's own explanation of a wait or a delivery gap, never a guess.
    project.stall && text(project.stall.message)
      ? h(
          'p',
          { className: 'lm-boardReason' },
          '等待恢复：' +
            project.stall.message +
            (project.stall.attempts > 1 ? '（已重试 ' + project.stall.attempts + ' 次）' : ''),
        )
      : null,
    project.deliveryGap
      ? h(
          'p',
          { className: 'lm-boardReason' },
          '目标卡片未送达全部成员（' + project.deliveryGap.code + '），进度以本看板为准。',
        )
      : null,
    items.length ? h('h3', null, '任务分工') : null,
    ...items.map((item: any) =>
      h(
        'div',
        { key: item.id, className: 'lm-boardWork' },
        h('strong', null, text(item.title) || item.id),
        longText('detail-' + item.id, item.detail),
        h(
          'small',
          { title: text(item.workerKey) },
          (item.workerName || '未分配') + ' · ' + (states.get(item.status) || text(item.status) || '状态未知'),
        ),
        Array.isArray(item.dependsOn) && item.dependsOn.length
          ? h(
              'small',
              { className: 'lm-boardWaiting' },
              '前置分工：' +
                item.dependsOn
                  .map((id: string) => {
                    const dep = items.find((row: MeshRecord) => row.id === id);
                    return (
                      (dep ? text(dep.title) : '#' + id) +
                      '（' +
                      (dep?.status === 'accepted' ? '已验收' : '待验收') +
                      '）'
                    );
                  })
                  .join('、'),
            )
          : null,
        longText('summary-' + item.id, item.summary),
        text(item.reason) ? h('p', { className: 'lm-boardReason' }, item.reason) : null,
        ...item.artifacts.map((a: any, i: number) =>
          h(
            'div',
            { key: i, className: 'lm-boardArtifact' },
            h('small', null, text(a.type) || '证据'),
            h('code', null, a.value),
          ),
        ),
        !text(item.summary) && waitingNote(item.status)
          ? h('small', { className: 'lm-boardWaiting' }, waitingNote(item.status))
          : null,
        itemActions(item),
      ),
    ),
    text(project.summary) ? h('div', null, h('h3', null, '交付成果'), longText('final', project.summary)) : null,
    ...(Array.isArray(project.artifacts) ? project.artifacts : []).map((a: any, i: number) =>
      h(
        'div',
        { key: 'final-' + i, className: 'lm-boardArtifact' },
        h('small', null, text(a.type)),
        h('code', null, text(a.value)),
      ),
    ),
    management.length && Number.isSafeInteger(project.revision)
      ? h('small', null, '当前版本 v' + project.revision)
      : null,
    management.length && text(project.executionId) ? h('small', null, '执行记录 ' + project.executionId) : null,
    management.length && text(project.resultHash) ? h('small', null, '成果指纹 ' + project.resultHash) : null,
    actions(management),
    history.length
      ? h(
          'details',
          { className: 'lm-boardHistory' },
          h('summary', null, '历史记录 · ' + history.length),
          ...history.map((entry: MeshRecord, i: number) =>
            h(
              'div',
              { key: i },
              text(entry.at) ? h('small', null, entry.at) : null,
              text(entry.summary) ? h('p', null, entry.summary) : null,
              text(entry.reason) ? h('p', { className: 'lm-boardReason' }, '退回原因 · ' + entry.reason) : null,
            ),
          ),
        )
      : null,
  );
}

export function RoomTaskBoard(props: MeshRecord) {
  const { h, React, room } = props;
  const [query, setQuery] = React.useState('');
  const [status, setStatus] = React.useState('all');
  const [assignee, setAssignee] = React.useState('all');
  const [locate, setLocate] = React.useState('');
  const [lane, setLane] = React.useState('');
  const model = props.modelOf({
    rooms: room ? [room] : props.rooms,
    projects: room ? props.projects : undefined,
    self: props.self,
    query,
    status,
    assignee,
  });
  const labels = { all: '全部状态', ...model.labels };
  const defaultLanes = room
    ? ['pending', 'claiming', 'doing', 'blocked', 'review', 'done', 'archived']
    : ['open', 'doing', 'blocked', 'done'];
  const lanes = Object.keys(model.labels)
    .filter(
      (id) =>
        (defaultLanes.includes(id) || model.counts[id] > 0) &&
        (model.activeStatus === 'all' || model.activeStatus === id),
    )
    .map((id) => model.groups.find((group: any) => group.id === id) ?? { id, label: labels[id], rows: [] });
  const onAction =
    room && room.lifecycle?.status !== 'archived' && typeof props.onAction === 'function'
      ? props.onAction
      : undefined;
  const scope = room
    ? [
        room.name || room.id,
        ...Object.keys(model.labels)
          .filter((id) => model.counts[id] > 0)
          .map((id) => labels[id] + ' ' + model.counts[id]),
      ].join(' · ')
    : '跨房间任务汇总 · 当前返回的 Room 任务；进入房间查看和核对，不代表 Team 执行或成果验收。';
  // Locating a project only moves the view: it opens the card the server
  // already sent and never changes a lane, a permission or a decision.
  const projectRows = model.rows.filter((row: MeshRecord) => row.project);
  const focusId = locate === '' ? (props.focusProjectId ?? '') : locate === 'all' ? '' : locate;
  React.useEffect?.(() => {
    if (!focusId) return;
    try {
      revealProject(globalThis.document, focusId);
    } catch {
      /* view-only */
    }
  }, [focusId]);

  function renderRow(row: MeshRecord) {
    const p = row.project;
    if (!p) {
      const card = props.renderTask
        ? props.renderTask(row)
        : h(
            'button',
            {
              key: row.key,
              type: 'button',
              className: 'lm-roomRow lm-boardRow lm-taskBoardRow',
              onClick: () => props.onOpenRoom?.(row.roomId),
              'aria-label': row.title + ' · ' + row.roomName + ' · 进入房间',
            },
            h(
              'div',
              { className: 'lm-taskBoardRowHead' },
              h('strong', null, row.title),
              h('span', null, row.statusLabel),
            ),
            h('div', null, row.roomName + ' · ' + row.roomId + (row.archived ? ' · 已归档' : '')),
            h('small', null, row.assigneeName + ' · ' + row.device + ' · ' + row.updatedAt),
            row.detail ? h('div', { className: 'lm-taskBoardPreview' }, row.detail) : null,
          );
      if (!onAction || props.canArchiveRoom !== true || row.status !== 'done') return card;
      return h(
        'div',
        { key: row.key, className: 'lm-boardLegacy' },
        card,
        h(RoomBoardCardContent, { key: row.key, h, React, row, onAction, onRefresh: props.onRefresh }),
      );
    }
    // Keep the native card expanded across refreshes. Reset any decision UI
    // if the project, fixed result or permission scope has changed.
    const snapshot = JSON.stringify([
      row.key,
      p.revision,
      p.status,
      p.executionId,
      p.resultHash,
      !!onAction,
      p.canManage,
      p.canArchive,
      p.canRework,
      p.canClaim,
      p.canReinvite,
      row.items.map((i: MeshRecord) => [
        i.id,
        i.status,
        i.workerKey,
        i.canReport,
        i.canAssign,
        i.canAcceptItem,
        i.canRejectItem,
      ]),
      row.candidateOptions?.map((o: any) => o.key),
    ]);
    const focused = focusId === p.id;
    return h(
      'details',
      {
        key: row.key,
        className: 'lm-boardProject' + (focused ? ' lm-boardFocused' : ''),
        'data-project': p.id,
        'data-focused': focused ? 'true' : 'false',
        open: focused ? true : undefined,
        // A reader who folds the located card has left the focus, so the next
        // poll must not fold it back open.
        onToggle: (event: any) => {
          if (focused && event.currentTarget?.open === false) setLocate('all');
        },
      },
      h(
        'summary',
        null,
        h('strong', null, row.title),
        h(
          'small',
          { title: p.leaderKey },
          [row.assigneeName, row.statusLabel, row.items.length ? row.items.length + ' 项分工' : '']
            .filter(Boolean)
            .join(' · '),
        ),
        typeof p.summary === 'string' && p.summary
          ? h('span', { className: 'lm-taskBoardPreview' }, p.summary)
          : null,
      ),
      h(RoomBoardCardContent, { key: snapshot, h, React, row, onAction, onRefresh: props.onRefresh }),
    );
  }

  return h(
    'section',
    { className: 'lm-roomTaskBoard' },
    h(
      'header',
      null,
      h('h1', null, '任务看板'),
      props.onRefresh
        ? h(
            'button',
            {
              type: 'button',
              className: 'lm-btn',
              disabled: props.refreshing === true,
              'aria-busy': props.refreshing === true ? 'true' : undefined,
              onClick: props.onRefresh,
            },
            props.refreshing === true ? '刷新中…' : '刷新',
          )
        : null,
    ),
    props.error
      ? h('div', { role: 'alert', className: 'lm-error lm-note' }, '看板刷新失败：' + props.error)
      : null,
    h('p', { className: 'lm-taskBoardScope' }, scope),
    h(
      'div',
      { className: 'lm-taskBoardFilters' },
      h('input', {
        type: 'search',
        value: query,
        'aria-label': '搜索房间任务',
        placeholder: '搜索任务、成果或负责人',
        onChange: (e: any) => setQuery(e.target.value),
      }),
      h(
        'select',
        { value: model.activeStatus, 'aria-label': '任务状态', onChange: (e: any) => setStatus(e.target.value) },
        ...Object.keys(labels)
          .filter((id) => id === 'all' || model.counts[id] > 0)
          .map((id) => h('option', { key: id, value: id }, labels[id] + ' ' + model.counts[id])),
      ),
      h(
        'select',
        {
          value: model.activeAssignee,
          'aria-label': '任务负责人',
          onChange: (e: any) => setAssignee(e.target.value),
        },
        h('option', { value: 'all' }, '全部负责人'),
        ...model.assignees.map((a: any) => h('option', { key: a.key, value: a.key }, a.label)),
      ),
      projectRows.length
        ? h(
            'select',
            {
              className: 'lm-taskBoardLocate',
              value: focusId === '' ? 'all' : focusId,
              'aria-label': '定位项目',
              onChange: (event: any) => {
                const next = event.target.value;
                setLocate(next);
                if (next !== 'all') props.onFocusProject?.(next);
              },
            },
            h('option', { value: 'all' }, '全部项目 ' + projectRows.length),
            ...projectRows.map((row: MeshRecord) =>
              h('option', { key: row.key, value: row.project.id }, row.title + ' · ' + row.statusLabel),
            ),
          )
        : null,
    ),
    lanes.length > 1
      ? h(
          'nav',
          { className: 'lm-taskBoardJump', 'aria-label': '泳道导航' },
          ...lanes.map((group) =>
            h(
              'button',
              {
                key: group.id,
                type: 'button',
                className: 'lm-btn lm-laneJump',
                'data-lane': group.id,
                'aria-current': lane === group.id ? 'true' : undefined,
                'aria-label': '跳到泳道 ' + group.label + ' ' + group.rows.length,
                onClick: (event: any) => {
                  setLane(group.id);
                  revealLane(event?.currentTarget?.ownerDocument, group.id);
                },
              },
              group.label + ' ' + group.rows.length,
            ),
          ),
        )
      : null,
    h(
      'div',
      { className: 'lm-taskBoardLanes', role: 'region', 'aria-label': '任务状态泳道', tabIndex: 0 },
      ...lanes.map((group) =>
        h(
          'section',
          {
            key: group.id,
            className: 'lm-taskBoardGroup',
            'data-lane': group.id,
            'data-empty': group.rows.length === 0 ? 'true' : 'false',
            tabIndex: -1,
          },
          h('h2', null, group.label + ' ' + group.rows.length),
          group.rows.length === 0 ? h('small', { className: 'lm-laneEmpty' }, '暂无任务') : null,
          ...group.rows.map(renderRow),
        ),
      ),
    ),
  );
}

/**
 * The board a member sees on a device that is NOT the project Leader. It is a
 * read-only projection fetched from the authoritative Leader; the only writable
 * control is a claim pinned to the generation and revision the reader is
 * looking at. Acceptance, rejection and archive are deliberately absent — they
 * stay with the local human on the Leader device.
 */
export function RemoteProjectBoard({
  h,
  React,
  room,
  projects,
  skipped,
  error,
  refreshing,
  onRefresh,
  onClaim,
}: MeshRecord) {
  const [pending, setPending] = React.useState('');
  const [failed, setFailed] = React.useState('');
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  const list = (value: unknown) => (Array.isArray(value) ? value : []);
  const states = new Map([
    ['pending', '待确认'],
    ['claiming', '待认领'],
    ['active', '进行中'],
    ['waiting', '等待前置验收'],
    ['blocked', '受阻'],
    ['review', '待验收'],
    ['accepted', '已验收'],
    ['archived', '已归档'],
  ]);
  async function claim(project: any, item: any) {
    if (pending) return;
    setPending(project.id + ':' + item.id);
    setFailed('');
    try {
      await onClaim(project, item);
    } catch (err: any) {
      setFailed(err?.message || '认领失败，请刷新后重试。');
    } finally {
      setPending('');
    }
  }
  const unreadable = list(skipped);
  return h(
    'section',
    { className: 'lm-roomTaskBoard' },
    h(
      'header',
      null,
      h('h1', null, '任务看板'),
      onRefresh
        ? h(
            'button',
            {
              type: 'button',
              className: 'lm-btn',
              disabled: refreshing === true,
              'aria-busy': refreshing === true ? 'true' : undefined,
              onClick: onRefresh,
            },
            refreshing === true ? '刷新中…' : '刷新',
          )
        : null,
    ),
    h(
      'p',
      { className: 'lm-taskBoardScope' },
      (text(room?.name) || text(room?.id) || '本房间') +
        ' · 进度来自项目负责人设备；这里只能查看和认领，验收由负责人完成。',
    ),
    error ? h('div', { role: 'alert', className: 'lm-error lm-note' }, '看板读取失败：' + error) : null,
    failed ? h('div', { role: 'alert', className: 'lm-boardReason' }, failed) : null,
    // A project the Leader could not answer for is named, never silently dropped.
    unreadable.length
      ? h(
          'div',
          { className: 'lm-boardReason' },
          '有 ' +
            unreadable.length +
            ' 个项目暂时读不到（' +
            [...new Set(unreadable.map((row) => text(row?.code) || 'READ_FAILED'))].join('、') +
            '），请刷新后重试。',
        )
      : null,
    list(projects).length === 0 && !error && !refreshing
      ? h('small', { className: 'lm-laneEmpty' }, '负责人设备上还没有项目')
      : null,
    ...list(projects).map((project) => {
      const rows = list(project.items);
      const count = rows.length || (Number.isSafeInteger(project.itemCount) ? project.itemCount : 0);
      return h(
        'details',
        { key: project.id, className: 'lm-boardProject', 'data-project': project.id, open: true },
        h(
          'summary',
          null,
          h('strong', null, text(project.title) || project.id),
          h(
            'small',
            null,
            [
              states.get(project.status) || text(project.status) || '状态未知',
              count ? count + ' 项分工' : '',
              project.brief === true ? '未展开' : '',
            ]
              .filter(Boolean)
              .join(' · '),
          ),
        ),
        h(
          'div',
          { className: 'lm-boardBody' },
          text(project.goal) ? h('p', null, project.goal) : null,
          project.stall && text(project.stall.message)
            ? h('p', { className: 'lm-boardReason' }, '等待恢复：' + project.stall.message)
            : null,
          text(project.reason) ? h('p', { className: 'lm-boardReason' }, project.reason) : null,
          ...rows.map((item) =>
            h(
              'div',
              { key: item.id, className: 'lm-boardWork' },
              h('strong', null, text(item.title) || item.id),
              text(item.detail) ? h('p', null, item.detail) : null,
              h(
                'small',
                { title: text(item.workerKey) },
                (text(item.workerName) || '未分配') +
                  ' · ' +
                  (states.get(item.status) || text(item.status) || '状态未知'),
              ),
              Array.isArray(item.dependsOn) && item.dependsOn.length
                ? h(
                    'small',
                    { className: 'lm-boardWaiting' },
                    '前置分工：' +
                      item.dependsOn
                        .map((id: string) => {
                          const dep = rows.find((row) => row.id === id);
                          return (
                            (dep ? text(dep.title) : '#' + id) +
                            '（' +
                            (dep?.status === 'accepted' ? '已验收' : '待验收') +
                            '）'
                          );
                        })
                        .join('、'),
                  )
                : null,
              text(item.summary) ? h('p', null, item.summary) : null,
              text(item.reason) ? h('p', { className: 'lm-boardReason' }, item.reason) : null,
              ...list(item.artifacts).map((a, i: number) =>
                h(
                  'div',
                  { key: i, className: 'lm-boardArtifact' },
                  h('small', null, text(a.type) || '证据'),
                  h('code', null, text(a.value)),
                ),
              ),
              item.canClaim === true && typeof onClaim === 'function'
                ? h(
                    'div',
                    { className: 'lm-boardActions' },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'lm-btn',
                        'aria-label': '认领 · ' + (text(item.title) || item.id),
                        disabled: pending === project.id + ':' + item.id,
                        onClick: () => claim(project, item),
                      },
                      pending === project.id + ':' + item.id ? '认领中…' : '认领',
                    ),
                  )
                : null,
            ),
          ),
          text(project.summary) ? h('div', null, h('h3', null, '交付成果'), h('p', null, project.summary)) : null,
          h('small', null, '项目版本 v' + (Number.isSafeInteger(project.revision) ? project.revision : '?')),
        ),
      );
    }),
  );
}
