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
          firstRun ? '可以先在本机创建项目，也可以连接另一台设备。' : stale ? '当前为上次成功读取的记录' : count ? '有 ' + count + ' 项工作需要你处理' : '当前范围内没有待办',
        ),
      ),
      h(
        'div',
        { className: 'lm-workButtons' },
        button(refreshing ? '刷新中…' : '刷新', onRefresh),
        todo
          ? button('返回工作台', () => onGo('home'))
          : firstRun ? button('新建项目', onCreate, 'lm-workStart') : button(launch ? '取消' : '＋ 发起任务', () => setLaunch(!launch), 'lm-workStart'),
      ),
    ),
    firstRun ? h('div', { className: 'lm-welcome' },
      h('section', { className: 'lm-local' },
        h('small', null, '本机设备'),
        h('h2', null, self?.name || '本机'),
        h('code', null, self?.nodeId || '正在读取节点信息'),
        h('p', null, check ? (check.signed ? '已启用消息签名' : '未启用消息签名') : '正在读取签名状态'),
        button('管理与诊断', () => onGo('manage'))),
      h('section', null,
        h('small', null, '跨设备协作'),
        h('h2', null, check?.pairing ? '等待配对' : check ? '已发现 ' + check.discovered + ' 台设备' : '正在检查网络'),
        check?.pairing ? h('ol', null,
          h('li', null, '让两台设备连接同一局域网，交换节点 ID。'),
          h('li', null, '两端重启 mesh-web.command，分别填入对方的节点 ID 和相同的共享密钥。'),
          h('li', null, '在网络总览确认设备，再互发一条测试消息。'))
        : h('p', null, '在网络总览中查看其他设备，确认双方的连接状态。'),
        button('打开网络总览', () => onGo('network'))))
      : null,
    firstRun ? h('section', { className: 'lm-firstProject' },
      h('h2', null, '开始第一次协作'),
      h('p', null, '创建项目，在成员页邀请本机会话，再分配第一项任务。已有团队项目时，可以直接查找并加入。'),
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
              : check.discovered + ' 台已发现 · ' + check.matched + ' 台在本机白名单',
            check.receipts !== 'sqlite' ? ' · 已读存储异常' : '',
            !check.signed ? ' · 消息未签名' : '',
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
            check.signed ? '本机已配置签名。请核对双方密钥一致。' : '请先设置双方共享密钥，再发送协作内容。',
            check.pairing
              ? '等待配对。重启验收脚本并输入对方节点 ID。'
              : check.trusted
                ? '白名单共 ' + check.trusted + ' 台，请确认对方也已添加本机。'
                : '尚未限制来源节点，请配置白名单。',
          ),
          h(
            'p',
            null,
            check.receipts === 'sqlite'
              ? 'SQLite 已读记录已加载'
              : check.receipts === 'log'
                ? 'SQLite 不可用。人类已读使用日志，Agent 已读仅保存在内存。'
                : 'SQLite 写入出现异常。请检查磁盘空间和权限后重启。',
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
