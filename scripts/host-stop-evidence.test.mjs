import test from 'node:test';
import assert from 'node:assert/strict';
import { rm, writeFile, readFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHostRuntimeInstance, createHostStopProofSource } from '../lib/host-stop-evidence.mjs';
import { createHostReclaimEvidenceProvider } from '../lib/runner-reclaim-evidence.mjs';
import { executionResourceKey } from '../lib/runner-resources.mjs';
import { resultHash } from '../lib/task-result-context.mjs';

const NODE = 'node-b';
const SESSION = 'session-stop-1';
const EXECUTION = 'exec-stop-1';
const GENERATION = 1;
const KEY = executionResourceKey(EXECUTION, GENERATION);
const RESULT = { status: 'succeeded', summary: 'done' };
const RESULT_HASH = resultHash(RESULT);
const MESSAGE = 'message-stop-1';

// Reproduce the public Session.readEvents contract without a model or a Host.
function start(stop, { sessionId = SESSION, history = [] } = {}) {
  const events = history.slice();
  const session = {
    id: sessionId,
    get seq() { return events.length; },
    async readEvents(from) { return events.slice(from); },
  };
  stop.recordStart({ executionId: EXECUTION, generation: GENERATION, sessionId, session, messageId: MESSAGE });
  const append = (type, data) => events.push({ type, data, seq: events.length, time: Date.now() });
  return {
    session, append,
    begin(turn = 1, id = MESSAGE) {
      append('turn/start', { turn });
      append('step/start', { turn, step: 1 });
      append('user/message', { id, role: 'user' });
    },
    end(turn = 1, kind = 'completed') {
      append('step/end', { turn, step: 1 });
      append('turn/end', { turn, reason: { kind } });
    },
  };
}

function completed(stop, options) {
  const log = start(stop, options);
  log.begin();
  log.end();
  return log;
}

function query(stop) {
  return stop.readStopProof({ ...request(), sessionId: SESSION, hostInstanceId: stop.instance.id });
}

test('the runtime instance id is a concrete per-process identity, not the node id', () => {
  const a = createHostRuntimeInstance({ now: () => 1_700_000_000_000, nonce: () => 'aaaa-bbbb' });
  const b = createHostRuntimeInstance({ now: () => 1_700_000_000_000, nonce: () => 'cccc-dddd' });
  assert.equal(a.id, '1700000000000:aaaa-bbbb');
  assert.notEqual(a.id, b.id);
  assert.notEqual(a.id, NODE);
  assert.equal(a.startedAt, new Date(1_700_000_000_000).toISOString());
});

function source({ instance, confirm, live = [] } = {}) {
  return createHostStopProofSource({
    instance: instance ?? createHostRuntimeInstance(),
    confirmDescendantsStopped: confirm ?? (async () => true),
    listLiveAgents: () => live,
  });
}

test('enqueue, an unrelated turn, and the open target turn do not authorize a proof', async () => {
  let calls = 0;
  const stop = source({ confirm: () => { calls++; return true; } });
  const log = start(stop);
  await assert.rejects(query(stop), { code: 'SESSION_LIVE' });
  log.begin(1, 'other');
  log.end(1);
  await assert.rejects(query(stop), { code: 'SESSION_LIVE' });
  log.begin(2);
  await assert.rejects(query(stop), { code: 'SESSION_LIVE' });
  assert.equal(calls, 0);
  log.end(2);
  assert.equal((await query(stop)).stopped, true);
  assert.equal(calls, 1);
});

test('a replaced start during the process check invalidates the earlier result', async () => {
  const stop = source({ confirm: async () => { start(stop); return true; } });
  completed(stop);
  await assert.rejects(query(stop), { code: 'STALE_EXECUTION' });
});

test('old history, a mismatched end, and a synthetic interrupted end do not count', async () => {
  const stop = source();
  const history = await completed(stop).session.readEvents(0);
  const log = start(stop, { history });
  await assert.rejects(query(stop), { code: 'SESSION_LIVE' });
  log.begin(2);
  log.end(3);
  await assert.rejects(query(stop), { code: 'SESSION_LIVE' });
  const repaired = start(stop);
  repaired.begin();
  repaired.end(1, 'interrupted');
  await assert.rejects(query(stop), { code: 'SESSION_LIVE' });
});

test('missing or unreadable session logs cannot prove a stop', async () => {
  const stop = source();
  stop.recordStart({ executionId: EXECUTION, generation: GENERATION, sessionId: SESSION, messageId: MESSAGE });
  await assert.rejects(query(stop), { code: 'SESSION_LIVE' });
  const log = completed(stop);
  log.session.readEvents = async () => { throw new Error('unavailable'); };
  await assert.rejects(query(stop), { code: 'SESSION_LIVE' });
});

test('the matched step must finish before the recorded turn end', async () => {
  const stop = source();
  const log = start(stop);
  log.begin();
  log.append('turn/end', { turn: 1, reason: { kind: 'completed' } });
  await assert.rejects(query(stop), { code: 'SESSION_LIVE' });
});

test('replacing the wake while reading the turn skips descendant confirmation', async () => {
  let calls = 0;
  const stop = source({ confirm: () => { calls++; return true; } });
  const log = completed(stop);
  const readEvents = log.session.readEvents;
  log.session.readEvents = async from => {
    start(stop);
    return readEvents(from);
  };
  await assert.rejects(query(stop), { code: 'STALE_EXECUTION' });
  assert.equal(calls, 0);
});

test('a completed lifecycle plus a descendant confirmation yields the fixed attestation', async () => {
  const instance = createHostRuntimeInstance();
  const stop = source({ instance, confirm: async request => {
    assert.equal(request.executionId, EXECUTION);
    assert.equal(request.generation, GENERATION);
    assert.equal(request.key, KEY);
    assert.equal(request.resultHash, RESULT_HASH);
    assert.equal(request.hostInstanceId, instance.id);
    assert.equal(request.sessionId, SESSION);
    assert.equal(request.messageId, MESSAGE);
    assert.equal(request.turn, 1);
    return true;
  } });
  completed(stop);
  const proof = await query(stop);
  assert.deepEqual(proof, {
    executionId: EXECUTION, generation: GENERATION, key: KEY, resultHash: RESULT_HASH,
    hostInstanceId: instance.id, stopped: true,
    source: `host:agent-lifecycle:${instance.id}`,
  });
});

test('refusals are fail closed for every missing lifecycle fact', async () => {
  const instance = createHostRuntimeInstance();
  const stop = source({ instance });
  // Never started on this host.
  await assert.rejects(stop.readStopProof({
    executionId: EXECUTION, generation: GENERATION, key: KEY,
    resultHash: RESULT_HASH, hostInstanceId: instance.id,
  }), { code: 'NOT_STARTED_ON_THIS_HOST' });

  const log = start(stop);
  // Wrong generation.
  await assert.rejects(stop.readStopProof({
    executionId: EXECUTION, generation: 2, key: KEY,
    resultHash: RESULT_HASH, hostInstanceId: instance.id,
  }), { code: 'STALE_EXECUTION' });
  // A different (e.g. restarted) host instance cannot be attested.
  await assert.rejects(stop.readStopProof({
    executionId: EXECUTION, generation: GENERATION, key: KEY,
    resultHash: RESULT_HASH, hostInstanceId: 'other-instance',
  }), { code: 'INSTANCE_MISMATCH' });
  await assert.rejects(query(stop), { code: 'SESSION_LIVE' });

  log.begin();
  log.end();
  // With the default confirmation backend the proof is now possible; a
  // backend that refuses or errors keeps the proof refused.
  await query(stop);

  const throwing = source({ instance, confirm: async () => { throw new Error('no os backend'); } });
  completed(throwing);
  await assert.rejects(query(throwing), { code: 'DESCENDANTS_UNPROVEN' });

  const refusing = source({ instance, confirm: async () => false });
  completed(refusing);
  await assert.rejects(query(refusing), { code: 'DESCENDANTS_UNPROVEN' });
});

test('a source without a descendant-process backend refuses every proof', async () => {
  const instance = createHostRuntimeInstance();
  // Construction succeeds (the product wires this source unconditionally),
  // but no proof is ever possible: the refusal is at request time.
  const backendless = createHostStopProofSource({ instance });
  completed(backendless);
  await assert.rejects(query(backendless), { code: 'DESCENDANTS_UNPROVEN' });
  assert.throws(() => createHostStopProofSource({ instance: { id: 'bad id with spaces' } }), { code: 'BAD_CONFIG' });
  assert.throws(() => createHostStopProofSource({ instance, listLiveAgents: 'not-a-function' }), { code: 'BAD_CONFIG' });
});

// ------------------------------------------------- adapter composition -----

function baseEntry() {
  return {
    descriptor: {
      roomId: 'room-stop', taskId: 'task-stop', executionId: EXECUTION,
      generation: GENERATION, leaderKey: 'node-a/leader', actorKey: 'node-a/leader',
      workerKey: `${NODE}/${SESSION}`, title: 'Stop evidence', detail: '',
    },
    state: 'succeeded', started: true, seq: 2, result: structuredClone(RESULT),
    workspaceResource: {
      generation: GENERATION, repoId: 'repo-stop', baseCommit: 'a'.repeat(40),
      key: KEY, phase: 'prepared',
    },
  };
}

async function withLedger(label, fn) {
  const dir = await mkdtemp(join(tmpdir(), `host-stop-evidence-${label}-`));
  const ledgerFile = join(dir, 'team.json');
  await writeFile(ledgerFile, JSON.stringify({ version: 1, workerExecutions: { [EXECUTION]: baseEntry() } }));
  try { await fn({ ledgerFile }); } finally { await rm(dir, { recursive: true, force: true }); }
}

function request() {
  return {
    executionId: EXECUTION, generation: GENERATION, key: KEY,
    resultHash: RESULT_HASH, repoId: 'repo-stop', baseCommit: 'a'.repeat(40),
  };
}

test('the real source satisfies the reclaim adapter end-to-end once lifecycle and descendants hold', async () => {
  await withLedger('adapter-positive', async ({ ledgerFile }) => {
    const instance = createHostRuntimeInstance();
    const stop = source({ instance });
    completed(stop);
    const provider = createHostReclaimEvidenceProvider({
      nodeId: NODE, ledgerFile, hostInstanceId: instance.id,
      readStopProof: stop.readStopProof,
    });
    const value = await provider(request());
    assert.equal(value.quiescence.stopped, true);
    assert.equal(value.quiescence.source, `host:agent-lifecycle:${instance.id}`);
    assert.equal(value.retention.retained, true);
    assert.equal(value.retention.resultHash, RESULT_HASH);
  });
});

test('an unfinished lifecycle keeps the reclaim adapter refused (fail closed)', async () => {
  await withLedger('adapter-incomplete', async ({ ledgerFile }) => {
    const instance = createHostRuntimeInstance();
    const stop = source({ instance });
    start(stop);
    const provider = createHostReclaimEvidenceProvider({
      nodeId: NODE, ledgerFile, hostInstanceId: instance.id,
      readStopProof: stop.readStopProof,
    });
    await assert.rejects(provider(request()), { code: 'QUIESCENCE_UNAVAILABLE' });
  });
});

test('a completed turn in a different worker session cannot attest the retained result', async () => {
  await withLedger('worker-changed', async ({ ledgerFile }) => {
    const stop = source();
    completed(stop, { sessionId: 'other-worker' });
    const provider = createHostReclaimEvidenceProvider({
      nodeId: NODE, ledgerFile, hostInstanceId: stop.instance.id, readStopProof: stop.readStopProof,
    });
    await assert.rejects(provider(request()), { code: 'QUIESCENCE_UNAVAILABLE' });
  });
});

test('a host process restart invalidates prior bindings (new instance id)', async () => {
  await withLedger('adapter-restart', async ({ ledgerFile }) => {
    const old = createHostRuntimeInstance();
    const restarted = createHostRuntimeInstance();
    const stop = source({ instance: restarted });
    // The old instance recorded start+end before dying; the new one has none.
    const legacy = source({ instance: old });
    completed(legacy);
    const provider = createHostReclaimEvidenceProvider({
      nodeId: NODE, ledgerFile, hostInstanceId: restarted.id,
      readStopProof: stop.readStopProof,
    });
    await assert.rejects(provider(request()), { code: 'QUIESCENCE_UNAVAILABLE' });
  });
});

test('records are per-process and never persisted: reopening cannot attest', async () => {
  await withLedger('adapter-memory-only', async ({ ledgerFile }) => {
    // No source is wired at all: the adapter refuses rather than falling back
    // to idle/absent/archived observations.
    const provider = createHostReclaimEvidenceProvider({
      nodeId: NODE, ledgerFile, hostInstanceId: createHostRuntimeInstance().id,
      readStopProof: async () => { throw new Error('no backend'); },
    });
    await assert.rejects(provider(request()), { code: 'QUIESCENCE_UNAVAILABLE' });
    // The durable ledger byte content is untouched by every refusal above.
    const raw = await readFile(ledgerFile, 'utf8');
    assert.equal(JSON.parse(raw).workerExecutions[EXECUTION].state, 'succeeded');
  });
});
