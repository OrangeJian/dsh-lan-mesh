// Generated from src/lib/context-card.mts by scripts/build-typescript.mjs
/**
 * Context cards: one local Agent digests its own local context into a small
 * structured summary, and only the person at this machine may share it.
 *
 * The card itself travels as an ordinary shared document (sync, late joiners
 * and pinned-version references already exist there), announced by a room
 * message that pins that exact document version. This module is the pure
 * half: draft normalisation, limits and Markdown rendering. It does no IO
 * and knows nothing about rooms or peers; the draft store and the service
 * own persistence and delivery.
 *
 * Sharing rule, enforced by construction: a draft is local-only data. The
 * `:::context-decision` / `:::context-question` blocks below are what
 * `buildRoomContextPacket` extracts into confirmedDecisions/openQuestions,
 * so they are rendered before the references, inside the byte budget.
 */
export const MAX_CARD_GOAL = 2000;
export const MAX_CARD_ITEMS = 20;
export const MAX_CARD_ITEM = 500;
export const MAX_CARD_REFERENCES = 32;
export const MAX_CARD_RENDER_BYTES = 8 * 1024;
/** Headroom reserved for the confirmer's name, unknown at submit time. */
const CONFIRMER_RESERVE_BYTES = 512;
export const CARD_REFERENCE_KINDS = ['file', 'document', 'message', 'link', 'other'];
export const CARD_STATUSES = ['pending', 'shared', 'discarded'];
const fail = (message) => {
    throw new TypeError(`Invalid context card: ${message}`);
};
/** Control characters other than newline/tab never belong in a shared card. */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
function cleanText(value, label, max, { multiline = false } = {}) {
    if (typeof value !== 'string')
        fail(`${label} must be a string`);
    const text = value.replace(/\r\n?/g, '\n').trim();
    if (text === '')
        fail(`${label} must not be empty`);
    if (text.length > max)
        fail(`${label} exceeds ${max} characters`);
    if (CONTROL.test(text))
        fail(`${label} contains control characters`);
    if (!multiline && text.includes('\n'))
        fail(`${label} must be a single line`);
    // A line starting with ::: would open or close a packet marker block the
    // author did not intend; the card format owns those lines.
    if (/^:::/m.test(text))
        fail(`${label} must not contain ::: marker lines`);
    return text;
}
function cleanItems(value, label) {
    if (value === undefined)
        return [];
    if (!Array.isArray(value))
        fail(`${label} must be an array`);
    if (value.length > MAX_CARD_ITEMS)
        fail(`${label} exceeds ${MAX_CARD_ITEMS} items`);
    return value.map((item, index) => cleanText(item, `${label}[${index}]`, MAX_CARD_ITEM, { multiline: true }));
}
function cleanReference(value, index) {
    const label = `references[${index}]`;
    if (!value || typeof value !== 'object' || Array.isArray(value))
        fail(`${label} must be an object`);
    const allowed = ['kind', 'label', 'path', 'documentId', 'revisionId', 'contentHash'];
    for (const key of Object.keys(value))
        if (!allowed.includes(key))
            fail(`${label} has unknown field ${key}`);
    if (!CARD_REFERENCE_KINDS.includes(value.kind))
        fail(`${label}.kind is not a known reference kind`);
    const row = { kind: value.kind, label: cleanText(value.label, `${label}.label`, 200) };
    if (value.path !== undefined) {
        const path = cleanText(value.path, `${label}.path`, 500);
        // References name things inside the workspace. An absolute path leaks
        // this machine's directory layout to the whole room, so it is refused
        // here rather than left to the confirming person's eyesight.
        if (/^([a-zA-Z]:[\\/]|[\\/])/.test(path))
            fail(`${label}.path must be a relative path, not an absolute one`);
        row.path = path;
    }
    for (const key of ['documentId', 'revisionId'])
        if (value[key] !== undefined)
            row[key] = cleanText(value[key], `${label}.${key}`, 200);
    if (value.contentHash !== undefined) {
        if (typeof value.contentHash !== 'string' || !/^[a-f0-9]{64}$/i.test(value.contentHash))
            fail(`${label}.contentHash must be a sha256 hex digest`);
        row.contentHash = value.contentHash.toLowerCase();
    }
    return row;
}
/**
 * Normalise the shareable fields of a card (what the Agent submits and what
 * the person may edit before confirming). Identity fields are added by the
 * service from the executing session, never taken from this input.
 */
export function normalizeContextCardFields(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input))
        fail('fields must be an object');
    const references = input.references === undefined ? [] : input.references;
    if (!Array.isArray(references))
        fail('references must be an array');
    if (references.length > MAX_CARD_REFERENCES)
        fail(`references exceeds ${MAX_CARD_REFERENCES} items`);
    return {
        goal: cleanText(input.goal, 'goal', MAX_CARD_GOAL, { multiline: true }),
        decisions: cleanItems(input.decisions, 'decisions'),
        openQuestions: cleanItems(input.openQuestions, 'openQuestions'),
        references: references.map(cleanReference),
    };
}
/** One-line title for the shared document, derived from the goal. */
export function contextCardTitle(fields, createdAt) {
    const firstLine = String(fields.goal ?? '').split('\n')[0].trim();
    const day = typeof createdAt === 'string' ? createdAt.slice(0, 10) : '';
    const head = firstLine.length > 60 ? `${firstLine.slice(0, 59)}…` : firstLine;
    return `上下文卡：${head}${day === '' ? '' : `（${day}）`}`.slice(0, 200);
}
const referenceLine = (ref) => {
    const parts = [`[${ref.kind}] ${ref.label}`];
    if (ref.path)
        parts.push(ref.path);
    if (ref.documentId)
        parts.push(`document ${ref.documentId}${ref.revisionId ? `@${ref.revisionId}` : ''}${ref.contentHash ? ` #${ref.contentHash.slice(0, 12)}` : ''}`);
    else if (ref.revisionId)
        parts.push(`revision ${ref.revisionId}`);
    return `- ${parts.join(' · ')}`;
};
/**
 * Render the exact Markdown that will be shared. The first line states the
 * provenance (authoring session, confirming person); decision/question
 * marker blocks come before references so a bounded context packet keeps
 * them even when it truncates.
 */
export function renderContextCard(draft, { confirmedBy = '' } = {}) {
    const author = [draft.sessionTitle, draft.workspace].filter((part) => part).join(' · ') || '本地会话';
    const confirmer = String(confirmedBy ?? '').trim() || '本人';
    const lines = [
        `> 来源：由本地会话「${author}」的 Agent 整理，经「${confirmer}」确认分享。代码与原始会话未离开本机。`,
        '',
        '# 目标',
        '',
        draft.goal,
    ];
    if (draft.decisions?.length) {
        lines.push('', '## 已确认决策');
        for (const decision of draft.decisions)
            lines.push('', ':::context-decision', decision, ':::');
    }
    if (draft.openQuestions?.length) {
        lines.push('', '## 待澄清问题');
        for (const question of draft.openQuestions)
            lines.push('', ':::context-question', question, ':::');
    }
    if (draft.references?.length) {
        lines.push('', '## 引用', '', ...draft.references.map(referenceLine));
    }
    return lines.join('\n');
}
/**
 * Reject a card whose rendered form would exceed the byte budget. Checked
 * at submit/edit time with headroom for the confirmer's name, so confirming
 * can never fail on size alone.
 */
export function assertContextCardFits(draft) {
    const bytes = Buffer.byteLength(renderContextCard(draft));
    if (bytes > MAX_CARD_RENDER_BYTES - CONFIRMER_RESERVE_BYTES)
        fail(`rendered card is ${bytes} bytes; the limit is ${MAX_CARD_RENDER_BYTES} bytes`);
    return bytes;
}
/**
 * Strict shape check for one stored draft row. The store runs this on every
 * read and write, so a hand-edited or torn file fails loudly instead of
 * sharing something nobody confirmed.
 */
export function validateContextCardDraft(row) {
    if (!row || typeof row !== 'object' || Array.isArray(row))
        fail('draft must be an object');
    const allowed = [
        'draftId',
        'roomId',
        'authorKey',
        'sessionTitle',
        'workspace',
        'goal',
        'decisions',
        'openQuestions',
        'references',
        'status',
        'createdAt',
        'sharedDocumentId',
        'sharedRevisionId',
        'sharedContentHash',
    ];
    for (const key of Object.keys(row))
        if (!allowed.includes(key))
            fail(`draft has unknown field ${key}`);
    for (const key of ['draftId', 'roomId', 'authorKey'])
        if (typeof row[key] !== 'string' || row[key] === '' || row[key].length > 300 || CONTROL.test(row[key]))
            fail(`draft.${key} is invalid`);
    if (typeof row.sessionTitle !== 'string' || row.sessionTitle.length > 200 || CONTROL.test(row.sessionTitle))
        fail('draft.sessionTitle is invalid');
    // Workspace is a display name only; a path separator means an absolute
    // path slipped in, which must never reach the room.
    if (typeof row.workspace !== 'string' ||
        row.workspace.length > 120 ||
        CONTROL.test(row.workspace) ||
        /[\\/]/.test(row.workspace))
        fail('draft.workspace must be a workspace name, not a path');
    if (!CARD_STATUSES.includes(row.status))
        fail('draft.status is invalid');
    if (typeof row.createdAt !== 'string' || Number.isNaN(Date.parse(row.createdAt)))
        fail('draft.createdAt is invalid');
    for (const key of ['sharedDocumentId', 'sharedRevisionId'])
        if (row[key] !== undefined && (typeof row[key] !== 'string' || row[key] === '' || row[key].length > 300))
            fail(`draft.${key} is invalid`);
    if (row.sharedContentHash !== undefined &&
        (typeof row.sharedContentHash !== 'string' || !/^[a-f0-9]{64}$/.test(row.sharedContentHash)))
        fail('draft.sharedContentHash is invalid');
    if (row.status === 'shared' && (!row.sharedDocumentId || !row.sharedRevisionId || !row.sharedContentHash))
        fail('a shared draft must record its document version');
    // Re-normalising proves the shareable fields still obey every limit.
    const fields = normalizeContextCardFields(row);
    if (JSON.stringify(fields) !== JSON.stringify({
        goal: row.goal,
        decisions: row.decisions,
        openQuestions: row.openQuestions,
        references: row.references,
    }))
        fail('draft fields are not in normalised form');
    assertContextCardFits(row);
    return row;
}
/**
 * Confirm-and-share orchestration with injected effects, so the state
 * machine is testable without a node. `createDocument` mints the shared
 * document (routed to the room Leader by the caller), `announce` posts the
 * room message pinning that version, `save` persists the draft row.
 *
 * Idempotency: a shared draft returns as-is; a pending draft that already
 * minted its document (announce failed afterwards) retries only the
 * announcement. Any failure leaves the draft pending with its edits saved,
 * so the person can simply confirm again.
 */
export async function confirmContextCardDraft({ draft, edits, confirmedBy, createDocument, announce, save }) {
    if (draft.status === 'shared')
        return { draft, alreadyShared: true };
    if (draft.status !== 'pending')
        fail('only a pending draft can be confirmed');
    let row = { ...draft };
    if (edits !== undefined) {
        const fields = normalizeContextCardFields(edits);
        const changed = JSON.stringify(fields) !== JSON.stringify({
            goal: row.goal,
            decisions: row.decisions,
            openQuestions: row.openQuestions,
            references: row.references,
        });
        if (changed && row.sharedDocumentId)
            fail('this card already created its document; edits can no longer change what was shared');
        if (changed) {
            row = { ...row, ...fields };
            assertContextCardFits(row);
            await save(row);
        }
    }
    const title = contextCardTitle(row, row.createdAt);
    const content = renderContextCard(row, { confirmedBy });
    if (Buffer.byteLength(content) > MAX_CARD_RENDER_BYTES)
        fail(`rendered card exceeds ${MAX_CARD_RENDER_BYTES} bytes`);
    if (!row.sharedDocumentId) {
        const created = await createDocument({ title, content, draftId: row.draftId });
        row = {
            ...row,
            sharedDocumentId: created.documentId,
            sharedRevisionId: created.revisionId,
            sharedContentHash: created.contentHash,
        };
        validateContextCardDraft(row);
        await save(row);
    }
    await announce({
        title,
        draftId: row.draftId,
        documentId: row.sharedDocumentId,
        revisionId: row.sharedRevisionId,
        contentHash: row.sharedContentHash,
        decisions: row.decisions.length,
        openQuestions: row.openQuestions.length,
    });
    row = { ...row, status: 'shared' };
    validateContextCardDraft(row);
    await save(row);
    return { draft: row, alreadyShared: false, title, content };
}
