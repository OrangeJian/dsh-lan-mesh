// Generated from src/lib/project-store.mts by scripts/build-typescript.mjs
import { DatabaseSync } from 'node:sqlite';
import { chmodSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const collections = {
    rooms: ['rooms'],
    documents: ['documents', 'revisions', 'proposals', 'events', 'maintainers', 'outbox', 'idempotency'],
    drafts: ['drafts'],
    deliveries: ['deliveries'],
    bindings: ['bindings'],
};
// One database per node. JSON commits remain compatible with older plugins.
// Never substitute unverified SQLite data for a validated source document.
export class ProjectStore {
    log;
    db;
    failed = new Set();
    closed = false;
    constructor(directory, log) {
        this.log = log;
        const file = join(directory, 'projects.sqlite');
        this.db = new DatabaseSync(file);
        try {
            this.db.exec(`
        PRAGMA busy_timeout=5000;
        PRAGMA journal_mode=WAL;
        PRAGMA synchronous=NORMAL;
        PRAGMA secure_delete=ON;
        CREATE TABLE IF NOT EXISTS checkpoints(area TEXT PRIMARY KEY, digest TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS records(
          area TEXT, collection TEXT, id TEXT, position INTEGER, body TEXT NOT NULL,
          PRIMARY KEY(area,collection,id));
        CREATE INDEX IF NOT EXISTS record_order ON records(area,collection,position);
        CREATE INDEX IF NOT EXISTS by_room ON records(collection,json_extract(body,'$.roomId'));
        CREATE VIEW IF NOT EXISTS projects AS SELECT id,body FROM records WHERE area='rooms';
        CREATE VIEW IF NOT EXISTS agents AS SELECT
          json_extract(body,'$.nodeId') AS node, id AS session, json_extract(body,'$.agentId') AS agent
          FROM records WHERE area='bindings';
        CREATE VIEW IF NOT EXISTS members AS SELECT p.id AS room, m.value AS member,
          json_extract(m.value,'$.key') AS member_key, a.agent AS agent_id
          FROM projects p, json_each(p.body,'$.members') m LEFT JOIN agents a
          ON a.node=json_extract(m.value,'$.nodeId') AND a.session=json_extract(m.value,'$.sessionId');
        CREATE VIEW IF NOT EXISTS tasks AS SELECT p.id AS room, json_extract(t.value,'$.id') AS id,
          json_extract(t.value,'$.status') AS status, t.value AS task, a.agent AS assignee_agent_id
          FROM projects p, json_each(p.body,'$.tasks') t LEFT JOIN agents a
          ON a.node=json_extract(t.value,'$.assignee.nodeId') AND a.session=json_extract(t.value,'$.assignee.sessionId');
        CREATE VIEW IF NOT EXISTS document_versions AS SELECT id,body FROM records WHERE collection='revisions';
        CREATE VIEW IF NOT EXISTS context_history AS SELECT id,body FROM records WHERE area='deliveries';
        CREATE TABLE IF NOT EXISTS pending(
          seq INTEGER PRIMARY KEY, origin TEXT, message TEXT, peer TEXT, payload TEXT NOT NULL,
          due INTEGER, expires INTEGER, attempts INTEGER DEFAULT 0, UNIQUE(origin,message,peer));
        CREATE INDEX IF NOT EXISTS pending_due ON pending(due);
      `);
            // Chat/document payloads: owner-only, including WAL sidecars.
            for (const suffix of ['', '-wal', '-shm']) {
                try {
                    chmodSync(file + suffix, 0o600);
                }
                catch { }
            }
        }
        catch (error) {
            this.db.close();
            throw error;
        }
    }
    run(area, action, fallback) {
        if (this.closed)
            return fallback;
        try {
            const result = action();
            this.failed.delete(area);
            return result;
        }
        catch (error) {
            if (!this.failed.has(area))
                this.log('Project SQLite unavailable for ' + area, error);
            this.failed.add(area);
            return fallback;
        }
    }
    sync(area, source, read = false) {
        return this.run(area, () => {
            const digest = hash(source);
            const names = collections[area];
            if (this.db.prepare('SELECT digest FROM checkpoints WHERE area=?').get(area)?.digest === digest) {
                if (!read)
                    return source;
                const result = { ...source };
                const query = this.db.prepare('SELECT id,body FROM records WHERE area=? AND collection=? ORDER BY position');
                for (const name of names) {
                    const rows = query.all(area, name);
                    result[name] = Array.isArray(source[name])
                        ? rows.map(row => JSON.parse(String(row.body)))
                        : Object.fromEntries(rows.map(row => [row.id, JSON.parse(String(row.body))]));
                }
                if (hash(result) === digest)
                    return result;
            }
            this.db.exec('BEGIN IMMEDIATE');
            try {
                const put = this.db.prepare(`INSERT INTO records VALUES(?,?,?,?,?)
          ON CONFLICT(area,collection,id) DO UPDATE SET position=excluded.position,body=excluded.body
          WHERE position<>excluded.position OR body<>excluded.body`);
                const remove = this.db.prepare('DELETE FROM records WHERE area=? AND collection=? AND id=?');
                for (const name of names) {
                    const remaining = new Set(this.db.prepare('SELECT id FROM records WHERE area=? AND collection=?')
                        .all(area, name).map(row => String(row.id)));
                    let pos = 0;
                    for (const [key, row] of Object.entries(source[name])) {
                        const id = Array.isArray(source[name]) ? row.draftId ?? row.deliveryId : key;
                        put.run(area, name, id, pos++, JSON.stringify(row));
                        remaining.delete(id);
                    }
                    for (const id of remaining)
                        remove.run(area, name, id);
                }
                this.db.prepare('INSERT OR REPLACE INTO checkpoints VALUES(?,?)').run(area, digest);
                this.db.exec('COMMIT');
            }
            catch (error) {
                this.db.exec('ROLLBACK');
                throw error;
            }
            return source;
        }, source);
    }
    bindings(registry) {
        const bindings = Object.fromEntries(Object.entries(registry.bindings)
            .map(([id, row]) => [id, { nodeId: row.nodeId, agentId: row.agentId }]));
        this.sync('bindings', { bindings }, true);
    }
    localAgents(node) {
        if (this.failed.has('bindings'))
            return new Map();
        return this.run('agents', () => new Map(this.db.prepare('SELECT session,agent FROM agents WHERE node=?')
            .all(node).map(row => [String(row.session), String(row.agent)])), new Map());
    }
    status() {
        return this.run('count', () => ({
            mode: this.failed.size ? 'degraded' : 'sqlite',
            pending: Number(this.db.prepare('SELECT count(*) AS n FROM pending').get()?.n),
        }), { mode: 'degraded', pending: -1 });
    }
    enqueue(envelope, peer, room, taskId, now = Date.now()) {
        return this.run('queue', () => {
            const payload = JSON.stringify({ envelope, taskId, participants: participants(room, peer, envelope) });
            this.db.prepare('DELETE FROM pending WHERE expires<=?').run(now);
            const size = this.db.prepare('SELECT count(*) AS n, coalesce(sum(length(cast(payload AS blob))),0) AS bytes FROM pending').get();
            if (Number(size.n) >= 1000 || Number(size.bytes) + Buffer.byteLength(payload) > 32 * 1024 * 1024)
                throw Error('Offline delivery capacity reached');
            this.db.prepare('INSERT OR IGNORE INTO pending(origin,message,peer,payload,due,expires) VALUES(?,?,?,?,?,?)')
                .run(envelope.from.nodeId, envelope.id, peer, payload, now + 30000, now + 86400000);
            return true;
        }, false);
    }
    ack(origin, id, peer) {
        this.run('ack', () => {
            this.db.prepare('DELETE FROM pending WHERE origin=? AND message=? AND peer=?').run(origin, id, peer);
        }, undefined);
    }
    purge() {
        this.run('purge', () => {
            this.db.prepare('DELETE FROM pending WHERE expires<=?').run(Date.now());
        }, undefined);
    }
    due(now, peers) {
        return this.run('outbox', () => {
            this.db.prepare('DELETE FROM pending WHERE expires<=?').run(now);
            const query = peers
                ? this.db.prepare(`SELECT * FROM pending WHERE due<=? AND peer IN (SELECT value FROM json_each(?))
            ORDER BY due,seq LIMIT 20`).all(now, JSON.stringify([...peers]))
                : this.db.prepare('SELECT * FROM pending WHERE due<=? ORDER BY due,seq LIMIT 20').all(now);
            return query.map(row => {
                const { envelope, participants, taskId } = JSON.parse(String(row.payload));
                return { ...row, envelope, participants, taskId };
            });
        }, []);
    }
    defer(seq, attempts, now) {
        this.run('retry', () => {
            this.db.prepare('UPDATE pending SET attempts=attempts+1,due=? WHERE seq=?')
                .run(now + Math.min(600000, 30000 * 2 ** Math.min(attempts, 5)), seq);
        }, undefined);
    }
    close() {
        if (!this.closed)
            this.db.close();
        this.closed = true;
    }
}
function participants(room, peer, envelope) {
    return room.members.filter((m) => m.nodeId === peer ||
        (m.nodeId === envelope.from.nodeId && m.sessionId === envelope.from.sessionId))
        .map((m) => [m.nodeId, m.sessionId, m.joinedAt]).sort();
}
export function retryAllowed(row, room, node) {
    const { envelope, peer, taskId } = row;
    if (!room || room.deleted || room.lifecycle?.status === 'archived' || room.id !== envelope.room ||
        envelope.from.nodeId !== node || row.origin !== node || row.message !== envelope.id ||
        !room.members.some((m) => m.nodeId === node && m.sessionId === envelope.from.sessionId) ||
        !room.members.some((m) => m.nodeId === peer) ||
        hash(row.participants) !== hash(participants(room, peer, envelope)))
        return false;
    if (taskId)
        return envelope.kind === 'room-task' && room.tasks.some((t) => t.id === taskId && !t.deleted && t.status !== 'done' && t.assignee.nodeId === peer &&
            envelope.to === peer + '/' + t.assignee.sessionId);
    return envelope.kind === 'room-message' && envelope.to === peer;
}
