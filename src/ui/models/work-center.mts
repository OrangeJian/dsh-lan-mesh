type ActionKind = '待处理异常' | '待审批' | '待验收' | '待分配' | '待我完成';
interface CenterItem {
  id: string;
  title: string;
  status: string;
  workerKey?: string;
  dependsOn?: string[];
  canAcceptItem?: boolean;
  canReport?: boolean;
}
interface CenterProject {
  roomId: string;
  id: string;
  title: string;
  status: string;
  updatedAt?: string;
  canManage?: boolean;
  canAssign?: boolean;
  items: CenterItem[];
  reason?: string;
  deliveryGap?: boolean;
  leaderKey?: string;
}
interface CenterTask {
  id: string;
  title: string;
  status: string;
  updatedAt?: string;
  archivedAt?: string;
  deleted?: boolean;
  assignee?: { nodeId: string; sessionId: string; title?: string; name?: string };
}
interface CenterRoom {
  id: string;
  name: string;
  isMember?: boolean;
  isLeader?: boolean;
  deleted?: boolean;
  lifecycle?: { status?: string };
  tasks?: CenterTask[];
  members?: { nodeId: string; sessionId: string; name?: string; title?: string }[];
}
export function workCenterView(rooms: CenterRoom[], projects: CenterProject[], nodeId: string) {
  const labels: Record<string, string> = {
    open: '待开始',
    doing: '进行中',
    planning: '拆分中',
    pending: '待确认方案',
    claiming: '待认领',
    active: '进行中',
    review: '待验收',
    blocked: '受阻',
    done: '已完成',
    accepted: '已验收',
    waiting: '等待前置验收',
    running: '执行中',
    queued: '已排队',
    ready: '待开始',
    failed: '失败',
    uncertain: '执行状态未知',
  };
  const active = rooms.filter(
    (r) => r.id && r.isMember !== false && !r.deleted && r.lifecycle?.status !== 'archived',
  );
  const work = active
    .flatMap((room) => {
      const names = new Map(
        (room.members ?? []).map((m) => [m.nodeId + '/' + m.sessionId, m.title || m.name || m.sessionId]),
      );
      function row(task: CenterProject, team: boolean, actions: ActionKind[]) {
        const items = task.items.map((i) => ({
          ...i,
          worker: i.workerKey ? names.get(i.workerKey) || i.workerKey : '待分配',
          label: labels[i.status] || '状态未知',
          waiting: (i.dependsOn ?? [])
            .map((id) => task.items.find((x) => x.id === id))
            .filter((d) => d?.status !== 'accepted')
            .map((d) => d?.title || '未知分工'),
        }));
        const time = Date.parse(task.updatedAt || '');
        return {
          key: JSON.stringify([room.id, team, task.id]),
          roomId: room.id,
          roomName: room.name || room.id,
          id: task.id,
          title: task.title || task.id,
          team,
          status: task.status,
          label: labels[task.status] || '状态未知',
          owner: task.leaderKey ? names.get(task.leaderKey) || task.leaderKey : '未指定',
          actions,
          time: Number.isFinite(time) ? time : 0,
          items,
          done: items.filter((i) => i.status === 'accepted').length,
          reason: task.reason || (task.deliveryGap ? '目标未送达全部成员' : ''),
        };
      }
      const ordinary = (room.tasks ?? [])
        .filter((t) => t.id && !t.deleted && !t.archivedAt)
        .map((t) => {
          const a = t.assignee,
            mine = !!nodeId && a?.nodeId === nodeId && a.sessionId === 'human';
          const actions: ActionKind[] = [];
          if (t.status === 'blocked' && (room.isLeader || mine)) actions.push('待处理异常');
          if (mine && ['open', 'doing'].includes(t.status)) actions.push('待我完成');
          return row(
            { ...t, roomId: room.id, items: [], leaderKey: a ? a.nodeId + '/' + a.sessionId : '' },
            false,
            actions,
          );
        });
      const local = projects
        .filter((p) => room.isLeader && p.roomId === room.id && p.status !== 'archived')
        .map((p) => {
          const actions: ActionKind[] = [];
          if (p.canManage && p.status !== 'accepted') {
            if (p.status === 'blocked' || p.deliveryGap || (p.reason && ['planning', 'active'].includes(p.status)))
              actions.push('待处理异常');
            if (p.status === 'pending') actions.push('待审批');
            if (p.status === 'review' || p.items.some((i) => i.canAcceptItem)) actions.push('待验收');
            if (p.canAssign) actions.push('待分配');
            if (p.items.some((i) => i.canReport)) actions.push('待我完成');
          }
          return row(p, true, actions);
        });
      return [...ordinary, ...local];
    })
    .sort((a, b) => b.time - a.time || a.key.localeCompare(b.key));
  const todos = work.filter((t) => t.actions.length);
  const running = work.filter((t) => ['planning', 'active', 'doing', 'running', 'queued'].includes(t.status));
  return { active, work, todos, running, labels };
}
