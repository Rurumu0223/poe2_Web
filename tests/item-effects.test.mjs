import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { normalizeBuildSnapshot } from '../analysis-snapshot.mjs';
import { affixTagLabel } from '../dist/affix-origin.js';
import { hasBondedModifiers } from '../item-effects.mjs';
import { enrichItemAffixes } from '../mod-affixes.mjs';
import { buildWeaponSetModifierLedgers, extractItemAffixLines } from '../modifier-ledger.mjs';
import { buildTradeDraftFromItem } from '../trade-search.mjs';
import { buildUpgradeProblem } from '../upgrade-planner.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const ctx = { rootDir: root, baseRoot: root, installRoot: root, dataDir: root };

function equipment(type, runes, effects, explicit = [], tree = null) {
  const item = { type, rarity: 'RARE', id: 1 };
  const raw = ['Rarity: RARE', 'Test', type, 'Energy Shield: 42', 'Item Level: 85',
    ...runes.map(name => 'Rune: ' + name), 'Implicits: ' + effects.length,
    ...effects.map(line => '{enchant}{rune}' + line), ...explicit].join('\n');
  return { ...item, ...enrichItemAffixes({ ...ctx, bonded: hasBondedModifiers(tree) }, { ...item, raw }) };
}

function buildFor(item) {
  const slots = [{ name: item.type, selItemId: 1, shown: true }];
  const build = { summary: { build: {} }, equipment: { items: [item], slots } };
  build.modifierLedgers = buildWeaponSetModifierLedgers(build);
  return build;
}

const boots = tree => equipment('Boots', ["Farrul's Rune of the Chase"],
  ['5% increased Movement Speed', 'Bonded: 10% increased Cooldown Recovery Rate'],
  ['35% increased Movement Speed'], tree);

test('inactive bonded effects disappear before equipment, both ledgers, upgrade, snapshot and trade conversion', () => {
  const item = boots({ ascendClassName: 'Shaman', allocatedNodes: [1], nodes: [{ id: 42253, name: 'Wisdom of the Maji' }] });
  const build = buildFor(item);
  assert.equal(item.affixData.groups.implicits.length, 1);
  assert.equal(item.affixData.groups.prefixes.length, 1);
  assert.equal(item.mods.length, 2);
  const draft = buildTradeDraftFromItem(item, { ctx });
  assert.equal(draft.stats.length, 2);
  assert.equal(draft.stats.find(row => row.affixType === 'rune').enabled, false);
  for (const weaponSet of [1, 2]) {
    const ledger = build.modifierLedgers[weaponSet];
    const sources = ledger.rows.flatMap(r => r.groups.equipment.sources);
    assert.equal(sources.filter(s => s.origin?.kind === 'rune').length, 1);
    assert.equal(sources.reduce((n, s) => n + s.rawValue, 0), 40);
    const problem = buildUpgradeProblem({ build, weaponSet });
    assert.doesNotMatch(JSON.stringify([build, normalizeBuildSnapshot(build), draft, problem]), /bonded|cooldown recovery/i);
  }
});

test('an allocated grant enables the same stat as an ordinary modifier, once, with its own source', () => {
  assert.equal(hasBondedModifiers(null), false);
  assert.equal(hasBondedModifiers({ ascendancyNotables: [{ name: 'Wisdom of the Maji' }] }), true);
  const item = boots({ allocatedNodes: [42253] });
  const bonded = item.affixData.groups.implicits[1];
  assert.deepEqual(bonded.tagKeys, ['bonded']);
  assert.equal(bonded.text, '10% increased Cooldown Recovery Rate');
  assert.equal(bonded.origin.grantedBy, 'Wisdom of the Maji');
  const build = buildFor(item);
  const row = build.modifierLedgers[1].rows.find(r => r.rowKey === 'mod:cdr_inc:increased:%:global|perm');
  assert.equal(row.groups.equipment.value, 10);
  assert.doesNotMatch(row.rowKey, /bonded/);
  assert.equal(buildUpgradeProblem({ build }).baselineValues[row.rowKey], 10);
  assert.equal(buildTradeDraftFromItem(item, { ctx }).stats.find(r => r.origin?.kind === 'bonded').enabled, false);
});

test('Fox Idol only grants bonded effects to other idols on this body armour', () => {
  const item = equipment('Body Armour', ['Fox Idol', 'Rabbit Idol', 'Greater Iron Rune'], [
    'Other Idols socketed in this item gain the benefits of their Bonded modifiers',
    'Bonded: +5% to Quality of all Skills',
    'Bonded: 10% increased Quantity of Gold Dropped by Slain Enemies',
    'Bonded: +20 to maximum Life',
  ]);
  const active = item.affixData.groups.implicits.filter(a => a.origin.kind === 'bonded');
  assert.deepEqual(active.map(a => a.origin.names.en), ['Rabbit Idol']);
  assert.equal(active[0].origin.grantedBy, 'Fox Idol');
  assert.equal(boots().affixData.groups.implicits.length, 1);
});

test('socket names, slot effects, origin links and combined rolls remain independent of raw line order', () => {
  const rune = "Hedgewitch Assandra's Rune of Wisdom";
  const item = equipment('Staff', ['Greater Iron Rune', rune], [
    '+1 to Level of all Spell Skills', '18% increased Physical Damage',
    '18% increased Armour, Evasion and Energy Shield', '50% increased Spell Damage',
  ]);
  const [second, first] = item.affixData.groups.implicits;
  assert.equal(item.mods.length, 2);
  assert.equal(second.origin.names.en, rune);
  assert.deepEqual(second.origin.socketIndexes, [2]);
  assert.match(second.dbUrls.en, /Hedgewitch_Assandras_Rune_of_Wisdom$/);
  assert.match(first.dbUrls.en, /Greater_Iron_Rune/);
  assert.equal(affixTagLabel('符文', 'rune', first.origin, 'cn'), first.origin.names.cn);
  const armour = equipment('Body Armour', ['Warding Rune of Reinforcement', 'Warding Rune of Reinforcement'],
    ['40% increased Runic Ward', 'Bonded: Gain 4% of maximum Life as Extra maximum Runic Ward']);
  assert.deepEqual(armour.affixData.groups.implicits[0].origin.socketIndexes, [1, 2]);
  assert.deepEqual(armour.affixData.groups.implicits[0].values, [40]);
  assert.equal(armour.mods.length, 1);
});

test('a PoB craft marker takes precedence over a matching ordinary roll, inferred currency names are qualified', () => {
  const helmet = equipment('Helmet', [], [], ['{desecrated}+37 to maximum Life',
    '{essence}+35 to maximum Life', '+36 to maximum Life', '{desecrated}32% increased Presence Area of Effect']);
  const byValue = new Map(Object.values(helmet.affixData.groups).flat().map(a => [a.values[0], a]));
  assert.equal(byValue.get(37).origin.kind, 'desecrated');
  assert.equal(byValue.get(37).origin.names, undefined);
  assert.equal(byValue.get(35).origin.names.en, 'Lesser Essence of the Body');
  assert.match(byValue.get(35).dbUrls.cn, /Lesser_Essence_of_the_Body/);
  assert.equal(byValue.get(36).origin, undefined);
  assert.equal(byValue.get(32).origin.names.en, 'of Amanamu');
  const armour = equipment('Body Armour', [], [], ['{crafted}27% increased Runic Ward']);
  const alloy = Object.values(armour.affixData.groups).flat()[0];
  assert.deepEqual(alloy.tagKeys, ['alloy']);
  assert.equal(alloy.origin.evidence, 'inferred');
  assert.match(affixTagLabel('合金', 'alloy', alloy.origin, 'cn'), /可能来自君王合金/);
});

test('same-stat values from other slots are rejected without losing an aggregate equal to another slot value', () => {
  const single = equipment('Boots', ['Mind Rune'], ['+60 to maximum Mana', '+30 to maximum Mana']);
  assert.deepEqual(single.mods, ['{enchant}{rune}+30 to maximum Mana']);
  const pair = equipment('Boots', ['Mind Rune', 'Mind Rune'], ['+60 to maximum Mana']);
  assert.deepEqual(pair.affixData.groups.implicits[0].values, [60]);
  assert.deepEqual(pair.affixData.groups.implicits[0].origin.socketIndexes, [1, 2]);
});

test('a dedicated buckler effect overrides a generic shield effect, caster stats coexist with staff-only bonded rows', () => {
  const tree = { allocatedNodes: [42253] };
  const buckler = equipment('Buckler', ['Idol of Silk'], ['Bonded: +3% to maximum Block chance', 'Bonded: 30% increased Parry Range'], [], tree);
  assert.deepEqual(buckler.affixData.groups.implicits.map(a => a.text), ['30% increased Parry Range']);
  const staff = equipment('Staff', ['Robust Rune'], ['+9 to Strength', 'Bonded: +100 to Armour'], [], tree);
  assert.deepEqual(staff.affixData.groups.implicits.map(a => a.text), ['+9 to Strength', '+100 to Armour']);
});

test('selected variants, empty sockets and legacy raw fallbacks cannot leak disabled lines', () => {
  const item = enrichItemAffixes(ctx, { type: 'Boots', rarity: 'UNIQUE', raw: [
    'Selected Variant: 2', 'Rune: None', 'Implicits: 3', '{rune}5% increased Movement Speed',
    '{variant:1}+20 to maximum Life', '{variant:2,3}+30 to maximum Life',
    '{variant:1}+15 to Strength', '{variant:2}+12 to Dexterity',
  ].join('\n') });
  assert.equal(item.affixData.groups.implicits[0].text, '+30 to maximum Life');
  assert.equal(item.affixData.groups.others[0].text, '+12 to Dexterity');
  assert.equal(item.mods.length, 2);
  const legacy = { mods: ['{rune}Bonded: +20 to maximum Life'] };
  assert.deepEqual(extractItemAffixLines(legacy), []);
  legacy.affixData = { groups: { implicits: [{ text: 'Bonded: +20 to maximum Life', tagKeys: ['rune', 'bonded'] }] } };
  assert.deepEqual(extractItemAffixLines(legacy), []);
  assert.deepEqual(buildTradeDraftFromItem(legacy, { ctx }).stats, []);
});
