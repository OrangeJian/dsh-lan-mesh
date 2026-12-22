// Generated from src/lib/team-coordinator.mts by scripts/build-typescript.mjs
import { validTaskResultRefs } from './task-result-context.mjs';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { applyTeamCommand, teamId, teamMember, canonicalTeamJson } from './team-state.mjs';
import { verifyPlanRecord } from './m6-plan-ledger.mjs';
import { validatePlanDeps } from './m6-plan-dag.mjs';
import { filterWorkerCandidates } from './m6-worker-candidates.mjs';
import { checkProjectJob, recordVolunteer, projectBoardFor, projectBoardList, claimProjectItem, } from './room-projects.mjs';
function fail(code) {
    throw Object.assign(new Error(code), { code });
}
function nodeOf(key) {
    return key.split('/')[0];
}
const active = new Set(['received', 'starting', 'running', 'uncertain']);
/** Reliable explicit dispatch; no automatic retry of an uncertain execution. */
export class TeamCoordinator {
    constructor({ nodeId, store, send, wake, authorize, getRoom, prepareContext, recordContextDelivery, candidateAuthority, localWorkerAdmission, leaseMs = 90000, heartbeatMs = 20000, clock = { wallNow: Date.now, monotonicNow: () => performance.now() }, }) {
        if (!Number.isSafeInteger(leaseMs) ||
            leaseMs < 1000 ||
            !Number.isSafeInteger(heartbeatMs) ||
            heartbeatMs < 250 ||
            heartbeatMs >= leaseMs / 2)
            fail('BAD_CONFIG');
        Object.assign(this, {
            nodeId,
            store,
            send,
            wake,
            authorize,
            getRoom,
            prepareContext,
            recordContextDelivery,
            candidateAuthority,
            localWorkerAdmission,
            clock,
            leaseMs,
            heartbeatMs,
        });
        this.permissions = new Map();
        this.closed = false;
        this.ticking = null;
    }
    /**
     * A local Agent is NOT a shortcut. It needs its own independent admission —
     * the same precise session grant plus workspace containment a remote worker
     * gets — and the request still travels the unchanged signed worker-side
     * `handle()` path. Only the network hop is skipped.
     */
    async #admitLocalWorker(body) {
        // "Local" means the Leader AND the Worker run in this one process. A normal
        // remote worker never reaches this gate.
        if (nodeOf(body.workerKey) !== this.nodeId || nodeOf(body.leaderKey) !== this.nodeId)
            return false;
        if (typeof this.localWorkerAdmission !== 'function')
            return false;
        try {
            return ((await this.localWorkerAdmission({
                roomId: body.roomId,
                leaderKey: body.leaderKey,
                workerKey: body.workerKey,
            })) === true);
        }
        catch {
            return false;
        }
    }
    // A local target keeps every admission check; only the socket is skipped.
    #deliver(target, request) {
        return target === this.nodeId ? this.handle(request) : this.send(target, request);
    }
    async command(command) {
        return this.store.transact((state) => applyTeamCommand(state, command, { now: this.clock.wallNow() }));
    }
    async allowed(body, operation) {
        if (this.closed)
            fail('CLOSED');
        if (!(await this.authorize({ body, operation })))
            fail('FORBIDDEN');
        if (this.closed)
            fail('CLOSED');
        const room = this.getRoom(body.roomId);
        if (room?.lifecycle?.status === 'archived' && ['create', 'dispatch', 'start'].includes(operation))
            fail('ROOM_ARCHIVED');
        const leaderKey = body.leaderKey ?? this.store.read().teams[body.roomId]?.leaderKey;
        if (!room || room.deleted || room.leader?.key !== leaderKey)
            fail('ROOM_CHANGED');
        if (body.workerKey && !room.members?.some((m) => m.key === body.workerKey))
            fail('ROOM_CHANGED');
        return true;
    }
    async create({ roomId, actorKey, contextSelection }) {
        await this.allowed({ roomId, actorKey, leaderKey: actorKey }, 'create');
        validateSelection(contextSelection);
        return this.command({ type: 'create-team', roomId, actorKey, leaderKey: actorKey, contextSelection });
    }
    async dispatch(input) {
        if (this.closed)
            fail('CLOSED');
        const team = this.store.read().teams[input.roomId];
        if (!team || input.actorKey !== team.leaderKey)
            fail('FORBIDDEN');
        await this.allowed({ ...input, leaderKey: team.leaderKey }, 'dispatch');
        if (nodeOf(input.workerKey) === this.nodeId &&
            !(await this.#admitLocalWorker({ ...input, leaderKey: team.leaderKey })))
            fail('REMOTE_WORKER_REQUIRED');
        validateSelection(input.contextSelection);
        const taskId = input.taskId ?? this.store.read().executions[input.executionId]?.taskId ?? randomUUID();
        const executionId = input.executionId ?? randomUUID();
        const existing = this.store.read().executions[executionId]?.descriptor;
        if (existing) {
            if (existing.roomId !== input.roomId ||
                existing.taskId !== taskId ||
                existing.workerKey !== input.workerKey ||
                existing.title !== input.title ||
                existing.detail !== (input.detail ?? ''))
                fail('CONFLICT');
            await this.tick();
            return structuredClone(existing);
        }
        let contextPacket;
        const selection = input.contextSelection ?? team.contextSelection;
        if (selection) {
            if (!this.prepareContext)
                fail('CONTEXT_UNAVAILABLE');
            contextPacket = structuredClone(await this.prepareContext({ ...input, contextSelection: selection, taskId, executionId }));
            validatePacket(contextPacket, input.roomId);
        }
        if (this.closed)
            fail('CLOSED');
        const descriptor = await this.store.transact(async (state) => {
            if (input.projectId) {
                await this.allowed({ ...input, leaderKey: team.leaderKey }, 'dispatch');
                checkProjectJob(state, input);
            }
            const c = { ...input, taskId, executionId, generation: team.generation };
            let result = applyTeamCommand(state, { ...c, type: 'create-task' }, { now: this.clock.wallNow() });
            result = applyTeamCommand(result.state, { ...c, type: 'queue', leaseMs: this.leaseMs }, { now: this.clock.wallNow() });
            const body = {
                roomId: input.roomId,
                actorKey: team.leaderKey,
                leaderKey: team.leaderKey,
                generation: team.generation,
                workerKey: input.workerKey,
                taskId,
                executionId,
                title: input.title,
                detail: input.detail ?? '',
                ...(contextPacket ? { contextPacket } : {}),
            };
            result.state.executions[executionId].descriptor = structuredClone(body);
            if (input.projectId)
                result.state.tasks[taskId].projectId = input.projectId;
            if (input.publishToRoom === true)
                result.state.tasks[taskId].publishToRoom = true;
            result.state.outbox[executionId] = { target: nodeOf(input.workerKey), operation: 'dispatch', body };
            return { state: result.state, value: body };
        });
        await this.tick();
        return descriptor;
    }
    async reworkRoomTask({ roomId, actorKey, taskId, revision }) {
        const executionId = randomUUID();
        await this.store.transact(async (state) => {
            const task = state.tasks[taskId], team = state.teams[roomId];
            if (!task ||
                task.roomId !== roomId ||
                task.projectId ||
                !task.publishToRoom ||
                team?.leaderKey !== actorKey ||
                task.revision !== revision ||
                task.dependsOn?.length ||
                !['failed', 'ready'].includes(task.status))
                fail('STALE_PROJECT');
            const prior = task.currentExecutionId ? state.executions[task.currentExecutionId] : undefined;
            if (!prior || team.generation !== prior.generation)
                fail('STALE_GENERATION');
            const reason = task.reviews?.find((r) => r.reviewedExecutionId === prior.executionId)?.reason;
            const body = {
                ...prior.descriptor,
                executionId,
                detail: (reason ? '退回要求：' + reason + '\n' : '') + task.detail,
            };
            body.detail = body.detail.slice(0, 4000);
            await this.allowed(body, 'dispatch');
            const result = applyTeamCommand(state, { ...body, type: 'queue', leaseMs: this.leaseMs }, { now: this.clock.wallNow() });
            result.state.executions[executionId].descriptor = structuredClone(body);
            result.state.outbox[executionId] = { target: nodeOf(task.workerKey), operation: 'dispatch', body };
            return { state: result.state };
        });
        await this.tick();
        return { executionId };
    }
    /**
     * M6 schedule-from-approved-plan (opt-in; opt-in gate lives in the host
     * config, not here). ONE transaction re-reads the authoritative inputs the
     * handoff requires before entering the EXISTING dispatch chain:
     *   approved plan version (planId + revision + fingerprint), the approval
     *   record, Team generation, the dependency gate against the CURRENT task
     *   snapshot, current authorization + capability data (via the trusted
     *   `candidateAuthority` delegate, consulted INSIDE the transaction) and
     *   M1 single-slot capacity (`uncertain` occupies, via the unchanged
     *   reducer `queue` checks). The Worker keeps its existing local admission;
     *   nothing here weakens replay, revocation or restart semantics.
     *
     * Rework after a rejected execution still gets a NEW executionId (attempt
     * increments) because `queue` is the unchanged reducer path.
     *
     * Approved-spec binding: the dispatch body is built from the approved
     * `planTask`, never from `state.tasks[taskId]`. If a taskId was already
     * materialized by an EARLIER approved version, a changed title/detail/
     * dependsOn is refused with TASK_SPEC_CONFLICT before anything is written,
     * because the reducer cannot safely re-spec an existing task.
     *
     * @param {object} input { roomId, actorKey, planId, expectedRevision,
     *   fingerprint, taskId, workerKey? } — `workerKey` optional; when absent
     *   the first filter-recommended candidate is used (deterministic order).
     */
    async dispatchPlanTask(input) {
        if (this.closed)
            fail('CLOSED');
        if (!input || typeof input !== 'object')
            fail('BAD_REQUEST');
        const roomId = teamId(input.roomId);
        const actorKey = teamMember(input.actorKey);
        const planId = teamId(input.planId);
        const taskId = teamId(input.taskId);
        if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 1)
            fail('BAD_REQUEST');
        if (typeof input.fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(input.fingerprint))
            fail('BAD_REQUEST');
        if (input.workerKey !== undefined)
            teamMember(input.workerKey);
        if (typeof this.candidateAuthority !== 'function')
            fail('CANDIDATES_UNAVAILABLE');
        const body = await this.store.transact(async (state) => {
            const team = state.teams[roomId];
            if (!team || actorKey !== team.leaderKey)
                fail('FORBIDDEN');
            if (team.paused)
                fail('PAUSED');
            // Approved-version fence: the ledger record is the only source.
            const plan = state.plans?.[planId];
            if (!plan || plan.roomId !== roomId)
                fail('NOT_FOUND');
            verifyPlanRecord(plan);
            if (!plan.approval)
                fail('PLAN_NOT_APPROVED');
            if (plan.generation !== team.generation)
                fail('STALE_GENERATION');
            if (plan.revision !== input.expectedRevision || plan.fingerprint !== input.fingerprint)
                fail('APPROVAL_BINDING_MISMATCH');
            // The approved plan version is the ONLY authoritative spec for THIS
            // dispatch. Validate it once, for both new and reused taskIds.
            const planTask = plan.tasks.find((task) => task && task.taskId === taskId);
            if (!planTask)
                fail('NOT_FOUND');
            if (typeof planTask.title !== 'string' || !planTask.title.trim() || planTask.title.length > 200)
                fail('BAD_PLAN_TASK');
            const specTitle = planTask.title.trim();
            const specDetail = planTask.detail ?? '';
            if (typeof specDetail !== 'string' || specDetail.length > 4000)
                fail('BAD_PLAN_TASK');
            const specDeps = planTask.dependsOn ?? [];
            // Reusing a taskId materialized by an EARLIER approved version must never
            // send that older spec. applyTeamCommand has NO "update task spec"
            // command (create-task fails CONFLICT on an existing id), so rewriting
            // state.tasks[taskId] here would bypass dependsOnOf's same-Room/acyclic
            // checks, skip the revision bump, and detach an already-accepted review
            // from the spec it actually approved. Refuse BEFORE any state is written:
            // store.transact rolls back, so executions/outbox/reviews stay untouched.
            const existingTask = state.tasks[taskId];
            if (existingTask &&
                (existingTask.title !== specTitle ||
                    (existingTask.detail ?? '') !== specDetail ||
                    !sameDependencies(existingTask.dependsOn ?? [], specDeps)))
                fail('TASK_SPEC_CONFLICT');
            // Dependency gate from the CURRENT Team snapshot; a plan's self-declared
            // status is never trusted (the DAG helper reads knownTasks only).
            const dag = validatePlanDeps(plan.tasks, { roomId, knownTasks: state.tasks });
            if (!dag.ok)
                fail(dag.errors[0]?.code ?? 'BAD_PLAN');
            if (!dag.dispatchable.includes(taskId))
                fail('DEPENDENCY_NOT_ACCEPTED');
            // Current authorization + capability data, re-derived INSIDE the
            // transaction. A missing/refusing delegate fails closed.
            const authority = await this.candidateAuthority({ roomId, leaderKey: team.leaderKey });
            if (!authority)
                fail('CANDIDATES_UNAVAILABLE');
            const filter = filterWorkerCandidates({
                authorizations: authority.authorizations,
                profiles: authority.profiles,
                executions: state.executions,
                task: { requiredCapabilities: planTask.requiredCapabilities ?? [] },
            });
            const worker = input.workerKey ?? filter.recommended[0];
            if (!worker || !filter.recommended.includes(worker))
                fail('NO_DISPATCHABLE_CANDIDATE');
            if (nodeOf(worker) === this.nodeId)
                fail('REMOTE_WORKER_REQUIRED');
            // Unchanged Room/ACL/generation admission for the concrete dispatch.
            await this.allowed({ roomId, actorKey, leaderKey: team.leaderKey, workerKey: worker }, 'dispatch');
            // Materialize the Team task from the approved plan spec if absent.
            if (!state.tasks[taskId]) {
                state = applyTeamCommand(state, {
                    type: 'create-task',
                    roomId,
                    actorKey,
                    generation: team.generation,
                    taskId,
                    workerKey: worker,
                    title: planTask.title,
                    detail: specDetail,
                    dependsOn: specDeps,
                }, { now: this.clock.wallNow() }).state;
            }
            else if (state.tasks[taskId].workerKey !== worker) {
                fail('TASK_CONFLICT');
            }
            // Existing dispatch chain: NEW executionId, capacity + dependency checks
            // re-run by the reducer inside this same transaction.
            const executionId = randomUUID();
            state = applyTeamCommand(state, {
                type: 'queue',
                roomId,
                actorKey,
                generation: team.generation,
                taskId,
                executionId,
                leaseMs: this.leaseMs,
            }, { now: this.clock.wallNow() }).state;
            // Bind the dispatch itself to the APPROVED spec, never to a possibly
            // stale state.tasks[taskId]. The equality gate above guarantees both agree.
            const dispatchBody = {
                roomId,
                actorKey: team.leaderKey,
                leaderKey: team.leaderKey,
                generation: team.generation,
                workerKey: worker,
                taskId,
                executionId,
                title: specTitle,
                detail: specDetail,
            };
            state.executions[executionId].descriptor = structuredClone(dispatchBody);
            state.outbox[executionId] = {
                target: nodeOf(worker),
                operation: 'dispatch',
                body: structuredClone(dispatchBody),
            };
            return { state, value: structuredClone(dispatchBody) };
        });
        await this.tick();
        return body;
    }
    async handle(request) {
        if (this.closed)
            fail('CLOSED');
        const { operation, body: b } = request;
        if (operation === 'board-read' || operation === 'board-claim')
            return this.#board(operation, b);
        await this.allowed(b, operation);
        if (operation === 'dispatch') {
            teamId(b.executionId);
            teamId(b.taskId);
            teamMember(b.workerKey);
            if (b.contextPacket !== undefined)
                validatePacket(b.contextPacket, b.roomId);
            if (b.actorKey !== b.leaderKey ||
                nodeOf(b.workerKey) !== this.nodeId ||
                b.generation !== 1 ||
                !b.executionId ||
                !b.taskId ||
                typeof b.title !== 'string' ||
                b.title.length > 200 ||
                typeof b.detail !== 'string' ||
                b.detail.length > 4000)
                fail('BAD_REQUEST');
            // Defense in depth: a local worker re-proves its own precise admission
            // here, so an in-process loopback can never widen it.
            if (nodeOf(b.leaderKey) === this.nodeId && !(await this.#admitLocalWorker(b)))
                fail('FORBIDDEN');
            return this.store.transact((state) => {
                state.workerExecutions ??= {};
                const old = state.workerExecutions[b.executionId];
                if (old) {
                    if (old.tombstone &&
                        old.descriptor.leaderKey === b.leaderKey &&
                        old.descriptor.taskId === b.taskId &&
                        old.descriptor.workerKey === b.workerKey &&
                        old.descriptor.roomId === b.roomId &&
                        old.descriptor.generation === b.generation)
                        return { state, value: { acknowledged: true, state: 'cancelled' } };
                    if (canonicalTeamJson(old.descriptor) !== canonicalTeamJson(b))
                        fail('CONFLICT');
                    return { state, value: { acknowledged: true, state: old.state } };
                }
                if (Object.values(state.workerExecutions).some((e) => e.descriptor.workerKey === b.workerKey && active.has(e.state)))
                    fail('CAPACITY');
                state.workerExecutions[b.executionId] = {
                    descriptor: structuredClone(b),
                    state: 'received',
                    seq: 1,
                    started: false,
                    result: null,
                };
                return { state, value: { acknowledged: true, state: 'received' } };
            });
        }
        if (operation === 'cancel' || operation === 'reconcile') {
            return this.store.transact((state) => {
                let e = state.workerExecutions?.[b.executionId];
                if (!e &&
                    operation === 'reconcile' &&
                    b.stopped === true &&
                    typeof b.reason === 'string' &&
                    b.reason.trim() &&
                    b.actorKey === b.leaderKey) {
                    e = {
                        descriptor: {
                            roomId: b.roomId,
                            taskId: b.taskId,
                            executionId: b.executionId,
                            generation: b.generation,
                            leaderKey: b.leaderKey,
                            workerKey: b.workerKey,
                            actorKey: b.actorKey,
                            title: '',
                            detail: '',
                        },
                        state: 'cancelled',
                        seq: 1,
                        started: false,
                        result: null,
                        tombstone: true,
                    };
                    state.workerExecutions[b.executionId] = e;
                }
                if (!e ||
                    b.actorKey !== e.descriptor.leaderKey ||
                    b.roomId !== e.descriptor.roomId ||
                    b.generation !== e.descriptor.generation)
                    fail('FORBIDDEN');
                if (['succeeded', 'failed', 'cancelled'].includes(e.state))
                    return { state, value: { state: e.state, result: e.result } };
                if (operation === 'reconcile') {
                    if (b.stopped !== true || typeof b.reason !== 'string' || !b.reason.trim())
                        fail('INVALID_TRANSITION');
                    e.state = 'cancelled';
                    e.reconciliation = b.reason.slice(0, 4000);
                    return { state, value: { state: 'cancelled' } };
                }
                // Host APIs cannot prove interruption of external effects.
                e.state = 'uncertain';
                return { state, value: { state: 'uncertain' } };
            });
        }
        if (operation === 'status-query') {
            const e = this.store.read().workerExecutions?.[b.executionId];
            if (!e ||
                b.actorKey !== e.descriptor.leaderKey ||
                b.roomId !== e.descriptor.roomId ||
                b.generation !== e.descriptor.generation ||
                b.workerKey !== e.descriptor.workerKey)
                fail('FORBIDDEN');
            return { state: e.state, acknowledged: true, result: e.result };
        }
        const current = this.store.read();
        const e = current.executions[b.executionId];
        const team = e && current.teams[e.roomId];
        if (!e ||
            !team ||
            b.actorKey !== e.workerKey ||
            b.workerKey !== e.workerKey ||
            b.leaderKey !== team.leaderKey ||
            b.generation !== e.generation ||
            b.roomId !== e.roomId ||
            b.taskId !== e.taskId)
            fail('FORBIDDEN');
        if (team.paused)
            fail('PAUSED');
        if (operation === 'start' || operation === 'heartbeat') {
            return this.store.transact((state) => {
                let execution = state.executions[b.executionId];
                if (['queued', 'acknowledged'].includes(execution.state) &&
                    execution.admissionExpiresAt <= this.clock.wallNow())
                    fail('LEASE_EXPIRED');
                if (execution.state === 'queued') {
                    state = applyTeamCommand(state, { ...b, type: 'ack', seq: 1 }).state;
                    execution = state.executions[b.executionId];
                }
                if (execution.state === 'acknowledged') {
                    state = applyTeamCommand(state, { ...b, actorKey: team.leaderKey, type: 'start', leaseMs: this.leaseMs }, { now: this.clock.wallNow() }).state;
                    execution = state.executions[b.executionId];
                }
                else if (execution.state !== 'running' || (execution.leaseExpiresAt ?? 0) <= this.clock.wallNow())
                    fail('LEASE_EXPIRED');
                else if (operation === 'heartbeat')
                    execution.leaseExpiresAt = this.clock.wallNow() + this.leaseMs;
                return { state, value: { leaseMs: Math.max(0, (execution.leaseExpiresAt ?? 0) - this.clock.wallNow()) } };
            });
        }
        if (['progress', 'result'].includes(operation)) {
            const value = await this.store.transact((state) => {
                const execution = state.executions[b.executionId];
                if (execution.state === 'running' && (execution.leaseExpiresAt ?? 0) <= this.clock.wallNow())
                    state = applyTeamCommand(state, { ...b, type: 'expire', actorKey: team.leaderKey }, { now: this.clock.wallNow() }).state;
                const result = applyTeamCommand(state, { ...b, type: operation }, { now: this.clock.wallNow() });
                if (operation === 'result')
                    recordVolunteer(result.state, b.executionId);
                return result;
            });
            return { eventAck: b.seq, state: value.state };
        }
        fail('UNSUPPORTED');
    }
    async report({ executionId, actorKey, result, note }) {
        return this.store.transact((state) => {
            const e = state.workerExecutions?.[executionId];
            if (!e || e.descriptor.workerKey !== actorKey)
                fail('FORBIDDEN');
            if (!['running', 'uncertain'].includes(e.state))
                fail('INVALID_TRANSITION');
            if (result &&
                (!['succeeded', 'failed'].includes(result.status) ||
                    typeof result.summary !== 'string' ||
                    !result.summary.trim() ||
                    result.summary.length > 4000))
                fail('BAD_REQUEST');
            if (result && e.result)
                fail('RESULT_ALREADY_RECORDED');
            const operation = result ? 'result' : 'progress';
            if (result) {
                e.result = structuredClone(result);
                if (e.state !== 'uncertain')
                    e.state = result.status;
            }
            e.seq++;
            const body = { ...e.descriptor, actorKey, seq: e.seq, ...(result ? { result } : { note }) };
            // Leave room for the protocol wrapper inside the 256 KiB HTTP limit.
            if (Buffer.byteLength(JSON.stringify(body), 'utf8') > 255 * 1024)
                fail('BAD_REQUEST');
            state.outbox[`${executionId}:${e.seq}`] = { target: nodeOf(e.descriptor.leaderKey), operation, body };
            return { state, value: { executionId, seq: e.seq } };
        });
    }
    async recover() {
        this.permissions.clear();
        await this.store.transact((state) => {
            for (const e of Object.values(state.workerExecutions ?? {}))
                if (['starting', 'running'].includes(e.state))
                    e.state = 'uncertain';
            return { state };
        });
    }
    tick() {
        if (this.closed)
            return Promise.resolve();
        if (this.ticking)
            return this.ticking;
        this.ticking = this.#tick().finally(() => {
            this.ticking = null;
        });
        return this.ticking;
    }
    async #tick() {
        // State changes fail closed on storage errors. Only network failures are retried.
        for (const team of Object.values(this.store.read().teams)) {
            if (team.paused)
                continue;
            try {
                await this.allowed({ roomId: team.roomId, actorKey: team.leaderKey, leaderKey: team.leaderKey }, 'observe');
            }
            catch {
                await this.command({
                    type: 'pause',
                    roomId: team.roomId,
                    actorKey: team.leaderKey,
                    generation: team.generation,
                });
            }
        }
        for (const e of Object.values(this.store.read().executions)) {
            const team = this.store.read().teams[e.roomId];
            try {
                await this.allowed({ ...e, actorKey: team.leaderKey, leaderKey: team.leaderKey }, 'observe');
            }
            catch {
                await this.command({
                    type: 'pause',
                    roomId: e.roomId,
                    actorKey: team.leaderKey,
                    generation: team.generation,
                });
            }
            if (['queued', 'acknowledged', 'running'].includes(e.state) &&
                (e.state === 'running' ? e.leaseExpiresAt : e.admissionExpiresAt) <= this.clock.wallNow()) {
                await this.store.transact((state) => {
                    const result = applyTeamCommand(state, { ...e, type: 'expire', actorKey: team.leaderKey }, { now: this.clock.wallNow() });
                    delete result.state.outbox[e.executionId];
                    return result;
                });
            }
        }
        for (const [key, item] of Object.entries(this.store.read().outbox)) {
            if (item.operation === 'dispatch' && this.store.read().teams[item.body.roomId]?.paused)
                continue;
            try {
                await this.allowed(item.body, item.operation);
            }
            catch {
                continue;
            }
            let answer;
            if (item.operation === 'dispatch' && item.attempted) {
                try {
                    answer = await this.#deliver(item.target, { operation: 'status-query', body: item.body });
                }
                catch {
                    /* An absent record is safe to retransmit with the same executionId. */
                }
            }
            await this.store.transact((state) => {
                if (state.outbox[key])
                    state.outbox[key].attempted = true;
                return { state };
            });
            try {
                answer ??= await this.#deliver(item.target, { operation: item.operation, body: item.body });
            }
            catch (error) {
                await this.store.transact((state) => {
                    if (state.outbox[key])
                        state.outbox[key].lastError = error.code ?? 'NETWORK_ERROR';
                    return { state };
                });
                continue;
            }
            await this.store.transact((state) => {
                if (item.operation === 'dispatch') {
                    const e = state.executions[item.body.executionId];
                    if (!answer.acknowledged)
                        fail('BAD_RESPONSE');
                    if (e.state === 'queued')
                        state = applyTeamCommand(state, {
                            ...item.body,
                            type: 'ack',
                            actorKey: item.body.workerKey,
                            seq: 1,
                        }).state;
                }
                else if (item.operation === 'reconcile') {
                    if (!['cancelled', 'succeeded', 'failed'].includes(answer.state))
                        fail('BAD_RESPONSE');
                    state.executions[item.body.executionId].workerReconciledState = answer.state;
                }
                else if (answer.eventAck !== item.body.seq)
                    fail('BAD_RESPONSE');
                delete state.outbox[key];
                return { state };
            });
        }
        for (const [id, entry] of Object.entries(this.store.read().workerExecutions ?? {})) {
            if (!['received', 'running'].includes(entry.state))
                continue;
            // Resource-backed workers require the isolated Runner, which is not enabled.
            if (entry.state === 'received' && entry.workspaceResource)
                continue;
            try {
                await this.allowed(entry.descriptor, entry.state === 'running' ? 'heartbeat' : 'dispatch');
            }
            catch (error) {
                if (error.code !== 'ROOM_ARCHIVED')
                    await this.#uncertain(id);
                continue;
            }
            const permission = this.permissions.get(id);
            if (entry.state === 'running' && (!permission || permission.deadline <= this.clock.monotonicNow())) {
                await this.#uncertain(id);
                continue;
            }
            if (entry.state === 'running' && permission.nextHeartbeat > this.clock.monotonicNow())
                continue;
            const begin = this.clock.monotonicNow();
            let grant;
            try {
                grant = await this.#deliver(nodeOf(entry.descriptor.leaderKey), {
                    operation: entry.state === 'received' ? 'start' : 'heartbeat',
                    body: { ...entry.descriptor, actorKey: entry.descriptor.workerKey },
                });
            }
            catch (error) {
                if (['LEASE_EXPIRED', 'FORBIDDEN', 'PAUSED', 'ROOM_CHANGED'].includes(error.code))
                    await this.#uncertain(id);
                continue;
            }
            const deadline = begin + grant.leaseMs;
            if (!Number.isFinite(deadline) || deadline <= this.clock.monotonicNow()) {
                await this.#uncertain(id);
                continue;
            }
            this.permissions.set(id, { deadline, nextHeartbeat: begin + this.heartbeatMs });
            if (entry.state === 'received') {
                await this.store.transact((state) => {
                    const e = state.workerExecutions[id];
                    if (e.state !== 'received' || e.started || e.workspaceResource)
                        fail('INVALID_TRANSITION');
                    e.state = 'starting';
                    e.started = true;
                    return { state };
                });
                let ok;
                const canStart = async () => {
                    try {
                        await this.allowed(entry.descriptor, 'dispatch');
                    }
                    catch {
                        return false;
                    }
                    return (!this.closed &&
                        this.store.read().workerExecutions[id]?.state === 'starting' &&
                        (this.permissions.get(id)?.deadline ?? -Infinity) > this.clock.monotonicNow());
                };
                try {
                    if (entry.descriptor.contextPacket) {
                        if (!this.recordContextDelivery)
                            fail('CONTEXT_AUDIT_UNAVAILABLE');
                        await this.recordContextDelivery({
                            executionId: id,
                            sessionId: entry.descriptor.workerKey.split('/').slice(1).join('/'),
                            packet: structuredClone(entry.descriptor.contextPacket),
                            status: 'prepared',
                        });
                    }
                    ok =
                        (await canStart()) &&
                            (await this.wake({
                                executionId: id,
                                sessionId: entry.descriptor.workerKey.split('/').slice(1).join('/'),
                                task: entry.descriptor,
                                canStart,
                            }));
                }
                catch {
                    ok = false;
                }
                await this.store.transact((state) => {
                    if (state.workerExecutions[id].state === 'starting')
                        state.workerExecutions[id].state = ok ? 'running' : 'uncertain';
                    return { state };
                });
            }
        }
    }
    async #uncertain(id) {
        await this.store.transact((state) => {
            if (active.has(state.workerExecutions[id].state))
                state.workerExecutions[id].state = 'uncertain';
            return { state };
        });
        this.permissions.delete(id);
    }
    /**
     * Read-only project projection and version-based claim for a REMOTE room
     * member. The authoritative Leader keeps the ledger; this node only answers
     * for a member it can prove is in THIS room. A non-member gets nothing, a
     * member of another room gets nothing, and two racing claims are serialized
     * by the single store transaction — the loser gets CLAIM_TAKEN, never a
     * last-writer-wins overwrite. Acceptance stays with the local human.
     */
    async #board(operation, b) {
        teamId(b.roomId);
        if (b.projectId !== undefined)
            teamId(b.projectId);
        for (const key of ['actorKey', 'leaderKey', 'workerKey'])
            teamMember(b[key]);
        if (!Number.isSafeInteger(b.generation) || b.generation < 1)
            fail('BAD_REQUEST');
        if (b.actorKey !== b.workerKey)
            fail('FORBIDDEN');
        if (nodeOf(b.actorKey) === this.nodeId)
            fail('FORBIDDEN');
        if (operation === 'board-claim') {
            if (b.projectId === undefined)
                fail('BAD_REQUEST');
            if (!Number.isSafeInteger(b.revision) || b.revision < 1)
                fail('BAD_REQUEST');
            if (typeof b.itemId !== 'string' || !b.itemId || b.itemId.length > 32)
                fail('BAD_REQUEST');
        }
        if (!(await this.authorize({ body: b, operation })))
            fail('FORBIDDEN');
        const room = this.getRoom(b.roomId);
        if (!room || room.deleted)
            fail('ROOM_CHANGED');
        if (room.leader?.key !== b.leaderKey)
            fail('ROOM_CHANGED');
        if (!room.members?.some((m) => m.key === b.actorKey))
            fail('FORBIDDEN');
        if (operation === 'board-claim' && room.lifecycle?.status === 'archived')
            fail('ROOM_ARCHIVED');
        return this.store.transact((state) => {
            const team = state.teams[b.roomId];
            if (!team || team.leaderKey !== b.leaderKey)
                fail('FORBIDDEN');
            // A read answers with the authoritative generation so a member that has
            // not seen this Team yet can still look; a claim must name it exactly.
            if (operation === 'board-claim' && team.generation !== b.generation)
                fail('STALE_GENERATION');
            if (b.projectId === undefined)
                return {
                    state,
                    value: { generation: team.generation, projects: projectBoardList(state, room, b.actorKey, team) },
                };
            const p = state.projects?.[b.projectId];
            if (!p || p.roomId !== b.roomId)
                fail('NOT_FOUND');
            if (p.ownerKey !== b.leaderKey)
                fail('FORBIDDEN');
            if (p.generation !== team.generation)
                fail('STALE_GENERATION');
            if (operation === 'board-read')
                return { state, value: projectBoardFor(state, p, room, b.actorKey, team) };
            if (team.paused)
                fail('PAUSED');
            return {
                state,
                value: claimProjectItem(state, p, { actorKey: b.actorKey, itemId: b.itemId, revision: b.revision }),
            };
        });
    }
    async close() {
        this.closed = true;
        await this.ticking;
        await this.store.flush();
    }
}
/** Set-like compare: dependency order is not part of the spec (fingerprint sorts it). */
function sameDependencies(left, right) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length)
        return false;
    const a = [...left].sort();
    const b = [...right].sort();
    return a.every((value, index) => value === b[index]);
}
function validateSelection(selection) {
    if (selection === undefined)
        return;
    if (!selection || typeof selection !== 'object' || Array.isArray(selection))
        fail('BAD_REQUEST');
    for (const [key, value] of Object.entries(selection)) {
        if (key === 'selectedTaskResults') {
            if (!Array.isArray(value) ||
                value.length > 8 ||
                value.some((x) => !x ||
                    Object.keys(x).some((k) => !['executionId', 'resultHash'].includes(k)) ||
                    typeof x.executionId !== 'string' ||
                    !/^[a-f0-9]{64}$/.test(x.resultHash)))
                fail('BAD_REQUEST');
        }
        else if (key === 'selectedDocumentVersions') {
            if (!Array.isArray(value) ||
                value.length > 8 ||
                value.some((x) => !x ||
                    !/^doc-[a-z0-9]{12}$/.test(x.documentId) ||
                    !/^rev-[a-z0-9]{12}$/.test(x.revisionId) ||
                    !/^[a-f0-9]{64}$/.test(x.contentHash)))
                fail('BAD_REQUEST');
        }
        else if (!['documentIds', 'messageIds', 'attachmentIds', 'skillNames'].includes(key) ||
            !Array.isArray(value) ||
            value.length > 100 ||
            value.some((x) => typeof x !== 'string' || !x || x.length > 200))
            fail('BAD_REQUEST');
    }
}
function validatePacket(packet, roomId) {
    if (!packet || packet.roomId !== roomId || Buffer.byteLength(JSON.stringify(packet)) > 65536)
        fail('BAD_REQUEST');
    for (const key of [
        'selectedDocumentVersions',
        'confirmedDecisions',
        'openQuestions',
        'referencedMessages',
        'attachmentRefs',
        'skillRefs',
    ])
        if (!Array.isArray(packet[key]))
            fail('BAD_REQUEST');
    if (packet.selectedDocumentVersions.length > 8 || packet.referencedMessages.length > 20)
        fail('BAD_REQUEST');
    if (packet.taskResultRefs !== undefined && !validTaskResultRefs(packet.taskResultRefs, roomId))
        fail('BAD_REQUEST');
    for (const doc of packet.selectedDocumentVersions)
        if (!doc ||
            !['documentId', 'revisionId', 'contentHash', 'content'].every((k) => typeof doc[k] === 'string') ||
            (doc.roomId && doc.roomId !== roomId))
            fail('BAD_REQUEST');
}
