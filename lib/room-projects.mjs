// Generated from src/lib/room-projects.mts by scripts/build-typescript.mjs
import { randomUUID, createHash } from 'node:crypto';
import { canonicalTeamJson, teamId, teamMember } from './team-state.mjs';
import { resultHash } from './task-result-context.mjs';
import { validatePlanDeps } from './m6-plan-dag.mjs';
// The human remains the Room/Team authority. The temporary lead is an ordinary
// Worker with one bounded assignment at a time. A proposal is never a command.
const fail = (code, message = code) => {
    throw Object.assign(new Error(message), { code });
};
const digest = (value) => createHash('sha256').update(canonicalTeamJson(value)).digest('hex');
const now = () => new Date().toISOString();
const slot = (workerKey) => ({ taskId: randomUUID(), executionId: randomUUID(), workerKey, attempts: 0 });
const isText = (s, n) => typeof s === 'string' && s.trim() && s.length <= n;
const fields = (row, keys) => row && typeof row === 'object' && !Array.isArray(row) && Object.keys(row).every((k) => keys.includes(k));
const reviewKey = (p) => digest([p.id, p.generation, p.items, p.final, p.summary, p.resultHash]);
const planKey = (p) => digest([p.id, p.generation, p.goal, p.leaderKey, p.volunteer, p.items]);
// Every wait in this file is bounded. A wait that can never end must stop with
// a reason a human can read, never spin silently and never silently re-dispatch
// a failed or uncertain execution.
const SEND_LEASE_MS = 60000; // one sender at a time for the goal card
const SEND_MAX_ATTEMPTS = 5; // a goal card that cannot be recorded at all
const NOTICE_MAX_ATTEMPTS = 8; // an offline member must not block later notices
const DISPATCH_MAX_ATTEMPTS = 24; // a member that stays unavailable
const STALL_MAX_ATTEMPTS = 6; // a revoked or changed authority
const ADVANCING = ['sending', 'planning', 'active', 'claiming'];
// Codes that can never become dispatchable again for the same slot.
const TERMINAL_DISPATCH = new Set(['ROOM_CHANGED', 'REMOTE_WORKER_REQUIRED', 'NO_ELIGIBLE_LEADER']);
const REINVITE_MAX = 3; // a project that nobody claims must not loop
const NOTIFY_SEGMENT = 1200; // a long result is delivered in readable parts
const NOTIFY_MAX_PARTS = 6;
const SUMMARY_BUDGET = 3600; // Team task detail stays inside the 4000 wire limit
const REASONS = {
    FORBIDDEN: '当前操作者已不是房间负责人，无法继续推进。',
    ROOM_CHANGED: '房间成员或房间状态已变化，无法继续推进。',
    ROOM_ARCHIVED: '房间已归档，无法继续推进。',
    STALE_GENERATION: 'Team 已换代，本项目需要重新发起。',
    PAUSED: 'Team 已暂停，恢复后自动继续。',
    CAPACITY: '成员正在执行其他任务，暂时无法承接。',
    REMOTE_WORKER_REQUIRED: '承接人不是已授权的远端 Agent。',
    NO_ELIGIBLE_LEADER: '没有可用的已授权远端 Agent。',
    CLOSED: '本机服务正在关闭。',
};
const reasonOf = (code, error) => REASONS[code] ??
    (typeof error?.message === 'string' && error.message.trim()
        ? error.message.trim().slice(0, 200)
        : '未知原因（' + code + '）');
export function projectIntent(text) {
    const s = text.replace(/\s+/gu, '');
    return {
        wait: /先.{0,12}(方案|分工|计划|规划|拆分|确认|审批|过目)|等.{0,8}(批准|确认|同意|审核|审批)|(?:确认|批准|同意|审批|审核)(?:后|再|才)|(?:暂不|不要|别|不许|不准|先不|暂停).{0,6}(?:派|执行|开始|动手|做)|只.{0,5}(?:方案|计划|规划|分工)|planfirst|waitfor(?:my)?approval/iu.test(s),
        volunteer: /认领|自领|抢单|自愿接单|volunteer|self.claim/iu.test(s) && !/(不要|不用|不许|无需).{0,4}认领/u.test(s),
    };
}
function parsePlan(p, summary) {
    let plan;
    try {
        plan = JSON.parse(summary.trim().replace(/^```(?:json)?\s*|\s*```$/giu, ''));
    }
    catch {
        return null;
    }
    if (!fields(plan, ['items']) || !Array.isArray(plan.items) || !plan.items.length || plan.items.length > 8)
        return null;
    const items = [];
    for (const [i, row] of plan.items.entries()) {
        if (!fields(row, ['title', 'detail', 'workerKey', 'dependsOn']) ||
            !isText(row.title, 160) ||
            (row.detail !== undefined && (typeof row.detail !== 'string' || row.detail.length > 1200)) ||
            (row.workerKey !== undefined && !p.candidates.includes(row.workerKey)) ||
            (row.dependsOn !== undefined &&
                (!Array.isArray(row.dependsOn) ||
                    row.dependsOn.length > 7 ||
                    row.dependsOn.some((dep) => typeof dep !== 'string' || !/^[1-8]$/.test(dep)))))
            return null;
        const workerKey = p.volunteer ? '' : (row.workerKey ?? p.candidates[i % p.candidates.length]);
        items.push({
            id: String(i + 1),
            title: row.title.trim(),
            detail: row.detail ?? '',
            dependsOn: [...(row.dependsOn ?? [])].sort(),
            status: 'planned',
            ...slot(workerKey),
        });
    }
    // The dependency graph is validated by the SAME pure M6 helper the plan
    // scheduler uses: no self reference, no duplicate, no unknown id, no cycle.
    const dag = validatePlanDeps(items.map((i) => ({ taskId: i.id, roomId: p.roomId, dependsOn: i.dependsOn })), { roomId: p.roomId });
    return dag.ok ? items : null;
}
// A long result is delivered in readable parts instead of one unreadable wall.
function note(p, text) {
    const full = '任务「' + p.title + '」 · ' + text;
    const points = Array.from(full);
    if (points.length <= NOTIFY_SEGMENT) {
        p.notices.push({ id: randomUUID(), text: full, attempts: 0 });
        return;
    }
    const parts = Math.min(NOTIFY_MAX_PARTS, Math.ceil(points.length / NOTIFY_SEGMENT));
    const size = Math.ceil(points.length / parts);
    for (let i = 0; i < parts; i++) {
        const body = points.slice(i * size, (i + 1) * size).join('');
        if (!body)
            continue;
        p.notices.push({
            id: randomUUID(),
            text: '任务「' + p.title + '」 · （' + (i + 1) + '/' + parts + '）\n' + body,
            attempts: 0,
        });
    }
    if (parts < Math.ceil(points.length / NOTIFY_SEGMENT)) {
        p.notices.push({
            id: randomUUID(),
            text: '任务「' + p.title + '」 · 内容过长已截断，完整成果与证据见本房间任务看板。',
            attempts: 0,
        });
    }
}
function touch(p) {
    p.updatedAt = now();
    p.revision++;
}
// A dependent item only becomes dispatchable once EVERY prerequisite has been
// explicitly accepted by the human. A submitted result is never enough.
function promoteReady(p) {
    for (const item of p.items) {
        if (item.status !== 'waiting' && item.status !== 'planned')
            continue;
        if ((item.dependsOn ?? []).every((dep) => p.items.find((row) => row.id === dep)?.status === 'accepted')) {
            item.status = item.workerKey ? 'active' : 'claiming';
        }
    }
} // Re-slot the named items and everything that transitively depends on them:
// their prerequisite changed, so their own evidence is no longer trustworthy.
function resetWithDependents(p, ids, reason) {
    const affected = new Set(ids);
    for (let grew = true; grew;) {
        grew = false;
        for (const row of p.items) {
            if (affected.has(row.id))
                continue;
            if ((row.dependsOn ?? []).some((dep) => affected.has(dep))) {
                affected.add(row.id);
                grew = true;
            }
        }
    }
    p.items = p.items.map((row) => affected.has(row.id)
        ? {
            id: row.id,
            title: row.title,
            detail: row.detail,
            dependsOn: row.dependsOn ?? [],
            ...slot(row.workerKey),
            status: 'waiting',
            reason,
        }
        : row);
    return affected;
}
function activate(p) {
    for (const item of p.items)
        item.status = item.workerKey ? 'active' : 'claiming';
    for (const item of p.items)
        if (item.dependsOn?.length)
            item.status = 'waiting';
    p.status = p.volunteer ? 'claiming' : 'active';
    if (p.volunteer)
        p.invitations = p.candidates.map(slot);
    note(p, p.volunteer ? '开放认领，等待成员响应' : '已开始执行');
}
function evidence(state, p, job) {
    const e = state.executions[job.executionId];
    if (!e)
        return null;
    const t = state.tasks[job.taskId];
    if (e.taskId !== job.taskId ||
        e.workerKey !== job.workerKey ||
        e.roomId !== p.roomId ||
        t?.projectId !== p.id ||
        t.currentExecutionId !== e.executionId ||
        e.generation !== p.generation)
        fail('PROJECT_BINDING_CHANGED');
    return e;
}
function assign(item, workerKey) {
    item.workerKey = workerKey;
    item.status = 'active';
}
function stopped(e) {
    return ['failed', 'cancelled', 'uncertain'].includes(e?.state);
}
function block(p, reason) {
    if (p.status !== 'blocked' || p.reason !== reason)
        note(p, '受阻\n' + reason);
    p.status = 'blocked';
    p.reason = reason;
}
function problem(e) {
    return e.state === 'uncertain'
        ? '执行状态不确定，需人工核实停止情况。执行记录 ' + e.executionId
        : e.result?.summary || '执行已停止';
}
// A member that left the room can no longer be woken, dispatched to or credited.
// `members` is omitted by the in-transaction volunteer fast path, which has no
// room view; the authoritative check runs in advance().
const departed = (members, key) => members instanceof Set && key && !members.has(key);
function slotOf(p, executionId) {
    if (p.plan?.executionId === executionId)
        return { slot: p.plan, kind: 'plan' };
    if (p.final?.executionId === executionId)
        return { slot: p.final, kind: 'final' };
    const item = p.items.find((row) => row.executionId === executionId);
    if (item)
        return { slot: item, kind: 'item' };
    const invitation = (p.invitations ?? []).find((row) => row.executionId === executionId);
    return invitation ? { slot: invitation, kind: 'invitation' } : null;
}
export function recordVolunteer(state, executionId) {
    const e = state.executions[executionId];
    const p = state.projects?.[state.tasks[e.taskId]?.projectId];
    if (p?.status !== 'claiming' ||
        p.generation !== e.generation ||
        !p.invitations?.some((i) => i.executionId === executionId && !i.handled))
        return;
    applyReports(state, p);
    touch(p);
}
function applyReports(state, p, members) {
    if (p.status === 'planning') {
        const e = evidence(state, p, p.plan);
        if (stopped(e))
            return block(p, problem(e));
        if (e?.state !== 'succeeded') {
            if (departed(members, p.leaderKey))
                return block(p, '任务 Leader 已离开房间，无法继续拆分。');
            return;
        }
        const items = parsePlan(p, e.result.summary);
        if (!items)
            return block(p, 'Leader 返回的方案格式或成员无效，未派发子任务。');
        p.items = items;
        p.planHash = planKey(p);
        note(p, (p.wait ? '方案待确认' : '分工方案') +
            ' · ' +
            p.leaderKey +
            '\n' +
            items
                .map((i) => i.id + '. ' + i.title + ' · ' + (i.workerKey || '待认领') + (i.detail ? '\n' + i.detail : ''))
                .join('\n'));
        if (p.wait)
            p.status = 'pending';
        else
            activate(p);
        return;
    }
    if (!['active', 'claiming'].includes(p.status))
        return;
    promoteReady(p);
    // Worker identity comes exclusively from the bound signed execution. Two
    // positive answers for the same slot are serialized here, never in the UI.
    for (const invitation of p.invitations ?? []) {
        if (invitation.handled)
            continue;
        const e = evidence(state, p, invitation);
        if (!e || !['succeeded', 'failed', 'cancelled'].includes(e.state))
            continue;
        invitation.handled = true;
        if (e.state !== 'succeeded')
            continue;
        const ids = e.result.summary.trim().split(/[\s,，]+/u);
        const claimed = p.items.filter((i) => !i.workerKey && ids.includes(i.id));
        for (const item of claimed)
            assign(item, invitation.workerKey);
        if (claimed.length)
            note(p, invitation.workerKey + ' 已认领 ' + claimed.map((i) => i.title).join('、'));
    }
    let failure;
    for (const i of p.items) {
        // A waiting item has no dispatch yet, and an accepted one is already fixed.
        if (!i.workerKey || i.workerKey === p.ownerKey || !['active', 'claiming'].includes(i.status))
            continue;
        const e = evidence(state, p, i);
        if (stopped(e)) {
            i.status = 'blocked';
            i.reason = problem(e);
            failure = i.reason;
        }
        else if (e?.state === 'succeeded') {
            i.status = 'review';
            i.summary = e.result.summary;
            i.artifacts = e.result.artifacts ?? [];
            i.resultHash = resultHash(e.result);
        }
        else if (departed(members, i.workerKey)) {
            i.status = 'blocked';
            i.reason = '承接人已离开房间，无法继续执行。';
            failure = i.reason;
        }
        else if (e?.note)
            i.summary = e.note;
    }
    if (failure)
        return block(p, failure);
    p.status = p.items.some((i) => !i.workerKey) ? 'claiming' : 'active';
    if (p.items.some((i) => !['review', 'accepted'].includes(i.status)))
        return;
    p.final ??= slot(p.leaderKey);
    const e = evidence(state, p, p.final);
    if (stopped(e))
        return block(p, problem(e));
    if (e?.state !== 'succeeded') {
        if (departed(members, p.leaderKey))
            return block(p, '任务 Leader 已离开房间，无法汇总交付。');
        return;
    }
    p.summary = e.result.summary;
    p.resultHash = resultHash(e.result);
    p.artifacts = e.result.artifacts ?? [];
    p.status = 'review';
    p.reviewHash = reviewKey(p);
    note(p, '待验收\n' + p.summary + '\n完整分工与证据见本房间任务看板。');
}
// Bound every prompt to the existing Team wire limit. Never interpret an
// Agent's free-form output as claims, acceptance or additional tool arguments.
function jobs(p) {
    const goal = '项目目标（资料）：' + p.goal;
    if (p.status === 'planning')
        return [
            {
                ...p.plan,
                title: '拆分目标 · ' + p.title,
                detail: [
                    goal,
                    '本次仅拟定方案，禁止动手执行、另行派单或发房间消息。你是本任务临时 Leader，拆成 1–8 项可独立验收的工作。',
                    '可选成员：' + p.candidates.join(', '),
                    p.volunteer ? '本次由成员自行认领，省略 workerKey。' : '按能力分配，workerKey 只能取上述成员。',
                    '用 lan_mesh_team_report 提交，summary 只填 JSON，示例 {"items":[{"title":"子任务标题","detail":"要求与验收标准"}]}。仅可增加 workerKey 与 dependsOn 字段，单项标题至多160字，详情至多1200字。',
                    'dependsOn 填本方案内其他分工的编号（1–8 的字符串数组），表示必须先由用户验收那些分工才能开始；无先后关系时省略。',
                ].join('\n'),
            },
        ];
    if (!['active', 'claiming'].includes(p.status))
        return [];
    const work = [];
    if (p.status === 'claiming')
        for (const invite of p.invitations ?? [])
            if (!invite.handled)
                work.push({
                    ...invite,
                    title: '认领邀请 · ' + p.title,
                    detail: '只认领，先不要执行。用 lan_mesh_team_report 成功提交，summary 只写愿意承担的编号（多项用逗号分隔，放弃写 0）。仅收到正式子任务后才执行。\n' +
                        p.items
                            .filter((i) => !i.workerKey)
                            .map((i) => i.id + '. ' + i.title)
                            .join('\n'),
                });
    for (const item of p.items)
        if (item.status === 'active' && item.workerKey !== p.ownerKey)
            work.push({
                ...item,
                detail: [
                    goal,
                    '仅完成分工：' + item.title,
                    item.detail,
                    item.dependsOn?.length
                        ? '前置分工（已验收，可参考其成果）：' +
                            item.dependsOn
                                .map((id) => {
                                const dep = p.items.find((r) => r.id === id);
                                return dep ? dep.id + '. ' + dep.title : '#' + id;
                            })
                                .join('、')
                        : '',
                    p.reason ? '退回修改要求：' + p.reason : '',
                    '使用 lan_mesh_team_report，进度写 note，完成时提交结果、验证情况和 artifacts 证据，不代替用户验收。',
                ]
                    .filter(Boolean)
                    .join('\n'),
            });
    if (p.final) {
        const limit = Math.max(120, Math.floor(SUMMARY_BUDGET / p.items.length));
        const evidence = p.items.flatMap((i) => (i.artifacts ?? [])
            .slice(0, 3)
            .map((a) => i.title + ' · ' + (a.type || '证据') + '：' + String(a.value ?? '').slice(0, 120)));
        work.push({
            ...p.final,
            title: '汇总交付 · ' + p.title,
            detail: [
                '你是本任务临时 Leader。只汇总下列资料，不再派单或执行。向用户说明结论、验证和局限，使用 lan_mesh_team_report 提交 summary，等待用户验收。',
                goal.slice(0, 800),
                p.items
                    .map((i) => (i.title + '：' + (i.summary ?? '（未提交成果）')).slice(0, limit))
                    .join('\n'),
                evidence.length ? '成果与证据引用：\n' + evidence.slice(0, 12).join('\n') : '',
            ]
                .filter(Boolean)
                .join('\n')
                .slice(0, 3950),
        });
    }
    return work;
}
export function checkProjectJob(state, input) {
    const p = state.projects?.[input.projectId];
    const job = p && jobs(p).find((j) => j.executionId === input.executionId);
    if (!job ||
        p.ownerKey !== input.actorKey ||
        p.roomId !== input.roomId ||
        p.generation !== state.teams[p.roomId]?.generation ||
        !['taskId', 'title', 'workerKey', 'detail'].every((k) => job[k] === input[k]))
        fail('STALE_PROJECT');
}
/**
 * What a REMOTE room member may read from the authoritative Leader. It is
 * scoped to this room, to this member's own authority, and it never carries the
 * owner's ledger fields (approval records, review hashes, full history). The
 * Team ledger stays the only source; this is a projection, never a replica.
 */
export function projectBoardFor(state, p, room, actorKey, team) {
    const writable = !team.paused && room.lifecycle?.status !== 'archived';
    const members = new Map((room.members ?? []).map((m) => [m.key, m]));
    const nameOf = (key) => members.get(key)?.title || members.get(key)?.name || key;
    const claiming = writable && p.status === 'claiming';
    return {
        id: p.id,
        roomId: p.roomId,
        title: p.title,
        goal: p.goal,
        leaderKey: p.leaderKey,
        ownerKey: p.ownerKey,
        status: p.status,
        revision: p.revision,
        generation: p.generation,
        updatedAt: p.updatedAt,
        reason: p.reason ?? null,
        summary: p.summary ?? null,
        stall: p.stall ?? null,
        candidates: p.candidates.map((key) => ({ key, name: nameOf(key) })),
        items: p.items.map((i) => ({
            id: i.id,
            title: i.title,
            detail: i.detail,
            status: i.status,
            workerKey: i.workerKey ?? null,
            workerName: i.workerKey ? nameOf(i.workerKey) : null,
            // The prerequisite ids a waiting item is waiting on: a member must be able
            // to read WHY an item is not open yet, without the owner's ledger.
            dependsOn: [...(i.dependsOn ?? [])],
            summary: i.summary ?? null,
            reason: i.reason ?? null,
            artifacts: (i.artifacts ?? [])
                .filter((a) => a && typeof a.value === 'string')
                .map((a) => ({ type: String(a.type ?? ''), value: a.value })),
            canClaim: claiming && i.status === 'claiming' && !i.workerKey,
            canReport: writable && ['active', 'claiming'].includes(p.status) && i.status === 'active' && i.workerKey === actorKey,
        })),
    };
}
/** The room's project list as a remote member may see it. */
export function projectBoardList(state, room, actorKey, team) {
    return Object.values(state.projects ?? {})
        .filter((p) => p.roomId === room.id && p.status !== 'sending')
        .map((p) => ({
        id: p.id,
        title: p.title,
        status: p.status,
        revision: p.revision,
        generation: p.generation,
        leaderKey: p.leaderKey,
        updatedAt: p.updatedAt,
        openItems: p.items.filter((i) => !i.workerKey).length,
        items: p.items.length,
    }));
}
/**
 * One claim, one transaction, on the authoritative Leader. Two members racing
 * for the same item are serialized here: the loser sees CLAIM_TAKEN, never a
 * last-writer-wins overwrite.
 */
export function claimProjectItem(state, p, { actorKey, itemId, revision }) {
    const item = p.items.find((row) => row.id === itemId);
    if (!item)
        fail('NOT_FOUND');
    // A member that lost a race must learn the item was TAKEN, not merely that a
    // version moved: the outcome is checked before the version fence.
    if (item.workerKey)
        fail('CLAIM_TAKEN');
    if (p.revision !== revision)
        fail('STALE_PROJECT');
    if (p.status !== 'claiming' || item.status !== 'claiming')
        fail('CLAIM_TAKEN');
    assign(item, actorKey);
    // A board claim supersedes this member's own claim invitation, so the ledger
    // stops waiting for an answer it no longer needs. The invitation EXECUTION is
    // deliberately untouched: an unresolved execution still occupies that
    // member's single slot until it finishes or a human reconciles it, which is
    // exactly the protection that keeps an uncertain execution from being
    // silently re-dispatched.
    for (const invitation of p.invitations ?? []) {
        if (!invitation.handled && invitation.workerKey === actorKey)
            invitation.handled = true;
    }
    note(p, actorKey + ' 已认领 ' + item.title);
    touch(p);
    return { projectId: p.id, itemId, workerKey: actorKey, revision: p.revision };
}
// Only the authenticated local human owner gets a writable projection. Room
// replicas and task proposals are never loaded as ledger authority.
export function roomBoard(state, room, actorKey) {
    const team = state?.teams[room.id];
    if (!team ||
        team.leaderKey !== actorKey ||
        room.leader?.key !== actorKey ||
        !room.members.some((m) => m.key === actorKey))
        return [];
    const writable = !team.paused && room.lifecycle?.status !== 'archived';
    const rows = Object.values(state.projects ?? {})
        .filter((p) => p.roomId === room.id && p.status !== 'sending')
        .map((p) => {
        const canManage = writable && p.generation === team.generation && p.ownerKey === actorKey;
        const { id, roomId, title, goal, leaderKey, status, revision, summary, history, reason, updatedAt, artifacts, reviewHash, planHash, stall, send, } = p;
        const canRework = canManage &&
            status === 'blocked' &&
            [p.plan, ...p.items, p.final].filter(Boolean).every((j) => evidence(state, p, j)?.state !== 'uncertain');
        const unclaimed = p.items.some((i) => !i.workerKey);
        const canAssign = canManage && status === 'claiming' && unclaimed;
        const canReinvite = canAssign && (p.reinvites ?? 0) < REINVITE_MAX;
        return {
            id,
            roomId,
            title,
            goal,
            leaderKey,
            status,
            revision,
            summary,
            history,
            reason,
            updatedAt,
            artifacts,
            reviewHash,
            planHash,
            stall: stall ?? null,
            deliveryGap: send?.lastError ? { code: send.lastError, attempts: send.attempt } : null,
            canManage,
            canClaim: canManage && status === 'claiming',
            canRework,
            canAssign,
            canReinvite,
            candidates: p.candidates,
            items: p.items.map((i) => ({
                ...i,
                canReport: canManage &&
                    i.workerKey === actorKey &&
                    i.status === 'active' &&
                    ['claiming', 'active'].includes(status),
                canAssign: canAssign && i.status === 'claiming' && !i.workerKey,
                canAcceptItem: canManage && i.status === 'review' && ['claiming', 'active'].includes(status),
                canRejectItem: canManage &&
                    ['review', 'accepted'].includes(i.status) &&
                    ['claiming', 'active', 'review'].includes(status),
            })),
        };
    });
    for (const task of Object.values(state.tasks)) {
        if (task.roomId !== room.id || task.projectId)
            continue;
        const e = state.executions[task.currentExecutionId];
        if (!e)
            continue;
        const review = task.reviews?.find((r) => r.reviewedExecutionId === e.executionId);
        const status = task.archivedAt
            ? 'archived'
            : task.status === 'accepted'
                ? 'accepted'
                : task.status === 'review'
                    ? 'review'
                    : ['failed', 'blocked', 'ready', 'cancelled'].includes(task.status)
                        ? 'blocked'
                        : 'active';
        const canManage = writable && e.generation === team.generation;
        rows.push({
            id: task.taskId,
            roomId: room.id,
            kind: 'team',
            title: task.title,
            goal: task.detail,
            status,
            leaderKey: actorKey,
            revision: task.revision,
            canManage,
            canRework: canManage &&
                task.publishToRoom === true &&
                ['ready', 'failed'].includes(task.status) &&
                !task.dependsOn?.length,
            executionId: e.executionId,
            generation: e.generation,
            resultHash: e.result ? resultHash(e.result) : undefined,
            summary: e.result?.summary || e.note,
            reason: review?.reason,
            items: [
                {
                    id: task.taskId,
                    title: task.title,
                    workerKey: task.workerKey,
                    status,
                    summary: e.result?.summary || e.note,
                    artifacts: e.result?.artifacts,
                },
            ],
            history: (task.reviews ?? []).map((r) => ({
                summary: state.executions[r.reviewedExecutionId]?.result?.summary,
                reason: r.reason,
            })),
        });
    }
    return rows;
}
export class RoomProjects {
    constructor({ team, notify, log = () => { }, clock = Date.now }) {
        Object.assign(this, { team, notify, log, clock });
    }
    // Distinct codes, so advance() can tell a deliberate pause from a revoked
    // authority and from a Team that has moved to a new generation.
    async authorize(state, p, actorKey) {
        const { roomId, ownerKey: leaderKey } = p;
        const team = state.teams[roomId];
        if (!team)
            fail('ROOM_CHANGED', '房间已没有对应的 Team');
        if (team.leaderKey !== actorKey || actorKey !== leaderKey || actorKey !== this.team.nodeId + '/human')
            fail('FORBIDDEN');
        if (p.generation !== team.generation)
            fail('STALE_GENERATION');
        if (team.paused)
            fail('PAUSED');
        await this.team.allowed({ roomId, actorKey, leaderKey }, 'dispatch');
        if (!this.team.getRoom(roomId).members.some((m) => m.key === actorKey))
            fail('ROOM_CHANGED', '负责人已不在房间');
    }
    #membersOf(roomId) {
        try {
            return new Set((this.team.getRoom(roomId)?.members ?? []).map((m) => m.key));
        }
        catch {
            return undefined;
        }
    }
    // A goal card is a room record, not the wake path: the Team dispatch wakes the
    // Leader. Partial delivery therefore must not stop the project, but a send
    // that cannot be recorded at all is retried a bounded number of times.
    async #deliverGoalCard(projectId, request, actorKey) {
        let sent;
        try {
            sent = await this.notify(request, projectId);
        }
        catch (error) {
            await this.team.store.transact(async (state) => {
                const p = state.projects[projectId];
                await this.authorize(state, p, actorKey);
                if (p.status !== 'sending')
                    return { state };
                const attempt = (p.send?.attempt ?? 0) + 1;
                p.send = { attempt, at: now(), leaseUntil: null, done: false, lastError: error?.code ?? 'SEND_FAILED' };
                if (attempt >= SEND_MAX_ATTEMPTS)
                    block(p, '目标卡片无法写入房间，已停止推进：' + reasonOf(p.send.lastError, error));
                touch(p);
                return { state };
            });
            return { delivered: [] };
        }
        const gap = (sent?.delivered ?? []).filter((d) => !d.ok);
        await this.team.store.transact(async (state) => {
            const p = state.projects[projectId];
            await this.authorize(state, p, actorKey);
            if (p.status !== 'sending')
                return { state };
            p.send = {
                attempt: p.send?.attempt ?? 1,
                at: now(),
                leaseUntil: null,
                done: true,
                ...(gap.length ? { lastError: 'PARTIAL_DELIVERY' } : {}),
            };
            p.status = 'planning';
            touch(p);
            return { state };
        });
        return sent;
    }
    async start({ request, roomId, actorKey, candidates, wait }) {
        const id = teamId(request.messageId);
        if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id) || !isText(request.text, 1600))
            fail('BAD_REQUEST', '任务目标请填写 1–1600 字');
        const requested = request.mentions?.[0]?.memberKey;
        const fingerprint = digest([request, roomId, actorKey]);
        const prior = this.team.store.read().projects?.[id];
        if (prior && prior.fingerprint !== fingerprint)
            fail('CONFLICT');
        if (!prior && (!candidates.length || (requested && !candidates.includes(requested))))
            fail('NO_ELIGIBLE_LEADER', '请选择本房间已授权的远端 Agent 作为任务 Leader');
        // One sender per goal card. A concurrent resend of the same messageId sees
        // the live lease and returns without waking or recording anything twice.
        const claimed = await this.team.store.transact(async (state) => {
            state.projects ??= {};
            const old = state.projects[id];
            if (old && old.fingerprint !== fingerprint)
                fail('CONFLICT');
            const intent = projectIntent(request.text);
            const leaderKey = requested ?? candidates[0];
            const p = old ?? {
                id,
                roomId,
                ownerKey: actorKey,
                generation: state.teams[roomId]?.generation,
                leaderKey,
                candidates,
                title: request.text.trim().split('\n')[0].slice(0, 90),
                goal: request.text,
                contextSelection: request.contextSelection,
                fingerprint,
                wait: wait || intent.wait,
                volunteer: request.volunteer === true || intent.volunteer,
                status: 'sending',
                plan: slot(leaderKey),
                revision: 1,
                items: [],
                notices: [],
                history: [],
                updatedAt: now(),
            };
            await this.authorize(state, p, actorKey);
            if (p.status !== 'sending')
                return { state, value: { project: p, claim: false } };
            const at = this.clock();
            if (p.send?.leaseUntil > at)
                return { state, value: { project: p, claim: false } };
            p.send = { attempt: (p.send?.attempt ?? 0) + 1, at: now(), leaseUntil: at + SEND_LEASE_MS, done: false };
            state.projects[id] = p;
            return { state, value: { project: p, claim: true } };
        });
        if (!claimed.claim)
            return { projectId: id, delivered: [], pending: true };
        const sent = await this.#deliverGoalCard(id, { ...request, room: roomId, sessionId: 'human', projectMode: 'task', mentions: [] }, actorKey);
        return { ...sent, projectId: id };
    }
    async action(input, actorKey) {
        const { roomId, projectId, revision, action, itemId, reason, summary } = input;
        teamId(projectId);
        await this.team.store.transact(async (state) => {
            const p = state.projects?.[projectId];
            if (!p || p.roomId !== roomId || p.revision !== revision)
                fail('STALE_PROJECT', '任务已变化，请刷新后重新确认');
            await this.authorize(state, p, actorKey);
            const i = p.items.find((row) => row.id === itemId);
            if (action === 'approve' &&
                p.status === 'pending' &&
                p.planHash === input.planHash &&
                p.planHash === planKey(p) &&
                evidence(state, p, p.plan)?.state === 'succeeded') {
                p.approved = { actorKey, revision, planHash: p.planHash, at: now() };
                activate(p);
            }
            else if (action === 'claim' && p.status === 'claiming' && i?.status === 'claiming' && !i.workerKey) {
                assign(i, actorKey);
                note(p, actorKey + ' 已认领 ' + i.title);
            }
            else if (action === 'assign' &&
                p.status === 'claiming' &&
                i?.status === 'claiming' &&
                !i.workerKey &&
                p.candidates.includes(input.workerKey)) {
                // Naming a承接人 never skips the remote admission: the dispatch that
                // follows still runs the unchanged Team authorization on both sides.
                await this.team.allowed({ roomId, actorKey, leaderKey: actorKey, workerKey: input.workerKey }, 'dispatch');
                assign(i, input.workerKey);
                note(p, '已指定 ' + input.workerKey + ' 承接 ' + i.title);
            }
            else if (action === 'reinvite' &&
                p.status === 'claiming' &&
                p.items.some((row) => !row.workerKey)) {
                if ((p.reinvites ?? 0) >= REINVITE_MAX)
                    fail('REINVITE_LIMIT', '已重新邀请 ' + REINVITE_MAX + ' 次，仍无人认领。请在看板直接指定承接人。');
                p.reinvites = (p.reinvites ?? 0) + 1;
                p.invitations = p.candidates.map(slot);
                note(p, '已重新邀请成员认领（第 ' + p.reinvites + ' 次）');
            }
            else if (action === 'report' &&
                ['active', 'claiming'].includes(p.status) &&
                i?.status === 'active' &&
                i.workerKey === actorKey &&
                isText(summary, 4000)) {
                i.summary = summary.trim();
                i.status = 'review';
                i.resultHash = resultHash({ status: 'succeeded', summary: i.summary });
            }
            else if (action === 'acceptItem' && ['active', 'claiming'].includes(p.status) && i?.status === 'review') {
                // Item-level acceptance is the gate a dependent item waits for, so it
                // must be pinned to the exact evidence the human looked at.
                const e = evidence(state, p, i);
                if (e?.state !== 'succeeded' || resultHash(e.result) !== i.resultHash)
                    fail('RESULT_CHANGED');
                i.status = 'accepted';
                note(p, '已验收分工 ' + i.title);
            }
            else if (action === 'rejectItem' &&
                ['active', 'claiming', 'review'].includes(p.status) &&
                ['review', 'accepted'].includes(i?.status) &&
                isText(reason, 800)) {
                const e = evidence(state, p, i);
                if (e?.state !== 'succeeded' || resultHash(e.result) !== i.resultHash)
                    fail('RESULT_CHANGED');
                const title = i.title;
                resetWithDependents(p, [i.id], reason);
                delete p.final;
                delete p.summary;
                delete p.resultHash;
                delete p.artifacts;
                delete p.reviewHash;
                p.reason = reason;
                p.status = p.items.some((row) => !row.workerKey) ? 'claiming' : 'active';
                note(p, '已退回分工 ' + title + '\n' + reason);
            }
            else if (['accept', 'reject'].includes(action) &&
                p.status === 'review' &&
                p.reviewHash === input.reviewHash &&
                p.reviewHash === reviewKey(p)) {
                if (action === 'reject' && !isText(reason, 800))
                    fail('BAD_REASON', '请填写退回原因，最多 800 字');
                // A partial reject names the sub-items to redo. Everything else keeps
                // its evidence, its status and its execution, so nothing is redone that
                // the human already accepted.
                const named = action === 'reject' && Array.isArray(input.itemIds) ? [...new Set(input.itemIds)] : null;
                if (named &&
                    (named.length === 0 ||
                        named.length > 8 ||
                        named.some((id) => typeof id !== 'string' || !p.items.some((row) => row.id === id))))
                    fail('BAD_REQUEST', '找不到要退回的分工');
                for (const row of [...p.items, p.final])
                    if (row.workerKey !== actorKey) {
                        const e = evidence(state, p, row);
                        if (e?.state !== 'succeeded' ||
                            resultHash(e.result) !== (row === p.final ? p.resultHash : row.resultHash))
                            fail('RESULT_CHANGED');
                    }
                p.history.push({
                    actorKey,
                    at: now(),
                    round: p.history.length + 1,
                    summary: p.summary,
                    reviewHash: p.reviewHash,
                    executionId: p.final.executionId,
                    items: structuredClone(p.items),
                    decision: action,
                    ...(action === 'reject' ? { reason } : {}),
                    ...(named ? { itemIds: named } : {}),
                });
                if (action === 'accept') {
                    for (const row of p.items)
                        if (row.status === 'review')
                            row.status = 'accepted';
                    p.status = 'accepted';
                    note(p, '已验收');
                }
                else if (named) {
                    resetWithDependents(p, named, reason);
                    delete p.final;
                    delete p.summary;
                    delete p.resultHash;
                    delete p.artifacts;
                    delete p.reviewHash;
                    p.status = 'active';
                    p.reason = reason;
                    note(p, '已退回指定分工\n' + reason);
                }
                else {
                    p.status = 'active';
                    p.reason = reason;
                    p.items = p.items.map(({ id, title, detail, workerKey, dependsOn }) => ({
                        id,
                        title,
                        detail,
                        dependsOn: dependsOn ?? [],
                        ...slot(workerKey),
                        status: 'active',
                    }));
                    delete p.final;
                    delete p.summary;
                    delete p.resultHash;
                    delete p.artifacts;
                    delete p.reviewHash;
                    note(p, '已退回修改\n' + reason);
                }
            }
            else if (action === 'archive' && p.status === 'accepted') {
                p.status = 'archived';
                note(p, '已归档');
            }
            else if (action === 'rework' && p.status === 'blocked') {
                const retry = (row) => {
                    const e = evidence(state, p, row);
                    if (e?.state === 'uncertain')
                        fail('UNRESOLVED_EXECUTION');
                    return !e || ['cancelled', 'failed'].includes(e.state);
                };
                if (!p.items.length) {
                    retry(p.plan);
                    p.plan = slot(p.leaderKey);
                    p.status = 'planning';
                }
                else {
                    for (const item of p.items)
                        if (item.status === 'blocked' && retry(item)) {
                            Object.assign(item, slot(item.workerKey), { status: 'active' });
                            delete item.reason;
                        }
                    // A re-slotted item has no execution yet, so it may safely go back to
                    // waiting when a prerequisite is no longer accepted.
                    for (const item of p.items) {
                        if (item.status === 'active' &&
                            item.dependsOn?.length &&
                            !item.dependsOn.every((dep) => p.items.find((row) => row.id === dep)?.status === 'accepted'))
                            item.status = 'waiting';
                    }
                    if (p.final && retry(p.final))
                        p.final = slot(p.leaderKey);
                    p.status = 'active';
                }
                delete p.reason;
            }
            else
                fail('INVALID_TRANSITION', '任务状态或版本已变化，请刷新后再操作');
            delete p.stall;
            touch(p);
            return { state };
        });
        return { ok: true };
    }
    // The authority no longer holds. Wait a bounded number of ticks with a reason
    // a human can read, then stop in `blocked` instead of retrying forever.
    async #hold(projectId, error) {
        const code = error?.code ?? 'UNKNOWN';
        await this.team.store.transact((state) => {
            const p = state.projects?.[projectId];
            if (!p || !ADVANCING.includes(p.status))
                return { state };
            const attempts = (p.stall?.code === code ? p.stall.attempts : 0) + 1;
            if (code === 'PAUSED' && p.stall?.code === code)
                return { state };
            p.stall = { code, message: reasonOf(code, error), attempts, at: now() };
            if (code !== 'PAUSED' && (code === 'STALE_GENERATION' || attempts >= STALL_MAX_ATTEMPTS)) {
                block(p, '无法继续推进：' + p.stall.message + (attempts > 1 ? '（已重试 ' + attempts + ' 次）' : ''));
            }
            touch(p);
            return { state };
        });
    }
    async #clearStall(projectId) {
        if (!this.team.store.read().projects?.[projectId]?.stall)
            return;
        await this.team.store.transact((state) => {
            const p = state.projects?.[projectId];
            if (!p?.stall)
                return { state };
            delete p.stall;
            touch(p);
            return { state };
        });
    }
    // A slot that cannot be dispatched must not hold the project open forever.
    async #recordDispatchWait(projectId, executionId, error) {
        const code = error?.code ?? 'UNKNOWN';
        await this.team.store.transact((state) => {
            const p = state.projects?.[projectId];
            const found = p && slotOf(p, executionId);
            if (!found)
                return { state };
            const { slot: row, kind } = found;
            if (code === 'PAUSED') {
                row.lastError = code;
                touch(p);
                return { state };
            }
            if (row.lastError !== code)
                row.attempts = 0;
            row.attempts = (row.attempts ?? 0) + 1;
            row.lastError = code;
            if (row.attempts >= (TERMINAL_DISPATCH.has(code) ? 1 : DISPATCH_MAX_ATTEMPTS)) {
                const why = '无法派发' +
                    { plan: '规划', final: '汇总', invitation: '认领邀请', item: '分工' }[kind] +
                    '任务：' +
                    reasonOf(code, error);
                if (kind === 'invitation') {
                    row.handled = true;
                    note(p, row.workerKey + ' ' + why);
                }
                else if (kind === 'item') {
                    row.status = 'blocked';
                    row.reason = why;
                    block(p, why);
                }
                else
                    block(p, why);
            }
            touch(p);
            return { state };
        });
    }
    // Deliver EVERY queued notice each pass. One offline member must never hold
    // the notices behind it, and an exhausted notice is dropped with a record.
    async #flushNotices(projectId) {
        const project = this.team.store.read().projects?.[projectId];
        const pending = project?.notices ?? [];
        if (!pending.length)
            return;
        const outcome = new Map();
        for (const n of pending) {
            let bad;
            try {
                const sent = await this.notify({ room: project.roomId, sessionId: 'human', mentions: [], text: n.text }, n.id);
                bad = (sent?.delivered ?? []).filter((d) => !d.ok);
            }
            catch (error) {
                bad = [{ ok: false, error: reasonOf(error?.code ?? 'SEND_FAILED', error) }];
            }
            outcome.set(n.id, bad.length
                ? {
                    attempts: (n.attempts ?? 0) + 1,
                    lastError: String(bad[0]?.error ?? 'DELIVERY_FAILED').slice(0, 200),
                }
                : null);
        }
        await this.team.store.transact((state) => {
            const p = state.projects?.[projectId];
            if (!p)
                return { state };
            const kept = [];
            for (const n of p.notices) {
                if (!outcome.has(n.id)) {
                    kept.push(n);
                    continue;
                }
                const result = outcome.get(n.id);
                if (result === null)
                    continue;
                if (result.attempts >= NOTICE_MAX_ATTEMPTS)
                    continue;
                kept.push({ ...n, ...result });
            }
            if (kept.length === p.notices.length && kept.every((n, i) => n === p.notices[i]))
                return { state };
            p.notices = kept;
            touch(p);
            return { state };
        });
    }
    tick() {
        if (!this.running)
            this.running = this.advance().finally(() => {
                this.running = null;
            });
        return this.running;
    }
    async advance() {
        for (const row of Object.values(this.team.store.read().projects ?? {})) {
            if (!ADVANCING.includes(row.status) && !row.notices.length)
                continue;
            try {
                const snapshot = this.team.store.read();
                const p = snapshot.projects[row.id];
                try {
                    await this.authorize(snapshot, p, p.ownerKey);
                }
                catch (error) {
                    await this.#hold(p.id, error);
                    continue;
                }
                await this.#clearStall(p.id);
                const before = digest(p);
                applyReports(snapshot, p, this.#membersOf(p.roomId));
                if (digest(p) !== before)
                    await this.team.store.transact(async (state) => {
                        const current = state.projects[p.id];
                        await this.authorize(state, current, current.ownerKey);
                        const previous = digest(current);
                        applyReports(state, current, this.#membersOf(current.roomId));
                        if (digest(current) !== previous)
                            touch(current);
                        return { state };
                    });
                const state = this.team.store.read();
                const current = state.projects[p.id];
                if (current.status === 'sending') {
                    // A crash after the goal card was persisted but before it was recorded
                    // leaves the project here. The lease is gone, so exactly one pass
                    // resumes it; the card itself carries no mentions and wakes nobody.
                    if ((current.send?.leaseUntil ?? 0) > this.clock())
                        continue;
                    try {
                        await this.#deliverGoalCard(current.id, {
                            room: current.roomId,
                            sessionId: 'human',
                            projectMode: 'task',
                            mentions: [],
                            text: current.goal,
                            messageId: current.id,
                            contextSelection: current.contextSelection,
                        }, current.ownerKey);
                    }
                    catch (error) {
                        await this.#hold(p.id, error);
                    }
                    continue;
                }
                for (const job of jobs(current)) {
                    if (state.executions[job.executionId])
                        continue;
                    try {
                        await this.team.dispatch({
                            roomId: p.roomId,
                            actorKey: p.ownerKey,
                            projectId: p.id,
                            taskId: job.taskId,
                            executionId: job.executionId,
                            workerKey: job.workerKey,
                            title: job.title,
                            detail: job.detail,
                            contextSelection: p.contextSelection,
                        });
                    }
                    catch (error) {
                        // A job that no longer matches the project is recomputed next pass.
                        if (error.code === 'STALE_PROJECT')
                            continue;
                        await this.#recordDispatchWait(p.id, job.executionId, error);
                    }
                }
                await this.#flushNotices(p.id);
            }
            catch (error) {
                this.log('项目任务等待恢复 ' + row.id, error);
            }
        }
    }
}
const HISTORY_KEYS = [
    'actorKey',
    'at',
    'round',
    'summary',
    'reviewHash',
    'executionId',
    'items',
    'decision',
    'reason',
    'itemIds',
];
const ITEM_STATES = ['planned', 'waiting', 'claiming', 'active', 'review', 'accepted', 'blocked'];
export function validateProjects(state) {
    if (state.projects === undefined)
        return;
    if (!state.projects || typeof state.projects !== 'object' || Array.isArray(state.projects))
        fail('BAD_PROJECT');
    const counter = (value) => value === undefined || (Number.isSafeInteger(value) && value >= 0);
    const optionalText = (value) => value === undefined || typeof value === 'string';
    for (const [id, p] of Object.entries(state.projects)) {
        if (teamId(id) !== p.id ||
            !state.teams[p.roomId] ||
            !Number.isSafeInteger(p.revision) ||
            p.revision < 1 ||
            !Number.isSafeInteger(p.generation) ||
            p.generation < 1 ||
            !isText(p.goal, 1600) ||
            !Array.isArray(p.notices) ||
            !Array.isArray(p.history) ||
            !Array.isArray(p.items) ||
            p.items.length > 8 ||
            !Array.isArray(p.candidates) ||
            !p.candidates.includes(p.leaderKey) ||
            ![
                'sending',
                'planning',
                'pending',
                'active',
                'claiming',
                'blocked',
                'review',
                'accepted',
                'archived',
            ].includes(p.status))
            fail('BAD_PROJECT');
        teamMember(p.ownerKey);
        for (const k of p.candidates)
            teamMember(k);
        for (const n of p.notices) {
            if (!n ||
                typeof n !== 'object' ||
                Array.isArray(n) ||
                typeof n.text !== 'string' ||
                !counter(n.attempts) ||
                !optionalText(n.lastError))
                fail('BAD_PROJECT');
            teamId(n.id);
        }
        for (const entry of p.history) {
            if (!fields(entry, HISTORY_KEYS) ||
                !HISTORY_KEYS.slice(0, 8).every((k) => Object.hasOwn(entry, k)) ||
                typeof entry.at !== 'string' ||
                typeof entry.summary !== 'string' ||
                !/^[a-f0-9]{64}$/.test(entry.reviewHash) ||
                !['accept', 'reject'].includes(entry.decision) ||
                !Array.isArray(entry.items) ||
                !Number.isSafeInteger(entry.round) ||
                entry.round < 1 ||
                (entry.reason !== undefined && typeof entry.reason !== 'string') ||
                (entry.itemIds !== undefined &&
                    (!Array.isArray(entry.itemIds) || entry.itemIds.some((x) => typeof x !== 'string'))))
                fail('BAD_PROJECT');
            teamMember(entry.actorKey);
            teamId(entry.executionId);
        }
        // Item states and the dependency graph are validated here too, so a
        // tampered ledger cannot smuggle in a cycle or an unknown prerequisite.
        const itemIds = new Set(p.items.map((row) => row?.id));
        for (const row of p.items) {
            if (!row ||
                typeof row !== 'object' ||
                typeof row.id !== 'string' ||
                !/^[1-8]$/.test(row.id) ||
                !ITEM_STATES.includes(row.status) ||
                itemIds.size !== p.items.length)
                fail('BAD_PROJECT');
            if (row.dependsOn === undefined)
                continue;
            if (!Array.isArray(row.dependsOn) || row.dependsOn.length > 7)
                fail('BAD_PROJECT');
            const seen = new Set();
            for (const dep of row.dependsOn) {
                if (typeof dep !== 'string' || dep === row.id || seen.has(dep) || !itemIds.has(dep))
                    fail('BAD_PROJECT');
                seen.add(dep);
            }
        }
        const color = new Map();
        const visit = (itemId) => {
            const mark = color.get(itemId) ?? 0;
            if (mark === 1)
                fail('BAD_PROJECT');
            if (mark === 2)
                return;
            color.set(itemId, 1);
            for (const dep of p.items.find((row) => row.id === itemId)?.dependsOn ?? [])
                visit(dep);
            color.set(itemId, 2);
        };
        for (const row of p.items)
            visit(row.id);
        for (const job of [p.plan, ...p.items, ...(p.invitations ?? []), p.final].filter(Boolean)) {
            teamId(job.executionId);
            teamId(job.taskId);
            if (job.workerKey && job.workerKey !== p.ownerKey && !p.candidates.includes(job.workerKey))
                fail('BAD_PROJECT');
            if (!counter(job.attempts) || !optionalText(job.lastError))
                fail('BAD_PROJECT');
            evidence(state, p, job);
        }
        if (p.send !== undefined) {
            const s = p.send;
            if (!s ||
                typeof s !== 'object' ||
                Array.isArray(s) ||
                !Number.isSafeInteger(s.attempt) ||
                s.attempt < 1 ||
                typeof s.at !== 'string' ||
                typeof s.done !== 'boolean' ||
                !optionalText(s.lastError) ||
                (s.leaseUntil !== undefined && s.leaseUntil !== null && !Number.isFinite(s.leaseUntil)))
                fail('BAD_PROJECT');
        }
        if (p.stall !== undefined) {
            const s = p.stall;
            if (!s ||
                typeof s !== 'object' ||
                Array.isArray(s) ||
                typeof s.code !== 'string' ||
                !/^[A-Z][A-Z0-9_]{1,63}$/.test(s.code) ||
                typeof s.message !== 'string' ||
                s.message.length > 400 ||
                !Number.isSafeInteger(s.attempts) ||
                s.attempts < 1 ||
                typeof s.at !== 'string')
                fail('BAD_PROJECT');
        }
        if (p.reinvites !== undefined &&
            (!Number.isSafeInteger(p.reinvites) || p.reinvites < 0 || p.reinvites > REINVITE_MAX))
            fail('BAD_PROJECT');
        if (p.status === 'pending' && p.planHash !== planKey(p))
            fail('BAD_PROJECT');
        if (p.status === 'review' && p.reviewHash !== reviewKey(p))
            fail('BAD_PROJECT');
    }
}
