import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { evaluateTradeStats, searchTradeStats } from '../trade-search.mjs';

const ctx = { baseRoot: fileURLToPath(new URL('..', import.meta.url)) };
const target = { category: 'armour.gloves', includeAffixes: true };

test('stat pages expose the full search, including hybrids, without duplicate or unreachable entries', () => {
  const options = [];
  let offset = 0;
  let total;
  do {
    const page = searchTradeStats(ctx, { query: 'life', ...target, limit: 37, offset });
    total ??= page.total;
    assert.equal(page.total, total);
    assert.equal(page.offset, offset);
    options.push(...page.options);
    offset = page.nextOffset;
  } while (offset != null);
  assert.ok(total > 80);
  assert.equal(options.length, total);
  assert.equal(new Set(options.map(item => `${item.kind || 'stat'}:${item.id}`)).size, total);
  assert.ok(options.some(item => item.kind === 'affix'));
  const all = searchTradeStats(ctx, { ...target, limit: 1 });
  assert.ok(all.total > 9000);
  assert.equal(searchTradeStats(ctx, { ...target, limit: 1, offset: all.total - 1 }).nextOffset, null);
});

test('matching stats are prioritised across the complete catalogue before pagination', () => {
  const first = searchTradeStats(ctx, { ...target, limit: 80 });
  assert.ok(first.availableTotal > 80);
  assert.ok(first.options.every(item => item.slotInfo.poolChecked && item.slotInfo.available));
  const matched = searchTradeStats(ctx, { ...target, availableOnly: true });
  assert.equal(matched.total, first.availableTotal);
  assert.equal(matched.poolScoped, true);
  assert.ok(matched.options.every(item => item.slotInfo.poolChecked && item.slotInfo.available));
});

test('subtype pool locks and exact bases use the same stat evaluation as editable rows', () => {
  for (const scope of [
    { slug: 'Boots_int', lockPoolSlug: true },
    { slug: 'Boots_str', lockPoolSlug: true },
    { baseName: 'Sekhema Sandals', limitBaseType: true },
  ]) {
    const input = { query: 'energy shield', category: 'armour.boots', ...scope };
    const result = searchTradeStats(ctx, { ...input, limit: 80 });
    const energy = result.items.find(item => item.id === 'explicit.stat_4015621042');
    assert.ok(energy);
    assert.equal(energy.slotInfo.available, scope.slug !== 'Boots_str');
    const evaluated = evaluateTradeStats({ ...input, stats: result.items.map(item => ({ statId: item.id, domain: item.domain,
      officialTextByLang: item.texts })) }, ctx);
    for (let i = 0; i < result.items.length; i++) {
      assert.equal(result.items[i].slotInfo.available, evaluated.stats[i].tierLadder.available);
      assert.equal(result.items[i].slotInfo.maxRoll, evaluated.stats[i].tierLadder.maxRoll);
    }
  }
});

test('categories include non-weapon added damage, plural skill levels, speed, defence and hybrids', () => {
  for (const [statCategory, category, pattern] of [
    ['added_damage', 'armour.gloves', /Adds # to # .*damage/i],
    ['level', 'weapon.wand', /Level of all .*Skills/i],
    ['speed', 'armour.boots', /speed/i],
    ['defence', 'armour.helmet', /armour|evasion|energy shield|ward|block/i],
  ]) {
    const result = searchTradeStats(ctx, { category, statCategory, availableOnly: true });
    assert.ok(result.total > 0, statCategory);
    assert.ok(result.items.some(item => pattern.test(item.texts.en)), statCategory);
    assert.ok(result.items.every(item => item.categoryIds.includes(statCategory)));
    assert.equal(result.total, result.categories.find(item => item.id === statCategory).availableCount);
  }
  const hybrids = searchTradeStats(ctx, { category: 'weapon.onesword', statCategory: 'hybrid', includeAffixes: true });
  assert.ok(hybrids.total > 0);
  assert.ok(hybrids.options.every(item => item.kind === 'affix' && item.parts.length > 1));
});

test('mixed-language search and complete hybrid identities survive category browsing', () => {
  const mixed = searchTradeStats(ctx, { query: '护盾 energy', category: 'armour.helmet', statCategory: 'defence' });
  assert.ok(mixed.items.some(item => item.id === 'explicit.stat_4015621042'));
  const [hybrid] = searchTradeStats(ctx, { query: '物理＋命中', category: 'weapon.onesword',
    statCategory: 'hybrid', includeAffixes: true }).options;
  assert.deepEqual(hybrid.parts.map(part => part.id), ['explicit.stat_1509134228', 'explicit.stat_691932474']);
  assert.ok(hybrid.affixLinkKey);
  assert.ok(hybrid.parts.every(part => part.tierLadder.available));
  assert.equal(searchTradeStats(ctx, { query: '物理＋命中', ...target }).total, 0);
});

test('unspecified pools and generic unique searches do not claim a base pool match', () => {
  for (const input of [{}, { category: 'armour.gloves', isUnique: true }]) {
    const result = searchTradeStats(ctx, { ...input, query: 'speed', includeAffixes: true });
    assert.equal(result.poolScoped, false);
    assert.equal(result.availableTotal, 0);
    assert.ok(result.options.every(item => !item.slotInfo?.poolChecked));
  }
  const [exclusive] = searchTradeStats(ctx, { query: 'explicit.stat_888649875' }).items;
  assert.ok(exclusive);
  const { stats } = evaluateTradeStats({ rarity: 'unique', category: 'weapon.onesword', stats: [{
    statId: exclusive.id, domain: exclusive.domain, enabled: true, officialTextByLang: exclusive.texts,
  }] }, ctx);
  assert.equal(stats[0].tierLadder.foreignUnique, false);
  assert.equal(stats[0].enabled, true);
});
