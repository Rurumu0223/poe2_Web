import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function connectEngine(runtime, target) {
  const { host, port, token } = JSON.parse(await readFile(join(runtime, 'daemon_poe2.json'), 'utf8'));
  if (host !== '127.0.0.1' || !Number.isInteger(port) || port < 1 || port > 65535 || typeof token !== 'string') {
    throw new Error('PoB2 engine service is unavailable.');
  }
  return async (method, params = {}) => {
    const response = await fetch('http://127.0.0.1:' + port + '/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-PoB2-Token': token },
      body: JSON.stringify({ action: 'bridge_rpc', params: { target, method, params } }),
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data.result?.result ?? null;
  };
}
