import type { awayDigestView, DigestItem } from '../models/away-digest.mjs';

// A slow project must not fan out an unbounded number of requests.
// Keep cached documents visible, but never advance the cursor on partial data.
export const loadDigestRooms = async (
  rooms: MeshRecord[], pending: MeshRecord, call: MeshRecord['call'], live = () => true,
) => {
  const documentsByRoom: MeshRecord = {};
  const draftsByRoom: MeshRecord = {};
  const missing: string[] = [];
  let index = 0;
  const worker = async () => {
    while (live() && index < rooms.length) {
      const room = rooms[index++];
      const read = async (method: string, field: string, output: MeshRecord, label: string) => {
        try {
          const value = await call(method, { roomId: room.id });
          if (Array.isArray(value?.[field])) output[room.id] = value[field];
          if (value?.status === 'ready' && !value.offline && output[room.id]) return;
        } catch {
          // Keep other projects available even when a leader is offline.
        }
        missing.push((room.name || room.id) + ' · ' + label);
      };
      await read('documents', 'documents', documentsByRoom, '共享文档');
      if (live() && Number(pending[room.id]) > 0)
        await read('contextCardDrafts', 'drafts', draftsByRoom, '上下文卡');
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, rooms.length) }, worker));
  return { documentsByRoom, draftsByRoom, missing };
};

/**
 * Away digest pane: what happened while the person was gone, grouped into
 * "needs me" and "for awareness". Snapshot data covers tasks, unread
 * messages, pairing and pending-card counts; shared documents and card
 * drafts are fetched per room on open through the existing panel endpoints,
 * so the digest never invents a second source of truth.
 */
export function AwayDigest(props: MeshRecord) {
  const { h, React } = props;
  const rooms: MeshRecord[] = Array.isArray(props.rooms) ? props.rooms : [];
  const scope = 'dsh.lanmesh.digest.lastSeen.' + props.selfNodeId;
  const [fetched, setFetched] = React.useState({
    key: '', documentsByRoom: {}, draftsByRoom: {}, missing: [], startedAt: 0,
  });
  const [generation, setGeneration] = React.useState(0);
  const [storageError, setStorageError] = React.useState(false);
  const [seenAt, setSeenAt] = React.useState(() => {
    try {
      const stored = Number(localStorage.getItem(scope));
      if (Number.isFinite(stored) && stored > 0 && stored <= Date.now()) return stored;
    } catch {
      // A private browser can still show this visit.
    }
    return Date.now() - 24 * 3600 * 1000;
  });
  // Snapshot timestamps change every four seconds. Depend on membership and
  // pending counts instead. A manual refresh always fetches new details.
  const key = JSON.stringify([scope, generation, rooms.map(r => [r.id, props.contextPending?.[r.id] ?? 0])]);
  React.useEffect(() => {
    let live = true;
    const startedAt = Date.now();
    loadDigestRooms(rooms, props.contextPending ?? {}, props.call, () => live).then(result => {
      if (live) setFetched({ key, startedAt, ...result });
    });
    return () => { live = false; };
  }, [key, props.call]);
  const loading = key !== fetched.key;
  const partial = !loading && fetched.missing.length > 0;
  const blocked = loading || partial || props.stale || props.refreshing;
  const refresh = async () => {
    await props.onRefresh();
    setGeneration((n: number) => n + 1);
  };

  const model: ReturnType<typeof awayDigestView> = props.digestView({
    rooms,
    work: props.work,
    todos: props.todos,
    messages: props.messages,
    contextPending: props.contextPending,
    draftsByRoom: fetched.draftsByRoom,
    documentsByRoom: fetched.documentsByRoom,
    pairing: props.pairing,
    selfNodeId: props.selfNodeId,
    since: seenAt,
  });

  const date = (time: number) =>
    time
      ? new Date(time).toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
  const markSeen = () => {
    if (blocked) return;
    // Do not mark unseen document updates that arrived after this load.
    const now = fetched.startedAt;
    try {
      localStorage.setItem(scope, String(now));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
    setSeenAt(now);
  };
  const jump = (item: DigestItem) => {
    if (item.target.view) props.onGo(item.target.view);
    else props.onOpen(item.roomId, item.target);
  };
  const render = (item: DigestItem) =>
    h(
      'article',
      { key: item.key, className: 'lm-digestRow' },
      h(
        'div',
        { className: 'lm-digestInfo' },
        h(
          'small',
          null,
          [item.roomName, item.time ? date(item.time) : ''].filter(Boolean).join(' · ') || '本机',
        ),
        h('strong', null, item.title),
        item.detail ? h('p', null, item.detail) : null,
      ),
      h(
        'button',
        { type: 'button', className: 'lm-btn lm-digestJump', onClick: () => jump(item) },
        item.jump,
      ),
    );
  const section = (title: string, items: DigestItem[], emptyText: string) =>
    h(
      'section',
      { key: title, className: 'lm-workBox lm-digestBox' },
      h('header', null, h('h2', null, title), h('span', { className: 'lm-digestCount' }, String(items.length))),
      ...(items.length ? items.map(render) : [h('p', { key: 'empty' }, loading && rooms.length ? '正在读取项目…' : partial || props.stale ? '已读取的内容中暂无记录。' : emptyText)]),
    );

  const firstRun = !rooms.length && model.empty;
  return h(
    'section',
    { className: 'lm-workCenter lm-digest lm-workspacePage' },
    h(
      'header',
      null,
      h(
        'div',
        null,
        h('h1', null, '回来汇总'),
        h(
          'p',
          { 'aria-live': 'polite' },
          props.stale
            ? '当前为上次成功读取的记录，刷新后确认。'
            : loading && rooms.length ? '正在汇总项目动态…'
            : partial ? '汇总不完整，以下仅展示已读取的内容。'
            : model.counts.action
              ? `有 ${model.counts.action} 项需要你处理，另有 ${model.counts.info} 条新动态。`
              : model.counts.info
                ? `没有需要你处理的事，有 ${model.counts.info} 条新动态。`
                : '这段时间没有新动态，也没有等你处理的事。',
        ),
        h('p', { className: 'lm-digestSince' }, `动态范围：${date(seenAt)} 之后；需要处理的事不受时间限制。`),
      ),
      h(
        'div',
        { className: 'lm-workButtons' },
        h(
          'button',
          {
            type: 'button',
            className: 'lm-btn',
            disabled: props.refreshing === true,
            title: props.refreshing === true ? '正在刷新，请稍候' : '重新读取最新状态',
            onClick: refresh,
          },
          props.refreshing === true ? '刷新中…' : '刷新',
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'lm-btn',
            disabled: Boolean(blocked) || model.counts.info === 0,
            title:
              model.counts.info === 0
                ? '没有新动态需要标记；需要处理的事不会被标记清掉'
                : blocked ? '请先完成刷新并确认所有项目都已读取' : '标记本次汇总开始前的动态，保留之后的新变化',
            onClick: markSeen,
          },
          '标记已看',
        ),
      ),
    ),
    storageError ? h('p', { role: 'alert' }, '浏览器未能保存进度，本次标记仅在当前页面有效。') : null,
    partial ? h('div', { role: 'alert', className: 'lm-workBox lm-digestPartial' },
      h('strong', null, '部分项目未同步，暂不能标记已看'),
      h('p', null, fetched.missing.join('、')),
      h('p', null, '确认项目负责人在线后点刷新。离线缓存可能不是最新版本。')) : null,
    loading && rooms.length > 0
      ? h('p', { className: 'lm-digestLoading', role: 'status' }, '正在汇总各房间的共享文档与待确认卡…')
      : null,
    firstRun
      ? h(
          'section',
          { className: 'lm-workBox lm-digestBox' },
          h('h2', null, '还没有可汇总的协作'),
          h(
            'p',
            null,
            '加入或创建一个项目后，这里会汇总你离开期间的新决策、待确认卡、任务变化和新文档，不用逐个房间翻未读。',
          ),
          h(
            'div',
            { className: 'lm-workButtons' },
            h('button', { type: 'button', className: 'lm-btn', onClick: props.onCreate }, '新建项目'),
            h(
              'button',
              { type: 'button', className: 'lm-btn', onClick: () => props.onGo('network') },
              '查看设备',
            ),
          ),
        )
      : [
          section('需要我处理', model.action, '没有等你确认或决策的事。待确认卡、待审批和配对请求会出现在这里。'),
          section('只是知会', model.info, '这段时间没有新的任务变化、文档更新或未读消息。'),
        ],
  );
}
