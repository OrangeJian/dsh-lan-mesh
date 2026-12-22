// Run the shipped DSH web profile in a temporary home with a local plugin bundle.
import { prepare } from './prepare-mesh-web.mjs';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, readFile, writeFile, symlink, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
const root = await mkdtemp(join(tmpdir(), 'mesh-web-'));
const profile = join(root, 'profiles', 'web');
const probe = createServer().listen(0, '127.0.0.1');
await once(probe, 'listening');
const port = probe.address().port;
await new Promise((done) => probe.close(done));
const env = { ...process.env, DSH_HOME: root, DSH_LAN_MESH_SECRET: randomUUID(), DSH_LAN_MESH_PORT: String(port) };
let verified = false;
let child,
  output = '';
try {
  if (process.argv[2]?.endsWith('.tgz')) {
    assert.deepEqual(await prepare(root, process.argv[2]), ['pending-pairing']);
    assert.deepEqual(await prepare(root, process.argv[2], 'node-test'), ['node-test']);
    assert.deepEqual(await prepare(root, process.argv[2]), ['node-test']);
  } else {
    execFileSync('dsh', ['web', '--help'], { env, cwd: root });
    const file = join(profile, 'package.json');
    const pkg = JSON.parse(await readFile(file, 'utf8'));
    pkg.dsh.profile.bundles.push('dsh-lan-mesh');
    await writeFile(file, JSON.stringify(pkg));
    await mkdir(join(profile, 'node_modules'), { recursive: true });
    await symlink(resolve(process.argv[2] || '.'), join(profile, 'node_modules', 'dsh-lan-mesh'), 'dir');
  }
  child = spawn('dsh', ['web', '--host', '127.0.0.1', '--port', '0', '--no-open'], { env, cwd: root });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (b) => (output += b));
  for (let i = 0; i < 80 && child.exitCode === null; i++) {
    await delay(250);
    const info = await fetch('http://127.0.0.1:' + port + '/lan-mesh/v1/info', {
      signal: AbortSignal.timeout(500),
    }).catch(() => null);
    if (!info?.ok) continue;
    const { node } = await info.json();
    assert(node?.nodeId && node.secured);
    if (process.argv[2]?.endsWith('.tgz')) assert.equal(node.autoWake, false);
    await delay(1000);
    assert.equal(child.exitCode, null);
    verified = true;
    break;
  }
  if (!verified || child.exitCode !== null || !output.includes('127.0.0.1')) throw Error('web startup failed');
  assert((await fetch('http://127.0.0.1:' + port + '/lan-mesh/v1/info')).ok);
  console.log('PASS DSH web loaded mesh with signed traffic');
} catch (error) {
  console.error(
    output
      .replaceAll(env.DSH_LAN_MESH_SECRET, '[secret]')
      .replace(/https?:\/\/\S+/g, '[url]')
      .slice(-1300),
  );
  throw error;
} finally {
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    const exit = once(child, 'exit');
    child.kill();
    const timeout = setTimeout(() => child.kill('SIGKILL'), 3000);
    await exit;
    clearTimeout(timeout);
  }
  await rm(root, { recursive: true, force: true });
}
