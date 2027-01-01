import { affixLinkKey, readTradeAffixInputs } from '../trade-affix-links.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { groupTradeStats } from '../dist/trade-stat-groups.js';
import { enrichItemAffixes } from '../mod-affixes.mjs';
import { buildTradeDraftFromItem, compileTradeLink, evaluateTradeStats, searchTradeAffixes } from '../trade-search.mjs';
import { listTradeWishlist, upsertTradeWishlistItem } from '../trade-wishlist.mjs';

const ctx = { baseRoot: fileURLToPath(new URL('..', import.meta.url)) };
const item = {
  rarity: 'RARE', type: 'One Handed Sword', baseName: 'Broad Sword',
  raw: 'Item Level: 82\nImplicits: 0\n17% increased Physical Damage\n+19 to Accuracy Rating',
};
const draft = () => buildTradeDraftFromItem({ ...item, ...enrichItemAffixes({ rootDir: ctx.baseRoot }, item) }, { ctx, league: 'Standard' });

test('imported hybrid stays one editable group and compiles exact independent official filters', () => {
  const spec = draft();
  const [group] = groupTradeStats(spec.stats);
  assert.ok(group.hybridGroupId);
  assert.equal(group.rows.length, 2);
  assert.equal(group.rows[0].affixLinkKey, group.rows[1].affixLinkKey);
  spec.stats[0].min = 18;
  spec.stats[1].min = 20;
  spec.stats[1].max = 30;
  const compiled = compileTradeLink(spec, ctx);
  assert.equal(compiled.ready, true);
  assert.equal(compiled.appliedSummary.prefixCount, 1);
  assert.equal(groupTradeStats(compiled.appliedSummary.stats).length, 1);
  assert.deepEqual(compiled.queryPayload.query.stats[0].filters, [
    { id: 'explicit.stat_1509134228', value: { min: 18 } },
    { id: 'explicit.stat_691932474', value: { min: 20, max: 30 } },
  ]);
  assert.deepEqual(JSON.parse(new URL(compiled.tradeUrl).searchParams.get('q')), compiled.queryPayload);
});

test('manual hybrid search uses verified complete mappings and respects equipment scope', () => {
  const [hybrid] = searchTradeAffixes(ctx, { query: '物理＋命中', category: 'weapon.onesword' });
  assert.equal(hybrid.kind, 'affix');
  assert.equal(hybrid.affixType, 'prefix');
  assert.deepEqual(hybrid.parts.map(part => part.id), ['explicit.stat_1509134228', 'explicit.stat_691932474']);
  assert.ok(hybrid.parts.every(part => part.tierLadder.available));
  assert.equal(searchTradeAffixes(ctx, { query: '物理+命中', category: 'armour.boots' }).length, 0);
  assert.equal(searchTradeAffixes(ctx, { query: '物理+命中', category: 'weapon.onesword', domain: 'implicit' }).length, 0);
  assert.equal(searchTradeAffixes(ctx, { query: '物理+命中', isUnique: true }).length, 0);
  assert.equal(searchTradeAffixes(ctx, { query: '物理+命中' }).length, 1);
  assert.ok(searchTradeAffixes(ctx, { query: '生命 护盾', category: 'armour.helmet' }).length > 0);
});

test('hybrid wishlist round trip keeps bounds, source identities, disabled parts and cached group summaries', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'poe2-hybrid-'));
  const storePath = join(dataDir, '.trade-wishlist.json');
  t.after(async () => { await unlink(storePath); await rmdir(dataDir); });
  const localCtx = { ...ctx, dataDir };
  const spec = draft();
  spec.stats[0].min = 18;
  spec.stats[1].max = 30;
  const { item: saved } = await upsertTradeWishlistItem(localCtx, { spec });
  assert.equal(saved.compiled.appliedSummary.prefixCount, 1);
  const store = JSON.parse(await readFile(storePath, 'utf8'));
  store.items[0].compiled.validationVersion = 4;
  for (const row of store.items[0].compiled.appliedSummary.stats) delete row.hybridGroupId;
  await writeFile(storePath, JSON.stringify(store));
  const restored = (await listTradeWishlist(localCtx)).items[0];
  assert.deepEqual(restored.spec.stats.map(row => [row.min, row.max, row.affixLinkKey, row.hybridGroupId]),
    spec.stats.map(row => [row.min, row.max, row.affixLinkKey, row.hybridGroupId]));
  assert.equal(groupTradeStats(restored.compiled.appliedSummary.stats).length, 1);
  restored.spec.stats[1].enabled = false;
  const updated = await upsertTradeWishlistItem(localCtx, { id: saved.id, spec: restored.spec });
  assert.equal(updated.item.spec.stats[1].enabled, false);
  assert.equal(updated.item.compiled.appliedSummary.stats.length, 1);
  assert.ok(updated.item.compiled.appliedSummary.stats[0].hybridGroupId);
});

test('grouping preserves separate legacy rows and isolates different hybrid instances', () => {
  const rows = [
    { rowId: 'a' },
    { rowId: 'b', group: 'prefix', hybridGroupId: 'one' },
    { rowId: 'c', group: 'prefix', hybridGroupId: 'two' },
    { rowId: 'd', group: 'prefix', hybridGroupId: 'one' },
    { rowId: 'e', group: 'suffix', hybridGroupId: 'one' },
  ];
  assert.deepEqual(groupTradeStats(rows).map(group => group.rows.map(row => row.rowId)), [['a'], ['b', 'd'], ['c'], ['e']]);
  assert.equal(rows.length, 5);
});

test('every mapped normal and desecrated compound tier keeps all its component ranges in sync', () => {
  const { mods, links } = readTradeAffixInputs(ctx);
  const checked = { normal: 0, desecrated: 0 };
  for (const [slug, pools] of Object.entries(mods.payload.classes)) {
    for (const pool of Object.keys(checked)) for (const record of pools[pool] ?? []) {
      const key = affixLinkKey(pool, record);
      const link = links.payload.links[key];
      if (![1, 2].includes(record.g) || !link || link.parts.length < 2) continue;
      const stats = link.parts.map(({ id }) => ({
        statId: id, domain: link.domain, affixType: record.g === 1 ? 'prefix' : 'suffix',
        matchMethod: 'affix-id', affixLinkKey: key, hybridGroupId: 'one',
      }));
      const rows = evaluateTradeStats({ slug, lockPoolSlug: true, stats }, ctx).stats;
      const tiers = rows.map(row => row.tierLadder.tiers);
      assert.ok(tiers.every(list => list.length === tiers[0].length), key);
      assert.ok(tiers[0].some((_, i) => link.parts.every(({ ranges }, j) => {
        const tier = tiers[j][i];
        if (tier?.ilvlReq !== record.l || tier.pool !== pool) return false;
        if (!ranges?.length) return tier.min == null && tier.max == null;
        if (ranges.length === 1) return tier.min === ranges[0][0] && tier.max === ranges[0][1];
        assert.deepEqual(tier.rollRanges, ranges);
        return true;
      })), slug + ' ' + record.en);
      checked[pool]++;
    }
  }
  assert.ok(checked.normal > 500 && checked.desecrated > 100);
});

const chest = { realm: 'intl', league: 'Standard', category: 'armour.chest' };
const shieldRows = () => {
  const hit = searchTradeAffixes(ctx, { ...chest, query: 'maximum Energy Shield increased' })
    .find(row => row.texts.en === '# to maximum Energy Shield (Local) / #% increased Energy Shield');
  return hit.parts.map((part, index) => ({
    statId: part.id, affixType: hit.affixType, domain: part.domain, affixLinkKey: hit.id,
    rowId: 'compound' + index, hybridGroupId: 'pair', matchMethod: 'affix-id',
    tierLadder: part.tierLadder, selectedTier: 1, min: part.tierLadder.tiers[0].min,
  }));
};

test('chest ES uses the intact six-tier series and only sums compatible required contributions', () => {
  const rows = shieldRows();
  assert.deepEqual(rows.map(r => r.tierLadder.tiers.map(t => t.min)), [[26,21,17,14,8,4], [39,33,27,21,14,6]]);
  const standalone = rows.map(({ statId, affixType, domain }, i) =>
    ({ rowId: 'single' + i, statId, affixType, domain, min: [91, 101][i] }));
  const stats = [...rows, ...standalone];
  const evaluated = evaluateTradeStats({ ...chest, stats }, ctx).stats;
  assert.deepEqual(evaluated.map(r => r.tierLadder.combinedMaxRoll), [30, 42, 126, 152]);
  const compiled = compileTradeLink({ ...chest, stats }, ctx);
  assert.equal(compiled.ready, true);
  assert.equal(compiled.appliedSummary.prefixCount, 3);
  assert.deepEqual(compiled.queryPayload.query.stats[0].filters.map(f => f.value.min), [117, 140]);
  assert.equal(compileTradeLink({ ...chest, stats, statGroupType: 'count' }, ctx).queryPayload.query.stats[0].filters.length, 4);
  const switched = evaluateTradeStats({ category: 'armour.helmet', stats: rows }, ctx);
  assert.ok(switched.stats.every(r => !r.tierLadder.available));
  const unknown = evaluateTradeStats({ ...chest, stats: [{ ...rows[0], affixLinkKey: 'missing' }] }, ctx);
  assert.deepEqual(unknown.stats[0].tierLadder.tiers, []);
});

test('imported chest components use actual rolls and totalled text is never added twice', () => {
  for (const raw of [
    '+28 to maximum Energy Shield\n41% increased Energy Shield\n105% increased Energy Shield\n+94 to maximum Energy Shield',
    '+122 to maximum Energy Shield\n146% increased Energy Shield',
  ]) {
    const item = { type: 'Body Armour', baseName: 'Sacramental Robe', rarity: 'RARE',
      raw: 'Item Level: 82\nImplicits: 0\n' + raw };
    const spec = buildTradeDraftFromItem({ ...item, ...enrichItemAffixes({ rootDir: ctx.baseRoot }, item) }, { ctx });
    assert.deepEqual(compileTradeLink(spec, ctx).appliedSummary.stats.map(r => r.min), [122, 146]);
  }
});

test('wishlist refresh fixes old chip minima, preserving manual overrides', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'poe2-hybrid-upgrade-'));
  const path = join(dataDir, '.trade-wishlist.json');
  t.after(async () => { await unlink(path); await rmdir(dataDir); });
  const local = { ...ctx, dataDir };
  await upsertTradeWishlistItem(local, { spec: { ...chest, stats: shieldRows() } });
  const store = JSON.parse(await readFile(path, 'utf8'));
  const [saved] = store.items;
  saved.compiled.validationVersion = 11;
  const [flat, pct] = saved.spec.stats;
  flat.min = 91;
  flat.tierLadder = { tiers: [{ tier: 1, min: 91 }] };
  pct.min = 40;
  delete pct.selectedTier;
  pct.tierLadder = { tiers: [{ tier: 1, min: 101 }] };
  await writeFile(path, JSON.stringify(store));
  const [next] = (await listTradeWishlist(local)).items;
  assert.deepEqual(next.spec.stats.map(r => r.min), [26, 40]);
  assert.deepEqual(next.compiled.appliedSummary.stats.map(r => r.min), [26, 40]);
});
