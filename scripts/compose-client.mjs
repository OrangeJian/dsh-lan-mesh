import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const blocks = [
  ['center-model', 'ui/models/work-center.mjs'],
  ['center', 'ui/shell/work-center.mjs'],
  ['center-styles', 'ui/shell/work-center.css'],
  ['digest-model', 'ui/models/away-digest.mjs'],
  ['digest', 'ui/shell/away-digest.mjs'],
  ['digest-styles', 'ui/shell/away-digest.css'],
  ['project-discussion', 'lib/project-discussion.mjs'],
  ['model', 'ui/models/workbench-identity.mjs'],
  ['components', 'ui/shell/workbench-header.mjs'],
  ['project-model', 'ui/models/project-navigation.mjs'],
  ['discovery', 'ui/shell/discover-projects.mjs'],
  ['styles', 'ui/shell/workbench-shell.css'],
  ['project-styles', 'ui/shell/project-navigation.css'],
  ['workspace-model', 'ui/models/workspace-surfaces.mjs'],
  ['workspace-components', 'ui/shell/workspace-surfaces.mjs'],
  ['workspace-styles', 'ui/shell/workspace-surfaces.css'],
  ['workspace-nav-model', 'ui/models/workspace-navigation.mjs'],
  ['workspace-nav', 'ui/shell/workbench-navigation.mjs'],
  ['workspace-nav-styles', 'ui/shell/workbench-navigation.css'],
  ['composer-drafts', 'ui/models/room-composer-drafts.mjs'],
  ['message-model', 'ui/models/room-message-model.mjs'],
  ['timeline-model', 'ui/models/room-timeline.mjs'],
  ['history-model', 'ui/models/room-history.mjs'],
  ['room-tabs', 'ui/room/room-tabs.mjs'],
  ['inbox-model', 'ui/models/inbox-workbench.mjs'],
  ['inbox-component', 'ui/inbox/inbox-workbench.mjs'],
  ['inbox-styles', 'ui/inbox/inbox-workbench.css'],
  ['network-component', 'ui/network/network-workbench.mjs'],
  ['network-styles', 'ui/network/network-workbench.css'],
  ['task-board-model', 'ui/models/room-task-board.mjs'],
  ['task-board-component', 'ui/tasks/room-task-board.mjs'],
  ['task-board-styles', 'ui/tasks/room-task-board.css'],
  ['owner-plan-styles', 'ui/tasks/owner-plan-panel.css'],
  ['owner-plan-model', 'ui/models/owner-plan-panel.mjs'],
  ['owner-plan-component', 'ui/tasks/owner-plan-panel.mjs'],
  ['owner-result-styles', 'ui/tasks/owner-result-panel.css'],
  ['owner-result-model', 'ui/models/owner-result-panel.mjs'],
  ['owner-result-component', 'ui/tasks/owner-result-panel.mjs'],
  ['body-model', 'ui/models/message-body.mjs'],
  ['body-component', 'ui/room/message-body.mjs'],
  ['message-styles', 'ui/room/message-timeline.css'],
];
export function composeClient(source, compiled) {
  for (const [name, file] of blocks) {
    let value = (compiled.get(file) ?? readFileSync(resolve(root, file), 'utf8')).replace(/\r\n/g, '\n').trim();
    if (!name.endsWith('styles')) {
      if (/^\s*import\s|export\s+(default|\*)/m.test(value))
        throw Error('UI fragment must be self-contained: ' + file);
      value = value.replace(/^export (function|const) /gm, '$1 ');
    }
    const start = `/* @ux-shell:${name}:start */`,
      end = `/* @ux-shell:${name}:end */`;
    const at = source.indexOf(start),
      to = source.indexOf(end, at);
    if (at < 0 || to < at) throw Error('Missing client block ' + name);
    source = source.slice(0, at) + start + '\n' + value + '\n    ' + source.slice(to);
  }
  return source;
}
