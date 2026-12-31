/** Trusted Host owner-route adapter. Never register on the peer HTTP server. */
import { realpath } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { openAgentRegistry } from './agent-registry-store.mjs';
import { publicAgent } from './agent-registry.mjs';
const fail = (code: string) => {
  throw Object.assign(new Error(code), { code });
};
export function createRegistryPanel({ node, directory }: MeshRecord) {
  let pending: any,
    closed = false;
  const available = () => {
    if (closed || node.closed) fail('CLOSED');
    if (!node.nodeId) fail('UNAVAILABLE');
  };
  const store = async () => {
    available();
    if (!pending)
      pending = openAgentRegistry({
        directory,
        projects: node.projects,
        nodeId: node.nodeId,
        authorize: async () => !closed && !node.closed,
      }).catch((error: any) => {
        pending = undefined;
        throw error;
      });
    return pending;
  };
  return {
    async list() {
      const registry = await store();
      await registry.flush();
      available();
      const state = registry.read();
      return Object.keys(state.definitions).map((id) => ({
        ...publicAgent(state, id),
        bindings: Object.values<MeshRecord>(state.bindings)
          .filter((binding: MeshRecord) => binding.agentId === id)
          .map(({ sessionId, workspaceId, nodeId }: MeshRecord) => ({ sessionId, workspaceId, nodeId })),
      }));
    },
    async command(input: any, requestId: string) {
      available();
      if (typeof requestId !== 'string' || !requestId.trim() || requestId.length > 200) fail('BAD_REQUEST');
      if (!input || typeof input !== 'object' || Array.isArray(input)) fail('BAD_REQUEST');
      const command = structuredClone(input);
      const prepare =
        command.type === 'bind'
          ? async (command: MeshRecord) => {
              if (
                Object.keys(command).some(
                  (key: string) => !['type', 'agentId', 'sessionId', 'expectedRevision'].includes(key),
                )
              )
                fail('BAD_REQUEST');
              const catalogue = await node.catalogueAgents({ peers: false });
              available();
              const session = catalogue.agents.find((row: MeshRecord) => row.id === command.sessionId);
              if (!session) fail('NOT_FOUND');
              if (!isAbsolute(session.cwd || '')) fail('WORKSPACE_UNAVAILABLE');
              const localPath = await realpath(session.cwd);
              available();
              const workspaceId = `workspace-${createHash('sha256').update(localPath).digest('hex').slice(0, 24)}`;
              return { ...command, localPath, workspaceId };
            }
          : undefined;
      const registry = await store();
      available();
      return registry.command(command, { requestId, prepare });
    },
    async close() {
      closed = true;
      if (pending) await (await pending).flush();
    },
  };
}
