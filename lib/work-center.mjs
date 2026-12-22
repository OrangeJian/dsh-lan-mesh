// Generated from src/lib/work-center.mts by scripts/build-typescript.mjs
import { roomBoard } from './room-projects.mjs';
// Only project already-authorized board data. No transcript reads, remote RPCs or mutations.
export function workSummaries(state, rooms, actor) {
    return rooms.flatMap((room) => {
        if (room.deleted || room.lifecycle?.status === 'archived' || room.leader?.key !== actor)
            return [];
        return roomBoard(state, room, actor)
            .filter((p) => p.status !== 'archived')
            .map((p) => ({
            id: p.id,
            roomId: room.id,
            title: p.title,
            status: p.status,
            updatedAt: p.updatedAt,
            leaderKey: p.leaderKey,
            canManage: p.canManage,
            canAssign: p.canAssign,
            reason: p.stall?.message || p.reason || '',
            deliveryGap: !!p.deliveryGap,
            items: p.items.map((item) => ({
                id: item.id,
                title: item.title,
                workerKey: item.workerKey,
                status: item.status,
                dependsOn: item.dependsOn,
                canAcceptItem: item.canAcceptItem,
                canReport: item.canReport,
            })),
        }));
    });
}
