import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeEquipmentAffixDiff,
  formatStatDelta,
  resistOverCapForPhase,
  statCategoryForKey,
  statToneForKey,
  summarizeSimRows,
} from '../dist/equipment-diff-panel.js';

test('statToneForKey and statCategoryForKey map known stats and fall back cleanly for future keys', () => {
  assert.equal(statToneForKey('CombinedDPS'), 'dps');
  assert.equal(statToneForKey('TotalEHP'), 'ehp');
  assert.equal(statToneForKey('Life'), 'life');
  assert.equal(statToneForKey('EnergyShield'), 'es');
  assert.equal(statToneForKey('Mana'), 'mana');
  assert.equal(statToneForKey('Spirit'), 'spirit');
  assert.equal(statToneForKey('Armour'), 'defence');
  assert.equal(statToneForKey('Evasion'), 'evasion');
  assert.equal(statToneForKey('FireResist'), 'fire');
  assert.equal(statToneForKey('ColdResist'), 'cold');
  assert.equal(statToneForKey('LightningResist'), 'lightning');
  assert.equal(statToneForKey('ChaosResist'), 'chaos');

  // Dynamic fallback for hypothetical keys added by backend later
  assert.equal(statToneForKey('SpellFireDPS'), 'fire');
  assert.equal(statToneForKey('ColdPenetration'), 'cold');
  assert.equal(statToneForKey('FutureWardMaximumHitTaken'), 'defence');
  assert.equal(statToneForKey('FutureSpiritRegen'), 'spirit');

  assert.equal(statCategoryForKey('CombinedDPS'), 'hero');
  assert.equal(statCategoryForKey('TotalEHP'), 'hero');
  assert.equal(statCategoryForKey('PhysicalMaximumHitTaken'), 'maxHit');
  assert.equal(statCategoryForKey('FutureWardMaximumHitTaken'), 'maxHit');
  assert.equal(statCategoryForKey('Life'), 'resources');
  assert.equal(statCategoryForKey('FireResist'), 'defence');
  assert.equal(statCategoryForKey('ManaCost'), 'offence');
  assert.equal(statCategoryForKey('Str'), 'attributes');
  assert.equal(statCategoryForKey('MysteryStatXYZ'), 'other');
});

test('formatStatDelta handles DPS %, Resist pp, CritMultiplier x, ManaCost polarity, and flat rows', () => {
  const dps = formatStatDelta({ key: 'CombinedDPS', before: 200000, after: 220000, delta: 20000 }, 'cn');
  assert.equal(dps.direction, 'up');
  assert.equal(dps.pctText, '+10%');
  assert.match(dps.deltaText, /\+20,000 \(\+10%\)/);

  const res = formatStatDelta({ key: 'FireResist', before: 70, after: 65, delta: -5 }, 'tw');
  assert.equal(res.suffix, '%');
  assert.equal(res.direction, 'down');
  assert.equal(res.deltaText, '-5 點');

  const crit = formatStatDelta({ key: 'CritMultiplier', before: 2.5, after: 3.1, delta: 0.6 }, 'en');
  assert.equal(crit.suffix, '×');
  assert.equal(crit.direction, 'up');
  assert.equal(crit.deltaText, '+0.6×');

  const manaUp = formatStatDelta({ key: 'ManaCost', before: 20, after: 26, delta: 6 }, 'cn');
  assert.equal(manaUp.isLowerBetter, true);
  assert.equal(manaUp.direction, 'down');

  const manaDown = formatStatDelta({ key: 'ManaCost', before: 26, after: 20, delta: -6 }, 'cn');
  assert.equal(manaDown.direction, 'up');

  const flat = formatStatDelta({ key: 'Life', before: 1810, after: 1810, delta: 0 }, 'cn');
  assert.equal(flat.direction, 'flat');
  assert.equal(flat.deltaText, '0');

  const maxHit = formatStatDelta({ key: 'FireMaximumHitTaken', before: 10000, after: 11500, delta: 1500 }, 'cn');
  assert.equal(maxHit.pctText, '+15%');

  const summary = summarizeSimRows([
    { key: 'CombinedDPS', before: 100, after: 120, delta: 20 },
    { key: 'Life', before: 1000, after: 950, delta: -50 },
    { key: 'ManaCost', before: 20, after: 15, delta: -5 },
    { key: 'EnergyShield', before: 500, after: 500, delta: 0 },
  ]);
  assert.deepEqual(summary, { up: 2, down: 1, flat: 1, changed: 3, total: 4 });
});

test('computeEquipmentAffixDiff compares equipped item against editable card (same, changed, added, removed, meta)', () => {
  const equipped = {
    baseName: 'Hexer Robe',
    bases: { en: 'Hexer Robe', tw: '符鍛惡毒長袍' },
    quality: 20,
    itemLevel: 67,
    sockets: 'S S',
    affixData: {
      groups: {
        implicits: [
          { linesByLang: { en: ['40% increased Runic Ward'], tw: ['增加40%符文保護'] } },
        ],
        prefixes: [
          { linesByLang: { en: ['+72 to maximum Energy Shield'], tw: ['+72最大能量護盾'] }, tier: 4 },
          { linesByLang: { en: ['57% increased Energy Shield'], tw: ['增加57%能量護盾'] }, tier: 5 },
          { linesByLang: { en: ['+56 to Spirit'], tw: ['+56精魂'] }, tier: 2 },
        ],
        suffixes: [
          { linesByLang: { en: ['+34% to Fire Resistance'], tw: ['+34%火焰抗性'] }, tier: 3 },
          { linesByLang: { en: ['+23% to Cold Resistance'], tw: ['+23%冰冷抗性'] }, tier: 5 },
        ],
        others: [],
      },
    },
  };

  const card = {
    baseName: 'Hexer Robe',
    baseLocalized: '符鍛惡毒長袍',
    quality: 20,
    itemLevel: 67,
    sockets: 'S S',
    implicits: [
      { id: 'i_1', enabled: true, templateEn: '#% increased Runic Ward', templateLoc: '增加#%符文保護', values: ['40'] },
    ],
    prefixes: [
      { id: 'p_1', enabled: true, templateEn: '+# to maximum Energy Shield', templateLoc: '+#最大能量護盾', values: ['100'], tier: 3 },
      { id: 'p_2', enabled: true, templateEn: '#% increased Energy Shield', templateLoc: '增加#%能量護盾', values: ['57'], tier: 5 },
      { id: 'p_3', enabled: true, templateEn: '+# to Spirit', templateLoc: '+#精魂', values: ['56'], tier: 2 },
      { id: 'p_4', enabled: false, templateEn: '+# to maximum Life', templateLoc: '+#最大生命', values: ['80'] }, // disabled ignored
    ],
    suffixes: [
      { id: 's_1', enabled: true, templateEn: '+#% to Fire Resistance', templateLoc: '+#%火焰抗性', values: ['34'], tier: 3 },
      { id: 's_2', enabled: true, templateEn: '+# to Stun Threshold', templateLoc: '暈眩門檻+#', values: ['104'], tier: 5 },
    ],
    others: [],
  };

  const diff = computeEquipmentAffixDiff(equipped, card, 'tw');
  assert.equal(diff.isEmptySlot, false);
  assert.equal(diff.metaDiffs.length, 0);
  assert.equal(diff.counts.changed, 1);
  assert.equal(diff.counts.added, 1);
  assert.equal(diff.counts.removed, 1);
  assert.equal(diff.counts.same, 4);
  assert.equal(diff.changed[0].beforeValuesText, '72');
  assert.equal(diff.changed[0].afterValuesText, '100');
  assert.equal(diff.changed[0].deltaText, '+28');
  assert.equal(diff.changed[0].direction, 'up');
  assert.equal(diff.candidateModStates.get('p_1').state, 'changed');
  assert.equal(diff.candidateModStates.get('p_1').deltaText, '+28');
  assert.equal(diff.candidateModStates.get('s_2').state, 'added');
  assert.equal(diff.candidateModStates.get('p_2').state, 'same');
  assert.equal(diff.candidateModStates.has('p_4'), false);
  assert.match(diff.removed[0].mod.displayText, /冰冷抗性/);
});

test('computeEquipmentAffixDiff supports empty slot, duplicate mods, and item-vs-item meta diffs', () => {
  const card = {
    baseName: 'Ruby',
    prefixes: [{ id: 'p_1', enabled: true, templateEn: '#% increased Fire Damage', templateLoc: '增加#%火焰傷害', values: ['15'] }],
    suffixes: [],
    implicits: [],
    others: [],
  };
  const emptyDiff = computeEquipmentAffixDiff(null, card, 'tw');
  assert.equal(emptyDiff.isEmptySlot, true);
  assert.equal(emptyDiff.counts.added, 1);
  assert.equal(emptyDiff.counts.removed, 0);
  assert.equal(emptyDiff.counts.changed, 0);

  const itemA = {
    baseName: 'Iron Ring',
    properties: ['Item Level: 60', 'Quality: +10%', 'Energy Shield: 200'],
    affixData: {
      groups: {
        prefixes: [
          { linesByLang: { en: ['+10 to maximum Life'] } },
          { linesByLang: { en: ['+10 to maximum Life'] } },
        ],
        suffixes: [],
        implicits: [],
        others: [],
      },
    },
  };
  const itemB = {
    baseName: 'Ruby Ring',
    properties: ['Item Level: 75', 'Quality: +20%', 'Energy Shield: 260'],
    affixData: {
      groups: {
        prefixes: [
          { linesByLang: { en: ['+10 to maximum Life'] } },
          { linesByLang: { en: ['+25 to maximum Life'] } },
        ],
        suffixes: [],
        implicits: [],
        others: [],
      },
    },
  };
  const pairDiff = computeEquipmentAffixDiff(itemA, itemB, 'cn');
  assert.equal(pairDiff.counts.same, 1);
  assert.equal(pairDiff.counts.changed, 1);
  assert.equal(pairDiff.changed[0].deltaText, '+15');
  assert.equal(pairDiff.counts.added, 0);
  assert.equal(pairDiff.counts.removed, 0);
  assert.ok(pairDiff.metaDiffs.some(m => m.key === 'base'));
  assert.ok(pairDiff.metaDiffs.some(m => m.key === 'quality' && m.delta === '+10%'));
  assert.ok(pairDiff.metaDiffs.some(m => m.key === 'ilvl' && m.delta === '+15'));
  assert.ok(pairDiff.metaDiffs.some(m => m.key === 'def_es' && m.delta === '+60'));
});

test('resistOverCapForPhase uses backend overcap first and never fabricates changed after-swap overcap', () => {
  const build = { summary: { defence: { FireResistOverCap: 5, ColdResistOverCap: 4, LightningResistOverCap: 0 } } };
  const result = {
    beforeStats: { FireResistOverCap: 8 },
    afterStats: { FireResistOverCap: 12 },
  };
  assert.equal(resistOverCapForPhase('FireResist', 'before', { delta: 0 }, result, build), 8);
  assert.equal(resistOverCapForPhase('FireResist', 'after', { delta: 10 }, result, build), 12);
  // Falls back to build summary for before phase or unchanged after phase
  assert.equal(resistOverCapForPhase('ColdResist', 'before', { delta: -5 }, {}, build), 4);
  assert.equal(resistOverCapForPhase('ColdResist', 'after', { delta: 0 }, {}, build), 4);
  // Never fabricates after-swap overcap if resist changed and backend didn't supply it
  assert.equal(resistOverCapForPhase('ColdResist', 'after', { delta: -5 }, {}, build), null);
  assert.equal(resistOverCapForPhase('LightningResist', 'before', { delta: 0 }, {}, build), null);
  // Non-resist keys return null
  assert.equal(resistOverCapForPhase('Life', 'before', { delta: 0 }, result, build), null);
});
