import assert from 'node:assert/strict';
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildTradeDraftFromGem, buildTradeDraftFromPassive, compileTradeLink, pickDefaultLeague, searchTradeGems, searchTradeStats } from '../trade-search.mjs';
import { getTree } from '../tree.mjs';
import { nodeDetails, passiveText } from '../dist/passive-data.js';
import { listTradeWishlist, refreshTradeWishlistAll, upsertTradeWishlistItem } from '../trade-wishlist.mjs';

const ctx = { baseRoot: fileURLToPath(new URL('..', import.meta.url)) };
const spec = { realm: 'intl', league: 'Standard', category: 'armour.boots' };

function stat(query, text, overrides = {}) {
  const { items } = searchTradeStats(ctx, { query, limit: 50 });
  const item = items.find(row => row.domain === 'explicit' && row.texts.en === text);
  assert.ok(item, text);
  return { rowId: item.id, statId: item.id, enabled: true, ...overrides };
}

const fire = stat('fire resistance', '#% to Fire Resistance');
const cold = stat('cold resistance', '#% to Cold Resistance');
const speed = stat('movement speed', '#% increased Movement Speed');

test('a fractured stat borrows matching wording without borrowing the explicit ID', () => {
  const { items } = searchTradeStats(ctx, { query: '碎片技能', domain: 'fractured' });
  const hit = items.find(item => item.id === 'fractured.stat_3127297696');
  assert.equal(hit.texts.tw, '增加#%碎片技能的傷害');
  assert.equal(hit.texts.cn, '增加#%碎片技能的伤害');
  assert.equal(hit.domain, 'fractured');
});

test("all PoE2DB affinity Trade2 rows have localized names", () => {
  const { items } = searchTradeStats(ctx, { query: '熔火亲和' });
  assert.equal(items.filter(row => ['Grants Lesser Molten Affinity', 'Grants Moderate Molten Affinity', 'Grants Greater Molten Affinity'].includes(row.texts.en)).length, 3);
  assert.ok(items.some(row => row.texts.cn === '赋予高阶熔火亲和' && row.texts.tw === '賦予高階熔火親和'));
});

test('weighted previews, raw query and URL share precise mixed groups', () => {
  for (const type of ['weight', 'weight2']) {
    const input = { ...spec, statGroupType: type, weightMin: 0, weightMax: 90.125,
      sort: 'weight_desc', stats: [
        { ...speed, min: 30, weight: 123, groupRole: 'and' },
        { ...fire, min: 20, max: 50, weight: 1.23456 },
        { ...cold, min: 5, weight: -0.00004 },
        { ...fire, rowId: 'not-high-fire', min: 70, groupRole: 'not' },
      ] };
    const result = compileTradeLink(input, ctx);
    assert.equal(result.ready, true);
    assert.deepEqual(result.queryPayload.query.stats, [
      { type, value: { min: 0, max: 90.125 }, filters: [
        { id: fire.statId, value: { weight: 1.23456, min: 20, max: 50 } },
        { id: cold.statId, value: { weight: -0.00004, min: 5 } },
      ] },
      { type: 'and', filters: [{ id: speed.statId, value: { min: 30 } }] },
      { type: 'not', filters: [{ id: fire.statId, value: { min: 70 } }] },
    ]);
    assert.deepEqual(result.queryPayload.sort, { 'statgroup.0': 'desc' });
    assert.deepEqual(JSON.parse(new URL(result.prefillUrl).searchParams.get('q')), result.queryPayload);
    assert.match(result.copyChecklist, /90\.125/);
  }
});

test('invalid group settings stay blocked even when unresolved rows may be dropped', () => {
  for (const invalid of [
    { statGroupType: 'count', countMin: 2 },
    { statGroupType: 'count', countMin: 1, countMax: 0 },
    { statGroupType: 'count', countMin: 1.2 },
    { statGroupType: 'count', countMax: 'bad' },
    { statGroupType: 'weight2', weightMin: 10.004, weightMax: 10.003 },
    { statGroupType: 'weight', weightMin: false },
    { statGroupType: 'weight2', weightMax: 100, stats: [{ ...speed, groupRole: 'and' }] },
    { statGroupType: 'weight3' },
  ]) {
    const result = compileTradeLink({ ...spec, stats: [fire], allowDropUnresolved: true, ...invalid }, ctx);
    assert.equal(result.ready, false, JSON.stringify(invalid));
    assert.ok(result.unresolvedFilters.some(row => row.blocking));
    assert.equal(result.queryPayload, null);
    assert.equal(result.tradeUrl, null);
  }
});

test('COUNT supports max-only and zero bounds, and does not count pinned filters', () => {
  const input = { ...spec, statGroupType: 'count', countMax: 0,
    stats: [fire, cold, { ...speed, groupRole: 'and', min: 30 }] };
  const result = compileTradeLink(input, ctx);
  const [count, mandatory] = result.queryPayload.query.stats;
  assert.deepEqual(count.value, { min: 0, max: 0 });
  assert.equal(count.filters.length, 2);
  assert.equal(mandatory.filters[0].id, speed.statId);
  assert.equal(result.appliedSummary.countMin, 0);
  assert.match(result.copyChecklist, /0–0/);
  assert.equal(compileTradeLink({ ...input, countMax: null, countMin: 3 }, ctx).ready, false);
});

test('empty weighted sorting falls back and excluded bounds do not trigger roll warnings', () => {
  const result = compileTradeLink({ ...spec, statGroupType: 'weight', sort: 'weight_desc', stats: [
    { ...speed, min: 999, groupRole: 'not' },
  ] }, ctx);
  assert.equal(result.ready, true);
  assert.deepEqual(result.queryPayload.sort, { price: 'asc' });
  assert.equal(result.appliedSummary.statGroupType, 'not');
  assert.equal(result.appliedSummary.weightMin, null);
  assert.equal(result.feasibilityIssues.length, 0);
});

test('wishlist revalidates legacy links, preserves editable bounds, and clears custom labels', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'poe2-trade-groups-'));
  const storePath = join(dataDir, '.trade-wishlist.json');
  t.after(async () => {
    await unlink(storePath);
    await rmdir(dataDir);
  });
  const wishlistCtx = { ...ctx, dataDir };
  const invalid = { ...spec, statGroupType: 'weight2', weightMin: 30, weightMax: 20, allowDropUnresolved: true, stats: [fire] };
  await writeFile(storePath, JSON.stringify({ items: [
    { id: 'legacy', spec: invalid, label: '旧条目', customLabel: true, compiled: { ready: true, tradeUrl: 'old-url' } },
  ] }));
  const old = (await listTradeWishlist(wishlistCtx)).items[0];
  assert.equal(old.compiled.ready, false);
  assert.equal(old.compiled.tradeUrl, null);
  const edited = { ...invalid, weightMin: 12.34, weightMax: 20, stats: [{ ...fire, weight: -0.5, min: 4, max: 41 }], sort: 'weight_desc' };
  const { item } = await upsertTradeWishlistItem(wishlistCtx, { id: old.id, label: null, spec: edited });
  assert.equal(item.customLabel, false);
  assert.equal(item.spec.stats[0].weight, -0.5);
  assert.equal(item.spec.stats[0].max, 41);
  const { wishlist } = await refreshTradeWishlistAll(wishlistCtx);
  assert.equal(wishlist.items[0].compiled.appliedSummary.weightMin, 12.34);
  assert.equal(wishlist.items[0].compiled.appliedSummary.sort, 'weight_desc');
  await assert.rejects(upsertTradeWishlistItem(wishlistCtx, { id: 'deleted', spec: edited }), /已不存在/);
  assert.equal((await listTradeWishlist(wishlistCtx)).count, 1);
});

test('skill gem search, draft, and Trade2 compilation support level, quality, sockets and validation', () => {
  const cnHit = searchTradeGems(ctx, { query: '寒霜爆', limit: 5 });
  assert.ok(cnHit.items.some(g => g.name === 'Frost Bomb'));
  const supHit = searchTradeGems(ctx, { query: '拉其塔之流', limit: 5 });
  assert.ok(supHit.items.some(g => g.name === "Rakiata's Flow"));

  const draft = buildTradeDraftFromGem({ nameSpec: 'Frost Bomb', level: 20, quality: 20, support: false }, { ctx, league: 'Standard' });
  assert.equal(draft.isGem, true);
  assert.equal(draft.gemName, 'Frost Bomb');
  assert.equal(draft.category, 'gem.activegem');
  assert.equal(draft.gemLevelMin, 20);
  assert.equal(draft.gemQualityMin, 20);
  assert.equal(draft.currency, '');

  const compiled = compileTradeLink({ ...draft, gemSocketsMin: 5, corrupted: 'true' }, ctx);
  assert.equal(compiled.ready, true);
  assert.equal(compiled.queryPayload.query.type, 'Frost Bomb');
  assert.deepEqual(compiled.queryPayload.query.filters.type_filters.filters.category, { option: 'gem.activegem' });
  assert.deepEqual(compiled.queryPayload.query.filters.misc_filters.filters.gem_level, { min: 20 });
  assert.deepEqual(compiled.queryPayload.query.filters.misc_filters.filters.quality, { min: 20 });
  assert.deepEqual(compiled.queryPayload.query.filters.misc_filters.filters.gem_sockets, { min: 5 });
  assert.deepEqual(compiled.queryPayload.query.filters.misc_filters.filters.corrupted, { option: 'true' });

  const invalid = compileTradeLink({ ...draft, gemLevelMin: 21, gemLevelMax: 19 }, ctx);
  assert.equal(invalid.ready, false);
  assert.equal(invalid.tradeUrl, null);
});

test('price filter supports Any Currency (no currency option) as well as explicit currency lock', () => {
  const anyCurWithMax = compileTradeLink({ ...spec, priceMax: 50, currency: '', stats: [fire] }, ctx);
  assert.equal(anyCurWithMax.ready, true);
  assert.deepEqual(anyCurWithMax.queryPayload.query.filters.trade_filters.filters.price, { max: 50 });
  assert.equal(anyCurWithMax.appliedSummary.currency, null);
  assert.match(anyCurWithMax.copyChecklist, /不限通货/);

  const noPriceAnyCur = compileTradeLink({ ...spec, priceMax: null, currency: '', stats: [fire] }, ctx);
  assert.equal(noPriceAnyCur.queryPayload.query.filters.trade_filters, undefined);

  const lockedDivine = compileTradeLink({ ...spec, priceMax: 10, currency: 'divine', stats: [fire] }, ctx);
  assert.deepEqual(lockedDivine.queryPayload.query.filters.trade_filters.filters.price, { option: 'divine', max: 10 });
  assert.equal(lockedDivine.appliedSummary.currency, 'divine');
});

test('pickDefaultLeague prefers current softcore temp league over Standard/HC', () => {
  assert.equal(pickDefaultLeague([
    { id: 'Standard', text: 'Standard' },
    { id: 'HC Conquerors of Wraeclast', text: 'HC Conquerors of Wraeclast' },
    { id: 'Conquerors of Wraeclast', text: 'Conquerors of Wraeclast' },
  ]), 'Conquerors of Wraeclast');
  assert.equal(pickDefaultLeague([
    { id: '專家模式 瓦爾克拉斯征服者', text: '專家模式 瓦爾克拉斯征服者' },
    { id: '瓦爾克拉斯征服者', text: '瓦爾克拉斯征服者' },
    { id: '標準模式', text: '標準模式' },
  ]), '瓦爾克拉斯征服者');
  assert.equal(pickDefaultLeague([
    { id: 'Standard', text: 'Standard' },
    { id: 'Hardcore', text: 'Hardcore' },
  ]), 'Standard');
  assert.equal(pickDefaultLeague([{ id: 'Hardcore' }, { id: 'Standard' }]), 'Standard');
  assert.equal(pickDefaultLeague([{ id: '專家模式' }, { id: '標準模式' }]), '標準模式');
  assert.equal(pickDefaultLeague([]), 'Standard');
});

test('IF stat group compiles as primary mode and as secondary conditional group alongside AND/NOT', () => {
  const ifOnly = compileTradeLink({
    ...spec,
    statGroupType: 'if',
    stats: [{ ...fire, min: 30 }, { ...cold, min: 25 }],
  }, ctx);
  assert.equal(ifOnly.ready, true);
  assert.deepEqual(ifOnly.queryPayload.query.stats, [
    { type: 'if', filters: [{ id: fire.statId, value: { min: 30 } }, { id: cold.statId, value: { min: 25 } }] },
  ]);
  assert.match(ifOnly.copyChecklist, /条件词条组（IF/);

  const mixed = compileTradeLink({
    ...spec,
    statGroupType: 'and',
    stats: [
      { ...fire, min: 30, groupRole: 'main' },
      { ...cold, min: 25, groupRole: 'if' },
      { ...speed, groupRole: 'not' },
    ],
  }, ctx);
  assert.equal(mixed.ready, true);
  assert.deepEqual(mixed.queryPayload.query.stats.map(g => g.type), ['and', 'if', 'not']);
  assert.deepEqual(mixed.queryPayload.query.stats[1].filters, [{ id: cold.statId, value: { min: 25 } }]);
  const optional = compileTradeLink({ ...spec, statGroupType: 'if', stats: [
    { ...fire, min: 999 }, { ...cold, min: 999 }, { ...speed, min: 999 },
  ] }, ctx);
  assert.equal(optional.ready, true);
  assert.equal(optional.feasibilityIssues.length, 0, 'Conditional rows do not require affix slots or rolls to exist');
});

test('official 0_5 tree applies class/ascendancy overridePairs (Witch & Abyssal Lich) and filters Oracle unlockConstraints', async () => {
  const ab = await getTree('', '0_5', { classId: 1, className: 'Witch', ascendClassName: 'Abyssal Lich', allocatedNodes: [2516, 1755] }, ctx);
  assert.ok(ab.ascendancyStart, 'Abyssal Lich resolves ascendancy start on Witch3 base layout');
  assert.equal(ab.nodes.find(n => n.id === 2516)?.name, 'Steward of Kulemak');
  assert.equal(ab.nodes.find(n => n.id === 1755)?.name, 'Spell and Minion Damage');

  const oracleLocked = await getTree('', '0_5', { classId: 11, className: 'Druid', ascendClassName: 'Oracle', allocatedNodes: [] }, ctx);
  const oracleUnlocked = await getTree('', '0_5', { classId: 11, className: 'Druid', ascendClassName: 'Oracle', allocatedNodes: [5571] }, ctx);
  assert.ok(oracleUnlocked.nodes.length - oracleLocked.nodes.length > 100, 'The Unseen Path reveals hidden Oracle nodes only when allocated');
});

test('official 1_0 tree uses the matching sprite atlases and connection-based edge export', async () => {
  const tree = await getTree('', '1_0', { classId: 7, className: 'Sorceress', allocatedNodes: [] }, ctx);
  assert.deepEqual(tree.atlases, [
    '/tree/1_0/skills.webp',
    '/tree/1_0/mastery-effect-active.webp',
    '/tree/1_0/frame.webp',
  ]);
  assert.ok(tree.nodes.length > 4500);
  assert.ok(tree.edges.length > 5500);
  assert.ok(tree.nodes.every(node => node.isQuestReward || (Array.isArray(node.icon) && node.icon.length === 5)));
  assert.ok(tree.nodes.filter(node => node.isQuestReward).every(node => node.icon === undefined),
    'quest rewards use their dedicated fallback badge when the atlas has no passive sprite');
  assert.ok(tree.nodes.some(node => node.id === 4 && node.icon[1] === 952 && node.icon[2] === 68));
  for (const id of [44765, 56265]) {
    const node = nodeDetails(tree, tree.nodes.find(n => n.id === id), id, 'en');
    assert.equal(node.treeVersion, '1_0');
    assert.ok(node.tradeOptionIds.includes('enchant.stat_2954116742|' + id));
    assert.equal(buildTradeDraftFromPassive(node, { ctx }).stats[0].statId, 'enchant.stat_2954116742|' + id);
  }
  assert.throws(() => buildTradeDraftFromPassive({ id: 44765, name: 'Distracting Presence', treeVersion: '1_0' }, { ctx }), /不一致/);
  assert.throws(() => buildTradeDraftFromPassive({ id: 63579, name: 'Momentum', treeVersion: '1_0' }, { ctx }), /没有已核验|没有对应/);
});

test('class overrides keep translations, trade links and comparison details bound to the effective node', async () => {
  const base = { classId: 7, className: 'Sorceress', allocatedNodes: [1755, 3823] };
  const sorceress = await getTree('', '0_5', base, ctx);
  const witch = await getTree('', '0_5', { ...base, classId: '1', className: 'Witch' }, ctx);
  const baseNode = sorceress.nodes.find(n => n.id === 1755);
  const witchNode = witch.nodes.find(n => n.id === 1755);
  assert.notEqual(baseNode.name, witchNode.name);
  assert.equal(witchNode.names.en, witchNode.name);
  assert.deepEqual(witchNode.statsByLang.en, witchNode.stats.map(passiveText));
  assert.equal(witchNode.tradeOptionIds, undefined, 'A renamed small node has no verified anointment option');
  const oldNotable = sorceress.nodes.find(n => n.id === 3823);
  const newNotable = witch.nodes.find(n => n.id === 3823);
  assert.equal(newNotable.names.en, 'Power of the Dead');
  assert.notEqual(newNotable.poe2dbSlug, oldNotable.poe2dbSlug, 'A class-specific notable must not reuse the base notable link');
  assert.deepEqual(nodeDetails(witch, baseNode, 1755, 'en').stats, witchNode.stats.map(passiveText));
  assert.equal(nodeDetails(witch, baseNode, 1755, 'en').rawName, witchNode.name);
  const stringIdTree = await getTree('', '0_5', { ...base, classId: '1', allocatedNodes: ['1755'] }, ctx);
  assert.equal(stringIdTree.classStart, witch.classStart);
  const again = await getTree('', '0_5', base, ctx);
  assert.equal(again.nodes.find(n => n.id === 1755).names.en, baseNode.name);
  const lich = await getTree('', '0_5', {
    classId: 1, className: 'Witch', ascendClassName: 'Abyssal Lich', allocatedNodes: [2516],
    ascendancyNotables: [{ nodeId: 2516, name: 'Steward of Kulemak', stats: [], poe2dbSlug: 'Price_of_Power', tradeOptionIds: [999] }],
  }, ctx);
  assert.notEqual(lich.ascendancyNotables[0].poe2dbSlug, 'Price_of_Power');
  assert.equal(lich.ascendancyNotables[0].tradeOptionIds, null);
});
