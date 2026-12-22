export function InboxWorkbench(props: MeshRecord) {
  const { h, React } = props;
  const [query, setQuery] = React.useState(''),
    [filter, setFilter] = React.useState('all'),
    [selected, setSelected] = React.useState(''),
    [confirm, setConfirm] = React.useState(false),
    [busy, setBusy] = React.useState(false),
    [error, setError] = React.useState('');
  const life = React.useRef({ alive: true, pending: false }),
    focus = React.useRef(null),
    detailFocus = React.useRef(null);
  React.useEffect(() => {
    life.current.alive = true;
    return () => {
      life.current.alive = false;
    };
  }, []);
  const model = props.modelOf({
    messages: props.messages,
    self: props.self,
    rooms: props.rooms,
    peers: props.peers,
    query,
    filter,
  });
  const row = model.allRows.find((r: any) => r.key === selected);
  React.useEffect(() => {
    if (selected) detailFocus.current?.focus?.();
  }, [selected]);
  const readableIdentity =
    !!row &&
    typeof row.id === 'string' &&
    row.id.trim() !== '' &&
    typeof row.nodeId === 'string' &&
    row.nodeId.trim() !== '';
  const close = () => {
    setSelected('');
    focus.current?.focus?.();
  };
  const act = async (all: any) => {
    if (life.current.pending) return;
    if (!all && !readableIdentity) {
      setError('消息身份不完整，无法单独标为已读');
      return;
    }
    const submitted = selected;
    life.current.pending = true;
    setBusy(true);
    setError('');
    try {
      const result = all
        ? await props.onMarkRead(confirm.revision)
        : await props.onMarkMessageRead(row.id, row.nodeId);
      if (!life.current.alive) return;
      if (result === 'changed') {
        setConfirm(false);
        setError('未读列表已变化，本次未清除任何提醒。请核对后重新确认。');
        return;
      }
      if (result === false) {
        setError('保存已读状态失败，请重试');
        return;
      }
      setSelected((current: any) => (current === submitted ? '' : current));
      setConfirm(false);
    } catch {
      if (life.current.alive) setError('保存已读状态失败，请重试');
    } finally {
      life.current.pending = false;
      if (life.current.alive) setBusy(false);
    }
  };
  const names: MeshRecord = { all: '全部未读', mentions: '@我', tasks: '任务', system: '系统' };
  return h(
    'section',
    {
      className: 'lm-inboxWorkbench' + (row ? ' lm-inboxHasDetail' : ''),
      onKeyDown: (e: any) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          if (confirm) setConfirm(false);
          else close();
        }
      },
    },
    h(
      'header',
      { className: 'lm-inboxToolbar' },
      h('h1', null, '收件箱'),
      h(
        'button',
        {
          type: 'button',
          className: 'lm-btn',
          disabled: busy || model.allRows.length === 0,
          title: model.allRows.length ? '确认所有未读提醒' : '当前没有未读提醒',
          onClick: () => {
            setError('');
            setConfirm({ revision: props.inboxRevision, count: model.allRows.length });
          },
        },
        '全部标为已读',
      ),
    ),
    h(
      'p',
      { className: 'lm-inboxScope' },
      '当前返回 ' + model.allRows.length + ' 条未读；搜索范围为本次返回的记录。',
    ),
    h(
      'div',
      { className: 'lm-inboxFilters' },
      h('input', {
        type: 'search',
        value: query,
        'aria-label': '搜索提醒',
        placeholder: '搜索正文、项目或来源',
        onChange: (e: any) => setQuery(e.target.value),
      }),
      h(
        'select',
        {
          value: model.activeFilter ?? filter,
          'aria-label': '提醒类型',
          onChange: (e: any) => setFilter(e.target.value),
        },
        ...(model.availableFilters ?? ['all']).map((id: string) =>
          h('option', { key: id, value: id }, names[id] || id),
        ),
      ),
    ),
    confirm
      ? h(
          'div',
          { className: 'lm-inboxConfirm', role: 'group', 'aria-label': '确认全部已读' },
          h(
            'p',
            null,
            '将收件箱中的 ' +
              confirm.count +
              ' 条提醒标为已读，包含搜索结果以外的提醒。列表变化时会要求重新确认。',
          ),
          h(
            'button',
            { type: 'button', className: 'lm-btn', disabled: busy, onClick: () => act(true) },
            '确认全部标为已读',
          ),
          h(
            'button',
            { type: 'button', className: 'lm-btn', disabled: busy, onClick: () => setConfirm(false) },
            '取消',
          ),
        )
      : null,
    error ? h('p', { role: 'alert', className: 'lm-error' }, error) : null,
    h(
      'div',
      { className: 'lm-inboxColumns' },
      h(
        'div',
        { className: 'lm-inboxList', 'aria-label': '未读提醒' },
        model.rows.length
          ? model.rows.map((item: any) =>
              h(
                'button',
                {
                  type: 'button',
                  key: item.key,
                  className: 'lm-msg lm-inboxRow' + (selected === item.key ? ' lm-inboxRowSelected' : ''),
                  'aria-pressed': selected === item.key,
                  onClick: (e: any) => {
                    focus.current = e.currentTarget;
                    setSelected(item.key);
                    setError('');
                  },
                },
                h(
                  'div',
                  { className: 'lm-inboxRowMeta' },
                  h('strong', null, item.sender),
                  h('span', null, item.roomLabel || '直接消息'),
                  h('time', null, item.timestamp),
                ),
                h('div', { className: 'lm-inboxPreview' }, item.preview || item.body),
                h('small', null, item.device),
              ),
            )
          : h('p', { className: 'lm-muted' }, '当前没有未读提醒。已读记录仍保留在原房间。'),
      ),
      row
        ? h(
            'aside',
            { className: 'lm-inboxDetail', 'aria-label': '提醒详情' },
            h('button', { type: 'button', className: 'lm-btn', ref: detailFocus, onClick: close }, '返回列表'),
            h('h2', null, row.sender),
            h('p', null, row.device + ' · ' + (row.roomLabel || '直接消息')),
            h('time', null, row.timestamp),
            h(
              'div',
              { className: 'lm-inboxFullText' },
              props.MarkdownText ? h(props.MarkdownText, { text: row.body }) : row.body,
            ),
            h(
              'div',
              { className: 'lm-inboxActions' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'lm-btn',
                  disabled: busy || !readableIdentity,
                  onClick: () => act(false),
                },
                busy ? '正在保存…' : '标为已读',
              ),
              !readableIdentity ? h('span', { role: 'status' }, '消息身份不完整，无法单独标为已读') : null,
              row.roomId
                ? h(
                    'button',
                    {
                      type: 'button',
                      className: 'lm-btn',
                      disabled: busy,
                      onClick: () => props.onOpenRoom?.(row.roomId),
                    },
                    '前往房间（不定位具体消息）',
                  )
                : null,
            ),
          )
        : h(
            'aside',
            { className: 'lm-inboxDetail lm-muted' },
            '选择左侧任意一条提醒查看全文；已读记录仍保留在原房间，查看不会自动标为已读。',
          ),
    ),
  );
}
