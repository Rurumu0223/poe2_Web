import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildTradeDraftFromItem, compileTradeLink, evaluateTradeStats, searchTradeStats } from '../trade-search.mjs';
import { enrichItemAffixes } from '../mod-affixes.mjs';
import { affixLinkKey, readTradeAffixInputs } from '../trade-affix-links.mjs';
import { listTradeWishlist, upsertTradeWishlistItem } from '../trade-wishlist.mjs';

const ctx = { baseRoot: fileURLToPath(new URL('..', import.meta.url)) };
const target = {
  query: 'life',
  category: 'armour.gloves',
  statCategory: 'resources',
  includeAffixes: true,
  limit: 5,
};

function optionAffixType(option) {
  return option.affixType ?? option.slotInfo?.affixType ?? null;
}

const ring = { category: 'accessory.ring', baseName: 'Iron Ring', limitBaseType: true, league: 'Standard' };
const rarity = 'explicit.stat_3917489142';

test('all verified equipment stats keep both sides, including hybrid components, independent of cache order', () => {
  const { mods, links } = readTradeAffixInputs(ctx);
  const shared = new Map();
  for (const [slug, pools] of Object.entries(mods.payload.classes)) {
    for (const pool of ['normal', 'desecrated']) for (const row of pools[pool] ?? []) {
      const link = links.payload.links[affixLinkKey(pool, row)];
      if (!link || ![1, 2].includes(row.g)) continue;
      for (const part of link.parts) {
        const key = slug + '/' + part.id;
        const sides = shared.get(key) ?? new Set();
        sides.add(row.g === 1 ? 'prefix' : 'suffix');
        shared.set(key, sides);
      }
    }
  }
  const both = [];
  for (const [key, sides] of shared) {
    if (sides.size !== 2) continue;
    both.push(key);
    const [slug, query] = key.split('/');
    const input = { slug, lockPoolSlug: true, query, availableOnly: true };
    const option = affixType => searchTradeStats(ctx, { ...input, affixType }).items.find(x => x.id === query);
    const suffix = option('suffix');
    const all = option('');
    const prefix = option('prefix');
    assert.equal(prefix.slotInfo.affixType, 'prefix', key);
    assert.equal(suffix.slotInfo.affixType, 'suffix', key);
    assert.deepEqual(all.sideLadders.prefix.tiers, prefix.tierLadder.tiers, key);
    assert.deepEqual(all.sideLadders.suffix.tiers, suffix.tierLadder.tiers, key);
    assert.equal(all.tierLadder.combinedMaxRoll, prefix.slotInfo.maxRoll + suffix.slotInfo.maxRoll, key);
  }
  assert.ok(both.includes('Rings/' + rarity));
  assert.ok(both.includes('Boots_dex/explicit.stat_915769802'));
  assert.ok(both.includes('Bows/explicit.stat_803737631'));
});

test('manual ring rarity choices survive re-evaluation, saved drafts and compile to a single total', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'poe2-shared-stat-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const local = { ...ctx, dataDir };
  const stats = ['prefix', 'suffix'].map(side => {
    const found = searchTradeStats(local, { ...ring, query: '稀有度', domain: 'explicit', availableOnly: true, affixType: side });
    const [item] = found.items;
    assert.equal(item.id, rarity);
    assert.equal(item.affixType, side);
    assert.equal(found.categories.find(c => c.id === 'other').availableCount, 1);
    return { rowId: side, statId: item.id, domain: item.domain, affixType: item.affixType, matchMethod: item.matchMethod,
      min: side === 'prefix' ? 17 : 16, max: side === 'prefix' ? 19 : 18 };
  });
  const spec = { ...ring, stats };
  const { item } = await upsertTradeWishlistItem(local, { spec });
  const saved = (await listTradeWishlist(local)).items.find(entry => entry.id === item.id);
  const refreshed = evaluateTradeStats(saved.spec, local).stats;
  assert.deepEqual(refreshed.map(r => r.group), ['prefix', 'suffix']);
  assert.deepEqual(refreshed[1].tierLadder.tiers.map(r => [r.min, r.max, r.ilvlReq]), [[15, 18, 40], [11, 14, 24], [6, 10, 3]]);
  const compiled = compileTradeLink({ ...ring, stats: refreshed }, local);
  assert.deepEqual(compiled.queryPayload.query.stats[0].filters, [{ id: rarity, value: { min: 33, max: 37 } }]);
  assert.deepEqual([compiled.appliedSummary.prefixCount, compiled.appliedSummary.suffixCount], [1, 1]);
  assert.equal(compileTradeLink({ ...spec, statGroupType: 'count', countMin: 1 }, local).queryPayload.query.stats[0].filters.length, 2);
  assert.equal(compileTradeLink({ ...ring, stats: [{ ...stats[1], min: 19, max: null }] }, local).feasibilityIssues[0].maxRoll, 18);
  assert.equal(searchTradeStats(local, { ...ring, query: 'desecrated.stat_3917489142', availableOnly: true }).total, 0);
});

test('imported rarity honours side tags and original roll ranges, marking ambiguous raw pairs', () => {
  for (const [lines, inferred] of [
    [['{suffix}17', '{prefix}18'], false],
    [['{range:1}(15-18)', '{range:0}(16-19)'], false],
    [['17', '18'], true],
  ]) {
    const base = { type: 'Ring', baseName: 'Iron Ring', rarity: 'RARE',
      raw: 'Item Level: 82\nImplicits: 0\n' + lines.map(s => s + '% increased Rarity of Items found').join('\n') };
    const item = { ...base, ...enrichItemAffixes({ rootDir: ctx.baseRoot }, base) };
    const draft = buildTradeDraftFromItem(item, { ctx });
    assert.deepEqual(draft.stats.map(r => [r.group, r.tierLadder.maxRoll, r.tagKeys.includes('inferred_side')]),
      [['prefix', 19, inferred], ['suffix', 18, inferred]]);
    assert.deepEqual(compileTradeLink(draft, ctx).queryPayload.query.stats[0].filters,
      [{ id: rarity, value: { min: draft.stats.reduce((sum, s) => sum + s.min, 0) } }]);
  }
});

test('stat catalog filters prefixes and suffixes before paging', () => {
  const all = searchTradeStats(ctx, target);
  const prefixes = searchTradeStats(ctx, { ...target, affixType: 'prefix' });
  const suffixes = searchTradeStats(ctx, { ...target, affixType: 'suffix' });

  assert.ok(prefixes.total > 0);
  assert.ok(suffixes.total > 0);
  assert.ok(prefixes.total < all.total);
  assert.ok(suffixes.total < all.total);
  assert.ok(prefixes.options.every(option => optionAffixType(option) === 'prefix'));
  assert.ok(suffixes.options.every(option => optionAffixType(option) === 'suffix'));

  const nextPrefixPage = searchTradeStats(ctx, {
    ...target,
    affixType: 'prefix',
    offset: prefixes.nextOffset,
  });
  assert.equal(nextPrefixPage.total, prefixes.total);
  assert.ok(nextPrefixPage.options.every(option => optionAffixType(option) === 'prefix'));
});
