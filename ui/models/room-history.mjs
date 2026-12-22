// Generated from src/ui/models/room-history.mts by scripts/build-typescript.mjs
/** Keep the position of the first occurrence and the newest metadata. */
export function mergeRoomTranscript(earlier, current) {
    const result = [];
    const positions = new Map();
    for (const batch of [earlier, current]) {
        if (!Array.isArray(batch))
            continue;
        for (const message of batch) {
            const node = message?.from?.nodeId;
            const id = message?.id;
            if (typeof node === 'string' && typeof id === 'string') {
                const key = JSON.stringify([node, id]);
                const index = positions.get(key);
                if (index !== undefined) {
                    result[index] = message;
                    continue;
                }
                positions.set(key, result.length);
            }
            result.push(message);
        }
    }
    return result;
}
