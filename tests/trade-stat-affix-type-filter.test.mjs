import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { searchTradeStats } from '../trade-search.mjs';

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
