// Prepare an isolated profile. Never touch the user's normal DSH web profile.
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
export async function prepare(home, archive, peer = '') {
  if (peer && !/^node-[a-z0-9-]{1,80}$/.test(peer)) throw Error('请输入对方的完整节点 ID');
  const profile = join(home, 'profiles', 'web');
  const env = { ...process.env, DSH_HOME: home };
  delete env.DSH_LAN_MESH_SECRET;
  await mkdir(home, { recursive: true, mode: 0o700 });
  const run = (cmd, args) =>
    execFileSync(cmd, args, {
      cwd: home,
      env,
      stdio: ['ignore', 'pipe', 'inherit'],
      shell: false,
    });
  if (!existsSync(join(profile, 'package.json'))) run('dsh', ['web', '--help']);
  const plugin = join(profile, 'node_modules', 'dsh-lan-mesh');
  const patchFile = join(plugin, 'cordis.patch.yml');
  if (!existsSync(patchFile)) {
    run('npm', [
      'install',
      '--offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--prefix',
      profile,
      '--no-save',
      '--package-lock=false',
      resolve(archive),
    ]);
  }
  const installed = JSON.parse(await readFile(join(plugin, 'package.json'), 'utf8'));
  if (installed.version !== '1.0.0') throw Error('验收目录存在其他版本，请先备份并移走该目录');
  async function replaceFile(path, text) {
    const tmp = path + '.' + process.pid + '.tmp';
    await writeFile(tmp, text);
    await rename(tmp, path);
  }
  const patch = await readFile(patchFile, 'utf8');
  const ids = JSON.parse(patch.match(/trustedPeers: (\[.*\])/)?.[1] ?? 'null');
  if (!Array.isArray(ids)) throw Error('白名单已自定义，请手动核对');
  const trusted = peer ? [peer] : ids.length ? ids : ['pending-pairing'];
  await replaceFile(
    patchFile,
    patch
      .replace('autoWake: true', 'autoWake: false')
      .replace(/trustedPeers: \[.*\]/, 'trustedPeers: ' + JSON.stringify(trusted)),
  );
  const file = join(profile, 'package.json');
  const pkg = JSON.parse(await readFile(file, 'utf8'));
  const bundles = pkg.dsh.profile.bundles;
  if (!bundles.includes('dsh-lan-mesh')) bundles.push('dsh-lan-mesh');
  await replaceFile(file, JSON.stringify(pkg, null, 2) + '\n');
  return trusted;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const home = join(homedir(), '.dsh-mesh-acceptance-100');
  const trusted = await prepare(
    home,
    join(dirname(fileURLToPath(import.meta.url)), 'dsh-lan-mesh-1.0.0.tgz'),
    process.argv[2],
  );
  console.log('独立验收目录', home, '白名单', trusted[0] === 'pending-pairing' ? '待配对' : trusted[0]);
}
