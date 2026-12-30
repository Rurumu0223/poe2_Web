import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { cleanDesktopDownloads, desktopUpdateInfo, installDesktop } from '../desktop-update.mjs';
import { hasAvailableUpdates } from '../dist/update-indicator.js';
import { signTestRelease, testReleasePublicKey } from './fixtures/release-signing.mjs';

const desktop = { mode: 'installed', version: '0.2.6', full: false };
const localApp = { version: '0.2.53', commit: 'abc1234' };
const bytes = Buffer.from('fake installer, never executed');
const standard = 'poe2-web-desktop-0.2.53-x64-setup.exe';
const full = 'poe2-web-desktop-0.2.53-x64-full-setup.exe';
const meta = { size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
const manifest = signTestRelease({ kind: 'app', ...localApp, downloads: { [standard]: meta, [full]: meta } });
const app = { signatureVerified: true, remoteVersion: localApp.version, state: 'clear', manifest };

test('tray lag remains visible even with an up-to-date app, portable and unverified installs stay manual', () => {
  const update = desktopUpdateInfo(desktop, app);
  assert.equal(update.canAutoUpdate, true);
  assert.equal(hasAvailableUpdates({ packages: { app, desktop: update } }), true);
  for (const mode of ['portable', 'unverified']) {
    assert.equal(desktopUpdateInfo({ ...desktop, mode }, app).state, 'manual');
  }
  assert.equal(desktopUpdateInfo(null, app), null);
  assert.equal(desktopUpdateInfo({ ...desktop, version: '0.2.53' }, app).state, 'clear');
  assert.equal(desktopUpdateInfo(desktop, { ...app, signatureVerified: false }).canAutoUpdate, false);
  assert.equal(desktopUpdateInfo({ ...desktop, full: true }, { ...app, manifest: { downloads: { [standard]: meta } } }).canAutoUpdate, false);
});

async function fixture(t) {
  const dataDir = await mkdtemp(join(tmpdir(), '桌面 更新-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const calls = [];
  const handle = new EventEmitter();
  handle.unref = () => {};
  const options = {
    localApp, dataDir, releasePublicKey: testReleasePublicKey, inspect: async () => desktop,
    getRelease: async (version, name) => {
      assert.equal(version, localApp.version);
      calls.push(name);
      return name === 'app-manifest.json' ? Buffer.from(JSON.stringify(manifest)) : bytes;
    },
    launch: (path, args, opts) => {
      calls.push({ path, args, cwd: opts.cwd });
      queueMicrotask(() => handle.emit('spawn'));
      return handle;
    },
  };
  return { calls, options, handle };
}

test('signed setup is paired to the running version, edition and restart, and cleanup spares unrelated files', async t => {
  for (const name of [standard, full]) {
    const { options, calls } = await fixture(t);
    const job = {};
    await installDesktop({ ...options, inspect: async () => ({ ...desktop, full: name === full }) }, job);
    assert.deepEqual(calls.slice(0, 2), ['app-manifest.json', name]);
    const { path, args, cwd } = calls[2];
    assert.equal(basename(path), name);
    assert.deepEqual(await readFile(path), bytes);
    assert.deepEqual(args, ['/P', '/UPDATE', '/NS', '/R']);
    assert.equal(job.status, 'reloading');
    await writeFile(join(cwd, 'untouched.txt'), 'keep');
    await cleanDesktopDownloads(options.dataDir, desktop.version);
    assert.deepEqual(await readFile(path), bytes);
    await cleanDesktopDownloads(options.dataDir, localApp.version);
    assert.deepEqual(await readdir(cwd), ['untouched.txt']);
  }
});

test('invalid manifests, downloads, drift, downgrades and unknown installations never start an installer', async t => {
  const { options, calls } = await fixture(t);
  for (const input of [
    { ...manifest, signature: null }, { ...manifest, downloads: {} },
    signTestRelease({ ...manifest, version: '0.2.54' }), signTestRelease({ ...manifest, commit: 'other' }),
    signTestRelease({ ...manifest, kind: 'assets' }), signTestRelease({ ...manifest, downloads: { [full]: meta } }),
  ]) {
    await assert.rejects(installDesktop({ ...options, getRelease: async () => Buffer.from(JSON.stringify(input)) }, {}), /签名清单/);
  }
  for (const version of ['0.2.53', '0.2.54', 'broken']) {
    await assert.rejects(installDesktop({ ...options, inspect: async () => ({ ...desktop, version }) }, {}), /只允许/);
  }
  for (const state of [null, { ...desktop, mode: 'portable' }]) {
    await assert.rejects(installDesktop({ ...options, inspect: async () => state }, {}), /只允许/);
  }
  for (const body of [Buffer.alloc(bytes.length), bytes.subarray(1)]) {
    await assert.rejects(installDesktop({ ...options, getRelease: async (v, name) =>
      name === standard ? body : options.getRelease(v, name) }, {}), /SHA-256/);
  }
  let first = true;
  await assert.rejects(installDesktop({ ...options, inspect: async () => {
    if (!first) return null;
    first = false;
    return desktop;
  } }, {}), /安装状态/);
  assert.equal(calls.some(call => typeof call === 'object'), false);
});

test('the installer exiting without restarting the service reports an error', async t => {
  const { options, handle } = await fixture(t);
  const job = {};
  await installDesktop(options, job);
  handle.emit('exit', 1);
  assert.equal(job.status, 'error');
  assert.match(job.message, /未检测到托盘重启/);
});

const client = await readFile(new URL('../dist/app.js', import.meta.url), 'utf8');
function browser(initial, progress) {
  let saved = initial;
  const events = [];
  const sandbox = {
    AbortSignal, unifiedUpdateStarting: false, $: () => ({}),
    updatePollTimers: new Map(), pobUpdatePolling: false, pobUpdateStarting: false, setupBusy: false,
    setSetupFeedback: message => events.push(message),
    readUnifiedUpdateQueue: () => structuredClone(saved), writeUnifiedUpdateQueue: queue => { saved = structuredClone(queue); },
    renderUpdateProgress() {}, setTimeout: fn => fn(), location: { reload: () => events.push('reload') },
    loadSetupOverview: async () => ({ packages: { app: localApp }, status: { appVersion: localApp.version, desktop } }),
    checkRemoteUpdatesUI: async () => ({ packages: { app: { ...app, canAutoUpdate: true }, desktop: desktopUpdateInfo(desktop, app) } }),
    api: async (_, init) => { events.push(JSON.parse(init.body).target); return { job: {} }; },
    fetch: async () => {
      const next = progress.shift();
      if (next === 'offline') throw Error('service restarting');
      return { ok: true, json: async () => next };
    },
  };
  runInNewContext(client.slice(client.indexOf('function compareVersion('), client.indexOf('function showPage(')), sandbox);
  return { saved: () => saved, events, sandbox };
}

const resumed = { job: null, desktop: { ...desktop, version: localApp.version }, appVersion: localApp.version, nativeCapture: true };
test('the 0.2.52 queue automatically upgrades a 0.2.6 tray before data updates, across a service outage', async () => {
  const oldQueue = { remaining: ['l10n', 'assets', 'pob'], current: 'app', awaitingAppRestart: true,
    appVersion: localApp.version, appCommit: localApp.commit };
  const { saved, sandbox, events } = browser(oldQueue, [{ job: { status: 'reloading' } }, 'offline', resumed]);
  await sandbox.resumeUnifiedUpdateQueue();
  assert.equal(events.filter(x => x === 'desktop').length, 1);
  assert.equal(events.at(-1), 'reload');
  assert.equal(saved().desktopVersion, localApp.version);
  assert.deepEqual(saved().remaining, oldQueue.remaining);
  assert.equal(saved().current, null);
});

test('retry from the app button installs only the missing desktop program', async () => {
  const { sandbox, events } = browser(null, [resumed]);
  await sandbox.startUnifiedUpdate({ appOnly: true });
  assert.deepEqual(events.slice(-2), ['desktop', 'reload']);
});

test('reconnecting to a stale tray or disabled capture stops the queue without launching a second installer', async () => {
  for (const result of [{ ...resumed, desktop }, { ...resumed, nativeCapture: false }, { job: { status: 'error', error: 'failed' } }]) {
    const { sandbox, events, saved } = browser({ remaining: ['pob'], current: 'desktop', appVersion: localApp.version }, [result]);
    await sandbox.resumeUnifiedUpdateQueue();
    assert.equal(saved(), null);
    assert.ok(!events.includes('reload') && !events.includes('desktop'));
  }
});
