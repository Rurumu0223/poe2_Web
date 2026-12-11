import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import test from 'node:test';
import { auditL10nFiles, decodeDataFile } from '../data-audit.mjs';
import { affixLinkKey, hashData } from '../trade-affix-links.mjs';
import { activeL10nDir, activateL10nFiles, L10N_FILES, MODS_FILE, TRADE_LINKS_FILE, TRADE_MAPPING_FILE } from '../l10n-store.mjs';
import { auditTradeRoundTrips, readAuditFiles } from '../scripts/audit-data.mjs';
import { syncL10nToDir } from '../scripts/sync-poe2db.mjs';
import { startUpdateJob } from '../updater.mjs';
import { buildBasesIndex } from '../scripts/build-bases-index.mjs';
import { signTestRelease, testReleasePublicKey } from './fixtures/release-signing.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const files = await readAuditFiles(join(root, 'l10n'));
const treeBytes = readFileSync(join(root, 'assets', 'tree', '0_5', 'data.json.gz'));
const mutateLinks = mutate => {
  const changed = new Map(files);
  const links = decodeDataFile(TRADE_LINKS_FILE, files.get(TRADE_LINKS_FILE));
  mutate(links);
  changed.set(TRADE_LINKS_FILE, gzipSync(JSON.stringify(links)));
  return changed;
};
const audit = candidate => auditL10nFiles(candidate, { treeBytes });

test('real data uses all linked identities for import and official query round trips', async () => {
  const report = audit(files);
  assert.equal(report.ok, true, JSON.stringify(report.errors.slice(0, 2)));
  assert.ok(report.coverage.linked > 5000);
  assert.ok(report.unmatched.length > 0);
  assert.ok(report.warnings.length > 0);
  const result = await auditTradeRoundTrips(files, treeBytes);
  assert.deepEqual(result.errors, []);
  assert.ok(result.imports > 600);
  assert.ok(result.queries > 2000);
});

test('invalid stat IDs, wrong domains, out-of-range parts and stale fingerprints fail the same audit', () => {
  const cases = [
    ['missing-stat', link => { link.parts[0].id = 'explicit.stat_999999999999'; }],
    ['link-domain', link => { link.domain = 'implicit'; }],
    ['part-lines', link => { link.parts[0].start = 1; }],
    ['part-ranges', link => { link.parts[0].ranges = [[-999, 999]]; }],
  ];
  for (const [code, change] of cases) {
    const candidate = mutateLinks(links => change(Object.values(links.links)[0]));
    const result = audit(candidate);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some(error => error.code === code), JSON.stringify(result.errors));
  }
  const stale = mutateLinks(links => { links.sources.mods.sha256 = '0'.repeat(64); });
  assert.ok(audit(stale).errors.some(error => error.code === 'source-hash'));
});

test('removed and ambiguous mappings are reported without inventing a coverage threshold', () => {
  const candidate = mutateLinks(links => {
    const key = Object.keys(links.links)[0];
    delete links.links[key];
    const mods = decodeDataFile(MODS_FILE, files.get(MODS_FILE));
    let count = 0, localized = 0;
    for (const pools of Object.values(mods.classes)) for (const [pool, rows] of Object.entries(pools)) for (const record of rows) {
      if (affixLinkKey(pool, record) !== key) continue;
      count++;
      if (record.localeMatch?.cn === 'id' || record.localeMatch?.tw === 'id') localized++;
    }
    links.coverage.linked -= count;
    links.coverage.localizedById -= localized;
    links.coverage.missing += count;
    links.coverage.ambiguous = 1;
    // An alias may still be backed by another tier.
    const activeIds = new Set(Object.values(links.links).flatMap(link => link.parts.map(part => part.id)));
    for (const id of Object.keys(links.aliases)) if (!activeIds.has(id)) delete links.aliases[id];
  });
  const result = auditL10nFiles(candidate, { treeBytes, previousFiles: files });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.changes.removed.length, 1);
  assert.equal(result.coverage.ambiguous, 1);
  assert.ok(result.warnings.some(row => row.code === 'coverage-loss'));
});

test('fixed options, duplicate IDs, categories and tree provenance are cross-checked', () => {
  const badOption = mutateLinks(links => { Object.values(links.gems).find(gem => gem.tradeOptionIds?.length).tradeOptionIds = ['explicit.stat_123|999999999']; });
  assert.ok(audit(badOption).errors.some(row => row.code === 'catalog-option'));
  const wrongExistingOption = mutateLinks(links => {
    const gems = Object.values(links.gems).filter(gem => gem.tradeOptionIds?.length);
    gems[0].tradeOptionIds = gems.find(gem => gem.tradeOptionIds[0] !== gems[0].tradeOptionIds[0]).tradeOptionIds;
  });
  assert.ok(audit(wrongExistingOption).errors.some(row => row.code === 'gem-association'));
  const wrongPassive = mutateLinks(links => {
    const passive = Object.values(links.passives).find(entry => entry.tradeOptionIds?.length);
    passive.name = 'Renamed node';
  });
  assert.ok(audit(wrongPassive).errors.some(row => row.code === 'passive-association'));
  const candidate = new Map(files);
  const market = decodeDataFile(TRADE_MAPPING_FILE, files.get(TRADE_MAPPING_FILE));
  market.stats.push(market.stats[0]);
  candidate.set(TRADE_MAPPING_FILE, gzipSync(JSON.stringify(market)));
  assert.ok(audit(candidate).errors.some(row => row.code === 'duplicate-stat'));
  assert.ok(auditL10nFiles(files, { treeBytes: Buffer.from('different tree') }).errors.some(row => row.code === 'tree-source'));
});

test('partial upstream sync retains failed classes and missing first-time data fails before writing', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-partial-l10n-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const oldPools = { normal: [{ g: 2, l: 1, f: ['old'], en: '+5 to Strength' }] };
  const freshPools = { normal: [{ g: 2, l: 1, f: ['fresh'], en: '+10 to Strength' }] };
  const source = {
    probePoe2dbPatch: async () => '1.0.1',
    fetchSingleSlug: async slug => {
      if (slug !== 'Rings') throw new Error('HTTP 404');
      return { pools: freshPools, items: {}, art: new Map() };
    },
    fetchTriLingualGems: async () => ({}), fetchTriLingualPassives: async () => ({}), fetchUniqueItemNames: async () => ({}),
  };
  const result = await syncL10nToDir(directory, { slugs: ['Rings', 'Shields_str'], previousClasses: { Shields_str: oldPools }, requireComplete: true, source });
  assert.deepEqual(result.retained, ['Shields_str']);
  const bytes = await readFile(join(directory, MODS_FILE));
  const payload = decodeDataFile(MODS_FILE, bytes);
  assert.deepEqual(payload.classes.Shields_str, oldPools);
  assert.deepEqual(payload.classes.Rings, freshPools);
  assert.match(payload.syncStatus.retained.Shields_str.message, /404/);
  await assert.rejects(syncL10nToDir(directory, { slugs: ['Rings', 'Missing'], previousClasses: {}, requireComplete: true, source }), /没有可保留/);
  assert.deepEqual(await readFile(join(directory, MODS_FILE)), bytes);
});

test('base indexes read display names from both legacy name keys and updated metadata keys', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-engine-bases-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const bases = join(directory, 'PoE2', 'Data', 'Bases');
  await mkdir(bases, { recursive: true });
  await writeFile(join(bases, 'ring.lua'), [
    'itemBases["Metadata/Items/Rings/FourRing3"] = {',
    ' name = "Ruby Ring",', ' type = "Ring",', ' implicit = "+(20-30)% to Fire Resistance",', '}',
    'itemBases["Sapphire Ring"] = {', ' type = "Ring",', ' implicit = "+(20-30)% to Cold Resistance",', '}',
  ].join('\n'));
  const result = decodeDataFile('bases-index.json.gz', buildBasesIndex({ engineDir: directory }).bytes);
  assert.deepEqual(result.bases.map(base => base.n).sort(), ['Ruby Ring', 'Sapphire Ring']);
  const candidate = new Map(files);
  result.bases[0].n = 'Metadata/Items/Rings/FourRing3';
  candidate.set('bases-index.json.gz', gzipSync(JSON.stringify(result)));
  assert.ok(audit(candidate).errors.some(row => row.code === 'index-display-name'));
});

test('a signed but semantically corrupt release cannot replace the active generation', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-audit-updater-'));
  await activateL10nFiles(directory, files);
  const before = activeL10nDir(directory);
  const candidate = mutateLinks(links => { Object.values(links.links)[0].parts[0].ranges = [[-999, 999]]; });
  const manifest = decodeDataFile('l10n-manifest.json', files.get('l10n-manifest.json'));
  for (const [name, bytes] of candidate) if (manifest.companions[name]) manifest.companions[name] = { size: bytes.length, sha256: hashData(bytes) };
  const mirror = createServer((request, response) => {
    const name = request.url.slice(1);
    if (name === 'l10n-manifest.json') return response.end(JSON.stringify(signTestRelease(manifest)));
    if (L10N_FILES.includes(name) && candidate.has(name)) return response.end(candidate.get(name));
    response.writeHead(404).end();
  });
  await new Promise(resolve => mirror.listen(0, '127.0.0.1', resolve));
  const original = process.env.POE2_L10N_URL;
  process.env.POE2_L10N_URL = `http://127.0.0.1:${mirror.address().port}`;
  t.after(async () => {
    mirror.closeAllConnections();
    await new Promise(resolve => mirror.close(resolve));
    if (original == null) delete process.env.POE2_L10N_URL;
    else process.env.POE2_L10N_URL = original;
    await rm(directory, { recursive: true, force: true });
  });
  const job = startUpdateJob('l10n', { rootDir: root, baseRoot: root, dataDir: directory, releasePublicKey: testReleasePublicKey });
  const deadline = Date.now() + 15000;
  while (job.status === 'running' && Date.now() < deadline) await delay(30);
  assert.equal(job.status, 'error');
  assert.match(job.error, /数值范围/);
  assert.equal(activeL10nDir(directory), before);
});
