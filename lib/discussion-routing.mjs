// Generated from src/lib/discussion-routing.mts by scripts/build-typescript.mjs
import { randomUUID } from 'node:crypto';
import { projectMessage } from './project-discussion.mjs';
import { TransportError } from './transport.mjs';
import { readRoomHistory } from './store.mjs';
const wakePrefix = 'lan-discussion:';
const maxAgeMs = 30 * 60 * 1000;
function uncertain() {
    throw new TransportError('无法核实当前讨论回合，已停止发送。请在原话题重新提问。', 'DISCUSSION_CONTEXT_UNKNOWN');
}
// An older Host exposes no session log, so a marked wake can never be matched
// to the turn the agent is answering. Refuse with the exact reason instead of
// guessing a destination — but only while such a wake can still be the current
// turn (see DiscussionTurns#pending).
function uncertainLegacy(pending) {
    throw new TransportError(`旧宿主没有会话日志，无法确认当前回合是否属于话题回复；该会话仍有 ${pending} 条未过期的话题唤醒。为避免把消息发到错误话题，已停止发送：请在原话题内显式回复，或等唤醒过期后再发普通消息。`, 'DISCUSSION_CONTEXT_UNKNOWN');
}
// DSH followup queues an identified user message for its own turn. Queued
// inbox events do not mean the model is replying to that message yet.
async function openTurnMessages(session) {
    const messages = [];
    let end = session.seq;
    if (!Number.isSafeInteger(end) || end < 0)
        uncertain();
    while (end > 0) {
        const start = Math.max(0, end - 128);
        const events = await session.readEvents(start, end);
        if (events.length !== end - start)
            uncertain();
        for (let i = events.length - 1; i >= 0; i--) {
            const event = events[i];
            if (event.type === 'turn/end')
                return [];
            if (event.type === 'turn/start')
                return messages;
            if (event.type === 'user/message')
                messages.push(event.data);
        }
        end = start;
    }
    if (messages.length)
        uncertain();
    return [];
}
// Keep only identifiers, never room message text or a "latest topic" pointer.
// A marked wake whose entry expired, was evicted, or predates a Host restart
// must never silently become an ordinary room broadcast or task operation.
export class DiscussionTurns {
    #issued = new Map();
    // Entries that can still be the agent's current turn. An entry older than the
    // turn window is dropped here: it can never validate again (the modern path
    // refuses a missing entry exactly as it refuses an expired one), and keeping
    // it would let one undetermined wake block a legacy session forever.
    #pending(now = Date.now()) {
        for (const [id, entry] of this.#issued) {
            if (now - entry.at > maxAgeMs)
                this.#issued.delete(id);
        }
        return [...this.#issued.values()];
    }
    wakeId(sessionId, envelope) {
        const id = randomUUID();
        if (envelope?.kind !== 'room-message')
            return id;
        const topic = projectMessage(envelope.text);
        if (!['discussion', 'reply'].includes(topic.kind))
            return id;
        if (this.#issued.size >= 512)
            this.#issued.delete(this.#issued.keys().next().value);
        this.#issued.set(wakePrefix + id, { sessionId, roomId: envelope.room, topicId: topic.id, at: Date.now() });
        return wakePrefix + id;
    }
    async current(agent, explicit = false) {
        if (!agent)
            return;
        const session = agent.session;
        if (typeof session?.readEvents !== 'function') {
            // Older Hosts may still reply to an explicit, validated topic address.
            // Without the session log, never guess a destination from queued wakes.
            // A wake that can no longer be the current turn must not keep blocking
            // this session's ordinary messages: the refusal is bounded, not permanent.
            const pending = this.#pending().filter((entry) => entry.sessionId === agent.id).length;
            if (!explicit && pending > 0)
                uncertainLegacy(pending);
            return;
        }
        const messages = await openTurnMessages(session);
        const tagged = messages.filter((msg) => typeof msg?.id === 'string' && msg.id.startsWith(wakePrefix));
        if (!tagged.length)
            return;
        if (messages.length !== 1)
            uncertain();
        const message = tagged[0];
        const entry = this.#issued.get(message.id);
        if (!entry ||
            entry.sessionId !== agent.id ||
            session.id !== agent.id ||
            message.source?.kind !== 'agent-message' ||
            message.source?.form !== 'relay' ||
            Date.now() < entry.at ||
            Date.now() - entry.at > maxAgeMs)
            uncertain();
        return { roomId: entry.roomId, topicId: entry.topicId };
    }
}
// Walk newest first. On a cache miss the root can still be present in the
// local signed-message history. Keep the root and a bounded reply excerpt.
export async function discussionHistory({ messages, port, room, topicId, exclude }) {
    const recent = [];
    function scan(records) {
        for (let i = records.length - 1; i >= 0; i--) {
            const message = records[i];
            if (message.room !== room || message.kind !== 'room-message')
                continue;
            if (exclude && message.id === exclude.id && message.from?.nodeId === exclude.from?.nodeId)
                continue;
            const parsed = projectMessage(message.text);
            if (parsed.id !== topicId)
                continue;
            const excerpt = {
                author: String(message.from?.title || message.from?.name || '').slice(0, 80),
                text: parsed.text.slice(0, 480),
            };
            if (parsed.kind === 'discussion' && message.from?.sessionId === 'human')
                return [excerpt, ...recent.reverse()];
            if (parsed.kind === 'reply' && recent.length < 6)
                recent.push(excerpt);
        }
    }
    const cached = scan(messages);
    if (cached)
        return cached;
    recent.length = 0;
    let cursor = '';
    const seen = new Set();
    do {
        const page = await readRoomHistory({ port, room, cursor, limit: 100 });
        const result = scan(page.records.map((record) => record.envelope));
        if (result)
            return result;
        cursor = page.cursor;
        if (seen.has(cursor))
            break;
        seen.add(cursor);
    } while (cursor);
}
