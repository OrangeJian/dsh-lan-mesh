// Generated from src/lib/read-receipts.mts by scripts/build-typescript.mjs
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
export function messageKey(item) {
    return JSON.stringify([item.from?.nodeId ?? '', item.id]);
}
// One file per Mesh instance. The log owns message content. Receipts never
// persist text, attachments or credentials. A batch either commits in full or
// leaves the caller's unread projection untouched.
export class ReadReceipts {
    db;
    constructor(directory) {
        this.db = new DatabaseSync(join(directory, 'read-receipts.sqlite'));
        try {
            this.db.exec(`
        PRAGMA busy_timeout=500;
        CREATE TABLE IF NOT EXISTS receipts (
          viewer TEXT NOT NULL, origin TEXT NOT NULL, message TEXT NOT NULL,
          PRIMARY KEY(viewer,origin,message)
        ) WITHOUT ROWID;
      `);
        }
        catch (error) {
            this.db.close();
            throw error;
        }
    }
    keys(viewer) {
        const rows = this.db.prepare('SELECT origin,message FROM receipts WHERE viewer=?').all(viewer);
        return new Set(rows.map((row) => JSON.stringify([row.origin, row.message])));
    }
    mark(viewer, items) {
        const insert = this.db.prepare('INSERT OR IGNORE INTO receipts(viewer,origin,message) VALUES(?,?,?)');
        this.db.exec('BEGIN IMMEDIATE');
        try {
            for (const row of items) {
                if (!row.id)
                    throw Error('Missing message id');
                insert.run(viewer, row.from?.nodeId ?? '', row.id);
            }
            this.db.exec('COMMIT');
        }
        catch (error) {
            this.db.exec('ROLLBACK');
            throw error;
        }
    }
    close() {
        this.db.close();
    }
}
