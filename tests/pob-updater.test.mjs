import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createPobUpdater, installBundledPob, installPobTool, pobToolFiles, verifyPobToolArchive } from '../pob-updater.mjs';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const keys = [publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64')];
const archive = Buffer.from('signed test archive');
const filename = 'pob4agents2-0.1.18-windows-x64.zip';
const sums = Buffer.from(createHash('sha256').update(archive).digest('hex') + '  ' + filename + '\n');
const signature = Buffer.from(sign(null, sums, privateKey).toString('base64'));

test('PoE2 tools require both the upstream signing key and the archive hash', () => {
  verifyPobToolArchive(sums, signature, archive, filename, keys);
  assert.throws(() => verifyPobToolArchive(Buffer.from('tampered'), signature, archive, filename, keys), /签名/);
  assert.throws(() => verifyPobToolArchive(sums, signature, Buffer.from('corrupt'), filename, keys), /SHA-256/);
  assert.throws(() => verifyPobToolArchive(sums, signature, archive, 'pob1.zip', keys), /SHA-256/);
});

test('tool replacement preserves flat-install runtime data and rolls back a failed version probe', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-tool-update-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const exeDir = join(directory, 'tool');
  await mkdir(join(exeDir, 'runtime'), { recursive: true });
  await writeFile(join(exeDir, 'runtime', 'build.xml'), 'saved build');
  await writeFile(join(exeDir, 'pob2.exe'), 'old exe');
  await writeFile(join(exeDir, 'custom.txt'), 'custom data');
  const expand = async (_, stage) => {
    await mkdir(join(stage, 'assets', 'ssot', 'lua'), { recursive: true });
    for (const name of ['pob2.exe', 'cpu_worker.cjs', 'koffi.node', 'assets/ssot/lua/headless_runner.lua']) {
      await writeFile(join(stage, name), 'new binary');
    }
  };
  let actualVersion = 'pob2 0.1.12 (poe2)';
  const ctx = { version: '0.1.18', exeDir, job: {}, keys, expand,
    cli: async args => args[0] === '--version' ? actualVersion : {},
    fetchRemote: async url => ({ ok: true, body: url.endsWith('.sig') ? signature : url.endsWith('.txt') ? sums : archive }) };
  await assert.rejects(installPobTool(ctx), /版本复验/);
  assert.equal(await readFile(join(exeDir, 'pob2.exe'), 'utf8'), 'old exe');
  await assert.rejects(access(join(exeDir, 'cpu_worker.cjs')));
  actualVersion = 'pob2 0.1.18 (poe2)';
  await installPobTool(ctx);
  assert.equal(await readFile(join(exeDir, 'pob2.exe'), 'utf8'), 'new binary');
  assert.equal(await readFile(join(exeDir, 'runtime', 'build.xml'), 'utf8'), 'saved build');
  assert.equal(await readFile(join(exeDir, 'custom.txt'), 'utf8'), 'custom data');
  assert.deepEqual(await readdir(directory), ['tool']);
});

test('signed tools install into an empty directory without calling a missing executable', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-first-tool-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const exeDir = join(directory, 'new-install', 'bin');
  const commands = [];
  await installPobTool({ version: '0.1.18', exeDir, job: {}, keys,
    fetchRemote: async url => ({ ok: true, body: url.endsWith('.sig') ? signature : url.endsWith('.txt') ? sums : archive }),
    expand: async (_, stage) => {
      await mkdir(join(stage, 'assets', 'ssot', 'lua'), { recursive: true });
      for (const name of ['pob2.exe', 'cpu_worker.cjs', 'koffi.node', 'assets/ssot/lua/headless_runner.lua']) {
        await writeFile(join(stage, name), 'new binary');
      }
    },
    cli: async args => { commands.push(args); return 'pob2 0.1.18 (poe2)'; },
  });
  assert.deepEqual(commands, [['--version']]);
  assert.equal(await readFile(join(exeDir, 'pob2.exe'), 'utf8'), 'new binary');
});

function inventoryPackage(exeDir, files, declared = files) {
  const version = '0.2.22';
  const checksums = Buffer.from(sums.toString().replace('0.1.18', version));
  const signed = Buffer.from(sign(null, checksums, privateKey).toString('base64'));
  return {
    version, exeDir, job: {}, keys,
    fetchRemote: async url => ({ ok: true, body: url.endsWith('.sig') ? signed : url.endsWith('.txt') ? checksums : archive }),
    expand: async (_, stage) => {
      await mkdir(join(stage, 'assets/ssot/lua'), { recursive: true });
      for (const file of files) {
        await writeFile(join(stage, file), file === 'sea-files.txt' ? declared.join('\r\n') + '\r\n' : 'new');
      }
    },
  };
}

const modernFiles = ['pob2.exe', 'koffi.node', 'assets/ssot/lua/headless_runner.lua', 'LICENSE', 'ATTRIBUTION.md', 'sea-files.txt'];

test('0.2.22 supports first install and restores the retired worker if a replacement cannot start', async t => {
  const root = await mkdtemp(join(tmpdir(), 'poe2-tool-inventory-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bin = join(root, 'bin');
  const ctx = inventoryPackage(bin, modernFiles);
  const commands = [];
  let version = '0.2.22';
  ctx.cli = async ([command]) => { commands.push(command); return 'pob2 ' + version + ' (poe2)'; };
  await installPobTool(ctx);
  assert.deepEqual(commands, ['--version']);
  assert.deepEqual((await readdir(bin)).sort(), pobToolFiles(version).sort());
  assert.ok(pobToolFiles('0.2.21').includes('cpu_worker.cjs'));
  await rm(join(bin, 'sea-files.txt'));
  await writeFile(join(bin, 'cpu_worker.cjs'), 'old worker');
  await writeFile(join(bin, 'pob2.exe'), 'old exe');
  await writeFile(join(bin, 'custom.txt'), 'keep');
  version = '0.2.20';
  await assert.rejects(installPobTool(ctx), /版本复验/);
  assert.equal(await readFile(join(bin, 'cpu_worker.cjs'), 'utf8'), 'old worker');
  assert.equal(await readFile(join(bin, 'pob2.exe'), 'utf8'), 'old exe');
  await assert.rejects(access(join(bin, 'sea-files.txt')), { code: 'ENOENT' });
  version = '0.2.22';
  await installPobTool(ctx);
  await assert.rejects(access(join(bin, 'cpu_worker.cjs')), { code: 'ENOENT' });
  assert.equal(await readFile(join(bin, 'custom.txt'), 'utf8'), 'keep');
  assert.equal(await readFile(join(bin, 'pob2.exe'), 'utf8'), 'new');
  assert.deepEqual(await readdir(root), ['bin']);
});

test('invalid SEA file sets are rejected before stopping the installed tool or replacing files', async t => {
  const root = await mkdtemp(join(tmpdir(), 'poe2-invalid-inventory-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bin = join(root, 'bin');
  await mkdir(bin);
  await writeFile(join(bin, 'pob2.exe'), 'old');
  const commands = [];
  for (const [files, declared, error] of [
    [modernFiles.slice(0, -1), modernFiles, /sea-files\.txt/],
    [modernFiles.slice(1), modernFiles.slice(1), /pob2\.exe/],
    [modernFiles.filter(n => !n.endsWith('.lua')), modernFiles, /headless_runner/],
    [modernFiles, [...modernFiles, 'assets/missing.txt'], /清单不符/],
    [modernFiles, [...modernFiles, 'pob2.exe'], /重复/],
    [modernFiles, modernFiles.slice(1), /清单外/],
    [[...modernFiles, 'extra.exe'], [...modernFiles, 'extra.exe'], /不支持.*extra/],
  ]) {
    const ctx = inventoryPackage(bin, files, declared);
    await assert.rejects(installPobTool({ ...ctx, cli: async args => commands.push(args) }), error);
  }
  assert.deepEqual(commands, []);
  assert.equal(await readFile(join(bin, 'pob2.exe'), 'utf8'), 'old');
  assert.deepEqual(await readdir(root), ['bin']);
});

test('the same button offers first install, initialization and updates', async () => {
  const source = await readFile(new URL('../dist/app.js', import.meta.url), 'utf8');
  const start = source.indexOf('function setPobUpdateBusy(');
  const end = source.indexOf('async function pollPobUpdate(', start);
  const elements = new Map();
  const sandbox = { setupData: { pob: { installed: false } }, $: id => {
    if (!elements.has(id)) elements.set(id, {});
    return elements.get(id);
  } };
  runInNewContext(source.slice(start, end), sandbox);
  sandbox.setPobUpdateBusy(false);
  const button = elements.get('setup-update-pob');
  assert.equal(button.textContent, '选择目录并安装');
  assert.equal(button.disabled, false);
  sandbox.setPobUpdateBusy(true);
  assert.equal(button.disabled, true);
  sandbox.setupData.pob.installed = true;
  sandbox.setupData.pob.engine = false;
  sandbox.setPobUpdateBusy(false);
  assert.equal(button.textContent, '一键更新');
  assert.equal(button.disabled, false);
  sandbox.setupData.pob.engine = true;
  sandbox.setPobUpdateBusy(false);
  assert.equal(button.textContent, '一键更新');
});

test('first install opens the folder picker and cancellation starts no install job', async () => {
  const source = await readFile(new URL('../dist/app.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function updatePob(');
  const end = source.indexOf('function renderPobVersions(', start);
  const calls = [];
  let picked = { cancelled: true };
  const sandbox = {
    pobUpdatePolling: false, pobUpdateStarting: false, setupBusy: false,
    setupData: { pob: { installed: false } },
    setPobUpdateBusy() {}, setSetupFeedback() {}, readUnifiedUpdateQueue() { return null; },
    renderUpdateProgress() {}, pollPobUpdate() {},
    async api(path, options) {
      calls.push([path, options?.body && JSON.parse(options.body)]);
      if (path.endsWith('/pick-folder')) return picked;
      return { job: options ? { status: 'running' } : null };
    },
  };
  runInNewContext(source.slice(start, end), sandbox);
  await sandbox.updatePob();
  assert.deepEqual(calls.map(([path]) => path), ['/api/pob/update', '/api/setup/pick-folder']);
  picked = { path: 'D:/PoE Tools' };
  await sandbox.updatePob();
  assert.deepEqual(calls.at(-1), ['/api/pob/update', { installParent: picked.path }]);
  sandbox.setupData.pob.installed = true;
  calls.length = 0;
  await sandbox.updatePob();
  assert.deepEqual(calls, [['/api/pob/update', undefined], ['/api/pob/update', {}]]);
});

test('the bundled tool and engine install offline into the chosen directory and roll back when startup fails', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-offline-install-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const bundledDir = join(directory, 'media');
  const installRoot = join(directory, 'selected', 'pob4agents2');
  const runtime = join(installRoot, 'runtime');
  const exeDir = join(installRoot, 'bin');
  const engineDir = join(runtime, 'engine');
  await mkdir(join(bundledDir, 'bin'), { recursive: true });
  await mkdir(join(bundledDir, 'engine', 'PoE2'), { recursive: true });
  await writeFile(join(bundledDir, 'bin', 'pob2.exe'), 'tool');
  await writeFile(join(bundledDir, 'engine', 'PoE2', 'manifest.xml'), '<Version number="0.25.0" />');
  let alive = false;
  const ctx = { bundledDir, installRoot, runtime, exeDir, engineDir, job: {},
    cli: async args => {
      if (args[0] === '--version') return 'pob2 0.2.2 (poe2)';
      if (args[0] === 'status') return { engineAvailable: true, alive };
    } };
  await assert.rejects(installBundledPob(ctx), /启动校验/);
  await assert.rejects(access(exeDir), { code: 'ENOENT' });
  await assert.rejects(access(engineDir), { code: 'ENOENT' });
  alive = true;
  const versions = await installBundledPob(ctx);
  assert.equal(versions.tool, '0.2.2');
  assert.equal(versions.engine, '0.25.0');
  await assert.rejects(installBundledPob(ctx), /已有 bin 目录/);
  assert.equal(await readFile(join(exeDir, 'pob2.exe'), 'utf8'), 'tool');
});

test('first install persists the tool, bootstraps missing engines and resumes after initialization failure', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-first-install-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const engineDir = join(directory, 'engine');
  const manifest = join(engineDir, 'PoE2', 'manifest.xml');
  let tool = null;
  let engine = null;
  let failBootstrap = true;
  let activated = 0;
  let installs = 0;
  const commands = [];
  const cli = async args => {
    commands.push(args);
    if (!tool) throw new Error('ENOENT');
    if (args[0] === '--version') return `pob2 ${tool} (poe2)`;
    if (args[0] === 'bootstrap') {
      if (failBootstrap) throw new Error('download failed');
      engine = '0.24.0';
      await mkdir(join(engineDir, 'PoE2'), { recursive: true });
      await writeFile(manifest, `<Version number="${engine}"/>`);
    }
    if (args[0] === 'update') {
      engine = '0.25.0';
      await writeFile(manifest, `<Version number="${engine}"/>`);
    }
    return { slots: {} };
  };
  const updater = createPobUpdater({ exclusive: async action => action(),
    context: async () => ({ runtime: directory, engineDir, exeDir: join(directory, 'bin') }), cli,
    invalidate: () => {}, activateTool: async () => activated++,
    installTool: async () => { installs++; tool = '0.1.18'; },
    check: async () => ({ tool: { localVersion: tool, remoteVersion: '0.1.18', state: tool ? 'clear' : 'unknown' },
      engine: { localVersion: engine, remoteVersion: '0.25.0', state: engine === '0.25.0' ? 'clear' : 'unknown' } }),
  });
  const wait = async job => {
    const deadline = Date.now() + 3000;
    while (job.status === 'running' && Date.now() < deadline) await delay(5);
    assert.notEqual(job.status, 'running');
    return job;
  };
  const first = updater.start();
  assert.equal(updater.start(), first);
  assert.equal((await wait(first)).status, 'error');
  assert.match(first.error, /download failed/);
  assert.equal(activated, 1);
  assert.equal(installs, 1);
  assert.equal(commands.some(args => args[0] === 'export'), false);
  failBootstrap = false;
  const second = await wait(updater.start());
  assert.equal(second.status, 'done', second.error);
  assert.equal(second.result.after.engine, '0.25.0');
  assert.equal(installs, 1);
  assert.ok(commands.some(args => args[0] === 'bootstrap'));
  assert.ok(commands.some(args => args[0] === 'update'));
});

test('one-click updates serialize, deduplicate, verify actual engine files and allow failed jobs to retry', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-pob-job-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(join(directory, 'PoE2'));
  const manifest = join(directory, 'PoE2', 'manifest.xml');
  await writeFile(manifest, '<Version number="0.24.0"/>');
  let tool = '0.1.12';
  let outdated = true;
  let failEngine = true;
  let invalidations = 0;
  let installs = 0;
  let loaded = true;
  let failRestore = false;
  const commands = [];
  const cli = async args => {
    commands.push(args);
    if (args[0] === '--version') return `pob2 ${tool} (poe2)`;
    if (args[0] === 'status') return { slots: { guide: { hasLoadedBuild: loaded } } };
    if (args[0] === 'export') return 'eJtestsharecode';
    if (args[0] === 'load') {
      if (failRestore) throw new Error('restore failed');
      assert.equal(await readFile(args[2], 'utf8'), 'eJtestsharecode');
      loaded = true;
    }
    if (args[0] === 'update') {
      loaded = false;
      if (failEngine) return { state: 'up_to_date' };
      await writeFile(manifest, '<Version number="0.25.0"/>');
    }
    return {};
  };
  const updater = createPobUpdater({ exclusive: async action => { await delay(10); return action(); },
    context: async () => ({ engineDir: directory, runtime: directory, exeDir: join(directory, 'bin') }), cli,
    invalidate: () => invalidations++,
    installTool: async () => { installs++; tool = '0.1.18'; },
    check: async () => ({ tool: { localVersion: tool, remoteVersion: '0.1.18', state: tool === '0.1.12' ? 'outdated' : 'clear' },
      engine: { remoteVersion: '0.25.0', localVersion: outdated ? '0.24.0' : '0.26.0', state: outdated ? 'outdated' : 'newer' } }),
  });
  const wait = async job => {
    const deadline = Date.now() + 3000;
    while (job.status === 'running' && Date.now() < deadline) await delay(5);
    assert.notEqual(job.status, 'running');
    return job;
  };
  const first = updater.start();
  assert.equal(updater.start(), first);
  assert.equal((await wait(first)).status, 'error');
  assert.match(first.error, /版本仍低于/);
  assert.equal(installs, 1);
  assert.equal(loaded, true);
  failEngine = false;
  const second = await wait(updater.start());
  assert.equal(second.status, 'done', second.error);
  assert.equal(second.result.after.engine, '0.25.0');
  assert.equal(installs, 1);
  assert.equal(loaded, true);
  assert.equal(invalidations, 2);
  assert.deepEqual(commands.find(args => args[0] === 'update'), ['update', '--force']);
  assert.ok(commands.findIndex(args => args[0] === 'stop') < commands.findIndex(args => args[0] === 'update'));
  outdated = false;
  await writeFile(manifest, '<Version number="0.26.0"/>');
  commands.length = 0;
  assert.equal((await wait(updater.start())).status, 'done');
  assert.equal(commands.some(args => args[0] === 'update'), false);
  assert.equal(await readFile(manifest, 'utf8'), '<Version number="0.26.0"/>');
  outdated = true;
  failRestore = true;
  assert.equal((await wait(updater.start())).status, 'error');
  const backup = join(directory, '.web-pob-update-builds', 'builds.json');
  assert.equal(await readFile(backup, 'utf8'), '["guide"]');
  failRestore = false;
  assert.equal((await wait(updater.start())).status, 'done');
  assert.equal(loaded, true);
  await assert.rejects(access(backup));
});

test('engine updates retry GitCode staging failures through the signed GitHub source', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-pob-engine-permission-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(join(directory, 'PoE2'));
  await writeFile(join(directory, 'PoE2', 'manifest.xml'), '<Version number="0.24.0"/>');
  const commands = [];
  const cli = async args => {
    commands.push(args);
    if (args[0] === '--version') return 'pob2 0.1.18 (poe2)';
    if (args[0] === 'status') return { slots: {} };
    if (args[0] === 'update' && !args.includes('--source')) {
      const error = new Error("EPERM: operation not permitted, open 'E:/pob4agents/engine/.staging/_gitcode_engine/PoE2/msvcp140.dll'");
      error.code = 'EPERM';
      throw error;
    }
    if (args[0] === 'update' && args.includes('--source')) {
      assert.deepEqual(args, ['update', '--force', '--source', 'github']);
      await writeFile(join(directory, 'PoE2', 'manifest.xml'), '<Version number="0.25.0"/>');
    }
    return {};
  };
  const updater = createPobUpdater({
    exclusive: async action => action(),
    context: async () => ({ engineDir: directory, runtime: directory, exeDir: join(directory, 'bin') }),
    cli,
    invalidate: () => {},
    check: async () => ({
      tool: { localVersion: '0.1.18', remoteVersion: '0.1.18', state: 'clear' },
      engine: { localVersion: '0.24.0', remoteVersion: '0.25.0', state: 'outdated' },
    }),
  });
  const job = updater.start();
  const deadline = Date.now() + 3000;
  while (job.status === 'running' && Date.now() < deadline) await delay(5);

  assert.equal(job.status, 'done', job.error);
  assert.equal(job.result.after.engine, '0.25.0');
  assert.ok(commands.findIndex(args => args[0] === 'stop') < commands.findIndex(args => args[0] === 'update'));
  assert.ok(commands.some(args => args[0] === 'update' && args.includes('--source') && args.includes('github')));
});

test('failed GitHub fallback explains temporary GitCode staging cleanup and preserves both errors', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-pob-engine-fallback-failure-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(join(directory, 'PoE2'));
  await writeFile(join(directory, 'PoE2', 'manifest.xml'), '<Version number="0.24.0"/>');
  const cli = async args => {
    if (args[0] === '--version') return 'pob2 0.1.18 (poe2)';
    if (args[0] === 'status') return { slots: {} };
    if (args[0] === 'update' && args.includes('--source')) throw new Error('GitHub fallback denied');
    if (args[0] === 'update') {
      throw new Error("EPERM: operation not permitted, open 'E:/pob4agents/engine/.staging/_gitcode_engine/PoE2/msvcp140.dll'");
    }
    return {};
  };
  const updater = createPobUpdater({
    exclusive: async action => action(),
    context: async () => ({ engineDir: directory, runtime: directory, exeDir: join(directory, 'bin') }),
    cli,
    invalidate: () => {},
    check: async () => ({
      tool: { localVersion: '0.1.18', remoteVersion: '0.1.18', state: 'clear' },
      engine: { localVersion: '0.24.0', remoteVersion: '0.25.0', state: 'outdated' },
    }),
  });
  const job = updater.start();
  const deadline = Date.now() + 3000;
  while (job.status === 'running' && Date.now() < deadline) await delay(5);

  assert.equal(job.status, 'error');
  assert.match(job.error, /看不到 _gitcode_engine 属于正常现象/);
  assert.match(job.error, /默认源错误：EPERM/);
  assert.match(job.error, /GitHub 重试错误：GitHub fallback denied/);
});

test('engine updates retry GitHub when the default source succeeds but leaves the engine below the official target', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-pob-engine-stale-source-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(join(directory, 'PoE2'));
  const manifest = join(directory, 'PoE2', 'manifest.xml');
  await writeFile(manifest, '<Version number="0.24.0"/>');
  const commands = [];
  const cli = async args => {
    commands.push(args);
    if (args[0] === '--version') return 'pob2 0.1.18 (poe2)';
    if (args[0] === 'status') return { slots: {} };
    if (args[0] === 'update' && !args.includes('--source')) return { state: 'up_to_date' };
    if (args[0] === 'update' && args.includes('--source')) {
      assert.deepEqual(args, ['update', '--force', '--source', 'github']);
      await writeFile(manifest, '<Version number="0.25.0"/>');
    }
    return {};
  };
  const updater = createPobUpdater({
    exclusive: async action => action(),
    context: async () => ({ engineDir: directory, runtime: directory, exeDir: join(directory, 'bin') }),
    cli,
    invalidate: () => {},
    check: async () => ({
      tool: { localVersion: '0.1.18', remoteVersion: '0.1.18', state: 'clear' },
      engine: { localVersion: '0.24.0', remoteVersion: '0.25.0', state: 'outdated' },
    }),
  });
  const job = updater.start();
  const deadline = Date.now() + 3000;
  while (job.status === 'running' && Date.now() < deadline) await delay(5);

  assert.equal(job.status, 'done', job.error);
  assert.equal(job.result.after.engine, '0.25.0');
  assert.ok(commands.some(args => args[0] === 'update' && !args.includes('--source')));
  assert.ok(commands.some(args => args[0] === 'update' && args.includes('--source') && args.includes('github')));
});

test('engine updates retry GitHub after a structured network failure from the default source', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-pob-engine-network-failure-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(join(directory, 'PoE2'));
  const manifest = join(directory, 'PoE2', 'manifest.xml');
  await writeFile(manifest, '<Version number="0.24.0"/>');
  const commands = [];
  const cli = async args => {
    commands.push(args);
    if (args[0] === '--version') return 'pob2 0.1.18 (poe2)';
    if (args[0] === 'status') return { slots: {} };
    if (args[0] === 'update' && !args.includes('--source')) return { networkError: 'connection reset' };
    if (args[0] === 'update' && args.includes('--source')) {
      assert.deepEqual(args, ['update', '--force', '--source', 'github']);
      await writeFile(manifest, '<Version number="0.25.0"/>');
    }
    return {};
  };
  const updater = createPobUpdater({
    exclusive: async action => action(),
    context: async () => ({ engineDir: directory, runtime: directory, exeDir: join(directory, 'bin') }),
    cli,
    invalidate: () => {},
    check: async () => ({
      tool: { localVersion: '0.1.18', remoteVersion: '0.1.18', state: 'clear' },
      engine: { localVersion: '0.24.0', remoteVersion: '0.25.0', state: 'outdated' },
    }),
  });
  const job = updater.start();
  const deadline = Date.now() + 3000;
  while (job.status === 'running' && Date.now() < deadline) await delay(5);

  assert.equal(job.status, 'done', job.error);
  assert.equal(job.result.after.engine, '0.25.0');
  assert.ok(commands.some(args => args[0] === 'update' && !args.includes('--source')));
  assert.ok(commands.some(args => args[0] === 'update' && args.includes('--source') && args.includes('github')));
});

test('a missing stable target preserves the installed engine during a tool update and blocks unsafe installs', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'poe2-pob-partial-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'PoE2'));
  await writeFile(join(dir, 'PoE2', 'manifest.xml'), '<Version number="0.28.0"/>');
  let tool = '0.3.0';
  const engine = { localVersion: '0.28.0', remoteVersion: null, ref: null };
  const commands = [];
  const updater = createPobUpdater({
    exclusive: action => action(), context: async () => ({ engineDir: dir, runtime: dir }),
    check: async () => ({ tool: { localVersion: tool, remoteVersion: '0.3.1' }, engine }),
    cli: async ([cmd]) => { commands.push(cmd); return cmd === '--version' ? 'pob2 ' + tool : { slots: {} }; },
    installTool: async () => { tool = '0.3.1'; }, invalidate() {},
  });
  const run = async () => {
    const job = updater.start();
    for (let n = 0; n < 300 && job.status === 'running'; n++) await delay(5);
    return job;
  };
  const result = await run();
  assert.equal(result.status, 'done', result.error);
  assert.deepEqual([result.result.after.tool, result.result.after.engine], ['0.3.1', '0.28.0']);
  assert.match(result.message, /保留原版/);
  assert.ok(commands.every(cmd => ['--version', 'status'].includes(cmd)));
  commands.length = 0;
  engine.localVersion = null;
  tool = null;
  assert.match((await run()).error, /正式版本/);
  engine.remoteVersion = '0.28.1';
  engine.ref = 'master';
  assert.match((await run()).error, /引用/);
  assert.equal(tool, null);
  assert.deepEqual(commands, []);
});

test('official engine updates pin the detected release instead of reinstalling the tool channel development build', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-pob-engine-pinned-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(join(directory, 'PoE2'));
  const manifest = join(directory, 'PoE2', 'manifest.xml');
  await writeFile(manifest, '<Version number="0.25.0+dev.868135ae474e"/>');
  const commands = [];
  const cli = async args => {
    commands.push(args);
    if (args[0] === '--version') return 'pob2 0.2.6 (poe2)';
    if (args[0] === 'status') return { slots: {} };
    if (args[0] === 'update') {
      assert.deepEqual(args, ['update', '--force', '--source', 'github', '--engine-ref', 'v0.26.0']);
      await writeFile(manifest, '<Version number="0.26.0"/>');
    }
    return {};
  };
  const updater = createPobUpdater({ exclusive: async action => action(),
    context: async () => ({ engineDir: directory, runtime: directory, exeDir: join(directory, 'bin') }),
    cli, invalidate() {}, check: async () => ({
      tool: { localVersion: '0.2.6', remoteVersion: '0.2.6' },
      engine: { localVersion: '0.25.0+dev.868135ae474e', remoteVersion: '0.26.0', ref: 'v0.26.0', source: 'official' },
    }),
  });
  const job = updater.start();
  const deadline = Date.now() + 3000;
  while (job.status === 'running' && Date.now() < deadline) await delay(5);
  assert.equal(job.status, 'done', job.error);
  assert.equal(job.result.after.engine, '0.26.0');
  assert.equal(commands.filter(args => args[0] === 'update').length, 1);
});
