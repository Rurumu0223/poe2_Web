import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { checkPobVersions, comparePobEngineVersions } from '../pob-versions.mjs';

test('tool and engine versions are independent and compare actual versions despite contradictory upstream flags', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-versions-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(join(directory, 'PoE2'));
  await writeFile(join(directory, 'PoE2', 'manifest.xml'), '<Version number="0.24.0" />');
  const commands = [];
  const cli = async args => {
    commands.push(args);
    if (args[0] === '--version') return 'pob2 0.1.12 (poe2)';
    if (args.includes('--cli')) return { cli: { current: '0.1.12', latest: '0.1.18', upToDate: false } };
    return { state: 'up_to_date', localPobVersion: '0.23.0', remotePobVersion: '0.25.0', dataVersion: 'data-28' };
  };
  const local = await checkPobVersions(directory, cli);
  assert.equal(local.tool.localVersion, '0.1.12');
  assert.equal(local.engine.localVersion, '0.24.0');
  assert.equal(local.tool.state, 'unknown');
  assert.equal(commands.length, 1);
  const remote = await checkPobVersions(directory, cli, { remote: true,
    fetchRemote: async url => ({ ok: true, body: JSON.stringify(url.endsWith('/pob2.json') ? { version: '0.1.18' }
      : { tag_name: 'v0.25.0', html_url: 'https://example.com/engine' }) }) });
  assert.equal(remote.tool.state, 'outdated');
  assert.equal(remote.engine.state, 'outdated');
  assert.equal(remote.engine.localVersion, '0.24.0');
  assert.equal(remote.engine.remoteVersion, '0.25.0');
  assert.equal(remote.engine.source, 'official');
  assert.equal(remote.engine.ref, 'v0.25.0');
  const unavailable = await checkPobVersions(join(directory, 'missing'), async () => { throw new Error('offline'); },
    { remote: true, fetchRemote: async () => { throw new Error('offline'); } });
  assert.equal(unavailable.tool.state, 'unknown');
  assert.equal(unavailable.engine.state, 'unknown');
});

test('a fresh machine can discover PoE2 versions when the GitHub API is rate limited', async () => {
  const result = await checkPobVersions(join(tmpdir(), 'poe2-missing-engine'), async () => { throw new Error('ENOENT'); },
    { remote: true, fetchRemote: async url => {
      if (url.includes('api.github.com')) return { ok: false, status: 403 };
      if (url.endsWith('/pob2.json')) return { ok: true, body: JSON.stringify({ version: '0.1.18' }) };
      return { ok: true, body: Buffer.from('<PoBVersion><Version number="0.25.0" /></PoBVersion>') };
    } });
  assert.equal(result.tool.localVersion, null);
  assert.equal(result.tool.remoteVersion, '0.1.18');
  assert.equal(result.engine.localVersion, null);
  assert.equal(result.engine.remoteVersion, '0.25.0');
  assert.equal(result.engine.source, 'official');
  assert.equal(result.engine.ref, 'v0.25.0');
});

test('development manifest versions are not treated as installable PoB2 targets', async () => {
  const result = await checkPobVersions(join(tmpdir(), 'poe2-development-engine'), async args => {
    if (args[0] === '--version') return 'pob2 0.2.6 (poe2)';
    if (args.includes('--cli')) return { cli: { current: '0.2.6', latest: '0.2.6' } };
    return { localPobVersion: '0.25.0+dev.868135ae474e', remotePobVersion: '0.26.0+dev.1234567' };
  }, { remote: true, fetchRemote: async url => {
    if (url.includes('api.github.com')) return { ok: false, status: 403 };
    if (url.endsWith('/pob2.json')) return { ok: true, body: JSON.stringify({ version: '0.2.6' }) };
    return { ok: true, body: Buffer.from('<PoBVersion><Version number="0.26.0+dev.1234567" /></PoBVersion>') };
  } });
  assert.equal(result.engine.remoteVersion, null);
  assert.equal(result.engine.ref, null);
  assert.equal(result.engine.state, 'unknown');
});

test('engine version comparison handles development suffixes without accepting tool release tags', () => {
  assert.equal(comparePobEngineVersions('0.25.0+dev.868135ae474e', '0.26.0'), -1);
  assert.equal(comparePobEngineVersions('0.26.0+dev.1234567', '0.26.0'), -1);
  assert.equal(comparePobEngineVersions('0.26.0+build.123', 'v0.26.0'), 0);
  assert.equal(comparePobEngineVersions('0.27.0+dev.123', '0.26.0'), 1);
  assert.equal(comparePobEngineVersions('poe2-v0.2.6', '0.26.0'), null);
});

test('offline official metadata never turns a CLI release tag into the engine target', async () => {
  const result = await checkPobVersions(join(tmpdir(), 'poe2-no-engine-tag'), async args => {
    if (args[0] === '--version') return 'pob2 0.2.6 (poe2)';
    if (args.includes('--cli')) return { cli: { current: '0.2.6', latest: '0.2.7' } };
    return { localPobVersion: '0.25.0+dev.868135ae474e', remotePobVersion: 'poe2-v0.2.6' };
  }, { remote: true, fetchRemote: async () => { throw new Error('offline'); } });
  assert.equal(result.tool.remoteVersion, '0.2.7');
  assert.equal(result.engine.remoteVersion, null);
  assert.equal(result.engine.state, 'unknown');
});

test('a stable CLI hint is only pinned after checking the matching tag', async () => {
  const result = await checkPobVersions(join(tmpdir(), 'poe2-stable-cli-engine'), async args => {
    if (args[0] === '--version') return 'pob2 0.2.6 (poe2)';
    if (args.includes('--cli')) return { cli: { current: '0.2.6', latest: '0.2.6' } };
    return { localPobVersion: '0.25.0+dev.868135ae474e', remotePobVersion: '0.26.0' };
  }, { remote: true, fetchRemote: async url => {
    if (url.includes('api.github.com')) return { ok: false, status: 403 };
    if (url.endsWith('/pob2.json')) return { ok: true, body: JSON.stringify({ version: '0.2.6' }) };
    if (url.endsWith('/refs/tags/v0.26.0/manifest.xml')) return { ok: true, body: '<Version number="0.26.0"/>' };
    return { ok: true, body: Buffer.from('<PoBVersion><Version number="0.26.0+dev.1234567" /></PoBVersion>') };
  } });
  assert.equal(result.engine.remoteVersion, '0.26.0');
  assert.equal(result.engine.ref, 'v0.26.0');
  assert.equal(result.engine.source, 'official');
});

test('release API outage uses the stable release page before a newer master or CLI hint', async () => {
  const result = await checkPobVersions(tmpdir(), async args => args[0] === '--version' ? 'pob2 0.3.1'
    : { localPobVersion: '0.28.0', remotePobVersion: '0.28.1' },
    { remote: true, fetchRemote: async url => {
      if (url.includes('api.github.com')) return { ok: false, status: 403 };
      if (url.endsWith('/releases/latest')) return { ok: true, body:
        '<meta property="og:url" content="/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/tag/v0.28.0" />' };
      return { ok: true, body: '<Version number="0.28.1"/>' };
    } });
  assert.equal(result.engine.ref, 'v0.28.0');
  assert.equal(result.engine.state, 'clear');
});

test('unpublished, mismatched, or development tags cannot trigger a phantom update', async () => {
  for (const xml of [null, '0.28.0', '0.28.1+dev.60e8e7c4', '0.28.1']) {
    let checkedTag = false;
    const result = await checkPobVersions(tmpdir(), async args => args[0] === '--version' ? 'pob2 0.3.1'
      : { localPobVersion: '0.28.0', remotePobVersion: '0.28.1' }, {
      remote: true, fetchRemote: async url => {
        if (url.includes('api.github.com')) return { ok: true, body: '{"tag_name":"v0.28.1","prerelease":true}' };
        if (url.endsWith('/master/manifest.xml')) return { ok: true, body: '<Version number="0.28.1"/>' };
        if (url.endsWith('/refs/tags/v0.28.1/manifest.xml')) {
          checkedTag = true;
          if (xml) return { ok: true, body: '<Version number="' + xml + '"/>' };
        }
        return { ok: false, status: 404 };
      },
    });
    assert.ok(checkedTag);
    assert.equal(result.engine.ref, xml === '0.28.1' ? 'v0.28.1' : null);
    assert.equal(result.engine.state, xml === '0.28.1' ? 'outdated' : 'unknown');
  }
});
