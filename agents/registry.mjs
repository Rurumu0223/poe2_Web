import { AGENT_PROTOCOL_VERSION } from './protocol.mjs';
import { antigravityAdapter } from './adapters/antigravity.mjs';
import { codexAdapter } from './adapters/codex.mjs';
import { dshAdapter } from './adapters/dsh.mjs';
import { workspaceAdapter } from './adapters/workspace.mjs';

const adapters = [codexAdapter, dshAdapter, antigravityAdapter, workspaceAdapter]
  .sort((a, b) => a.priority - b.priority);

const adapterMap = new Map(adapters.map(adapter => [adapter.id, adapter]));

export function listAdapters() {
  return adapters.map(({ id, displayName, priority, transports, envKeys }) => ({
    id, displayName, priority, transports, envKeys,
  }));
}

export function getAdapter(id) {
  return adapterMap.get(String(id ?? '').trim().toLowerCase()) ?? null;
}

export async function probeAllAdapters(env = process.env) {
  const probed = await Promise.all(adapters.map(adapter => adapter.probe(env)));
  return {
    protocolVersion: AGENT_PROTOCOL_VERSION,
    checkedAt: new Date().toISOString(),
    adapters: probed,
  };
}

export async function dispatchWithAdapter(adapterId, taskCtx, options = {}) {
  const adapter = getAdapter(adapterId || 'workspace');
  if (!adapter) {
    throw new Error(`未知的智能体适配器：${adapterId}`);
  }
  return adapter.dispatch(taskCtx, options);
}
