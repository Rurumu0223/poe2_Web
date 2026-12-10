import assert from 'node:assert/strict';
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { compileTradeLink, searchTradeStats } from '../trade-search.mjs';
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
