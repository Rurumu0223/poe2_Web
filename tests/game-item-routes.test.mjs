import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const itemText = `Rarity: Rare
Doom Loop
Iron Ring
--------
Quality: +20% (augmented)
--------
Requires Level 82
--------
Item Level: 82
--------
Adds 1 to 4 Physical Damage to Attacks
--------
+94 to maximum Life
+34% to Fire Resistance`;

async function getFreePort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function waitForServer(child, origin) {
  let output = '';
  child.stdout.on('data', chunk => { output += chunk.toString(); });
  child.stderr.on('data', chunk => { output += chunk.toString(); });
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode != null) throw new Error(`Server exited ${child.exitCode}: ${output}`);
    try {
      const response = await fetch(`${origin}/api/game-items/status`, { signal: AbortSignal.timeout(700) });
      if (response.ok) return;
    } catch { /* wait for the local test process */ }
    await delay(100);
  }
  throw new Error(`Server startup timed out: ${output}`);
}

test('game item HTTP routes import, persist, guard native capture and delete history', async t => {
  const port = await getFreePort();
  const tempData = await mkdtemp(join(tmpdir(), 'poe2-game-item-routes-'));
  const origin = `http://127.0.0.1:${port}`;
  const token = 'test-game-item-capture-token';
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: root,
    env: {
      ...process.env,
      POB_GUIDE_PORT: String(port),
      POE2_WEB_DATA_DIR: tempData,
      POE2_SKIP_APP_OVERLAY: '1',
      POE2_DESKTOP_HOST: '1',
      POE2_NATIVE_CAPTURE: '1',
      POE2_ITEM_HOTKEY: 'Ctrl+Alt+F9',
      POE2_SHUTDOWN_TOKEN: token,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(async () => {
    try { child.kill(); } catch { /* already stopped */ }
    await delay(150);
    await rm(tempData, { recursive: true, force: true });
  });
  await waitForServer(child, origin);

  const html = await fetch(`${origin}/`).then(response => response.text());
  assert.match(html, /id="nav-game-items"/);
  assert.match(html, /id="game-items-page"/);
  const module = await fetch(`${origin}/game-item-history.js`);
  assert.equal(module.status, 200);
  assert.match(await module.text(), /toTrade/);

  const status = await fetch(`${origin}/api/game-items/status`).then(response => response.json());
  assert.equal(status.nativeCapture, true);
  assert.equal(status.hotkey, 'Ctrl+Alt+F9');
  const setKey = hotkey => fetch(origin + '/api/game-items/hotkey', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hotkey }),
  });
  for (const key of ['F6', 'Ctrl+D', 'Alt+7', 'off', 'Ctrl+Alt+F9']) {
    assert.equal((await setKey(key)).status, 200);
    assert.equal((await (await fetch(origin + '/api/game-items/status')).json()).hotkey, key);
  }
  for (const key of ['F12', 'Q', 'Ctrl+C', 'Ctrl+Alt+C', 'Ctrl+Alt+Delete', null]) {
    assert.equal((await setKey(key)).status, 400);
  }

  const manualResponse = await fetch(`${origin}/api/game-items/import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ text: itemText, source: 'manual' }),
  });
  assert.equal(manualResponse.status, 201);
  const manual = await manualResponse.json();
  assert.equal(manual.item.baseName, 'Iron Ring');
  assert.equal(manual.source, 'manual');

  const tradeDraftResponse = await fetch(`${origin}/api/trade/draft`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ item: manual.item, league: 'Standard' }),
  });
  assert.equal(tradeDraftResponse.status, 200);
  const tradeDraft = await tradeDraftResponse.json();
  assert.equal(tradeDraft.baseName, 'Iron Ring');

  const craftStartResponse = await fetch(`${origin}/api/crafting/start`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ item: manual.item }),
  });
  assert.equal(craftStartResponse.status, 200);
  const craftStart = await craftStartResponse.json();
  assert.equal(craftStart.item.baseName, 'Iron Ring');

  const denied = await fetch(`${origin}/api/game-items/capture`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: itemText }),
  });
  assert.equal(denied.status, 403);

  const capturedResponse = await fetch(`${origin}/api/game-items/capture`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Server-Token': token },
    body: JSON.stringify({ text: itemText }),
  });
  assert.equal(capturedResponse.status, 201);
  const captured = await capturedResponse.json();
  assert.equal(captured.source, 'game-clipboard');

  const history = await fetch(`${origin}/api/game-items/history`).then(response => response.json());
  assert.deepEqual(history.items.map(item => item.id), [captured.id, manual.id]);
  const single = await fetch(`${origin}/api/game-items/history/${encodeURIComponent(captured.id)}`);
  assert.equal(single.status, 200);
  const singleBody = await single.json();
  assert.equal(singleBody.id, captured.id);
  assert.equal(singleBody.item.baseName, 'Iron Ring');
  assert.equal((await fetch(`${origin}/api/game-items/history/nonexistent-record-id`)).status, 404);
  const overlayHtml = await fetch(`${origin}/game-item-overlay.html`);
  assert.equal(overlayHtml.status, 200);
  assert.match(await overlayHtml.text(), /id="overlay-root"/);
  assert.equal((await fetch(`${origin}/game-item-overlay.js`)).status, 200);
  assert.equal((await fetch(`${origin}/game-item-overlay.css`)).status, 200);
  assert.equal((await fetch(`${origin}/game-item-card.js`)).status, 200);
  const removed = await fetch(`${origin}/api/game-items/history/${encodeURIComponent(manual.id)}`, { method: 'DELETE' }).then(response => response.json());
  assert.equal(removed.removed, true);
  const cleared = await fetch(`${origin}/api/game-items/history`, { method: 'DELETE' }).then(response => response.json());
  assert.equal(cleared.count, 0);
});
