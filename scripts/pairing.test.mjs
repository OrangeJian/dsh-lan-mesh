/**
 * Device pairing: store durability, the admission matrix, and the two-node
 * flow end to end — unpaired is refused everywhere, pairing opens exactly
 * that pair, and revoking closes it again.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import {
  PairingStore,
  admitPeer,
  canTalkTo,
  newPairSecret,
  normalizePairingMessage,
  signPairingMessage,
  verifyPairingMessage,
} from '../lib/pairing.mjs';
import { MeshNode } from '../lib/service.mjs';
import { deliverToPeer, fetchAgentsFromPeer, pullStateFromPeer } from '../lib/transport.mjs';

const policy = (over = {}) => ({
  mode: 'required',
  clusterSecret: 'cluster-secret',
  trustedPeers: ['node-trusted'],
  pairSecretFor: (id) => (id === 'node-paired' ? 'pair-secret' : undefined),
  ...over,
});

test('admission matrix: paired uses pair secret, trusted uses cluster, required refuses the rest', () => {
  assert.deepEqual(admitPeer(policy(), 'node-paired'), { secret: 'pair-secret', via: 'paired' });
  assert.deepEqual(admitPeer(policy(), 'node-trusted'), { secret: 'cluster-secret', via: 'trusted' });
  const refused = admitPeer(policy(), 'node-stranger');
  assert.equal(refused.status, 403);
  assert.equal(refused.code, 'UNPAIRED');
  // Open mode keeps the legacy rules: trusted list still binds, otherwise the
  // cluster secret (possibly empty) is the only check.
  assert.equal(admitPeer(policy({ mode: 'open' }), 'node-stranger').code, 'UNTRUSTED');
  assert.deepEqual(admitPeer(policy({ mode: 'open', trustedPeers: [] }), 'node-stranger'), {
    secret: 'cluster-secret',
    via: 'open',
  });
  assert.deepEqual(admitPeer(policy({ mode: 'open', trustedPeers: [], clusterSecret: '' }), 'node-x'), {
    secret: '',
    via: 'open',
  });
  // A paired peer stays admitted in open mode too, still on its pair secret.
  assert.deepEqual(admitPeer(policy({ mode: 'open' }), 'node-paired'), { secret: 'pair-secret', via: 'paired' });
});

test('outbound gate mirrors admission in required mode only', () => {
  assert.equal(canTalkTo(policy(), 'node-paired'), true);
  assert.equal(canTalkTo(policy(), 'node-trusted'), true);
  assert.equal(canTalkTo(policy(), 'node-stranger'), false);
  assert.equal(canTalkTo(policy({ mode: 'open' }), 'node-stranger'), true);
});

test('pairing messages: shape validation and signature coverage', () => {
  const secret = newPairSecret();
  assert.equal(secret.length, 43);
  const message = normalizePairingMessage({
    v: 1,
    action: 'accept',
    pairingId: '123e4567-e89b-12d3-a456-426614174000',
    from: 'node-a',
    to: 'node-b',
    name: 'A',
    sentAt: '2026-12-25T00:00:00.000Z',
    sig: 'a'.repeat(64),
  });
  message.sig = signPairingMessage(message, secret);
  assert.equal(verifyPairingMessage(message, secret), true);
  for (const mutate of [
    (m) => { m.action = 'revoke'; },
    (m) => { m.pairingId = '123e4567-e89b-12d3-a456-426614174001'; },
    (m) => { m.from = 'node-attacker'; },
    (m) => { m.to = 'node-elsewhere'; },
    (m) => { m.sentAt = '2026-12-25T00:00:01.000Z'; },
  ]) {
    const tampered = { ...message };
    mutate(tampered);
    assert.equal(verifyPairingMessage(tampered, secret), false);
  }
  assert.throws(
    () => normalizePairingMessage({ action: 'request', pairingId: 'x', from: 'node-a', to: 'node-b', sentAt: '2026-12-25T00:00:00.000Z', pairSecret: 'short' }),
    (error) => error.code === 'BAD_PAIRING_ID',
  );
  assert.throws(
    () =>
      normalizePairingMessage({
        action: 'request',
        pairingId: '123e4567-e89b-12d3-a456-426614174000',
        from: 'node-a',
        to: 'node-a',
        sentAt: '2026-12-25T00:00:00.000Z',
        pairSecret: secret,
      }),
    (error) => error.code === 'BAD_TARGET',
  );
});

async function tempStore(t, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'mesh-pairing-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return { dir, store: new PairingStore(dir, options) };
}

test('first-run mode decision: fresh install required, existing install open, explicit config wins', async (t) => {
  const fresh = await tempStore(t);
  assert.equal(
    (await fresh.store.load({ configMode: 'auto', freshIdentity: true, hasClusterSecret: false, hasTrustedPeers: false, sentinel: false })).mode,
    'required',
  );
  const existing = await tempStore(t);
  assert.equal(
    (await existing.store.load({ configMode: 'auto', freshIdentity: false, hasClusterSecret: false, hasTrustedPeers: false, sentinel: false })).mode,
    'open',
  );
  const secured = await tempStore(t);
  assert.equal(
    (await secured.store.load({ configMode: 'auto', freshIdentity: true, hasClusterSecret: true, hasTrustedPeers: false, sentinel: false })).mode,
    'open',
  );
  const sentinel = await tempStore(t);
  assert.equal(
    (await sentinel.store.load({ configMode: 'auto', freshIdentity: false, hasClusterSecret: false, hasTrustedPeers: false, sentinel: true })).mode,
    'required',
  );
  const explicit = await tempStore(t);
  assert.equal(
    (await explicit.store.load({ configMode: 'open', freshIdentity: true, hasClusterSecret: false, hasTrustedPeers: false, sentinel: false })).mode,
    'open',
  );
  // The decision persists: a later start with different facts keeps it.
  const again = new PairingStore(fresh.dir);
  assert.equal(
    (await again.load({ configMode: 'auto', freshIdentity: false, hasClusterSecret: false, hasTrustedPeers: false, sentinel: false })).mode,
    'required',
  );
  if (process.platform !== 'win32') {
    assert.equal((await stat(join(fresh.dir, 'pairing.json'))).mode & 0o777, 0o600);
  }
});

test('corrupt store degrades to required with an empty table, never to open', async (t) => {
  const { dir, store } = await tempStore(t);
  await writeFile(join(dir, 'pairing.json'), '{"version":1,"mode":"open","peers":{"node-x":{"secret":"bogus"}}}');
  const loaded = await store.load({ configMode: 'auto', freshIdentity: false, hasClusterSecret: false, hasTrustedPeers: false, sentinel: false });
  assert.equal(loaded.mode, 'required');
  assert.equal(loaded.corrupted, true);
  assert.equal(store.isPaired('node-x'), false);
  const garbage = await tempStore(t);
  await writeFile(join(garbage.dir, 'pairing.json'), 'not json at all');
  assert.equal(
    (await garbage.store.load({ configMode: 'auto', freshIdentity: false, hasClusterSecret: false, hasTrustedPeers: false, sentinel: false })).mode,
    'required',
  );
});

test('pending rows expire and the inbound table is bounded', async (t) => {
  let now = 1_000_000;
  const { store } = await tempStore(t, { clock: () => now });
  await store.load({ configMode: 'required', freshIdentity: true, hasClusterSecret: false, hasTrustedPeers: false, sentinel: false });
  const request = (from) => ({
    action: 'request',
    pairingId: '123e4567-e89b-12d3-a456-426614174000',
    from,
    to: 'node-self',
    name: from,
    pairSecret: newPairSecret(),
    sentAt: new Date(now).toISOString(),
  });
  await store.recordInbound(request('node-a'));
  assert.equal(store.statusOf('node-a'), 'pending-in');
  now += 11 * 60 * 1000;
  assert.equal(store.statusOf('node-a'), 'unpaired');
  await assert.rejects(() => store.acceptInbound('node-a'), (error) => error.code === 'PAIRING_NOT_PENDING');
  for (let i = 0; i < 16; i += 1) await store.recordInbound(request('node-flood-' + i));
  await assert.rejects(
    () => store.recordInbound(request('node-flood-16')),
    (error) => error.code === 'PAIRING_PENDING_FULL',
  );
});

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test('two nodes: unpaired refused, pairing opens the pair, revoke closes it again', async (t) => {
  const old = process.env.DSH_HOME;
  const home = (process.env.DSH_HOME = await mkdtemp(join(tmpdir(), 'mesh-pairing-nodes-')));
  const nodes = [];
  t.after(async () => {
    for (const node of nodes) await node.close().catch(() => {});
    if (old === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = old;
    await rm(home, { recursive: true, force: true });
  });
  async function open(name) {
    const node = new MeshNode({
      config: {
        displayName: name,
        port: await freePort(),
        discoveryPort: await freePort(),
        clusterSecret: '',
        autoWake: false,
        trustedPeers: [],
        pairingMode: 'auto',
      },
    });
    nodes.push(node);
    await node.start();
    return node;
  }
  const a = await open('device-a');
  const b = await open('device-b');
  // Fresh installs with no secret and no trusted peers start required.
  assert.equal(a.pairing.mode, 'required');
  assert.equal(b.pairing.mode, 'required');
  assert.equal(a.describe().security.mode, 'required');
  assert.equal(a.describe().secured, false);
  const route = (peer) => [{ nodeId: peer.nodeId, name: peer.identity.name, address: '127.0.0.1', httpPort: peer.port, source: 'static' }];
  a.resolvePeers = () => route(b);
  b.resolvePeers = () => route(a);

  // Outbound is gated before anything leaves: delivered reports UNPAIRED and
  // sync refuses instead of pushing room state.
  const refusedSend = await a.send({ target: b.nodeId, text: 'before pairing' });
  assert.equal(refusedSend.delivered[0].ok, false);
  assert.match(refusedSend.delivered[0].error, /UNPAIRED/);
  const refusedSync = await a.syncRooms([b.nodeId]);
  assert.equal(refusedSync.synced[0].ok, false);
  assert.match(refusedSync.synced[0].error, /UNPAIRED/);
  assert.deepEqual(refusedSync.pushed, []);

  // Inbound is refused even when the sender bypasses its own gate and signs
  // with a secret it invented: send, state and agents all answer UNPAIRED.
  const forged = {
    id: 'msg-forged',
    from: { nodeId: a.nodeId, name: 'device-a' },
    to: b.nodeId,
    kind: 'note',
    topic: '',
    room: '',
    text: 'forged',
    sentAt: new Date().toISOString(),
  };
  await assert.rejects(
    () => deliverToPeer({ address: '127.0.0.1', port: b.port, envelope: forged, secret: 'invented' }),
    (error) => error.code === 'UNPAIRED' && error.status === 403,
  );
  await assert.rejects(
    () =>
      pullStateFromPeer({
        address: '127.0.0.1',
        port: b.port,
        secret: 'invented',
        fromNodeId: a.nodeId,
        fromName: 'device-a',
      }),
    (error) => error.code === 'UNPAIRED',
  );
  await assert.rejects(
    () =>
      fetchAgentsFromPeer({
        address: '127.0.0.1',
        port: b.port,
        secret: '',
        fromNodeId: a.nodeId,
        fromName: 'device-a',
      }),
    (error) => error.code === 'UNPAIRED',
  );
  // Discovery/info stays open and advertises the pairing capability.
  const info = await (await fetch(`http://127.0.0.1:${b.port}/lan-mesh/v1/info`)).json();
  assert.equal(info.node.pairing, 1);
  assert.equal(info.node.security.mode, 'required');

  // A asks, B sees the pending request with the full node id, B accepts.
  const asked = await a.pairingRequest(b.nodeId);
  assert.equal(asked.status, 'pending');
  assert.equal(a.pairing.statusOf(b.nodeId), 'pending-out');
  const pending = b.snapshot({ sessionId: 'human', workCenter: true }).pairing.pendingIn;
  assert.equal(pending.length, 1);
  assert.equal(pending[0].nodeId, a.nodeId);
  b.configuredPeers = route(a);
  b.staticSeen.set(a.nodeId, Date.now());
  assert.equal(b.peers()[0].pairing, 'pending-in');
  // Still refused until B confirms.
  assert.equal((await a.send({ target: b.nodeId, text: 'still pending' })).delivered[0].ok, false);

  const accepted = await b.pairingAccept(a.nodeId);
  assert.equal(accepted.status, 'paired');
  assert.equal(accepted.notified, true);
  assert.equal(a.pairing.isPaired(b.nodeId), true);
  assert.equal(b.pairing.isPaired(a.nodeId), true);
  assert.equal(a.pairing.pairSecretFor(b.nodeId), b.pairing.pairSecretFor(a.nodeId));
  assert.equal(a.snapshot({ sessionId: 'human' }).pairing.pairedCount, 1);

  // Now the pair talks, signed with the pair secret; a third identity
  // claiming A's nodeId without the secret is refused.
  assert.equal((await a.send({ target: b.nodeId, text: 'after pairing' })).delivered[0].ok, true);
  assert.equal((await b.send({ target: a.nodeId, text: 'reply' })).delivered[0].ok, true);
  assert.ok(b.humanInbox().messages.some((m) => m.text === 'after pairing'));
  await assert.rejects(
    () => deliverToPeer({ address: '127.0.0.1', port: b.port, envelope: { ...forged, id: 'msg-forged-2' }, secret: 'invented' }),
    (error) => error.code === 'BAD_SIGNATURE' && error.status === 401,
  );
  const synced = await a.syncRooms([b.nodeId]);
  assert.equal(synced.synced[0].ok, true);

  // Revoke from A: local removal is immediate and B drops its side on the
  // signed revoke. Both directions refuse again.
  const revoked = await a.pairingRevoke(b.nodeId);
  assert.equal(revoked.removed, true);
  assert.equal(revoked.notified, true);
  assert.equal(a.pairing.isPaired(b.nodeId), false);
  assert.equal(b.pairing.isPaired(a.nodeId), false);
  const afterRevoke = await a.send({ target: b.nodeId, text: 'after revoke' });
  assert.equal(afterRevoke.delivered[0].ok, false);
  assert.match(afterRevoke.delivered[0].error, /UNPAIRED/);
  await assert.rejects(
    () => deliverToPeer({ address: '127.0.0.1', port: b.port, envelope: { ...forged, id: 'msg-forged-3' }, secret: '' }),
    (error) => error.code === 'UNPAIRED',
  );

  // The persisted document carries mode and no leftover secrets for B.
  const persisted = JSON.parse(
    await readFile(join(home, 'lan-mesh', 'instances', String(a.config.port), 'pairing.json'), 'utf8'),
  );
  assert.equal(persisted.mode, 'required');
  assert.deepEqual(persisted.peers, {});
});

test('reject clears the pending request on both sides', async (t) => {
  const old = process.env.DSH_HOME;
  const home = (process.env.DSH_HOME = await mkdtemp(join(tmpdir(), 'mesh-pairing-reject-')));
  const nodes = [];
  t.after(async () => {
    for (const node of nodes) await node.close().catch(() => {});
    if (old === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = old;
    await rm(home, { recursive: true, force: true });
  });
  async function open(name) {
    const node = new MeshNode({
      config: {
        displayName: name,
        port: await freePort(),
        discoveryPort: await freePort(),
        clusterSecret: '',
        autoWake: false,
        trustedPeers: [],
        pairingMode: 'required',
      },
    });
    nodes.push(node);
    await node.start();
    return node;
  }
  const a = await open('device-a');
  const b = await open('device-b');
  const route = (peer) => [{ nodeId: peer.nodeId, name: peer.identity.name, address: '127.0.0.1', httpPort: peer.port, source: 'static' }];
  a.resolvePeers = () => route(b);
  b.resolvePeers = () => route(a);
  await a.pairingRequest(b.nodeId);
  assert.equal(b.pairing.statusOf(a.nodeId), 'pending-in');
  await b.pairingReject(a.nodeId);
  assert.equal(b.pairing.statusOf(a.nodeId), 'unpaired');
  assert.equal(a.pairing.statusOf(b.nodeId), 'unpaired');
  // Switching to open restores legacy delivery without pairing.
  await a.pairingSetMode('open');
  await b.pairingSetMode('open');
  assert.equal((await a.send({ target: b.nodeId, text: 'open again' })).delivered[0].ok, true);
});
