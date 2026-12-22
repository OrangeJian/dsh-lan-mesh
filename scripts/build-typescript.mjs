import { composeClient } from './compose-client.mjs';
import ts from 'typescript';
import { writeFileSync, mkdirSync, globSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const check = process.argv.includes('--check');
const format = {
  getCanonicalFileName: (name) => name,
  getCurrentDirectory: () => root,
  getNewLine: () => '\n',
};
function report(errors) {
  if (errors.length) throw Error(ts.formatDiagnostics(errors, format));
}
const config = ts.getParsedCommandLineOfConfigFile(
  join(root, 'tsconfig.json'),
  {},
  {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (error) => report([error]),
  },
);
report(config.errors);
const program = ts.createProgram(config.fileNames, config.options);
const stale = [];
const compiled = new Map();
const result = program.emit(undefined, (file, code, bom, onError, sources) => {
  const target = relative(config.options.outDir, file).replaceAll('\\', '/');
  if ((!['client.js', 'index.js'].includes(target) && !target.endsWith('.mjs')) || target.startsWith('..'))
    throw Error(target);

  const source = relative(root, sources[0].fileName).replaceAll('\\', '/');
  const expected = '// Generated from ' + source + ' by scripts/build-typescript.mjs\n' + code;
  compiled.set(target, expected.replace(/[ \t]+$/gm, ''));
});
report(result.diagnostics);
for (const file of globSync(['index.js', 'client.js', 'lib/**/*.mjs', 'ui/**/*.mjs'], { cwd: root })) {
  if (!compiled.has(file.replaceAll('\\', '/'))) throw Error('Runtime file has no TypeScript source: ' + file);
}
// NodeNext adds an empty export to the browser entry, which the classic DSH loader rejects.
const shell = compiled.get('client.js').replace(/export \{\};\s*$/, '');
compiled.set('client.js', composeClient(shell, compiled));
for (const [target, expected] of compiled) {
  const output = resolve(root, target);
  if (check) {
    if (ts.sys.readFile(output)?.replaceAll('\r\n', '\n') !== expected) stale.push(target);
  } else {
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, expected);
  }
}
if (stale.length) throw Error('Run npm run build:ts to update ' + stale.join(', '));
