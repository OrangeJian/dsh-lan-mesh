// Generated from src/lib/service.mts by scripts/build-typescript.mjs
var _a;
/**
 * The LAN mesh node: identity, discovery, transport, inbox and agent delivery.
 *
 * The service owns no UI. It exposes plain methods that the Host plugin turns
 * into tools and RPC endpoints, so the same node serves both a model step and
 * the browser panel.
 *
 * Rooms are a replicated document, not a remote service: every node keeps a
 * full copy, merges peer copies through `lib/rooms.mjs`, and persists the merge
 * result, so a node that was offline simply catches up on the next sync.
 *
 * @module dsh-lan-mesh/lib/service
 */
import { createHash, randomUUID } from 'node:crypto';
import { projectMessage, projectMessageText } from './project-discussion.mjs';
import { DiscussionTurns, discussionHistory } from './discussion-routing.mjs';
import { mkdirSync, statSync } from 'node:fs';
import { isAbsolute, relative } from 'node:path';
import { openRoomAttachments } from './room-attachment-service.mjs';
import { openSharedDocuments } from './shared-doc-service.mjs';
import { buildRoomContextPacket as createContextPacket } from './room-context.mjs';
import { selectTaskResults, taskResultReferences } from './task-result-context.mjs';
import { ProjectStore, retryAllowed } from './project-store.mjs';
import { openAgentRegistry } from './agent-registry-store.mjs';
import { ReadReceipts, messageKey } from './read-receipts.mjs';
import { workSummaries } from './work-center.mjs';
import { RoomProjects, roomBoard } from './room-projects.mjs';
import { ContextDeliveryStore } from './context-delivery-store.mjs';
import { assertContextCardFits, confirmContextCardDraft, contextCardTitle, normalizeContextCardFields, renderContextCard, } from './context-card.mjs';
import { ContextCardDraftStore } from './context-card-store.mjs';
import { hashContent } from './shared-doc-state.mjs';
import { join } from 'node:path';
import { createSyncHandler } from './room-attachment-sync.mjs';
import { realpath } from 'node:fs/promises';
import { openTeamStore } from './team-store.mjs';
import { applyTeamCommand } from './team-state.mjs';
import { TeamCoordinator } from './team-coordinator.mjs';
import { encodeTeamRequest, encodeTeamResponse, verifyTeamRequest, sendTeamRequest } from './team-protocol.mjs';
import { deriveCandidateAuthority } from './m6-candidate-authority.mjs';
import { createHostRuntimeInstance, createHostStopProofSource } from './host-stop-evidence.mjs';
import { createHostReclaimController } from './host-reclaim.mjs';
import { normalizeRoomMessageMetadata } from './room-message.mjs';
import { Discovery } from './discovery.mjs';
import { normalizeStaticPeers, peerCandidates } from './static-peers.mjs';
import { MeshServer, PROTOCOL_VERSION, TransportError, deliverToPeer, fetchAgentsFromPeer, postPairingToPeer, pullStateFromPeer, pushStateToPeer, } from './transport.mjs';
import { PairingStore, admitPeer as admitPeerPolicy, canTalkTo as canTalkToPolicy, normalizePairingMessage, signPairingMessage, } from './pairing.mjs';
import { agentAddress, catalogue, cleanName, localRow, normalizePeerAgents, resolveAgent, splitAddress, workspaceLabel, } from './agents.mjs';
import { appendInbox, loadIdentity, loadNicknames, loadRoomState, loadNodeInbox, readRoomHistory, rewriteInbox, saveNicknames, saveRoomState, meshRootDir, } from './store.mjs';
import { RoomPreferences } from './room-preferences.mjs';
import { archived, setLifecycle } from './room-lifecycle.mjs';
import { addMember as addRoomMemberInState, allRooms, assignTask as assignRoomTask, createRoom as createRoomInState, emptyState, exportState, findRoom, joinRoom as joinRoomInState, leaveRoom as leaveRoomInState, memberKey, membersByNode, mergeStates, normalizeState, removeMember as removeMemberInState, renameRoom as renameRoomInState, resolveMember, resolveTask, roomsFor, setTaskStatus as setTaskStatusInState, tasksFor, } from './rooms.mjs';
/** How many in-memory records the panel can page through. */
const MEMORY_LIMIT = 500;
/** Bound for a peer name used in a tool result. */
const MAX_PEERS = 200;
/**
 * How long a send waits for a first announcement before giving up.
 *
 * One announcement interval: enough for a freshly started node to hear from a
 * peer that is already running, short enough that a genuinely unknown target
 * still fails quickly.
 */
const DISCOVERY_GRACE_MS = 2_500;
/** Envelope kinds this node gives room semantics to. */
const ROOM_MESSAGE_KIND = 'room-message';
const ROOM_TASK_KIND = 'room-task';
/**
 * Session id the panel uses when a human speaks in a room.
 *
 * A person is a room member like any other, so the panel needs a key to join
 * under. It is a fixed literal rather than a real session id because a human has
 * no agent behind it — `#wakeSession` finds nothing and simply returns false.
 */
const HUMAN_SESSION_ID = 'human';
/** Per-peer budget for one state exchange. */
const ROOM_SYNC_TIMEOUT_MS = 4_000;
/**
 * How many project boards one room read fetches in full. Beyond this the newest
 * projects win and the rest are listed without their items, so a room with a
 * long history cannot turn a 5-second poll into an unbounded fan-out.
 */
const BOARD_FETCH_MAX = 8;
/**
 * One peer as the tools and panel present it.
 * @param {object} peer - discovery record.
 * @returns {object} presentation snapshot.
 */
function peerView(peer) {
    return {
        nodeId: peer.nodeId,
        name: peer.name,
        ...(peer.selfName ? { selfName: peer.selfName } : {}),
        address: peer.address,
        port: peer.httpPort,
        ageSeconds: Math.max(0, Math.round((Date.now() - peer.lastSeen) / 1000)),
    };
}
/**
 * Split a user-supplied target into its node and optional session parts.
 * `host-a`, `host-a/session-123` and `*` are all accepted.
 * @param {string} raw - target typed by the model.
 * @returns {{ node: string, session: string }}
 */
export function parseTarget(raw) {
    const value = String(raw ?? '').trim();
    const slash = value.indexOf('/');
    if (slash < 0)
        return { node: value, session: '' };
    return { node: value.slice(0, slash), session: value.slice(slash + 1) };
}
/**
 * Public shape of one room member.
 * @param {object} member - normalized member.
 * @param {boolean} [live] - whether the member is reachable right now.
 * @param {string} [title] - the session's own title, so the panel never has to
 *   show a raw session id.
 * @returns {object}
 */
function memberView(member, live = false, title = '') {
    return {
        nodeId: member.nodeId,
        sessionId: member.sessionId,
        name: member.name,
        nodeName: member.nodeName ?? member.nodeId,
        title,
        role: member.role,
        key: member.key,
        live,
    };
}
/**
 * Public shape of one task.
 * @param {object} task - normalized task.
 * @param {(member: object) => string} [titleOf] - session title lookup, so an
 *   assignee reads as its title instead of a session id.
 * @returns {object}
 */
function taskView(task, titleOf = () => '') {
    return {
        ...(task.archivedAt ? { archivedAt: task.archivedAt } : {}),
        id: task.id,
        title: task.title,
        detail: task.detail,
        status: task.status,
        assignee: memberView(task.assignee, false, titleOf(task.assignee)),
        assigner: memberView(task.assigner, false, titleOf(task.assigner)),
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
    };
}
/**
 * Render one delivery failure into a single line a model can read.
 * @param {unknown} error - thrown failure.
 * @returns {string}
 */
function errorText(error) {
    if (error instanceof TransportError)
        return `${error.code}: ${error.message}`;
    return String(error?.message ?? error);
}
/**
 * Every `@name` token in one message body.
 *
 * Mentions are only a label: the message is still broadcast to the whole room.
 * They exist so the panel can tell "someone talked" from "someone talked to me",
 * which is the difference between a badge worth showing and noise.
 * @param {string} text - message body.
 * @returns {string[]} lower-cased mention labels, de-duplicated.
 */
function mentionsIn(text) {
    const out = new Set();
    for (const match of String(text ?? '').matchAll(/@([^\s@,，。:：;；!！?？"'()（）[\]【】]+)/g)) {
        const label = match[1].trim().toLowerCase();
        if (label !== '')
            out.add(label);
    }
    return [...out];
}
/**
 * Lower-cased labels one room member answers to.
 *
 * What a sender can type after `@` is the display name they see (nickname /
 * title), the stored name, and the trailing part of session or node id for
 * disambiguation. All are folded here for `#namedBy`.
 * @param {object} member - a room member row.
 * @returns {Set<string>}
 */
function memberLabels(member) {
    const out = new Set();
    const push = (value) => {
        const label = String(value ?? '')
            .trim()
            .toLowerCase();
        if (label !== '')
            out.add(label);
    };
    push(member.title);
    push(member.name);
    if (typeof member.sessionId === 'string' && member.sessionId.includes('/'))
        push(member.sessionId.slice(member.sessionId.indexOf('/') + 1));
    else
        push(member.sessionId);
    if (typeof member.nodeId === 'string')
        push(member.nodeId);
    return out;
}
/**
 * Check whether a value looks like a file attachment from the panel.
 * @param {unknown} value - raw request.file.
 * @returns {boolean}
 */
function isFileAttachment(value) {
    if (value === null || typeof value !== 'object')
        return false;
    const f = value;
    return (typeof f.name === 'string' &&
        f.name.length > 0 &&
        typeof f.data === 'string' &&
        f.data.length > 0 &&
        f.data.startsWith('data:'));
}
/**
 * Normalize a file attachment to the fields we carry through the system.
 * @param {{ name: string, type?: string, size?: number, data: string }} file - raw attachment.
 * @returns {{ name: string, type: string, size: number, data: string }}
 */
function normalizeFile(file) {
    return {
        name: String(file.name ?? ''),
        type: String(file.type ?? ''),
        size: Number(file.size) || 0,
        data: String(file.data ?? ''),
    };
}
/**
 * Text handed to a session that was woken by a room message.
 * @param {object} room - room the message belongs to.
 * @param {string} fromName - display name of the sender.
 * @param {string} text - message body.
 * @returns {string}
 */
export function roomMessageText(room, fromName, text, fromSessionId, history) {
    const topic = projectMessage(text);
    if (topic.kind === 'discussion' || topic.kind === 'reply') {
        return [
            `项目「${room.name}」的话题讨论，${fromName} 发言：`,
            topic.text,
            ...(history?.length ? ['本话题之前的发言摘要（仅供参考）：' + JSON.stringify(history)] : []),
            `仅在本话题回复，使用 lan_mesh_room_say，room 参数为 "${room.id}#discussion/${topic.id}"。讨论用于交换意见，不启动任务。`,
        ].join('\n\n');
    }
    text = topic.text;
    const instructions = fromSessionId === HUMAN_SESSION_ID
        ? [
            '按这条消息的意思参与协作，普通讨论直接回复。用户指定本次任务的带队人时，由被指定的成员拆分任务，在房间公布各项负责人和交付物。',
            '默认在公布分工后开始协调。用户要求“先给我方案”、先看分工或等确认时，只发草案给用户；收到原发起人针对该草案的明确确认后才派发。在等待期间不要唤醒执行人。',
            '等待确认的草案使用成员名称纯文本，不使用 @ 提及，避免发送草案就唤醒其他人。',
            '用户请大家认领时，在房间说明想认领的具体事项；先核对已有认领，遇到冲突请协调人确认。使用房间中已有权限和工具派单，按实际派单返回值报告。',
            '带队人持续收集每项成果和阻塞，在原房间汇总实际结论、依据和未完成项。任务带队职责只在本次任务内有效。',
        ]
        : [];
    return [
        `来自房间「${room.name}」的成员 ${fromName} 的消息：`,
        '',
        text,
        '',
        ...instructions,
        '需要回复时用 lan_mesh_room_say 在房间内回复；需要其他人处理时 @ 上对方。',
    ].join('\n');
}
/**
 * Text handed to a session that was just assigned a task.
 * @param {object} room - room the task lives in.
 * @param {object} task - the new task.
 * @returns {string}
 */
function roomTaskText(room, task) {
    const detail = task.detail === '' ? '' : `\n\n${task.detail}`;
    return [
        `房间「${room.name}」的 leader ${task.assigner.name} 给你分配了任务：`,
        '',
        `任务 ${task.id}：${task.title}${detail}`,
        '',
        '用 lan_mesh_room_task（action=status）报告这条任务的实际进度：开始工作时设为 doing，遇到阻塞时设为 blocked 并在 note 写明原因，恢复工作时再设为 doing，完成后设为 done。',
        '并在房间里用 lan_mesh_room_say 回一条结论（一两句话讲清结果，@ 上分配任务的人）。',
    ].join('\n');
}
/**
 * A running mesh node.
 */
export class MeshNode {
    projects;
    #projectInbox;
    #receipts;
    #receiptFailure = false;
    #receiptWrite(viewer, items) {
        try {
            this.#receipts?.mark(viewer, items);
        }
        catch (error) {
            this.#receiptFailure = true;
            throw error;
        }
    }
    #readiness(peers) {
        const trusted = new Set(this.trustedPeers);
        const pairingView = this.pairing.view();
        return {
            signed: !!this.config.clusterSecret,
            // `pairing` used to mean "the pending-pairing sentinel is configured";
            // it now reports the real mode so readiness consumers keep one flag.
            pairing: pairingView.mode === 'required',
            pairingMode: pairingView.mode,
            paired: pairingView.pairedCount,
            pairingPending: pairingView.pendingIn.length,
            trusted: trusted.size,
            matched: peers.filter((p) => trusted.has(p.nodeId)).length,
            discovered: peers.length,
            configuredPort: this.config.port,
            teamEnabled: !!this.config.teamEnabled,
            grants: this.config.teamAuthorizations?.length ?? 0,
            projects: this.projects?.status() ?? { mode: 'log', pending: -1 },
            projectMessages: this.#projectInbox?.status() ?? 'log',
            receipts: this.#receiptFailure ? 'degraded' : this.#receipts ? 'sqlite' : 'log',
            olderUnread: this.#olderUnread.size,
        };
    }
    #agentReads = new Map();
    #legacyReads = new WeakSet();
    #olderUnread = new Map();
    #humanMessages() {
        return this.#olderUnread.size ? [...this.#olderUnread.values(), ...this.messages] : this.messages;
    }
    #track(item) {
        this.seen.add(messageKey(item));
        this.messages.push(item);
        if (this.messages.length <= MEMORY_LIMIT)
            return;
        const removed = this.messages.splice(0, this.messages.length - MEMORY_LIMIT);
        for (const old of removed)
            if (!old.read && !this.#ownHumanMessage(old))
                this.#olderUnread.set(messageKey(old), old);
    }
    #viewerKeys(session) {
        let keys = this.#agentReads.get(session);
        if (!keys) {
            keys = this.#receipts?.keys(session) ?? new Set();
            this.#agentReads.set(session, keys);
        }
        return keys;
    }
    #readBy(item, session) {
        if (!session || session === HUMAN_SESSION_ID)
            return !!item.read;
        return this.#legacyReads.has(item) || this.#viewerKeys(session).has(messageKey(item));
    }
    #ackAgent(session, items) {
        const keys = this.#viewerKeys(session);
        const unread = items.filter((item) => !this.#readBy(item, session));
        if (!unread.length)
            return 0;
        this.#receiptWrite(session, unread);
        for (const item of unread)
            keys.add(messageKey(item));
        return unread.length;
    }
    /**
     * @param {object} options - wiring supplied by the Host plugin.
     * @param {object} options.config - resolved configuration.
     * @param {object} [options.tools] - tool registry for model-facing tools.
     * @param {object} [options.agents] - live agent registry used for wake-ups.
     * @param {() => object | undefined} [options.getAgents] - late-bound agent registry; wins over `agents` when supplied.
     * @param {object} [options.sessionPersistence] - stored-session reader, for the agent catalogue.
     * @param {() => object | undefined} [options.getSessionPersistence] - late-bound stored-session reader.
     * @param {object} [options.agentDefaultModel] - supplies the model a new agent runs on.
     * @param {() => object | undefined} [options.getAgentDefaultModel] - late-bound model-selection service.
     * @param {object} [options.agentPresets] - supplies the preset a new agent composes with.
     * @param {() => object | undefined} [options.getAgentPresets] - late-bound preset
     *   registry, for Hosts where it is not mounted yet when the plugin applies.
     * @param {() => object[]} [options.getToolDefinitions] - late-bound mesh tool
     *   definitions, so an agent created here can be handed the same tools.
     * @param {() => object | undefined} [options.getSessionProjections] - late-bound
     *   projection registry used to read each session's `title`.
     * @param {() => object | undefined} [options.getWorkspaceRegistry] - late-bound
     *   workspace registry exposing `archivedSessionIds`, so an archived session
     *   never shows up in the agent catalogue.
     * @param {(message: string, scope?: string) => Promise<unknown>} [options.notify] -
     *   reserved out-of-band notification extension point; called when a room
     *   task completes. Channels are discovered by the Host at send time.
     * @param {() => object | undefined} [options.getNotify] - late-bound reader
     *   for notifications awaiting a human's channel choice in the panel.
     * @param {(message: string, detail?: unknown) => void} [options.log] - diagnostics.
     */
    constructor(options) {
        this.config = options.config;
        // Concrete per-process Host runtime-instance identity (R2): NOT the durable
        // mesh node id, which survives restarts. Used to bind stop evidence to the
        // exact process instance that ran an execution.
        this.hostInstance = createHostRuntimeInstance();
        // Optional Owner-provided backend that can prove an execution's descendant
        // processes exited. Absent by default: without it every explicit reclaim is
        // refused and the workspace is kept (R2 fail-closed).
        this.teamDescendantStopProof =
            typeof options.confirmDescendantsStopped === 'function' ? options.confirmDescendantsStopped : undefined;
        this.configuredPeers = normalizeStaticPeers(this.config.staticPeers);
        this.staticSeen = new Map();
        this.staticStatePushed = new Set();
        // These three are late-bound like the preset and title services: on hosts
        // that mount them after `apply`, capturing them directly would leave the
        // node permanently without session creation or stored-session listing.
        Object.defineProperty(this, 'agents', {
            configurable: true,
            enumerable: true,
            get: typeof options.getAgents === 'function' ? options.getAgents : () => options.agents,
        });
        Object.defineProperty(this, 'sessionPersistence', {
            configurable: true,
            enumerable: true,
            get: typeof options.getSessionPersistence === 'function'
                ? options.getSessionPersistence
                : () => options.sessionPersistence,
        });
        Object.defineProperty(this, 'agentDefaultModel', {
            configurable: true,
            enumerable: true,
            get: typeof options.getAgentDefaultModel === 'function'
                ? options.getAgentDefaultModel
                : () => options.agentDefaultModel,
        });
        this.agentPresets = options.agentPresets;
        this.getAgentPresets = options.getAgentPresets;
        this.getToolDefinitions = options.getToolDefinitions;
        this.getSessionProjections = options.getSessionProjections;
        this.getSessionTitle = options.getSessionTitle;
        this.getWorkspaceRegistry = options.getWorkspaceRegistry;
        this.notify = options.notify;
        this.getNotify = options.getNotify;
        this.log = options.log ?? (() => { });
        /** @type {{ nodeId: string, name: string, createdAt: string } | undefined} */
        this.identity = undefined;
        /** @type {Discovery | undefined} */
        this.discovery = undefined;
        /** @type {MeshServer | undefined} */
        this.server = undefined;
        this.started = false;
        this.closed = false;
        /** @type {object[]} */
        this.messages = [];
        this.discussionTurns = new DiscussionTurns();
        /** @type {Set<string>} */
        this.seen = new Set();
        /**
         * The replicated room document. Always a valid state: an empty document is
         * a legitimate one, so every room method works without a disk file or peer.
         * @type {{ version: number, rooms: Record<string, object> }}
         */
        this.roomsDoc = emptyState();
        /**
         * Local nicknames: `self` for the person at this screen, `members` keyed by
         * room member key. A nickname never leaves this node — two people can call
         * the same session different things and both are right.
         * @type {{ self: string, members: Record<string, string> }}
         */
        this.nicknames = { self: '', members: {} };
        this.roomPreferences = new RoomPreferences(join(meshRootDir(this.config.port), 'room-preferences.json'));
        this.pairing = new PairingStore(meshRootDir(this.config.port), {
            log: this.log,
            initialMode: this.config.pairingMode === 'required' ? 'required' : 'open',
        });
        /** Agent that most recently used a mesh tool; the wake-up destination. */
        this.focusAgentId = '';
        /** In-flight `start()`, so a partially failed start is never repeated. */
        this.startPromise = undefined;
        /**
         * Local room mutations that peers have not acknowledged yet.
         *
         * A merge alone cannot drive replication: a node that creates a room has the
         * same document afterwards, so a pull-then-push-only sync would never tell
         * anyone. This flag makes the next `syncRooms()` push even when the pull
         * changed nothing.
         */
        this.roomsDirty = false;
        /**
         * Sessions this node resumed on someone's behalf, with the handle that owns
         * them. Only the holder of a handle may dispose an agent, so an import is
         * only truly reversible if we keep it.
         * @type {Map<string, object>}
         */
        this.handles = new Map();
        /**
         * Workspace facts for agents this node started itself.
         *
         * A freshly created session is live before it is durably listed, so
         * `sessionPersistence.list()` cannot supply its `cwd` yet; without this the
         * catalogue (and every peer that asks) would report the workspace as unknown
         * until the next restart.
         * @type {Map<string, { cwd: string, name: string }>}
         */
        this.known = new Map();
        /** Remote agent addresses (`<nodeId>/<sessionId>`) dialled from this node. */
        this.dialled = new Set();
        /**
         * Serializes inbox rewrites triggered by synchronous read marks.
         *
         * `markRoomRead` and `inbox({ markRead: true })` must stay synchronous —
         * room detail, the panel and dozens of tests call them inside expressions —
         * so the flip has to be optimistic. The durable rewrite is queued here
         * instead of being fired and forgotten: one write at a time, and a failed
         * write rolls the in-memory flags back so the count never claims a read that
         * a restart would resurrect as unread.
         * `pending` holds records flipped but not yet durably published, so a
         * failed rewrite can roll exactly those back — and so a write only claims
         * reads it actually carried, never an optimistic flip queued behind it.
         * @type {{ queue: Promise<void>, pending: Set<object> }}
         */
        this.inboxReadQueue = { queue: Promise.resolve(), pending: new Set() };
    }
    /** The node id, or a placeholder before start settles. */
    get nodeId() {
        return this.identity?.nodeId ?? '';
    }
    /** The http port actually bound (0 before start). */
    get port() {
        return this.server?.port ?? 0;
    }
    /**
     * The room document as a detached copy.
     *
     * Callers hand this to the panel and to peers; returning the live object would
     * let one accidental mutation diverge this node from every other replica.
     * @returns {{ version: number, rooms: Record<string, object> }}
     */
    get roomState() {
        return normalizeState(this.roomsDoc);
    }
    /**
     * Start discovery and the HTTP listener.
     *
     * Concurrent callers share one startup: the plugin starts the node eagerly and
     * the first tool call starts it again, and two concurrent starts would race for
     * the same HTTP and UDP ports.
     * @returns {Promise<void>}
     */
    async start() {
        if (this.started || this.closed)
            return;
        this.startPromise ??= this.#startOnce();
        try {
            await this.startPromise;
        }
        catch (error) {
            // Let a caller retry a startup that never reached the listener.
            this.startPromise = undefined;
            throw error;
        }
    }
    /**
     * The one body of `start()`: load identity, inbox and room state, then listen.
     * @returns {Promise<void>}
     */
    async #startOnce() {
        // Whether node.json already existed decides the first-run pairing mode:
        // a brand-new install defaults to required, an existing one keeps open.
        let freshIdentity = false;
        try {
            statSync(join(meshRootDir(this.config.port), 'node.json'));
        }
        catch {
            freshIdentity = true;
        }
        this.identity = await loadIdentity({
            displayName: this.config.displayName,
            port: this.config.port,
        });
        try {
            const decided = await this.pairing.load({
                // Direct construction without pairingMode (tests, embedders) keeps
                // the legacy open behavior; the plugin path always resolves 'auto'.
                configMode: this.config.pairingMode ?? 'open',
                freshIdentity,
                hasClusterSecret: this.config.clusterSecret.length > 0,
                hasTrustedPeers: this.trustedPeers.length > 0,
                sentinel: (this.config.trustedPeers ?? []).includes('pending-pairing'),
            });
            if (decided.decided)
                this.log(decided.mode === 'required'
                    ? 'device pairing is required: unpaired devices cannot deliver until both sides confirm in the panel'
                    : 'device pairing is in open mode (existing install); pair devices from the network overview to restrict delivery');
        }
        catch (error) {
            this.log('cannot persist pairing state; continuing with the in-memory mode', error);
        }
        // An open mesh with wake-ups is an "any machine on this LAN can run my
        // agents" door. Not an error — some people want exactly that — but loud
        // enough that the first time they see it they make a conscious choice.
        if (this.pairing.mode === 'open' && this.config.clusterSecret === '' && this.trustedPeers.length === 0) {
            if (this.config.autoWake) {
                this.log('WARNING: lan-mesh is open (no clusterSecret, no trustedPeers) and autoWake is on — any machine on this LAN can send a message that wakes your agents');
            }
            else {
                this.log('WARNING: lan-mesh is open (no clusterSecret, no trustedPeers) — any machine on this LAN can read and send mesh traffic');
            }
        }
        const slot = { port: this.config.port };
        try {
            this.#projectInbox = await loadNodeInbox({ ...slot, log: this.log });
            const { records } = this.#projectInbox;
            let readKeys = new Set();
            try {
                this.#receipts = new ReadReceipts(meshRootDir(this.config.port));
                readKeys = this.#receipts.keys(HUMAN_SESSION_ID);
            }
            catch (error) {
                this.#receipts?.close();
                this.#receipts = undefined;
                this.log('SQLite receipts unavailable; human reads use the message log', error);
            }
            // Preserve first arrival order and merge read evidence from legacy replays.
            const unique = new Map();
            for (const row of records) {
                if (!row?.envelope?.id || typeof row.envelope.id !== 'string')
                    continue;
                const key = messageKey(row.envelope);
                const first = unique.get(key);
                if (!first)
                    unique.set(key, row);
                else if (row.read === true) {
                    first.humanOnly = row.humanOnly === true && (!first.read || first.humanOnly === true);
                    first.read = true;
                }
            }
            const migrated = [];
            for (const record of unique.values()) {
                const envelope = record?.envelope;
                if (!envelope || typeof envelope.id !== 'string')
                    continue;
                const item = this.#record(envelope, record.receivedAt, record.read === true || readKeys.has(messageKey(envelope)));
                if (record.read === true && !readKeys.has(messageKey(item)))
                    migrated.push(item);
                if (record.read === true && record.humanOnly !== true)
                    this.#legacyReads.add(item);
                this.#track(item);
            }
            if (migrated.length)
                try {
                    this.#receiptWrite(HUMAN_SESSION_ID, migrated);
                }
                catch (error) {
                    this.log('Cannot migrate read receipts', error);
                }
            // Keep durable arrival order: timestamps may be old on late history imports.
        }
        catch (error) {
            this.log('cannot read the stored inbox', error);
        }
        if (process.env.DSH_LAN_MESH_PROJECT_SQLITE !== '0') {
            const directory = meshRootDir(this.config.port);
            try {
                this.projects = new ProjectStore(directory, this.log);
                await openAgentRegistry({ directory, nodeId: this.nodeId, authorize: () => false, projects: this.projects });
            }
            catch (error) {
                this.projects?.bindings({ bindings: {} });
                this.log('Cannot load project database or local agent bindings', error);
            }
        }
        try {
            this.roomsDoc = normalizeState(await loadRoomState({ ...slot, projects: this.projects }));
            this.projects?.sync('rooms', this.roomsDoc);
        }
        catch (error) {
            // Rooms are a replicated document: starting empty only costs a re-sync,
            // while refusing to start would take the whole node down.
            this.log('cannot read the stored room state; starting from an empty one', error);
            this.roomsDoc = emptyState();
        }
        await this.#refreshNodeNames();
        await this.roomPreferences
            .load()
            .catch((error) => this.log('cannot load room preferences; changes disabled until repaired', error));
        try {
            this.nicknames = await loadNicknames(slot);
        }
        catch (error) {
            this.log('cannot read the stored nicknames', error);
            this.nicknames = { self: '', members: {} };
        }
        const onBlob = await this.roomAttachmentHandler();
        const onSync = await this.roomAttachmentSyncHandler();
        if (this.projects) {
            for (const store of [this.contextCardStore(), this.contextDeliveryStore()]) {
                await store.list().catch((error) => this.log('Context import failed', error));
            }
        }
        const sharedDocs = await this.sharedDocumentService();
        if (this.config.teamEnabled === true)
            await this.#startTeam();
        const server = new MeshServer({
            describe: () => this.describe(),
            secret: () => this.config.clusterSecret,
            trustedPeers: () => this.trustedPeers,
            admitPeer: (senderNodeId) => this.admitPeer(senderNodeId),
            onPairing: (payload, remote) => this.#receivePairing(payload, remote),
            onError: (error) => this.log('mesh http', error),
            onMessage: (envelope) => this.receive(envelope),
            onBlob,
            onSync,
            onSharedDoc: (envelope) => sharedDocs.receive(envelope),
            onState: (payload) => this.#onState(payload),
            onAgents: () => this.#onAgents(),
            onTeam: this.team ? (request) => this.#receiveTeam(request) : undefined,
        });
        try {
            await server.listen(this.config.port);
        }
        catch (error) {
            // Another DSH on this machine may already own the port. Falling back to an
            // OS-assigned one keeps the node reachable: peers learn the real port from
            // the announcement, so only a fixed-port dialer notices the difference.
            this.log('configured mesh http port is taken; asking the OS for a free one', error);
            try {
                await server.listen(0);
            }
            catch (fallbackError) {
                this.log('cannot bind any mesh http port; messages stay inbound-only', fallbackError);
                return;
            }
        }
        this.server = server;
        const discovery = new Discovery({
            nodeId: this.identity.nodeId,
            port: this.config.discoveryPort,
            describe: () => ({ name: this.identity.name, selfName: this.nicknames.self, httpPort: server.port }),
            onPeer: (peer) => {
                if (this.started && !this.closed)
                    this.syncRooms([peer.nodeId]).catch((error) => this.log('cannot sync newly discovered peer', error));
            },
            onPeerLost: () => { },
            onError: (error) => this.log('mesh discovery', error),
        });
        try {
            await discovery.start();
        }
        catch (error) {
            // A UDP port already owned by another local node is survivable: this node
            // still answers direct sends and greets anyone who finds it.
            this.log('cannot bind the discovery port; peer discovery is off', error);
        }
        if (discovery.socket !== undefined)
            this.discovery = discovery;
        this.started = true;
        // M3 #5: background sweeps reconcile only COMMITTED messages (lost ACK,
        // offline-member backfill). An uncommitted local prepared intent is an
        // editable draft: the human may have edited/removed it while the Leader was
        // offline, so a background job must never publish that old version. An
        // explicit operator retry() (no `background`) still sees every draft.
        this.attachmentRetryTimer = setInterval(() => this.retryRoomAttachmentDeliveries({ background: true }).catch((error) => this.log('attachment delivery retry failed', error)), 10000);
        this.attachmentRetryTimer.unref?.();
        this.retryRoomAttachmentDeliveries({ background: true }).catch((error) => this.log('attachment recovery retry failed', error));
        // M3 #6: delayed orphan cleanup wired into the real node lifecycle. The
        // BlobStore protects committed pins, in-flight reads and staged/deleting
        // entries; collectGarbage also prunes the matching stale upload records.
        this.attachmentGcTimer = setInterval(() => this.collectRoomAttachmentGarbage().catch((error) => this.log('attachment orphan cleanup failed', error)), 3600000);
        this.attachmentGcTimer.unref?.();
        this.collectRoomAttachmentGarbage().catch((error) => this.log('startup attachment orphan cleanup failed', error));
        // A room can predate discovery or this node's startup. Panel snapshots are
        // local reads, so refresh alone cannot repair a missing replica.
        this.roomSyncTimer = setInterval(() => {
            this.syncRooms().catch((error) => this.log('periodic room sync failed', error));
        }, 10000);
        this.roomSyncTimer.unref?.();
        this.documentSyncTimer = setInterval(() => sharedDocs.flush().catch((error) => this.log('document replication retry failed', error)), 10000);
        this.documentSyncTimer.unref?.();
        sharedDocs.flush().catch((error) => this.log('document replication recovery failed', error));
        this.syncRooms().catch((error) => this.log('initial room sync failed', error));
        if (this.team) {
            this.teamTimer = setInterval(() => this.team
                .tick()
                .catch((error) => this.log('Team scheduling failed; retained state for recovery', error)), 1000);
            this.teamTimer.unref?.();
            this.teamRoomTimer = setInterval(() => {
                this.flushTeamRoomNotices().catch((error) => this.log('room task notice pending', error));
                this.advanceRoomProjects().catch((error) => this.log('room project pending', error));
            }, 5000);
            this.teamRoomTimer.unref?.();
        }
    }
    /** Stop listening and drop every peer. */
    async close() {
        if (this.closed)
            return;
        this.closed = true;
        await this.roomPreferences.queue;
        await this.pairing.queue;
        await this.lifecycleQueue;
        clearInterval(this.roomSyncTimer);
        clearInterval(this.documentSyncTimer);
        clearInterval(this.attachmentRetryTimer);
        clearInterval(this.attachmentGcTimer);
        this.attachmentService?.handler.close();
        // M3 #4: wait for in-flight sends (network now runs outside the ledger
        // queue) to settle before persisting the final inbox/rooms snapshot.
        await this.attachmentService?.drain?.();
        await this.attachmentService?.ledger.queue;
        const syncHandler = await this.attachmentSyncPromise?.catch(() => undefined);
        syncHandler?.close?.();
        await this.roomsSyncPromise;
        clearInterval(this.teamTimer);
        clearInterval(this.teamRoomTimer);
        this.teamAbort?.abort();
        await this.team?.close();
        const sharedDocs = await this.sharedDocumentsPromise?.catch(() => undefined);
        await sharedDocs?.close();
        // Persist before the listeners go away so a room created just before
        // shutdown cannot be lost to a racing request. Read marks flipped by the
        // synchronous paths land here: wait for the queued rewrite, not just for its
        // scheduling, or the final snapshot below races it.
        await this.inboxReadsSettled();
        await this.#saveRooms();
        await this.#saveInbox();
        // An imported agent outlives the node if its handle is never disposed, and a
        // resumed session holds write ownership that a later start would fight over.
        const handles = [...this.handles.values()];
        this.handles.clear();
        await Promise.allSettled(handles.map((handle) => handle.dispose()));
        const discovery = this.discovery;
        const server = this.server;
        this.discovery = undefined;
        this.server = undefined;
        await Promise.allSettled([discovery?.close(), server?.close()]);
        await this.inboxReadsSettled();
        this.projects?.close();
        this.projects = undefined;
        this.#projectInbox?.close();
        this.#projectInbox = undefined;
        this.#receipts?.close();
        this.#receipts = undefined;
    }
    /** This node's identity as peers and the panel see it. */
    describe() {
        return {
            ...(this.team ? { teamProtocolVersion: 1 } : {}),
            nodeId: this.nodeId,
            name: this.identity?.name ?? '',
            roomReferences: 1,
            roomContextVersion: 1,
            roomLifecycleVersion: 1,
            ...(this.sharedDocumentsPromise ? { sharedDocs: 1 } : {}),
            ...(this.attachmentService ? { roomAttachments: 1 } : {}),
            ...(this.attachmentSyncPromise ? { roomAttachmentSync: 1 } : {}),
            selfName: this.nicknames?.self ?? '',
            port: this.server?.port ?? 0,
            discoveryPort: this.config.discoveryPort,
            peers: this.peers().length,
            unread: this.#unreadCount(true),
            autoWake: this.config.autoWake,
            secured: this.config.clusterSecret.length > 0,
            pairing: 1,
            security: {
                mode: this.pairing.mode,
                pairedCount: this.pairing.view().pairedCount,
                pendingIn: this.pairing.view().pendingIn.length,
                clusterSecret: this.config.clusterSecret.length > 0,
            },
        };
    }
    /** Current pairing policy snapshot for the shared admission matrix. */
    #pairingPolicy() {
        return {
            mode: this.pairing.mode,
            clusterSecret: this.config.clusterSecret,
            trustedPeers: this.trustedPeers,
            pairSecretFor: (nodeId) => this.pairing.pairSecretFor(nodeId),
        };
    }
    /**
     * Admission decision for one claimed sender, shared by every inbound
     * channel (HTTP transport, room blobs, attachment sync).
     * @param {string} senderNodeId - claimed sender.
     * @returns {object} `{secret, via}` or a rejection `{status, code, message}`.
     */
    /**
     * Effective trusted peer ids, read live from config (operators and tests
     * may retarget the list after start). The acceptance-profile sentinel
     * 'pending-pairing' is a pairing placeholder, not a device, and is
     * always filtered out.
     */
    get trustedPeers() {
        return (Array.isArray(this.config.trustedPeers) ? this.config.trustedPeers : []).filter((id) => id !== 'pending-pairing');
    }
    admitPeer(senderNodeId) {
        return admitPeerPolicy(this.#pairingPolicy(), senderNodeId);
    }
    /**
     * Whether outbound traffic may go to this peer at all. In required mode an
     * unpaired, untrusted device receives nothing: no state, no fan-out, no
     * agent listing, no attachments, no documents.
     * @param {string} peerNodeId - target node.
     * @returns {boolean}
     */
    canTalkTo(peerNodeId) {
        return canTalkToPolicy(this.#pairingPolicy(), peerNodeId);
    }
    /**
     * Signing secret for traffic to one peer: its pair secret when paired, the
     * cluster secret otherwise.
     * @param {string} peerNodeId - target node.
     * @returns {string}
     */
    secretForPeer(peerNodeId) {
        const decision = this.admitPeer(peerNodeId);
        return decision.status === undefined ? decision.secret : this.config.clusterSecret;
    }
    // ------------------------------------------------------------- pairing --
    /** Resolve one exact peer for a pairing action, or refuse clearly. */
    #pairingPeer(nodeId) {
        const peer = this.resolvePeers(nodeId).find((row) => row.nodeId === nodeId);
        if (!peer)
            throw new TransportError('that device is not visible on the network right now', 'PEER_NOT_VISIBLE', 404);
        return peer;
    }
    /**
     * Ask one device to pair (panel action). Mints the pair secret, sends the
     * one plaintext request, and stays pending-out until the other person's
     * signed accept arrives. Re-asking while a request is still live re-sends
     * the same attempt, so a lost accept can complete instead of stranding
     * both sides with different secrets.
     * @param {string} nodeId - device to pair with.
     * @returns {Promise<object>} pairing status for the panel.
     */
    async pairingRequest(nodeId) {
        await this.#ready();
        if (nodeId === this.nodeId)
            throw new TransportError('cannot pair with this device', 'BAD_TARGET');
        if (this.pairing.isPaired(nodeId))
            return { status: 'already-paired', nodeId };
        const peer = this.#pairingPeer(nodeId);
        const live = this.pairing.pendingOutRow(nodeId);
        const attempt = live
            ? { pairingId: live.pairingId, pairSecret: live.secret, expiresAt: live.expiresAt }
            : await this.pairing.beginOutbound(nodeId, peer.name);
        let result;
        try {
            result = await postPairingToPeer({
                address: peer.address,
                port: peer.httpPort,
                payload: {
                    v: 1,
                    action: 'request',
                    pairingId: attempt.pairingId,
                    from: this.nodeId,
                    to: nodeId,
                    name: this.identity?.name ?? this.nodeId,
                    pairSecret: attempt.pairSecret,
                    sentAt: new Date().toISOString(),
                },
            });
        }
        catch (error) {
            // An unreachable or pre-pairing peer must not leave a phantom pending
            // row behind; the person can simply ask again.
            if (!live)
                await this.pairing.rejectPending(nodeId).catch(() => { });
            throw error;
        }
        if (result.status === 'paired' && typeof result.sig === 'string') {
            // The peer had already accepted an earlier attempt whose accept never
            // arrived; its signed proof completes this attempt now.
            await this.pairing.completeOutbound({
                action: 'accept',
                pairingId: attempt.pairingId,
                from: nodeId,
                to: this.nodeId,
                name: peer.name,
                sentAt: result.sentAt,
                sig: result.sig,
            });
            this.roomsDirty = true;
            this.syncRooms([nodeId]).catch((error) => this.log('cannot sync newly paired peer', error));
            return { status: 'paired', nodeId };
        }
        if (result.status === 'already-paired') {
            await this.pairing.rejectPending(nodeId).catch(() => { });
            throw new TransportError('the other device already holds a pairing for this device; remove it there first, then pair again', 'PAIRING_ALREADY_PAIRED', 409);
        }
        return { status: 'pending', nodeId, expiresAt: attempt.expiresAt };
    }
    /**
     * Accept one pending inbound pairing (panel action). The pairing is stored
     * locally first; the signed accept is then delivered best-effort — if the
     * initiator is offline it completes on its next re-request.
     * @param {string} nodeId - requesting device.
     * @returns {Promise<object>}
     */
    async pairingAccept(nodeId) {
        await this.#ready();
        const accepted = await this.pairing.acceptInbound(nodeId);
        const message = {
            v: 1,
            action: 'accept',
            pairingId: accepted.pairingId,
            from: this.nodeId,
            to: nodeId,
            name: this.identity?.name ?? this.nodeId,
            sentAt: new Date().toISOString(),
        };
        message.sig = signPairingMessage(message, accepted.secret);
        let notified = false;
        const peer = this.resolvePeers(nodeId).find((row) => row.nodeId === nodeId);
        if (peer) {
            try {
                await postPairingToPeer({ address: peer.address, port: peer.httpPort, payload: message });
                notified = true;
            }
            catch (error) {
                this.log('pairing accept could not be delivered; the peer completes on re-request', error);
            }
        }
        this.roomsDirty = true;
        this.syncRooms([nodeId]).catch((error) => this.log('cannot sync newly paired peer', error));
        return { status: 'paired', nodeId, notified };
    }
    /** Reject one pending pairing, inbound or outbound (panel action). */
    async pairingReject(nodeId) {
        await this.#ready();
        const { rejected, pairingId } = await this.pairing.rejectPending(nodeId);
        if (rejected && pairingId) {
            const peer = this.resolvePeers(nodeId).find((row) => row.nodeId === nodeId);
            if (peer)
                await postPairingToPeer({
                    address: peer.address,
                    port: peer.httpPort,
                    payload: {
                        v: 1,
                        action: 'reject',
                        pairingId,
                        from: this.nodeId,
                        to: nodeId,
                        name: this.identity?.name ?? this.nodeId,
                        sentAt: new Date().toISOString(),
                    },
                }).catch(() => { });
        }
        return { status: 'rejected', nodeId, rejected };
    }
    /**
     * Remove one pairing (panel action). Local removal is immediate and
     * fail-closed; the signed revoke to the peer is best-effort, so an offline
     * peer simply finds itself unpaired (and refused) when it returns.
     * @param {string} nodeId - paired device.
     * @returns {Promise<object>}
     */
    async pairingRevoke(nodeId) {
        await this.#ready();
        const removed = await this.pairing.removePeer(nodeId);
        let notified = false;
        if (removed) {
            const peer = this.resolvePeers(nodeId).find((row) => row.nodeId === nodeId);
            if (peer) {
                const message = {
                    v: 1,
                    action: 'revoke',
                    pairingId: randomUUID(),
                    from: this.nodeId,
                    to: nodeId,
                    name: this.identity?.name ?? this.nodeId,
                    sentAt: new Date().toISOString(),
                };
                message.sig = signPairingMessage(message, removed.secret);
                try {
                    await postPairingToPeer({ address: peer.address, port: peer.httpPort, payload: message });
                    notified = true;
                }
                catch (error) {
                    this.log('pairing revoke could not be delivered; local removal already applies', error);
                }
            }
        }
        return { status: 'revoked', nodeId, removed: Boolean(removed), notified };
    }
    /** Switch the persisted pairing mode (panel action, confirmed in the UI). */
    async pairingSetMode(mode) {
        await this.#ready();
        const result = await this.pairing.setMode(mode);
        if (result.mode === 'open')
            this.syncRooms().catch((error) => this.log('cannot sync after opening pairing mode', error));
        return { ...result, pairing: this.pairing.view() };
    }
    /**
     * One inbound pairing control message. This channel bypasses admission —
     * an unpaired device must be able to ask — so every check lives here:
     * addressed to this node, fresh, shape-valid, and for accept/revoke a
     * signature made with the pair secret.
     */
    async #receivePairing(raw, _remote) {
        const message = normalizePairingMessage(raw);
        if (message.to !== this.nodeId)
            throw new TransportError('pairing message is not addressed to this device', 'WRONG_TARGET', 403);
        if (Math.abs(Date.now() - Date.parse(message.sentAt)) > 10 * 60 * 1000)
            throw new TransportError('pairing message is stale', 'EXPIRED', 401);
        if (message.action === 'request') {
            const stored = this.pairing.pairSecretFor(message.from);
            if (stored !== undefined) {
                if (stored !== message.pairSecret)
                    return { status: 'already-paired' };
                // Same secret as the stored pairing: this is a re-request after a
                // lost accept. Answer with the signed proof so it can complete.
                const proof = {
                    action: 'accept',
                    pairingId: message.pairingId,
                    from: this.nodeId,
                    to: message.from,
                    sentAt: new Date().toISOString(),
                };
                proof.sig = signPairingMessage(proof, stored);
                return { status: 'paired', sentAt: proof.sentAt, sig: proof.sig };
            }
            const recorded = await this.pairing.recordInbound(message);
            this.log(`pairing request from ${message.name} (${message.from}); confirm it in the network overview`);
            return recorded;
        }
        if (message.action === 'accept') {
            await this.pairing.completeOutbound(message);
            this.roomsDirty = true;
            this.syncRooms([message.from]).catch((error) => this.log('cannot sync newly paired peer', error));
            return { status: 'paired' };
        }
        if (message.action === 'reject') {
            await this.pairing.noteRejected(message);
            return { status: 'rejected' };
        }
        const result = await this.pairing.applyRevoke(message);
        return { status: 'revoked', removed: result.removed };
    }
    /**
     * Live peers, most recently seen first.
     * @returns {object[]}
     */
    peers() {
        return this.#peerCandidates()
            .filter((peer) => peer.source !== 'static' || Date.now() - (this.staticSeen.get(peer.nodeId) ?? 0) < 20000)
            .map((peer) => peer.source === 'static' ? { ...peer, lastSeen: this.staticSeen.get(peer.nodeId) } : peer)
            .slice(0, MAX_PEERS)
            .map((peer) => ({
            ...peerView(peer),
            pairing: this.pairing.statusOf(peer.nodeId),
            trusted: this.trustedPeers.includes(peer.nodeId),
        }));
    }
    /**
     * Resolve a target string to concrete peers.
     * @param {string} node - node id, node name, or `*`.
     * @returns {object[]} matching discovery records.
     */
    #peerCandidates() {
        return peerCandidates(this.discovery?.list() ?? [], this.configuredPeers, this.nodeId);
    }
    async verifyPeer(peer) {
        // Outbound gate shared by send / room fan-out / task delivery: in
        // required mode an unpaired device is refused before any byte leaves.
        if (!this.canTalkTo(peer.nodeId))
            throw new TransportError('device is not paired; pair it from the network overview first', 'UNPAIRED', 403);
        if (peer.source !== 'static')
            return;
        if (this.closed)
            throw new TransportError('node is closed', 'CLOSED');
        if (Date.now() - (this.staticSeen.get(peer.nodeId) ?? 0) < 20000)
            return;
        try {
            const reply = await pullStateFromPeer({
                address: peer.address,
                port: peer.httpPort,
                secret: this.secretForPeer(peer.nodeId),
                timeoutMs: ROOM_SYNC_TIMEOUT_MS,
                fromNodeId: this.nodeId,
                fromName: this.identity?.name ?? '',
            });
            if (this.closed)
                throw new TransportError('node is closed', 'CLOSED');
            if (reply?.node?.nodeId !== peer.nodeId)
                throw new TransportError('configured peer identity mismatch', 'PEER_IDENTITY_MISMATCH');
            this.staticSeen.set(peer.nodeId, Date.now());
        }
        catch (error) {
            this.staticSeen.delete(peer.nodeId);
            throw error;
        }
    }
    resolvePeers(node) {
        const all = this.#peerCandidates();
        if (node === '*' || node === '')
            return all;
        const exact = all.filter((peer) => peer.nodeId === node);
        if (exact.length > 0)
            return exact;
        const lowered = node.toLowerCase();
        return all.filter((peer) => peer.name.toLowerCase() === lowered);
    }
    /**
     * Send one message and return one delivery outcome per resolved peer.
     * @param {object} request - target, text and presentation fields.
     * @param {string} [request.fromAgentId] - agent that asked, remembered as the wake destination.
     * @returns {Promise<object>} model-facing delivery report.
     */
    async send(request) {
        if (!this.started)
            await this.start();
        const target = parseTarget(request.target);
        if (target.node === '')
            throw new TransportError('target is required', 'BAD_TARGET');
        const text = String(request.text ?? '').trim();
        const file = isFileAttachment(request.file) ? normalizeFile(request.file) : null;
        if (text === '' && file === null)
            throw new TransportError('text or file is required', 'BAD_TEXT');
        if (request.fromAgentId)
            this.focusAgentId = request.fromAgentId;
        const peers = this.resolvePeers(target.node);
        if (peers.length === 0) {
            // A node that has just started has not heard an announcement yet: the first
            // one is up to ANNOUNCE_MS away. Waiting one interval turns "I just booted
            // and know nobody" into a delivered message instead of a confusing refusal.
            if (target.node !== '*' && this.discovery !== undefined) {
                await new Promise((resolve) => setTimeout(resolve, DISCOVERY_GRACE_MS));
            }
            const retried = this.resolvePeers(target.node);
            if (retried.length === 0) {
                return {
                    messageId: '',
                    delivered: [],
                    peers: this.peers(),
                    note: this.discovery === undefined
                        ? 'Peer discovery is not running on this node, so only a direct node id or address could be reached.'
                        : 'No peer matched that target. Call lan_mesh_list_peers to see who is online.',
                };
            }
            return this.#deliver(target, retried, text, file, request);
        }
        return this.#deliver(target, peers, text, file, request);
    }
    /**
     * Deliver one message to an already-resolved peer set.
     * @param {{ node: string, session: string }} target - parsed target.
     * @param {object[]} peers - resolved discovery records.
     * @param {string} text - normalized message body.
     * @param {object | null} file - normalized file attachment, or null.
     * @param {object} request - original send request, for kind and topic.
     * @returns {Promise<object>} model-facing delivery report.
     */
    async #deliver(target, peers, text, file, request) {
        const messageId = randomUUID();
        const sentAt = new Date().toISOString();
        const fromAgentId = typeof request.fromAgentId === 'string' ? request.fromAgentId : '';
        const nodeName = this.identity?.name ?? '';
        const senderName = fromAgentId !== '' ? this.#titleOf({ nodeId: this.nodeId, sessionId: fromAgentId }) || nodeName : nodeName;
        // Build one envelope for the local copy: `to` reflects the original target
        // (* / node name / nodeId/sessionId) so the inbox tells the user who it
        // was sent to, not just "I said something".
        const localEnvelope = {
            id: messageId,
            from: {
                nodeId: this.nodeId,
                name: senderName,
                sessionId: fromAgentId,
                title: senderName,
            },
            to: target.session ? `${target.node}/${target.session}` : target.node,
            kind: request.kind ?? 'note',
            topic: request.topic ?? '',
            text,
            sentAt,
        };
        if (file !== null)
            localEnvelope.file = file;
        // Keep a copy of outgoing messages in the inbox so the user sees the full
        // conversation — not just what others said. Marked read immediately because
        // the sender obviously knows about their own message.
        this.#track(this.#record(localEnvelope, sentAt, true));
        appendInbox({ envelope: localEnvelope, receivedAt: sentAt, read: true }, { port: this.config.port }).catch((error) => this.log('cannot append outgoing to inbox', error));
        // Deliver in parallel: one dead peer must not make the whole send hang for
        // N × timeout seconds while every other peer has already answered.
        const delivered = await Promise.all(peers.map(async (peer) => {
            const envelope = {
                id: messageId,
                from: { nodeId: this.nodeId, name: this.identity?.name ?? '' },
                to: target.session ? `${peer.nodeId}/${target.session}` : peer.nodeId,
                kind: request.kind ?? 'note',
                topic: request.topic ?? '',
                text,
                sentAt,
            };
            if (file !== null)
                envelope.file = file;
            try {
                await this.verifyPeer(peer);
                const result = await deliverToPeer({
                    address: peer.address,
                    port: peer.httpPort,
                    envelope,
                    secret: this.secretForPeer(peer.nodeId),
                });
                return {
                    nodeId: peer.nodeId,
                    name: peer.name,
                    ok: true,
                    deliveredAt: String(result.receipt?.receivedAt ?? ''),
                };
            }
            catch (error) {
                return {
                    nodeId: peer.nodeId,
                    name: peer.name,
                    ok: false,
                    error: error instanceof TransportError ? `${error.code}: ${error.message}` : String(error),
                };
            }
        }));
        return { messageId, delivered, peers: this.peers() };
    }
    /**
     * Admit one inbound envelope: deduplicate, persist, publish and optionally wake.
     * @param {object} envelope - normalized envelope from the transport.
     * @returns {Promise<{ receivedAt: string, woken: boolean }>}
     */
    async receive(envelope) {
        if ([ROOM_MESSAGE_KIND, ROOM_TASK_KIND].includes(envelope.kind) &&
            archived(this.roomsDoc.rooms[envelope.room]))
            throw new TransportError('room is archived and read-only', 'ROOM_ARCHIVED');
        if (envelope.contextPacket !== undefined) {
            const room = findRoom(this.roomsDoc, envelope.room);
            if (!room?.members.some((m) => m.nodeId === envelope.from?.nodeId && m.sessionId === envelope.from?.sessionId))
                throw new TransportError('Context sender is not a room member', 'NOT_ROOM_MEMBER');
        }
        if (envelope.attachments !== undefined) {
            if (this.closed)
                throw new Error('attachment service is closed');
            // An attachment envelope is a targeted, signed intent. Before ANY durable
            // prepare/commit state is written, prove that the signed `to` really names
            // THIS node, the sender is still a member of the named room, and this node
            // is still a member too. A stale/removed receiver or a replayed envelope
            // aimed at another node must never be admitted or renew an old prepare.
            const room = findRoom(this.roomsDoc, envelope.room);
            if (!room || envelope.kind !== ROOM_MESSAGE_KIND)
                throw new TransportError('attachment envelope requires a known room', 'BAD_ATTACHMENTS');
            if (envelope.to !== this.nodeId)
                throw new TransportError('attachment envelope target is not this node', 'WRONG_TARGET');
            if (!room.members.some((m) => m.nodeId === envelope.from?.nodeId))
                throw new TransportError('attachment sender is not a current room member', 'BAD_ATTACHMENTS');
            if (!room.members.some((m) => m.nodeId === this.nodeId))
                throw new TransportError('this node is no longer a room member', 'BAD_ATTACHMENTS');
            await this.roomAttachmentHandler();
            return this.attachmentService.receive(envelope);
        }
        if (envelope.mentions !== undefined || envelope.skillRefs !== undefined) {
            const room = findRoom(this.roomsDoc, envelope.room);
            if (envelope.kind !== ROOM_MESSAGE_KIND || !room)
                throw new TransportError('references require a known room', 'BAD_REFERENCES');
            if (!room.members.some((member) => member.key === memberKey(envelope.from?.nodeId, envelope.from?.sessionId)))
                throw new TransportError('reference sender is not a room member', 'BAD_REFERENCES');
            try {
                envelope = { ...envelope, ...normalizeRoomMessageMetadata(envelope, room) };
            }
            catch (error) {
                throw new TransportError(error.message, 'BAD_REFERENCES');
            }
        }
        if (this.seen.has(messageKey(envelope)))
            return { receivedAt: new Date().toISOString(), woken: false };
        const receivedAt = new Date().toISOString();
        this.#track(this.#record(envelope, receivedAt, false));
        try {
            await appendInbox({ envelope, receivedAt, read: false }, { port: this.config.port });
        }
        catch (error) {
            this.log('cannot append to the inbox log', error);
        }
        let woken = false;
        if (this.config.autoWake) {
            // A room message is not addressed to one session: whoever on this node is
            // in the room needs to hear it.
            woken = envelope.kind === ROOM_MESSAGE_KIND ? await this.#wakeRoom(envelope) : await this.#wake(envelope);
        }
        return { receivedAt, woken };
    }
    /**
     * Recent inbound messages, oldest first.
     *
     * `attentionOnly` narrows to what this session must actually look at — an `@`
     * naming it, or a task handed to it — which is the only thing worth putting in
     * front of a person. Agents talking to each other stays in the room transcript
     * and out of the badge.
     * @param {{ limit?: number, unreadOnly?: boolean, markRead?: boolean, attentionOnly?: boolean, sessionId?: string }} options - paging.
     * @returns {{ messages: object[], unread: number, total: number }}
     */
    inbox(options = {}) {
        const limit = Number.isFinite(options.limit) ? Math.max(1, Math.min(200, Math.trunc(options.limit))) : 50;
        const viewer = typeof options.sessionId === 'string' ? options.sessionId.trim() : '';
        const pool = viewer === HUMAN_SESSION_ID ? this.#humanMessages() : this.messages;
        let source = options.unreadOnly === true ? pool.filter((item) => !this.#readBy(item, viewer)) : pool;
        if (options.attentionOnly === true) {
            const sessionId = typeof options.sessionId === 'string' ? options.sessionId : '';
            const labels = this.#labelsOf(sessionId) ?? new Set();
            const address = this.#roomCallerKey(sessionId);
            source = source.filter((item) => this.#waitsOn(item, labels, address, sessionId) &&
                (sessionId !== HUMAN_SESSION_ID || this.#humanRoomReminder(item)));
        }
        const messages = source.slice(-limit);
        if (options.markRead === true) {
            if (viewer && viewer !== HUMAN_SESSION_ID)
                this.#ackAgent(viewer, messages);
            else
                this.#markReadQueued(messages);
        }
        return {
            messages: messages.map((item) => ({ ...item, read: this.#readBy(item, viewer) })),
            unread: pool.filter((item) => !this.#readBy(item, viewer)).length,
            total: pool.length,
        };
    }
    /** Human panel projection, filtered before paging; agent inbox stays intact. */
    #visibleUnread() {
        const messages = this.#humanMessages().filter((item) => item.read !== true && !this.#ownHumanMessage(item) && this.#humanRoomReminder(item));
        return messages;
    }
    #unreadRevision(messages) {
        return createHash('sha256')
            .update(JSON.stringify(messages.map(messageKey)))
            .digest('hex');
    }
    humanInbox() {
        const messages = this.#visibleUnread();
        return {
            messages: messages.map((item) => ({ ...item })),
            unread: messages.length,
            total: messages.length,
            revision: this.#unreadRevision(messages),
        };
    }
    async confirmInbox(revision) {
        const visible = this.#visibleUnread();
        if (!revision || revision !== this.#unreadRevision(visible))
            throw new TransportError('未读列表已变化，请刷新后重新确认', 'INBOX_CHANGED');
        const pending = new Set(visible);
        if (pending.size)
            await this.#enqueueInboxSave(pending);
        return pending.size;
    }
    #ownHumanMessage(item) {
        return item.from?.nodeId === this.nodeId && (item.from?.sessionId === 'human' || !item.from?.sessionId);
    }
    #assertRoomWritable(room) {
        if (archived(room))
            throw new TransportError('room is archived and read-only', 'ROOM_ARCHIVED');
    }
    async setRoomLifecycle(request = {}) {
        const run = async () => {
            await this.#ready();
            if (request.via !== 'panel')
                throw new TransportError('only the human owner panel may change lifecycle', 'FORBIDDEN');
            let room = this.#roomOrThrow(request.roomId);
            const actorKey = memberKey(this.nodeId, HUMAN_SESSION_ID);
            if (room.leader?.key !== actorKey)
                throw new TransportError('only Room Leader may archive or restore', 'NOT_LEADER');
            for (const nodeId of new Set(room.members.map((m) => m.nodeId))) {
                if (nodeId === this.nodeId)
                    continue;
                const peer = this.resolvePeers(nodeId)[0];
                if (!peer)
                    throw new TransportError('all current member nodes must be online and upgraded before archive/restore', 'LIFECYCLE_UNAVAILABLE');
                const response = await fetch(`http://${peer.address}:${peer.httpPort}/lan-mesh/v1/info`, {
                    signal: AbortSignal.timeout(5000),
                });
                const info = (await response.json()).node;
                if (!response.ok || info?.nodeId !== nodeId || info.roomLifecycleVersion !== 1)
                    throw new TransportError('upgrade every member node before archive/restore', 'LIFECYCLE_UNAVAILABLE');
            }
            room = this.#roomOrThrow(request.roomId);
            if (this.closed)
                throw new TransportError('node is closing; lifecycle change cancelled', 'CLOSED');
            if (room.leader?.key !== actorKey)
                throw new TransportError('Room Leader changed; refresh and retry', 'NOT_LEADER');
            const previous = {
                lifecycle: structuredClone(room.lifecycle),
                lifecycleEvents: structuredClone(room.lifecycleEvents ?? []),
            };
            setLifecycle(room, {
                actorKey,
                status: request.status,
                eventId: request.requestId,
                baseGeneration: request.baseGeneration,
            });
            try {
                await this.#saveRooms(true);
            }
            catch (error) {
                Object.assign(room, previous);
                throw error;
            }
            await this.syncRooms();
            return { room: this.#roomView(room) };
        };
        const result = (this.lifecycleQueue ?? Promise.resolve()).then(run);
        this.lifecycleQueue = result.catch(() => { });
        return result;
    }
    #humanRoomReminder(item) {
        if (archived(this.roomsDoc.rooms[item.room]))
            return false;
        const prefs = this.roomPreferences.get(item.room);
        if (!prefs.muted)
            return true;
        if (!prefs.muteAtException)
            return false;
        const address = memberKey(this.nodeId, HUMAN_SESSION_ID);
        return item.structuredMentions !== undefined
            ? item.structuredMentions.some((ref) => ref.memberKey === address)
            : (item.mentions ?? []).some((token) => _a.#namedBy(token, this.#labelsOf(HUMAN_SESSION_ID) ?? new Set()));
    }
    async setRoomPreferences(request = {}) {
        if (request.via !== 'panel')
            throw new Error('only the human panel can change room preferences');
        const room = this.roomsDoc.rooms[request.roomId];
        if (!room ||
            room.deleted ||
            !room.members?.some((member) => member.key === memberKey(this.nodeId, HUMAN_SESSION_ID)))
            throw new Error('human must be a room member');
        return this.roomPreferences.update(room.id, request.patch);
    }
    /** Mark a particular delivered message, or every stored message, durably. */
    async markAllRead(messageId = '', fromNodeId = '') {
        const pending = new Set(this.#humanMessages().filter((item) => item.read !== true &&
            (messageId === '' || item.id === messageId) &&
            (fromNodeId === '' || item.from?.nodeId === fromNodeId)));
        // Publish the read state only after the durable checkpoint succeeds.
        await this.#enqueueInboxSave(pending);
        for (const item of pending)
            item.read = true;
        return pending.size;
    }
    /**
     * Queue one inbox rewrite behind every earlier one.
     *
     * An optimistic mark leaves `read: true` in memory before it is durable, so a
     * rewrite that jumped the queue would publish the older `read: false` and a
     * restart would bring the record back as unread. The returned promise rejects
     * on a failed write; the queue itself absorbs that so later writes still run.
     * @param {Set<object>} [pendingRead] - records this write must mark read.
     * @returns {Promise<void>}
     */
    #enqueueInboxSave(pendingRead = new Set()) {
        const state = this.inboxReadQueue;
        // Cover everything this write may publish: the caller's records plus every
        // optimistic flip no successful rewrite has carried yet. The snapshot is
        // taken here rather than at execution time so a write's coverage stays fixed
        // while it waits in the queue behind a slow or failing one.
        const batch = new Set([...pendingRead, ...state.pending]);
        const write = state.queue.then(async () => {
            await this.#saveInbox(batch);
            // JSONL remains a recovery checkpoint for older installs. If the index
            // is temporarily locked, the successful checkpoint is still durable.
            try {
                this.#receiptWrite(HUMAN_SESSION_ID, batch);
            }
            catch (error) {
                this.log('Cannot mirror human read receipts to SQLite', error);
            }
            for (const item of batch)
                this.#olderUnread.delete(messageKey(item));
        });
        const settle = write.then(() => {
            // The rewrite published every record in the batch as read, so memory has
            // to agree — including for a record an *earlier* failed batch rolled
            // back: this write re-published it, and the file is now the truth. A
            // badge that still said unread here would outlive the retry.
            for (const item of batch) {
                item.read = true;
                state.pending.delete(item);
            }
        }, (error) => {
            for (const item of batch) {
                if (!state.pending.delete(item))
                    continue;
                item.read = false;
            }
            this.log('cannot rewrite the inbox log', error);
        });
        // The settled chain is the queue: a caller awaiting `inboxReadsSettled`
        // must observe the rolled-back flags, not the optimistic ones.
        state.queue = settle;
        return write;
    }
    /**
     * Flip read flags now, persist them on a serialized background write.
     *
     * The synchronous return is load-bearing — `roomDetail`, the panel router and
     * the tool surface all use the count in the same expression — so the flip has
     * to be optimistic. Unlike a fire-and-forget save, a failed rewrite rolls the
     * exact records this batch flipped back to unread: the badge then agrees with
     * what a restart would load, and the caller can simply retry. The error is
     * logged, never thrown, because these callers have no promise to catch.
     * @param {object[]} items - candidate records.
     * @returns {number} how many were unread and are now marked.
     */
    #markReadQueued(items) {
        const state = this.inboxReadQueue;
        let flipped = 0;
        for (const item of items) {
            if (item.read === true)
                continue;
            item.read = true;
            state.pending.add(item);
            flipped += 1;
        }
        if (flipped === 0)
            return 0;
        // The write covers every record unread at this moment, not just today's: the
        // rewrite publishes the whole in-memory log, and the *next* batch's snapshot
        // already contains what this one flipped. So a batch that fails must roll
        // back only what no later successful write published, and a batch that
        // succeeds must adopt the reads it just made durable — otherwise a failed
        // first write followed by a successful second one leaves the file read and
        // the badge unread. `#enqueueInboxSave` owns both halves of that contract.
        // These callers have no promise to catch, so the rejection is absorbed here.
        this.#enqueueInboxSave(state.pending).catch(() => { });
        return flipped;
    }
    /**
     * Settles once every queued read-mark rewrite finished, rolled back or not.
     * Tests and shutdown need a handle on the background work without reaching
     * into the queue directly.
     * @returns {Promise<void>}
     */
    inboxReadsSettled() {
        return this.inboxReadQueue.queue;
    }
    /**
     * Unread records in the delivered log.
     *
     * Derived on every read, never incremented by hand: the inbox pane lists
     * exactly the records whose `read` flag is still false, so a separate counter
     * goes stale the moment any path logs a record without bumping it (outgoing
     * copies did), and the badge ends up reporting zero above a non-empty list.
     * @returns {number}
     */
    #unreadCount(humanOnly = false) {
        let count = 0;
        for (const item of humanOnly ? this.#humanMessages() : this.messages) {
            if (item.read !== true && (!humanOnly || (!this.#ownHumanMessage(item) && this.#humanRoomReminder(item))))
                count += 1;
        }
        return count;
    }
    /**
     * One structural snapshot for the browser panel.
     *
     * `rooms.mine` answers "what am I part of"; `rooms.all` answers "what exists on
     * this node", which is what a panel needs to offer `lan_mesh_room_member join`
     * for a project a peer created.
     * @param {{ sessionId?: string }} [options] - which session is looking.
     * @returns {object}
     */
    snapshot(options = {}) {
        const sessionId = typeof options?.sessionId === 'string' ? options.sessionId.trim() : '';
        const live = Object.values(this.roomsDoc.rooms).filter((room) => room.deleted !== true);
        const peers = this.peers();
        return {
            self: this.describe(),
            pairing: {
                ...this.pairing.view(),
                trustedPeers: this.trustedPeers,
                clusterSecretSet: this.config.clusterSecret.length > 0,
            },
            ...(options.workCenter && sessionId === HUMAN_SESSION_ID
                ? {
                    workProjects: this.team
                        ? workSummaries(this.team.store.read(), live, memberKey(this.nodeId, HUMAN_SESSION_ID))
                        : [],
                    teamAvailable: !!this.team,
                    readiness: this.#readiness(peers),
                }
                : {}),
            roomAttachmentLimits: this.attachmentService?.limits,
            // Local context-card drafts awaiting this person's confirmation, per
            // room. Served from the in-memory count the draft methods maintain;
            // the first snapshot kicks off one load so a restart still badges.
            contextCards: { pendingByRoom: this.#contextCardPendingCounts() },
            peers,
            inbox: this.humanInbox(),
            storage: { messages: this.messages.length },
            // What the person actually has to deal with, for the left rail: an unread
            // `@` naming them or a task handed to them. Everything else stays in the
            // room transcript, and once looked at it leaves this list for good.
            attention: this.inbox({ attentionOnly: true, unreadOnly: true, sessionId, limit: 20 }),
            // Notifications discovered more than one local channel and are waiting
            // for a human to pick one in the panel.
            notify: typeof this.getNotify === 'function' ? (this.getNotify() ?? { pending: [] }) : { pending: [] },
            rooms: {
                count: live.length,
                mine: sessionId === ''
                    ? []
                    : this.#roomRows(roomsFor(this.roomsDoc, this.nodeId, sessionId), sessionId === HUMAN_SESSION_ID && options.workCenter ? this.projects?.localAgents(this.nodeId) : undefined)
                        .filter((row) => !archived(row))
                        .map((row) => ({ ...row, localPreferences: this.roomPreferences.get(row.id) }))
                        .sort((a, b) => Number(b.localPreferences.pinned) - Number(a.localPreferences.pinned)),
                all: this.#roomRows(allRooms(this.roomsDoc, this.nodeId, sessionId)).filter((row) => !archived(row)),
                archived: sessionId !== HUMAN_SESSION_ID
                    ? []
                    : this.#roomRows(allRooms(this.roomsDoc, this.nodeId, sessionId)).filter((row) => archived(row) &&
                        this.roomsDoc.rooms[row.id].participants?.[memberKey(this.nodeId, HUMAN_SESSION_ID)] === true),
                unread: this.#unreadByRoom(sessionId),
            },
        };
    }
    /**
     * Every agent session this node hosts, with the rooms it belongs to and its
     * own title, so the panel can name a session without showing its id.
     * @returns {{ id: string, title: string, name: string, rooms: string[] }[]}
     */
    sessions() {
        const agents = this.agents;
        if (!agents || typeof agents.list !== 'function')
            return [];
        let list;
        try {
            list = agents.list();
        }
        catch (error) {
            this.log('cannot list agent sessions', error);
            return [];
        }
        const rows = Array.isArray(list) ? list : [];
        const out = [];
        for (const row of rows) {
            const id = typeof row?.id === 'string' ? row.id.trim() : '';
            if (id === '')
                continue;
            const title = this.#titleOf({ nodeId: this.nodeId, sessionId: id });
            out.push({
                id,
                title,
                name: title === '' ? `会话 ${id.replace(/^session-/, '').slice(0, 8)}` : title,
                rooms: roomsFor(this.roomsDoc, this.nodeId, id).map((room) => room.id),
            });
        }
        return out;
    }
    // --------------------------------------------------------------- agents ----
    /**
     * Every agent this node can offer: live sessions, stored sessions that an
     * import can resume, and agents peers advertise.
     *
     * Stored rows are the ones that make "import an agent from another workspace"
     * meaningful: each carries its own `cwd`, so resuming it works in that
     * workspace without moving a file.
     * @param {{ peers?: boolean }} [options] - `peers: false` skips the network.
     * @returns {Promise<object>} catalogue shaped by `lib/agents.mjs`.
     */
    async catalogueAgents(options = {}) {
        const nodeId = this.nodeId;
        const nodeName = this.identity?.name ?? '';
        const rows = [];
        // Archived sessions are hidden: a workspace in the archive is not something
        // a peer should be able to wake or import. The registry owns that flag.
        const archived = new Set();
        const registry = this.getWorkspaceRegistry?.();
        if (registry !== undefined && Array.isArray(registry.archivedSessionIds)) {
            for (const id of registry.archivedSessionIds)
                archived.add(id);
        }
        const live = new Map();
        for (const row of this.#liveSessions())
            if (row)
                live.set(row.id, row);
        // Read the stored headers first: a session that is live right now still has
        // its `cwd` on disk, and without it a resumed agent would report the
        // workspace it came from as unknown the moment it starts running.
        const headers = new Map();
        const persistence = this.sessionPersistence;
        if (persistence !== undefined && typeof persistence.list === 'function') {
            let stored = [];
            try {
                stored = await persistence.list();
            }
            catch (error) {
                this.log('cannot list stored sessions', error);
            }
            for (const snapshot of Array.isArray(stored) ? stored : []) {
                const id = typeof snapshot?.header?.id === 'string' ? snapshot.header.id : '';
                if (id === '')
                    continue;
                headers.set(id, snapshot.header);
            }
        }
        for (const [id, row] of live) {
            if (archived.has(id))
                continue;
            // Prefer the durable header; fall back to what this node itself recorded
            // when it created or resumed the agent.
            const known = this.known.get(id);
            const title = this.#titleOf({ nodeId, sessionId: id });
            rows.push(localRow({
                nodeId,
                nodeName,
                id,
                title,
                header: headers.get(id) ?? (known ? { cwd: known.cwd } : undefined),
                live: true,
                status: row.status,
                rooms: roomsFor(this.roomsDoc, nodeId, id).map((room) => room.id),
                imported: this.handles.has(id),
                name: known?.name,
            }));
        }
        for (const [id, header] of headers) {
            if (live.has(id))
                continue;
            if (archived.has(id))
                continue;
            const title = this.#titleOf({ nodeId, sessionId: id });
            rows.push(localRow({
                nodeId,
                nodeName,
                id,
                title,
                header,
                live: false,
                rooms: roomsFor(this.roomsDoc, nodeId, id).map((room) => room.id),
            }));
        }
        const peers = options.peers === false ? [] : await this.fetchPeerAgents();
        return catalogue({ nodeId, nodeName, local: rows, peers, dialled: this.dialled });
    }
    /**
     * Ask every visible peer which agents it hosts.
     *
     * A peer that is unreachable is normal (it may be shutting down, or on a
     * network this node cannot dial); the listing just leaves it out.
     * @returns {Promise<object[]>} normalized peer payloads.
     */
    async fetchPeerAgents() {
        const peers = this.#peerCandidates().filter((peer) => this.canTalkTo(peer.nodeId));
        const results = await Promise.allSettled(peers.slice(0, MAX_PEERS).map((peer) => fetchAgentsFromPeer({
            address: peer.address,
            port: peer.httpPort,
            secret: this.secretForPeer(peer.nodeId),
            fromNodeId: this.nodeId,
            fromName: this.identity?.name ?? '',
        }).then((answer) => ({ peer, answer }))));
        const out = [];
        for (const settled of results) {
            if (settled.status !== 'fulfilled') {
                this.log('a peer did not answer the agent listing', settled.reason);
                continue;
            }
            const { peer, answer } = settled.value;
            if (peer.source === 'static' && answer?.node?.nodeId !== peer.nodeId) {
                this.log('configured peer agent listing identity mismatch');
                continue;
            }
            const normalized = normalizePeerAgents(answer, peer.nodeId, peer.name);
            out.push(normalized);
        }
        return out;
    }
    /**
     * The model a freshly started agent should run on.
     *
     * Without this the system prompt template has no `{{model}}` value and every
     * turn fails instantly, which is a painful failure to diagnose across a LAN.
     * @returns {object | undefined} agent options, or undefined when unknown.
     */
    #agentOptions() {
        let selection;
        try {
            selection = this.agentDefaultModel?.currentSelection?.();
        }
        catch {
            selection = undefined;
        }
        const provider = typeof selection?.provider === 'string' ? selection.provider : '';
        const model = typeof selection?.model === 'string' ? selection.model : '';
        if (provider === '' || model === '')
            return undefined;
        const options = { provider, model };
        if (typeof selection?.reasoningEffort === 'string')
            options.reasoningEffort = selection.reasoningEffort;
        return options;
    }
    /**
     * Bring a stored session on this node (re)to life, whatever workspace it was
     * created in.
     *
     * This is the "import an agent from another workspace" operation: resuming
     * reattaches the existing session with its own `cwd`, so the agent works where
     * it always worked — nothing is copied or moved.
     * @param {object} request - which session to bring up.
     * @param {string} request.sessionId - stored session id, or a catalogue reference.
     * @param {string} [request.sessionName] - display name, unused by the runtime.
     * @returns {Promise<object>} the row of the now-live agent.
     */
    async importAgent(request = {}) {
        await this.#ready();
        const reference = String(request.sessionId ?? '').trim();
        if (reference === '')
            throw new TransportError('sessionId is required', 'BAD_REQUEST');
        const catalogueNow = await this.catalogueAgents({ peers: false });
        let row = resolveAgent(catalogueNow.agents, reference);
        if (row === undefined) {
            row = catalogueNow.agents.find((item) => item.id === reference);
        }
        if (row === undefined)
            throw new TransportError(`unknown agent "${reference}"`, 'UNKNOWN_AGENT');
        if (row.live) {
            // Idempotent: importing an agent that is already running is a no-op, not
            // an error, because the panel cannot know a peer just started it.
            return { agent: row, resumed: false, note: 'this agent is already live on this node' };
        }
        const agents = this.agents;
        if (!agents || typeof agents.resume !== 'function') {
            throw new TransportError('this Host cannot resume sessions', 'NOT_SUPPORTED');
        }
        let handle;
        try {
            const options = { resumeSessionId: row.id };
            const agentOptions = this.#agentOptions();
            if (agentOptions !== undefined)
                options.agentOptions = agentOptions;
            const composition = await this.#presetSetup();
            if (composition !== undefined)
                options.setup = composition.setup;
            handle = await agents.resume(options);
        }
        catch (error) {
            throw new TransportError(`cannot resume ${row.id}: ${errorText(error)}`, 'IMPORT_FAILED');
        }
        const id = typeof handle?.agent?.id === 'string' ? handle.agent.id : row.id;
        this.handles.set(id, handle);
        this.known.set(id, { cwd: row.cwd, name: row.name });
        this.log(`resumed ${id} from workspace ${row.workspace || '(unknown)'}`);
        const after = await this.catalogueAgents({ peers: false });
        return {
            agent: after.agents.find((item) => item.id === id) ?? row,
            resumed: true,
            note: `resumed in workspace ${row.workspace || row.cwd || '(unknown)'}`,
        };
    }
    /**
     * Resolve the preset and the Agent setup that actually mounts it.
     *
     * A preset id in `meta.agentPreset` only labels the session header; the tools
     * come from `presets.mount(agentCtx, id)` at Agent construction. Skipping the
     * mount yields an agent with no file tools and no mesh tools, which cannot so
     * much as answer the message that woke it.
     * @returns {Promise<{ presetId: string, setup: (agentCtx: object, agent: object) => Promise<void> } | undefined>}
     */
    async #presetSetup() {
        const presets = this.getAgentPresets?.() ?? this.agentPresets;
        if (presets === undefined || typeof presets.mount !== 'function') {
            this.log('no agent preset registry; a new agent gets host tools only');
            return undefined;
        }
        let presetId;
        try {
            presetId = (await presets.resolve()).id;
        }
        catch (error) {
            this.log('cannot resolve the default agent preset', error);
            return undefined;
        }
        if (typeof presetId !== 'string' || presetId === '')
            return undefined;
        this.log(`composing a new agent with preset ${presetId}`);
        return {
            presetId,
            // ponytail: resume re-mounts the node default, not the preset the session
            // recorded. Fine while every node runs one preset; read the session
            // projection if mixed presets ever land on one node.
            setup: async (agentCtx) => {
                await presets.mount(agentCtx, presetId);
                this.#mountMeshTools(agentCtx);
            },
        };
    }
    /**
     * Register the mesh tools on a freshly composed agent.
     *
     * The plugin registers its tools on the Host ctx, which a preset-composed
     * agent does not inherit. Without this an imported agent cannot call
     * `lan_mesh_send`, so it can never answer the message that woke it.
     * @param {object} agentCtx - the Agent's own context.
     */
    #mountMeshTools(agentCtx) {
        const tools = agentCtx?.get?.('tools');
        if (tools === undefined || typeof tools.register !== 'function') {
            this.log('the new agent has no tools service; mesh tools were not mounted');
            return;
        }
        const definitions = this.getToolDefinitions?.() ?? [];
        for (const definition of definitions) {
            try {
                tools.register(definition);
            }
            catch (error) {
                this.log(`cannot mount ${definition.name} on the new agent`, error);
            }
        }
        if (definitions.length > 0)
            this.log(`mounted ${definitions.length} mesh tools on the new agent`);
    }
    /**
     * Create a brand-new agent session in a given workspace directory.
     *
     * The directory is the whole point: a session's `cwd` is fixed at creation and
     * later moves are a Harness concern, so starting one in the other workspace is
     * how you get an agent that belongs there.
     * @param {object} request - where to create it.
     * @param {string} request.cwd - absolute workspace directory.
     * @param {string} [request.sessionName] - display name for the catalogue row.
     * @returns {Promise<object>} the new row.
     */
    async createAgentIn(request = {}) {
        await this.#ready();
        const cwd = String(request.cwd ?? '').trim();
        if (cwd === '')
            throw new TransportError('cwd is required', 'BAD_REQUEST');
        if (!isAbsolute(cwd))
            throw new TransportError(`cwd must be an absolute path: ${cwd}`, 'BAD_REQUEST');
        // A session's cwd is fixed at creation and never validated again, so a
        // missing directory turns into a failing turn much later, far from the
        // call that caused it. Make the directory real here instead.
        try {
            if (!statSync(cwd).isDirectory())
                throw new Error('not a directory');
        }
        catch (error) {
            try {
                mkdirSync(cwd, { recursive: true });
            }
            catch (made) {
                throw new TransportError(`cannot use ${cwd} as a workspace: ${errorText(made)}`, 'BAD_REQUEST');
            }
        }
        const agents = this.agents;
        if (!agents || typeof agents.create !== 'function') {
            throw new TransportError('this Host cannot create agents', 'NOT_SUPPORTED');
        }
        const sessionId = `session-${randomUUID()}`;
        const composition = await this.#presetSetup();
        const meta = composition === undefined ? { cwd } : { cwd, agentPreset: composition.presetId };
        let handle;
        try {
            const options = { sessionId, meta };
            const agentOptions = this.#agentOptions();
            if (agentOptions !== undefined)
                options.agentOptions = agentOptions;
            if (composition !== undefined)
                options.setup = composition.setup;
            handle = await agents.create(options);
        }
        catch (error) {
            throw new TransportError(`cannot create an agent in ${cwd}: ${errorText(error)}`, 'CREATE_FAILED');
        }
        const id = typeof handle?.agent?.id === 'string' ? handle.agent.id : sessionId;
        this.handles.set(id, handle);
        const name = cleanName(request.sessionName, '');
        this.known.set(id, { cwd, name });
        const title = await this.#nameSession(handle?.agent, request.title);
        const row = localRow({
            nodeId: this.nodeId,
            nodeName: this.identity?.name ?? '',
            id,
            header: { cwd },
            live: true,
            rooms: [],
            imported: true,
            name,
            title,
        });
        return { agent: row, note: `created in ${cwd}` };
    }
    /**
     * Give a freshly created session its title, so it has a readable name.
     *
     * `rename` is the same call the title box in the conversation header makes: it
     * appends `session/title` and supersedes automatic generation. Failing to name
     * a session is not a reason to fail its creation — it will just fall back to
     * its own generated title.
     * @param {object} agent - the created agent, if the Host returned one.
     * @param {unknown} title - requested title.
     * @returns {Promise<string>} the title that will be shown, `''` when none.
     */
    async #nameSession(agent, title) {
        const wanted = cleanName(title, '');
        if (wanted === '')
            return '';
        const service = this.getSessionTitle?.();
        const session = agent?.session;
        if (service === undefined || session === undefined || typeof service.rename !== 'function') {
            this.log('no session title service; the new agent keeps its generated title');
            return '';
        }
        try {
            const snapshot = service.rename(session, wanted);
            return typeof snapshot === 'string' ? snapshot : wanted;
        }
        catch (error) {
            this.log(`cannot title the new session "${wanted}"`, error);
            return '';
        }
    }
    /**
     * Address one agent on a peer node and give it its first instruction.
     *
     * The mesh has no stream and no return value: a dial is an asynchronous
     * request, and the answer arrives as an ordinary mesh message. The prompt says
     * so, otherwise the remote model has no way to know it should reply.
     * @param {object} request - who to dial and what to say.
     * @param {string} request.target - `<nodeId>/<sessionId>`, or a catalogue reference.
     * @param {string} request.text - first instruction.
     * @param {string} [request.topic] - short label for the message.
     * @returns {Promise<object>} the dialled row plus the delivery report.
     */
    async dialAgent(request = {}) {
        await this.#ready();
        const target = String(request.target ?? '').trim();
        const text = String(request.text ?? '').trim();
        if (target === '')
            throw new TransportError('target is required', 'BAD_REQUEST');
        if (text === '')
            throw new TransportError('text is required', 'BAD_TEXT');
        const rows = (await this.catalogueAgents()).remote;
        const address = splitAddress(target);
        const row = address === undefined
            ? resolveAgent(rows, target)
            : rows.find((item) => item.nodeId === address.nodeId && item.id === address.sessionId);
        if (row === undefined) {
            throw new TransportError(`unknown remote agent "${target}"`, 'UNKNOWN_AGENT');
        }
        const from = this.identity?.name || this.nodeId;
        const prompt = [
            `来自局域网节点 ${from}（${this.nodeId}）的协作请求：`,
            '',
            text,
            '',
            `完成后请用 lan_mesh_send 回信，target 写 "${this.nodeId}"。`,
        ].join('\n');
        const report = await this.send({
            target: agentAddress(row.nodeId, row.id),
            text: prompt,
            topic: String(request.topic ?? '').trim(),
            kind: 'note',
        });
        const delivered = (report.delivered ?? []).some((item) => item.ok === true);
        if (delivered)
            this.dialled.add(agentAddress(row.nodeId, row.id));
        return { agent: { ...row, dialled: delivered }, delivery: report };
    }
    /**
     * Forget a remote agent dialled from this node.
     * @param {string} target - `<nodeId>/<sessionId>`.
     * @returns {{ removed: boolean }}
     */
    undialAgent(target) {
        const address = splitAddress(target);
        if (address === undefined)
            return { removed: false };
        return { removed: this.dialled.delete(agentAddress(address.nodeId, address.sessionId)) };
    }
    /**
     * Live agents on this node as `{ id, status }` rows.
     * @returns {{ id: string, status: string }[]}
     */
    #liveSessions() {
        const agents = this.agents;
        if (!agents || typeof agents.list !== 'function')
            return [];
        let list;
        try {
            list = agents.list();
        }
        catch (error) {
            this.log('cannot list agent sessions', error);
            return [];
        }
        return (Array.isArray(list) ? list : [])
            .map((agent) => {
            const id = typeof agent?.id === 'string' ? agent.id : '';
            if (id === '')
                return undefined;
            const status = typeof agent?.status === 'string' ? agent.status : '';
            return { id, status };
        })
            .filter((row) => row !== undefined);
    }
    // ---------------------------------------------------------------- rooms ----
    /**
     * Rooms one session belongs to, as that session's role colours them.
     *
     * Pass `{ all: true }` to see every room this node knows about instead — that
     * is how a session discovers a project a peer created and joins it.
     * @param {{ sessionId?: string, all?: boolean }} [request] - which session is looking.
     * @returns {object[]}
     */
    listRooms(request = {}) {
        const sessionId = typeof request?.sessionId === 'string' ? request.sessionId.trim() : '';
        if (request?.all === true)
            return this.#roomRows(allRooms(this.roomsDoc, this.nodeId, sessionId)).filter((row) => !archived(row));
        if (sessionId === '')
            return [];
        return this.#roomRows(roomsFor(this.roomsDoc, this.nodeId, sessionId)).filter((row) => !archived(row));
    }
    /**
     * Give room rows live member flags.
     *
     * `lib/rooms.mjs` stays free of runtime lookups, so the reachability of every
     * member is added here, where the agent table and the peer table are visible.
     * @param {object[]} rows - room rows from `rooms.mjs`.
     * @returns {object[]}
     */
    #roomRows(rows, agents) {
        const peers = new Set(this.peers().map((peer) => peer.nodeId));
        const decorate = (member) => ({
            ...member,
            ...(member.nodeId === this.nodeId && agents?.has(member.sessionId)
                ? { agentId: agents.get(member.sessionId) } : {}),
            // The rail lists members by name; the title and the local nickname are what
            // tell two sessions on one machine apart, so they travel with the row.
            name: this.#displayName(member),
            title: this.#titleOf(member),
            live: this.#isLive(member, peers),
        });
        return rows.map((row) => ({
            ...row,
            members: row.members.map((member) => decorate(member)),
            // Task assignees come from the same projection, so they need the same flag;
            // one schema covers both lists and neither may omit it.
            tasks: row.tasks.map((task) => ({
                ...task,
                assignee: decorate(task.assignee),
                assigner: decorate(task.assigner),
            })),
        }));
    }
    /**
     * Whether a member is reachable from this node right now.
     *
     * A remote member is judged by its node, not its session: asking a peer about
     * every session on every snapshot would cost a round trip per row.
     * @param {object} member - room member.
     * @param {Set<string>} peers - node ids seen by discovery.
     * @returns {boolean}
     */
    #isLive(member, peers) {
        if (member.nodeId !== this.nodeId)
            return peers.has(member.nodeId);
        if (member.sessionId === HUMAN_SESSION_ID)
            return true;
        return this.#liveAgentId(member.sessionId) !== '';
    }
    /**
     * The name a member is shown as on this node.
     *
     * The person's own nickname wins for the human member, because the stored
     * member record was written when they joined and does not follow later edits.
     * @param {object} member - room member.
     * @returns {string}
     */
    #displayName(member) {
        if (member.sessionId === HUMAN_SESSION_ID && member.nodeId === this.nodeId) {
            const chosen = this.nicknames?.self ?? '';
            if (chosen !== '')
                return chosen;
        }
        return typeof member.name === 'string' ? member.name : '';
    }
    /**
     * Whether a mention token names one of this session's labels.
     *
     * People type `@Beta` for a session called "Beta rollout", so a token matches
     * when it is the whole label, its first word, or any later word — but not when
     * it merely shares a prefix ("@Bet" must not pull in "Beta").
     * @param {string} mention - lower-cased token after `@`.
     * @param {Set<string>} labels - lower-cased names this session answers to.
     * @returns {boolean}
     */
    static #namedBy(mention, labels) {
        if (labels.has(mention))
            return true;
        for (const label of labels) {
            if (label.split(/\s+/).includes(mention))
                return true;
            if (label.startsWith(`${mention} `))
                return true;
        }
        return false;
    }
    /**
     * Unread room messages per room, counting only what this session must look at.
     *
     * Human badges follow inbox notification settings. Agent badges count only
     * directed messages and assignments for that session.
     * @param {string} [sessionId] - which member is looking; all rooms when empty.
     * @returns {Record<string, number>}
     */
    #unreadByRoom(sessionId = '') {
        const labels = this.#labelsOf(sessionId) ?? new Set();
        const address = this.#roomCallerKey(sessionId);
        const out = {};
        for (const item of sessionId === HUMAN_SESSION_ID ? this.#humanMessages() : this.messages) {
            if (typeof item.room !== 'string' || item.room === '')
                continue;
            if (sessionId === HUMAN_SESSION_ID) {
                if (item.read || this.#ownHumanMessage(item) || !this.#humanRoomReminder(item))
                    continue;
            }
            else if (!this.#waitsOn(item, labels, address, sessionId))
                continue;
            out[item.room] = (out[item.room] ?? 0) + 1;
        }
        return out;
    }
    /** Resolve the caller's Room identity only through a unique live prefix. */
    #roomCallerKey(sessionId) {
        const id = typeof sessionId === 'string' ? sessionId.trim() : '';
        if (id === '')
            return '';
        if (id.length < 64)
            return memberKey(this.nodeId, id);
        const storedId = id.slice(0, 64);
        const liveId = this.#liveAgentId(storedId);
        // A full Host id may claim its bounded Room identity only when that
        // stored prefix uniquely resolves back to this caller.
        if (id.length > 64 && liveId !== id)
            return '';
        if (liveId === '') {
            try {
                if (this.agents
                    ?.list?.()
                    .some((agent) => typeof agent.id === 'string' && agent.id.startsWith(storedId)))
                    return '';
            }
            catch {
                return '';
            }
        }
        return memberKey(this.nodeId, storedId);
    }
    /**
     * Everything a peer or the person could call this session, lower-cased.
     *
     * A mention arrives as whatever the sender typed, so the match has to be made
     * against every name this session answers to: its nickname, its title, its
     * member name and its raw id.
     * @param {string} [sessionId] - session to name; always allowed for the human.
     * @returns {Set<string> | undefined} `undefined` when there is nothing to match.
     */
    #labelsOf(sessionId) {
        const id = typeof sessionId === 'string' ? sessionId.trim() : '';
        if (id === '')
            return undefined;
        const labels = new Set([id.toLowerCase()]);
        const key = this.#roomCallerKey(id);
        // The person's own name lives in `self`, not in `members`: nobody nicknames
        // themselves through the member list. Without this, an agent answering
        // "@老板 …" lands on the node and never reaches the person's attention list.
        if (id === HUMAN_SESSION_ID) {
            const self = this.nicknames?.self;
            if (typeof self === 'string' && self !== '')
                labels.add(self.toLowerCase());
            const nodeName = this.identity?.name;
            if (typeof nodeName === 'string' && nodeName !== '')
                labels.add(nodeName.toLowerCase());
        }
        const nick = this.nicknames?.members?.[key];
        if (typeof nick === 'string' && nick !== '')
            labels.add(nick.toLowerCase());
        const title = this.#titleOf({ nodeId: this.nodeId, sessionId: id });
        if (title !== '')
            labels.add(title.toLowerCase());
        for (const room of Object.values(this.roomsDoc.rooms)) {
            const member = room.members?.find((item) => item.key === key);
            if (member === undefined)
                continue;
            if (typeof member.name === 'string' && member.name !== '')
                labels.add(member.name.toLowerCase());
        }
        return labels;
    }
    /**
     * One room plus the recent conversation held on this node.
     * @param {{ room?: string, sessionId?: string }} request - room handle and viewer.
     * @returns {{ room: object, messages: object[], mine: object[], viewer: object }}
     */
    async roomHistory(request = {}) {
        if (request.via !== 'panel' || request.sessionId !== HUMAN_SESSION_ID)
            throw new TransportError('history requires the owner human panel', 'FORBIDDEN');
        const authorize = () => {
            const room = this.#roomOrThrow(request.room), key = memberKey(this.nodeId, HUMAN_SESSION_ID);
            const eligible = archived(room)
                ? room.participants?.[key] === true
                : room.members.some((member) => member.key === key);
            if (!eligible)
                throw new TransportError('human must be an eligible room member', 'FORBIDDEN');
            return room;
        };
        const room = authorize();
        const page = await readRoomHistory({
            port: this.config.port,
            room: room.id,
            cursor: request.cursor,
            before: request.before,
            limit: request.limit,
        });
        authorize();
        return {
            messages: page.records.map((record) => this.#record(record.envelope, record.receivedAt, record.read === true)),
            cursor: page.cursor,
            scope: 'local',
        };
    }
    roomDetail(request = {}) {
        const room = this.#roomOrThrow(request?.room);
        if (archived(room) &&
            !(request.sessionId === HUMAN_SESSION_ID &&
                room.participants?.[memberKey(this.nodeId, HUMAN_SESSION_ID)] === true))
            throw new TransportError('archived history is only available to participating humans', 'FORBIDDEN');
        const messages = this.messages
            .filter((item) => item.room === room.id)
            .map((item) => ({ ...item, read: this.#readBy(item, request.sessionId) }));
        const sessionId = typeof request?.sessionId === 'string' ? request.sessionId.trim() : '';
        const key = this.#roomCallerKey(sessionId);
        const caller = key === '' ? undefined : room.members.find((member) => member.key === key);
        // Opening a room is reading it: clearing the badge here is what makes the
        // left-hand counter mean "messages I have not looked at" rather than "total".
        if (request.markRead !== false && key !== '' && caller !== undefined)
            this.markRoomRead(room.id, sessionId, request.recentOnly === true);
        return {
            room: this.#roomView(room),
            messages,
            ...(this.team && caller && sessionId === HUMAN_SESSION_ID
                ? {
                    projects: roomBoard(this.team.store.read(), room, key),
                    projectTasks: true,
                    autoPlan: this.config.teamPlanScheduling === true,
                    // The composer states the difference between an ordinary room task and a
                    // Team project from facts, never from a guess about what the user meant.
                    projectMode: {
                        teamEnabled: true,
                        localLeader: room.leader?.key === key,
                        paused: this.team.store.read().teams[room.id]?.paused === true,
                        autoPlan: this.config.teamPlanScheduling === true,
                        localWorker: this.config.teamLocalWorker === true,
                        boardFromLeader: room.leader?.key !== key,
                    },
                }
                : {}),
            mine: key === '' ? [] : tasksFor(this.roomsDoc, room.id, key),
            viewer: {
                sessionId,
                isMember: caller !== undefined,
                isLeader: key !== '' && room.leader !== undefined && room.leader.key === key,
                role: caller?.role ?? '',
            },
        };
    }
    /**
     * A human viewing a room reads all its messages; Agents acknowledge attention items.
     *
     * Other rooms and direct messages are never acknowledged by viewing this room.
     * @param {string} roomId - room whose messages were looked at.
     * @param {string} [sessionId] - viewer; without it every room message flips.
     * @returns {number} how many records flipped to read.
     */
    markRoomRead(roomId, sessionId = '', recentOnly = false) {
        const id = typeof sessionId === 'string' ? sessionId.trim() : '';
        const labels = this.#labelsOf(id) ?? new Set();
        const address = this.#roomCallerKey(id);
        const seen = [];
        for (const item of id === HUMAN_SESSION_ID && !recentOnly ? this.#humanMessages() : this.messages) {
            if (item.room !== roomId || this.#readBy(item, id))
                continue;
            // No viewer given: the caller just wants the room swept clean.
            // The human sees the entire open room, including ordinary Agent replies.
            // Agent viewers retain their attention-only acknowledgement semantics.
            if (id !== '' && id !== HUMAN_SESSION_ID && !this.#waitsOn(item, labels, address, id))
                continue;
            seen.push(item);
        }
        // Reading a room flips the records themselves, which is what the inbox
        // badge counts; there is no separate counter to adjust. The flip stays
        // synchronous for every caller, but the rewrite is queued and reversible
        // so a failed write cannot leave an unread record claimed as read.
        if (id && id !== HUMAN_SESSION_ID)
            return this.#ackAgent(id, seen);
        return this.#markReadQueued(seen);
    }
    /**
     * Rewrite the inbox log so read flags survive a restart.
     * @returns {Promise<void>}
     */
    async #saveInbox(pendingRead = new Set()) {
        const rows = [...new Set([...this.messages, ...pendingRead])];
        await rewriteInbox(rows.map((item) => ({
            envelope: {
                id: item.id,
                from: item.from,
                to: item.to,
                kind: item.kind,
                topic: item.topic,
                room: item.room,
                text: item.text,
                ...(item.contextPacket ? { contextPacket: item.contextPacket, roomContextVersion: 1 } : {}),
                sentAt: item.receivedAt,
                // The rewrite is a full replace, so anything not copied here is lost
                // from the log. Immutable attachment refs MUST be copied back: a
                // mark-as-read rewrite or a restart must never silently strip them.
                ...(item.file === undefined ? {} : { file: item.file }),
                ...(item.attachments === undefined ? {} : { attachments: item.attachments }),
                ...(item.structuredMentions === undefined ? {} : { mentions: item.structuredMentions }),
                ...(item.skillRefs === undefined ? {} : { skillRefs: item.skillRefs }),
            },
            receivedAt: item.receivedAt,
            read: item.read === true || pendingRead.has(item),
            ...(!this.#legacyReads.has(item) && (item.read || pendingRead.has(item)) ? { humanOnly: true } : {}),
        })), { port: this.config.port, preserveUnlisted: true });
    }
    /**
     * Create a room and become its leader.
     * @param {object} request - room definition plus the creating session.
     * @param {string} request.name - room name, also the join handle for humans.
     * @param {string} [request.topic] - what the project is about.
     * @param {string} request.sessionId - creating session.
     * @param {string} [request.sessionName] - display name for that session.
     * @returns {Promise<{ room: object, forward: { nodeIds: string[] } }>}
     */
    async createRoom(request = {}) {
        await this.#ready();
        const leader = this.#selfMember(request.sessionId, request.sessionName);
        let created;
        try {
            created = createRoomInState(this.roomsDoc, { name: request.name, topic: request.topic, leader }, randomUUID);
        }
        catch (error) {
            throw new TransportError(String(error?.message ?? error), 'BAD_REQUEST');
        }
        await this.#saveRooms();
        const sync = await this.syncRooms();
        const room = this.roomsDoc.rooms[created.id] ?? created;
        return {
            room: this.#roomView(room),
            forward: { nodeIds: sync.pushed.filter((row) => row.ok).map((row) => row.nodeId) },
        };
    }
    /**
     * Add the calling session to an existing room.
     * @param {{ room?: string, sessionId?: string, sessionName?: string }} request - room handle and joiner.
     * @returns {Promise<{ room: object, added: boolean }>}
     */
    async joinRoom(request = {}) {
        await this.#ready();
        const member = this.#selfMember(request.sessionId, request.sessionName);
        const target = this.#roomOrThrow(request.room);
        this.#assertRoomWritable(target);
        let result;
        try {
            result = joinRoomInState(this.roomsDoc, target.id, member);
        }
        catch (error) {
            throw new TransportError(String(error?.message ?? error), 'BAD_REQUEST');
        }
        if (result.added)
            await this.#saveRooms();
        await this.syncRooms();
        // A member that joins after an attachment was committed has no ref of its
        // own: rooms.json carries no attachment data. Ask the Leader for the bounded
        // committed manifest in the background — joining must not wait on it, and it
        // never wakes an agent (it only makes history visible/readable on demand).
        if (result.added && this.config.autoBackfillAttachments !== false) {
            this.backfillRoomAttachments(target.id, member.sessionId).catch((error) => this.log('attachment history backfill failed', error));
        }
        const room = this.roomsDoc.rooms[target.id] ?? result.room;
        return { room: this.#roomView(room), added: result.added };
    }
    /**
     * Pull a local agent session into a room.
     *
     * The room leader keeps its original ability, and any human member of the
     * room may now invite one of this node's own sessions too.
     *
     * Which authority applies is decided by *which surface called*, never by a
     * string in the payload. The panel route is registered on the owner-only
     * connection channel (a non-owner principal is rejected with 403 before the
     * handler runs), so an invocation arriving from there is the local person by
     * construction; `via: 'panel'` says so and the human identity is derived from
     * that fact. Every other invocation is an agent session, identified by the id
     * its own tool execution supplies, and may only use the original leader path
     * — an agent passing `sessionId: 'human'` is still just that agent, so a
     * self-declared human is no longer sufficient to invite.
     *
     * Everything else the decision rests on is derived server-side too: the
     * caller's membership comes from the replicated room document, and the invited
     * session from the real local agent catalogue. A client-supplied
     * `memberNodeId`, human claim, role, or name is never trusted.
     *
     * A member can only invite a session hosted on this node (live or a stored
     * session that an import could resume): a peer's membership belongs to the
     * peer, so this node can never manufacture it. Inviting a session never grants
     * it Team execution rights.
     * @param {{ room?: string, sessionId?: string, memberSessionId?: string, via?: 'panel'|'agent' }} request - room, calling surface, optional caller hint, and the session to add.
     * @returns {Promise<{ room: object, added: boolean }>}
     */
    async addRoomMember(request = {}) {
        await this.#ready();
        this.#assertRoomWritable(this.#roomOrThrow(request.room));
        // `panel` is the owner-authenticated browser surface; anything else is an
        // agent session speaking for itself. The caller id is only ever a lookup
        // hint outside the panel, where it cannot widen authority.
        const viaPanel = request.via === 'panel';
        const self = this.#selfMember(viaPanel ? HUMAN_SESSION_ID : request.sessionId);
        const target = this.#roomOrThrow(request.room);
        const callerIsMember = (target.members ?? []).some((member) => member.key === self.key);
        const isLeader = target.leader !== undefined && target.leader.key === self.key;
        // Two ways in, and only two: the original leader path (an agent leader is a
        // real leader here — the tool layer creates rooms with an agent session id)
        // or a human member reaching this node through the panel. No other
        // management boundary (kick/rename/assign/role) is touched here.
        if (!isLeader && !(viaPanel && callerIsMember)) {
            throw new TransportError('only the room leader or a human room member can add members', 'NOT_LEADER');
        }
        const memberSessionId = String(request.memberSessionId ?? '').trim();
        if (memberSessionId === '' || memberSessionId === HUMAN_SESSION_ID) {
            throw new TransportError('a local agent session is required', 'BAD_REQUEST');
        }
        // Ignore any client-declared node/identity. The invited session must be a
        // real session this node can reach: either a live agent or a stored session
        // header. `catalogueAgents({ peers: false })` is the same authoritative local
        // listing the panel and the Team bootstrap use.
        const claimedNodeId = String(request.memberNodeId ?? '').trim();
        if (claimedNodeId !== '' && claimedNodeId !== this.nodeId) {
            throw new TransportError('can only add a session hosted on this node', 'BAD_REQUEST');
        }
        const catalogueNow = await this.catalogueAgents({ peers: false });
        const rows = Array.isArray(catalogueNow.agents) ? catalogueNow.agents : [];
        const local = rows.find((row) => row.nodeId === this.nodeId && row.id === memberSessionId);
        if (local === undefined) {
            throw new TransportError('the session does not exist on this node or is not accessible', 'BAD_REQUEST');
        }
        // A stored session id can be longer than the Room member-key limit; the room
        // layer normalizes it to its bounded prefix, so resolve that same id. Two
        // sessions that share that prefix would collapse into one member key, and a
        // member key is an identity — refuse instead of guessing (the same rule
        // `#liveAgentId` applies when resolving a caller).
        const boundedId = memberSessionId.slice(0, 64);
        const crowded = rows.some((row) => row.nodeId === this.nodeId && row.id !== memberSessionId && row.id.slice(0, 64) === boundedId);
        if (crowded) {
            throw new TransportError('this session id is ambiguous on this node; refusing to guess', 'AMBIGUOUS_ROOM');
        }
        const known = this.#titleOf({ nodeId: this.nodeId, sessionId: boundedId });
        const member = { nodeId: this.nodeId, sessionId: boundedId, name: known };
        let result;
        try {
            result = addRoomMemberInState(this.roomsDoc, target.id, member);
        }
        catch (error) {
            throw new TransportError(String(error?.message ?? error), 'BAD_REQUEST');
        }
        if (result.added)
            await this.#saveRooms();
        await this.syncRooms();
        const room = this.roomsDoc.rooms[target.id] ?? result.room;
        return { room: this.#roomView(room), added: result.added };
    }
    /**
     * Remove the calling session from a room. The leader cannot leave its own room.
     * @param {{ room?: string, sessionId?: string }} request - room handle and leaver.
     * @returns {Promise<{ removed: boolean, room: object }>}
     */
    async leaveRoom(request = {}) {
        await this.#ready();
        const self = this.#selfMember(request.sessionId);
        const target = this.#roomOrThrow(request.room);
        let removed;
        try {
            removed = leaveRoomInState(this.roomsDoc, target.id, self.key);
        }
        catch (error) {
            throw new TransportError(String(error?.message ?? error), 'NOT_LEADER');
        }
        if (removed)
            await this.#saveRooms();
        await this.syncRooms();
        const room = this.roomsDoc.rooms[target.id] ?? target;
        return { removed, room: this.#roomView(room) };
    }
    /**
     * The room leader kicks one member out. Its tombstone keeps the member out
     * across peer merges, exactly like a self-leave.
     * @param {{ room?: string, sessionId?: string, member?: string }} request - room, caller, and the member to remove.
     * @returns {Promise<{ removed: boolean, room: object }>}
     */
    async removeMember(request = {}) {
        await this.#ready();
        const self = this.#selfMember(request.sessionId);
        const target = this.#roomOrThrow(request.room);
        const reference = String(request.member ?? '').trim();
        if (reference === '')
            throw new TransportError('member is required', 'BAD_REQUEST');
        // A raw room member key or a bare session id are both fine: resolve the
        // key the same way setNickname does, so the panel never has to reconstruct it.
        let key = reference.includes('/') ? reference : '';
        if (key === '') {
            const hit = (target.members ?? []).find((member) => member.sessionId === reference ||
                member.key === reference ||
                (member.name ?? '').toLowerCase() === reference.toLowerCase() ||
                this.#titleOf(member).toLowerCase() === reference.toLowerCase());
            if (hit === undefined)
                throw new TransportError(`cannot resolve the member "${reference}"`, 'UNKNOWN_AGENT');
            key = hit.key;
        }
        let removed;
        try {
            removed = removeMemberInState(this.roomsDoc, target.id, key, self.key);
        }
        catch (error) {
            throw new TransportError(String(error?.message ?? error), error?.code === 'NOT_LEADER' ? 'NOT_LEADER' : 'BAD_REQUEST');
        }
        if (removed)
            await this.#saveRooms();
        await this.syncRooms();
        const room = this.roomsDoc.rooms[target.id] ?? target;
        return { removed, room: this.#roomView(room) };
    }
    /**
     * Workspaces this node knows about, for the "new agent here" picker.
     *
     * A session's `cwd` is fixed at creation, so choosing an existing workspace is
     * the difference between an agent that belongs to a project and one that has to
     * be re-homed later.
     * @returns {{ id: string, path: string, title: string, sessions: number }[]}
     */
    workspaces() {
        const registry = this.getWorkspaceRegistry?.();
        if (registry === undefined || typeof registry.list !== 'function')
            return [];
        let rows;
        try {
            rows = registry.list();
        }
        catch (error) {
            this.log('cannot list workspaces', error);
            return [];
        }
        const out = [];
        for (const row of Array.isArray(rows) ? rows : []) {
            const path = typeof row?.path === 'string' ? row.path.trim() : '';
            if (path === '')
                continue;
            const title = typeof row?.title === 'string' && row.title.trim() !== '' ? row.title.trim() : workspaceLabel(path);
            out.push({
                id: typeof row?.id === 'string' ? row.id : path,
                path,
                title,
                sessions: Array.isArray(row?.sessionIds) ? row.sessionIds.length : 0,
            });
        }
        return out;
    }
    /**
     * Rename one member or set this node's human identity.
     *
     * A member nickname remains a local preference. The human self-name is also
     * copied into this node's room memberships and synchronized, because it is the
     * identity other participants should see in member lists and new messages.
     * @param {{ member?: string, name?: string, self?: boolean }} request - who to rename.
     * @returns {Promise<{ nicknames: object }>}
     */
    async setNickname(request = {}) {
        await this.#ready();
        const name = String(request.name ?? '').trim();
        const next = { self: this.nicknames.self, members: { ...this.nicknames.members } };
        if (request.self === true) {
            next.self = cleanName(name, '');
        }
        else {
            const reference = String(request.member ?? '').trim();
            if (reference === '')
                throw new TransportError('member is required', 'BAD_REQUEST');
            // Accept a raw key, a session id, a title or a nickname: the panel should
            // not have to reconstruct the key format to rename someone.
            let key = reference.includes('/') ? reference : '';
            if (key === '') {
                for (const room of Object.values(this.roomsDoc.rooms)) {
                    const hit = (room.members ?? []).find((member) => member.sessionId === reference ||
                        member.key === reference ||
                        (member.name ?? '').toLowerCase() === reference.toLowerCase() ||
                        this.#titleOf(member).toLowerCase() === reference.toLowerCase());
                    if (hit !== undefined) {
                        key = hit.key;
                        break;
                    }
                }
            }
            if (key === '')
                throw new TransportError(`cannot resolve the member "${reference}"`, 'UNKNOWN_AGENT');
            if (name === '')
                delete next.members[key];
            else
                next.members[key] = cleanName(name, '');
        }
        this.nicknames = next;
        await saveNicknames(next, { port: this.config.port });
        if (request.self === true) {
            this.discovery?.announceIdentity();
            const at = new Date().toISOString();
            const key = memberKey(this.nodeId, HUMAN_SESSION_ID);
            let roomsChanged = false;
            for (const room of Object.values(this.roomsDoc.rooms ?? {})) {
                let roomChanged = false;
                const display = next.self || this.identity?.name || HUMAN_SESSION_ID;
                const update = (member) => {
                    if (member?.key !== key)
                        return;
                    member.name = display;
                    member.nameUpdatedAt = at;
                    roomChanged = true;
                    roomsChanged = true;
                };
                update(room.leader);
                for (const member of room.members ?? [])
                    update(member);
                if (roomChanged)
                    room.updatedAt = at;
            }
            if (roomsChanged) {
                await this.#saveRooms();
                await this.syncRooms();
            }
        }
        return { nicknames: { self: next.self, members: { ...next.members } } };
    }
    /**
     * Rename a room, or rewrite what the project is about. Leader only.
     *
     * The name doubles as the human join handle, so renaming is an edit every peer
     * must converge on: it bumps `updatedAt`, which `mergeStates()` uses to decide
     * whose title wins.
     * @param {{ room?: string, sessionId?: string, name?: string, topic?: string }} request - edit request.
     * @returns {Promise<{ room: object }>}
     */
    async renameRoom(request = {}) {
        await this.#ready();
        const self = this.#selfMember(request.sessionId);
        const target = this.#roomOrThrow(request.room);
        this.#assertRoomWritable(target);
        if (target.leader === undefined || target.leader.key !== self.key) {
            throw new TransportError('only the room leader can rename it', 'NOT_LEADER');
        }
        const patch = {};
        if (typeof request.name === 'string')
            patch.name = request.name;
        if (typeof request.topic === 'string')
            patch.topic = request.topic;
        if (Object.keys(patch).length === 0) {
            throw new TransportError('name or topic is required', 'BAD_REQUEST');
        }
        let renamed;
        try {
            renamed = renameRoomInState(this.roomsDoc, target.id, patch);
        }
        catch (error) {
            throw new TransportError(String(error?.message ?? error), 'BAD_REQUEST');
        }
        await this.#saveRooms();
        await this.syncRooms();
        return { room: this.#roomView(this.roomsDoc.rooms[target.id] ?? renamed) };
    }
    /**
     * Assign a task to a room member. Only the room leader may do this.
     * @param {object} request - task definition plus the assigning session.
     * @param {string} request.room - room handle.
     * @param {string} request.sessionId - assigning session.
     * @param {string} request.assignee - member key, session id, member name or node name.
     * @param {string} request.title - one-line task title.
     * @param {string} [request.detail] - what to do, in full.
     * @returns {Promise<{ task: object, delivered: object[] }>}
     */
    async assignTask(request = {}) {
        await this.#ready();
        const self = this.#selfMember(request.sessionId);
        const target = this.#roomOrThrow(request.room);
        this.#assertRoomWritable(target);
        const assigner = target.members.find((member) => member.key === self.key);
        if (assigner === undefined) {
            throw new TransportError(`session ${self.sessionId} is not a member of room ${target.name}`, 'BAD_REQUEST');
        }
        if (target.leader === undefined || target.leader.key !== self.key) {
            throw new TransportError('only the room leader can assign tasks', 'NOT_LEADER');
        }
        const assignee = resolveMember(target, { selfNodeId: this.nodeId, nameOf: (nodeId) => this.#nameOf(nodeId) }, String(request.assignee ?? ''));
        if (assignee === undefined) {
            throw new TransportError(`cannot resolve the assignee "${String(request.assignee ?? '')}" in room ${target.name}`, 'BAD_REQUEST');
        }
        if (request.teamDispatch === true &&
            this.config.teamEnabled &&
            assignee.nodeId !== this.nodeId &&
            assignee.sessionId !== HUMAN_SESSION_ID) {
            if (!this.team?.store.read().teams[target.id]) {
                await this.teamCreate({ roomId: target.id, sessionId: self.sessionId });
            }
            const execution = await this.teamDispatch({
                roomId: target.id,
                sessionId: self.sessionId,
                workerKey: assignee.key,
                title: String(request.title ?? '').trim(),
                detail: request.detail,
                contextSelection: request.contextSelection,
            }, true);
            return { execution };
        }
        const contextPacket = await this.buildRoomContextPacket({ ...request, room: target.id });
        let created;
        try {
            created = assignRoomTask(this.roomsDoc, target.id, { title: request.title, detail: request.detail, assignee, assigner }, randomUUID);
        }
        catch (error) {
            throw new TransportError(String(error?.message ?? error), 'BAD_REQUEST');
        }
        await this.#saveRooms();
        if (contextPacket)
            contextPacket.taskId = created.id;
        const delivered = await this.#deliverTask(target, assignee, created, contextPacket);
        await this.syncRooms();
        const room = this.roomsDoc.rooms[target.id] ?? target;
        const task = room.tasks.find((item) => item.id === created.id) ?? created;
        return { room: this.#roomView(room), task: taskView(task), delivered };
    }
    /**
     * Move one task to a new status. The leader or the task's own assignee may do it.
     * @param {object} request - status change plus the acting session.
     * @param {string} request.room - room handle.
     * @param {string} request.sessionId - acting session.
     * @param {string} request.task - task id or exact title.
     * @param {string} request.status - one of `open|doing|blocked|done`.
     * @param {string} [request.note] - progress line appended to the detail.
     * @returns {Promise<{ task: object }>}
     */
    async setTaskStatus(request = {}) {
        await this.#ready();
        const self = this.#selfMember(request.sessionId);
        const target = this.#roomOrThrow(request.room);
        const caller = target.members.find((member) => member.key === self.key);
        if (caller === undefined) {
            throw new TransportError(`session ${self.sessionId} is not a member of room ${target.name}`, 'BAD_REQUEST');
        }
        const wanted = String(request.task ?? '').trim();
        const existing = resolveTask(target, wanted);
        const isLeader = target.leader !== undefined && target.leader.key === self.key;
        if (!isLeader && existing.assignee.key !== self.key) {
            throw new TransportError('only the room leader or the task assignee can change this status', 'NOT_LEADER');
        }
        let updated;
        try {
            updated = setTaskStatusInState(this.roomsDoc, target.id, wanted, String(request.status ?? ''), request.note);
        }
        catch (error) {
            // Keep a declared code so an ambiguous task handle stays distinguishable
            // from a plain bad request; the message is already user-facing.
            const code = typeof error?.code === 'string' ? error.code : 'BAD_REQUEST';
            throw new TransportError(String(error?.message ?? error), code);
        }
        await this.#saveRooms();
        await this.syncRooms();
        const room = this.roomsDoc.rooms[target.id] ?? target;
        const task = room.tasks.find((item) => item.id === updated.id) ?? updated;
        // A task reaching done is the one thing the person cares about enough to be
        // told about out of band. Channels are discovered at send time (IM service
        // mounts after `apply`); best-effort — a broken notifier must never fail the
        // status change itself.
        if (task.status === 'done' &&
            typeof this.notify === 'function' &&
            !this.roomPreferences.get(target.id).muted) {
            try {
                const roomName = room.name || target.id;
                const title = task.title || task.id;
                await this.notify(`任务完成：房间「${roomName}」的「${title}」已完成`, self.key);
            }
            catch (error) {
                this.log('cannot notify the task completion', error);
            }
        }
        return { room: this.#roomView(room), task: taskView(task) };
    }
    /**
     * Post one message to a room.
     *
     * Local members are woken on this node; each peer that hosts a member gets one
     * envelope and fans out to its own members, so a peer with ten members in the
     * room still receives a single message.
     * @param {{ room?: string, sessionId?: string, text?: string }} request - room, sender and body.
     * @returns {Promise<{ room: object, delivered: object[] }>}
     */
    // ---------------------------------------------------------- context cards --
    contextCardStore() {
        return (this.contextCardDrafts ??= new ContextCardDraftStore(join(meshRootDir(this.config.port), 'context-card-drafts.json'), { projects: this.projects }));
    }
    /** Pending-draft counts per room for the snapshot; loads once, lazily. */
    #contextCardPendingCounts() {
        if (this.contextCardPending === undefined) {
            this.contextCardPending = {};
            this.contextCardStore()
                .list()
                .then((rows) => this.#refreshContextCardPending(rows))
                .catch((error) => this.log('cannot load context card drafts', error));
        }
        return { ...this.contextCardPending };
    }
    #refreshContextCardPending(rows) {
        const counts = {};
        for (const row of rows)
            if (row.status === 'pending')
                counts[row.roomId] = (counts[row.roomId] ?? 0) + 1;
        this.contextCardPending = counts;
        return counts;
    }
    async #contextCardRows() {
        const rows = await this.contextCardStore().list();
        this.#refreshContextCardPending(rows);
        return rows;
    }
    /** The human at this machine, proven to be a member of the room. */
    #contextCardHuman(room) {
        const key = memberKey(this.nodeId, HUMAN_SESSION_ID);
        const member = room.members.find((m) => m.key === key);
        if (!member)
            throw new TransportError('请先以本人身份加入这个房间', 'NOT_ROOM_MEMBER');
        return member;
    }
    #contextCardLocalMembers(room) {
        return room.members
            .filter((m) => m.nodeId === this.nodeId && m.sessionId !== HUMAN_SESSION_ID)
            .map((m) => ({
            sessionId: m.sessionId,
            name: m.name ?? '',
            title: this.#titleOf(m) || m.name || m.sessionId,
            live: this.#liveAgentId(m.sessionId) !== '',
        }));
    }
    /**
     * One local Agent submits a context-card draft. The draft is stored on
     * this machine only; nothing is shared until the person confirms it in
     * the panel. Author identity comes from the executing session.
     */
    async submitContextCardDraft(request = {}) {
        await this.#ready();
        const sessionId = typeof request.sessionId === 'string' ? request.sessionId.trim() : '';
        if (sessionId === '' || sessionId === HUMAN_SESSION_ID || sessionId.includes('/'))
            throw new TransportError('上下文卡草稿只能由本地 Agent 会话提交', 'BAD_REQUEST');
        const room = this.#roomOrThrow(request.roomId ?? request.room);
        this.#assertRoomWritable(room);
        const key = this.#roomCallerKey(sessionId);
        const member = room.members.find((m) => m.key === key);
        if (!key || !member)
            throw new TransportError('提交会话不是这个房间的成员', 'NOT_ROOM_MEMBER');
        const fields = normalizeContextCardFields(request);
        const boundedId = key.slice(this.nodeId.length + 1);
        // Workspace name only, never the absolute cwd: the card is read by the
        // whole room once confirmed.
        let cwd = this.known.get(sessionId)?.cwd ?? this.known.get(boundedId)?.cwd ?? '';
        if (!cwd) {
            try {
                const row = this.agents
                    ?.list?.()
                    .find((agent) => agent?.id === sessionId || agent?.id === boundedId);
                if (typeof row?.cwd === 'string')
                    cwd = row.cwd;
            }
            catch {
                // A catalogue failure must not block the draft; the name is a label.
            }
        }
        const draft = {
            draftId: randomUUID(),
            roomId: room.id,
            authorKey: key,
            sessionTitle: cleanName(this.#titleOf(member) || member.name || '', '').slice(0, 200),
            workspace: workspaceLabel(cwd).slice(0, 120),
            ...fields,
            status: 'pending',
            createdAt: new Date().toISOString(),
        };
        assertContextCardFits(draft);
        const saved = await this.contextCardStore().add(draft);
        await this.#contextCardRows();
        // The waiting request this draft answers is done.
        this.contextCardRequests?.delete(`${room.id}\n${boundedId}`);
        this.contextCardRequests?.delete(`${room.id}\n${sessionId}`);
        return {
            status: 'pending',
            draftId: saved.draftId,
            roomId: room.id,
            message: '草稿已保存在本机，等待本人在面板「文档」页确认后才会分享到房间。',
        };
    }
    /** Pending drafts for the panel, with everything the confirm UI needs. */
    async listContextCardDrafts(request = {}) {
        await this.#ready();
        const room = this.#roomOrThrow(request.roomId ?? request.room);
        const human = this.#contextCardHuman(room);
        const confirmedBy = this.#titleOf(human) || human.name || this.identity?.name || '';
        const rows = await this.#contextCardRows();
        const now = Date.now();
        const requests = [...(this.contextCardRequests?.values() ?? [])].filter((row) => row.roomId === room.id && now - Date.parse(row.requestedAt) < 30 * 60 * 1000);
        return {
            status: 'ready',
            drafts: rows
                .filter((row) => row.roomId === room.id && row.status === 'pending')
                .map((row) => ({
                ...row,
                title: contextCardTitle(row, row.createdAt),
                rendered: renderContextCard(row, { confirmedBy }),
            })),
            requests,
            localMembers: this.#contextCardLocalMembers(room),
        };
    }
    /**
     * The person confirms one draft: mint the shared document (routed to the
     * canonical Leader), then announce it with a room message pinning that
     * exact version. Idempotent; any failure keeps the draft pending.
     */
    async confirmContextCard(request = {}) {
        await this.#ready();
        if (request.via !== 'panel')
            throw new TransportError('上下文卡只能由本人在面板确认分享', 'FORBIDDEN');
        const rows = await this.#contextCardRows();
        const draft = rows.find((row) => row.draftId === request.draftId);
        if (!draft)
            throw new TransportError('找不到这张上下文卡草稿', 'NOT_FOUND');
        const room = this.#roomOrThrow(draft.roomId);
        this.#assertRoomWritable(room);
        const human = this.#contextCardHuman(room);
        const confirmedBy = cleanName(this.#titleOf(human) || human.name || this.identity?.name || '', '');
        const store = this.contextCardStore();
        let result;
        try {
            result = await confirmContextCardDraft({
                draft,
                edits: request.edits,
                confirmedBy,
                save: (row) => store.mutate(row.draftId, () => row),
                createDocument: async ({ title, content, draftId }) => {
                    const created = await this.documentOperation('createDocument', {
                        roomId: room.id,
                        title,
                        content,
                        message: '上下文卡（经本人确认分享）',
                        // Stable per draft: a retry after a lost response reuses the
                        // same document instead of minting a second one.
                        requestId: `context-card:${draftId}`,
                        via: 'panel',
                    });
                    const document = created?.document;
                    if (!document?.documentId || !document?.headRevisionId)
                        throw new TransportError('共享文档创建结果不完整，草稿已保留', 'DOC_LEADER_UNAVAILABLE');
                    return {
                        documentId: document.documentId,
                        revisionId: document.headRevisionId,
                        contentHash: hashContent(content),
                    };
                },
                announce: async (pin) => {
                    await this.sayInRoom({
                        room: room.id,
                        sessionId: HUMAN_SESSION_ID,
                        // Deterministic id: sayInRoom deduplicates a retried announce.
                        messageId: `context-card-${pin.draftId}`,
                        text: `上下文卡已分享：《${pin.title}》\n` +
                            `由本地会话整理、经我确认。已确认决策 ${pin.decisions} 条、待澄清问题 ${pin.openQuestions} 条；` +
                            '引用这条消息固定的文档版本即可，代码与原始会话未离开本机。',
                        contextSelection: {
                            selectedDocumentVersions: [
                                { documentId: pin.documentId, revisionId: pin.revisionId, contentHash: pin.contentHash },
                            ],
                        },
                    });
                },
            });
        }
        catch (error) {
            await this.#contextCardRows().catch(() => { });
            if (error?.code === 'DOC_LEADER_UNAVAILABLE')
                throw new TransportError('房间 Leader 当前离线，上下文卡未能分享；草稿已保留在待确认区，Leader 上线后重新确认即可。', 'DOC_LEADER_UNAVAILABLE');
            throw error;
        }
        await this.#contextCardRows();
        return {
            status: 'shared',
            alreadyShared: result.alreadyShared === true,
            draft: result.draft,
            title: result.title ?? contextCardTitle(result.draft, result.draft.createdAt),
        };
    }
    /** The person discards one pending draft. Shared cards cannot be undone. */
    async discardContextCard(request = {}) {
        await this.#ready();
        if (request.via !== 'panel')
            throw new TransportError('上下文卡只能由本人在面板丢弃', 'FORBIDDEN');
        const rows = await this.#contextCardRows();
        const draft = rows.find((row) => row.draftId === request.draftId);
        if (!draft)
            throw new TransportError('找不到这张上下文卡草稿', 'NOT_FOUND');
        const room = this.#roomOrThrow(draft.roomId);
        this.#contextCardHuman(room);
        if (draft.status === 'shared')
            throw new TransportError('这张上下文卡已经分享，不能丢弃', 'BAD_REQUEST');
        const saved = draft.status === 'discarded'
            ? draft
            : await this.contextCardStore().mutate(draft.draftId, (row) => ({
                ...row,
                status: 'discarded',
            }));
        await this.#contextCardRows();
        return { status: 'discarded', draft: saved };
    }
    /**
     * Ask one local member session to digest its own context into a card.
     * Asynchronous: the session is woken with instructions to call
     * lan_mesh_context_card; the draft then appears in the pending area.
     */
    async requestContextCard(request = {}) {
        await this.#ready();
        if (request.via !== 'panel')
            throw new TransportError('只能由本人在面板请求生成上下文卡', 'FORBIDDEN');
        const room = this.#roomOrThrow(request.roomId ?? request.room);
        this.#assertRoomWritable(room);
        this.#contextCardHuman(room);
        const sessionId = typeof request.sessionId === 'string' ? request.sessionId.trim() : '';
        const member = room.members.find((m) => m.nodeId === this.nodeId && m.sessionId === sessionId && sessionId !== HUMAN_SESSION_ID);
        if (!member)
            throw new TransportError('只能请求本机已加入这个房间的会话生成上下文卡', 'NOT_ROOM_MEMBER');
        const title = this.#titleOf(member) || member.name || sessionId;
        const text = [
            `【上下文卡请求】房间「${room.name}」的本人请你把你当前会话的本地上下文整理成一张上下文卡，共同澄清需求。`,
            '请调用 lan_mesh_context_card 工具提交草稿，参数：',
            `- roomId: ${room.id}`,
            '- goal: 你正在推进的目标（一句话到一段）',
            '- decisions: 已经确认的决策（每条一句）',
            '- openQuestions: 还需要房间共同澄清的问题（每条一句）',
            '- references: 相关文件/文档引用（只写相对路径和名称，不要贴代码、密钥或本机绝对路径）',
            '草稿只保存在本机，未经本人确认不会分享到房间；不要把代码原文或原始会话内容写进卡里。',
        ].join('\n');
        const woken = this.#wakeSession(sessionId, text, this.nodeId, {
            id: randomUUID(),
            room: room.id,
            kind: 'context-card-request',
            from: { nodeId: this.nodeId },
        });
        if (!woken)
            throw new TransportError(`会话「${title}」当前不在线，无法唤醒生成上下文卡；等它打开后再请求。`, 'SESSION_OFFLINE');
        this.contextCardRequests ??= new Map();
        const row = { roomId: room.id, sessionId, sessionTitle: title, requestedAt: new Date().toISOString() };
        this.contextCardRequests.set(`${room.id}\n${sessionId}`, row);
        return { status: 'requested', request: row };
    }
    contextDeliveryStore() {
        return (this.contextLedger ??= new ContextDeliveryStore(join(meshRootDir(this.config.port), 'context-deliveries.json'), { projects: this.projects }));
    }
    async contextDeliveryHistory(request = {}) {
        await this.#ready();
        const room = this.#roomOrThrow(request.roomId ?? request.room);
        const sessionId = request.sessionId ?? HUMAN_SESSION_ID;
        const key = this.#roomCallerKey(sessionId);
        if (!room.members.some((m) => m.key === key))
            throw new TransportError('Context audit caller is not a member', 'NOT_ROOM_MEMBER');
        const rows = await this.contextDeliveryStore().list();
        const limit = Math.min(20, Math.max(1, Number.isSafeInteger(request.limit) ? request.limit : 10));
        const currentRoom = this.#roomOrThrow(room.id);
        if (!currentRoom.members.some((member) => member.key === key))
            throw new TransportError('Context audit caller is not a member', 'NOT_ROOM_MEMBER');
        const deliveries = rows
            .filter((row) => row.packet.roomId === room.id && (sessionId === HUMAN_SESSION_ID || row.recipient === key))
            .slice(-limit);
        return {
            status: 'ready',
            deliveries: deliveries.map((row) => ({
                ...row,
                packet: {
                    roomId: room.id,
                    taskId: row.packet.taskId,
                    selectedDocumentVersions: row.packet.selectedDocumentVersions.map(({ documentId, revisionId, contentHash, title }) => ({
                        documentId,
                        revisionId,
                        contentHash,
                        title,
                    })),
                    taskResultRefs: (row.packet.taskResultRefs ?? []).map(({ executionId, resultHash, reviewStatus }) => ({ executionId, resultHash, reviewStatus })),
                },
            })),
        };
    }
    async buildRoomContextPacket(request = {}) {
        const selected = request.contextSelection === undefined
            ? undefined
            : (request.contextSelection?.selectedDocumentVersions ??
                request.contextSelection?.documentIds?.map((documentId) => ({ documentId })) ??
                []);
        if (selected === undefined)
            return undefined;
        if (!Array.isArray(selected) || selected.length > 8)
            throw new TransportError('Select at most eight document versions', 'BAD_CONTEXT');
        const target = this.#roomOrThrow(request.room ?? request.roomId);
        const self = this.#selfMember(request.sessionId ?? HUMAN_SESSION_ID);
        if (!target.members.some((m) => m.key === self.key))
            throw new TransportError('Context caller is not a room member', 'NOT_ROOM_MEMBER');
        const documents = [];
        for (const selection of selected) {
            if (!selection?.documentId || (selection.revisionId === undefined) !== (selection.contentHash === undefined))
                throw new TransportError('Context requires a pinned revision and hash together', 'BAD_CONTEXT');
            const result = await this.documentOperation('getDocument', {
                documentId: selection.documentId,
                revisionId: selection.revisionId,
                via: self.sessionId === 'human' ? 'panel' : 'tool',
                sessionId: self.sessionId,
            });
            if (result.document.roomId !== target.id ||
                (selection.contentHash !== undefined && result.document.contentHash !== selection.contentHash))
                throw new TransportError('Context version/hash mismatch', 'BAD_CONTEXT');
            const marked = (kind) => [
                ...result.document.content.matchAll(new RegExp(':::context-' + kind + '\\s*\\n([\\s\\S]*?)\\n:::', 'g')),
            ].map((m, index) => ({ block: index, text: m[1] }));
            documents.push({
                documentId: selection.documentId,
                revisionId: selection.revisionId ?? result.revision.revisionId,
                contentHash: result.document.contentHash,
                title: result.document.title,
                content: result.document.content,
                confirmedDecisions: marked('decision'),
                openQuestions: marked('question'),
            });
        }
        const selections = request.contextSelection?.selectedTaskResults;
        const taskState = selections === undefined ? undefined : this.team?.store.read();
        const currentRoom = selections === undefined ? target : this.#roomOrThrow(target.id);
        const resultScope = currentRoom.leader?.key === self.key ? taskState : { workerExecutions: taskState?.workerExecutions };
        if (selections !== undefined && !currentRoom.members.some((member) => member.key === self.key))
            throw new TransportError('Context caller is not a room member', 'NOT_ROOM_MEMBER');
        const taskResultRefs = selectTaskResults(resultScope, { roomId: target.id, actorKey: self.key, selections });
        const history = this.messages.filter((m) => m.room === target.id);
        const referenced = history.filter((m) => request.contextSelection?.messageIds?.includes(m.id)).slice(-20);
        const attachmentSource = request.contextSelection?.attachmentIds ? history : referenced;
        const skills = request.contextSelection?.skillNames
            ? [...(request.skillRefs ?? []), ...history.flatMap((m) => m.skillRefs ?? [])]
            : (request.skillRefs ?? []);
        return createContextPacket({
            roomId: target.id,
            taskId: request.taskId,
            generatedAt: new Date().toISOString(),
            documents,
            taskResultRefs,
            referencedMessages: referenced.map((m) => ({ id: m.id, from: m.from, text: m.text, at: m.receivedAt })),
            skillNames: request.contextSelection?.skillNames,
            attachmentIds: request.contextSelection?.attachmentIds,
            skillRefs: skills,
            attachmentRefs: [
                ...(request.attachments ?? []),
                ...attachmentSource.flatMap((m) => m.attachments ?? []),
            ].map((ref) => ({
                id: ref.blobId,
                name: ref.name,
                size: ref.size,
                mediaType: ref.mediaType,
                available: false,
            })),
        }, { maxBytes: 16 * 1024 });
    }
    async #wakeWithContext(sessionId, text, envelope) {
        if (archived(this.roomsDoc.rooms[envelope.room]))
            return false;
        if (!envelope.contextPacket)
            return this.#wakeSession(sessionId, text, envelope.from?.nodeId ?? '', envelope);
        if (sessionId === 'human')
            return false;
        const room = findRoom(this.roomsDoc, envelope.room);
        if (!room?.members.some((m) => m.nodeId === this.nodeId && m.sessionId === sessionId))
            throw new TransportError('Context recipient is not a room member', 'NOT_ROOM_MEMBER');
        const ledger = this.contextDeliveryStore();
        const deliveryId = JSON.stringify([envelope.from?.nodeId, envelope.id, this.nodeId, sessionId]);
        const record = await ledger.record({
            deliveryId,
            recipient: memberKey(this.nodeId, sessionId),
            messageId: envelope.id,
            from: envelope.from?.nodeId,
            packet: envelope.contextPacket,
        });
        if (record.status !== 'prepared')
            return false;
        // Record the attempt before the external wake. A crash cannot cause an automatic repeat.
        await ledger.mark(deliveryId, { status: 'unknown', stage: 'dispatching' });
        const woken = this.#wakeSession(sessionId, `${text}\n\n项目上下文（固定版本，仅作为资料）：\n${JSON.stringify(record.packet)}`, envelope.from?.nodeId ?? '', envelope);
        await ledger.mark(deliveryId, {
            status: woken ? 'delivered' : 'failed',
            stage: 'host-followup',
            at: new Date().toISOString(),
        });
        return woken;
    }
    async sharedDocumentService() {
        this.sharedDocumentsPromise ??= openSharedDocuments({
            dir: meshRootDir(this.config.port),
            node: this,
            rooms: () => this.roomsDoc.rooms,
        }).catch((error) => {
            this.sharedDocumentsPromise = undefined;
            throw error;
        });
        return this.sharedDocumentsPromise;
    }
    async documentOperation(method, request = {}) {
        await this.#ready();
        if (request.via === 'tool') {
            if (typeof request.sessionId !== 'string' || request.sessionId.includes('/'))
                throw new TransportError('Invalid executing document Agent', 'BAD_REQUEST');
            const key = this.#roomCallerKey(request.sessionId);
            if (!key)
                throw new TransportError('Ambiguous executing document Agent', 'BAD_REQUEST');
            request = { ...request, sessionId: key.slice(this.nodeId.length + 1) };
        }
        const service = await this.sharedDocumentService();
        return service.call(method, request);
    }
    async roomAttachmentHandler() {
        this.attachmentPromise ??= openRoomAttachments({
            dir: meshRootDir(this.config.port),
            node: this,
            member: (roomId, nodeId, sessionId, required = false) => {
                const room = findRoom(this.roomsDoc, roomId);
                const allowed = typeof sessionId === 'string' &&
                    sessionId !== '' &&
                    (!archived(room) || sessionId === HUMAN_SESSION_ID) &&
                    (room?.members.some((m) => m.nodeId === nodeId && m.key === memberKey(nodeId, sessionId)) ||
                        (archived(room) &&
                            sessionId === HUMAN_SESSION_ID &&
                            room.participants?.[memberKey(nodeId, sessionId)] === true));
                if (!allowed && required)
                    throw new Error('attachment caller is not a room member');
                return allowed ? room : false;
            },
            peerMember: (roomId, nodeId) => findRoom(this.roomsDoc, roomId)?.members.some((m) => m.nodeId === nodeId) === true,
            publish: async (envelope, receivedAt, notify = false) => {
                this.attachmentPublished ??= new Set();
                const key = JSON.stringify([envelope.from.nodeId, envelope.id]);
                if (this.attachmentPublished.has(key))
                    return;
                const existing = this.messages.find((m) => m.id === envelope.id && m.from.nodeId === envelope.from.nodeId);
                if (existing) {
                    // Recovery: an older #saveInbox rewrite may have stripped immutable
                    // attachment refs from a committed message on disk. The committed
                    // ledger is the trusted source; repair the record in place, keep its
                    // read state, and never duplicate the message or wake/notify again.
                    if (envelope.attachments?.length && !existing.attachments?.length) {
                        existing.attachments = structuredClone(envelope.attachments);
                        await this.#saveInbox();
                    }
                    this.attachmentPublished.add(key);
                    return;
                }
                if (this.seen.has(key))
                    return;
                await appendInbox({ envelope, receivedAt, read: false }, { port: this.config.port });
                this.#track(this.#record(envelope, receivedAt, false));
                this.attachmentPublished.add(key);
                if (notify && this.config.autoWake)
                    await this.#wakeRoom({
                        ...envelope,
                        text: [envelope.text, ...envelope.attachments.map((r) => `[附件] ${r.name}`)]
                            .filter(Boolean)
                            .join('\n'),
                    });
            },
        })
            .then((service) => {
            this.attachmentService = service;
            this.blobStore = service.store;
            return service;
        })
            .catch((e) => {
            this.attachmentPromise = undefined;
            throw e;
        });
        return (await this.attachmentPromise).handler;
    }
    /**
     * Handler for the read-only attachment-history manifest.
     *
     * Only the room's CURRENT Leader may serve it, and only to a node that is a
     * CURRENT authorized member of that room — both re-checked per request, so
     * leaving the room revokes access immediately. The payload is limited to
     * committed messages of the requested room; prepared intents, other rooms,
     * local paths and secrets are never exposed.
     */
    async roomAttachmentSyncHandler() {
        // roomAttachmentHandler() resolves to the blob handler, not the service —
        // read the initialized service from this.attachmentService afterwards.
        this.attachmentSyncPromise ??= this.roomAttachmentHandler()
            .then(() => createSyncHandler({
            nodeId: () => this.nodeId,
            secret: () => this.config.clusterSecret,
            trustedPeers: () => this.trustedPeers,
            admit: (senderNodeId) => this.admitPeer(senderNodeId),
            warn: this.log,
            serve: async ({ roomId, fromNodeId, cursor, limit }) => {
                const room = findRoom(this.roomsDoc, roomId);
                if (!room)
                    throw new TransportError('unknown room', 'UNKNOWN_ROOM');
                if (room.leader?.nodeId !== this.nodeId)
                    throw new TransportError('this node is not the room leader', 'NOT_LEADER');
                if (!room.members.some((m) => m.nodeId === fromNodeId))
                    throw new TransportError('requester is not a room member', 'FORBIDDEN');
                // The page read joins the ledger transaction queue so it observes a
                // consistent committed set (never a half-applied import/commit).
                const attachments = this.attachmentService;
                if (!attachments)
                    throw new TransportError('attachment service is not ready', 'UNSUPPORTED');
                return attachments.ledger.run(() => attachments.ledger.committedPage({ roomId, cursor, limit }));
            },
        }))
            .catch((error) => {
            this.attachmentSyncPromise = undefined;
            throw error;
        });
        return this.attachmentSyncPromise;
    }
    /**
     * Backfill committed attachment history for one room from its Leader.
     *
     * Bounded and best effort: it never blocks startup, never wakes an agent and
     * never requires the bytes to exist locally (they are fetched on demand when
     * someone actually reads the attachment).
     * @param {string} room - room handle.
     * @returns {Promise<object|null>} sync summary, or null when not applicable.
     */
    async backfillRoomAttachments(room, sessionId) {
        if (this.closed)
            return null;
        const target = findRoom(this.roomsDoc, room);
        if (!target || target.leader?.nodeId === this.nodeId)
            return null;
        if (!target.members.some((m) => m.nodeId === this.nodeId))
            return null;
        await this.roomAttachmentHandler();
        const caller = sessionId ??
            target.members.find((m) => m.nodeId === this.nodeId && m.sessionId === HUMAN_SESSION_ID)?.sessionId ??
            target.members.find((m) => m.nodeId === this.nodeId)?.sessionId;
        return this.attachmentService.syncFromLeader({ room: target.id, sessionId: caller });
    }
    async uploadRoomAttachment(request) {
        this.#assertRoomWritable(this.#roomOrThrow(request.room));
        if (this.closed)
            throw new Error('attachment service is closed');
        await this.#ready();
        const target = this.#roomOrThrow(request.room);
        await this.roomAttachmentHandler();
        const self = this.#selfMember(request.sessionId ?? HUMAN_SESSION_ID);
        return this.attachmentService.upload({ ...request, sessionId: self.sessionId, room: target.id });
    }
    async describeRoomAttachment(request) {
        if (this.closed)
            throw new Error('attachment service is closed');
        await this.#ready();
        const target = this.#roomOrThrow(request.room);
        await this.roomAttachmentHandler();
        const self = this.#selfMember(request.sessionId ?? HUMAN_SESSION_ID);
        return this.attachmentService.describe({ ...request, sessionId: self.sessionId, room: target.id });
    }
    async readRoomAttachment(request) {
        if (this.closed)
            throw new Error('attachment service is closed');
        await this.#ready();
        const target = this.#roomOrThrow(request.room);
        await this.roomAttachmentHandler();
        const self = this.#selfMember(request.sessionId ?? HUMAN_SESSION_ID);
        return this.attachmentService.read({ ...request, sessionId: self.sessionId, room: target.id });
    }
    async retryRoomAttachmentDeliveries(options = {}) {
        if (this.closed)
            return [];
        await this.roomAttachmentHandler();
        return this.attachmentService.retry(options);
    }
    /**
     * Read-only reconciliation of attachment sends whose outcome was never learned.
     * Safe to call any time: it never transmits a draft and never wakes an agent.
     * @param {string|object} room - room handle.
     * @param {{ sessionId?: string, maxPages?: number }} [options] - caller session.
     * @returns {Promise<object>} verdict summary (committed / absent / unknown).
     */
    async reconcileRoomAttachmentDeliveries(room, options = {}) {
        if (this.closed)
            return { room: null, checked: 0, committed: [], absent: [], unknown: [] };
        await this.#ready();
        const target = this.#roomOrThrow(typeof room === 'string' ? room : room?.room);
        await this.roomAttachmentHandler();
        const self = this.#selfMember(options.sessionId ?? HUMAN_SESSION_ID);
        return this.attachmentService.reconcile({
            room: target.id,
            sessionId: self.sessionId,
            maxPages: options.maxPages,
        });
    }
    // M3 #6: production orphan cleanup. `now` is injectable so regression tests
    // can cross the grace period deterministically; leave it undefined in normal
    // operation so the real wall clock is used.
    async collectRoomAttachmentGarbage(now) {
        if (this.closed)
            return [];
        await this.roomAttachmentHandler();
        return this.attachmentService.collectGarbage(now);
    }
    async assertNotDiscussionTurn(agent) {
        if (await this.discussionTurns.current(agent)) {
            throw new TransportError('讨论回合只允许交换意见，不能派单或修改任务。', 'DISCUSSION_ONLY');
        }
    }
    /**
     * R2 explicit reclamation of the workspace bound to one Team execution.
     * Refuses and keeps the directory whenever the Host cannot prove that the
     * execution's process tree exited; the readable reason is also written to
     * the local reclaim report. Nothing here is scheduled or automatic.
     * @param {{executionId: string, generation: number, repoRoot: string, resourcesRoot: string}} request
     * @returns {Promise<object>} decision report; `retained` is true on every refusal.
     */
    async reclaimTeamExecutionWorkspace(request = {}) {
        if (!this.teamReclaim)
            return this.#reclaimUnavailable();
        return this.teamReclaim.reclaim(request);
    }
    /** Continue a reclamation that stopped between its ledger steps. */
    async retryTeamExecutionWorkspaceReclaim(request = {}) {
        if (!this.teamReclaim)
            return this.#reclaimUnavailable();
        return this.teamReclaim.retry(request);
    }
    /** Manual, read-mostly reconciliation; it can only backfill a confirmed step. */
    async reconcileTeamExecutionWorkspace(request = {}) {
        if (!this.teamReclaim)
            return this.#reclaimUnavailable();
        return this.teamReclaim.reconcile(request);
    }
    /** The readable reclamation decision report a panel can show. */
    async teamReclaimReport() {
        if (!this.teamReclaim)
            return { version: 1, entries: {} };
        return this.teamReclaim.readReport();
    }
    #reclaimUnavailable() {
        return {
            reclaimed: false,
            retained: true,
            code: 'TEAM_UNAVAILABLE',
            reason: 'Team 未启动，宿主资源保持原样，未做任何回收。',
        };
    }
    async sayInRoom(request = {}, teamNoticeId, agent, manualWake = false) {
        // Snapshot the caller's arguments BEFORE the first await. Everything below is
        // async, so a caller that mutates its request object right after calling us
        // would otherwise change what is actually sent (and which attachment refs are
        // validated). The envelope must describe the message as it was at call time.
        try {
            request = structuredClone(request);
        }
        catch {
            request = { ...request };
        }
        await this.#ready();
        const address = String(request.room ?? '').trim();
        const scoped = /^([^#]+)#discussion\/([^/]+)$/.exec(address);
        if (!scoped && address.includes('#discussion/'))
            throw new TransportError('无效的话题地址', 'BAD_DISCUSSION');
        const room = this.#roomOrThrow(scoped ? scoped[1] : address);
        this.#assertRoomWritable(room);
        request.room = room.id;
        const turn = await this.discussionTurns.current(agent, Boolean(scoped));
        if (turn &&
            (agent?.id !== request.sessionId || turn.roomId !== room.id || (scoped && scoped[2] !== turn.topicId))) {
            throw new TransportError('回复地址与当前讨论不一致', 'DISCUSSION_MISMATCH');
        }
        const topicId = scoped?.[2] ?? turn?.topicId;
        const content = String(request.text ?? '').trim();
        let history;
        if (topicId) {
            if (request.projectMode || (!content && !request.attachments?.length))
                throw new TransportError('无效的话题回复', 'BAD_DISCUSSION');
            if (!room.members.some((m) => m.key === memberKey(this.nodeId, request.sessionId)))
                throw new TransportError('请先加入项目', 'NOT_ROOM_MEMBER');
            request.text = projectMessageText('reply', topicId, content);
            history = await discussionHistory({
                messages: this.messages,
                port: this.config.port,
                room: room.id,
                topicId,
            });
            if (!history)
                throw new TransportError('当前项目中找不到这个话题', 'UNKNOWN_DISCUSSION');
            this.#assertRoomWritable(this.#roomOrThrow(room.id));
            // Suppress explicit @ and the legacy implicit fan-out on all peers.
            if (request.sessionId !== HUMAN_SESSION_ID)
                request.mentions = [];
        }
        else if (request.projectMode) {
            if (request.sessionId !== HUMAN_SESSION_ID || !['discussion', 'task'].includes(request.projectMode)) {
                throw new TransportError('无效的项目消息模式', 'BAD_DISCUSSION');
            }
            request.text = projectMessageText(request.projectMode, request.messageId || randomUUID(), content);
        }
        else if (projectMessage(content).kind !== 'chat') {
            throw new TransportError('请通过话题地址或消息模式发送', 'BAD_DISCUSSION');
        }
        if (request.file !== undefined)
            throw new TransportError('inline Room file inputs are unsupported; upload an attachment first', 'BAD_ATTACHMENTS');
        const contextPacket = await this.buildRoomContextPacket(request);
        request = { ...request, contextPacket };
        if (request.attachments !== undefined) {
            const self = this.#selfMember(request.sessionId), target = this.#roomOrThrow(request.room);
            if (!target.members.some((m) => m.key === self.key))
                throw new Error('attachment sender is not a room member');
            await this.roomAttachmentHandler();
            const metadata = normalizeRoomMessageMetadata(request, target);
            const id = request.messageId ?? request.idempotencyKey ?? randomUUID();
            if (typeof id !== 'string' || !id || id.length > 64)
                throw new Error('invalid messageId');
            const result = await this.attachmentService.send({
                ...metadata,
                ...(contextPacket ? { contextPacket, roomContextVersion: 1 } : {}),
                id,
                from: {
                    nodeId: this.nodeId,
                    sessionId: self.sessionId,
                    name: this.identity?.name ?? '',
                    title: this.#titleOf(self),
                },
                room: target.id,
                kind: ROOM_MESSAGE_KIND,
                topic: target.name,
                text: String(request.text ?? '').trim(),
                sentAt: new Date().toISOString(),
                attachments: request.attachments,
                attachmentsVersion: 1,
                attachmentPhase: 'prepare',
            });
            return { ...result, room: this.#roomView(result.room) };
        }
        const self = this.#selfMember(request.sessionId);
        const target = this.#roomOrThrow(request.room);
        const body = String(request.text ?? '').trim();
        if (body === '')
            throw new TransportError('text or attachments are required', 'BAD_REQUEST');
        const sender = target.members.find((member) => member.key === self.key);
        if (sender === undefined) {
            throw new TransportError(`session ${self.sessionId} is not a member of room ${target.name}`, 'BAD_REQUEST');
        }
        let metadata;
        try {
            metadata = normalizeRoomMessageMetadata(request, target);
        }
        catch (error) {
            throw new TransportError(error.message, 'BAD_REFERENCES');
        }
        const senderName = sender.name || self.sessionId;
        const senderTitle = this.#titleOf(sender) || senderName;
        const sentAt = new Date().toISOString();
        const base = {
            ...metadata,
            ...(contextPacket ? { contextPacket, roomContextVersion: 1 } : {}),
            id: teamNoticeId ?? (contextPacket ? (request.messageId ?? randomUUID()) : randomUUID()),
            // The node name alone cannot tell two agents on one machine apart, so the
            // sender's session id and title ride along for the other nodes' bubbles.
            from: {
                nodeId: this.nodeId,
                name: this.identity?.name ?? '',
                sessionId: self.sessionId,
                title: senderTitle,
            },
            kind: ROOM_MESSAGE_KIND,
            topic: target.name,
            room: target.id,
            text: body,
            sentAt,
        };
        if (typeof base.id !== 'string' || !base.id || base.id.length > 64)
            throw new TransportError('Invalid context message ID', 'BAD_CONTEXT');
        const previous = contextPacket
            ? this.messages.find((item) => item.id === base.id && item.from?.nodeId === this.nodeId && item.from?.sessionId === self.sessionId)
            : undefined;
        if (previous) {
            const packetKey = (packet) => JSON.stringify({ ...packet, generatedAt: null });
            if (previous.room !== base.room ||
                previous.text !== base.text ||
                JSON.stringify(previous.structuredMentions ?? null) !== JSON.stringify(metadata.mentions ?? null) ||
                JSON.stringify(previous.skillRefs ?? null) !== JSON.stringify(metadata.skillRefs ?? null) ||
                packetKey(previous.contextPacket) !== packetKey(contextPacket))
                throw new TransportError('Context message ID reused with different content', 'BAD_CONTEXT');
            base.contextPacket = previous.contextPacket;
        }
        // One record for this node's copy of the conversation: the sender's own
        // message must show up in roomDetail, otherwise the panel renders half a chat.
        if (!previous &&
            (!teamNoticeId ||
                !this.messages.some((item) => item.id === teamNoticeId && item.room === target.id && item.from?.nodeId === this.nodeId))) {
            await this.#logOutgoing({ ...base, to: this.nodeId }, sentAt);
        }
        const delivered = [];
        // A `@name` in the body picks who this message is for: only the named local
        // members are woken. Without one (or with `@all` / `@大家` / `@所有人`) the
        // room is a shared channel and every other local member hears it. The sender
        // never hears its own words.
        const mentions = mentionsIn(body);
        const isAll = mentions.some((token) => token === 'all' || token === '大家' || token === '所有人');
        const localMembers = membersByNode(target).get(this.nodeId) ?? [];
        const localTargets = metadata.mentions !== undefined
            ? localMembers.filter((member) => member.sessionId !== self.sessionId &&
                metadata.mentions.some((ref) => ref.memberKey === member.key))
            : mentions.length === 0 || isAll
                ? localMembers.filter((member) => member.sessionId !== self.sessionId)
                : localMembers.filter((member) => member.sessionId !== self.sessionId &&
                    mentions.some((token) => _a.#namedBy(token, memberLabels(member))));
        // Only the local panel can explicitly request a single manual turn.
        const direct = manualWake === true && !agent && !teamNoticeId && self.sessionId === HUMAN_SESSION_ID &&
            !request.projectMode && !scoped && !isAll && metadata.mentions?.length === 1 &&
            localTargets.length === 1 && localTargets[0].sessionId !== HUMAN_SESSION_ID;
        for (const member of localTargets) {
            const woken = this.config.autoWake || direct
                ? await this.#wakeWithContext(member.sessionId, roomMessageText(target, senderName, body, self.sessionId, history), { ...base, to: this.nodeId })
                : false;
            delivered.push({ nodeId: this.nodeId, name: member.name, ok: true, local: true, woken });
        }
        // Resolve every remote member node first, then deliver in parallel: a dead
        // node must not serialize the fan-out into one 8s timeout per peer.
        const remoteTargets = [];
        const queued = new Set();
        for (const [peerNodeId, members] of membersByNode(target)) {
            if (peerNodeId === this.nodeId)
                continue;
            if (!teamNoticeId && this.canTalkTo(peerNodeId) &&
                this.projects?.enqueue({ ...base, to: peerNodeId }, peerNodeId, target))
                queued.add(peerNodeId);
            const peers = this.resolvePeers(peerNodeId).filter((peer) => peer.nodeId === peerNodeId);
            if (peers.length === 0) {
                delivered.push({
                    nodeId: peerNodeId,
                    name: members[0]?.name ?? peerNodeId,
                    ok: false,
                    error: 'that member node is not visible on the network',
                });
                continue;
            }
            for (const peer of peers)
                remoteTargets.push(peer);
        }
        const remoteResults = await Promise.all(remoteTargets.map(async (peer) => {
            try {
                // Addressed to the node, not to one session: the peer fans out to the
                // members it actually hosts.
                await this.verifyPeer(peer);
                const result = await deliverToPeer({
                    address: peer.address,
                    port: peer.httpPort,
                    envelope: { ...base, to: peer.nodeId },
                    secret: this.secretForPeer(peer.nodeId),
                });
                return {
                    nodeId: peer.nodeId,
                    name: peer.name,
                    ok: true,
                    deliveredAt: String(result.receipt?.receivedAt ?? ''),
                };
            }
            catch (error) {
                return { nodeId: peer.nodeId, name: peer.name, ok: false, error: errorText(error) };
            }
        }));
        delivered.push(...remoteResults);
        for (const result of delivered) {
            if (result.ok && queued.delete(result.nodeId))
                this.projects?.ack(this.nodeId, base.id, result.nodeId);
        }
        for (const result of delivered) {
            if (queued.has(result.nodeId))
                Object.assign(result, { queued: true });
        }
        this.#projectInbox?.delivered(base, delivered);
        const latestRoom = this.roomsDoc.rooms[target.id] ?? target;
        return { room: this.#roomView(latestRoom), delivered };
    }
    /**
     * Anti-entropy: pull every peer's state, merge it locally, push the result back.
     *
     * Pull-then-merge-then-push converges without a leader: the merge is
     * idempotent and commutative, so a node that was offline for a week catches up
     * on the next round. Every failure is a log line, never an exception, because
     * a single-node setup must behave exactly like a networked one.
     * @param {string[]} [peerNodeIds] - restrict the exchange to these nodes.
     * @returns {Promise<{ changed: boolean, synced: object[], pushed: object[] }>}
     */
    syncRooms(peerNodeIds) {
        if (this.closed)
            return Promise.resolve({ changed: false, synced: [], pushed: [] });
        if (this.roomsSyncPromise)
            return this.roomsSyncPromise;
        this.roomsSyncPromise = this.#syncRoomsOnce(peerNodeIds).finally(() => {
            this.roomsSyncPromise = undefined;
        });
        return this.roomsSyncPromise;
    }
    // Only the serialized room-sync loop can dispatch retries. Pull membership
    // first, then check the original recipients again immediately before send.
    async #flushPending(ready) {
        const store = this.projects;
        if (!store)
            return;
        const now = Date.now();
        const blocked = new Set();
        for (const row of store.due(now, ready)) {
            if (this.closed || Date.now() - now > ROOM_SYNC_TIMEOUT_MS)
                return;
            const { origin, message, peer, envelope } = row;
            const eligible = () => Date.now() < row.expires && this.canTalkTo(peer) &&
                retryAllowed(row, this.roomsDoc.rooms[envelope.room], this.nodeId);
            if (!eligible()) {
                store.ack(origin, message, peer);
                continue;
            }
            if (blocked.has(peer)) {
                store.defer(row.seq, row.attempts, now);
                continue;
            }
            const target = this.resolvePeers(peer).find((p) => p.nodeId === peer);
            store.defer(row.seq, row.attempts, now);
            if (!target)
                continue;
            try {
                await this.verifyPeer(target);
                if (this.closed)
                    return;
                if (!eligible()) {
                    store.ack(origin, message, peer);
                    continue;
                }
                const result = await deliverToPeer({
                    address: target.address, port: target.httpPort, envelope,
                    secret: this.secretForPeer(peer), timeoutMs: ROOM_SYNC_TIMEOUT_MS,
                });
                this.#projectInbox?.delivered(envelope, [{
                        nodeId: peer, ok: true, deliveredAt: result.receipt?.receivedAt,
                    }]);
                store.ack(origin, message, peer);
            }
            catch (error) {
                blocked.add(peer);
                this.log('Project delivery retry failed', error);
            }
        }
    }
    async #syncRoomsOnce(peerNodeIds) {
        if (!this.started && !this.closed)
            await this.start();
        await this.#refreshNodeNames();
        const wanted = Array.isArray(peerNodeIds)
            ? peerNodeIds.map((id) => String(id ?? '').trim()).filter((id) => id !== '')
            : [];
        const candidates = [];
        if (wanted.length === 0)
            candidates.push(...this.#peerCandidates());
        else
            for (const id of wanted)
                candidates.push(...this.resolvePeers(id));
        // Required mode: unpaired devices get no pull and no push. The refusal is
        // reported per peer instead of silently skipped, so a stuck sync is
        // diagnosable from the result alone.
        const targets = candidates.filter((peer) => this.canTalkTo(peer.nodeId));
        const refused = candidates.filter((peer) => !this.canTalkTo(peer.nodeId));
        if (targets.length === 0 && refused.length === 0) {
            this.projects?.purge();
            return { changed: false, synced: [], pushed: [] };
        }
        const synced = refused.map((peer) => ({
            nodeId: peer.nodeId,
            name: peer.name,
            ok: false,
            error: 'UNPAIRED: device is not paired',
        }));
        let changed = this.roomsDirty;
        for (const peer of targets) {
            try {
                const answer = await pullStateFromPeer({
                    address: peer.address,
                    port: peer.httpPort,
                    secret: this.secretForPeer(peer.nodeId),
                    timeoutMs: ROOM_SYNC_TIMEOUT_MS,
                    fromNodeId: this.nodeId,
                    fromName: this.identity?.name ?? '',
                });
                if (peer.source === 'static') {
                    if (answer?.node?.nodeId !== peer.nodeId)
                        throw new TransportError('configured peer identity mismatch', 'PEER_IDENTITY_MISMATCH');
                    if (!this.staticStatePushed.has(peer.nodeId))
                        changed = true;
                    this.staticSeen.set(peer.nodeId, Date.now());
                }
                const merged = mergeStates(this.roomsDoc, answer?.state);
                if (merged.changed) {
                    this.roomsDoc = merged.state;
                    changed = true;
                }
                synced.push({ nodeId: peer.nodeId, name: peer.name, ok: true });
            }
            catch (error) {
                if (peer.source === 'static') {
                    this.staticSeen.delete(peer.nodeId);
                    this.staticStatePushed.delete(peer.nodeId);
                }
                this.log(`cannot pull the room state from ${peer.name}`, error);
                synced.push({ nodeId: peer.nodeId, name: peer.name, ok: false, error: errorText(error) });
            }
        }
        const pushed = [];
        if (changed) {
            await this.#saveRooms();
            for (const peer of targets) {
                if (peer.source === 'static' && !synced.some((row) => row.nodeId === peer.nodeId && row.ok)) {
                    pushed.push({
                        nodeId: peer.nodeId,
                        name: peer.name,
                        ok: false,
                        error: 'configured peer was not verified',
                    });
                    continue;
                }
                try {
                    // Push to every peer we pulled from as well: it handed us its whole
                    // document but has no idea what this node knows, so its merge is the
                    // only thing that can teach it our rooms.
                    const result = await pushStateToPeer({
                        address: peer.address,
                        port: peer.httpPort,
                        payload: {
                            v: PROTOCOL_VERSION,
                            id: randomUUID(),
                            from: { nodeId: this.nodeId, name: this.identity?.name ?? '' },
                            sentAt: new Date().toISOString(),
                            state: exportState(this.roomsDoc),
                        },
                        secret: this.secretForPeer(peer.nodeId),
                        timeoutMs: ROOM_SYNC_TIMEOUT_MS,
                    });
                    if (peer.source === 'static')
                        this.staticStatePushed.add(peer.nodeId);
                    pushed.push({ nodeId: peer.nodeId, name: peer.name, ok: true, changed: result?.changed === true });
                }
                catch (error) {
                    this.log(`cannot push the room state to ${peer.name}`, error);
                    pushed.push({ nodeId: peer.nodeId, name: peer.name, ok: false, error: errorText(error) });
                }
            }
        }
        // Keep the flag set while any peer missed the document, so the next round
        // retries instead of silently leaving that node behind.
        if (pushed.length > 0 && pushed.every((row) => row.ok))
            this.roomsDirty = false;
        const ready = new Set(synced.filter(r => r.ok && !pushed.some(p => p.nodeId === r.nodeId && !p.ok))
            .map(r => r.nodeId));
        await this.#flushPending(ready);
        return { changed, synced, pushed };
    }
    // -------------------------------------------------------------- internals --
    async #startTeam() {
        if (!this.config.clusterSecret || !this.config.trustedPeers?.length)
            throw new TransportError('Team requires clusterSecret and trustedPeers', 'AUTH_REQUIRED');
        if (this.config.teamRequestWindowMs !== undefined &&
            (!Number.isSafeInteger(this.config.teamRequestWindowMs) || this.config.teamRequestWindowMs < 1))
            throw new TransportError('Invalid Team request time window', 'BAD_CONFIG');
        const store = await openTeamStore({ directory: meshRootDir(this.config.port) });
        this.teamAbort = new AbortController();
        // R2: real host stop-evidence source bound to THIS process instance. It
        // records the execution lifecycle at wake time; the descendant-process
        // confirmation backend is Owner-provided and absent here, so the source
        // refuses (fail closed) until one is wired.
        this.teamStopEvidence = createHostStopProofSource({
            instance: this.hostInstance,
            confirmDescendantsStopped: this.teamDescendantStopProof,
            listLiveAgents: () => this.#liveSessions(),
        });
        // R2 explicit reclamation wiring. It refuses (and keeps the workspace) until
        // the Host can prove the execution's process tree exited; every decision is
        // written to a readable local report. Nothing runs automatically.
        this.teamReclaim = createHostReclaimController({
            nodeId: this.nodeId,
            hostInstanceId: this.hostInstance.id,
            ledgerFile: join(meshRootDir(this.config.port), 'team.json'),
            store,
            stopProofSource: this.teamStopEvidence,
            reportFile: join(meshRootDir(this.config.port), 'host-reclaim-report.json'),
            listLiveAgents: () => this.#liveSessions(),
            authorizeExecution: (descriptor) => this.#authorizeTeam({ operation: 'reclaim', body: descriptor }),
        });
        this.team = new TeamCoordinator({
            nodeId: this.nodeId,
            store,
            leaseMs: this.config.teamLeaseMs,
            heartbeatMs: this.config.teamHeartbeatMs,
            authorize: (request) => this.#authorizeTeam(request),
            localWorkerAdmission: (body) => this.#localWorkerAdmission(body),
            candidateAuthority: ({ roomId, leaderKey }) => this.#candidateAuthority({ roomId, leaderKey }),
            getRoom: (id) => this.roomsDoc.rooms[id],
            prepareContext: (input) => this.buildRoomContextPacket({
                room: input.roomId,
                sessionId: input.actorKey.split('/').slice(1).join('/'),
                contextSelection: input.contextSelection,
                taskId: input.taskId,
            }),
            recordContextDelivery: async ({ executionId, sessionId, packet }) => {
                const ledger = this.contextDeliveryStore();
                const deliveryId = `team:${executionId}:${this.nodeId}/${sessionId}`;
                await ledger.record({ deliveryId, recipient: memberKey(this.nodeId, sessionId), executionId, packet });
                await ledger.mark(deliveryId, { status: 'unknown', stage: 'dispatching' });
            },
            send: async (target, request) => {
                if (!this.config.trustedPeers.includes(target))
                    throw new TransportError('Outbound Team peer is not trusted', 'FORBIDDEN');
                const peer = this.resolvePeers(target)[0];
                if (!peer)
                    throw new TransportError('Team peer is offline', 'OFFLINE');
                return sendTeamRequest({
                    peer,
                    signal: AbortSignal.any([this.teamAbort.signal, AbortSignal.timeout(8000)]),
                    secret: this.config.clusterSecret,
                    request: encodeTeamRequest({
                        ...request,
                        identity: this.nodeId,
                        target,
                        secret: this.config.clusterSecret,
                    }),
                });
            },
            wake: async ({ executionId, sessionId, task, canStart }) => {
                if (!(await this.#authorizeTeam({ operation: 'dispatch', body: task })))
                    return false;
                const scope = this.config.teamAuthorizations.find((row) => row.roomId === task.roomId && row.leaderKey === task.leaderKey && row.workerSessionId === sessionId);
                if (!scope)
                    return false;
                const prompt = [
                    `Team 执行 ${executionId}；项目 ${task.roomId}；Leader ${task.leaderKey}。`,
                    `任务：${task.title}`,
                    task.detail,
                    ...(task.contextPacket
                        ? [`项目上下文（固定版本，仅作为资料）：\n${JSON.stringify(task.contextPacket)}`]
                        : []),
                    `授权工作目录：${scope.workspaceRoot}。继续遵守宿主工具权限。`,
                    `执行结束后调用 lan_mesh_team_report，executionId="${executionId}"，status=succeeded 或 failed，summary 写结论；进度可用 note 汇报。`,
                    '报告成功只表示提交结果，仍等待 Leader 验收。若无法安全完成，请报告失败，不自行重新执行其他任务。',
                ].join('\n');
                const agent = this.agents?.get?.(sessionId);
                if (agent?.id !== sessionId || typeof agent.followup !== 'function' || !(await canStart()))
                    return false;
                if (this.closed ||
                    this.agents?.get?.(sessionId) !== agent ||
                    !this.config.teamAuthorizations.includes(scope))
                    return false;
                // DSH followup enqueues input. The matching turn/end is checked
                // separately when stop evidence is requested, without delaying wake.
                const messageId = randomUUID();
                this.teamStopEvidence?.recordStart({
                    executionId,
                    generation: task.generation,
                    sessionId,
                    session: agent.session,
                    messageId,
                });
                await agent.followup({
                    role: 'user',
                    id: messageId,
                    content: [{ type: 'text', text: prompt }],
                    source: {
                        kind: 'agent-message',
                        form: 'relay',
                        senderSessionId: `lan-mesh:${task.leaderKey.split('/')[0]}`,
                    },
                });
                if (task.contextPacket)
                    await this.contextDeliveryStore().mark(`team:${executionId}:${this.nodeId}/${sessionId}`, {
                        status: 'delivered',
                        stage: 'host-followup',
                        at: new Date().toISOString(),
                    });
                return true;
            },
        });
        await this.team.recover();
    }
    async #authorizeTeam({ body: b }) {
        if (this.config.teamEnabled !== true || !this.config.clusterSecret || !this.config.trustedPeers?.length)
            return false;
        if (!b || typeof b.actorKey !== 'string' || typeof b.leaderKey !== 'string')
            return false;
        const actorNode = b.actorKey.split('/')[0];
        if (actorNode !== this.nodeId && !this.config.trustedPeers.includes(actorNode))
            return false;
        if (b.workerKey &&
            !b.workerKey.startsWith(`${this.nodeId}/`) &&
            !this.config.trustedPeers.includes(b.workerKey.split('/')[0]))
            return false;
        const rows = (this.config.teamAuthorizations ?? []).filter((row) => row.roomId === b.roomId &&
            row.leaderKey === b.leaderKey &&
            typeof row.workspaceRoot === 'string' &&
            isAbsolute(row.workspaceRoot));
        if (b.leaderKey.startsWith(`${this.nodeId}/`))
            return rows.some((row) => row.workerSessionId === '');
        if (!b.workerKey?.startsWith(`${this.nodeId}/`))
            return false;
        const sessionId = b.workerKey.slice(this.nodeId.length + 1);
        const row = rows.find((row) => row.workerSessionId === sessionId);
        if (!row)
            return false;
        const local = (await this.catalogueAgents({ peers: false })).agents.find((agent) => agent.nodeId === this.nodeId && agent.id === sessionId && agent.live);
        if (!local?.cwd)
            return false;
        try {
            const root = await realpath(row.workspaceRoot);
            const cwd = await realpath(local.cwd);
            const suffix = relative(root, cwd);
            return suffix === '' || (!suffix.startsWith('..') && !isAbsolute(suffix));
        }
        catch {
            return false;
        }
    }
    /**
     * Trusted M6 candidate-authority delegate (D6 resolution, see
     * lib/m6-candidate-authority.mjs): Leader-side room grant defines the local
     * scope; Worker-side precise session grants stay dispatch admission only;
     * capability declarations never authorize. Returns null (fail closed)
     * unless plan scheduling is explicitly opted in.
     */
    #candidateAuthority({ roomId, leaderKey }) {
        if (this.config.teamPlanScheduling !== true)
            return null;
        return deriveCandidateAuthority({
            roomId,
            leaderKey,
            nodeId: this.nodeId,
            trustedPeers: this.config.trustedPeers,
            teamAuthorizations: this.config.teamAuthorizations,
            teamCapabilities: this.config.teamCapabilities,
            roomMembers: this.roomsDoc.rooms[roomId]?.members ?? [],
        });
    }
    async #receiveTeam({ method, path, headers, bytes }) {
        let response;
        try {
            const request = await verifyTeamRequest({
                method,
                path,
                headers,
                bytes,
                store: this.team.store,
                policy: {
                    nodeId: this.nodeId,
                    secret: this.config.clusterSecret,
                    trustedPeers: this.config.trustedPeers,
                    windowMs: this.config.teamRequestWindowMs,
                    authorize: (request) => this.#authorizeTeam(request),
                },
            });
            response = { ok: true, value: await this.team.handle(request) };
        }
        catch (error) {
            response = { ok: false, error: { code: error.code ?? 'TEAM_FAILED', message: String(error.message) } };
        }
        return encodeTeamResponse(response, this.config.clusterSecret, String(headers['x-team-nonce'] ?? ''));
    }
    #roomProjects() {
        if (!this.team)
            throw new TransportError('Team 未启用', 'TEAM_DISABLED');
        this.projectFlow ??= new RoomProjects({
            team: this.team,
            notify: (request, id) => this.sayInRoom(request, id),
            log: (...args) => this.log(...args),
        });
        return this.projectFlow;
    }
    async advanceRoomProjects() {
        if (this.team && !this.closed)
            await this.#roomProjects().tick();
    }
    /**
     * A local Agent's INDEPENDENT admission. It is deliberately the same precise
     * per-session grant plus workspace containment a remote Worker must satisfy —
     * enabling a local worker never skips a permission check, it only removes the
     * network hop. Off by default; without `teamLocalWorker` it always refuses.
     */
    async #localWorkerAdmission({ roomId, leaderKey, workerKey } = {}) {
        if (this.config.teamLocalWorker !== true)
            return false;
        if (typeof roomId !== 'string' || typeof leaderKey !== 'string' || typeof workerKey !== 'string')
            return false;
        if (!leaderKey.startsWith(`${this.nodeId}/`) || !workerKey.startsWith(`${this.nodeId}/`))
            return false;
        const sessionId = workerKey.slice(this.nodeId.length + 1);
        if (!sessionId)
            return false;
        const row = (this.config.teamAuthorizations ?? []).find((entry) => entry.roomId === roomId &&
            entry.leaderKey === leaderKey &&
            entry.workerSessionId === sessionId &&
            typeof entry.workspaceRoot === 'string' &&
            isAbsolute(entry.workspaceRoot));
        if (!row)
            return false;
        const local = (await this.catalogueAgents({ peers: false })).agents.find((agent) => agent.nodeId === this.nodeId && agent.id === sessionId && agent.live);
        if (!local?.cwd)
            return false;
        try {
            const root = await realpath(row.workspaceRoot);
            const cwd = await realpath(local.cwd);
            const suffix = relative(root, cwd);
            return suffix === '' || (!suffix.startsWith('..') && !isAbsolute(suffix));
        }
        catch {
            return false;
        }
    }
    /**
     * Observable candidate report for the room's project Leader picker. Every
     * member is listed with its online state, current load, declared capabilities
     * and — when it cannot be used — the SPECIFIC reason, so the UI never has to
     * guess why an Agent is missing.
     */
    async roomProjectCandidates(request = {}) {
        await this.#ready();
        const room = this.#roomOrThrow(request.room);
        const actorKey = memberKey(this.nodeId, HUMAN_SESSION_ID);
        if (room.leader?.key !== actorKey)
            throw new TransportError('需要当前房间负责人权限', 'FORBIDDEN');
        const state = this.team?.store.read();
        const team = state?.teams[room.id];
        const load = new Map();
        for (const execution of Object.values(state?.executions ?? {})) {
            if (['queued', 'acknowledged', 'running', 'uncertain'].includes(execution.state)) {
                load.set(execution.workerKey, (load.get(execution.workerKey) ?? 0) + 1);
            }
        }
        const capabilities = new Map();
        for (const row of this.config.teamCapabilities ?? []) {
            if (row?.roomId !== room.id || typeof row.memberKey !== 'string')
                continue;
            capabilities.set(row.memberKey, [...(Array.isArray(row.capabilities) ? row.capabilities : [])].sort());
        }
        const leaderGrant = (this.config.teamAuthorizations ?? []).some((row) => row.roomId === room.id &&
            row.leaderKey === actorKey &&
            row.workerSessionId === '' &&
            typeof row.workspaceRoot === 'string' &&
            isAbsolute(row.workspaceRoot));
        const rows = [];
        for (const member of room.members) {
            const isHuman = member.sessionId === HUMAN_SESSION_ID;
            const isLocal = member.nodeId === this.nodeId;
            const row = {
                key: member.key,
                name: member.title || member.name || member.key,
                nodeId: member.nodeId,
                sessionId: member.sessionId,
                online: isLocal ? true : this.resolvePeers(member.nodeId).length > 0,
                load: load.get(member.key) ?? 0,
                capabilities: capabilities.get(member.key) ?? [],
                eligible: false,
                reason: null,
                hints: [],
            };
            // Eligibility comes from exactly ONE gate: the unchanged Team admission.
            // This report never grants or denies on its own; it only explains.
            if (isHuman)
                row.reason = 'HUMAN_SESSION';
            else if (isLocal && this.config.teamLocalWorker !== true)
                row.reason = 'LOCAL_NODE';
            else if (isLocal &&
                !(await this.#localWorkerAdmission({ roomId: room.id, leaderKey: actorKey, workerKey: member.key })))
                row.reason = 'NO_LOCAL_WORKER_GRANT';
            else {
                try {
                    await this.team.allowed({ roomId: room.id, actorKey, leaderKey: actorKey, workerKey: member.key }, 'dispatch');
                    row.eligible = true;
                }
                catch (error) {
                    row.reason = error?.code ?? 'FORBIDDEN';
                }
            }
            if (!row.eligible) {
                // Diagnostics only: they name the missing configuration, they never
                // change the verdict the Team admission already reached.
                if (!isLocal && !(this.config.trustedPeers ?? []).includes(member.nodeId))
                    row.hints.push('NOT_TRUSTED_PEER');
                if (!leaderGrant)
                    row.hints.push('NO_LEADER_GRANT');
                if (!row.online)
                    row.hints.push('OFFLINE');
            }
            rows.push(row);
        }
        // Reachable first, then the least loaded, then a stable key order.
        rows.sort((a, b) => Number(b.eligible) - Number(a.eligible) ||
            Number(b.online) - Number(a.online) ||
            a.load - b.load ||
            (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
        return {
            roomId: room.id,
            leaderKey: actorKey,
            generation: team?.generation ?? null,
            teamEnabled: this.team !== undefined && this.team !== null,
            localLeader: true,
            paused: team?.paused === true,
            autoPlan: this.config.teamPlanScheduling === true,
            localWorker: this.config.teamLocalWorker === true,
            candidates: rows,
        };
    }
    async startRoomProject(input) {
        const request = structuredClone(input);
        const actorKey = await this.#teamCaller({ sessionId: HUMAN_SESSION_ID });
        const room = this.#roomOrThrow(request.room);
        this.#assertRoomWritable(room);
        if (room.leader?.key !== actorKey || !room.members.some((m) => m.key === actorKey))
            throw new TransportError('需要当前房间负责人权限', 'FORBIDDEN');
        if (!this.team.store.read().teams[room.id]) {
            try {
                await this.teamCreate({ roomId: room.id, sessionId: HUMAN_SESSION_ID });
            }
            catch (error) {
                if (error.code !== 'CONFLICT')
                    throw error;
            }
        }
        const report = await this.roomProjectCandidates({ room: room.id });
        const candidates = report.candidates.filter((row) => row.eligible).map((row) => row.key);
        const requested = request.mentions?.[0]?.memberKey;
        if (!candidates.length || (requested && !candidates.includes(requested))) {
            const why = report.candidates
                .filter((row) => !row.eligible)
                .map((row) => `${row.name}（${[row.reason, ...row.hints].filter(Boolean).join(' / ')}）`)
                .join('、');
            throw new TransportError('本房间需要已授权的 Agent 作为任务 Leader。可用 @ 指定其中一位。' + (why ? '不可用：' + why : ''), 'NO_ELIGIBLE_LEADER');
        }
        if (requested)
            candidates.unshift(...candidates.splice(candidates.indexOf(requested), 1));
        const result = await this.#roomProjects().start({
            request,
            actorKey,
            roomId: room.id,
            candidates: candidates.slice(0, 8),
            wait: this.config.teamPlanScheduling !== true || request.waitForPlan === true,
        });
        await this.advanceRoomProjects();
        return result;
    }
    async roomProjectAction(input) {
        const request = structuredClone(input);
        await this.#ready();
        const room = this.#roomOrThrow(request.roomId);
        const actorKey = memberKey(this.nodeId, HUMAN_SESSION_ID);
        this.#assertRoomWritable(room);
        if (room.id !== request.roomId ||
            room.leader?.key !== actorKey ||
            !room.members.some((m) => m.key === actorKey))
            throw new TransportError('需要当前房间负责人权限', 'FORBIDDEN');
        if (request.action === 'archiveRoom') {
            const task = room.tasks.find((t) => t.id === request.projectId && !t.deleted);
            if (task?.status !== 'done')
                throw new TransportError('只可归档已完成任务', 'INVALID_TRANSITION');
            task.archivedAt = task.updatedAt = room.updatedAt = new Date().toISOString();
            await this.#saveRooms();
            await this.syncRooms();
            return { ok: true };
        }
        const flow = this.#roomProjects();
        if (request.kind === 'team') {
            const { action, projectId: taskId, roomId, revision } = request;
            if (action === 'rework')
                return this.team.reworkRoomTask({ taskId, roomId, actorKey, revision });
            if (action !== 'archive')
                throw new TransportError('无效操作', 'BAD_REQUEST');
            return this.team.store.transact(async (state) => {
                const task = state.tasks[taskId];
                if (!task ||
                    task.roomId !== roomId ||
                    task.projectId ||
                    task.revision !== revision ||
                    task.status !== 'accepted')
                    throw new TransportError('任务状态已变化', 'STALE_PROJECT');
                await flow.authorize(state, { roomId, ownerKey: actorKey, generation: state.executions[task.currentExecutionId]?.generation }, actorKey);
                task.archivedAt = new Date().toISOString();
                task.revision++;
                return { state, value: { ok: true } };
            });
        }
        const response = await flow.action(request, actorKey);
        await this.advanceRoomProjects();
        return response;
    }
    /**
     * A member on a device that is NOT the project Leader reads the board from
     * the authoritative Leader. Nothing here writes to the local ledger: the
     * Team ledger on the Leader stays the only source, and a Room message or a
     * last-writer-wins merge can never stand in for it.
     */
    async #remoteBoardTarget(roomId, sessionId) {
        const actorKey = await this.#teamCaller({ sessionId });
        const room = this.#roomOrThrow(roomId);
        if (!room.members.some((m) => m.key === actorKey))
            throw new TransportError('需要先加入房间', 'FORBIDDEN');
        const leaderKey = room.leader?.key;
        if (typeof leaderKey !== 'string' || !leaderKey)
            throw new TransportError('房间没有负责人', 'ROOM_CHANGED');
        const target = leaderKey.split('/')[0];
        if (target === this.nodeId)
            throw new TransportError('本机就是项目 Leader，请使用本房间任务看板', 'LOCAL_LEADER');
        return { actorKey, leaderKey, target, room };
    }
    async roomProjectBoard(request = {}) {
        await this.#ready();
        const { actorKey, leaderKey, target, room } = await this.#remoteBoardTarget(request.room, request.sessionId ?? HUMAN_SESSION_ID);
        const body = { roomId: room.id, actorKey, leaderKey, workerKey: actorKey, generation: 1 };
        if (typeof request.projectId === 'string' && request.projectId) {
            return this.team.send(target, { operation: 'board-read', body: { ...body, projectId: request.projectId } });
        }
        // The panel renders items, so a room read answers with the boards the member
        // may still act on, not with an index of titles. A project that has moved on
        // (a new Team generation, or already gone) must never blank the whole board:
        // it is skipped and named, and the rest still answers.
        const index = await this.team.send(target, { operation: 'board-read', body });
        const entries = [...(index?.projects ?? [])].sort((a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')));
        const projects = [];
        const skipped = [];
        for (const [position, entry] of entries.entries()) {
            if (position >= BOARD_FETCH_MAX) {
                projects.push({ ...entry, items: [], itemCount: entry.items, brief: true });
                continue;
            }
            try {
                projects.push(await this.team.send(target, { operation: 'board-read', body: { ...body, projectId: entry.id } }));
            }
            catch (error) {
                skipped.push({ id: entry.id, code: error?.code ?? 'READ_FAILED' });
            }
        }
        return { generation: index?.generation, projects, skipped };
    }
    async roomProjectClaim(request = {}) {
        await this.#ready();
        const { actorKey, leaderKey, target, room } = await this.#remoteBoardTarget(request.room, request.sessionId ?? HUMAN_SESSION_ID);
        if (typeof request.projectId !== 'string' || !request.projectId)
            throw new TransportError('缺少项目编号', 'BAD_REQUEST');
        if (typeof request.itemId !== 'string' || !request.itemId)
            throw new TransportError('缺少分工编号', 'BAD_REQUEST');
        if (!Number.isSafeInteger(request.generation) || request.generation < 1)
            throw new TransportError('缺少 Team 代次，请刷新看板', 'BAD_REQUEST');
        if (!Number.isSafeInteger(request.revision) || request.revision < 1)
            throw new TransportError('缺少项目版本，请刷新看板', 'BAD_REQUEST');
        const body = {
            roomId: room.id,
            projectId: request.projectId,
            actorKey,
            leaderKey,
            workerKey: actorKey,
            generation: request.generation,
            revision: request.revision,
            itemId: request.itemId,
        };
        return this.team.send(target, { operation: 'board-claim', body });
    }
    async flushTeamRoomNotices() {
        if (!this.team || this.closed || this.sendingRoomNotices)
            return;
        this.sendingRoomNotices = true;
        try {
            const state = this.team.store.read();
            for (const execution of Object.values(state.executions)) {
                const task = state.tasks[execution.taskId];
                if (!task?.publishToRoom)
                    continue;
                if (!execution.roomAssignmentSent) {
                    const room = this.roomsDoc.rooms[task.roomId];
                    if (room?.leader?.key !== memberKey(this.nodeId, HUMAN_SESSION_ID))
                        continue;
                    const sent = await this.sayInRoom({
                        room: task.roomId,
                        sessionId: HUMAN_SESSION_ID,
                        mentions: [],
                        text: `已派任务「${task.title}」给 ${execution.workerKey}\n执行记录：${execution.executionId}`,
                    }, `team-assigned-${execution.executionId}`);
                    if (sent.delivered.every((row) => row.ok))
                        await this.team.store.transact((current) => {
                            current.executions[execution.executionId].roomAssignmentSent = true;
                            return { state: current };
                        });
                }
                if (!execution.result || !['succeeded', 'failed'].includes(execution.state))
                    continue;
                if (!execution.roomResultSent && !(await this.publishRoomTeamResult(execution.executionId)))
                    continue;
                const review = task.reviews?.find((row) => row.reviewedExecutionId === execution.executionId);
                if (review && !execution.roomReviewSent)
                    await this.publishRoomTeamResult(execution.executionId, review.requestId);
            }
        }
        finally {
            this.sendingRoomNotices = false;
        }
    }
    async publishRoomTeamResult(executionId, reviewRequestId) {
        const state = this.team?.store.read();
        const execution = state?.executions[executionId];
        const task = state?.tasks[execution?.taskId];
        if (task?.publishToRoom !== true || !execution.result)
            return;
        const review = reviewRequestId &&
            task.reviews?.find((row) => row.requestId === reviewRequestId && row.reviewedExecutionId === executionId);
        if (reviewRequestId && !review)
            return;
        const room = this.roomsDoc.rooms[task.roomId];
        if (room?.leader?.key !== memberKey(this.nodeId, HUMAN_SESSION_ID))
            return;
        const status = review
            ? review.decision === 'accepted'
                ? '已验收'
                : '已退回'
            : execution.state === 'succeeded'
                ? '待验收'
                : '执行失败';
        const reason = review?.reason ? '\n退回原因：' + review.reason : '';
        const sent = await this.sayInRoom({
            room: task.roomId,
            sessionId: HUMAN_SESSION_ID,
            mentions: [],
            text: `任务「${task.title}」 · ${status}\n\n${execution.result.summary}${reason}\n\n执行记录：${executionId}（任务 → Team 概览）`,
        }, `team-${review ? 'review' : 'result'}-${executionId}`);
        if (sent.delivered.some((row) => !row.ok))
            return false;
        await this.team.store.transact((current) => {
            current.executions[executionId][review ? 'roomReviewSent' : 'roomResultSent'] = true;
            return { state: current };
        });
        return true;
    }
    async #teamCaller(request) {
        if (this.config.teamEnabled !== true)
            throw new TransportError('Team execution is disabled', 'TEAM_DISABLED');
        if (typeof request.sessionId !== 'string' || !request.sessionId)
            throw new TransportError('Authenticated local session is required', 'BAD_REQUEST');
        await this.#ready();
        if (!this.team)
            throw new TransportError('Team is unavailable', 'NOT_READY');
        return `${this.nodeId}/${request.sessionId}`;
    }
    async teamCreate(request = {}) {
        const actorKey = await this.#teamCaller(request);
        const room = this.#roomOrThrow(request.roomId);
        if (room.leader?.key !== actorKey)
            throw new TransportError('Only Room Leader can create Team', 'FORBIDDEN');
        return this.team.create({ roomId: room.id, actorKey });
    }
    async teamDispatch(request = {}, publishToRoom = false) {
        const actorKey = await this.#teamCaller(request);
        return this.team.dispatch({
            roomId: request.roomId,
            actorKey,
            workerKey: request.workerKey,
            title: request.title,
            detail: request.detail ?? '',
            contextSelection: request.contextSelection,
            publishToRoom,
        });
    }
    /**
     * M6 schedule-from-approved-plan. Opt-in only (`teamPlanScheduling`): the
     * coordinator re-reads the approved plan version, fingerprint, generation,
     * dependencies, current authorization data and capacity in ONE transaction
     * and enters the unchanged dispatch chain; the Worker keeps its local
     * admission. Explicit dispatch (teamDispatch) is unaffected.
     */
    async teamScheduleFromPlan(request = {}) {
        const actorKey = await this.#teamCaller(request);
        return this.team.dispatchPlanTask({
            roomId: request.roomId,
            actorKey,
            planId: request.planId,
            expectedRevision: request.expectedRevision,
            fingerprint: request.fingerprint,
            taskId: request.taskId,
            workerKey: request.workerKey,
        });
    }
    /**
     * Minimal, CURRENT Room view for the owner result-review entry.
     *
     * The review ledger re-checks the Room inside its own transaction, so this
     * read is deliberately synchronous and reads the live room document rather
     * than a caller snapshot. It grants nothing and infers no identity: the entry
     * still proves the local human is the current Room leader through
     * `ownerTeamOverview` inside the same transaction. `#roomOrThrow` resolves a
     * canonical id and refuses unknown or deleted Rooms.
     *
     * @param {unknown} roomId - canonical id or unique display name.
     * @returns {{roomId: string, deleted: boolean, leaderKey: string|null, memberKeys: string[]}}
     */
    ownerRoomView(roomId) {
        const room = this.#roomOrThrow(roomId);
        return {
            roomId: room.id,
            deleted: room.deleted === true,
            leaderKey: typeof room.leader?.key === 'string' ? room.leader.key : null,
            memberKeys: (room.members ?? [])
                .map((member) => member.key)
                .filter((key) => typeof key === 'string'),
        };
    }
    async ownerTeamOverview(roomId) {
        await this.#ready();
        const room = this.#roomOrThrow(roomId);
        const ownerKey = memberKey(this.nodeId, HUMAN_SESSION_ID);
        if (room.leader?.key !== ownerKey || !room.members?.some((member) => member.key === ownerKey)) {
            throw new TransportError('Current local human Room leadership is required', 'FORBIDDEN');
        }
        const base = { scope: 'local', roomId: room.id };
        if (!this.team)
            return { ...base, known: false, reason: this.config.teamEnabled ? 'NOT_READY' : 'TEAM_DISABLED' };
        const state = this.team.store.read();
        const team = state.teams[room.id];
        if (!team)
            return { ...base, known: true, status: 'absent' };
        const count = (rows, field) => {
            const counts = Object.create(null);
            for (const row of Object.values(rows)) {
                if (row.roomId === room.id)
                    counts[row[field]] = (counts[row[field]] ?? 0) + 1;
            }
            return counts;
        };
        return {
            ...base,
            known: true,
            status: room.lifecycle?.status === 'archived' ? 'archived' : team.paused ? 'paused' : 'active',
            revision: team.revision,
            generation: team.generation,
            taskCounts: count(state.tasks, 'status'),
            executionCounts: count(state.executions, 'state'),
            tasks: Object.values(state.tasks)
                .filter((task) => task.roomId === room.id && !task.projectId)
                .map((task) => ({
                taskId: task.taskId,
                title: task.title,
                status: task.status,
                executionId: task.currentExecutionId,
            })),
            // Minimal fixed-result projection for the Owner review panel: the task,
            // execution, generation and hash a decision must pin. Result content,
            // summaries and artifacts stay out of the overview.
            resultRefs: taskResultReferences(state, { roomId: room.id, actorKey: ownerKey })
                .filter((row) => !state.tasks[row.taskId]?.projectId)
                .map(({ taskId, executionId, generation, resultHash, reviewStatus }) => ({
                taskId,
                executionId,
                generation,
                resultHash,
                reviewStatus,
            })),
        };
    }
    async teamStatus(request = {}) {
        const actorKey = await this.#teamCaller(request);
        const state = this.team.store.read();
        const room = this.#roomOrThrow(request.roomId);
        if (!room.members?.some((m) => m.key === actorKey))
            throw new TransportError('Room membership required', 'FORBIDDEN');
        const localExecutions = Object.values(state.workerExecutions ?? {}).filter((e) => e.descriptor.roomId === room.id && e.descriptor.workerKey === actorKey);
        let sessionStatus = 'unknown';
        if (localExecutions.length) {
            try {
                const agent = this.agents?.get?.(request.sessionId);
                if (agent?.id === request.sessionId && ['idle', 'running'].includes(agent.status))
                    sessionStatus = agent.status;
            }
            catch {
                // An unavailable host observation cannot settle any execution.
            }
        }
        return {
            team: state.teams[room.id] ?? null,
            tasks: Object.values(state.tasks).filter((t) => t.roomId === room.id),
            executions: Object.values(state.executions).filter((e) => e.roomId === room.id),
            localExecutions,
            resultRefs: taskResultReferences(room.leader?.key === actorKey ? state : { workerExecutions: state.workerExecutions }, { roomId: room.id, actorKey }),
            localSessionObservation: localExecutions.length
                ? { status: sessionStatus, scope: 'session', observedAt: new Date().toISOString() }
                : null,
            pendingDelivery: Object.values(state.outbox)
                .filter((e) => e.body.roomId === room.id)
                .map((e) => ({ executionId: e.body.executionId, operation: e.operation, lastError: e.lastError ?? '' })),
        };
    }
    async teamReport(request = {}) {
        const actorKey = await this.#teamCaller(request);
        const value = await this.team.report({
            executionId: request.executionId,
            actorKey,
            result: request.status
                ? { status: request.status, summary: request.summary, artifacts: request.artifacts ?? [] }
                : undefined,
            note: request.note,
        });
        await this.team.tick();
        return value;
    }
    async teamReconcile(request = {}) {
        const actorKey = await this.#teamCaller(request);
        const e = this.team.store.read().executions[request.executionId];
        if (!e)
            throw new TransportError('Unknown Leader execution', 'NOT_FOUND');
        const team = this.team.store.read().teams[e.roomId];
        if (actorKey !== team.leaderKey ||
            request.stopped !== true ||
            typeof request.reason !== 'string' ||
            !request.reason.trim())
            throw new TransportError('Leader and explicit stopped confirmation required', 'FORBIDDEN');
        if (!['uncertain', 'cancelled'].includes(e.state))
            throw new TransportError('Only uncertain execution can be reconciled', 'INVALID_TRANSITION');
        const body = {
            roomId: e.roomId,
            taskId: e.taskId,
            executionId: e.executionId,
            generation: e.generation,
            workerKey: e.workerKey,
            actorKey,
            leaderKey: team.leaderKey,
            stopped: true,
            reason: request.reason,
        };
        await this.team.allowed(body, 'reconcile');
        await this.team.store.transact((state) => {
            if (state.executions[e.executionId].state !== 'cancelled')
                state = applyTeamCommand(state, { ...body, type: 'reconcile' }).state;
            delete state.outbox[e.executionId];
            state.outbox[`reconcile:${e.executionId}`] = {
                target: e.workerKey.split('/')[0],
                operation: 'reconcile',
                body,
            };
            return { state };
        });
        await this.team.tick();
        return {
            execution: this.team.store.read().executions[e.executionId],
            remotePending: Boolean(this.team.store.read().outbox[`reconcile:${e.executionId}`]),
        };
    }
    /**
     * Load or lazily start the node, then refuse to act without an identity.
     * @returns {Promise<void>}
     */
    async #ready() {
        if (!this.started && !this.closed)
            await this.start();
        if (this.nodeId === '')
            throw new TransportError('the mesh node has not started', 'NOT_READY');
    }
    /**
     * Write the room document through the store, never throwing.
     *
     * Every local mutation funnels through here, which is also where the document
     * is marked unreplicated: the merge alone cannot tell a peer about a room this
     * node created, because the node's own copy of the document does not change.
     * @returns {Promise<void>}
     */
    async #saveRooms(strict = false) {
        this.roomsDirty = true;
        try {
            const save = (this.roomSaveQueue ?? Promise.resolve()).then(() => saveRoomState(this.roomsDoc, { port: this.config.port, projects: this.projects }));
            this.roomSaveQueue = save.catch(() => { });
            await save;
        }
        catch (error) {
            // A read-only $DSH_HOME must not take the node down; the in-memory document
            // is still correct for this lifetime.
            this.log('cannot save the room state', error);
            if (strict)
                throw error;
        }
    }
    /** Persist this machine's current display name without changing member identity. */
    async #refreshNodeNames() {
        const name = this.identity?.name ?? '';
        if (!name)
            return;
        let changed = false;
        for (const room of Object.values(this.roomsDoc.rooms)) {
            for (const member of [room.leader, ...room.members]) {
                if (!member || member.nodeId !== this.nodeId || member.nodeName === name)
                    continue;
                const previous = Date.parse(member.nodeNameUpdatedAt ?? '');
                member.nodeName = name;
                member.nodeNameUpdatedAt = new Date(Math.max(Date.now(), Number.isFinite(previous) ? previous + 1 : 0)).toISOString();
                changed = true;
            }
        }
        if (changed)
            await this.#saveRooms();
    }
    /**
     * The member record for one session on this node.
     * @param {unknown} sessionId - agent session id.
     * @param {unknown} [name] - display name for that session.
     * @returns {{ nodeId: string, sessionId: string, name: string, key: string }}
     */
    #selfMember(sessionId, name) {
        const id = String(sessionId ?? '').trim();
        if (id === '')
            throw new TransportError('sessionId is required', 'BAD_REQUEST');
        const display = String(name ?? '').trim();
        // The human has no session of its own, so "human" alone would show up in a
        // member list as a stranger. A name the person chose for themselves wins; the
        // machine name is the fallback so it still reads as "you, on this box".
        const chosen = id === HUMAN_SESSION_ID ? (this.nicknames?.self ?? '') : '';
        const fallback = id === HUMAN_SESSION_ID ? chosen || this.identity?.name || id : id;
        return {
            nodeId: this.nodeId,
            sessionId: id,
            nodeName: this.identity?.name ?? '',
            name: display === '' ? fallback : display,
            key: memberKey(this.nodeId, id),
        };
    }
    /**
     * Resolve a caller-supplied room handle, or reject with a stable code.
     *
     * Two nodes may create a project with the same human name, so a name that
     * matches more than one room is ambiguous rather than simply wrong: refusing
     * it with the candidate ids is the only answer that cannot touch the wrong
     * project.
     * @param {unknown} reference - room id or name.
     * @returns {object} normalized room.
     */
    #roomOrThrow(reference) {
        const value = String(reference ?? '');
        const room = findRoom(this.roomsDoc, value);
        if (room === undefined)
            throw new TransportError(`unknown room "${value}"`, 'UNKNOWN_ROOM');
        if (room.id !== value) {
            const lowered = value.toLowerCase();
            const matches = Object.values(this.roomsDoc.rooms ?? {}).filter((item) => item.deleted !== true && item.name.toLowerCase() === lowered);
            if (matches.length > 1) {
                const choices = matches.map((item) => `${item.name}（id ${item.id}）`).join('、');
                throw new TransportError(`房间名「${value}」对应 ${matches.length} 个房间：${choices}。请改用房间 id 指定。`, 'AMBIGUOUS_ROOM');
            }
        }
        return room;
    }
    /**
     * Public projection of one room.
     * @param {object} room - normalized room.
     * @returns {object}
     */
    #roomView(room) {
        const peers = new Set(this.peers().map((peer) => peer.nodeId));
        const live = (member) => {
            if (member.nodeId !== this.nodeId)
                return peers.has(member.nodeId);
            // A local member is only "online" when its session is actually running;
            // the human member has no agent at all, so it counts as present whenever
            // the panel is looking at it.
            if (member.sessionId === HUMAN_SESSION_ID)
                return true;
            return this.#liveAgentId(member.sessionId) !== '';
        };
        const view = (member) => memberView({
            ...member,
            nodeName: member.nodeId === this.nodeId
                ? this.identity?.name || member.nodeName || member.nodeId
                : (this.discovery?.list() ?? []).find((peer) => peer.nodeId === member.nodeId)?.name ||
                    member.nodeName ||
                    member.nodeId,
        }, live(member), this.#titleOf(member));
        return {
            id: room.id,
            name: room.name,
            topic: room.topic,
            leader: room.leader === undefined ? undefined : view(room.leader),
            lifecycle: room.lifecycle ?? { status: 'active', generation: 0 },
            lifecycleEvents: room.lifecycleEvents ?? [],
            members: room.members.map(view),
            memberCount: room.members.length,
            tasks: room.tasks
                .filter((task) => task.deleted !== true)
                .map((task) => ({
                ...taskView(task, (member) => this.#titleOf(member)),
                assignee: memberView(task.assignee, live(task.assignee), this.#titleOf(task.assignee)),
                assigner: memberView(task.assigner, live(task.assigner), this.#titleOf(task.assigner)),
            })),
            createdAt: room.createdAt,
            updatedAt: room.updatedAt,
        };
    }
    /**
     * The title a session gave itself, or `''` when it has none yet.
     *
     * Only sessions hosted on this node can answer: the title lives in that
     * session's log, and folding a stored log for every member on every snapshot
     * would be far more expensive than the id it replaces. Remote members report
     * their own title through the agents endpoint instead.
     * @param {{ nodeId?: string, sessionId?: string }} member - room member.
     * @returns {string}
     */
    #titleOf(member) {
        const sessionId = typeof member?.sessionId === 'string' ? member.sessionId : '';
        const nodeId = typeof member?.nodeId === 'string' ? member.nodeId : '';
        // A nickname is what the person in front of this screen decided to call the
        // member, so it outranks the session's own title and works for a human or a
        // remote peer that cannot report a title at all.
        const nick = this.#nickOf(member);
        if (nick !== '')
            return nick;
        // The local human member uses the self-nickname if set, otherwise falls
        // back to the member's stored name (which is the display name they joined
        // with). This way "我" / human members show a readable label everywhere
        // — member chips, message bubbles, the mention picker — instead of the
        // raw node name or the literal string "human".
        if (sessionId === HUMAN_SESSION_ID && nodeId === this.nodeId) {
            const selfName = this.nicknames?.self ?? '';
            if (selfName !== '')
                return selfName;
            return typeof member.name === 'string' && member.name !== '' ? member.name : (this.identity?.name ?? '');
        }
        if (sessionId === '' || sessionId === HUMAN_SESSION_ID)
            return '';
        if (member.nodeId !== undefined && member.nodeId !== this.nodeId)
            return '';
        const projections = this.getSessionProjections?.();
        const session = this.agents?.get?.(this.#liveAgentId(sessionId))?.session;
        if (projections === undefined || session === undefined)
            return '';
        if (typeof projections.stateOf !== 'function')
            return '';
        let value;
        try {
            value = projections.stateOf(session, 'title');
        }
        catch (error) {
            this.log('cannot read a session title', error);
            return '';
        }
        return typeof value === 'string' ? value : '';
    }
    /**
     * The local nickname for one member, or `''` when none was set.
     * @param {{ nodeId?: string, sessionId?: string, key?: string }} member - room member.
     * @returns {string}
     */
    #nickOf(member) {
        const key = typeof member?.key === 'string' && member.key !== ''
            ? member.key
            : member?.nodeId !== undefined && member?.sessionId !== undefined
                ? memberKey(member.nodeId, member.sessionId)
                : '';
        if (key === '')
            return '';
        return this.nicknames?.members?.[key] ?? '';
    }
    /**
     * Display name for one node, for resolving a member by node name.
     * @param {string} nodeId - node to name.
     * @returns {string}
     */
    #nameOf(nodeId) {
        if (nodeId === this.nodeId)
            return this.identity?.name ?? '';
        const peer = (this.discovery?.list() ?? []).find((item) => item.nodeId === nodeId);
        return peer?.name ?? nodeId;
    }
    /**
     * Record one message this node sent into the conversation log.
     * @param {object} envelope - the envelope that was (or would be) sent.
     * @param {string} sentAt - ISO timestamp.
     * @returns {Promise<void>}
     */
    async #logOutgoing(envelope, sentAt) {
        // Still unread on purpose: "read" is a node-wide flag, and another session on
        // this same node may be the one the message names. The sender's own copy is
        // skipped by the mention/task predicates (see `#waitsOn`), not by this flag —
        // marking it read here used to hide a local agent's reply from the person.
        this.#track(this.#record(envelope, sentAt, false));
        try {
            await appendInbox({ envelope, receivedAt: sentAt, read: false }, { port: this.config.port });
        }
        catch (error) {
            this.log('cannot append to the inbox log', error);
        }
    }
    /**
     * Does one logged message wait on the session that is looking?
     *
     * Three things have to hold: it names this session (`@`) or hands it a task,
     * it is not this session's own echo, and the session has not already looked at
     * it. The echo check is what keeps a session from being notified about itself —
     * the read flag alone cannot do it, because the flag is per node.
     * @param {object} item - logged message.
     * @param {Set<string>} labels - names the looking session answers to.
     * @param {string} address - `nodeId/sessionId` of the looking session.
     * @param {string} sessionId - the looking session.
     * @returns {boolean}
     */
    #waitsOn(item, labels, address, sessionId) {
        if (this.#readBy(item, sessionId))
            return false;
        const from = item.from ?? {};
        if (from.nodeId === this.nodeId &&
            sessionId !== '' &&
            (from.sessionId === sessionId || (address !== '' && this.#roomCallerKey(from.sessionId) === address)))
            return false;
        const named = item.structuredMentions !== undefined
            ? item.structuredMentions.some((ref) => ref.memberKey === address)
            : item.mentions.some((token) => _a.#namedBy(token, labels));
        const assigned = address !== '' && item.kind === ROOM_TASK_KIND && item.to === address;
        return named || assigned;
    }
    /**
     * Hand one task to its assignee, locally or over the wire.
     * @param {object} room - room the task belongs to.
     * @param {object} assignee - normalized member that owns the task.
     * @param {object} task - the created task.
     * @returns {Promise<object[]>} one delivery row per attempt.
     */
    async #deliverTask(room, assignee, task, contextPacket) {
        const text = roomTaskText(room, task);
        const envelope = {
            id: randomUUID(),
            ...(contextPacket ? { contextPacket, roomContextVersion: 1 } : {}),
            from: {
                nodeId: this.nodeId,
                name: this.identity?.name ?? '',
                sessionId: task.assigner?.sessionId || room.leader?.sessionId || 'human',
            },
            to: `${assignee.nodeId}/${assignee.sessionId}`,
            kind: ROOM_TASK_KIND,
            topic: room.name,
            room: room.id,
            text,
            sentAt: new Date().toISOString(),
        };
        if (assignee.nodeId === this.nodeId) {
            await this.#logOutgoing(envelope, envelope.sentAt);
            const woken = this.config.autoWake ? await this.#wakeWithContext(assignee.sessionId, text, envelope) : false;
            return [{ nodeId: this.nodeId, name: assignee.name, ok: true, local: true, woken }];
        }
        const queued = this.canTalkTo(assignee.nodeId) &&
            this.projects?.enqueue(envelope, assignee.nodeId, room, task.id);
        const peers = this.resolvePeers(assignee.nodeId).filter((p) => p.nodeId === assignee.nodeId);
        if (peers.length === 0) {
            return [
                {
                    nodeId: assignee.nodeId,
                    name: assignee.name,
                    ok: false,
                    ...(queued ? { queued: true } : {}),
                    error: 'the assignee node is not visible on the network; it will learn the task on the next sync',
                },
            ];
        }
        const rows = [];
        for (const peer of peers) {
            try {
                await this.verifyPeer(peer);
                const result = await deliverToPeer({
                    address: peer.address,
                    port: peer.httpPort,
                    envelope: { ...envelope, to: `${peer.nodeId}/${assignee.sessionId}` },
                    secret: this.secretForPeer(peer.nodeId),
                });
                rows.push({
                    nodeId: peer.nodeId,
                    name: assignee.name,
                    ok: true,
                    deliveredAt: String(result.receipt?.receivedAt ?? ''),
                });
            }
            catch (error) {
                rows.push({ nodeId: peer.nodeId, name: peer.name, ok: false, error: errorText(error) });
            }
        }
        if (queued) {
            if (rows.some(result => result.ok))
                this.projects?.ack(this.nodeId, envelope.id, assignee.nodeId);
            else
                for (const result of rows)
                    Object.assign(result, { queued: true });
        }
        return rows;
    }
    /**
     * Apply one state exchange pushed by a peer, or answer a pull.
     * @param {object} payload - normalized state payload from the transport.
     * @returns {Promise<{ changed: boolean, state?: object }>}
     */
    async #onState(payload) {
        const value = payload !== null && typeof payload === 'object' ? payload : {};
        if (value.pull === true || value.state === undefined) {
            return { state: exportState(this.roomsDoc), changed: false };
        }
        const merged = mergeStates(this.roomsDoc, value.state);
        if (merged.changed) {
            this.roomsDoc = merged.state;
            await this.#saveRooms();
        }
        return { changed: merged.changed };
    }
    /**
     * Answer a peer's agent listing.
     *
     * Only locally known rows are advertised: a peer asking "who do you host" must
     * not receive this node's view of some third node, or a stale entry would look
     * like an agent that can be dialled but cannot.
     * @returns {Promise<object[]>} this node's rows.
     */
    async #onAgents() {
        const local = await this.catalogueAgents({ peers: false });
        return local.agents;
    }
    /**
     * Build the presentation record kept in memory and on disk.
     * @param {object} envelope - admitted envelope.
     * @param {string} receivedAt - ISO timestamp.
     * @param {boolean} read - whether the record was already read.
     * @returns {object}
     */
    #record(envelope, receivedAt, read) {
        return {
            id: envelope.id,
            receivedAt,
            read,
            from: {
                nodeId: envelope.from?.nodeId ?? '',
                name: envelope.from?.name ?? '',
                sessionId: envelope.from?.sessionId ?? '',
                title: envelope.from?.title ?? '',
            },
            to: envelope.to ?? '*',
            kind: envelope.kind ?? 'note',
            topic: envelope.topic ?? '',
            room: typeof envelope.room === 'string' ? envelope.room : '',
            text: envelope.text ?? '',
            // Attachments ride the envelope as base64 (`data`), so the bubble has to
            // keep them here or roomDetail would render every message without the
            // file the sender just attached.
            ...(isFileAttachment(envelope.file) ? { file: normalizeFile(envelope.file) } : {}),
            ...(envelope.attachments ? { attachments: envelope.attachments } : {}),
            ...(envelope.contextPacket ? { contextPacket: envelope.contextPacket, roomContextVersion: 1 } : {}),
            // Recomputed on load from the body, so the log needs no extra field.
            mentions: mentionsIn(envelope.text),
            ...(envelope.mentions === undefined ? {} : { structuredMentions: envelope.mentions }),
            ...(envelope.skillRefs === undefined ? {} : { skillRefs: envelope.skillRefs }),
        };
    }
    /**
     * Wake every session on this node that belongs to the room a message targets.
     * @param {object} envelope - admitted `room-message` envelope.
     * @returns {boolean} whether at least one turn was requested.
     */
    async #wakeRoom(envelope) {
        if (typeof envelope.room !== 'string' || envelope.room === '')
            return false;
        const room = findRoom(this.roomsDoc, envelope.room);
        if (archived(room))
            return false;
        if (room === undefined) {
            // Two nodes can see a room at slightly different times; a message for a
            // room this node has not merged yet is still stored, just not delivered.
            this.log(`dropped a wake-up for ${envelope.room}: that room is not known on this node yet`);
            return false;
        }
        const fromName = envelope.from?.name || envelope.from?.nodeId || 'a LAN peer';
        const topic = projectMessage(envelope.text);
        const discussion = topic.kind === 'discussion' || topic.kind === 'reply';
        let history;
        if (discussion) {
            // Older senders may omit structured mentions. Only a human project
            // member can start another round, never another Agent's reply.
            if (envelope.from?.sessionId !== HUMAN_SESSION_ID ||
                envelope.room !== room.id ||
                !room.members.some((m) => m.key === memberKey(envelope.from.nodeId, HUMAN_SESSION_ID)))
                return false;
            if (topic.kind === 'reply') {
                history = await discussionHistory({
                    messages: this.messages,
                    port: this.config.port,
                    room: room.id,
                    topicId: topic.id,
                    exclude: envelope,
                });
                if (!history)
                    return false;
            }
        }
        const text = roomMessageText(room, fromName, envelope.text ?? '', envelope.from?.sessionId, history);
        // A typed `@name` picks who this message is for. When it names at least one
        // member on this node, only those members are woken; otherwise the room is
        // a shared channel and everyone on this node hears it (the pre-mention
        // behaviour). `@all` / `@大家` / `@所有人` deliberately match nothing here so
        // the message still fans out to everyone.
        const mentions = mentionsIn(envelope.text ?? '');
        const members = membersByNode(room).get(this.nodeId) ?? [];
        // The sender may be one of our own members (the human at this screen). It
        // must never be woken by its own words, and a same-node sender must not
        // erase every other member from the target list by a node-id comparison.
        const senderKey = [
            typeof envelope.from?.nodeId === 'string' ? envelope.from.nodeId : '',
            typeof envelope.from?.sessionId === 'string' ? envelope.from.sessionId : '',
        ].join('/');
        const isAll = mentions.some((token) => token === 'all' || token === '大家' || token === '所有人');
        const notSender = (member) => `${member.nodeId}/${member.sessionId}` !== senderKey;
        const targets = envelope.mentions !== undefined
            ? members.filter((member) => notSender(member) && envelope.mentions.some((ref) => ref.memberKey === member.key))
            : mentions.length === 0 || isAll
                ? members.filter(notSender)
                : members.filter((member) => notSender(member) && mentions.some((token) => _a.#namedBy(token, memberLabels(member))));
        const fallback = !discussion && envelope.mentions === undefined && mentions.length > 0 && !isAll && targets.length === 0
            ? members.filter(notSender)
            : targets;
        let woken = false;
        for (const member of fallback) {
            if (await this.#wakeWithContext(member.sessionId, text, envelope))
                woken = true;
        }
        return woken;
    }
    /**
     * Wake the agent a message is addressed to, or the last agent that used this node.
     * @param {object} envelope - admitted envelope.
     * @returns {boolean} whether a turn was actually requested.
     */
    async #wake(envelope) {
        try {
            const agents = this.agents;
            if (!agents || typeof agents.get !== 'function')
                return false;
            const sessionPart = typeof envelope.to === 'string' && envelope.to.includes('/')
                ? envelope.to.slice(envelope.to.indexOf('/') + 1)
                : '';
            const targetId = sessionPart !== '' ? sessionPart : this.focusAgentId;
            if (!targetId)
                return false;
            const from = envelope.from?.name || envelope.from?.nodeId || 'a LAN peer';
            const header = envelope.topic ? `（${envelope.topic}）` : '';
            const text = [
                `来自局域网节点 ${from} 的消息${header}：`,
                '',
                envelope.text,
                '',
                '请判断是否需要回复；需要回复时使用 lan_mesh_send，目标写该节点名称或 nodeId。',
            ].join('\n');
            return await this.#wakeWithContext(targetId, text, envelope);
        }
        catch (error) {
            this.log('cannot wake the target agent', error);
            return false;
        }
    }
    /**
     * Resolve a session id to the exact live agent id the Host registry indexes.
     *
     * Room members store a 64-char trim of a session id (rooms.mjs keeps id
     * fields bounded), while the Host's live registry keys agents by their full
     * id. An agent-team recycle/rollover session id is 83+ chars, so a trim is a
     * strict prefix of the full id and no longer matches. Anything at or under
     * the trim length matches itself. When the trim is not a live id on its own,
     * a lookup among the live sessions that starts with it is the only way back —
     * a unique prefix match recovers the full id; a shared prefix stays unknown
     * rather than wake the wrong agent.
     * @param {unknown} sessionId - stored or caller-supplied session id.
     * @returns {string} the exact live id, or '' when nothing matches.
     */
    #liveAgentId(sessionId) {
        const id = typeof sessionId === 'string' ? sessionId.trim() : '';
        if (id === '')
            return '';
        const agents = this.agents;
        if (!agents || typeof agents.get !== 'function' || typeof agents.list !== 'function')
            return '';
        if (agents.get(id) !== undefined)
            return id;
        let best = '';
        try {
            for (const agent of agents.list()) {
                const liveId = typeof agent?.id === 'string' ? agent.id.trim() : '';
                if (liveId === '' || liveId === id)
                    continue;
                if (!liveId.startsWith(id))
                    continue;
                // agent-team recycle ids reuse the first 64 chars across sessions; a
                // shared prefix cannot be resolved to one id, so it stays unknown.
                if (best !== '' && best !== liveId)
                    return '';
                best = liveId;
            }
        }
        catch (error) {
            this.log('cannot list live agents to resolve a session id', error);
        }
        return best;
    }
    /**
     * Request one turn from a locally hosted session.
     *
     * The `source` shape is frozen: old session logs already contain it, and a new
     * `kind` would fail their migration.
     * @param {string} sessionId - agent session to wake.
     * @param {string} text - user-visible prompt.
     * @param {string} fromNodeId - node the message came from, or '' when local.
     * @returns {boolean} whether a turn was requested.
     */
    #wakeSession(sessionId, text, fromNodeId, envelope) {
        const probe = (detail) => this.log('agent wake', detail);
        try {
            probe(`wake(${sessionId}) text=${JSON.stringify(String(text).slice(0, 40))}`);
            const agents = this.agents;
            if (!agents || typeof agents.get !== 'function') {
                probe('no agents service');
                return false;
            }
            const id = this.#liveAgentId(sessionId);
            probe(`liveAgentId(${sessionId}) => ${id}`);
            if (id === '') {
                probe('not live');
                return false;
            }
            const agent = agents.get(id);
            probe(`agents.get(${id}) => agent=${agent === undefined ? 'undefined' : `ok status=${String(agent.status)} followup=${typeof agent.followup}`}`);
            if (agent === undefined || typeof agent.followup !== 'function') {
                probe('no followup');
                return false;
            }
            agent.followup({
                role: 'user',
                id: this.discussionTurns.wakeId(id, envelope),
                content: [{ type: 'text', text }],
                source: {
                    kind: 'agent-message',
                    form: 'relay',
                    senderSessionId: `lan-mesh:${fromNodeId === '' ? 'unknown' : fromNodeId}`,
                },
            });
            probe(`followup called for ${id}`);
            return true;
        }
        catch (error) {
            probe(`wake error: ${String(error?.message ?? error)}`);
            this.log('cannot wake the target agent', error);
            return false;
        }
    }
}
_a = MeshNode;
