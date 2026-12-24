import { signTestRelease, testReleasePublicKey } from './fixtures/release-signing.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { activeL10nDir, activateL10nFiles, compareL10nPatches, l10nFileCandidates, L10N_FILES, MODS_FILE } from '../l10n-store.mjs';
import { enrichItemAffixes } from '../mod-affixes.mjs';
import { mergeItemLanguages, mergePreviousSlugRecords, mergeSlugLanguages, poe2dbAffixPage } from '../scripts/sync-poe2db.mjs';
import { affixLinkKey, getVerifiedTradeAffixLinks, readTradeAffixInputs } from '../trade-affix-links.mjs';
import { buildTradeDraftFromItem, compileTradeLink, getTradeUniqueTemplate, inferTradeCategory, searchTradeStats } from '../trade-search.mjs';
import { startUpdateJob } from '../updater.mjs';

const baseRoot = fileURLToPath(new URL('..', import.meta.url));
const dataDir = join(baseRoot, 'tests', 'isolated-data');
const ctx = { baseRoot, dataDir };
const fireId = 'explicit.stat_3372524247';
const mods = JSON.parse(gunzipSync(readFileSync(join(baseRoot, 'l10n', 'poe2db-mods.json.gz'))));

test('patch priority keeps lettered hotfixes newer than their base version', () => {
  assert.ok(compareL10nPatches('v1.0.1b', '1.0.1') > 0);
  assert.ok(compareL10nPatches('1.0.1b', '1.0.1a') > 0);
  assert.ok(compareL10nPatches('1.0.1b', '1.0.2') < 0);
  assert.equal(compareL10nPatches(null, '1.0.1b'), null);
});

test('PoE2DB locale records use shared IDs after reordering and reject ambiguous positional fallback', () => {
  const row = (name, str, hover) => ({ Name: name, str, hover, ModGenerationTypeID: 2, Level: 1, ModFamilyList: ['same-family'] });
  const en = [row('Fire', '+10% Fire', 'id-fire'), row('Cold', '+10% Cold', 'id-cold'), row('Unknown A', '+5% A'), row('Unknown B', '+5% B')];
  const cn = [row('冰', '+10% 冰冷', 'id-cold'), row('火', '+10% 火焰', 'id-fire'), row('甲', '+5% 甲'), row('乙', '+5% 乙')];
  const { normal } = mergeSlugLanguages({ normal: en }, {}, { normal: cn });
  assert.equal(normal[0].cnName, '火');
  assert.equal(normal[0].localeMatch.cn, 'id');
  assert.equal(normal[1].cnName, '冰');
  assert.ok(!normal[2].cn && !normal[3].cn);
});

test('descending displayed ranges normalize without losing a stable affix identity', () => {
  const row = (str, hover) => ({ Name: 'of the Brute', str, hover, ModGenerationTypeID: 2,
    Level: 3, ModFamilyList: ['Strength'], DropChance: 800 });
  const old = mergeSlugLanguages({ normal: [row('+(8-10)% to Strength', '?s=old')] }, {},
    { normal: [row('+(8-10)% 力量', '?s=old')] }).normal;
  const cdn = 'https://cdn.poe2db.tw/cache2/us/mod/a';
  const fresh = mergeSlugLanguages({ normal: [row('+(10-8)% to Strength', cdn)] }, {},
    { normal: [row('+(10-8)% 力量', cdn)] }).normal;
  const moved = mergeSlugLanguages({ normal: [row('+(10-8)% to Strength', '?s=new')] }, {}, {});
  mergePreviousSlugRecords(moved, { normal: old });
  assert.equal(moved.normal[0].h, '?s=new');
  assert.equal(moved.normal[0].cn, undefined);

  assert.equal(fresh[0].en, '+(8-10)% to Strength');
  assert.equal(fresh[0].cn, '+(8-10)% 力量');
  mergePreviousSlugRecords({ normal: fresh }, { normal: old });
  assert.equal(fresh[0].h, '?s=old');
  assert.equal(affixLinkKey('normal', fresh[0]), affixLinkKey('normal', old[0]));

  const changed = mergeSlugLanguages({ normal: [row('+(20-8)% to Strength', '?s=changed')] }, {},
    { normal: [row('+(20-8)% 力量', '?s=changed')] }).normal;
  mergePreviousSlugRecords({ normal: changed }, { normal: old });
  assert.equal(changed[0].h, '?s=changed');
  assert.notEqual(affixLinkKey('normal', changed[0]), affixLinkKey('normal', old[0]));
});

test('PoE2DB shield pages retain trusted identities and match locale-specific cache URLs conservatively', () => {
  const row = (name, str, hover, family = 'Life') => ({ Name: name, str, hover, ModGenerationTypeID: 1, Level: 1, ModFamilyList: [family], DropChance: 1 });
  const english = [row('Hale', '+(10-19) to Life', 'https://cdn.poe2db.tw/cache2/us/mod/a')];
  const chinese = [row('健壮', '+(10-19) 生命', 'https://cdn.poe2db.tw/cache2/cn/mod/b')];
  const pools = mergeSlugLanguages({ normal: english }, {}, { normal: chinese });
  assert.equal(pools.normal[0].cn, '+(10-19) 生命');
  assert.equal(pools.normal[0].localeMatch.cn, 'signature');
  const previous = { normal: [{ ...pools.normal[0], h: '?s=stable', w: 1000 }] };
  mergePreviousSlugRecords(pools, previous);
  assert.equal(pools.normal[0].h, '?s=stable');
  assert.equal(pools.normal[0].w, 1);
  assert.equal(poe2dbAffixPage('Shields_str'), 'Tower_Shields');
  assert.equal(poe2dbAffixPage('Shields_str_dex'), 'Targes');
  assert.equal(poe2dbAffixPage('Shields_str_int'), 'Crest_Shields');

  const disappearedPool = { normal: [...english] };
  mergePreviousSlugRecords(disappearedPool, { normal: [...english], socketable: [{ en: 'Socketable', g: 1, l: 1, f: [], n: 'Socketable', h: '?s=socketable' }] });
  assert.equal(disappearedPool.socketable[0].en, 'Socketable');

  const ambiguous = mergeSlugLanguages({ normal: [...english, row('Other', '+(10-19) to Energy', 'https://cdn.poe2db.tw/cache2/us/mod/c')] }, {}, { normal: chinese });
  assert.equal(ambiguous.normal[0].cn, undefined);
  const changed = mergeSlugLanguages({ normal: [row('Hale', '+(20-29) to Life', english[0].hover)] }, {}, {});
  mergePreviousSlugRecords(changed, previous);
  assert.equal(changed.normal[0].h, english[0].hover);
});

test('shield bases use their attribute pool and preserve the official shield and buckler categories', () => {
  const cases = [
    ['Vaal Tower Shield', 'Shields_str', 'armour.shield'],
    ['Golden Targe', 'Shields_str_dex', 'armour.shield'],
    ['Vaal Crest Shield', 'Shields_str_int', 'armour.shield'],
    ['Pearl Buckler', 'Bucklers', 'armour.buckler'],
  ];
  for (const [baseName, slug, category] of cases) {
    const item = enrichItemAffixes({ rootDir: baseRoot, dataDir }, {
      type: 'Shield', baseName, rarity: 'RARE', raw: 'Item Level: 82\nImplicits: 0\n+180 to maximum Life',
    });
    assert.equal(item.affixData.slug, slug);
    assert.equal(inferTradeCategory(item), category);
    const affix = item.affixData.groups.prefixes[0];
    assert.equal(affix.rangeText, '180–199');
    const draft = buildTradeDraftFromItem(item, { ctx, league: 'Standard' });
    assert.equal(draft.stats[0].statId, 'explicit.stat_3299347043');
    assert.equal(draft.stats[0].min, 180);
  }
  assert.equal(inferTradeCategory({ slug: 'Targes' }), 'armour.shield');
});

test('PoE2DB item names and their base type names follow the same item slug', () => {
  const anchor = (locale, title, base) => `<a class="UniqueItem" href="/${locale}/Icefang_Orbit"><span class="uniqueName">${title}</span> <span class="uniqueTypeLine">${base}</span></a>`;
  const items = mergeItemLanguages(anchor('us', 'Icefang Orbit', 'Iron Ring'), anchor('tw', '冰風軌跡', '鍛鐵戒指'), anchor('cn', '冰牙指环', '锻铁戒指'));
  assert.deepEqual(items.Icefang_Orbit.cn, { name: '冰牙指环', base: '锻铁戒指' });
  const detail = getTradeUniqueTemplate(ctx, { name: 'Icefang_Orbit' });
  assert.equal(detail.names.cn, '冰牙指环');
  assert.equal(detail.baseName, 'Iron Ring');
});

test('a compiled affix identity carries through imported equipment, localized search and the official query', () => {
  const item = { type: 'Ring', rarity: 'RARE', baseName: 'Iron Ring', raw: 'Item Level: 82\nImplicits: 0\n+40% to Fire Resistance' };
  const enriched = enrichItemAffixes({ rootDir: baseRoot, dataDir }, item);
  assert.ok(enriched.affixData.groups.suffixes[0].affixLinkKey);
  const draft = buildTradeDraftFromItem({ ...item, ...enriched }, { ctx, league: 'Standard' });
  const row = draft.stats[0];
  assert.equal(row.matchMethod, 'affix-id');
  assert.equal(row.statId, fireId);
  assert.equal(row.min, 40);
  assert.deepEqual(compileTradeLink(draft, ctx).queryPayload.query.stats[0].filters, [{ id: fireId, value: { min: 40 } }]);
  const { items } = searchTradeStats(ctx, { query: '幼龙之', category: 'accessory.ring' });
  assert.ok(items.some(stat => stat.id === fireId && stat.tierLadder.maxRoll === 45));
});

test('a linked hybrid uses separate official IDs with their own bounds and does not match another domain', () => {
  const record = mods.classes.One_Hand_Swords.normal.find(item => item.en === '(15-19)% increased Physical Damage\n+(16-20) to Accuracy Rating');
  const key = affixLinkKey('normal', record);
  const affix = { affixType: 'prefix', affixLinkKey: key, lines: ['17% increased Physical Damage', '+19 to Accuracy Rating'] };
  const item = { rarity: 'RARE', type: 'One Handed Sword', affixes: { prefixes: [affix] } };
  const { stats } = buildTradeDraftFromItem(item, { ctx });
  assert.deepEqual(stats.map(row => [row.statId, row.min, row.matchMethod]), [
    ['explicit.stat_1509134228', 17, 'affix-id'], ['explicit.stat_691932474', 19, 'affix-id'],
  ]);
  assert.equal(stats[0].hybridGroupId, stats[1].hybridGroupId);
  const fractured = { ...item, affixes: { prefixes: [{ ...affix, tagKeys: ['fractured'] }] } };
  assert.ok(buildTradeDraftFromItem(fractured, { ctx }).stats.every(row => row.matchMethod !== 'affix-id'));
});

test('the updater retains the active pack when a declared companion is unavailable', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-affix-test-'));
  const folder = join(baseRoot, 'l10n');
  const manifest = JSON.parse(readFileSync(join(folder, 'l10n-manifest.json')));
  const files = new Set([manifest.file, ...Object.keys(manifest.companions)]);
  const mirror = createServer((request, response) => {
    const name = request.url.slice(1);
    if (name === 'l10n-manifest.json') return response.end(JSON.stringify(signTestRelease(manifest)));
    if (name === 'trade-affix-links.json.gz' || !files.has(name)) {
      response.statusCode = 404;
      return response.end();
    }
    response.end(readFileSync(join(folder, name)));
  });
  await new Promise(resolve => mirror.listen(0, '127.0.0.1', resolve));
  const original = process.env.POE2_L10N_URL;
  process.env.POE2_L10N_URL = `http://127.0.0.1:${mirror.address().port}`;
  t.after(async () => {
    mirror.closeAllConnections();
    await new Promise(resolve => mirror.close(resolve));
    if (original === undefined) delete process.env.POE2_L10N_URL;
    else process.env.POE2_L10N_URL = original;
    const cache = join(directory, '.l10n-cache');
    if (existsSync(cache)) {
      for (const file of await readdir(cache)) await unlink(join(cache, file));
      await rmdir(cache);
    }
    await rmdir(directory);
  });
  const job = startUpdateJob('l10n', { releasePublicKey: testReleasePublicKey, rootDir: baseRoot, baseRoot, dataDir: directory });
  for (let i = 0; i < 100 && !['done', 'error'].includes(job.status); i++) await delay(30);
  assert.equal(job.status, 'error');
  assert.match(job.error, /trade-affix-links\.json\.gz/);
  assert.equal(existsSync(join(directory, '.l10n-cache', 'active.json')), false);
  assert.equal(activeL10nDir(directory), join(directory, '.l10n-cache'));
});

test('a newer builtin l10n bundle supersedes a stale legacy .l10n-cache without breaking verified links', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-stale-cache-'));
  const cacheDir = join(directory, '.l10n-cache');
  t.after(() => rm(directory, { recursive: true, force: true }));

  await mkdir(cacheDir, { recursive: true });
  const builtinManifest = JSON.parse(readFileSync(join(baseRoot, 'l10n', 'l10n-manifest.json'), 'utf8'));
  const olderManifest = { ...builtinManifest, updatedAt: '2025-01-01T00:00:00.000Z', sha256: '0'.repeat(64) };
  await writeFile(join(cacheDir, 'l10n-manifest.json'), JSON.stringify(olderManifest));
  await writeFile(join(cacheDir, MODS_FILE), readFileSync(join(baseRoot, 'l10n', MODS_FILE)).subarray(0, 64));

  const staleCtx = { baseRoot, dataDir: directory };
  assert.equal(l10nFileCandidates(baseRoot, directory, MODS_FILE)[0][1], 'builtin');
  const inputs = readTradeAffixInputs(staleCtx);
  assert.equal(inputs.mods.source, 'builtin');
  assert.ok(getVerifiedTradeAffixLinks(staleCtx, inputs.market.sha256));
  const { items } = searchTradeStats(staleCtx, { query: '幼龙之', category: 'accessory.ring' });
  assert.ok(items.some(stat => stat.id === fireId));

  // Once a newer generation cache is activated, cache must take precedence again
  const newerManifest = { ...builtinManifest, updatedAt: '2099-01-01T00:00:00.000Z' };
  const files = new Map();
  for (const name of L10N_FILES) {
    files.set(name, name === 'l10n-manifest.json'
      ? Buffer.from(JSON.stringify(newerManifest))
      : readFileSync(join(baseRoot, 'l10n', name)));
  }
  await activateL10nFiles(directory, files);
  assert.equal(l10nFileCandidates(baseRoot, directory, MODS_FILE)[0][1], 'cache');
  const freshInputs = readTradeAffixInputs(staleCtx);
  assert.equal(freshInputs.mods.source, 'cache');
  assert.ok(getVerifiedTradeAffixLinks(staleCtx, freshInputs.market.sha256));
});
