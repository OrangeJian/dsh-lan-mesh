// Generated from src/lib/room-messages.mts by scripts/build-typescript.mjs
import { DatabaseSync } from 'node:sqlite';
import { chmodSync } from 'node:fs';
import { join } from 'node:path';
import { projectMessage } from './project-discussion.mjs';
// JSONL remains the recovery journal. A stamp belongs to the same transaction
// as its rows, so a crash between the two writes forces a replay.
export class RoomMessages {
    db;
    constructor(directory) {
        const file = join(directory, 'room-messages.sqlite');
        this.db = new DatabaseSync(file);
        try {
            this.db.exec(`
        PRAGMA busy_timeout=5000;
        PRAGMA journal_mode=WAL;
        PRAGMA synchronous=NORMAL;
        CREATE TABLE IF NOT EXISTS checkpoint (slot INTEGER PRIMARY KEY CHECK(slot=1), stamp TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS messages (
          seq INTEGER PRIMARY KEY, room TEXT NOT NULL, origin TEXT NOT NULL, id TEXT NOT NULL,
          session TEXT NOT NULL, kind TEXT NOT NULL, topic_id TEXT NOT NULL, record TEXT NOT NULL,
          task_id TEXT AS (json_extract(record,'$.envelope.contextPacket.taskId')),
          sent_at TEXT AS (json_extract(record,'$.envelope.sentAt')),
          received_at TEXT AS (json_extract(record,'$.receivedAt')),
          UNIQUE(room,origin,id)
        );
        CREATE INDEX IF NOT EXISTS room_order ON messages(room,seq);
        CREATE INDEX IF NOT EXISTS room_author ON messages(origin,session,room,seq);
        CREATE INDEX IF NOT EXISTS room_topic ON messages(room,topic_id,seq);
        CREATE TABLE IF NOT EXISTS deliveries (
          room TEXT, origin TEXT, id TEXT, destination TEXT, ok INTEGER, delivered_at TEXT,
          PRIMARY KEY(room,origin,id,destination)
        );
        CREATE VIEW IF NOT EXISTS mentions AS
          SELECT m.seq, j.value AS mention FROM messages m, json_each(m.record,'$.envelope.mentions') j;
        CREATE VIEW IF NOT EXISTS attachments AS
          SELECT m.seq, j.value AS attachment FROM messages m, json_each(m.record,'$.envelope.attachments') j;
        CREATE VIEW IF NOT EXISTS documents AS
          SELECT m.seq, j.value AS document FROM messages m,
            json_each(m.record,'$.envelope.contextPacket.selectedDocumentVersions') j;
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
    hasMessages() {
        return !!this.db.prepare('SELECT 1 FROM messages LIMIT 1').get();
    }
    matches(stamp) {
        return this.db.prepare('SELECT stamp FROM checkpoint WHERE slot=1').get()?.stamp === stamp;
    }
    sync(records, stamp, incremental = false) {
        this.db.exec('BEGIN IMMEDIATE');
        try {
            if (!incremental)
                this.db.exec('DELETE FROM messages');
            const insert = this.db.prepare(`
        INSERT INTO messages(room,origin,id,session,kind,topic_id,record) VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(room,origin,id) DO UPDATE SET record=json_set(messages.record,'$.read',json('true'))
        WHERE json_extract(excluded.record,'$.read')=1 AND NOT coalesce(json_extract(messages.record,'$.read'),0)
      `);
            for (const row of records) {
                const e = row?.envelope;
                if (!['room-message', 'room-task'].includes(e?.kind) || typeof e.room !== 'string' || !e.room ||
                    typeof e.from?.nodeId !== 'string' || typeof e.id !== 'string')
                    continue;
                const topic = projectMessage(e.text);
                insert.run(e.room, e.from.nodeId, e.id, String(e.from.sessionId ?? ''), e.kind === 'room-task' ? 'room-task' : topic.kind, topic.id, JSON.stringify(row));
            }
            if (!incremental)
                this.db.exec(`DELETE FROM deliveries AS d WHERE NOT EXISTS
        (SELECT 1 FROM messages m WHERE m.room=d.room AND m.origin=d.origin AND m.id=d.id)`);
            this.db.prepare('INSERT OR REPLACE INTO checkpoint VALUES(1,?)').run(stamp);
            this.db.exec('COMMIT');
        }
        catch (error) {
            this.db.exec('ROLLBACK');
            throw error;
        }
    }
    delivered(message, results) {
        const put = this.db.prepare(`INSERT OR REPLACE INTO deliveries
      SELECT room,origin,id,?,?,? FROM messages WHERE room=? AND origin=? AND id=?`);
        let written = 0;
        for (const result of results)
            written += Number(put.run(result.nodeId, Number(result.ok === true), result.deliveredAt || null, message.room, message.from.nodeId, message.id).changes);
        return written;
    }
    page(room, before, limit) {
        const anchor = before && this.db.prepare('SELECT seq FROM messages WHERE room=? AND origin=? AND id=?')
            .get(room, before.node, before.id);
        if (before && !anchor)
            throw Error('room history cursor no longer available');
        const bounded = Number.isFinite(limit) ? Math.max(1, Math.min(100, Math.trunc(limit))) : 50;
        const rows = this.db.prepare('SELECT record FROM messages WHERE room=? AND seq<? ORDER BY seq DESC LIMIT ?')
            .all(room, anchor?.seq ?? Number.MAX_SAFE_INTEGER, bounded + 1);
        return rows.reverse().map(row => JSON.parse(String(row.record)));
    }
    close() {
        this.db.close();
    }
}
