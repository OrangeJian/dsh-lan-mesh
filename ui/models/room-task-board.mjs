// Generated from src/ui/models/room-task-board.mts by scripts/build-typescript.mjs
export function canMoveRoomTask({ task, nodeId, sessionId, isLeader } = {}) {
    return (isLeader === true ||
        !!(typeof nodeId === 'string' &&
            nodeId &&
            typeof sessionId === 'string' &&
            sessionId &&
            task?.assignee?.nodeId === nodeId &&
            task.assignee.sessionId === sessionId));
}
/** A room task's free-form status never grants Team review or approval authority. */
export function roomTaskBoardView({ rooms, projects, self, query = '', status = 'all', assignee = 'all', } = {}) {
    const text = (value) => (typeof value === 'string' ? value : '');
    const list = (value) => (Array.isArray(value) ? value : []);
    const labels = {
        open: '待开始',
        pending: '待确认',
        claiming: '待认领',
        doing: '进行中',
        blocked: '受阻',
        review: '待验收',
        done: '已完成',
        archived: '已归档',
        unknown: '未知状态',
    };
    const states = Object.keys(labels);
    const lanes = new Map([
        ['planning', 'doing'],
        ['pending', 'pending'],
        ['claiming', 'claiming'],
        ['active', 'doing'],
        ['blocked', 'blocked'],
        ['review', 'review'],
        ['accepted', 'done'],
        ['archived', 'archived'],
    ]);
    const statusLabel = (lane, raw) => lane === 'unknown' && text(raw) ? '未知状态 · ' + raw : labels[lane];
    const allRows = [];
    for (const room of list(rooms)) {
        if (!text(room?.id) || room.deleted === true)
            continue;
        const scope = {
            roomId: room.id,
            roomName: text(room.name) || room.id,
            archived: room.lifecycle?.status === 'archived',
        };
        for (const task of list(room.tasks)) {
            if (!text(task?.id) || task.deleted === true)
                continue;
            const owner = task.assignee ?? {};
            const nodeId = text(owner.nodeId), sessionId = text(owner.sessionId);
            const ownerKey = nodeId && sessionId ? JSON.stringify([nodeId, sessionId]) : null;
            const ownerName = text(owner.title) || text(owner.name) || sessionId || '负责人未知';
            const deviceName = text(owner.nodeName) || (nodeId === self?.nodeId ? text(self?.name) : '');
            const device = nodeId ? (deviceName ? deviceName + ' · ' + nodeId : nodeId) : '来源设备未知';
            const lane = task.archivedAt
                ? 'archived'
                : ['open', 'doing', 'blocked', 'done'].includes(task.status)
                    ? task.status
                    : 'unknown';
            allRows.push({
                ...scope,
                key: JSON.stringify([room.id, task.id]),
                task,
                title: text(task.title) || task.id,
                detail: text(task.detail),
                status: lane,
                statusLabel: statusLabel(lane, task.status),
                assigneeKey: ownerKey,
                assigneeName: ownerName,
                device,
                owners: ownerKey ? [{ key: ownerKey, label: ownerName + ' · ' + device }] : [],
                updatedAt: Number.isFinite(Date.parse(task.updatedAt)) ? task.updatedAt : '时间未知',
                source: 'Room任务',
            });
        }
        // The preview compatibility path accepts multiple rooms, but projects only
        // belong to the currently selected room. A late response must not leak.
        if (rooms.length !== 1)
            continue;
        const members = new Map(list(room.members)
            .filter((m) => text(m?.key))
            .map((m) => [m.key, m]));
        const nameOf = (key) => text(members.get(key)?.title) || text(members.get(key)?.name) || text(key);
        for (const project of list(projects)) {
            if (!text(project?.id) || project.roomId !== room.id || project.deleted === true)
                continue;
            const lane = lanes.get(project.status) ?? 'unknown';
            const items = list(project.items)
                .filter((item) => text(item?.id))
                .map((item) => ({
                ...item,
                workerName: nameOf(item.workerKey),
                artifacts: list(item.artifacts).filter((a) => text(a?.value)),
            }));
            const owners = [...new Set([project.leaderKey, ...items.map((item) => item.workerKey)].filter(text))].map((key) => {
                const member = members.get(key);
                return {
                    key: member?.nodeId && member.sessionId ? JSON.stringify([member.nodeId, member.sessionId]) : key,
                    label: nameOf(key) === key ? key : nameOf(key) + ' · ' + key,
                };
            });
            const detail = [
                project.goal,
                project.summary,
                project.reason,
                ...owners.map((a) => a.label),
                ...items.flatMap((item) => [
                    item.title,
                    item.summary,
                    item.reason,
                    ...item.artifacts.map((a) => a.value),
                ]),
            ]
                .map(text)
                .join(' ');
            allRows.push({
                ...scope,
                key: JSON.stringify([room.id, 'project', project.id]),
                project,
                title: text(project.title) || project.id,
                status: lane,
                statusLabel: project.status === 'planning' ? '规划中' : statusLabel(lane, project.status),
                assigneeName: nameOf(project.leaderKey),
                owners,
                items,
                detail,
                // Who may still be named as a承接人, with the display name the room uses.
                candidateOptions: list(project.candidates)
                    .filter(text)
                    .map((key) => ({ key, name: nameOf(key) })),
            });
        }
    }
    const counts = { all: allRows.length };
    for (const id of states)
        counts[id] = allRows.filter((row) => row.status === id).length;
    const assignees = [
        ...new Map(allRows.flatMap((row) => row.owners.map((owner) => [owner.key, owner]))).values(),
    ];
    const activeStatus = states.includes(status) && counts[status] > 0 ? status : 'all';
    const activeAssignee = assignees.some((a) => a.key === assignee) ? assignee : 'all';
    const needle = text(query).trim().toLocaleLowerCase();
    const rows = allRows.filter((row) => (activeStatus === 'all' || row.status === activeStatus) &&
        (activeAssignee === 'all' || row.owners.some((owner) => owner.key === activeAssignee)) &&
        (!needle ||
            [row.title, row.detail, row.roomName, row.roomId, row.assigneeName, row.device]
                .join(' ')
                .toLocaleLowerCase()
                .includes(needle)));
    const groups = states
        .map((id) => ({ id, label: labels[id], rows: rows.filter((row) => row.status === id) }))
        .filter((g) => g.rows.length);
    return { rows, groups, labels, counts, assignees, activeStatus, activeAssignee };
}
