/**
 * Away digest model: "what happened while I was gone", grouped by whether it
 * needs the person or is only for their awareness.
 *
 * Pure aggregation over data the panel already has (snapshot rooms/tasks,
 * work-center rows, unread inbox, pending context-card counts, pairing) plus
 * per-room rows the digest view fetches on open (shared documents, context
 * card drafts). No protocol, no new wire fields: every item jumps back to the
 * surface that already owns it.
 *
 * Grouping rules:
 * - Action items are shown regardless of age: a pending context card, a task
 *   waiting on me, a pairing request, or a document conflict does not stop
 *   needing me because it is old.
 * - Awareness items only cover the away window (`since`): task changes,
 *   document updates, unread room messages and their attachments. Read
 *   messages and my own messages never appear.
 */
export interface DigestItem {
  key: string;
  kind: 'context-card' | 'pairing' | 'task-action' | 'doc-conflict' | 'task-change' | 'document' | 'inbox';
  title: string;
  detail: string;
  roomId: string;
  roomName: string;
  time: number;
  /** Where the jump button lands: a room tab, a task row, or a nav view. */
  target: { view?: string; tab?: string; documentId?: string; draftId?: string; team?: boolean; id?: string };
  jump: string;
}

const timeOf = (value: any): number => {
  const parsed = typeof value === 'number' ? value : Date.parse(String(value ?? ''));
  return Number.isFinite(parsed) ? parsed : 0;
};

const clip = (text: any, limit = 90): string => {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > limit ? flat.slice(0, limit) + '…' : flat;
};

export function awayDigestView(input: MeshRecord = {}) {
  const since = timeOf(input.since);
  const rooms: MeshRecord[] = Array.isArray(input.rooms) ? input.rooms : [];
  const roomName = new Map(rooms.map((room) => [room.id, room.name || room.id]));
  const work: MeshRecord[] = Array.isArray(input.work) ? input.work : [];
  const todos: MeshRecord[] = Array.isArray(input.todos) ? input.todos : [];
  const messages: MeshRecord[] = Array.isArray(input.messages) ? input.messages : [];
  const pendingByRoom: MeshRecord =
    input.contextPending !== null && typeof input.contextPending === 'object' ? input.contextPending : {};
  const draftsByRoom: MeshRecord =
    input.draftsByRoom !== null && typeof input.draftsByRoom === 'object' ? input.draftsByRoom : {};
  const documentsByRoom: MeshRecord =
    input.documentsByRoom !== null && typeof input.documentsByRoom === 'object' ? input.documentsByRoom : {};
  const pairing: MeshRecord = input.pairing ?? {};
  const selfNodeId = String(input.selfNodeId ?? '');

  const action: DigestItem[] = [];
  const info: DigestItem[] = [];

  // Pairing requests wait for this person to confirm the other device.
  const pendingIn: MeshRecord[] = Array.isArray(pairing.pendingIn) ? pairing.pendingIn : [];
  for (const row of pendingIn) {
    action.push({
      key: 'pairing:' + String(row.nodeId ?? ''),
      kind: 'pairing',
      title: `设备「${row.name || row.nodeId || '未知设备'}」请求与本机配对`,
      detail: '请与对方核对设备名称和节点 ID，再决定是否接受。',
      roomId: '',
      roomName: '',
      time: timeOf(row.requestedAt ?? row.at),
      target: { view: 'network' },
      jump: '去确认配对',
    });
  }

  // Context-card drafts: only this person can confirm one into the room.
  // Draft detail rows (fetched per room) name the submitting session; the
  // snapshot count alone still produces one grouped item per room.
  for (const room of rooms) {
    const drafts: MeshRecord[] = Array.isArray(draftsByRoom[room.id]) ? draftsByRoom[room.id] : [];
    const pending = drafts.filter((draft) => draft.status === 'pending');
    if (pending.length) {
      for (const draft of pending) {
        action.push({
          key: 'card:' + String(draft.draftId ?? ''),
          kind: 'context-card',
          title: `待确认上下文卡：${clip(draft.goal, 60) || '（无目标摘要）'}`,
          detail:
            `来自本地会话「${draft.sessionTitle || '未命名会话'}」` +
            (draft.workspace ? ` · ${draft.workspace}` : '') +
            '，确认后才会作为共享文档发到房间。',
          roomId: room.id,
          roomName: roomName.get(room.id) ?? room.id,
          time: timeOf(draft.createdAt),
          target: { tab: 'docs', draftId: draft.draftId },
          jump: '去确认',
        });
      }
    } else {
      const count = Number(pendingByRoom[room.id] ?? 0);
      if (count > 0) {
        action.push({
          key: 'card-count:' + room.id,
          kind: 'context-card',
          title: `${count} 张上下文卡待你确认`,
          detail: '本地会话整理的草稿只存在本机，你确认后才会发到房间。',
          roomId: room.id,
          roomName: roomName.get(room.id) ?? room.id,
          time: 0,
          target: { tab: 'docs', draftId: '*' },
          jump: '去确认',
        });
      }
    }
  }

  // Tasks waiting on me, from the work-center projection (approval, review,
  // assignment, my own open work, blocked items I own).
  const todoKeys = new Set<string>();
  for (const row of todos) {
    todoKeys.add(row.key);
    action.push({
      key: 'task-action:' + row.key,
      kind: 'task-action',
      title: row.title,
      detail: (row.actions ?? []).join('、') + (row.reason ? ` · ${row.reason}` : ''),
      roomId: row.roomId,
      roomName: row.roomName,
      time: row.time ?? 0,
      target: { team: row.team === true, id: row.id },
      jump: '去处理',
    });
  }

  // Shared documents: conflicts need a human resolution; plain updates inside
  // the away window are awareness. Context-card documents are named as such
  // so a card somebody shared while I was gone reads as one.
  for (const room of rooms) {
    const documents: MeshRecord[] = Array.isArray(documentsByRoom[room.id]) ? documentsByRoom[room.id] : [];
    for (const doc of documents) {
      if (doc.archived === true) continue;
      const conflicts = Number(doc.conflictCount ?? 0);
      const updated = timeOf(doc.updatedAt);
      if (conflicts > 0) {
        action.push({
          key: 'doc-conflict:' + String(doc.documentId ?? ''),
          kind: 'doc-conflict',
          title: `文档「${clip(doc.title, 60)}」有 ${conflicts} 处冲突待确认`,
          detail: '冲突只能由人确认合并，确认前房间里仍是旧版本。',
          roomId: room.id,
          roomName: roomName.get(room.id) ?? room.id,
          time: updated,
          target: { tab: 'docs', documentId: doc.documentId },
          jump: '去处理冲突',
        });
      } else if (updated > since) {
        const isCard = String(doc.title ?? '').startsWith('上下文卡');
        info.push({
          key: 'doc:' + String(doc.documentId ?? ''),
          kind: 'document',
          title: `${isCard ? '新上下文卡' : '共享文档更新'}：「${clip(doc.title, 60)}」`,
          detail: doc.authorName ? `由 ${doc.authorName} 更新` : '',
          roomId: room.id,
          roomName: roomName.get(room.id) ?? room.id,
          time: updated,
          target: { tab: 'docs', documentId: doc.documentId },
          jump: '打开文档',
        });
      }
    }
  }

  // Task changes inside the away window that are not already action items:
  // progress, completion, or a block I do not own.
  for (const row of work) {
    if (todoKeys.has(row.key)) continue;
    if (!(row.time > since)) continue;
    info.push({
      key: 'task-change:' + row.key,
      kind: 'task-change',
      title: row.title,
      detail: `状态：${row.label}` + (row.owner && row.owner !== '未指定' ? ` · ${row.owner}` : ''),
      roomId: row.roomId,
      roomName: row.roomName,
      time: row.time,
      target: { team: row.team === true, id: row.id },
      jump: '查看任务',
    });
  }

  // Unread room messages inside the window, grouped per room so a busy room
  // is one line, not forty. Attachments ride along in the same line.
  const byRoom = new Map<string, { count: number; attachments: string[]; latest: number; sample: string }>();
  for (const message of messages) {
    if (message.read === true) continue;
    if (message.from?.nodeId === selfNodeId && (message.from?.sessionId === 'human' || !message.from?.sessionId))
      continue;
    const at = timeOf(message.at ?? message.receivedAt ?? message.sentAt);
    if (!(at > since)) continue;
    const roomId = typeof message.room === 'string' ? message.room : '';
    const bucket = byRoom.get(roomId) ?? { count: 0, attachments: [], latest: 0, sample: '' };
    bucket.count += 1;
    for (const ref of Array.isArray(message.attachments) ? message.attachments : [])
      if (ref?.name) bucket.attachments.push(String(ref.name));
    if (at >= bucket.latest) {
      bucket.latest = at;
      bucket.sample = clip(message.text, 70);
    }
    byRoom.set(roomId, bucket);
  }
  for (const [roomId, bucket] of byRoom) {
    const files = bucket.attachments.length
      ? ` · 附件 ${bucket.attachments.length} 个（${bucket.attachments.slice(0, 3).join('、')}${bucket.attachments.length > 3 ? '…' : ''}）`
      : '';
    info.push({
      key: 'inbox:' + (roomId || 'direct'),
      kind: 'inbox',
      title: roomId ? `${bucket.count} 条未读消息` : `${bucket.count} 条未读直达消息`,
      detail: (bucket.sample ? `最新：「${bucket.sample}」` : '') + files,
      roomId,
      roomName: roomId ? (roomName.get(roomId) ?? roomId) : '',
      time: bucket.latest,
      target: roomId ? { tab: 'chat' } : { view: 'inbox' },
      jump: roomId ? '打开房间' : '打开收件箱',
    });
  }

  const byTime = (a: DigestItem, b: DigestItem) => b.time - a.time || a.key.localeCompare(b.key);
  action.sort(byTime);
  info.sort(byTime);
  return {
    action,
    info,
    since,
    counts: { action: action.length, info: info.length },
    empty: action.length === 0 && info.length === 0,
  };
}
