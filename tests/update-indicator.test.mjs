import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { hasAvailableUpdates } from '../dist/update-indicator.js';

test('the menu indicator reflects app and data package updates', () => {
  assert.equal(hasAvailableUpdates({ packages: { app: { state: 'outdated' } } }, null), true);
  assert.equal(hasAvailableUpdates({ packages: { l10n: { state: 'blocked' } } }, null), true);
  assert.equal(hasAvailableUpdates({ packages: { assets: { state: 'clear' } } }, null), false);
});

test('the menu indicator includes PoB2 and first-install availability', () => {
  assert.equal(hasAvailableUpdates(null, { engine: { state: 'outdated' } }), true);
  assert.equal(hasAvailableUpdates(null, { tool: { localVersion: null, remoteVersion: '0.2.0' } }), true);
  assert.equal(hasAvailableUpdates(null, { tool: { state: 'clear', localVersion: '0.2.0', remoteVersion: '0.2.0' } }), false);
});

test('an unconfirmed engine cannot trigger first install or hide a safe tool-only upgrade', () => {
  const engine = { state: 'unknown', remoteVersion: null, localVersion: null };
  const tool = { state: 'unknown', remoteVersion: '0.3.1', localVersion: null };
  assert.equal(hasAvailableUpdates(null, { tool, engine }), false);
  engine.localVersion = '0.28.0';
  assert.equal(hasAvailableUpdates(null, { tool: { ...tool, state: 'outdated', localVersion: '0.3.0' }, engine }), true);
  assert.equal(hasAvailableUpdates(null, { tool: { ...tool, state: 'clear', localVersion: '0.3.1' }, engine }), false);
});

test('application progress only shows transferred bytes while downloading', async () => {
  const source = await readFile(new URL('../dist/app.js', import.meta.url), 'utf8');
  const message = {};
  const sandbox = {
    $: id => id === 'upd-msg-app' ? message : { style: {}, classList: { toggle() {} } },
    formatBytes: n => n + ' B',
  };
  runInNewContext(source.slice(source.indexOf('function renderUpdateProgress('),
    source.indexOf('async function reloadActiveBuildsAfterUpdate(')), sandbox);
  const job = { status: 'running', phase: 'download', message: '下载', receivedBytes: 4, totalBytes: 4 };
  sandbox.renderUpdateProgress('app', job);
  assert.equal(message.textContent, '下载 (4 B / 4 B)');
  for (const phase of ['extract', 'verify', 'apply', 'error', 'reloading']) {
    sandbox.renderUpdateProgress('app', { ...job, phase, message: phase });
    assert.equal(message.textContent, phase);
  }
});
