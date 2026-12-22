// Generated from src/lib/host-reclaim.mts by scripts/build-typescript.mjs
/**
 * Host-side wiring for explicit Runner reclamation (R2).
 *
 * This controller is the only place that decides whether a resource bound to
 * an execution may be reclaimed at all. It is deliberately conservative:
 *
 *  - Without a Host backend that can prove the execution's process tree exited,
 *    every request is refused BEFORE anything is touched, the workspace is kept
 *    and a readable Chinese reason is recorded.
 *  - A non-terminal, cancelled or uncertain execution is always retained and
 *    waits for a manual reconcile; nothing is cleaned up automatically.
 *  - A refusal, a retry and a backfill are all written to a local report file
 *    so a panel can show why a directory is still there.
 *
 * Nothing here is scheduled. Reclaiming, retrying and reconciling are separate
 * explicit calls, each re-authorized and re-validated against the durable
 * ledger. The controller never deletes on a path it cannot prove.
 */
import { setTimeout as delay } from 'node:timers/promises';
import { mkdir, rmdir, unlink, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute } from 'node:path';
import { createHostReclaimEvidenceProvider } from './runner-reclaim-evidence.mjs';
import { executionResourceKey, inspectExecutionWorkspace, reclaimExecutionWorkspace, reconcileReclaimedExecutionWorkspace, resumeExecutionWorkspaceReclaim, } from './runner-resources.mjs';
const MAX_ENTRIES = 200;
/** Readable reasons for every refusal this controller can report. */
export const RECLAIM_REASONS = Object.freeze({
    DESCENDANTS_UNPROVEN: '宿主没有提供与该执行绑定的进程树退出证明，无法确认子进程已全部退出；工作目录保持原样，等待人工 reconcile。',
    EXECUTION_CANCELLED: '执行已取消，没有可留存的固定结果；工作目录保留，等待人工 reconcile。',
    EXECUTION_UNCERTAIN: '执行结果不确定，禁止自动回收；工作目录保留，等待人工 reconcile。',
    EXECUTION_NOT_TERMINAL: '执行尚未结束，宿主资源仍可能在使用；工作目录保留。',
    EXECUTION_UNKNOWN: '账本里找不到这个执行，无法核对资源归属；未做任何改动。',
    STALE_EXECUTION: '执行代次与账本不一致，拒绝回收；工作目录保留。',
    RESOURCE_MISMATCH: '资源键、仓库或基线提交与账本不一致，拒绝回收；工作目录保留。',
    NO_RESOURCE: '该执行没有预留宿主资源，无需回收。',
    RESOURCE_NOT_PREPARED: '资源尚未准备完成，拒绝回收；工作目录保留。',
    NOT_STOPPED: '执行不在终态，拒绝回收；工作目录保留。',
    RESULT_EVIDENCE_MISSING: '账本里没有固定结果，无法证明结果已留存；工作目录保留。',
    EVIDENCE_UNAVAILABLE: '拿不到可信的停止或留存证明，拒绝回收；工作目录保留。',
    QUIESCENCE_UNAVAILABLE: '宿主停止证明源拒绝了本次请求，无法证明进程树已退出；工作目录保留。',
    QUIESCENCE_UNPROVEN: '没有拿到与执行绑定的停止证明；工作目录保留。',
    QUIESCENCE_BINDING_MISMATCH: '停止证明与执行、代次、资源键或结果哈希不匹配；工作目录保留。',
    RETENTION_UNPROVEN: '没有拿到固定结果的留存证明；工作目录保留。',
    RETENTION_UNAVAILABLE: '固定结果留存记录不可读，无法证明结果已留存；工作目录保留。',
    RETENTION_MISSING: '账本里找不到该执行的留存记录；工作目录保留。',
    EVIDENCE_BINDING_MISMATCH: '回收证据与执行、代次、资源键或结果哈希不匹配；工作目录保留。',
    EVIDENCE_MISMATCH: '回收记录与账本不一致，拒绝继续；工作目录保留。',
    WORKSPACE_DIRTY: '工作目录有未提交改动，拒绝删除；请人工处理后再重试。',
    RELEASE_NOT_AUTHORIZED: '释放前的最后一次授权或证据复核未通过；工作目录保留。',
    RECLAIM_IN_PROGRESS: '该资源已有一笔未完成的回收记录；请用重试或人工 reconcile 继续，不要重新开始。',
    RECLAIM_ALREADY_DONE: '该资源已完成回收，无需重复操作。',
    RECLAIM_NOT_STARTED: '该资源没有开始过回收，无法续跑；请先发起显式回收。',
    RECLAIM_STATE_CHANGED: '回收记录在操作途中被改动，已停止；工作目录保持当前状态。',
    RECLAIM_ALREADY_RESERVED: '回收记录处于未知阶段，拒绝继续；工作目录保留。',
    FORBIDDEN: '当前授权已撤销或不足，拒绝回收；工作目录保留。',
    INSTANCE_MISMATCH: '宿主运行实例与停止证明来源不一致，无法证明是该进程停止了该执行；工作目录保留。',
    WORKSPACE_UNAVAILABLE: '资源根目录不可读，无法安全核对；工作目录保留。',
    DIRECTORY_PRESENT: '工作目录仍然存在，无法确认已释放；工作目录保留。',
    GIT_REGISTERED: 'Git 仍登记该工作树，无法确认已释放；工作目录保留。',
    PATH_ESCAPE: '资源路径越界或被替换，拒绝任何操作；目录保留。',
    IO_UNKNOWN: '读取资源状态时出现未知错误，无法证明安全；目录保留。',
    BAD_REQUEST: '请求参数不合法，未做任何改动。',
});
/** A readable Chinese reason for a refusal code. */
export function describeReclaimRefusal(code) {
    if (typeof code === 'string' && Object.hasOwn(RECLAIM_REASONS, code))
        return RECLAIM_REASONS[code];
    return `回收被拒绝（${String(code)}），工作目录保持原样，等待人工 reconcile。`;
}
/**
 * What may happen to a resource bound to an execution, by ledger state alone.
 * Only a terminal state with a fixed result is even eligible; eligibility is
 * NOT permission — the stop proof and the retained result are still required.
 * @param {string} state - workerExecutions[executionId].state
 */
export function resourcePolicy(state) {
    if (state === 'succeeded' || state === 'failed') {
        return { action: 'RECLAIM', code: null, reason: '执行已结束，可在校验停止证明与结果留存后回收。' };
    }
    if (state === 'cancelled') {
        return { action: 'RETAIN', code: 'EXECUTION_CANCELLED', reason: RECLAIM_REASONS.EXECUTION_CANCELLED };
    }
    if (state === 'uncertain') {
        return { action: 'RETAIN', code: 'EXECUTION_UNCERTAIN', reason: RECLAIM_REASONS.EXECUTION_UNCERTAIN };
    }
    return { action: 'RETAIN', code: 'EXECUTION_NOT_TERMINAL', reason: RECLAIM_REASONS.EXECUTION_NOT_TERMINAL };
}
function validateRequest({ executionId, generation, repoRoot, resourcesRoot }) {
    if (typeof executionId !== 'string' || executionId === '')
        return false;
    if (!Number.isSafeInteger(generation) || generation < 1)
        return false;
    if (typeof repoRoot !== 'string' || !isAbsolute(repoRoot))
        return false;
    if (typeof resourcesRoot !== 'string' || !isAbsolute(resourcesRoot))
        return false;
    return true;
}
/**
 * Build the host-side reclamation controller.
 *
 * @param {object} config
 * @param {string} config.nodeId - this Host's node id; only local workers are reclaimed.
 * @param {string} config.hostInstanceId - concrete per-process Host instance id.
 * @param {string} config.ledgerFile - absolute path of the durable TeamStore file.
 * @param {object} config.store - the opened TeamStore.
 * @param {object} config.stopProofSource - host stop-proof source
 *   (lib/host-stop-evidence.mjs). `descendantProofAvailable === true` is
 *   required before anything may be removed.
 * @param {(descriptor: object) => boolean|Promise<boolean>} config.authorizeExecution -
 *   authorization re-checked on every step against the ledger descriptor.
 * @param {string} config.reportFile - absolute path of the readable report file.
 * @param {() => Array} [config.listLiveAgents] - diagnostics only.
 * @param {() => string[]} [config.listArchivedSessionIds] - diagnostics only.
 */
export function createHostReclaimController({ nodeId, hostInstanceId, ledgerFile, store, stopProofSource, authorizeExecution, reportFile, listLiveAgents = () => [], listArchivedSessionIds = () => [], } = {}) {
    if (typeof nodeId !== 'string' || nodeId === '')
        throw new Error('BAD_CONFIG');
    if (typeof hostInstanceId !== 'string' || hostInstanceId === '')
        throw new Error('BAD_CONFIG');
    if (typeof ledgerFile !== 'string' || !isAbsolute(ledgerFile))
        throw new Error('BAD_CONFIG');
    if (typeof reportFile !== 'string' || !isAbsolute(reportFile))
        throw new Error('BAD_CONFIG');
    if (!store || typeof store.read !== 'function' || typeof store.transact !== 'function')
        throw new Error('BAD_CONFIG');
    if (!stopProofSource || typeof stopProofSource.readStopProof !== 'function')
        throw new Error('BAD_CONFIG');
    if (typeof authorizeExecution !== 'function')
        throw new Error('BAD_CONFIG');
    const readEntries = async () => {
        try {
            const parsed = JSON.parse(await readFile(reportFile, 'utf8'));
            if (parsed?.version !== 1 ||
                !parsed.entries ||
                typeof parsed.entries !== 'object' ||
                Array.isArray(parsed.entries)) {
                throw new Error('INVALID_RECLAIM_REPORT');
            }
            return parsed.entries;
        }
        catch (error) {
            if (error.code === 'ENOENT')
                return {};
            throw error;
        }
    };
    const record = async (entry) => {
        await mkdir(dirname(reportFile), { recursive: true });
        // Serialize the whole read-modify-write across hosts sharing this file.
        // Never steal an old lock: its owner could still be suspended.
        const lock = reportFile + '.lock';
        const temp = lock + '/pending';
        for (let attempt = 0;; attempt++) {
            try {
                await mkdir(lock, { mode: 0o700 });
                break;
            }
            catch (error) {
                if (error.code !== 'EEXIST' || attempt >= 100)
                    throw error;
                await delay(20 + Math.random() * 30);
            }
        }
        try {
            const entries = { ...(await readEntries()), [entry.executionId]: entry };
            const keys = Object.keys(entries);
            if (keys.length > MAX_ENTRIES) {
                keys.sort((a, b) => String(entries[a].at).localeCompare(String(entries[b].at)));
                for (const key of keys.slice(0, keys.length - MAX_ENTRIES))
                    delete entries[key];
            }
            await writeFile(temp, JSON.stringify({ version: 1, entries }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
            await rename(temp, reportFile);
            return entry;
        }
        finally {
            await unlink(temp).catch((error) => {
                if (error.code !== 'ENOENT')
                    throw error;
            });
            await rmdir(lock);
        }
    };
    const authorizeFor = (executionId) => async () => {
        const state = store.read();
        const execution = Object.hasOwn(state.workerExecutions, executionId)
            ? state.workerExecutions[executionId]
            : undefined;
        if (!execution)
            return false;
        return (await authorizeExecution(execution.descriptor)) === true;
    };
    const evidenceProvider = () => createHostReclaimEvidenceProvider({
        nodeId,
        ledgerFile,
        hostInstanceId,
        readStopProof: (request) => stopProofSource.readStopProof(request),
        listLiveAgents,
        listArchivedSessionIds,
    });
    // Read-only admission shared by every action. Returns a refusal report, or
    // the ledger facts the action may proceed with.
    const admit = async (request, { requireProof }) => {
        if (!validateRequest(request)) {
            return {
                refusal: {
                    executionId: String(request?.executionId ?? ''),
                    generation: request?.generation ?? null,
                    key: null,
                    code: 'BAD_REQUEST',
                },
            };
        }
        const { executionId, generation } = request;
        const key = executionResourceKey(executionId, generation);
        const state = store.read();
        const execution = Object.hasOwn(state.workerExecutions, executionId)
            ? state.workerExecutions[executionId]
            : undefined;
        if (!execution)
            return { refusal: { executionId, generation, key, code: 'EXECUTION_UNKNOWN' } };
        if (execution.descriptor.generation !== generation)
            return { refusal: { executionId, generation, key, code: 'STALE_EXECUTION' } };
        const resource = execution.workspaceResource;
        if (!resource)
            return { refusal: { executionId, generation, key, code: 'NO_RESOURCE' } };
        if (resource.generation !== generation || resource.key !== key)
            return { refusal: { executionId, generation, key, code: 'STALE_EXECUTION' } };
        const policy = resourcePolicy(execution.state);
        if (policy.action === 'RETAIN')
            return { refusal: { executionId, generation, key, code: policy.code, reason: policy.reason } };
        if (stopProofSource.instance?.id !== hostInstanceId)
            return { refusal: { executionId, generation, key, code: 'INSTANCE_MISMATCH' } };
        if (requireProof && stopProofSource.descendantProofAvailable !== true) {
            return { refusal: { executionId, generation, key, code: 'DESCENDANTS_UNPROVEN' } };
        }
        return { execution, resource, key };
    };
    const refuse = async (action, refusal) => {
        const code = refusal.code;
        const entry = await record({
            executionId: refusal.executionId,
            generation: refusal.generation ?? null,
            key: refusal.key ?? null,
            action,
            status: 'RETAINED',
            code,
            reason: refusal.reason ?? describeReclaimRefusal(code),
            workspaceRetained: true,
            at: new Date().toISOString(),
        });
        return { reclaimed: false, retained: true, code, reason: entry.reason, entry };
    };
    const succeed = async (action, { executionId, generation, key }, report) => {
        const entry = await record({
            executionId,
            generation,
            key,
            action,
            status: report.status === 'ALREADY_VERIFIED' ? 'ALREADY_VERIFIED' : (report.status ?? 'RECLAIMED'),
            code: null,
            reason: '已按证明完成回收，工作目录与 Git 工作树登记均已移除。',
            workspaceRetained: false,
            at: new Date().toISOString(),
        });
        return { ...report, reclaimed: true, retained: false, entry };
    };
    const failure = async (action, identity, error) => {
        const code = typeof error?.code === 'string' ? error.code : 'IO_UNKNOWN';
        return refuse(action, { ...identity, code });
    };
    const identityOf = (request, key) => ({
        executionId: request.executionId,
        generation: request.generation,
        key: key ?? null,
    });
    return {
        /**
         * Explicit reclamation. Refuses (and keeps the workspace) unless the Host
         * can prove the execution's process tree exited and the fixed result is
         * retained in the durable ledger.
         */
        async reclaim(request = {}) {
            const admitted = await admit(request, { requireProof: true });
            if (admitted.refusal)
                return refuse('reclaim', admitted.refusal);
            const { resource, key } = admitted;
            const identity = identityOf(request, key);
            try {
                const report = await reclaimExecutionWorkspace({
                    store,
                    executionId: request.executionId,
                    generation: request.generation,
                    binding: { repoId: resource.repoId, root: request.repoRoot },
                    baseCommit: resource.baseCommit,
                    resourcesRoot: request.resourcesRoot,
                    authorize: authorizeFor(request.executionId),
                    evidenceProvider: evidenceProvider(),
                });
                return succeed('reclaim', identity, { ...report, status: 'RECLAIMED' });
            }
            catch (error) {
                return failure('reclaim', identity, error);
            }
        },
        /**
         * Continue a reclamation that stopped between its ledger steps. A released
         * record is only verified (nothing is removed again); a reserved record is
         * only continued with a fresh stop proof.
         */
        async retry(request = {}) {
            const admitted = await admit(request, { requireProof: false });
            if (admitted.refusal)
                return refuse('retry', admitted.refusal);
            const { resource, key } = admitted;
            const identity = identityOf(request, key);
            const reclaim = resource.reclaim;
            if (!reclaim)
                return refuse('retry', { ...identity, code: 'RECLAIM_NOT_STARTED' });
            if (reclaim.phase === 'verified') {
                return succeed('retry', identity, { ...identity, status: 'ALREADY_VERIFIED', idempotent: true });
            }
            if (reclaim.phase !== 'reserved' && reclaim.phase !== 'released') {
                return refuse('retry', { ...identity, code: 'RECLAIM_ALREADY_RESERVED' });
            }
            // Read-only first: if the removal already happened, backfill it and never
            // run Git removal again.
            try {
                const backfilled = await reconcileReclaimedExecutionWorkspace({
                    store,
                    executionId: request.executionId,
                    generation: request.generation,
                    binding: { repoId: resource.repoId, root: request.repoRoot },
                    baseCommit: resource.baseCommit,
                    resourcesRoot: request.resourcesRoot,
                    authorize: authorizeFor(request.executionId),
                });
                if (backfilled.status === 'BACKFILLED')
                    return succeed('retry', identity, { ...identity, status: 'BACKFILLED' });
                if (backfilled.reason !== 'DIRECTORY_PRESENT' && backfilled.reason !== 'GIT_REGISTERED') {
                    return refuse('retry', { ...identity, code: backfilled.reason });
                }
            }
            catch (error) {
                return failure('retry', identity, error);
            }
            // The workspace is still there: continuing means deleting, so it needs a
            // fresh proof of the process tree exit.
            if (stopProofSource.descendantProofAvailable !== true) {
                return refuse('retry', { ...identity, code: 'DESCENDANTS_UNPROVEN' });
            }
            try {
                const report = await resumeExecutionWorkspaceReclaim({
                    store,
                    executionId: request.executionId,
                    generation: request.generation,
                    binding: { repoId: resource.repoId, root: request.repoRoot },
                    baseCommit: resource.baseCommit,
                    resourcesRoot: request.resourcesRoot,
                    authorize: authorizeFor(request.executionId),
                    evidenceProvider: evidenceProvider(),
                });
                return succeed('retry', identity, report);
            }
            catch (error) {
                return failure('retry', identity, error);
            }
        },
        /**
         * Manual, read-mostly reconciliation of an interrupted reclamation. It can
         * only backfill a confirmed step; it never removes anything.
         */
        async reconcile(request = {}) {
            const admitted = await admit(request, { requireProof: false });
            if (admitted.refusal)
                return refuse('reconcile', admitted.refusal);
            const { resource, key } = admitted;
            const identity = identityOf(request, key);
            try {
                const report = await reconcileReclaimedExecutionWorkspace({
                    store,
                    executionId: request.executionId,
                    generation: request.generation,
                    binding: { repoId: resource.repoId, root: request.repoRoot },
                    baseCommit: resource.baseCommit,
                    resourcesRoot: request.resourcesRoot,
                    authorize: authorizeFor(request.executionId),
                });
                if (report.status === 'BACKFILLED')
                    return succeed('reconcile', identity, { ...identity, status: 'BACKFILLED' });
                return refuse('reconcile', { ...identity, code: report.reason });
            }
            catch (error) {
                return failure('reconcile', identity, error);
            }
        },
        /** Read-only state of the resource on disk and in the ledger. */
        async inspect(request = {}) {
            if (!validateRequest(request))
                return { status: 'BAD_REQUEST' };
            const state = store.read();
            const execution = Object.hasOwn(state.workerExecutions, request.executionId)
                ? state.workerExecutions[request.executionId]
                : undefined;
            const resource = execution?.workspaceResource;
            if (!resource)
                return { status: 'NO_RESOURCE' };
            return inspectExecutionWorkspace({
                store,
                executionId: request.executionId,
                generation: request.generation,
                binding: { repoId: resource.repoId, root: request.repoRoot },
                baseCommit: resource.baseCommit,
                resourcesRoot: request.resourcesRoot,
            });
        },
        /** The readable decision report a panel can show. */
        async readReport() {
            return { version: 1, entries: await readEntries() };
        },
    };
}
