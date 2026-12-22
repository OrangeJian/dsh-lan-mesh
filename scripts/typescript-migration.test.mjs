import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MeshNode } from '../lib/service.mjs';
import { readFileSync, globSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

test('workspace titles fall back to the project directory on both platforms', () => {
  const host = {
    getWorkspaceRegistry: () => ({
      list: () => [
        { path: '/work/mesh/', sessionIds: ['one'] },
        { path: 'C:\\work\\docs', title: '  ' },
        { path: '/work/custom', title: 'My project' },
      ],
    }),
  };
  const rows = MeshNode.prototype.workspaces.call(host);
  assert.deepEqual(
    rows.map((row) => row.title),
    ['mesh', 'docs', 'My project'],
  );
  assert.equal(rows[0].sessions, 1);
});

test('every runtime entry and module has a matching TypeScript source', () => {
  const cwd = fileURLToPath(new URL('../', import.meta.url));
  for (const file of globSync(['lib/**/*.mjs', 'ui/**/*.mjs', 'index.js', 'client.js'], { cwd })) {
    const source =
      'src/' +
      file
        .replaceAll('\\', '/')
        .replace(/\.mjs$/, '.mts')
        .replace(/\.js$/, '.ts');
    assert.ok(readFileSync(join(cwd, source), 'utf8').trim().length, source);
    assert.ok(readFileSync(join(cwd, file), 'utf8').startsWith('// Generated from ' + source + ' by '), file);
  }
});
