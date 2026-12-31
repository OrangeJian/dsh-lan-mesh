/** Read-only projections of observed node records; never conveys dispatch authority. */
export function NetworkWorkbench(props: MeshRecord) {
  const { h, React } = props,
    model = props.model ?? {},
    stale = model.stale === true;
  const source = Array.isArray(model.nodes) ? model.nodes : [],
    seen = new Set();
  const nodes = source.filter(
    (n: any) => n && typeof n.id === 'string' && n.id && !seen.has(n.id) && (seen.add(n.id), true),
  );
  const [modeChoice, setMode] = React.useState(null);
  const mode = modeChoice ?? (nodes.length > 10 ? 'list' : 'topology');
  const [query, setQuery] = React.useState('');
  const [selectedId, setSelectedId] = React.useState(
    () => nodes.find((n: any) => n.local)?.id || nodes[0]?.id || '',
  );
  const clean = (value: unknown) => (typeof value === 'string' ? value : '');
  const numeric = (value: any) => (Number.isFinite(value) && value >= 0 ? String(Math.trunc(value)) : null);
  const matching = nodes.filter((n: any) =>
    (clean(n.name) + ' ' + n.id).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const selected = nodes.find((n: any) => n.id === selectedId) || nodes.find((n: any) => n.local) || nodes[0];
  const pairing = model.pairing && typeof model.pairing === 'object' ? model.pairing : null;
  const [confirm, setConfirm] = React.useState(null);
  const [pairBusy, setPairBusy] = React.useState('');
  const [pairError, setPairError] = React.useState('');
  const label = (key: string, fallback: any) => clean(props.labels?.[key]) || fallback;
  const allowlist = pairing?.trustedPeers?.length ?? 0;
  const accessRule = allowlist
    ? label('allowlistRule', '未配对设备仅限白名单内的设备') + (pairing.clusterSecretSet ? label('secretAlso', '，还需共享口令') : '')
    : pairing?.mode === 'required'
      ? label('pairedOnly', '仅已配对设备可投递')
      : pairing?.clusterSecretSet
        ? label('secretOnly', '未配对设备需共享口令')
        : label('openDelivery', '同网段设备可直接投递');
  const acceptHint = label('pairAcceptHint', '请与对方核对下方节点 ID。确认后允许这台设备向本机投递消息。');
  const pairingBadge = (n: any) => {
    if (n.local || !pairing) return null;
    if (n.trusted && n.pairing !== 'paired')
      return { text: label('pairTrusted', '已信任'), cls: 'lm-networkPairTrusted' };
    switch (n.pairing) {
      case 'paired':
        return { text: label('pairPaired', '已配对'), cls: 'lm-networkPairPaired' };
      case 'pending-in':
        return { text: label('pairPendingIn', '待确认'), cls: 'lm-networkPairPending' };
      case 'pending-out':
        return { text: label('pairPendingOut', '等待对方确认'), cls: 'lm-networkPairPending' };
      default:
        return pairing.mode === 'required'
          ? { text: label('pairUnpaired', '未配对'), cls: 'lm-networkPairUnpaired' }
          : null;
    }
  };
  const runPairing = async (action: string, nodeId: string) => {
    if (typeof props.onPairing !== 'function' || pairBusy) return;
    setPairBusy(action + ':' + nodeId);
    setPairError('');
    try {
      await props.onPairing(action, nodeId);
      setConfirm(null);
    } catch (error: any) {
      setPairError(String(error?.message ?? error));
    } finally {
      setPairBusy('');
    }
  };
  const runMode = async (mode: string) => {
    if (typeof props.onPairingMode !== 'function' || pairBusy) return;
    setPairBusy('mode:' + mode);
    setPairError('');
    try {
      await props.onPairingMode(mode);
      setConfirm(null);
    } catch (error: any) {
      setPairError(String(error?.message ?? error));
    } finally {
      setPairBusy('');
    }
  };
  // Inline two-step confirmation: the first click arms, the second executes.
  // The armed state always shows the full node id being acted on.
  const confirmBlock = (action: string, nodeId: string, prompt: string, execute: () => void) =>
    confirm?.action === action && confirm?.nodeId === nodeId
      ? h(
          'div',
          { className: 'lm-networkPairConfirm', role: 'group', 'aria-label': prompt },
          h('p', { className: 'lm-networkPairPrompt' }, prompt),
          h('p', { className: 'lm-networkDetailId' }, nodeId),
          h(
            'div',
            { className: 'lm-networkPairActions' },
            h(
              'button',
              {
                type: 'button',
                className: 'lm-btn lm-networkPairExecute',
                disabled: Boolean(pairBusy),
                onClick: execute,
              },
              pairBusy ? label('pairWorking', '处理中…') : label('pairConfirm', '确认'),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'lm-btn lm-networkPairCancel',
                disabled: Boolean(pairBusy),
                onClick: () => setConfirm(null),
              },
              label('pairCancel', '取消'),
            ),
          ),
        )
      : null;
  const pairButton = (action: string, nodeId: string, text: string, cls: string) =>
    h(
      'button',
      {
        type: 'button',
        className: 'lm-btn ' + cls,
        disabled: Boolean(pairBusy),
        onClick: () => setConfirm({ action, nodeId }),
      },
      text,
    );
  const alone = !stale && !nodes.some((n: any) => !n.local);
  const local = nodes.find((n: any) => n.local),
    chart = matching.slice(0, 10),
    remoteChart = chart.filter((n: any) => !n.local);
  const position = (n: any) =>
    n.local
      ? { x: 50, y: 50 }
      : (() => {
          const i = remoteChart.indexOf(n),
            angle = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, remoteChart.length);
          return { x: 50 + 36 * Math.cos(angle), y: 50 + 36 * Math.sin(angle) };
        })();
  const sessions = (n: any) =>
    stale ? '会话数量暂未确认' : numeric(n.sessions) === null ? '会话数量暂未确认' : '会话 ' + numeric(n.sessions) + ' 个';
  const age = (n: any) =>
    stale
      ? '是否在线暂未确认'
      : n.local
        ? '本机记录'
        : Number.isFinite(n.ageSeconds) && n.ageSeconds >= 0
          ? '约 ' + Math.floor(n.ageSeconds) + ' 秒前发现'
          : '最近发现时间未知';
  const nodeButton = (n: any, topology: any) => {
    const p = position(n);
    const badge = pairingBadge(n);
    return h(
      'button',
      {
        type: 'button',
        key: n.id,
        className: 'lm-networkNode' + (selected?.id === n.id ? ' lm-networkNodeSelected' : ''),
        'aria-pressed': selected?.id === n.id,
        onClick: () => setSelectedId(n.id),
        style: topology ? { left: p.x + '%', top: p.y + '%' } : undefined,
      },
      h('strong', null, clean(n.name) || n.id),
      badge ? h('span', { className: 'lm-networkPairBadge ' + badge.cls }, badge.text) : null,
      h('span', { className: 'lm-networkNodeId' }, n.id),
      h('span', { className: 'lm-networkNodeFact' }, n.local ? '本机' : age(n)),
      h('span', { className: 'lm-networkNodeFact' }, sessions(n)),
    );
  };
  return h(
    'section',
    { className: 'lm-networkWorkbench', 'aria-label': '网络总览' },
    h(
      'header',
      { className: 'lm-networkHeader' },
      h(
        'div',
        null,
        h('h1', null, label('title', '网络总览')),
        h('p', null, '这里能看到本机和同网段发现的其他设备。'),
      ),
      h(
        'button',
        { type: 'button', className: 'lm-btn lm-networkRefresh', onClick: props.onRefresh },
        label('refresh', '刷新'),
      ),
    ),
    stale
      ? h(
          'div',
          { className: 'lm-networkStale', role: 'status' },
          '数据已过期：以下为上次读取的记录，请刷新确认。',
        )
      : null,
    pairing && pairing.pendingIn.length > 0
      ? h(
          'div',
          { className: 'lm-networkPairBanner', role: 'status' },
          h(
            'p',
            { className: 'lm-networkPairBannerTitle' },
            label('pairBannerTitle', '有配对请求待处理，请双方核对设备信息。'),
          ),
          ...pairing.pendingIn.map((row: any) =>
            h(
              'div',
              { className: 'lm-networkPairBannerRow', key: row.nodeId },
              h('span', null, clean(row.name) || row.nodeId),
              h('span', { className: 'lm-networkDetailId' }, row.nodeId),
              pairButton('banner-accept', row.nodeId, label('pairAccept', '接受配对'), 'lm-networkPairAccept'),
              confirmBlock('banner-accept', row.nodeId, acceptHint, () => runPairing('pairingAccept', row.nodeId)),
              h(
                'button',
                {
                  type: 'button',
                  className: 'lm-btn lm-networkPairReview',
                  disabled: Boolean(pairBusy),
                  onClick: () => setSelectedId(row.nodeId),
                },
                label('pairReview', '查看'),
              ),
            ),
          ),
        )
      : null,
    pairing
      ? h(
          'div',
          { className: 'lm-networkPairMode', role: 'group', 'aria-label': label('pairModeLabel', '设备配对模式') },
          h(
            'span',
            { className: 'lm-networkPairModeText' },
            pairing.mode === 'required' ? label('pairModeRequired', '需配对模式') : label('pairModeOpenShort', '开放模式'),
            ' · ' + accessRule + ' · ' + label('pairPairedCount', '已配对') + ' ' + pairing.pairedCount + ' ' + label('pairDevicesUnit', '台'),
          ),
          pairing.mode === 'required'
            ? pairButton('mode-open', '', label('pairSwitchOpen', '切换到开放模式'), 'lm-networkPairModeSwitch')
            : pairButton('mode-required', '', label('pairSwitchRequired', '切换到需配对模式'), 'lm-networkPairModeSwitch'),
          confirmBlock(
            'mode-open',
            '',
            label(
              'pairSwitchOpenHint',
              '切换后不再强制配对。白名单和共享口令仍然生效，未配置时同网段设备可直接投递。确定切换？',
            ),
            () => runMode('open'),
          ),
          confirmBlock(
            'mode-required',
            '',
            label(
              'pairSwitchRequiredHint',
              '需配对模式下，未配对且不在信任列表的设备将被拒绝投递。已配对设备不受影响。确定切换？',
            ),
            () => runMode('required'),
          ),
          pairError ? h('p', { className: 'lm-networkPairError', role: 'alert' }, pairError) : null,
        )
      : null,
    h(
      'div',
      { className: 'lm-networkSummary' },
      h('span', null, stale ? '设备数量暂未确认' : '本机 ' + (local ? '1 台' : '暂未确认')),
      h('span', null, stale ? '其他设备数量暂未确认' : '发现其他设备 ' + (numeric(model.peerCount) ?? '暂未确认') + ' 台'),
      h('span', null, '能否派任务：进房间后确认'),
    ),
    h(
      'div',
      { className: 'lm-networkToolbar' },
      h('input', {
        type: 'search',
        className: 'lm-networkSearch',
        'aria-label': '搜索设备名称或节点ID',
        placeholder: '搜索设备名称或节点 ID',
        value: query,
        onChange: (event: any) => setQuery(event.target.value),
      }),
      h(
        'div',
        { role: 'group', 'aria-label': '网络显示方式' },
        h(
          'button',
          {
            type: 'button',
            className: 'lm-networkModeTopology',
            'aria-pressed': mode === 'topology',
            onClick: () => setMode('topology'),
          },
          '拓扑',
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'lm-networkModeList',
            'aria-pressed': mode === 'list',
            onClick: () => setMode('list'),
          },
          '列表',
        ),
      ),
    ),
    h(
      'div',
      { className: 'lm-networkLayout' },
      h(
        'div',
        { className: 'lm-networkPrimary' },
        alone
          ? h(
              'div',
              { className: 'lm-networkGuide', role: 'note' },
              h('p', { className: 'lm-networkGuideTitle' }, '还没有发现其他设备，按这三步检查：'),
              h(
                'ol',
                { className: 'lm-networkGuideSteps' },
                h('li', null, '对方机器上也打开 DSH，并启用本插件。'),
                h('li', null, '两台机器连到同一个局域网（同一网段）。'),
                h('li', null, model.portHint
                  ? '检查本机防火墙是否允许 ' + model.portHint + '，然后刷新。'
                  : '在工作台的双机自检中核对实际端口，再检查防火墙。'),
              ),
            )
          : null,
        mode === 'list'
          ? h('div', { className: 'lm-networkList' }, ...matching.map((n: any) => nodeButton(n, false)))
          : h(
              'div',
              { className: 'lm-networkTopology' + (alone ? ' lm-networkTopologyEmpty' : '') },
              h(
                'svg',
                {
                  className: 'lm-networkEdges',
                  viewBox: '0 0 100 100',
                  preserveAspectRatio: 'none',
                  'aria-hidden': 'true',
                },
                ...(local && chart.some((n: any) => n.id === local.id) ? remoteChart : []).map((n: any) => {
                  const p = position(n);
                  return h('line', { key: n.id, className: 'lm-networkSpoke', x1: 50, y1: 50, x2: p.x, y2: p.y });
                }),
              ),
              ...chart.map((n: any) => nodeButton(n, true)),
            ),
        mode === 'topology'
          ? h('p', { className: 'lm-networkCompactNotice' }, '小窗以节点排列显示；节点详情和列表入口保持可用。')
          : null,
        matching.length === 0
          ? h(
              'p',
              { className: 'lm-networkHint' },
              nodes.length ? '没有匹配的设备记录。' : '暂无设备记录，请刷新后核对。',
            )
          : null,
        mode === 'topology' && matching.length > 10
          ? h(
              'p',
              { className: 'lm-networkHint' },
              '拓扑仅展示当前匹配的前10个节点；请切换列表查看全部 ' + matching.length + ' 个。',
            )
          : null,
        !local ? h('p', { className: 'lm-networkHint' }, '本机信息还没读取到，请稍等或刷新。') : null,
        h(
          'p',
          { className: 'lm-networkHint' },
          '连线只表示本机发现了这台设备，不代表连接畅通，也不代表可以直接派任务。',
        ),
      ),
      selected
        ? h(
            'aside',
            { className: 'lm-networkDetail', 'aria-label': '所选节点详情' },
            h('h2', null, clean(selected.name) || selected.id),
            h('p', { className: 'lm-networkDetailId' }, selected.id),
            h(
              'dl',
              null,
              h('dt', null, '来源'),
              h('dd', null, selected.local ? '本机' : '发现记录'),
              h('dt', null, '最近发现'),
              h('dd', null, age(selected)),
              h('dt', null, '会话'),
              h('dd', null, sessions(selected)),
              h('dt', null, '运行情况'),
              h(
                'dd',
                null,
                stale
                  ? '运行情况暂未确认'
                  : selected.local && numeric(selected.running) !== null
                    ? '正在运行 ' + numeric(selected.running)
                    : selected.local
                      ? '本机运行情况暂未确认'
                      : '对方运行情况暂未确认',
              ),
              h('dt', null, '派任务'),
              h('dd', null, '进房间后按成员角色确认'),
              pairing && !selected.local
                ? h('dt', null, label('pairStatusLabel', '配对状态'))
                : null,
              pairing && !selected.local
                ? h(
                    'dd',
                    null,
                    pairingBadge(selected)?.text ??
                      (pairing.mode === 'open' ? label('pairModeOpenShort', '开放模式') : label('pairUnpaired', '未配对')),
                  )
                : null,
            ),
            pairing && !selected.local
              ? h(
                  'div',
                  { className: 'lm-networkPairDetail' },
                  selected.pairing === 'paired'
                    ? pairButton('pairingRevoke', selected.id, label('pairRevoke', '解除配对'), 'lm-networkPairRevoke')
                    : selected.pairing === 'pending-in'
                      ? h(
                          'div',
                          { className: 'lm-networkPairActions' },
                          pairButton('pairingAccept', selected.id, label('pairAccept', '接受配对'), 'lm-networkPairAccept'),
                          pairButton('pairingReject', selected.id, label('pairReject', '拒绝'), 'lm-networkPairReject'),
                        )
                      : selected.pairing === 'pending-out'
                        ? h(
                            'div',
                            null,
                            h(
                              'p',
                              { className: 'lm-networkHint' },
                              label('pairWaitingHint', '已发出配对请求，等待对方在它的网络总览里确认。'),
                            ),
                            pairButton('pairingReject', selected.id, label('pairCancelRequest', '取消请求'), 'lm-networkPairReject'),
                          )
                        : selected.trusted
                          ? h(
                              'p',
                              { className: 'lm-networkHint' },
                              label('pairTrustedHint', '这台设备已在 trustedPeers 信任列表中，可以直接投递；也可以再配对，之后认设备密钥。'),
                            )
                          : null,
                  selected.pairing !== 'paired' && selected.pairing !== 'pending-in' && selected.pairing !== 'pending-out'
                    ? pairButton('pairingRequest', selected.id, label('pairRequest', '发起配对'), 'lm-networkPairRequest')
                    : null,
                  confirmBlock(
                    'pairingRequest',
                    selected.id,
                    label(
                      'pairRequestHint',
                      '向这台设备发起配对？首次配对请在可信网络进行：配对密钥会明文发送一次，对方确认后双方才可互相投递。',
                    ),
                    () => runPairing('pairingRequest', selected.id),
                  ),
                  confirmBlock(
                    'pairingAccept',
                    selected.id,
                    acceptHint,
                    () => runPairing('pairingAccept', selected.id),
                  ),
                  confirmBlock(
                    'pairingReject',
                    selected.id,
                    label('pairRejectHint', '拒绝或取消与这台设备的配对请求？'),
                    () => runPairing('pairingReject', selected.id),
                  ),
                  confirmBlock(
                    'pairingRevoke',
                    selected.id,
                    label('pairRevokeHint', '解除配对后将按未配对设备处理。开放模式或白名单仍可能允许投递。确定解除？'),
                    () => runPairing('pairingRevoke', selected.id),
                  ),
                )
              : null,
            h('p', { className: 'lm-networkHint' }, '会话列表可能不完整；没看到不代表对方没有会话。'),
          )
        : null,
    ),
  );
}
