import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { enrichItemAffixes } from '../mod-affixes.mjs';
import { buildTradeDraftFromItem, compileTradeLink, getTradeUniqueTemplate } from '../trade-search.mjs';

const ctx = { baseRoot: fileURLToPath(new URL('..', import.meta.url)) };

const uniqueCases = [
  ["Berek's Pass", '2626360934', null],
  ['Facebreaker', '627896047', null],
  ['Font of Power', '603021645', '20'],
  ['Gravebind', '1602191394', '20'],
  ['Heroic Tragedy', '3418580811|23', '100–8000'],
  ['Olrovasara', '3538915253', '500'],
  ['Queen of the Forest', '3881997959', '600'],
  ['Rampart Raptor', '842299438', '100'],
  ['Reverie', '1580426064', null],
  ['Sire of Shards', '1013492127', '4'],
  ['Surge of the Tide', '2224139044', null],
  // The 1.0 modifier range is 13–127. Legacy imported 0–150 rolls stay searchable below.
  ['The Adorned', '461663422', '13–127'],
  ['The Black Doubt', '2894895028', '10'],
  ['The Flesh Poppet', '885925163', '30'],
  ['The Unleashed', '3492740640', null],
  ['Waveshaper', '3407300125', null],
  ['Window to Paradise', '223138829', null],
  ['Yoke of Suffering', '1509533589', '15–20'],
];

test('bundled multi-line unique modifiers keep their full official stat and roll', () => {
  for (const [name, id, range] of uniqueCases) {
    const statId = `explicit.stat_${id}`;
    const { stats } = getTradeUniqueTemplate(ctx, { name });
    const rows = stats.filter(row => row.candidates.some(x => x.id === statId));
    assert.equal(rows.length, 1, name);
    const [row] = rows;
    assert.equal(row.rangeText, range, name);
    const officialLines = row.officialTextByLang.en.split('\n');
    assert.ok(officialLines.length >= 2, name);
    const normalize = text => text.trim().toLowerCase().replace(/\s+/g, ' ');
    assert.ok(normalize(row.textByLang.en).endsWith(normalize(officialLines.at(-1)).split('#').at(-1).trim()), name);
    assert.ok(!stats.some(fragment => fragment !== row && normalize(fragment.textByLang.en) === normalize(officialLines.at(-1))), name);
  }
});

test('the duplicate complete stat on Gravebind requires explicit confirmation', () => {
  const { stats } = getTradeUniqueTemplate(ctx, { name: 'Gravebind' });
  const row = stats.find(value => value.matchStatus === 'ambiguous');
  assert.deepEqual(row.candidates.map(candidate => candidate.id).sort(), [
    'explicit.stat_1602191394', 'explicit.stat_2261942307',
  ]);
  const result = compileTradeLink({ realm: 'intl', league: 'Standard', stats: [{ ...row, enabled: true, min: 20 }] }, ctx);
  assert.equal(result.requiresConfirmation, true);
  assert.equal(result.unresolvedFilters.length, 1);
});

test('an imported Adorned compiles one numeric filter and keeps its corruption separate', () => {
  const item = {
    rarity: 'UNIQUE', title: 'The Adorned', baseName: 'Diamond', type: 'Jewel',
    raw: [
      'Implicits: 1',
      '{corrupted}14% reduced Global Physical Damage',
      '150% increased Effect of Jewel Socket Passive Skills',
      'containing Corrupted Magic Jewels',
    ].join('\n'),
  };
  const draft = buildTradeDraftFromItem({ ...item, ...enrichItemAffixes({ rootDir: ctx.baseRoot }, item) }, { ctx, league: 'Standard' });
  assert.equal(draft.stats.length, 2);
  assert.notEqual(draft.stats[0].group, 'unique');
  const row = draft.stats[1];
  assert.equal(row.statId, 'explicit.stat_461663422');
  assert.equal(row.min, 150);
  assert.match(row.textByLang.tw, /150/);
  assert.match(row.textByLang.cn, /150/);
  const result = compileTradeLink({ ...draft, stats: [{ ...row, enabled: true, min: 120 }] }, ctx);
  assert.deepEqual(result.queryPayload.query.stats[0].filters, [{ id: row.statId, value: { min: 120 } }]);
});

test('an actual multiline socketable uses the roll rather than the fixed duration', () => {
  const lines = ['On Hitting an enemy, gains maximum added Lightning damage equal to', "the enemy's Power for 20 seconds, up to a total of 120"];
  for (const rows of [lines, [lines.join(' ')]]) {
    const implicits = rows.map(text => ({ text, tagKeys: ['rune'], affixType: 'rune' }));
    const item = { rarity: 'RARE', type: 'One Handed Mace', affixes: { implicits } };
    const { stats } = buildTradeDraftFromItem(item, { ctx });
    assert.equal(stats.length, 1);
    assert.equal(stats[0].statId, 'rune.stat_3538915253');
    assert.deepEqual(stats[0].actualValues, [120]);
  }
});

test('independent rare hybrid filters keep separate values and share one slot', () => {
  const item = {
    rarity: 'RARE', type: 'Boots', baseName: 'Sorcerer Boots',
    affixes: { prefixes: [{ affixType: 'prefix', lines: ['40% increased Energy Shield', '+120 to Stun Threshold'] }] },
  };
  const draft = buildTradeDraftFromItem(item, { ctx });
  assert.deepEqual(draft.stats.map(row => row.min), [40, 120]);
  assert.equal(new Set(draft.stats.map(row => row.statId)).size, 2);
  assert.ok(draft.stats.every(row => row.isHybridPart && row.hybridGroupId === draft.stats[0].hybridGroupId));
});
