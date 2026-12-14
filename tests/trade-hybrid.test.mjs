import assert from 'node:assert/strict';
import { mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { groupTradeStats } from '../dist/trade-stat-groups.js';
import { enrichItemAffixes } from '../mod-affixes.mjs';
import { buildTradeDraftFromItem, compileTradeLink, searchTradeAffixes } from '../trade-search.mjs';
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
