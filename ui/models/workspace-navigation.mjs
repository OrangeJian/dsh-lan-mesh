// Generated from src/ui/models/workspace-navigation.mts by scripts/build-typescript.mjs
export function filterJoinedProjects(input, query = '') {
    const needle = String(query ?? '')
        .trim()
        .toLocaleLowerCase();
    const seen = new Set();
    if (!Array.isArray(input))
        return [];
    return input.filter((room) => {
        if (!room ||
            typeof room.id !== 'string' ||
            !room.id ||
            room.deleted === true ||
            room.lifecycle?.status === 'archived' ||
            seen.has(room.id))
            return false;
        seen.add(room.id);
        return (!needle ||
            [room.name, room.topic, room.id].some((value) => typeof value === 'string' && value.toLocaleLowerCase().includes(needle)));
    });
}
const workspaceViews = ['home', 'digest', 'todos', 'network', 'inbox', 'manage', 'rooms', 'agents'];
export function workspaceNavigationTarget(value, rooms = []) {
    if (typeof value !== 'string')
        return null;
    if (value.startsWith('view:')) {
        const view = workspaceViews.find((item) => item === value.slice(5));
        return view ? { view, roomId: '' } : null;
    }
    if (value.startsWith('room:')) {
        const id = value.slice(5);
        if (Array.isArray(rooms) && rooms.some((room) => room?.id === id && room.deleted !== true))
            return { view: 'rooms', roomId: id };
    }
    return null;
}
