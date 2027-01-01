import assert from 'node:assert/strict';
import { mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  buildTradeDraftFromItem, compileTradeBatch, compileTradeLink, evaluateTradeStats,
  getTradeMeta, getTradeUniqueTemplate, queryTradeBases, searchTradeStats,
} from '../trade-search.mjs';
import { enrichItemAffixes } from '../mod-affixes.mjs';
import { buildAddedDamageSumSpec, resolveTierForMinValue, summarizeAddedDamage } from '../dist/trade-stat-groups.js';
import { listTradeWishlist, upsertTradeWishlistItem } from '../trade-wishlist.mjs';

const ctx = { baseRoot: fileURLToPath(new URL('..', import.meta.url)) };
const spec = { realm: 'intl', league: 'Standard', category: 'weapon.twosword', stats: [] };
const staff = { ...spec, category: 'weapon.staff', baseName: 'Paralysing Staff', limitBaseType: true };

test('granted skills follow the locked base or category, independently of prefix and suffix filters', async () => {
  const { grantedSkills } = await getTradeMeta(ctx);
  const { byCategory, byBase } = grantedSkills;
  assert.ok(byCategory['weapon.staff'].length > 1);
  assert.deepEqual(byBase['Paralysing Staff'].map(s => [s.id, s.min, s.max]), [['skill.enervating_nova', 1, 20]]);
  assert.deepEqual(byBase['Chiming Staff'].map(s => s.id), ['skill.sigil_of_power']);
  assert.ok(byBase['Portent Amulet'].length > 1);
  assert.equal(byBase['Portent Amulet'].some(s => s.id.startsWith('skill.blink')), false);
  assert.equal(byBase['Dark Staff'], undefined);
  const filters = { statCategory: 'granted_skill', availableOnly: true, includeAffixes: true };
  for (const affixType of ['', 'prefix', 'suffix']) {
    const found = searchTradeStats(ctx, { ...staff, ...filters, affixType });
    assert.deepEqual(found.options.map(s => s.id), ['skill.enervating_nova']);
    assert.deepEqual(found.options[0].categoryIds, ['granted_skill']);
    assert.equal(found.options[0].tierLadder.tiers.length, 0);
    assert.equal(found.categories.find(c => c.id === 'granted_skill').availableCount, 1);
  }
  const bySlot = searchTradeStats(ctx, { ...staff, ...filters, limitBaseType: false });
  assert.deepEqual(new Set(bySlot.options.map(s => s.id)), new Set(byCategory['weapon.staff'].map(s => s.id)));
  const other = searchTradeStats(ctx, { ...staff, ...filters, baseName: 'Chiming Staff' });
  assert.deepEqual(other.options.map(s => s.id), ['skill.sigil_of_power']);
  assert.equal(searchTradeStats(ctx, { ...staff, ...filters, baseName: 'Dark Staff' }).total, 0);
  assert.equal(searchTradeStats(ctx, { ...staff, query: 'Enervating Nova', statCategory: 'level' }).total, 0);
  assert.ok(searchTradeStats(ctx, { statCategory: 'granted_skill' }).total > bySlot.total);
});

test('granted skills support multilingual search, including reverse lookup of their bases', () => {
  const category = 'weapon.wand';
  for (const query of ['电光领域', '電光領域', '電光领域', 'Galvanic Field']) {
    const found = searchTradeStats(ctx, { category, query, statCategory: 'granted_skill', availableOnly: true });
    assert.equal(found.total, 1);
    assert.match(found.options[0].texts.en, /Galvanic Field/);
    const { items } = queryTradeBases(ctx, { category, query });
    assert.equal(items.length, 1);
    assert.match(items[0].imp, /Galvanic Field/);
  }
  for (const query of ['装备自带技能等级', '裝備附帶技能等級', 'granted skills']) {
    assert.equal(searchTradeStats(ctx, { ...staff, query, availableOnly: true }).options[0].id, 'skill.enervating_nova');
  }
  const unique = getTradeUniqueTemplate(ctx, { name: 'Ashcaller' });
  const granted = unique.stats.filter(row => row.group === 'skill');
  assert.ok(granted.length > 0 && granted.every(row => !row.enabled && row.tierLadder.available));
  const matching = searchTradeStats(ctx, { isUnique: true, uniqueName: 'Ashcaller', statCategory: 'granted_skill', availableOnly: true });
  assert.deepEqual(new Set(matching.options.map(row => row.id)), new Set(granted.map(row => row.statId)));
});

test('the native skill level survives relaxation and wishlist reload separately from the +spell levels affix', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'poe2-grants-'));
  t.after(async () => { await unlink(join(dataDir, '.trade-wishlist.json')); await rmdir(dataDir); });
  const localCtx = { ...ctx, dataDir };
  const item = { baseName: staff.baseName, type: 'Staff', rarity: 'RARE',
    raw: 'Item Level: 82\nImplicits: 1\nGrants Skill: Level 17 Enervating Nova\n+3 to Level of all Spell Skills' };
  const draft = buildTradeDraftFromItem({ ...item, ...enrichItemAffixes({ rootDir: ctx.baseRoot }, item) },
    { ctx: localCtx, league: 'Standard', relaxPct: 80 });
  const skill = draft.stats.find(s => s.group === 'skill');
  assert.equal(skill.enabled, true);
  assert.equal(skill.min, 17);
  skill.max = 20;
  const verify = compiled => {
    assert.equal(compiled.ready, true);
    const { query } = JSON.parse(new URL(compiled.tradeUrl).searchParams.get('q'));
    const filters = query.stats.flatMap(group => group.filters);
    assert.deepEqual(filters.find(f => f.id === 'skill.enervating_nova')?.value, { min: 17, max: 20 });
    assert.deepEqual(filters.find(f => f.id === 'explicit.stat_124131830')?.value, { min: 2 });
    assert.equal(query.filters.misc_filters?.filters?.gem_level, undefined);
    assert.equal(compiled.appliedSummary.prefixCount, 1);
    assert.equal(compiled.appliedSummary.suffixCount, 0);
    assert.match(compiled.copyChecklist, /超能新星.*17.*20/);
  };
  verify(compileTradeLink(draft, localCtx));
  await upsertTradeWishlistItem(localCtx, { spec: draft });
  const [saved] = (await listTradeWishlist(localCtx)).items;
  verify(saved.compiled);
  verify(compileTradeLink(saved.spec, localCtx));
});

test('same-name active and triggered skill IDs use the matching base and do not invent an ID for missing skills', () => {
  for (const [baseName, name, id] of [
    ['Voltaic Staff', 'Lightning Bolt', 'skill.lightning_bolt'],
    ['Acrid Wand', 'Decompose', 'skill.corpse_cloud'],
    ['Dark Staff', 'Dark Pact', null],
  ]) {
    const item = { baseName, type: baseName.endsWith('Staff') ? 'Staff' : 'Wand', rarity: 'RARE',
      raw: 'Item Level: 82\nImplicits: 1\nGrants Skill: Level 18 ' + name };
    const [row] = buildTradeDraftFromItem({ ...item, ...enrichItemAffixes({ rootDir: ctx.baseRoot }, item) }, { ctx }).stats;
    assert.equal(row.statId, id);
    assert.equal(row.enabled, Boolean(id));
  }
});

test('invalid granted levels block search, stale skill ranges are reassessed, and reference ranges are advisory', () => {
  const row = { statId: 'skill.enervating_nova', domain: 'skill', min: 17, tierLadder: { available: true, maxRoll: 100 } };
  const compile = overrides => compileTradeLink({ ...staff, stats: [{ ...row, ...overrides }], allowDropUnresolved: true }, ctx);
  for (const bounds of [{ min: 0 }, { min: -2 }, { min: 17.5 }, { min: 'x' }, { max: 16 }, { max: 18.1 }]) {
    const result = compile(bounds);
    assert.equal(result.tradeUrl, null);
    assert.ok(result.unresolvedFilters.some(error => error.blocking));
  }
  assert.equal(compile({ enabled: false }).appliedSummary.stats.length, 0);
  const high = compile({ min: 21 });
  assert.equal(high.ready, true);
  assert.equal(high.feasibilityIssues[0].code, 'granted_skill_range');
  const switched = { ...staff, baseName: 'Chiming Staff', stats: [row] };
  assert.equal(evaluateTradeStats(switched, ctx).stats[0].tierLadder.available, false);
  assert.equal(compileTradeLink(switched, ctx).feasibilityIssues[0].code, 'granted_skill_mismatch');
});

test('charm links use the official flask.charm option while drafts and saved categories stay compatible', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'poe2-charm-'));
  t.after(async () => { await unlink(join(dataDir, '.trade-wishlist.json')); await rmdir(dataDir); });
  const localCtx = { ...ctx, dataDir };
  const categoryOf = result => JSON.parse(new URL(result.tradeUrl).searchParams.get('q')).query.filters.type_filters.filters.category.option;
  const input = { ...spec, category: 'charm', baseName: 'Topaz Charm', limitBaseType: true, rarity: 'magic' };
  const result = compileTradeLink(input, localCtx);
  assert.equal(categoryOf(result), 'flask.charm');
  assert.match(compileTradeLink({ ...spec, category: 'charm' }, localCtx).copyChecklist, /\(flask\.charm\)/);
  assert.equal(result.queryPayload.query.type, 'Topaz Charm');
  assert.equal(result.queryPayload.query.filters.type_filters.filters.rarity.option, 'magic');
  assert.equal(input.category, 'charm');
  const draft = buildTradeDraftFromItem({ rarity: 'MAGIC', slug: 'Charms', baseName: 'Topaz Charm' }, { ctx: localCtx });
  assert.equal(draft.category, 'charm');
  assert.equal(categoryOf(compileTradeLink(draft, localCtx)), 'flask.charm');
  await upsertTradeWishlistItem(localCtx, { spec: input });
  const [saved] = (await listTradeWishlist(localCtx)).items;
  assert.equal(saved.spec.category, 'charm');
  assert.equal(categoryOf(saved.compiled), 'flask.charm');
  for (const category of ['weapon.talisman', 'flask', 'accessory.amulet']) {
    assert.equal(categoryOf(compileTradeLink({ ...spec, category }, localCtx)), category);
  }
});

test('base selection and rarity compile independently into the official search and saved wishlist', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'poe2-rarity-'));
  t.after(async () => { await unlink(join(dataDir, '.trade-wishlist.json')); await rmdir(dataDir); });
  const localCtx = { ...ctx, dataDir };
  for (const rarity of ['normal', 'magic', 'rare', 'unique', 'nonunique']) {
    const input = { ...spec, category: 'armour.gloves', baseName: 'Linen Wraps', limitBaseType: true, rarity };
    const compiled = compileTradeLink(input, localCtx);
    assert.equal(compiled.ready, true);
    assert.equal(compiled.queryPayload.query.type, 'Linen Wraps');
    assert.deepEqual(compiled.queryPayload.query.filters.type_filters.filters, {
      category: { option: 'armour.gloves' }, rarity: { option: rarity },
    });
    assert.equal(compiled.appliedSummary.rarity, rarity);
    assert.deepEqual(JSON.parse(new URL(compiled.tradeUrl).searchParams.get('q')), compiled.queryPayload);
    const saved = await upsertTradeWishlistItem(localCtx, { spec: input });
    const restored = (await listTradeWishlist(localCtx)).items.find(item => item.id === saved.item.id);
    assert.equal(restored.spec.rarity, rarity);
    assert.equal(restored.compiled.appliedSummary.rarity, rarity);
    assert.equal(JSON.parse(new URL(restored.compiled.tradeUrl).searchParams.get('q')).query.filters.type_filters.filters.rarity.option, rarity);
  }
});

test('legacy drafts retain open rarity while invalid or conflicting rarity filters are blocked', () => {
  const legacy = compileTradeLink({ ...spec, source: { rarity: 'RARE' } }, ctx);
  assert.equal(legacy.ready, true);
  assert.equal(legacy.queryPayload.query.filters.type_filters.filters.rarity, undefined);
  assert.equal(compileTradeLink({ ...spec, isUnique: true, uniqueName: 'Hiltless' }, ctx)
    .queryPayload.query.filters.type_filters.filters.rarity.option, 'unique');
  for (const input of [
    { ...spec, rarity: 'invalid' },
    { ...spec, rarity: false },
    { ...spec, rarity: 0 },
    { ...spec, rarity: ['rare'] },
    { ...spec, rarity: 'rare', isUnique: true, uniqueName: 'Hiltless' },
    { ...spec, category: 'gem.activegem', rarity: 'rare' },
  ]) {
    const result = compileTradeLink({ ...input, allowDropUnresolved: true }, ctx);
    assert.equal(result.ready, false);
    assert.equal(result.tradeUrl, null);
    assert.ok(result.unresolvedFilters.some(filter => filter.blocking && filter.text === '装备品阶'));
  }
  const batch = compileTradeBatch({ items: [{ schemaVersion: 'poe2-trade-filter/1.0', rarity: 'rare', stats: [] }] }, ctx);
  assert.equal(batch.items[0].ok, true);
  assert.equal(batch.items[0].linkResult.appliedSummary.rarity, 'rare');
});

test('weapon damage uses native equipment filters and preserves decimals, zero and max-only ranges', () => {
  const equipmentFilters = {
    damage: { min: '776.5', max: '' }, dps: { min: 1211.34, max: 1500.125 },
    pdps: { min: 0 }, edps: { max: 0 },
  };
  const expected = { damage: { min: 776.5 }, dps: { min: 1211.34, max: 1500.125 }, pdps: { min: 0 }, edps: { max: 0 } };
  const compiled = compileTradeLink({ ...spec, equipmentFilters }, ctx);
  assert.equal(compiled.ready, true);
  assert.deepEqual(compiled.queryPayload.query.filters.equipment_filters, { filters: expected });
  assert.deepEqual(compiled.appliedSummary.equipmentFilters, expected);
  assert.deepEqual(JSON.parse(new URL(compiled.tradeUrl).searchParams.get('q')), compiled.queryPayload);
  assert.match(compiled.copyChecklist, /平均伤害 >= 776\.5/);
  assert.match(compiled.copyChecklist, /总 DPS >= 1211\.34, <= 1500\.125/);
  assert.match(compiled.copyChecklist, /元素 DPS <= 0/);
});

test('armour categories compile total armour and evasion through native equipment filters', () => {
  const equipmentFilters = { ar: { min: '1200', max: '' }, ev: { min: 450, max: 900 } };
  const compiled = compileTradeLink({ ...spec, category: 'armour.chest', equipmentFilters }, ctx);
  const expected = { ar: { min: 1200 }, ev: { min: 450, max: 900 } };
  assert.equal(compiled.ready, true);
  assert.deepEqual(compiled.appliedSummary.equipmentFilters, expected);
  assert.deepEqual(compiled.queryPayload.query.filters.equipment_filters, { filters: expected });
  assert.deepEqual(JSON.parse(new URL(compiled.tradeUrl).searchParams.get('q')), compiled.queryPayload);
  assert.match(compiled.copyChecklist, /总护甲值 >= 1200/);
  assert.match(compiled.copyChecklist, /总闪避值 >= 450, <= 900/);
  const shield = compileTradeLink({ ...spec, category: 'armour.shield', equipmentFilters: { ev: { min: 300 } } }, ctx);
  assert.equal(shield.ready, true);
  assert.deepEqual(shield.queryPayload.query.filters.equipment_filters.filters.ev, { min: 300 });
});

test('native weapon bounds stay independent of affix weighting, exclusions and unique searches', () => {
  for (const statGroupType of ['and', 'count', 'if', 'not', 'weight', 'weight2']) {
    const compiled = compileTradeLink({ ...spec, statGroupType, equipmentFilters: { dps: { min: 1000 } },
      stats: [{ statId: 'explicit.stat_1509134228', min: 100, enabled: true }] }, ctx);
    assert.equal(compiled.ready, true, statGroupType);
    assert.deepEqual(compiled.queryPayload.query.filters.equipment_filters.filters.dps, { min: 1000 });
  }
  const unique = compileTradeLink({ ...spec, isUnique: true, uniqueName: 'Hiltless',
    equipmentFilters: { pdps: { min: 400 } } }, ctx);
  assert.equal(unique.queryPayload.query.name, 'Hiltless');
  assert.deepEqual(unique.queryPayload.query.filters.equipment_filters.filters.pdps, { min: 400 });
  const legacy = compileTradeLink(spec, ctx);
  assert.equal(legacy.ready, true);
  assert.equal(legacy.queryPayload.query.filters.equipment_filters, undefined);
  assert.deepEqual(legacy.appliedSummary.equipmentFilters, {});
});

test('malformed, negative, reversed and incompatible weapon bounds block links even when dropping unresolved stats', () => {
  for (const invalid of [
    { equipmentFilters: [] }, { equipmentFilters: true },
    { equipmentFilters: { dps: 100 } }, { equipmentFilters: { dps: { min: 'bad' } } },
    { equipmentFilters: { dps: { min: -1 } } }, { equipmentFilters: { pdps: { max: Infinity } } },
    { equipmentFilters: { edps: { min: false } } }, { equipmentFilters: { damage: { min: 11, max: 10 } } },
    { equipmentFilters: { unsupported: { min: 1 } } },
    { category: 'armour.boots', equipmentFilters: { dps: { min: 1 } } },
    { category: 'weapon.twosword', equipmentFilters: { ar: { min: 1 } } },
    { category: 'armour.focus', equipmentFilters: { ev: { min: 1 } } },
    { category: 'armour.quiver', equipmentFilters: { ev: { min: 1 } } },
    { category: 'accessory.ring', equipmentFilters: { ar: { min: 1 } } },
    { equipmentFilters: { dps: { min: 1 }, ev: { min: 1 } } },
    { isGem: true, category: 'gem', equipmentFilters: { dps: { min: 1 } } },
  ]) {
    const compiled = compileTradeLink({ ...spec, ...invalid, allowDropUnresolved: true }, ctx);
    assert.equal(compiled.ready, false, JSON.stringify(invalid));
    assert.equal(compiled.queryPayload, null);
    assert.equal(compiled.tradeUrl, null);
    assert.ok(compiled.unresolvedFilters.some(row => row.blocking));
  }
  const empty = compileTradeLink({ ...spec, category: 'gem', equipmentFilters: { dps: { min: ' ', max: null } } }, ctx);
  assert.equal(empty.ready, true);
  assert.deepEqual(empty.appliedSummary.equipmentFilters, {});
});

test('wishlist reload recompiles old caches and retains editable native damage bounds', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'poe2-equipment-'));
  const storePath = join(dataDir, '.trade-wishlist.json');
  t.after(async () => { await unlink(storePath); await rmdir(dataDir); });
  const localCtx = { ...ctx, dataDir };
  const equipmentFilters = { damage: { min: 776.5, max: null }, dps: { min: 1211.34, max: 1500 } };
  const { item } = await upsertTradeWishlistItem(localCtx, { spec: { ...spec, equipmentFilters } });
  const store = JSON.parse(await readFile(storePath, 'utf8'));
  store.items[0].compiled.validationVersion = 5;
  delete store.items[0].compiled.appliedSummary.equipmentFilters;
  await writeFile(storePath, JSON.stringify(store));
  const restored = (await listTradeWishlist(localCtx)).items[0];
  assert.deepEqual(restored.spec.equipmentFilters, equipmentFilters);
  assert.equal(restored.compiled.appliedSummary.equipmentFilters.dps.min, 1211.34);
  const updated = await upsertTradeWishlistItem(localCtx, { id: item.id, spec: { ...restored.spec, equipmentFilters: {} } });
  assert.deepEqual(updated.item.compiled.appliedSummary.equipmentFilters, {});
});

test('wishlist reload preserves armour total filters and recompiles them after save', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'poe2-armour-equipment-'));
  const storePath = join(dataDir, '.trade-wishlist.json');
  t.after(async () => { await unlink(storePath); await rmdir(dataDir); });
  const localCtx = { ...ctx, dataDir };
  const equipmentFilters = { ar: { min: 1200 }, ev: { min: 500, max: 850 } };
  const { item } = await upsertTradeWishlistItem(localCtx, {
    spec: { ...spec, category: 'armour.chest', equipmentFilters },
  });
  const restored = (await listTradeWishlist(localCtx)).items.find(row => row.id === item.id);
  assert.deepEqual(restored.spec.equipmentFilters, equipmentFilters);
  assert.deepEqual(restored.compiled.appliedSummary.equipmentFilters, equipmentFilters);
  const query = JSON.parse(new URL(restored.compiled.tradeUrl).searchParams.get('q'));
  assert.deepEqual(query.query.filters.equipment_filters.filters, equipmentFilters);
});

test('native damage alone is an effective batch search target', () => {
  const batch = compileTradeBatch({ items: [{ ...spec, category: null, equipmentFilters: { dps: { min: 1000 } } }] }, ctx);
  assert.equal(batch.items[0].ok, true);
  assert.equal(batch.items[0].linkResult.ready, true);
  assert.deepEqual(batch.items[0].linkResult.queryPayload.query.filters.equipment_filters.filters.dps, { min: 1000 });
});

test('minimum tier checks handle shared boundaries, gaps and distinct damage pools', () => {
  const ladder = (category, statId) => evaluateTradeStats({
    ...spec, category, stats: [{ statId, domain: 'explicit', enabled: true }],
  }, ctx).stats[0].tierLadder;
  const lightning = ladder('accessory.ring', 'explicit.stat_1754445556');
  for (const [value, expected] of [[24.5, [2, 3]], [30, [2]], [30.5, [1, 2]], [31, [1, 2]], [31.5, [1]]]) {
    assert.deepEqual(resolveTierForMinValue(value, lightning).matches.map(t => t.tier), expected);
  }
  const bow = ladder('weapon.bow', 'explicit.stat_1940865751');
  const overlap = resolveTierForMinValue(40, bow);
  assert.equal(overlap.status, 'overlap');
  assert.equal(overlap.tier, null);
  assert.deepEqual([overlap.overlapMin, overlap.overlapMax], [35, 42]);
  assert.equal(resolveTierForMinValue(53, bow).status, 'exceeds_max');
  const fire = ladder('armour.gloves', 'explicit.stat_1573130764');
  assert.equal(resolveTierForMinValue(30, fire).tier, 2);
  assert.equal(resolveTierForMinValue(30.5, fire).tier, 1);
  assert.equal(resolveTierForMinValue(31, fire).tier, 1);
  assert.equal(resolveTierForMinValue(null, fire), null);
});

test('original damage uses both actual rolls independently of the market average', () => {
  for (const [lo, hi, source] of [[16, 22, 'T1'], [12, 26, 'T1 / T2'], [11, 25, 'T2']]) {
    const ring = { rarity: 'RARE', type: 'Ring', baseName: 'Iron Ring',
      raw: 'Item Level: 82\nImplicits: 0\nAdds ' + lo + ' to ' + hi + ' Physical Damage to Attacks' };
    const draft = buildTradeDraftFromItem({ ...ring, ...enrichItemAffixes({ rootDir: ctx.baseRoot }, ring) }, { ctx, league: 'Standard' });
    const [row] = draft.stats;
    assert.equal(row.tierLabel, source);
    assert.equal(resolveTierForMinValue(row.min, row.tierLadder).status, 'overlap');
    assert.deepEqual(compileTradeLink(draft, ctx).queryPayload.query.stats[0].filters,
      [{ id: 'explicit.stat_3032590688', value: { min: (lo + hi) / 2 } }]);
  }
});

test('gloves sum added damage ranges and compile one equal-weight group with other affixes required', () => {
  const gloves = { rarity: 'RARE', type: 'Gloves', baseName: 'Linen Wraps',
    raw: 'Item Level: 82\nImplicits: 0\nAdds 10 to 20 Physical Damage to Attacks\nAdds 20 to 40 Fire damage to Attacks\n+30 to maximum Life' };
  const original = buildTradeDraftFromItem({ ...gloves, ...enrichItemAffixes({ rootDir: ctx.baseRoot }, gloves) }, { ctx, league: 'Standard' });
  const summary = summarizeAddedDamage(original);
  assert.equal(summary.rows.length, 2);
  assert.deepEqual([summary.min, summary.max, summary.average], [30, 60, 45]);
  const summed = buildAddedDamageSumSpec(original);
  assert.equal(original.statGroupType, 'and');
  assert.ok(original.stats.every(row => row.min != null));
  assert.equal(summed.weightMin, 45);
  assert.equal(summed.category, 'armour.gloves');
  const compiled = compileTradeLink(summed, ctx);
  assert.equal(compiled.ready, true);
  assert.deepEqual(compiled.queryPayload.query.stats[0], {
    type: 'weight', value: { min: 45 }, filters: [
      { id: 'explicit.stat_3032590688', value: { weight: 1 } },
      { id: 'explicit.stat_1573130764', value: { weight: 1 } },
    ],
  });
  assert.equal(compiled.queryPayload.query.stats[1].type, 'and');
  assert.equal(compiled.queryPayload.query.stats[1].filters[0].value.min, 30);
  assert.equal(compiled.queryPayload.query.filters.equipment_filters, undefined);
});

test('added damage aggregation excludes conditional, scaling, excluded and unresolved rows and counts each official value once', () => {
  const damage = { statId: 'explicit.stat_3032590688', enabled: true, matchStatus: 'matched',
    officialTextByLang: { en: 'Adds # to # Physical Damage to Attacks' }, actualValues: [10, 20] };
  const input = { ...spec, category: 'accessory.ring', stats: [damage,
    { ...damage, actualValues: [5, 10] },
    { ...damage, groupRole: 'not' }, { ...damage, groupRole: 'if' },
    { ...damage, enabled: false }, { ...damage, matchStatus: 'ambiguous' },
    { ...damage, officialTextByLang: { en: 'Adds # to # Lightning Damage to Attacks per 20 Intelligence' } },
    { ...damage, officialTextByLang: { en: 'Adds # to # Cold Damage against Chilled Enemies' } },
  ] };
  assert.equal(summarizeAddedDamage(input).rows.length, 2);
  const summed = buildAddedDamageSumSpec(input);
  assert.equal(summed.weightMin, 22.5);
  assert.deepEqual(summed.stats.slice(0, 4).map(row => row.groupRole), ['main', 'and', 'not', 'if']);
  const compiled = compileTradeLink({ ...summed, allowDropUnresolved: true }, ctx);
  assert.equal(compiled.queryPayload.query.stats[0].filters.length, 1);
  assert.equal(compiled.queryPayload.query.stats[0].filters[0].value.weight, 1);
  assert.equal(summarizeAddedDamage({ ...spec, stats: [{ ...damage, actualValues: [] }] }).average, null);
  assert.equal(buildAddedDamageSumSpec({ ...spec, stats: [{ ...damage, actualValues: [] }] }).weightMin, null);
});

test('all Trade2 equipment properties compile on their applicable categories and survive wishlist reload', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'poe2-equipment-'));
  t.after(async () => { await unlink(join(dataDir, '.trade-wishlist.json')); await rmdir(dataDir); });
  const local = { ...ctx, dataDir };
  for (const [category, equipmentFilters] of [
    ['armour.chest', { ar: { min: 1 }, ev: { max: 200 }, es: { min: 400 }, ward: { min: 0 }, spirit: { min: 30 },
      rune_sockets: { max: 1 }, total_augment_sockets: { min: 2 } }],
    ['armour.focus', { es: { min: 100 } }],
    ['armour.shield', { block: { min: 24 } }],
    ['weapon.sceptre', { spirit: { min: 170 } }],
    ['accessory.amulet', { spirit: { min: 40 } }],
    ['weapon.crossbow', { damage: { min: 20 }, dps: { min: 500 }, pdps: { min: 350 }, edps: { min: 0 },
      aps: { min: 1.25 }, crit: { min: 8.5 }, reload_time: { max: 0.85 } }],
  ]) {
    const input = { ...spec, category, equipmentFilters };
    const result = compileTradeLink(input, local);
    assert.equal(result.ready, true, category);
    assert.deepEqual(JSON.parse(new URL(result.tradeUrl).searchParams.get('q')).query.filters.equipment_filters.filters, equipmentFilters);
    const { item } = await upsertTradeWishlistItem(local, { spec: input });
    const saved = (await listTradeWishlist(local)).items.find(r => r.id === item.id);
    assert.deepEqual(saved.compiled.appliedSummary.equipmentFilters, equipmentFilters);
    if (category === 'armour.chest') assert.match(result.copyChecklist, /总能量护盾 >= 400/);
  }
  for (const [category, key, min] of [
    ['armour.focus','block',1], ['armour.quiver','es',1], ['weapon.bow','reload_time',1],
    ['armour.chest','rune_sockets',1.5], ['armour.gloves','total_augment_sockets',-1], ['gem','spirit',1],
  ]) assert.equal(compileTradeLink({ ...spec, category, equipmentFilters: { [key]: { min } } }, ctx).tradeUrl, null);
});
