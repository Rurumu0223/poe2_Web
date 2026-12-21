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
import { auditL10nFiles, auditOfficialTradeStats, decodeDataFile } from '../data-audit.mjs';
import { affixLinkKey, applyReviewedTranslations, buildTradeAffixLinks, decodeReviewedMappings, hashData } from '../trade-affix-links.mjs';
import { activeL10nDir, activateL10nFiles, L10N_FILES, MODS_FILE, REVIEWED_MAPPINGS_FILE, TRADE_LINKS_FILE, TRADE_MAPPING_FILE } from '../l10n-store.mjs';
import { auditTradeRoundTrips, readAuditFiles } from '../scripts/audit-data.mjs';
import { mergeTriLingualPassives, syncL10nToDir } from '../scripts/sync-poe2db.mjs';
import { getLocalPackageVersions, startUpdateJob } from '../updater.mjs';
import { buildBasesIndex } from '../scripts/build-bases-index.mjs';
import { buildUniquesIndex } from '../scripts/build-uniques-index.mjs';
import { enrichItemAffixes, enumerateClassAffixes } from '../mod-affixes.mjs';
import { buildTradeDraftFromGem, buildTradeDraftFromItem, compileTradeLink, getSnapshotHydrationContext, getTradeUniqueTemplate, queryTradeBases, searchTradeUniques } from '../trade-search.mjs';
import { parseModifierLine } from '../modifier-ledger.mjs';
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

test('overlapping passive catalogs keep the most specific kind regardless of fetch completion order', () => {
  const notable = {
    kind: 'notable',
    us: new Map([['Shared_Node', 'Shared Node']]),
    tw: new Map(),
    cn: new Map([['Shared_Node', '共享节点']]),
  };
  const ascendancy = {
    kind: 'ascendancy',
    us: new Map([['Shared_Node', 'Shared Node']]),
    tw: new Map(),
    cn: new Map(),
  };

  assert.deepEqual(mergeTriLingualPassives([notable, ascendancy]), {
    'Shared Node': { s: 'Shared_Node', k: 'ascendancy', cn: '共享节点' },
  });
  assert.deepEqual(mergeTriLingualPassives([ascendancy, notable]), {
    'Shared Node': { s: 'Shared_Node', k: 'ascendancy', cn: '共享节点' },
  });
});

test('reviewed current IDs preserve historical PoB2 wording and use the latest jewel bounds', () => {
  const ctx = { baseRoot: root, dataDir: root };
  for (const [baseName, line, id, ceiling] of [
    ['Sapphire', 'Gain additional Stun Threshold equal to 10% of maximum Energy Shield', 'explicit.stat_3102607795', 12],
    ['Sapphire', 'Gain additional Ailment Threshold equal to 10% of maximum Energy Shield', 'explicit.stat_3248607513', 12],
    ['Emerald', '15% chance to Pierce an Enemy', 'explicit.stat_2321178454', 18],
  ]) {
    const item = { baseName, type: 'Jewel', rarity: 'RARE', raw: `Item Level: 85\nImplicits: 0\n${line}` };
    const enriched = enrichItemAffixes({ rootDir: root, dataDir: root }, item);
    const draft = buildTradeDraftFromItem({ ...item, ...enriched }, { ctx });
    assert.equal(draft.stats[0].statId, id);
    assert.equal(draft.stats[0].matchMethod, 'affix-id');
    assert.equal(draft.stats[0].tierLadder.maxRoll, ceiling);
    assert.equal(compileTradeLink(draft, ctx).queryPayload.query.stats[0].filters[0].id, id);
  }
});

test('jewel, radius, charm and cooldown rolls keep their scoped Trade2 IDs through import and search', () => {
  const ctx = { baseRoot: root, rootDir: root, dataDir: root };
  for (const [baseName, line, id, min] of [
    ['Sapphire', 'Recover 2% of maximum Mana on Kill', 'explicit.stat_1604736568', 2],
    ['Diamond', 'Recover 1% of maximum Mana on Kill', 'explicit.stat_1604736568', 1],
    ['Time-Lost Emerald', 'Small Passive Skills in Radius also grant 2% increased Accuracy Rating', 'explicit.stat_533892981', 2],
    ['Charms', '39% increased Duration', 'explicit.stat_2541588185', 39],
    ['Crossbows', '{suffix}Grenade Skills have +2 Cooldown Uses', 'explicit.stat_2250681686', 2],
    ['Crossbows', '{desecrated}{prefix}Grenade Skills have +1 Cooldown Uses', 'desecrated.stat_2250681686', 1],
    ['One Hand Maces', 'Warcries Empower 1 additional Attacks', 'explicit.stat_1434716233', null],
  ]) {
    const item = enrichItemAffixes(ctx, { baseName, rarity: 'RARE', raw: `Item Level: 85\nImplicits: 0\n${line}` });
    const draft = buildTradeDraftFromItem(item, { ctx, league: 'Standard' });
    const [row] = draft.stats;
    assert.equal(row.statId, id, line);
    assert.equal(row.matchMethod, 'affix-id', line);
    assert.equal(row.min, min, line);
    const [filter] = compileTradeLink(draft, ctx).queryPayload.query.stats[0].filters;
    assert.equal(filter.id, id, line);
    assert.equal(filter.value?.min ?? null, min, line);
  }
});

test('stable gem identities follow renamed official options and reused passive IDs stay distinct', () => {
  const links = decodeDataFile(TRADE_LINKS_FILE, files.get(TRADE_LINKS_FILE));
  const { gemsById } = getSnapshotHydrationContext({ baseRoot: root });
  for (const [id, name, option] of [
    ['SkillGemGalvanicShards', 'Shockburst Shards', '117'],
    ['SkillGemShockburstRounds', 'Galvanic Rounds', '41'],
    ['SkillGemMirageArcher', 'Projected Mirage', '213'],
  ]) {
    const gemId = 'Metadata/Items/Gems/' + id;
    const gem = gemsById.get(gemId);
    assert.equal(gem.name, name);
    assert.deepEqual(gem.tradeOptionIds, ['explicit.stat_448592698|' + option]);
    const draft = buildTradeDraftFromGem({ gemId, name: id }, { ctx: { baseRoot: root } });
    assert.equal(draft.gemName, name);
  }
  assert.equal(links.passives['44765'].name, 'Distracting Presence');
  assert.equal(links.passives['44765'].tradeOptionIds, undefined);
  assert.ok(links.passives['63579'].tradeOptionIds.includes('enchant.stat_2954116742|44765'));
});

test('PoB2 0.27 unique versions can coexist with selectable variants and legacy base tags', async t => {
  const engineDir = await mkdtemp(join(tmpdir(), 'poe2-unique-versions-'));
  t.after(() => rm(engineDir, { recursive: true, force: true }));
  const dir = join(engineDir, 'PoE2', 'Data', 'Uniques');
  await mkdir(dir, { recursive: true });
  const source = join(dir, 'mace.lua');
  const fixture = `[[
Seeing Stars
{version:1,2}Plated Mace
{version:3,4}Marching Mace
Version: Pre 0.1.1
Version: Pre 0.4.0
Version: Pre 1.0.0
Version: Current
Implicits: 1
{version:4}Current implicit
{version:1}Old damage
{version:3,4}{tags:cold}Current damage
]],[[
Version And Variant
Marching Mace
Version: Current
Version: Pre 0.4.0
Selected Version: 1
Selected Variant Group: 1=2
Variant: Fire
Variant: Cold
Implicits: 2
{version:2}Removed implicit
{version:1}Current implicit
{version:1}{variant:1}{group:1}Fire
{version:1}{variant:2}{group:1}Cold
{version:2}{variant:2}{group:1}Old Cold
]],[[
Old Format
{variant:1}Plated Mace
{variant:2}Marching Mace
Variant: Pre 0.1
Variant: Current
{variant:2}Legacy damage
]]`;
  await writeFile(source, fixture);
  const build = () => buildUniquesIndex({ engineDir, modsBytes: files.get(MODS_FILE),
    marketBytes: files.get(TRADE_MAPPING_FILE), reviewedBytes: files.get(REVIEWED_MAPPINGS_FILE) }).bytes;
  const index = decodeDataFile('uniques-index.json.gz', build());
  const item = name => index.uniques.find(row => row.n === name);
  for (const name of ['Seeing Stars', 'Version And Variant', 'Old Format']) assert.equal(item(name).b, 'Marching Mace');
  assert.deepEqual(item('Seeing Stars').exp.map(m => m.en), ['Current damage']);
  assert.deepEqual(item('Version And Variant').imp.map(m => m.en), ['Current implicit']);
  assert.deepEqual(item('Version And Variant').exp.map(m => m.en), ['Cold']);
  assert.deepEqual(item('Old Format').exp.map(m => m.en), ['Legacy damage']);
  await writeFile(source, fixture.replace('Marching Mace', 'Unexpected Mace'));
  assert.throws(build, /暗金底材已变化/);
});

test('unique review uses current mechanisms, signed rolls and variable slots without fixed constants', () => {
  const index = decodeDataFile('uniques-index.json.gz', files.get('uniques-index.json.gz'));
  const mods = name => index.uniques.find(item => item.n === name).exp;
  const recovery = mods('Igniferis').find(mod => mod.statId === 'explicit.stat_2262081212');
  assert.equal(recovery.min, null);
  assert.equal(recovery.max, null);
  assert.equal(recovery.fixed, true);
  assert.match(recovery.en, /Recover 4 Life for every 0\.5/);
  assert.ok(!mods('Igniferis').some(mod => mod.statId === 'explicit.stat_175767143'));
  assert.ok(mods("Atsak's Sight").some(mod => mod.statId === 'explicit.stat_2540310085' && mod.en === 'Ambushing Hits inflict Poison'));
  const ignite = mods('Blackflame').find(mod => /reduced Ignite Duration/.test(mod.en));
  assert.equal(ignite.min, -75);
  assert.equal(ignite.max, -60);
  assert.ok(mods('Splinter of Lorrata').some(mod => /Necrotic/.test(mod.en)));
  assert.ok(mods('Dreadfist').some(mod => mod.statId === 'explicit.stat_3571024603'));
});

test('official item identities migrate only the matching unique and preserve bow bases and old snapshots', () => {
  const ctx = { baseRoot: root, dataDir: root };
  const catalog = decodeReviewedMappings(files.get(REVIEWED_MAPPINGS_FILE)).itemCatalog;
  for (const { name, base, cat } of Object.values(catalog.uniques)) {
    const template = getTradeUniqueTemplate(ctx, { name });
    assert.equal(template.baseName, base, name);
    const compiled = compileTradeLink({ isUnique: true, uniqueName: name, baseName: base, category: cat, stats: [] }, ctx);
    assert.equal(compiled.ready, true, name);
    assert.equal(compiled.queryPayload.query.name, name);
    assert.equal(compiled.queryPayload.query.type, base);
  }
  for (const [query, name, base] of [['裂風', 'Windripper', 'Greatbow'], ['囚籠猛獸', 'Caged Mammoth', 'Titan Mitts'],
    ['妄想症', 'Megalomaniac', 'Diamond'], ['智行之手', 'Hand of Wisdom and Action', 'Spiral Wraps']]) {
    const first = searchTradeUniques(ctx, { query }).items[0];
    assert.equal(first.name, name);
    assert.equal(first.baseName, base);
  }
  assert.equal(getTradeUniqueTemplate(ctx, { name: 'Echo of Kalandra' }), null);
  const bows = queryTradeBases(ctx, { category: 'weapon.bow' }).items;
  const great = bows.find(b => b.name === 'Greatbow');
  const limb = bows.find(b => b.name === 'Double Limb Bow');
  assert.deepEqual([great.names.tw, great.names.cn, great.lvl, great.requirements], ['雙肢弓', '巨弓', 58, { str: 66, dex: 66 }]);
  assert.deepEqual([limb.names.tw, limb.names.cn, limb.lvl, limb.requirements], ['巨弓', '双臂弓', 54, { dex: 96 }]);
  assert.match(limb.imp, /Repeatable Attacks/);
  assert.match(great.imp, /Projectile Range/);
  const input = { rarity: 'UNIQUE', title: 'Windripper', baseName: 'Double Limb Bow', type: 'Bow',
    affixes: { implicits: [{ lines: ['Repeatable Attacks have 22% chance to Repeat an additional time'] }] } };
  const draft = buildTradeDraftFromItem(input, { ctx });
  assert.equal(draft.baseName, 'Greatbow');
  assert.equal(draft.stats.length, 0);
  assert.equal(input.baseName, 'Double Limb Bow');
  const historical = { ...draft, baseName: input.baseName };
  assert.equal(compileTradeLink(historical, ctx).queryPayload.query.type, 'Greatbow');
  assert.equal(historical.baseName, 'Double Limb Bow');
  const rare = buildTradeDraftFromItem({ ...input, rarity: 'RARE', affixes: {} }, { ctx });
  assert.equal(compileTradeLink(rare, ctx).queryPayload.query.type, 'Double Limb Bow');
});

test('catalog overrides require patch, slug and English identity and fail audit on index drift', () => {
  const reviewed = decodeReviewedMappings(files.get(REVIEWED_MAPPINGS_FILE));
  const entry = reviewed.itemCatalog.uniques.Windripper;
  const source = { patch: reviewed.itemCatalog.patch, classes: {}, items: { Windripper: { en: { name: entry.name, base: entry.base } } } };
  assert.equal(applyReviewedTranslations(source, reviewed).items.Windripper.cn.name, '裂风');
  assert.equal(applyReviewedTranslations({ ...source, patch: 'later' }, reviewed).items.Windripper.cn, undefined);
  source.items.Windripper.en.base = 'Other';
  assert.equal(applyReviewedTranslations(source, reviewed).items.Windripper.cn, undefined);
  const bad = new Map(files);
  const idx = decodeDataFile('uniques-index.json.gz', files.get('uniques-index.json.gz'));
  idx.uniques.find(item => item.n === 'Windripper').b = 'Double Limb Bow';
  bad.set('uniques-index.json.gz', gzipSync(JSON.stringify(idx)));
  assert.ok(audit(bad).errors.some(error => error.code === 'item-catalog-unique'));
});

test('reduced Readied penalty on desecrated swords stays out of positive Trade2 searches', () => {
  const mods = decodeDataFile(MODS_FILE, files.get(MODS_FILE));
  const { links } = decodeDataFile(TRADE_LINKS_FILE, files.get(TRADE_LINKS_FILE));
  for (const slug of ['One_Hand_Swords', 'Two_Hand_Swords']) {
    const record = mods.classes[slug].desecrated.find(row => row.f.includes('ReadyStanceMovementPenalty'));
    const key = affixLinkKey('desecrated', record);
    assert.match(record.cn, /降低/);
    assert.equal(links[key], undefined);
    const affix = { affixLinkKey: key, tagKeys: ['desecrated'], lines: ['20% reduced Movement Speed Penalty while Readied'] };
    const draft = buildTradeDraftFromItem({ rarity: 'RARE', slug, affixes: { suffixes: [affix] } }, { ctx: { baseRoot: root } });
    assert.equal(draft.stats[0].enabled, false);
    assert.equal(draft.stats[0].statId, null);
  }
});

test('more spell damage keeps the correct official ID for each weapon and stays separate from increased damage', () => {
  const pool = enumerateClassAffixes({ rootDir: root }, { slug: 'Wands', pools: ['normal'], itemLevel: 82 });
  const more = pool.affixes.find(row => row.families.includes('WeaponCasterDamagePrefix') && row.ilvlReq === 80);
  assert.match(more.lines[0], /more Spell Damage/);
  assert.notEqual(parseModifierLine('57% more Spell Damage').rowKey, parseModifierLine('57% increased Spell Damage').rowKey);
  assert.deepEqual(more.tradeStatIds, ['explicit.stat_586295982']);
  for (const [slug, expected] of [['Staves', 'explicit.stat_2886964002'], ['Foci', 'explicit.stat_3217704906']]) {
    const options = enumerateClassAffixes({ rootDir: root }, { slug, pools: ['normal'], itemLevel: 82 }).affixes
      .filter(row => row.families.includes('WeaponCasterDamagePrefix') && row.lines.length === 1 && /more Spell Damage/.test(row.lines[0]));
    assert.ok(options.length > 0);
    for (const row of options) assert.deepEqual(row.tradeStatIds, [expected]);
  }
});

test('publication verifies consumed IDs against current official definitions without remapping changed semantics', () => {
  const market = decodeDataFile(TRADE_MAPPING_FILE, files.get(TRADE_MAPPING_FILE));
  const official = new Map(market.stats.map(stat => [stat.id, { id: stat.id, domain: stat.d, text: stat.en }]));
  assert.equal(auditOfficialTradeStats(files, official).ok, true);
  const legacyId = 'explicit.stat_264262054|9';
  const legacy = official.get(legacyId);
  official.set(legacyId, { ...legacy, text: 'Legacy of Gold' });
  assert.ok(auditOfficialTradeStats(files, official).errors.some(row => row.code === 'official-definition' && row.location === legacyId));
  official.set(legacyId, legacy);
  const id = Object.values(decodeDataFile(TRADE_LINKS_FILE, files.get(TRADE_LINKS_FILE)).links)[0].parts[0].id;
  const original = official.get(id);
  official.set(id, { ...original, text: original.text.toUpperCase().replace(/ /g, '  ') });
  assert.equal(auditOfficialTradeStats(files, official).ok, true);
  official.set(id, { ...original, text: 'Another official variant', variants: [original] });
  assert.equal(auditOfficialTradeStats(files, official).ok, true);
  official.set(id, { ...original, text: 'A changed gameplay condition' });
  assert.ok(auditOfficialTradeStats(files, official).errors.some(row => row.code === 'official-definition' && row.location === id));
  official.delete(id);
  assert.ok(auditOfficialTradeStats(files, official).errors.some(row => row.code === 'official-removed' && row.location === id));
  assert.ok(auditOfficialTradeStats(files, new Map()).errors.some(row => row.code === 'official-unavailable'));
});

test('reviewed identities override engine matching and source changes require review', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-reviewed-engine-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const engineData = join(directory, 'PoE2', 'Data');
  await mkdir(engineData, { recursive: true });
  await writeFile(join(engineData, 'ModItem.lua'), [
    'return {',
    '["FireResist1"] = { type = "Suffix", affix = "of Fire", "+(6-10)% to Fire Resistance", statOrder = {}, level = 1, group = "FireResistance", tradeHashes = { [3372524247] = { "+(6-10)% to Fire Resistance" }, } },',
    '["LocalAddedPhysicalDamage1"] = { type = "Prefix", affix = "Glinting", "Adds (1-2) to (4-5) Physical Damage", statOrder = {}, level = 1, group = "LocalPhysicalDamage", tradeHashes = { [1940865751] = { "Adds (1-2) to (4-5) Physical Damage" }, } },',
    '}',
  ].join('\n'));
  const rebuilt = await buildTradeAffixLinks({ modsBytes: files.get(MODS_FILE), marketBytes: files.get(TRADE_MAPPING_FILE), reviewedBytes: files.get(REVIEWED_MAPPINGS_FILE), engineDir: directory, baseRoot: root });
  const reviewed = decodeReviewedMappings(files.get(REVIEWED_MAPPINGS_FILE));
  const currentMods = decodeDataFile(MODS_FILE, files.get(MODS_FILE));
  const currentKeys = new Set(Object.values(currentMods.classes).flatMap(pools => Object.entries(pools).flatMap(([pool, rows]) => rows.map(row => affixLinkKey(pool, row)))));
  for (const [key, decision] of Object.entries(reviewed.affixes)) {
    if (currentKeys.has(key)) assert.deepEqual(rebuilt.payload.links[key] ?? null, decision.link);
  }
  const key = Object.keys(reviewed.affixes)[0];
  const tampered = mutateLinks(data => { delete data.links[key]; });
  assert.ok(audit(tampered).errors.some(row => row.code === 'reviewed-link'));
  reviewed.affixes[key].translations = { cn: '经核验的中文点伤' };
  const mods = decodeDataFile(MODS_FILE, files.get(MODS_FILE));
  const translated = applyReviewedTranslations(mods, reviewed);
  assert.equal(translated.classes.Claws.normal.find(row => affixLinkKey('normal', row) === key).cn, '经核验的中文点伤');
  assert.notEqual(mods.classes.Claws.normal.find(row => affixLinkKey('normal', row) === key).cn, '经核验的中文点伤');
  const changed = translated.classes.Claws.normal.find(row => affixLinkKey('normal', row) === key);
  changed.f = ['LocalPhysicalDamage'];
  const pending = await buildTradeAffixLinks({ modsBytes: gzipSync(JSON.stringify(translated)), marketBytes: files.get(TRADE_MAPPING_FILE), reviewedBytes: files.get(REVIEWED_MAPPINGS_FILE), engineDir: directory, baseRoot: root });
  assert.equal(pending.payload.links[affixLinkKey('normal', changed)], undefined);
});

test('a reviewed release replaces a newer local snapshot and survives a different local engine', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-reviewed-release-'));
  const candidate = new Map(files);
  const reviewed = decodeReviewedMappings(files.get(REVIEWED_MAPPINGS_FILE));
  reviewed.revision++;
  candidate.set(REVIEWED_MAPPINGS_FILE, Buffer.from(JSON.stringify(reviewed)));
  const links = decodeDataFile(TRADE_LINKS_FILE, files.get(TRADE_LINKS_FILE));
  links.sources.reviewed = { revision: reviewed.revision, sha256: hashData(candidate.get(REVIEWED_MAPPINGS_FILE)) };
  links.sources.engine.sha256 = 'f'.repeat(64);
  candidate.set(TRADE_LINKS_FILE, gzipSync(JSON.stringify(links)));
  const manifest = decodeDataFile('l10n-manifest.json', files.get('l10n-manifest.json'));
  manifest.dataRevision = reviewed.revision;
  for (const [name, bytes] of candidate) if (manifest.companions[name]) manifest.companions[name] = { size: bytes.length, sha256: hashData(bytes) };
  const local = new Map(files);
  const localMods = decodeDataFile(MODS_FILE, files.get(MODS_FILE));
  localMods.updatedAt = '2099-01-01T00:00:00Z';
  local.set(MODS_FILE, gzipSync(JSON.stringify(localMods)));
  local.set('l10n-manifest.json', Buffer.from(JSON.stringify({ ...manifest, dataRevision: reviewed.revision - 1, updatedAt: localMods.updatedAt, sha256: hashData(local.get(MODS_FILE)) })));
  await activateL10nFiles(directory, local);
  await writeFile(join(directory, '.l10n-cache', 'overrides.json'), JSON.stringify({ updatedAt: localMods.updatedAt, classes: { Claws: {} } }));
  const engineDir = join(directory, 'engine');
  await mkdir(join(engineDir, 'PoE2', 'Data'), { recursive: true });
  await writeFile(join(engineDir, 'PoE2', 'Data', 'ModItem.lua'), 'return {}');
  const mirror = createServer((request, response) => {
    const name = request.url.slice(1);
    if (name === 'l10n-manifest.json') return response.end(JSON.stringify(signTestRelease(manifest)));
    if (candidate.has(name)) return response.end(candidate.get(name));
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
  const ctx = { rootDir: root, baseRoot: root, dataDir: directory, engineDir, releasePublicKey: testReleasePublicKey };
  const job = startUpdateJob('l10n', ctx);
  const deadline = Date.now() + 15000;
  while (job.status === 'running' && Date.now() < deadline) await delay(30);
  assert.equal(job.status, 'done', job.error);
  assert.deepEqual(await readFile(join(activeL10nDir(directory), TRADE_LINKS_FILE)), candidate.get(TRADE_LINKS_FILE));
  assert.equal(getLocalPackageVersions(ctx).l10n.dataRevision, reviewed.revision);
  await assert.rejects(readFile(join(directory, '.l10n-cache', 'overrides.json')), { code: 'ENOENT' });
});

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
    const reviewed = decodeReviewedMappings(files.get(REVIEWED_MAPPINGS_FILE));
    const key = Object.keys(links.links).find(key => !reviewed.affixes[key]);
    assert.ok(key);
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

test('base indexes preserve display names and requirements while reading older records', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'poe2-engine-bases-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const bases = join(directory, 'PoE2', 'Data', 'Bases');
  await mkdir(bases, { recursive: true });
  await writeFile(join(bases, 'ring.lua'), [
    'itemBases["Metadata/Items/Rings/FourRing3"] = {',
    ' name = "Ruby Ring",', ' type = "Ring",', ' req = { level = 20, str = 24, int = 18 },',
    ' implicit = "+(20-30)% to Fire Resistance",', '}',
    'itemBases["Sapphire Ring"] = {', ' type = "Ring",', ' req = {},', ' implicit = "+(20-30)% to Cold Resistance",', '}',
    'itemBases["Topaz Ring"] = {', ' type = "Ring",', '}',
  ].join('\n'));
  const result = decodeDataFile('bases-index.json.gz', buildBasesIndex({ engineDir: directory }).bytes);
  assert.deepEqual(result.bases.map(base => base.n).sort(), ['Ruby Ring', 'Sapphire Ring', 'Topaz Ring']);
  const l10n = join(directory, 'l10n');
  await mkdir(l10n);
  await writeFile(join(l10n, 'bases-index.json.gz'), gzipSync(JSON.stringify(result)));
  const tradeBases = queryTradeBases({ baseRoot: directory }, { category: 'accessory.ring' }).items;
  const byName = Object.fromEntries(tradeBases.map(base => [base.name, base]));
  assert.equal(byName['Ruby Ring'].lvl, 20);
  assert.deepEqual(byName['Ruby Ring'].requirements, { str: 24, int: 18 });
  assert.deepEqual(byName['Sapphire Ring'].requirements, {});
  assert.equal(byName['Topaz Ring'].requirements, null);
  const candidate = new Map(files);
  result.bases[0].n = 'Metadata/Items/Rings/FourRing3';
  result.bases[0].req = { str: -1 };
  candidate.set('bases-index.json.gz', gzipSync(JSON.stringify(result)));
  const resultAudit = audit(candidate);
  assert.ok(resultAudit.errors.some(row => row.code === 'index-display-name'));
  assert.ok(resultAudit.errors.some(row => row.code === 'base-requirements'));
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
