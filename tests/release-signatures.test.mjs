import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { signTestRelease, testReleasePublicKey } from './fixtures/release-signing.mjs';
import { verifyReleaseManifest } from '../release-signatures.mjs';
import { checkAllUpdates, getUpdateJob, startUpdateJob } from '../updater.mjs';
import { createHash } from 'node:crypto';

const baseRoot = fileURLToPath(new URL('..', import.meta.url));

test('release signatures cover nested metadata and reject unsigned, modified or foreign manifests', () => {
  const manifest = signTestRelease({ kind: 'app', version: '0.2.4', downloads: { 'app.zip': { sha256: 'abc', size: 3 } } });
  assert.equal(verifyReleaseManifest(manifest, testReleasePublicKey), true);
  assert.equal(verifyReleaseManifest({ ...manifest, version: '99.0.0' }, testReleasePublicKey), false);
  const altered = structuredClone(manifest);
  altered.downloads['app.zip'].size = 4;
  assert.equal(verifyReleaseManifest(altered, testReleasePublicKey), false);
  const { signature, ...unsigned } = manifest;
  assert.equal(verifyReleaseManifest(unsigned, testReleasePublicKey), false);
  const foreignKey = generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' });
  assert.equal(verifyReleaseManifest(manifest, foreignKey), false);
  assert.equal(verifyReleaseManifest(manifest), false);
});

test('all update entry points reject unsigned and tampered manifests before downloading', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-signature-test-'));
  const hash = 'a'.repeat(64);
  let signed = false;
  let tampered = false;
  let downloads = 0;
  const mirror = createServer((request, response) => {
    const kind = request.url.match(/^\/(app|l10n|assets)-manifest.json$/)?.[1];
    if (!kind) { downloads++; return response.writeHead(500).end(); }
    let manifest = { kind, version: '9.9.9', patch: '9.9.9', file: kind + '.zip', sha256: hash, size: 1 };
    if (signed) manifest = signTestRelease(manifest);
    if (tampered) manifest.file = 'modified.zip';
    response.end(JSON.stringify(manifest));
  });
  await new Promise(resolve => mirror.listen(0, '127.0.0.1', resolve));
  const previous = new Map();
  for (const name of ['POE2_APP_UPDATE_URL', 'POE2_L10N_URL', 'POE2_ASSETS_URL']) {
    previous.set(name, process.env[name]);
    process.env[name] = 'http://127.0.0.1:' + mirror.address().port + '/';
  }
  t.after(async () => {
    mirror.closeAllConnections();
    await new Promise(resolve => mirror.close(resolve));
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(directory, { recursive: true, force: true });
  });
  const ctx = { rootDir: baseRoot, baseRoot, dataDir: directory, releasePublicKey: testReleasePublicKey };
  for (const mode of ['unsigned', 'tampered']) {
    signed = mode === 'tampered';
    tampered = signed;
    const status = await checkAllUpdates(ctx);
    for (const target of ['app', 'l10n', 'assets']) {
      assert.equal(status.packages[target].state, 'error');
      assert.equal(status.packages[target].canAutoUpdate, false);
      const job = startUpdateJob(target, ctx);
      for (let i = 0; i < 200 && job.status === 'running'; i++) await delay(10);
      assert.equal(job.status, 'error');
      assert.match(job.error, /签名/);
    }
  }
  assert.equal(downloads, 0);
});

test('language and asset updates require the application version declared by their signed manifests', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-app-requirement-test-'));
  let downloads = 0;
  const mirror = createServer((request, response) => {
    const kind = request.url.match(/^\/(app|l10n|assets)-manifest\.json$/)?.[1];
    if (!kind) { downloads++; return response.writeHead(500).end(); }
    const manifest = signTestRelease({ kind, ...(kind === 'app' ? { version: '0.2.15' } : {}),
      patch: '9.9.9', file: kind + '.zip', sha256: 'a'.repeat(64),
      ...(kind === 'app' ? {} : { requiresAppVersion: '99.0.0' }) });
    response.end(JSON.stringify(manifest));
  });
  await new Promise(resolve => mirror.listen(0, '127.0.0.1', resolve));
  const previous = new Map();
  for (const name of ['POE2_APP_UPDATE_URL', 'POE2_L10N_URL', 'POE2_ASSETS_URL']) {
    previous.set(name, process.env[name]);
    process.env[name] = 'http://127.0.0.1:' + mirror.address().port + '/';
  }
  t.after(async () => {
    mirror.closeAllConnections();
    await new Promise(resolve => mirror.close(resolve));
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(directory, { recursive: true, force: true });
  });

  const ctx = { rootDir: baseRoot, baseRoot, dataDir: directory, releasePublicKey: testReleasePublicKey };
  const checked = await checkAllUpdates(ctx);
  const currentApp = JSON.parse(await readFile(join(baseRoot, 'app-manifest.json'), 'utf8'));
  assert.equal(checked.packages.app.localVersion, currentApp.version);
  assert.equal(checked.packages.app.remoteVersion, '0.2.15');
  assert.equal(checked.packages.app.state, 'clear');
  assert.equal(checked.packages.app.canAutoUpdate, false);
  const appJob = startUpdateJob('app', ctx);
  for (let i = 0; i < 200 && appJob.status === 'running'; i++) await delay(10);
  assert.equal(appJob.status, 'error');
  assert.match(appJob.error, /本机程序版本较新/);
  for (const target of ['l10n', 'assets']) {
    assert.equal(checked.packages[target].state, 'blocked');
    assert.equal(checked.packages[target].canAutoUpdate, false);
    const job = startUpdateJob(target, ctx);
    for (let i = 0; i < 200 && job.status === 'running'; i++) await delay(10);
    assert.equal(job.status, 'error');
    assert.match(job.error, /需要程序本体 v99\.0\.0/);
  }
  assert.equal(downloads, 0);
});

async function withWorkingDirectory(cwd, run) {
  const child = spawn(process.execPath, ['-e', 'console.log("ready"); process.stdin.resume()'], { cwd, windowsHide: true });
  const exited = once(child, 'exit');
  try {
    await once(child.stdout, 'data');
    await run();
  } finally {
    child.stdin.end();
    await exited;
  }
}

async function snapshotFiles(dir) {
  const files = {};
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files[path.slice(dir.length)] = await readFile(path, 'utf8');
  }
  return files;
}

test('signed application updates on Windows preserve the overlay across retries', { skip: process.platform !== 'win32' }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-app-update-test-'));
  const staged = join(directory, 'source');
  await mkdir(join(staged, 'dist'), { recursive: true });
  await writeFile(join(staged, 'server.mjs'), 'export const ready = true;\n');
  await writeFile(join(staged, 'dist', 'index.html'), '<!doctype html><title>test</title>');
  await writeFile(join(staged, 'app-manifest.json'), JSON.stringify({ kind: 'app', version: '9.9.9', commit: 'test123' }));
  const archivePath = join(directory, 'app.zip');
  const quote = value => value.replaceAll("'", "''");
  await promisify(execFile)('powershell.exe', ['-NoProfile', '-Command',
    "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory('" + quote(staged) + "', '" + quote(archivePath) + "')"],
  { windowsHide: true });
  let archive = await readFile(archivePath);
  const release = (version, commit) => signTestRelease({ kind: 'app', version, commit, file: 'app.zip',
    sha256: createHash('sha256').update(archive).digest('hex'), size: archive.length });
  let manifest = release('9.9.9', 'test123');
  const mirror = createServer((request, response) => response.end(request.url === '/app-manifest.json' ? JSON.stringify(manifest) : archive));
  await new Promise(resolve => mirror.listen(0, '127.0.0.1', resolve));
  const previous = process.env.POE2_APP_UPDATE_URL;
  process.env.POE2_APP_UPDATE_URL = 'http://127.0.0.1:' + mirror.address().port + '/';
  t.after(async () => {
    mirror.closeAllConnections();
    await new Promise(resolve => mirror.close(resolve));
    if (previous === undefined) delete process.env.POE2_APP_UPDATE_URL;
    else process.env.POE2_APP_UPDATE_URL = previous;
    await rm(directory, { recursive: true, force: true });
  });
  const ctx = { rootDir: baseRoot, baseRoot, dataDir: directory, releasePublicKey: testReleasePublicKey };
  const update = async () => {
    const last = getUpdateJob('app');
    if (last?.status === 'reloading') last.status = 'done'; // Simulate a completed host restart.
    const job = startUpdateJob('app', ctx);
    for (let i = 0; i < 1000 && job.status === 'running'; i++) await delay(20);
    return job;
  };
  const overlay = join(directory, '.app-update');
  const previousDir = join(directory, '.app-update-prev');
  const temp = join(directory, '.app-update-tmp');
  const history = join(directory, '.game-item-history.json');
  await writeFile(history, '[]');
  const first = await update();
  assert.equal(first.status, 'reloading', first.error);
  ctx.rootDir = overlay;
  const installed = JSON.parse(await readFile(join(overlay, 'app-manifest.json')));
  assert.equal(installed.version, '9.9.9');
  assert.equal(installed.commit, 'test123');
  await t.test('an inherited working directory permits replacement without deleting the root', async () => {
    await writeFile(join(overlay, 'old.mjs'), 'obsolete');
    await writeFile(join(overlay, 'dist', 'index.html'), 'old page');
    const before = await snapshotFiles(overlay);
    manifest = release('9.9.10', 'next123');
    await withWorkingDirectory(overlay, async () => {
      const job = await update();
      assert.equal(job.status, 'reloading', job.error);
      assert.deepEqual(job.result, { version: '9.9.10', overlayDir: overlay });
      assert.equal(JSON.parse(await readFile(join(overlay, 'app-manifest.json'))).commit, 'next123');
      assert.equal(await readFile(join(overlay, 'dist', 'index.html'), 'utf8'), '<!doctype html><title>test</title>');
      assert.equal(existsSync(join(overlay, 'old.mjs')), false);
      assert.deepEqual(await snapshotFiles(previousDir), before);
      assert.equal(existsSync(temp), false);
    });
  });
  await t.test('a locked child rolls back earlier moves and a retry rotates the complete backup', async () => {
    await writeFile(join(overlay, 'a-before-lock.mjs'), 'keep this file on rollback');
    await mkdir(join(overlay, 'z-locked'));
    await writeFile(join(overlay, 'z-locked', 'test.txt'), 'held');
    const before = await snapshotFiles(overlay);
    const backup = await snapshotFiles(previousDir);
    manifest = release('9.9.11', 'retry123');
    await withWorkingDirectory(join(overlay, 'z-locked'), async () => {
      const job = await update();
      assert.equal(job.status, 'error');
      assert.match(job.error, /占用.*保留原版本.*重试/);
      assert.deepEqual(await snapshotFiles(overlay), before);
      assert.deepEqual(await snapshotFiles(previousDir), backup);
      assert.equal(existsSync(temp), false);
    });
    const retry = await update();
    assert.equal(retry.status, 'reloading', retry.error);
    assert.equal(JSON.parse(await readFile(join(overlay, 'app-manifest.json'))).version, '9.9.11');
    assert.deepEqual(await snapshotFiles(previousDir), before);
    assert.equal(existsSync(join(overlay, 'z-locked')), false);
    assert.equal(await readFile(history, 'utf8'), '[]');
  });
  await t.test('a busy backup is kept intact and a legacy incomplete overlay cannot replace it', async () => {
    const before = await snapshotFiles(overlay);
    const backup = await snapshotFiles(previousDir);
    manifest = release('9.9.12', 'next456');
    await withWorkingDirectory(previousDir, async () => {
      const job = await update();
      assert.equal(job.status, 'error');
      assert.match(job.error, /占用.*重试/);
      assert.deepEqual(await snapshotFiles(overlay), before);
      assert.deepEqual(await snapshotFiles(previousDir), backup);
    });
    await rm(join(overlay, 'server.mjs'));
    const retry = await update();
    assert.equal(retry.status, 'reloading', retry.error);
    assert.equal(await readFile(join(overlay, 'server.mjs'), 'utf8'), 'export const ready = true;\n');
    assert.deepEqual(await snapshotFiles(previousDir), backup);
    assert.equal(existsSync(temp), false);
  });
  await t.test('a hash mismatch preserves the installed files', async () => {
    const before = await snapshotFiles(overlay);
    archive = Buffer.from('changed archive');
    const rejected = await update();
    assert.equal(rejected.status, 'error');
    assert.match(rejected.error, /SHA-256/);
    assert.deepEqual(await snapshotFiles(overlay), before);
  });
});
