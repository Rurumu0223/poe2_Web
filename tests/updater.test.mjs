import { signTestRelease, testReleasePublicKey } from './fixtures/release-signing.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { reloadArtIndex } from '../art.mjs';
import { activeAssetsDir, activateAssetsPackage } from '../assets-store.mjs';
import { inspectTreeData } from '../trade-affix-links.mjs';
import { checkAllUpdates, getLocalPackageVersions, startUpdateJob, validateAssetsPackage } from '../updater.mjs';

const baseRoot = fileURLToPath(new URL('..', import.meta.url));
const builtinManifest = JSON.parse(readFileSync(join(baseRoot, 'assets', 'assets-manifest.json')));
const run = promisify(execFile);

test('asset package validation accepts the current 1_0 tree export format', async () => {
  assert.equal(builtinManifest.treeVersion, '1_0');
  assert.ok(builtinManifest.tree.some(entry => entry.file === 'tree/1_0/data.json.gz'));
  await validateAssetsPackage(join(baseRoot, 'assets'), builtinManifest);
});

test('assets updates detect content changes and activate only complete verified packages', { skip: process.platform !== 'win32' }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-assets-test-'));
  const ctx = { rootDir: baseRoot, baseRoot, dataDir: directory, releasePublicKey: testReleasePublicKey };
  let manifest = structuredClone(builtinManifest);
  let archive;
  const mirror = createServer((request, response) => {
    if (request.url === '/assets-manifest.json') return response.end(JSON.stringify(signTestRelease({ ...manifest, sha256: createHash('sha256').update(archive || '').digest('hex') })));
    if (request.url === '/assets.zip') return response.end(archive);
    if (request.url === '/app-manifest.json') return response.end(JSON.stringify({ version: '0.2.3' }));
    if (request.url === '/l10n-manifest.json') return response.end(readFileSync(join(baseRoot, 'l10n', 'l10n-manifest.json')));
    if (request.url === '/trade-rules.json') return response.end(readFileSync(join(baseRoot, 'l10n', 'trade-rules.json')));
    response.writeHead(404).end();
  });
  await new Promise(resolve => mirror.listen(0, '127.0.0.1', resolve));
  const previousEnv = new Map();
  for (const name of ['POE2_APP_UPDATE_URL', 'POE2_L10N_URL', 'POE2_ASSETS_URL']) {
    previousEnv.set(name, process.env[name]);
    process.env[name] = `http://127.0.0.1:${mirror.address().port}/`;
  }
  t.after(async () => {
    mirror.closeAllConnections();
    await new Promise(resolve => mirror.close(resolve));
    for (const [name, value] of previousEnv) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    reloadArtIndex();
    await rm(directory, { recursive: true, force: true });
  });

  const check = async () => {
    reloadArtIndex();
    return (await checkAllUpdates(ctx)).packages.assets;
  };
  const update = async () => {
    reloadArtIndex();
    const job = startUpdateJob('assets', ctx);
    assert.equal(startUpdateJob('assets', ctx), job);
    const deadline = Date.now() + 30000;
    while (job.status === 'running' && Date.now() < deadline) await delay(30);
    assert.notEqual(job.status, 'running', 'assets update timed out');
    return job;
  };
  const zip = async (source, filename) => {
    const target = join(directory, filename);
    const quote = value => value.replaceAll("'", "''");
    await run('powershell.exe', ['-NoProfile', '-Command',
      `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory('${quote(source)}', '${quote(target)}')`],
    { windowsHide: true, timeout: 30000 });
    return readFile(target);
  };

  await t.test('identical metadata is clear, while same-version tree and icon changes are outdated', async () => {
    assert.equal((await check()).state, 'clear');
    manifest.tree[0].sha256 = '0'.repeat(64);
    let result = await check();
    assert.equal(result.state, 'outdated');
    assert.deepEqual(result.changedFiles, ['tree/0_5/data.json.gz']);
    manifest = structuredClone(builtinManifest);
    manifest.artIndex.sha256 = '1'.repeat(64);
    result = await check();
    assert.equal(result.state, 'outdated');
    assert.deepEqual(result.changedFiles, ['art-index.json.gz']);
    manifest = structuredClone(builtinManifest);
    const removed = manifest.tree.pop();
    result = await check();
    assert.equal(result.state, 'outdated');
    assert.deepEqual(result.changedFiles, [removed.file]);
    manifest = structuredClone(builtinManifest);
  });

  const brokenSource = join(directory, 'broken');
  await mkdir(brokenSource);
  await writeFile(join(brokenSource, 'art-index.json.gz'), 'broken gzip');
  archive = await zip(brokenSource, 'broken.zip');
  manifest = { schema: 1, kind: 'assets', patch: '1.0.0', file: 'assets.zip' };
  await t.test('a legacy package containing a corrupt gzip cannot be reported as installed', async () => {
    const job = await update();
    assert.equal(job.status, 'error');
    assert.equal(existsSync(join(directory, '.assets-cache', 'active.json')), false);
    assert.equal(existsSync(join(directory, '.assets-update-tmp')), false);
  });

  const goodSource = join(directory, 'assets');
  await cp(join(baseRoot, 'assets'), goodSource, { recursive: true });
  archive = await zip(goodSource, 'good.zip');
  manifest = { ...structuredClone(builtinManifest), file: 'assets.zip' };
  manifest.artIndex.sha256 = '0'.repeat(64);
  await t.test('valid JSON still requires every declared content hash to match', async () => {
    const job = await update();
    assert.equal(job.status, 'error');
    assert.match(job.error, /SHA-256/);
    assert.equal(existsSync(join(directory, '.assets-cache', 'active.json')), false);
  });

  manifest = { ...structuredClone(builtinManifest), file: 'assets.zip' };
  manifest.tree.pop();
  await t.test('partial tree metadata cannot activate mismatched coordinates and atlases', async () => {
    const job = await update();
    assert.equal(job.status, 'error');
    assert.match(job.error, /缺少天赋资源/);
  });

  manifest = { ...structuredClone(builtinManifest), file: 'assets.zip',
    sha256: createHash('sha256').update(archive).digest('hex') };
  await t.test('a verified archive activates as one generation shared by all resource readers', async () => {
    const job = await update();
    assert.equal(job.status, 'done', job.error);
    const active = activeAssetsDir(directory);
    assert.match(active, /generation-/);
    assert.equal(getLocalPackageVersions(ctx).assets.source, 'cache');
    assert.equal(inspectTreeData(ctx).path, join(active, 'tree', '0_5', 'data.json.gz'));
    assert.equal((await check()).state, 'clear');
    assert.equal(existsSync(join(directory, '.assets-update-tmp')), false);
  });

  await t.test('a rejected update and a failed staged copy retain the active generation', async () => {
    const previous = activeAssetsDir(directory);
    manifest.artIndex.sha256 = '0'.repeat(64);
    const job = await update();
    assert.equal(job.status, 'error');
    assert.equal(activeAssetsDir(directory), previous);
    assert.ok((await readFile(join(previous, 'art-index.json.gz'))).length);
    await assert.rejects(activateAssetsPackage(directory, join(directory, 'missing'), manifest));
    assert.equal(activeAssetsDir(directory), previous);
    manifest = { ...structuredClone(builtinManifest), file: 'assets.zip' };
    assert.equal((await update()).status, 'done');
    assert.notEqual(activeAssetsDir(directory), previous);
  });
});
