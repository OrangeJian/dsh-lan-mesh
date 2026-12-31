/** Pure surface components. Data access and navigation stay with the existing controller. */
export function WorkspaceReadState({ h, model, onRetry, labels = {} }: MeshRecord) {
  const copy = {
    loading: '正在读取协作工作台…',
    failed: '暂时无法读取本机协作数据',
    stale: '连接或读取失败，当前显示上次成功读取的数据',
    hint: '这不表示消息或项目已被清空。请检查本机服务或重试。',
    retry: '重试',
    ...labels,
  };
  if (model.kind === 'ready') return null;
  if (model.kind === 'loading')
    return h(
      'section',
      { className: 'lm-shellReadState', role: 'status' },
      h('h2', null, copy.loading),
      h('div', { className: 'lm-shellSkeleton', 'aria-hidden': true }),
      h('div', { className: 'lm-shellSkeleton', 'aria-hidden': true }),
    );
  return h(
    'section',
    { className: model.kind === 'stale' ? 'lm-shellStale' : 'lm-shellReadState', role: 'alert' },
    h('strong', null, model.kind === 'stale' ? copy.stale : copy.failed),
    model.kind === 'failed' ? h('p', null, copy.hint) : null,
    model.error ? h('p', { className: 'lm-shellErrorText' }, model.error) : null,
    model.observedAt ? h('p', { className: 'lm-muted' }, model.observedAt) : null,
    h('button', { className: 'lm-btn lm-shellRetry', type: 'button', onClick: onRetry }, copy.retry),
  );
}
export function NetworkWorkspace({ h, model, onRefresh, labels = {} }: MeshRecord) {
  const copy = {
    title: '网络总览',
    refresh: '刷新',
    intro: '当前展示本机和最近发现的设备，不推断其他设备之间的连接。',
    local: '本机',
    peer: '发现记录',
    unknown: '未核对',
    sessions: '目录会话',
    running: '本机执行中',
    identity: '节点身份',
    empty: '尚未发现其他设备。请确认另一端 DSH 和插件均已启动。',
    time: '秒前观测',
    stale: '历史快照 · 当前状态待核对',
    permissions: '设备可见、会话存活与允许派发是不同状态；派发仍按现有权限核对。',
    ...labels,
  };
  return h(
    'section',
    { className: 'lm-workspacePage lm-networkWorkspace' },
    h(
      'header',
      { className: 'lm-workspacePageHead' },
      h('div', null, h('h1', null, copy.title), h('p', null, copy.intro)),
      h('button', { type: 'button', className: 'lm-btn', onClick: onRefresh }, copy.refresh),
    ),
    model.stale ? h('p', { className: 'lm-workspaceHint' }, copy.stale) : null,
    h(
      'div',
      { className: 'lm-deviceList' },
      model.nodes.map((node: MeshRecord) =>
        h(
          'article',
          { className: 'lm-deviceRow', key: node.id },
          h(
            'div',
            { className: 'lm-deviceIdentity' },
            h('strong', null, node.name),
            h('span', { className: 'lm-badge' }, node.local ? copy.local : copy.peer),
            h('p', { className: 'lm-deviceId' }, `${copy.identity} · ${node.id}`),
          ),
          h(
            'dl',
            { className: 'lm-deviceFacts' },
            h('dt', null, copy.sessions),
            h('dd', null, model.stale || node.sessions === null ? copy.unknown : String(node.sessions)),
            h('dt', null, node.local ? copy.running : copy.peer),
            h(
              'dd',
              null,
              model.stale
                ? copy.unknown
                : node.local
                  ? node.running === null
                    ? copy.unknown
                    : String(node.running)
                  : node.ageSeconds === null
                    ? copy.unknown
                    : `${node.ageSeconds} ${copy.time}`,
            ),
          ),
        ),
      ),
    ),
    model.peerCount === 0 ? h('p', { className: 'lm-workspaceHint' }, copy.empty) : null,
    h('p', { className: 'lm-workspaceHint' }, copy.permissions),
  );
}
export function ManagementWorkspace({ h, self, uiVersion, hostVersion, onOpenAgents, labels = {} }: MeshRecord) {
  const copy = {
    title: '管理与诊断',
    intro: '本机身份与已公开的配置状态。',
    node: '节点身份',
    name: '本机名称',
    ui: '界面版本',
    host: '服务端版本',
    secret: '群组密钥',
    autoWake: '自动唤醒',
    configured: '已配置',
    notConfigured: '未配置',
    enabled: '已开启',
    disabled: '已关闭',
    unknown: '未知',
    agents: '会话管理',
    diagnostics: '诊断说明',
    diagnosticHint: '只读诊断报告需在本机生成。此页面不会执行系统命令；未检查的连接、授权和传输状态均不视为正常。',
    nickname: '本机显示名可在侧栏底部点击修改。',
    ...labels,
  };
  const flag = (value: any) => (value === true ? copy.enabled : value === false ? copy.disabled : copy.unknown);
  return h(
    'section',
    { className: 'lm-workspacePage lm-managementWorkspace' },
    h(
      'header',
      { className: 'lm-workspacePageHead' },
      h('div', null, h('h1', null, copy.title), h('p', null, copy.intro)),
    ),
    h(
      'dl',
      { className: 'lm-managementFacts' },
      ...[
        [copy.name, self?.selfName || self?.name || copy.unknown],
        [copy.node, self?.nodeId || copy.unknown],
        [copy.ui, uiVersion || copy.unknown],
        [copy.host, hostVersion || copy.unknown],
        [
          copy.secret,
          self?.secured === true ? copy.configured : self?.secured === false ? copy.notConfigured : copy.unknown,
        ],
        [copy.autoWake, flag(self?.autoWake)],
      ].flatMap(([label, value]: any) => [
        h('dt', { key: label + '-label' }, label),
        h('dd', { key: label }, value),
      ]),
    ),
    h('p', { className: 'lm-workspaceHint' }, copy.nickname),
    h('button', { type: 'button', className: 'lm-btn lm-managementAgents', onClick: onOpenAgents }, copy.agents),
    h(
      'details',
      { className: 'lm-diagnosticHelp' },
      h('summary', null, copy.diagnostics),
      h('p', null, copy.diagnosticHint),
    ),
  );
}

// Mirrors the server plan's scope (human member required, leader from
// room.leader) so pre-check counts do not promise what confirm will skip.
// Team/document-authority skips are only known server-side; rows shown
// before 核对 are an estimate and the UI says so.
export function sessionHandoffPreview(rooms: MeshRecord[], nodeId: string, source: string, target: string) {
  if (!nodeId || !source || source === 'human' || source === target || target === 'human') return [];
  const matches = (member: MeshRecord, id: string) => member?.nodeId === nodeId && member.sessionId === id;
  return rooms.flatMap((room: MeshRecord) => {
    if (room.deleted || room.lifecycle?.status === 'archived') return [];
    if (!room.members.some((row: MeshRecord) => matches(row, 'human'))) return [];
    const member = room.members.find((row: MeshRecord) => matches(row, source));
    const tasks = room.tasks.filter((task: MeshRecord) =>
      !task.deleted && ['open', 'doing', 'blocked'].includes(task.status) && matches(task.assignee, source));
    if (!member && !tasks.length) return [];
    return [{
      id: room.id, name: room.name, tasks,
      agentId: member?.agentId ?? tasks[0]?.assignee?.agentId,
      leader: room.leader?.key === nodeId + '/' + source,
      missing: !member,
      reason: !member ? '旧会话已离开项目' : '',
      overlap: !!target && room.members.some((row: MeshRecord) => matches(row, target)),
    }];
  });
}

export function HandoffPreview({ h, React, self, localAgents, rooms, stale, agentsStatus, call, onComplete }: MeshRecord) {
  const [source, setSource] = React.useState('');
  const [target, setTarget] = React.useState('');
  const [plan, setPlan] = React.useState(null);
  const [working, setWorking] = React.useState(false);
  const [notice, setNotice] = React.useState('');
  const local = localAgents.filter((row: MeshRecord) =>
    row.nodeId === self?.nodeId && row.id && row.id !== 'human' && row.cwd);
  const old = local.find((row: MeshRecord) => row.id === source);
  const candidates = local.filter((row: MeshRecord) => row.id !== source && row.cwd === old?.cwd);
  const next = candidates.find((row: MeshRecord) => row.id === target);
  const affected = plan?.rows ?? (old && next ? sessionHandoffPreview(rooms, self.nodeId, source, target) : []);
  const eligible = affected.filter((row: MeshRecord) => !row.reason && !row.missing);
  async function submitHandoff() {
    if (working || stale || !old || !next) return;
    setWorking(true);
    setNotice('');
    try {
      if (!plan) {
        setPlan(await call('handoffPreview', { source, target }));
        return;
      }
      const result = await call('handoffConfirm', { token: plan.token });
      setPlan(null);
      setSource('');
      setTarget('');
      const message = '已交接 ' + result.projects + ' 个项目、' + result.tasks +
        ' 项任务，跳过 ' + result.skipped + ' 个项目。已请求新会话继续工作。';
      setNotice(message);
      try { await onComplete?.(); } catch { setNotice(message + ' 请刷新项目列表。'); }
    } catch (error: any) {
      setPlan(null);
      setNotice(error.message || '交接未确认，请刷新后核对。');
    } finally {
      setWorking(false);
    }
  }
  const picker = (label: string, rows: MeshRecord[], value: string, update: any) =>
    h('label', null, label, h('select', {
      value, disabled: working || !rows.length, onChange: (event: any) => {
        setPlan(null);
        setNotice('');
        update(event.target.value);
      },
    }, h('option', { value: '' }, '请选择'),
    ...rows.map(row => h('option', { key: row.id, value: row.id }, (row.name || row.id) + ' · ' + row.id))));
  return h('details', { className: 'lm-diagnosticHelp lm-handoff' },
    h('summary', null, '会话交接'),
    h('p', { className: 'lm-muted' }, '核对你参与的活跃项目和普通任务。确认后，新会话会收到旧会话最近的对话摘录并开始工作。历史消息和已完成任务保留原署名。'),
    stale ? h('p', { role: 'alert' }, '当前使用上次加载的项目数据。') : null,
    picker('旧会话', local, old?.id ?? '', (id: string) => { setSource(id); setTarget(''); }),
    picker('同一工作目录的新会话', candidates, next?.id ?? '', setTarget),
    agentsStatus === 'error' ? h('p', { role: 'alert' }, '会话目录读取失败，请刷新。') :
    agentsStatus === 'loading' ? h('p', null, '正在读取会话目录…') :
    !local.length ? h('p', null, '暂无可用的本机会话。') :
      old && !candidates.length ? h('p', null, '请在旧会话的工作目录中新建会话。') : null,
    notice ? h('p', { role: 'status' }, notice) : null,
    next ? h('div', null,
      h('p', null, eligible.length + ' 个项目 · ' +
        eligible.reduce((n: number, item: MeshRecord) => n + item.tasks.length, 0) + ' 项未完成任务'),
      ...affected.map((item: MeshRecord) => h('div', { key: item.id },
        h('strong', null, item.name),
        item.reason ? ' · 将跳过，' + item.reason : '',
        item.agentId ? ' · Agent ' + item.agentId : '',
        item.leader ? ' · 旧会话是项目负责人' : item.missing ? ' · 旧会话已离开项目' : '',
        item.overlap ? ' · 新会话已是成员' : '',
        h('ul', null, ...item.tasks.map((task: MeshRecord) =>
          h('li', { key: task.id }, task.title, task.status === 'doing' ? ' · 进行中' :
            task.status === 'blocked' ? ' · 受阻' : ' · 待处理'))))),
      plan ? h('div', null,
        h('p', { className: 'lm-muted' },
          !eligible.length ? '只续接对话，不更改项目、任务和身份绑定。' : '',
          '将发送下方摘录（' + (plan.excerpt?.chars ?? 0) + ' 字符）进入新会话的模型上下文，请先核对内容。',
          plan.excerpt?.skipped ? '注意：摘录是旧会话最近对话全文，可能包含被跳过项目的讨论。' : '',
          plan.bind ? '新会话也将绑定 Agent ' + plan.bind + '。' : ''),
        plan.excerpt?.text ? h('details', null,
          h('summary', null, '查看将发送的对话摘录'),
          h('pre', { className: 'lm-handoffExcerpt' }, plan.excerpt.text)) : null)
      : h('p', { className: 'lm-muted' }, '以上为估算，Team 或文档管理权等跳过原因以核对结果为准。'),
      h('button', {
        type: 'button', className: 'lm-btn', onClick: submitHandoff,
        disabled: working || stale || agentsStatus !== 'ready',
      }, working ? '处理中…' : plan ? (eligible.length ? '确认交接并继续任务' : '确认仅续接对话') : '核对交接范围'),
      plan ? h('button', { type:'button', className:'lm-btn', disabled:working,
        onClick: () => setPlan(null) }, '取消') : null) : null);
}

export function AgentRegistryPane({ h, React, call, self, localAgents = [], rooms = [], stale, onRefresh, agentsStatus }: MeshRecord) {
  const [rows, setRows] = React.useState(null);
  const [name, setName] = React.useState('');
  const [selected, setSelected] = React.useState('');
  const [session, setSession] = React.useState('');
  const [message, setMessage] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const running = React.useRef(false);
  const retry = React.useRef(null);
  const current = rows?.find((row: MeshRecord) => row.agentId === selected);
  const bound = new Set(
    (rows ?? []).flatMap((row: MeshRecord) => row.bindings.map((binding: MeshRecord) => binding.sessionId)),
  );
  async function refresh() {
    const result = await call('agentRegistry', {});
    if (!Array.isArray(result?.agents)) throw new Error('无法读取 Agent 身份');
    setRows(result.agents);
  }
  async function run(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error: any) {
      setMessage(
        error?.code === 'CONFLICT' || error?.message === 'CONFLICT'
          ? '记录已变更，请刷新后核对再试。'
          : String(error?.message ?? error),
      );
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  React.useEffect(() => {
    void run(refresh);
  }, [call]);
  function submit(command: MeshRecord) {
    void run(async () => {
      const key = JSON.stringify(command);
      if (retry.current?.key !== key) retry.current = { key, requestId: crypto.randomUUID() };
      await call('agentRegistryCommand', { command, requestId: retry.current.requestId });
      retry.current = null;
      setName('');
      setSession('');
      await refresh();
      setMessage('已保存');
    });
  }
  const button = (label: string, onClick: any, disabled = false, extra?: any) =>
    h(
      'button',
      { type: 'button', className: 'lm-btn', onClick, disabled: busy || disabled, ...(extra || {}) },
      label,
    );
  const nameInput = h('input', {
    value: name,
    maxLength: 120,
    disabled: busy,
    'aria-label': 'Agent 名称',
    placeholder: 'Agent 名称',
    onChange: (event: any) => setName(event.target.value),
  });
  return h(
    'section',
    { className: 'lm-workspacePage', 'aria-label': '本机 Agent 身份' },
    h(
      'header',
      { className: 'lm-workspacePageHead' },
      h('h2', null, '本机 Agent 身份'),
      button('刷新', () => void run(async () => {
        await Promise.all([refresh(), onRefresh?.()]);
      })),
    ),
    h('p', { className: 'lm-muted' }, self?.selfName || self?.name || self?.nodeId || '本机'),
    h(HandoffPreview, { h, React, self, localAgents, rooms, stale, agentsStatus, call,
      onComplete: () => Promise.all([refresh(), onRefresh?.()]) }),
    h('p', { role: 'status' }, message || (busy ? '处理中…' : '')),
    rows === null
      ? null
      : h(
          'div',
          null,
          h(
            'select',
            {
              value: selected,
              disabled: busy,
              'aria-label': '选择 Agent',
              onChange: (event: any) => {
                setSelected(event.target.value);
                setName('');
                setSession('');
              },
            },
            h('option', { value: '' }, '新建 Agent'),
            ...rows.map((row: MeshRecord) =>
              h('option', { key: row.agentId, value: row.agentId }, row.name + ' · ' + row.agentId),
            ),
          ),
          nameInput,
          h('p', { className: 'lm-muted lm-agentNameHint' }, '请先输入名称，再创建 Agent。'),
          current
            ? button(
                '重命名',
                () =>
                  submit({
                    type: 'rename',
                    agentId: current.agentId,
                    expectedRevision: current.revision,
                    name: name.trim(),
                  }),
                !name.trim(),
              )
            : button(
                '创建',
                () =>
                  submit({
                    type: 'define',
                    agentId:
                      retry.current?.createName === name.trim()
                        ? retry.current.agentId
                        : prepareAgentId(name.trim()),
                    name: name.trim(),
                  }),
                !name.trim(),
                !name.trim() ? { title: '请先填写 Agent 名称', 'aria-disabled': true } : null,
              ),
          current
            ? h(
                'div',
                null,
                h('p', { className: 'lm-muted' }, current.authorityNodeId + ' · 版本 ' + current.revision),
                h(
                  'select',
                  {
                    value: session,
                    disabled: busy,
                    'aria-label': '选择本机会话',
                    onChange: (event: any) => setSession(event.target.value),
                  },
                  h('option', { value: '' }, '选择本机会话'),
                  ...localAgents
                    .filter((row: MeshRecord) => row.cwd && !bound.has(row.id))
                    .map((row: MeshRecord) =>
                      h('option', { key: row.id, value: row.id }, (row.name || row.id) + ' · ' + row.id),
                    ),
                ),
                button(
                  '绑定会话',
                  () =>
                    submit({
                      type: 'bind',
                      agentId: current.agentId,
                      expectedRevision: current.revision,
                      sessionId: session,
                    }),
                  !session,
                ),
                h(
                  'ul',
                  null,
                  ...current.bindings.map((binding: MeshRecord) =>
                    h(
                      'li',
                      { key: binding.sessionId },
                      binding.sessionId,
                      ' ',
                      button('解除绑定', () =>
                        submit({
                          type: 'unbind',
                          agentId: current.agentId,
                          expectedRevision: current.revision,
                          sessionId: binding.sessionId,
                        }),
                      ),
                    ),
                  ),
                ),
              )
            : null,
        ),
  );
  function prepareAgentId(createName: any) {
    const agentId = 'agent-' + crypto.randomUUID();
    const key = JSON.stringify({ type: 'define', agentId, name: createName });
    retry.current = { key, requestId: crypto.randomUUID(), agentId, createName };
    return agentId;
  }
}

export function OwnerTeamOverview({ h, React, call, roomId, selectedResults = [], onSelectResult }: MeshRecord) {
  const [attempt, setAttempt] = React.useState(0);
  const [result, setResult] = React.useState(null);
  React.useEffect(() => {
    let current = true;
    setResult(null);
    Promise.resolve()
      .then(() => call('teamOverview', { roomId }))
      .then(
        (value: any) => {
          if (current) setResult({ value });
        },
        (error: any) => {
          if (current)
            setResult({
              error: error?.code === 'FORBIDDEN' ? '当前无权查看 Team 概览。' : '暂时无法读取 Team 概览。',
            });
        },
      );
    return () => {
      current = false;
    };
  }, [call, roomId, attempt]);

  const states: MeshRecord = {
    absent: '本机暂无 Team 记录',
    active: '活动中',
    paused: '已暂停',
    archived: '已归档',
  };
  const labels: MeshRecord = {
    planned: '已计划',
    ready: '就绪',
    active: '进行中',
    review: '待审查',
    accepted: '已验收',
    blocked: '受阻',
    failed: '失败',
    cancelled: '已取消',
    queued: '排队中',
    acknowledged: '已确认',
    running: '运行中',
    uncertain: '待人工核对',
    succeeded: '已提交结果',
  };
  const value = result?.value;
  let summary = '正在读取 Team 概览…';
  if (result?.error) summary = result.error;
  else if (result && !value?.known)
    summary = value?.reason === 'TEAM_DISABLED' ? '本机未启用 Team 执行。' : '本机 Team 状态暂不可用。';
  else if (value?.known) summary = states[value.status] ?? '未知状态';
  const counts = (title: string, items: MeshRecord[]) =>
    h(
      'div',
      null,
      h('strong', null, title),
      h(
        'ul',
        null,
        ...Object.entries(items).map(([state, count]: any) =>
          h('li', { key: state }, (labels[state] ?? state) + ' ' + count),
        ),
        Object.keys(items).length ? null : h('li', null, '暂无记录'),
      ),
    );
  return h(
    'section',
    { className: 'lm-task lm-ownerTeamOverview', 'aria-label': 'Team 概览' },
    h(
      'div',
      { className: 'lm-workspacePageHead' },
      h('h3', null, 'Team 概览 · 本机'),
      h(
        'button',
        {
          type: 'button',
          className: 'lm-btn',
          disabled: result === null,
          onClick: () => {
            setResult(null);
            setAttempt((value: any) => value + 1);
          },
        },
        '刷新概览',
      ),
    ),
    h('p', { role: 'status' }, summary),
    onSelectResult && value?.known
      ? value.resultRefs?.map((ref: MeshRecord) => {
          const selected = selectedResults.some(
            (row: MeshRecord) => row.executionId === ref.executionId && row.resultHash === ref.resultHash,
          );
          return h(
            'div',
            { key: ref.executionId },
            h(
              'span',
              null,
              ref.executionId +
                ' · ' +
                (labels[ref.reviewStatus] ?? ref.reviewStatus) +
                ' · ' +
                ref.resultHash.slice(0, 12) +
                ' ',
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'lm-btn lm-selectTaskResult',
                'aria-pressed': selected,
                disabled: !selected && selectedResults.length >= 8,
                onClick: () => onSelectResult(ref),
              },
              selected ? '取消引用' : '引用成果',
            ),
          );
        })
      : null,
    value?.known && value.status !== 'absent' && value.taskCounts && value.executionCounts
      ? h('div', null, counts('任务状态', value.taskCounts), counts('执行状态', value.executionCounts))
      : null,
    value?.tasks?.length
      ? h(
          'ul',
          { 'aria-label': 'Team 任务' },
          ...value.tasks.map((task: MeshRecord) =>
            h(
              'li',
              { key: task.taskId },
              task.title +
                ' · ' +
                (labels[task.status] ?? '未知状态') +
                (task.executionId ? ' · ' + task.executionId : ''),
            ),
          ),
        )
      : null,
    value?.known &&
      value.status !== 'absent' &&
      value.status !== 'archived' &&
      Number.isSafeInteger(value.generation)
      ? h(OwnerPlanPanel, { key: roomId, h, React, call, roomId, model: ownerPlanPanelModel, newRequestId: rpcId })
      : null,
    value?.known &&
      value.status !== 'absent' &&
      value.status !== 'archived' &&
      Number.isSafeInteger(value.generation)
      ? h(OwnerResultPanel, {
          key: 'result:' + roomId,
          h,
          React,
          call,
          roomId,
          model: ownerResultPanelModel,
          newRequestId: rpcId,
        })
      : null,
  );
}

export function ReclaimReportPane({ h, React, call, labels = {} }: MeshRecord) {
  const copy = {
    report: '本机工作目录回收记录',
    read: '查看报告',
    reload: '刷新',
    loading: '读取中…',
    empty: '本机暂无可显示的回收记录。',
    failed: '读取失败，请重试。',
    ...labels,
  };
  const [rows, setRows] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const read = async () => {
    setBusy(true);
    try {
      const result = await call('teamReclaimReport', {});
      setRows(Array.isArray(result) ? result : false);
    } catch {
      setRows(false);
    } finally {
      setBusy(false);
    }
  };
  return h(
    'section',
    { className: 'lm-workspacePage' },
    h('h2', null, copy.report),
    h(
      'button',
      { type: 'button', className: 'lm-btn lm-reclaimRead', disabled: busy, onClick: read },
      busy ? copy.loading : rows === null ? copy.read : copy.reload,
    ),
    h(
      'div',
      { 'aria-live': 'polite', style: { overflowWrap: 'anywhere', maxHeight: '20rem', overflow: 'auto' } },
      rows === false
        ? copy.failed
        : rows?.length === 0
          ? copy.empty
          : rows?.map((row: MeshRecord) =>
              h(
                'p',
                { key: row.executionId },
                h('strong', null, row.status),
                ' · ',
                new Date(row.at).toLocaleString(),
                ' · ',
                row.executionId,
                h('br'),
                row.reason,
              ),
            ),
    ),
  );
}
