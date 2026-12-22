import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { MeshNode } from '../lib/service.mjs';

test('two signed HTTP nodes preserve identity and separate viewer reads across receiver restart', async (t) => {
  const old = process.env.DSH_HOME;
  const home = (process.env.DSH_HOME = await mkdtemp(join(tmpdir(), 'mesh-reconnect-')));
  const nodes = [];
  t.after(async () => {
    for (const n of nodes) await n.close();
    if (old === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = old;
    await rm(home, { recursive: true, force: true });
  });
  const clusterSecret = randomUUID();
  async function open(port) {
    const node = new MeshNode({
      config: {
        displayName: 'device-' + port,
        port,
        discoveryPort: 0,
        clusterSecret,
        autoWake: false,
        trustedPeers: ['pending'],
      },
    });
    nodes.push(node);
    await node.start();
    return node;
  }
  const sender = await open(0);
  const slot = sender.port === 45898 ? 45899 : 45898;
  let receiver = await open(slot);
  const target = receiver.nodeId;
  sender.config.trustedPeers = [target];
  receiver.config.trustedPeers = [sender.nodeId];
  // Supply a loopback route, leaving transport, signing, storage and ACLs real.
  sender.resolvePeers = () => [{ nodeId: target, address: '127.0.0.1', httpPort: receiver.port }];
  const send = async (text) => (await sender.send({ target, text })).delivered[0].ok;
  const check = () => receiver.snapshot({ sessionId: 'human', workCenter: true }).readiness;
  assert.equal(check().receipts, 'sqlite');
  assert.equal(check().signed, true);
  assert.equal(JSON.stringify(check()).includes(clusterSecret), false);
  assert.equal(receiver.snapshot({ sessionId: 'worker', workCenter: true }).readiness, undefined);
  assert.equal(await send('first'), true);
  receiver.inbox({ sessionId: 'worker', markRead: true });
  assert.equal(receiver.humanInbox().unread, 1);
  await receiver.confirmInbox(receiver.humanInbox().revision);
  assert.equal(await send('second'), true);
  const offlinePort = receiver.port;
  await receiver.close();
  sender.resolvePeers = () => [{ nodeId: target, address: '127.0.0.1', httpPort: offlinePort }];
  assert.equal(await send('offline'), false);
  receiver = await open(slot);
  receiver.config.trustedPeers = [sender.nodeId];
  assert.equal(receiver.nodeId, target);
  sender.resolvePeers = () => [{ nodeId: target, address: '127.0.0.1', httpPort: receiver.port }];
  assert.deepEqual(
    receiver.humanInbox().messages.map((m) => m.text),
    ['second'],
  );
  assert.equal(receiver.inbox({ sessionId: 'worker', unreadOnly: true }).messages.length, 1);
  assert.equal(await send('third'), true);
  assert.deepEqual(
    receiver.humanInbox().messages.map((m) => m.text),
    ['second', 'third'],
  );
});
