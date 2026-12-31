// Generated from src/lib/context-card-store.mts by scripts/build-typescript.mjs
/**
 * Local-only persistence for context-card drafts.
 *
 * A draft exists on this machine and nowhere else until the person confirms
 * it in the panel; nothing in this file talks to a peer. The conventions
 * mirror context-delivery-store: `{version: 1}` envelope, strict validation
 * on every read and write, atomic replace with 0600, one serial queue.
 */
import * as fs from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { validateContextCardDraft } from './context-card.mjs';
export const MAX_CONTEXT_CARD_DRAFTS = 500;
export const MAX_CONTEXT_CARD_BYTES = 4 * 1024 * 1024;
/** Single writer instance per path. */
export class ContextCardDraftStore {
    #projects;
    #path;
    #tail = Promise.resolve();
    #io;
    #maxRecords;
    #maxBytes;
    constructor(path, { projects, io = fs, maxRecords = MAX_CONTEXT_CARD_DRAFTS, maxBytes = MAX_CONTEXT_CARD_BYTES } = {}) {
        this.#projects = projects;
        this.#path = path;
        this.#io = io;
        this.#maxRecords = Math.min(maxRecords, MAX_CONTEXT_CARD_DRAFTS);
        this.#maxBytes = Math.min(maxBytes, MAX_CONTEXT_CARD_BYTES);
        if (!Number.isSafeInteger(this.#maxRecords) ||
            this.#maxRecords < 1 ||
            !Number.isSafeInteger(this.#maxBytes) ||
            this.#maxBytes < 1)
            throw new TypeError('Invalid context card draft limits');
    }
    #validate(rows) {
        if (!Array.isArray(rows) || rows.length > this.#maxRecords)
            throw new Error('Invalid context card draft store');
        const ids = new Set();
        for (const row of rows) {
            try {
                validateContextCardDraft(row);
            }
            catch {
                throw new Error('Invalid context card draft store');
            }
            if (ids.has(row.draftId))
                throw new Error('Invalid context card draft store');
            ids.add(row.draftId);
        }
    }
    async #read() {
        try {
            const handle = await this.#io.open(this.#path, 'r');
            let raw;
            try {
                if ((await handle.stat()).size > this.#maxBytes)
                    throw new Error('Context card draft store capacity exceeded');
                raw = await handle.readFile('utf8');
            }
            finally {
                await handle.close();
            }
            const value = JSON.parse(raw);
            if (value.version !== 1)
                throw new Error('Invalid context card draft store');
            this.#validate(value.drafts);
            return this.#projects?.sync('drafts', { drafts: value.drafts }, true).drafts ?? value.drafts;
        }
        catch (error) {
            if (error.code === 'ENOENT') {
                this.#projects?.sync('drafts', { drafts: [] });
                return [];
            }
            throw error;
        }
    }
    async #write(rows) {
        this.#validate(rows);
        const raw = JSON.stringify({ version: 1, drafts: rows });
        if (Buffer.byteLength(raw) > this.#maxBytes)
            throw new Error('Context card draft store capacity exceeded');
        await this.#io.mkdir(dirname(this.#path), { recursive: true, mode: 0o700 });
        const temp = this.#path + '.' + randomUUID() + '.tmp';
        let handle;
        try {
            handle = await this.#io.open(temp, 'wx', 0o600);
            await handle.writeFile(raw, 'utf8');
            await handle.sync();
            await handle.close();
            handle = null;
            await this.#io.rename(temp, this.#path);
            this.#projects?.sync('drafts', { drafts: rows });
        }
        finally {
            if (handle)
                await handle.close().catch(() => { });
            await this.#io.unlink(temp).catch((error) => {
                if (error.code !== 'ENOENT')
                    throw error;
            });
        }
    }
    #queue(action) {
        const run = this.#tail.then(action);
        this.#tail = run.catch(() => { });
        return run;
    }
    async list() {
        await this.#tail;
        return structuredClone(await this.#read());
    }
    /** Insert one new draft, pruning oldest settled rows when full. */
    add(draft) {
        const snapshot = structuredClone(draft);
        validateContextCardDraft(snapshot);
        return this.#queue(async () => {
            const rows = await this.#read();
            if (rows.some((row) => row.draftId === snapshot.draftId))
                throw new Error('Context card draft already exists');
            while (rows.length >= this.#maxRecords) {
                // Settled history goes first; a pending draft is somebody's
                // unconfirmed work and is never pruned silently.
                const at = rows.findIndex((row) => row.status !== 'pending');
                if (at === -1)
                    throw new Error('Too many pending context card drafts; confirm or discard some first');
                rows.splice(at, 1);
            }
            rows.push(snapshot);
            await this.#write(rows);
            return structuredClone(snapshot);
        });
    }
    /**
     * Replace one draft row inside the serial queue. The updater receives a
     * clone and returns the next row (or throws to abort without writing);
     * the result must keep the same draftId and pass strict validation.
     */
    mutate(draftId, update) {
        return this.#queue(async () => {
            const rows = await this.#read();
            const at = rows.findIndex((row) => row.draftId === draftId);
            if (at === -1)
                throw new Error('Context card draft not found');
            const next = update(structuredClone(rows[at]));
            if (!next || next.draftId !== draftId)
                throw new Error('Context card draft identity cannot change');
            validateContextCardDraft(next);
            rows[at] = structuredClone(next);
            await this.#write(rows);
            return structuredClone(next);
        });
    }
}
