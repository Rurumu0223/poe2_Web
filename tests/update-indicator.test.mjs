import test from 'node:test';
import assert from 'node:assert/strict';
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
