/**
 * Signing coverage lock: every field that carries meaning must be inside the
 * HMAC, in every envelope branch.
 *
 * `signingInput` branches by envelope kind (legacy / roomReferences /
 * roomAttachments / shared-doc, plus the roomContext tail). Each branch is a
 * place a future field can be added to the wire but forgotten in the
 * signature — the failure mode is silent: honest nodes still verify, and a
 * tampered field rides along. This test builds one fully-populated envelope
 * per branch, signs it, then tampers each signed field in turn and requires
 * verification to fail. Adding a signed field without extending this list
 * should feel wrong in review; adding a wire field that is deliberately
 * unsigned belongs in the explicit unsigned list at the bottom, with a reason.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signEnvelope, verifyEnvelope } from '../lib/transport.mjs';
import { newPairSecret, signPairingMessage, verifyPairingMessage } from '../lib/pairing.mjs';

const SECRET = 'tamper-test-secret';

const signed = (envelope) => ({ ...envelope, sig: signEnvelope(envelope, SECRET) });
const clone = (value) => JSON.parse(JSON.stringify(value));

/** Tamper each [label, mutate] case and require verification to reject it. */
function assertTamperingRejected(envelope, cases) {
  const base = signed(envelope);
  assert.equal(verifyEnvelope(base, SECRET), true, 'untampered envelope verifies');
  assert.equal(verifyEnvelope(base, 'wrong-secret'), false, 'wrong secret rejects');
  for (const [label, mutate] of cases) {
    const tampered = clone(base);
    mutate(tampered);
    assert.equal(verifyEnvelope(tampered, SECRET), false, `tampering ${label} must reject`);
  }
}

/** Fields every branch signs through the legacy prefix. */
const legacyCases = [
  ['v', (e) => { e.v = 3; }],
  ['id', (e) => { e.id = 'msg-other'; }],
  ['from.nodeId', (e) => { e.from.nodeId = 'node-attacker'; }],
  ['to', (e) => { e.to = 'node-elsewhere'; }],
  ['kind', (e) => { e.kind = 'room-task'; }],
  ['topic', (e) => { e.topic = 'other-topic'; }],
  ['room', (e) => { e.room = 'room-other1'; }],
  ['text', (e) => { e.text = 'tampered text'; }],
  ['sentAt', (e) => { e.sentAt = '2026-12-25T00:00:01.000Z'; }],
];

const baseEnvelope = () => ({
  v: 2,
  id: 'msg-0001',
  from: { nodeId: 'node-alpha', name: 'Alpha', sessionId: 'sess-1', title: 'Leader' },
  to: 'node-beta',
  kind: 'room-message',
  topic: 'progress',
  room: 'room-abcd1234',
  text: 'hello mesh',
  sentAt: '2026-12-25T00:00:00.000Z',
});

test('legacy envelope: every signed field is bound by the signature', () => {
  assertTamperingRejected(baseEnvelope(), legacyCases);
});

test('roomReferences envelope: session and reference metadata are signed', () => {
  const envelope = {
    ...baseEnvelope(),
    referencesVersion: 1,
    mentions: [{ memberKey: 'node-beta/sess-2', label: 'Beta' }],
    skillRefs: [{ name: 'review', sourceNodeId: 'node-beta', sourceNodeName: 'Beta' }],
  };
  assertTamperingRejected(envelope, [
    ...legacyCases.filter(([label]) => label !== 'kind'),
    ['from.sessionId', (e) => { e.from.sessionId = 'sess-attacker'; }],
    ['mentions[0].memberKey', (e) => { e.mentions[0].memberKey = 'node-beta/sess-9'; }],
    ['mentions[0].label', (e) => { e.mentions[0].label = 'Forged'; }],
    ['skillRefs[0].name', (e) => { e.skillRefs[0].name = 'deploy'; }],
    ['skillRefs[0].sourceNodeId', (e) => { e.skillRefs[0].sourceNodeId = 'node-attacker'; }],
    ['skillRefs[0].sourceNodeName', (e) => { e.skillRefs[0].sourceNodeName = 'Forged'; }],
    // Dropping the version marker must not downgrade the envelope to the
    // legacy signing branch and still verify.
    ['referencesVersion removal', (e) => { delete e.referencesVersion; }],
  ]);
});

test('roomAttachments envelope: attachment refs and phase are signed', () => {
  const envelope = {
    ...baseEnvelope(),
    attachmentsVersion: 1,
    attachmentPhase: 'prepare',
    attachments: [{
      blobId: 'a'.repeat(64),
      name: 'report.md',
      mediaType: 'text/markdown',
      size: 1234,
      ownerNodeId: 'node-alpha',
    }],
    mentions: [{ memberKey: 'node-beta/sess-2', label: 'Beta' }],
  };
  assertTamperingRejected(envelope, [
    ...legacyCases.filter(([label]) => label !== 'kind'),
    ['from.sessionId', (e) => { e.from.sessionId = 'sess-attacker'; }],
    ['mentions[0].memberKey', (e) => { e.mentions[0].memberKey = 'node-beta/sess-9'; }],
    ['attachments[0].blobId', (e) => { e.attachments[0].blobId = 'b'.repeat(64); }],
    ['attachments[0].name', (e) => { e.attachments[0].name = 'evil.md'; }],
    ['attachments[0].mediaType', (e) => { e.attachments[0].mediaType = 'text/html'; }],
    ['attachments[0].size', (e) => { e.attachments[0].size = 9999; }],
    ['attachments[0].ownerNodeId', (e) => { e.attachments[0].ownerNodeId = 'node-attacker'; }],
    ['attachmentPhase', (e) => { e.attachmentPhase = 'commit'; }],
    ['attachmentsVersion removal', (e) => { delete e.attachmentsVersion; }],
  ]);
});

test('shared-doc envelope: document, op and payload digest are signed', () => {
  const envelope = {
    ...baseEnvelope(),
    kind: 'shared-doc',
    room: '',
    text: '',
    sharedDocsVersion: 1,
    documentId: 'doc-0001',
    op: 'submit',
    payload: { revision: 3, body: 'original body', meta: { author: 'alpha' } },
  };
  assertTamperingRejected(envelope, [
    ...legacyCases.filter(([label]) => label !== 'kind'),
    ['from.sessionId', (e) => { e.from.sessionId = 'sess-attacker'; }],
    ['documentId', (e) => { e.documentId = 'doc-other'; }],
    ['op', (e) => { e.op = 'sync'; }],
    ['payload.body', (e) => { e.payload.body = 'forged body'; }],
    ['payload.revision', (e) => { e.payload.revision = 4; }],
    ['payload.meta.author', (e) => { e.payload.meta.author = 'attacker'; }],
    ['payload removal', (e) => { delete e.payload; }],
  ]);
});

test('roomContext tail: the context packet is signed on top of any branch', () => {
  const envelope = {
    ...baseEnvelope(),
    roomContextVersion: 1,
    contextPacket: { roomId: 'room-abcd1234', documents: [{ id: 'doc-1', revision: 2 }] },
  };
  assertTamperingRejected(envelope, [
    ...legacyCases,
    ['contextPacket.documents[0].revision', (e) => { e.contextPacket.documents[0].revision = 3; }],
    ['contextPacket removal', (e) => { delete e.contextPacket; }],
  ]);
});

test('deliberately unsigned display metadata stays unsigned', () => {
  // `from.name` / `from.title` are display labels: the signature binds who
  // speaks (`from.nodeId`, and `from.sessionId` in the reference branches),
  // not how they label themselves. `replyTo` is a threading hint. If any of
  // these ever gains authority, it must move into the signature and this
  // test must be updated in the same change.
  const base = signed({ ...baseEnvelope(), replyTo: 'msg-0000' });
  for (const [label, mutate] of [
    ['from.name', (e) => { e.from.name = 'Renamed'; }],
    ['from.title', (e) => { e.from.title = 'New title'; }],
    ['replyTo', (e) => { e.replyTo = 'msg-9999'; }],
  ]) {
    const tampered = clone(base);
    mutate(tampered);
    assert.equal(verifyEnvelope(tampered, SECRET), true, `${label} is unsigned by design`);
  }
});

test('malformed signatures reject instead of throwing', () => {
  const base = signed(baseEnvelope());
  assert.equal(verifyEnvelope({ ...base, sig: undefined }, SECRET), false);
  assert.equal(verifyEnvelope({ ...base, sig: 42 }, SECRET), false);
  assert.equal(verifyEnvelope({ ...base, sig: 'abcd' }, SECRET), false);
  assert.equal(verifyEnvelope({ ...base, sig: base.sig.toUpperCase() }, SECRET), false);
});

test('pairing accept and revoke signatures cover every control field', () => {
  const secret = newPairSecret();
  for (const action of ['accept', 'revoke']) {
    const message = {
      action,
      pairingId: '123e4567-e89b-42d3-a456-426614174000',
      from: 'node-b',
      to: 'node-a',
      sentAt: 1766700000000,
    };
    const signedMessage = { ...message, sig: signPairingMessage(message, secret) };
    assert.equal(verifyPairingMessage(signedMessage, secret), true, `${action} verifies`);
    assert.equal(verifyPairingMessage(signedMessage, newPairSecret()), false, `${action} wrong secret`);
    for (const [label, mutate] of [
      ['action', (m) => { m.action = action === 'accept' ? 'revoke' : 'accept'; }],
      ['pairingId', (m) => { m.pairingId = '123e4567-e89b-42d3-a456-426614174001'; }],
      ['from', (m) => { m.from = 'node-c'; }],
      ['to', (m) => { m.to = 'node-c'; }],
      ['sentAt', (m) => { m.sentAt += 1; }],
    ]) {
      const tampered = clone(signedMessage);
      mutate(tampered);
      assert.equal(verifyPairingMessage(tampered, secret), false, `${action} tampered ${label}`);
    }
    assert.equal(verifyPairingMessage({ ...signedMessage, sig: 'abcd' }, secret), false);
    assert.equal(verifyPairingMessage({ ...signedMessage, sig: undefined }, secret), false);
  }
});
