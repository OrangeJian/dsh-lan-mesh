import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile, appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { appendInbox, loadNodeInbox, meshRootDir, readRoomHistory, rewriteInbox } from '../lib/store.mjs';
import { RoomMessages } from '../lib/room-messages.mjs';
import { stat } from 'node:fs/promises';

const row = (id, room = 'a', nodeId = 'n') => ({
  envelope: { id, kind: 'room-message', room, from: { nodeId, sessionId: 's' },
    text: '中文', sentAt: '2026-01-01T00:00:00Z', mentions: [{ memberKey: 'n/s' }] },
  receivedAt: '2026-01-02T00:00:00Z', read: false,
});

async function fixture(t) {
  const env = { ...process.env };
  const home = await mkdtemp(join(tmpdir(), 'room-messages-'));
  process.env.DSH_HOME = home;
  delete process.env.DSH_LAN_MESH_ROOM_SQLITE;
  const dir = meshRootDir(0);
  await mkdir(dir, { recursive: true });
  const handles = [];
  t.after(async () => {
    for (const handle of handles) handle.close();
    for (const key of ['DSH_HOME', 'DSH_LAN_MESH_ROOM_SQLITE']) {
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
    }
    await rm(home, { recursive: true, force: true });
  });
  return {
    file: join(dir, 'inbox.jsonl'), db: join(dir, 'room-messages.sqlite'),
    async start() {
      const handle = await loadNodeInbox({ port: 0 });
      handles.push(handle);
      return handle;
    },
  };
}
const page = (options = {}) => readRoomHistory({ port: 0, room: 'a', ...options });
const send = record => appendInbox(record, { port: 0 });

test('project import isolates rooms and notes, merges replays and retains author-bound cursors', async t => {
  const f = await fixture(t);
  const note = row('private', 'c');
  note.envelope.kind = 'note';
  for (const record of [row('1'), row('2','b'), note, row('1','a','other'), { ...row('1'), read: true }])
    await send(record);
  const original = await readFile(f.file);
  const handle = await f.start();
  assert.equal(handle.status(), 'sqlite');
  assert.deepEqual(await readFile(f.file), original);
  assert.equal((await page({ room: 'c' })).records.length, 0);
  const { cursor, records } = await page({ limit: 1 });
  assert.equal(records[0].envelope.from.nodeId, 'other');
  assert.ok(cursor);
  await send(row('late'));
  handle.close();
  assert.equal((await f.start()).status(), 'sqlite');
  assert.deepEqual((await page({ cursor })).records, [{ ...row('1'), read: true }]);
  assert.equal((await page()).records.length, 3);
  await assert.rejects(page({ room: 'b', cursor }), /cursor/);
  await assert.rejects(page({ before: { nodeId: 'n', id: 'missing' } }), /cursor/);
});

test('topic, attachments, document versions and delivery survive checkpoint and replay', async t => {
  const f = await fixture(t);
  const handle = await f.start();
  const message = row('project');
  Object.assign(message.envelope, {
    text: '[LAN reply 12345678-1234-1234-1234-123456789abc]\n继续',
    attachments: [{ id: 'file' }],
    contextPacket: { taskId: 'task', selectedDocumentVersions: [{ documentId: 'doc', version: 2 }] },
  });
  await send(message);
  handle.delivered(message.envelope, [{ nodeId: 'remote', ok: true, deliveredAt: message.receivedAt }]);
  const update = structuredClone(message);
  update.envelope.sentAt = update.receivedAt;
  update.read = true;
  await rewriteInbox([update], { port: 0, preserveUnlisted: true });
  handle.close();
  await appendFile(f.file, 'broken\n');
  assert.equal((await f.start()).status(), 'sqlite');
  assert.deepEqual((await page()).records, [{ ...message, read: true }]);
  const db = new DatabaseSync(f.db, { readOnly: true });
  try {
    assert.equal(db.prepare("SELECT task_id FROM messages WHERE kind='reply'").get().task_id, 'task');
    for (const table of ['mentions', 'attachments', 'documents', 'deliveries'])
      assert.equal(db.prepare('SELECT count(*) AS n FROM ' + table).get().n, 1);
  } finally { db.close(); }
});

test('a truncated last line cannot swallow a new message, even on rollback', async t => {
  const f = await fixture(t);
  await writeFile(f.file, '{"envelope":');
  const handle = await f.start();
  await send(row('saved'));
  handle.close();
  process.env.DSH_LAN_MESH_ROOM_SQLITE = '0';
  assert.equal((await f.start()).status(), 'log');
  assert.deepEqual((await page()).records, [row('saved')]);
});

test('unavailable SQLite and external edits fall back to journal without stale pages', async t => {
  const f = await fixture(t);
  await mkdir(f.db);
  assert.equal((await f.start()).status(), 'degraded');
  await send(row('1'));
  assert.deepEqual((await page()).records, [row('1')]);
  await rm(f.db, { recursive: true });
  const handle = await f.start();
  assert.equal(handle.status(), 'sqlite');
  await appendFile(f.file, JSON.stringify(row('2')) + '\n');
  assert.deepEqual((await page()).records, [row('1'), row('2')]);
  assert.equal(handle.status(), 'degraded');
  assert.equal((await f.start()).status(), 'sqlite');
  assert.deepEqual((await page()).records, [row('1'), row('2')]);
});

test('page limit is clamped, delivered reports writes, database is owner-only', async t => {
  const f = await fixture(t);
  const dir = meshRootDir(0);
  const db = new RoomMessages(dir);
  t.after(() => db.close());
  db.sync([row('1'), row('2'), row('3')], 'stamp');
  assert.equal(db.page('a', null, -1).length, 2);
  assert.equal(db.page('a', null, 0).length, 2);
  assert.equal(db.delivered(row('1').envelope, [{ nodeId: 'remote', ok: true }]), 1);
  assert.equal(db.delivered(row('missing').envelope, [{ nodeId: 'remote', ok: true }]), 0);
  assert.equal((await stat(f.db)).mode & 0o777, 0o600);
});
