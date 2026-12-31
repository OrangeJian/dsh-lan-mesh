// Generated from src/lib/context-delivery-store.mts by scripts/build-typescript.mjs
import * as fs from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
export const MAX_CONTEXT_DELIVERIES = 10000;
export const MAX_CONTEXT_LEDGER_BYTES = 16 * 1024 * 1024;
const canonical = (value) => JSON.stringify(value, (_key, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v)
        .sort()
        .map((k) => [k, v[k]]))
    : v);
const statuses = new Set(['prepared', 'delivered', 'failed', 'unknown']);
/** Single writer instance per path. record before dispatch; mark afterward. */
export class ContextDeliveryStore {
    #projects;
    #path;
    #tail = Promise.resolve();
    #io;
    #maxRecords;
    #maxBytes;
    constructor(path, { projects, io = fs, maxRecords = MAX_CONTEXT_DELIVERIES, maxBytes = MAX_CONTEXT_LEDGER_BYTES } = {}) {
        this.#projects = projects;
        this.#path = path;
        this.#io = io;
        this.#maxRecords = Math.min(maxRecords, MAX_CONTEXT_DELIVERIES);
        this.#maxBytes = Math.min(maxBytes, MAX_CONTEXT_LEDGER_BYTES);
        if (!Number.isSafeInteger(this.#maxRecords) ||
            this.#maxRecords < 1 ||
            !Number.isSafeInteger(this.#maxBytes) ||
            this.#maxBytes < 1)
            throw new TypeError('Invalid ledger limits');
    }
    #validate(rows) {
        if (!Array.isArray(rows) || rows.length > this.#maxRecords)
            throw new Error('Invalid context ledger');
        const ids = new Set();
        for (const row of rows) {
            if (!row ||
                typeof row.deliveryId !== 'string' ||
                !row.deliveryId ||
                typeof row.recipient !== 'string' ||
                !row.recipient ||
                !row.packet ||
                typeof row.packet !== 'object' ||
                Array.isArray(row.packet) ||
                !statuses.has(row.status) ||
                !Array.isArray(row.outcomes) ||
                ids.has(row.deliveryId))
                throw new Error('Invalid context ledger');
            ids.add(row.deliveryId);
            for (const outcome of row.outcomes)
                if (!outcome || !statuses.has(outcome.status) || outcome.status === 'prepared')
                    throw new Error('Invalid context ledger');
            if (row.status !== (row.outcomes.at(-1)?.status ?? 'prepared'))
                throw new Error('Invalid context ledger');
        }
    }
    async #read() {
        try {
            const handle = await this.#io.open(this.#path, 'r');
            let raw;
            try {
                if ((await handle.stat()).size > this.#maxBytes)
                    throw new Error('Context ledger capacity exceeded');
                raw = await handle.readFile('utf8');
            }
            finally {
                await handle.close();
            }
            const value = JSON.parse(raw);
            if (value.version !== 1)
                throw new Error('Invalid context ledger');
            this.#validate(value.deliveries);
            return this.#projects?.sync('deliveries', { deliveries: value.deliveries }, true).deliveries ?? value.deliveries;
        }
        catch (error) {
            if (error.code === 'ENOENT') {
                this.#projects?.sync('deliveries', { deliveries: [] });
                return [];
            }
            throw error;
        }
    }
    async #write(rows) {
        this.#validate(rows);
        const raw = canonical({ version: 1, deliveries: rows });
        if (Buffer.byteLength(raw) > this.#maxBytes)
            throw new Error('Context ledger capacity exceeded');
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
            this.#projects?.sync('deliveries', { deliveries: rows });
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
        return this.#read();
    }
    record(record) {
        const snapshot = JSON.parse(canonical(record));
        delete snapshot.status;
        delete snapshot.outcomes;
        return this.#queue(async () => {
            const rows = await this.#read();
            const prior = rows.find((x) => x.deliveryId === snapshot.deliveryId);
            if (prior) {
                const { status, outcomes, ...immutable } = prior;
                if (canonical(immutable) !== canonical(snapshot))
                    throw new Error('Conflicting delivery retry');
                return structuredClone(prior);
            }
            const row = { ...snapshot, status: 'prepared', outcomes: [] };
            rows.push(row);
            await this.#write(rows);
            return structuredClone(row);
        });
    }
    mark(deliveryId, outcome) {
        const snapshot = JSON.parse(canonical(outcome));
        return this.#queue(async () => {
            if (!['delivered', 'failed', 'unknown'].includes(snapshot.status))
                throw new TypeError('Invalid delivery outcome');
            const rows = await this.#read();
            const row = rows.find((x) => x.deliveryId === deliveryId);
            if (!row)
                throw new Error('Delivery not found');
            if (canonical(row.outcomes.at(-1)) === canonical(snapshot))
                return structuredClone(row);
            if (['delivered', 'failed'].includes(row.status))
                throw new Error('Delivery has terminal outcome');
            row.outcomes.push(snapshot);
            row.status = snapshot.status;
            await this.#write(rows);
            return structuredClone(row);
        });
    }
}
