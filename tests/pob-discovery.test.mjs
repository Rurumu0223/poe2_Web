import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { inspectPobHints, locatePob } from '../pob-discovery.mjs';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'pob-查找 '));
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, baseRoot: join(root, 'viewer', 'payload', 'web'), env: {},
    home: join(root, 'user'), defaultRuntime: join(root, 'default') };
}

async function put(path, text = '') {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
}

async function tool(dir, paired = false) {
  await put(join(dir, 'bin', 'pob2.exe'));
  await put(join(dir, 'bin', 'assets', 'ssot', 'lua', 'headless_runner.lua'));
  if (paired) {
    await put(join(dir, 'runtime', 'engine', 'PoE2', 'manifest.xml'));
    await put(join(dir, 'runtime', 'engine', 'Data', 'bridge', 'bridge.lua'));
  }
}

test('compatible installation wins over an incomplete sibling, explicit paths and runtime overrides win over discovery', async t => {
  const ctx = await fixture(t);
  const sibling = join(ctx.root, 'pob4agents2');
  await tool(sibling);
  assert.equal(locatePob(ctx).installRoot, sibling);
  await tool(ctx.defaultRuntime, true);
  assert.equal(locatePob(ctx).installRoot, ctx.defaultRuntime);
  const pinned = join(ctx.root, 'offline drive');
  assert.equal(locatePob({ ...ctx, configuredRoot: pinned }).installRoot, pinned);
  assert.equal(inspectPobHints({ ...ctx, configuredRoot: pinned }).tools[0].dir, ctx.defaultRuntime);
  assert.equal(locatePob({ ...ctx, configuredRoot: sibling }).installRoot, sibling);
  const runtime = join(ctx.root, 'separate');
  ctx.env.POB2_RUNTIME_DIR = runtime;
  assert.equal(locatePob({ ...ctx, configuredRoot: join(sibling, 'bin') }).runtimeHint, runtime);
});

test('installer bin directory, root directory, PATH and Scoop are accepted', async t => {
  const ctx = await fixture(t);
  const dir = join(ctx.root, '工具 目录');
  await tool(dir, true);
  for (const env of [{ POB2_INSTALL_DIR: dir }, { POB2_INSTALL_DIR: join(dir, 'bin') }, { PATH: '"' + join(dir, 'bin') + '"' }]) {
    const result = locatePob({ ...ctx, env });
    assert.equal(result.installRoot, dir);
    assert.equal(result.runtimeHint, join(dir, 'runtime'));
  }
  const scoop = join(ctx.home, 'scoop', 'apps', 'pob2', 'current');
  await tool(scoop, true);
  assert.equal(locatePob(ctx).installRoot, scoop);
});

test('custom locations are suggestions only, deduplicated and limited to recognizable tools', async t => {
  const ctx = await fixture(t);
  const full = join(ctx.root, 'other drive', 'POE2', 'pob4agents2');
  const partial = join(ctx.root, 'other');
  const unrelated = join(ctx.root, 'some app');
  await tool(full, true);
  await tool(partial);
  await put(join(unrelated, 'pob2.exe'));
  const hints = { dirs: [partial, unrelated, join(full, 'bin'), full], drives: [join(ctx.root, 'other drive')] };
  assert.deepEqual(inspectPobHints({ ...ctx, hints }).tools, [{ dir: full, paired: true }, { dir: partial, paired: false }]);
  assert.deepEqual(inspectPobHints({ ...ctx, hints: { drives: hints.drives } }).tools, [{ dir: full, paired: true }]);
  assert.notEqual(locatePob(ctx).installRoot, full);
});

test('desktop PoB2 requires the PoE2 manifest and executable, never counts as a CLI or engine', async t => {
  const ctx = await fixture(t);
  const dir = join(ctx.root, 'Programs', 'Path of Building-PoE2');
  const bad = join(ctx.root, 'Path of Building');
  const xml = '<Version number="0.28.1" /><Source url="https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/{branch}/" />';
  await put(join(dir, 'manifest.xml'), xml);
  await put(join(bad, 'Path of Building-PoE2.exe'));
  await put(join(bad, 'manifest.xml'), xml.replace('-PoE2', ''));
  ctx.env.LOCALAPPDATA = ctx.root;
  const hints = { dirs: [bad, dir] };
  assert.deepEqual(inspectPobHints({ ...ctx, hints }).standalone, []);
  await put(join(dir, 'Path of Building-PoE2.exe'));
  assert.deepEqual(inspectPobHints({ ...ctx, hints }), { tools: [], standalone: [{ dir, version: '0.28.1' }] });
  assert.equal(locatePob(ctx).paired, false);
});

test('first-run panel separates desktop PoB2 and tools and only applies a suggested path on click', async () => {
  const src = await readFile(new URL('../dist/app.js', import.meta.url), 'utf8');
  const nodes = { 'setup-summary': {}, 'setup-pob-found': { replaceChildren(...rows) { this.rows = rows; } } };
  const applied = [];
  const vm = {
    $: id => nodes[id], setBadge() {}, savePobDirectory: dir => applied.push(dir),
    kvRow: (label, value) => ({ label, value, append(button) { this.button = button; } }),
    make: () => ({ addEventListener(type, fn) { this[type] = fn; } }),
  };
  runInNewContext(src.slice(src.indexOf('function renderPobInstallations('), src.indexOf('function renderSetupOverview(')), vm);
  const standalone = [{ dir: 'PoB2', version: '0.28.1' }];
  vm.renderPobInstallations({ standalone });
  assert.match(nodes['setup-summary'].textContent, /独立版/);
  const found = nodes['setup-pob-found'];
  assert.equal(found.rows[0].button, undefined);
  const detectedTools = [{ dir: 'tool', paired: true }];
  vm.renderPobInstallations({ standalone, detectedTools });
  assert.deepEqual(applied, []);
  found.rows[0].button.click();
  assert.deepEqual(applied, ['tool']);
  vm.renderPobInstallations({ installed: true, engine: true, detectedTools });
  assert.equal(found.rows.length, 0);
});
