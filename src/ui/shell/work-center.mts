import type { workCenterView } from '../models/work-center.mjs';
type CenterModel = ReturnType<typeof workCenterView>;
type WorkRow = CenterModel['work'][number];

export function WorkCenter({
  h,
  React,
  model,
  todo,
  stale,
  refreshing,
  onRefresh,
  onGo,
  onOpen,
  onCreate,
  teamAvailable,
  readiness: check,
  pendingCards = 0,
  self,
  version,
}: {
  h: (...args: any[]) => any;
  React: MeshRecord;
  model: CenterModel;
  todo: boolean;
  stale: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onGo: (view: string) => void;
  onOpen: (roomId: string, row?: Pick<WorkRow, 'id' | 'team'>) => void;
  onCreate: () => void;
  teamAvailable: boolean;
  readiness?: MeshRecord;
  pendingCards?: number;
  self?: MeshRecord;
  version?: string;
}) {
  const [filter, setFilter] = React.useState('全部');
  const [query, setQuery] = React.useState('');
  const [launch, setLaunch] = React.useState(false);
  const [showAll, setShowAll] = React.useState(false);
  const leaders = model.active.filter((r) => r.isLeader);
  const remote = model.active.filter((r) => !r.isLeader);
  const count = model.todos.length;
  const categories = ['全部', '待审批', '待验收', '待分配', '待我完成', '待处理异常'];
  const selected = model.todos.filter(
    (r) =>
      (filter === '全部' || r.actions.includes(filter)) &&
      [r.title, r.roomName, r.owner, ...r.items.map((i) => i.title)].some((x) =>
        x.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
      ),
  );
  const button = (label: string, fn: () => void, kind = '') =>
    h('button', { type: 'button', className: 'lm-btn ' + kind, onClick: fn }, label);
  const date = (time: number) =>
    time
      ? new Date(time).toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
  function render(r: WorkRow) {
    const action = r.actions[0];
    const jump =
      action === '待审批'
        ? '核对方案'
        : action === '待验收'
          ? '查看成果'
          : action === '待分配'
            ? '安排分工'
            : action === '待处理异常'
              ? '检查原因'
              : '查看任务';
    return h(
      'article',
      { key: r.key, className: 'lm-workRow' },
      h(
        'div',
        { className: 'lm-workInfo' },
        h('small', null, r.roomName, ' · ', r.team ? '团队任务' : '单人任务', r.time ? ' · ' + date(r.time) : ''),
        h('strong', null, r.title),
        h(
          'div',
          { className: 'lm-workTags' },
          ...(r.actions.length ? r.actions : [r.label]).map((label) =>
            h('span', { key: label, 'data-alert': label === '待处理异常' }, label),
          ),
        ),
        r.reason ? h('p', null, r.reason) : null,
        h(
          'details',
          null,
          h('summary', null, '执行详情 · ', r.label),
          h('p', null, (r.team ? '协调者' : '承接人') + ' · ' + r.owner),
          r.items.length
            ? h(
                'div',
                null,
                h('progress', { max: r.items.length, value: r.done, 'aria-label': '已验收分工' }),
                ' ' + r.done + ' / ' + r.items.length + ' 已验收',
                h(
                  'ol',
                  null,
                  ...r.items.map((i) =>
                    h(
                      'li',
                      { key: i.id },
                      i.title || i.id,
                      ' · ',
                      i.worker,
                      ' · ',
                      i.label,
                      i.waiting.length ? h('small', null, '等待验收：' + i.waiting.join('、')) : null,
                    ),
                  ),
                ),
              )
            : null,
        ),
      ),
      button(jump, () => onOpen(r.roomId, r), 'lm-workJump'),
    );
  }
  const firstRun = !todo && !stale && !model.active.length && !model.work.length && !count;
  const paired = check?.paired ?? 0;
  const pending = check?.pairingPending ?? 0;
  const access = !check ? '正在读取设备状态' : check.pairing
    ? check.trusted ? '允许已配对和白名单内的设备' : '仅允许已配对设备'
    : check.trusted ? '未配对设备受白名单限制' : check.signed ? '未配对设备需共享口令' : '同网段设备可直接投递';
  const needsPairing = check?.pairing && !paired && !check.trusted;
  const nextSteps = [
    pending && pending + ' 个配对请求',
    pendingCards && pendingCards + ' 张摘要待确认',
    count && count + ' 项任务待办',
  ].filter(Boolean).join(' · ');
  const openTasks = model.work.filter((r) => !['done', 'accepted'].includes(r.status));
  return h(
    'section',
    { className: 'lm-workCenter lm-workspacePage' },
    h(
      'header',
      null,
      h(
        'div',
        null,
        h('h1', null, todo ? '我的待办' : '工作台'),
        h(
          'p',
          { 'aria-live': 'polite' },
          stale ? '当前为上次成功读取的记录' : nextSteps || (firstRun
            ? '先在本机整理项目，再邀请其他设备一起协作。' : '查看项目进展和离开期间的动态。'),
        ),
      ),
      h(
        'div',
        { className: 'lm-workButtons' },
        !todo && (!firstRun || nextSteps) ? button('回来汇总', () => onGo('digest')) : null,
        button(refreshing ? '刷新中…' : '刷新', onRefresh),
        todo
          ? button('返回工作台', () => onGo('home'))
          : firstRun ? button('新建项目', onCreate, 'lm-workStart') : button(launch ? '取消' : '＋ 发起任务', () => setLaunch(!launch), 'lm-workStart'),
      ),
    ),
    firstRun ? h('div', { className: 'lm-welcome' },
      h('section', { className: 'lm-local' },
        h('small', null, '本机设备'),
        h('h2', null, self?.selfName || self?.name || '本机'),
        h('code', null, self?.nodeId || '正在读取节点信息'),
        h('p', null, access),
        button('管理与诊断', () => onGo('manage'))),
      h('section', null,
        h('small', null, '跨设备协作'),
        h('h2', null, pending ? pending + ' 台设备等待确认' : paired ? '已配对 ' + paired + ' 台设备'
          : check ? '已发现 ' + check.discovered + ' 台设备' : '正在检查网络'),
        h('p', null, pending ? '请先与对方核对设备名称和节点 ID，再确认配对。'
          : needsPairing ? '两端在同一局域网打开插件。在网络总览选择设备并发起配对，另一端核对身份后接受。'
          : '在网络总览中选择设备，核对连接状态，再互发一条测试消息。'),
        button('打开网络总览', () => onGo('network'))))
      : null,
    firstRun ? h('section', { className: 'lm-firstProject' },
      h('h2', null, '开始第一次协作'),
      h('ol', {className: 'lm-getStarted'},
        h('li', null, h('strong', null, '新建项目'), h('p', null, '写下目标，或加入已有项目。')),
        h('li', null, h('strong', null, '选本机 Agent'), h('p', null, '在成员页添加会话，在对话中 @ 它。')),
        h('li', null, h('strong', null, '分享结论'), h('p', null, '点「整理上下文」，核对摘要后再分享。'))),
      button('项目列表', () => onGo('rooms'))) : null,
    !todo && check
      ? h(
          'details',
          { className: 'lm-workBox lm-preflight' },
          h(
            'summary',
            null,
            '双机自检 · ',
            stale
              ? '连接中断，以下为上次记录'
              : check.discovered + ' 台已发现 · ' + paired + ' 台已配对 · ' + check.matched + ' 台在本机白名单',
            check.receipts !== 'sqlite' ? ' · 已读存储异常' : '',
            !check.signed && !check.pairing && !check.trusted ? ' · 未配对设备无需口令' : '',
          ),
          h(
            'p',
            null,
            '插件 ' + version + ' · 本机 ',
            h('code', null, self?.nodeId),
            ' · HTTP ' + self?.port + ' · UDP ' + self?.discoveryPort,
          ),
          check.configuredPort && check.configuredPort !== self?.port
            ? h(
                'p',
                { role: 'alert' },
                '配置端口 ' + check.configuredPort + ' 未生效。请按实际 HTTP 端口检查静态地址。',
              )
            : null,
          h(
            'p',
            null,
            !check.discovered
              ? '未发现设备。检查同一局域网、UDP 端口和防火墙，广播受限时配置静态地址。'
              : '发现设备不代表双向可达，请互发一条测试消息。',
          ),
          h(
            'p',
            null,
            access + '。已配对设备使用各自的配对密钥。',
            check.signed ? '其他获准设备需使用相同的共享口令。' : '',
            check.trusted ? '白名单共 ' + check.trusted + ' 台。' : '',
            needsPairing ? '可在网络总览中发起配对。' : '',
          ),
          h(
            'p',
            null,
            check.receipts === 'sqlite'
              ? 'SQLite 已读记录已加载'
              : check.receipts === 'log'
                ? 'SQLite 不可用。人类已读使用日志，Agent 已读仅保存在内存。'
                : 'SQLite 写入出现异常。请检查磁盘空间和权限后重启。',
            check.projectMessages === 'sqlite' ? ' · 项目聊天使用 SQLite'
              : check.projectMessages === 'degraded' ? ' · 项目聊天已回退到日志' : ' · 项目聊天使用日志',
            check.projects?.mode === 'sqlite' ? ' · 项目与文档使用 SQLite' : ' · 项目库未就绪',
            check.projects?.pending >= 0 ? ' · 待补发 ' + check.projects.pending + ' 条' : ' · 离线队列不可用',
            ' · 历史窗口外未读 ' + check.olderUnread + ' 条',
          ),
          h(
            'p',
            null,
            teamAvailable
              ? 'Team 已启动 · 本机授权 ' + check.grants + ' 条。派单前核对房间和执行会话。'
              : check.teamEnabled
                ? 'Team 未就绪，请检查签名、白名单与启动日志。'
                : 'Team 未启用，可先验证消息和普通任务。',
          ),
          button('查看设备', () => onGo('network'), 'lm-checkNetwork'),
        )
      : null,
    launch
      ? h(
          'section',
          { className: 'lm-workBox' },
          h('h2', null, '选择项目空间'),
          leaders.length
            ? h('p', null, '进入项目后选择单人或团队任务，核对资料再发送。')
            : h('p', null, '只有项目负责人可以派发任务。可新建项目，或联系已有项目的负责人。'),
          ...leaders.map((r) =>
            h(
              'button',
              { key: r.id, type: 'button', className: 'lm-btn lm-workLaunch', onClick: () => onOpen(r.id) },
              r.name + ' · ' + r.id,
            ),
          ),
          button('新建项目', onCreate),
        )
      : null,
    !todo && !firstRun
      ? h(
          'div',
          { className: 'lm-workMetrics' },
          ...[
            ['我的待办', count],
            ['执行中', model.running.length],
            ['未完成任务', openTasks.length],
            ['已加入项目', model.active.length],
          ].map(([label, n]) => h('div', { key: label }, h('small', null, label), h('strong', null, n))),
        )
      : null,
    todo
      ? h(
          'p',
          { className: 'lm-workHint' },
          '待办跨所有房间汇总需要你处理的事项（审批、验收、分配）；收件箱看的是消息和未读，两边互不替代。',
        )
      : null,
    firstRun ? null : h(
      'section',
      { className: 'lm-workBox' },
      todo
        ? h(
            'div',
            null,
            h('input', {
              className: 'lm-input',
              type: 'search',
              value: query,
              placeholder: '搜索项目、任务或负责人',
              'aria-label': '搜索待办',
              onChange: (e: MeshRecord) => setQuery(e.target.value),
            }),
            h(
              'div',
              { className: 'lm-workFilters' },
              ...categories.map((k) =>
                h(
                  'button',
                  { type: 'button', key: k, 'aria-pressed': filter === k, onClick: () => setFilter(k) },
                  k,
                ),
              ),
            ),
          )
        : h(
            'header',
            null,
            h('h2', null, '需要我处理'),
            button('全部待办', () => onGo('todos'), 'lm-workAll'),
          ),
      ...(todo ? selected : model.todos.slice(0, 4)).map(render),
      !(todo ? selected.length : count)
        ? h(
            'p',
            null,
            count
              ? '没有符合筛选条件的待办。'
              : stale
                ? '请刷新后确认待办。'
                : '消息已读不会清除待办。任务状态变化后，这里会自动更新。',
          )
        : null,
    ),
    !todo && !firstRun
      ? h(
          'section',
          { className: 'lm-workBox' },
          h(
            'header',
            null,
            h('h2', null, '项目进展'),
            button(showAll ? '仅看未完成' : '含已完成', () => setShowAll(!showAll)),
          ),
          ...(showAll ? model.work : openTasks).filter((r) => !r.actions.length).map(render),
          !(showAll ? model.work : openTasks).some((r) => !r.actions.length)
            ? h('p', null, '暂无其他任务进展。')
            : null,
        )
      : null,
    todo && !model.active.length
      ? h(
          'section',
          { className: 'lm-workBox' },
          h('h2', null, '开始第一次协作'),
          h('p', null, '创建项目后，在成员页邀请会话，再发起任务。'),
          button('新建项目', onCreate),
          button('查看设备', () => onGo('network')),
        )
      : null,
    firstRun ? null : h(
      'footer',
      null,
      '统计已加入项目的普通任务和本机负责的团队任务。',
      !teamAvailable ? '本机未开启团队执行。' : '',
      remote.length
        ? h(
            'details',
            null,
            h('summary', null, '远端项目看板单独读取 · ' + remote.length),
            ...remote.map((r) =>
              h(
                'button',
                {
                  key: r.id,
                  type: 'button',
                  className: 'lm-btn',
                  onClick: () => onOpen(r.id, { id: '', team: true }),
                },
                r.name + ' · ' + r.id,
              ),
            ),
          )
        : null,
    ),
  );
}
