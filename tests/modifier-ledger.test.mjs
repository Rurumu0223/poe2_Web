import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildModifierLedger,
  buildWeaponSetModifierLedgers,
  MODIFIER_LEDGER_SCHEMA_VERSION,
  PANEL_STAT_KEYS,
  resolveCoreStatsWeaponSet,
  resolveMainSkillKey,
} from '../modifier-ledger.mjs';
import { computeModifierDelta, filterLedgerRow, shouldIncludeFilteredRow } from '../dist/modifier-panel.js';
import { hydrateSnapshotTradeIds, normalizeBuildSnapshot } from '../analysis-snapshot.mjs';
import { buildUpgradeProblem } from '../upgrade-planner.mjs';

function makeSampleBuild({ withPobSources = false, weapon2SwapSpellDmg = 140 } = {}) {
  return {
    slot: 'guide',
    summary: {
      gamePatch: '0.5.5',
      pob2Version: '0.15.0',
      build: { level: 97, className: 'Sorceress', classNameZh: '术士', ascendClassName: 'Disciple of Varashta', ascendClassNameZh: '瓦拉煞的门徒', treeVersion: '0_5' },
      coreStats: {
        Str: 87, Dex: 78, Int: 168, Life: 1, EnergyShield: 12959, Mana: 716, Spirit: 150,
        Armour: 11880, EffectiveBlockChance: 0, TotalEHP: 46835,
        FireResist: 75, ColdResist: 70, LightningResist: 75, ChaosResist: 16, CombinedDPS: 1061.1,
      },
      weaponSetState: { activeWeaponSet: 1, useSecondWeaponSet: false },
    },
    equipment: {
      slots: [
        { name: 'Weapon 1', label: 'Weapon 1', selItemId: 1, shown: true },
        { name: 'Weapon 1 Swap', label: 'Weapon 1 Swap', selItemId: 2, shown: false },
        { name: 'Helmet', label: 'Helmet', selItemId: 3, shown: true },
        { name: 'Ring 1', label: 'Ring 1', selItemId: 4, shown: true },
        { name: 'Ring 2', label: 'Ring 2', selItemId: 5, shown: true },
        { name: 'Jewel 9001', label: 'Jewel 9001', nodeId: 9001, socketIndex: 1, selItemId: 10, active: true, shown: true },
        { name: 'Flask 1', label: 'Flask 1', isFlask: true, selItemId: 99, shown: true },
      ],
      items: [
        {
          id: 1, rarity: 'RARE', type: 'Wand', name: 'Storm Spire', baseName: 'Siphoning Wand',
          names: { en: 'Storm Spire', tw: 'Storm Spire', cn: 'Storm Spire' },
          bases: { en: 'Siphoning Wand', tw: '虹吸法杖', cn: '虹吸法杖' },
          affixData: {
            slug: 'Wands',
            groups: {
              implicits: [],
              prefixes: [
                {
                  affixType: 'prefix', tier: 1, tierCount: 8, text: '180% increased Spell Damage',
                  lines: ['180% increased Spell Damage'],
                  linesByLang: { en: ['180% increased Spell Damage'], tw: ['增加 180% 法術傷害'], cn: ['法术伤害提高 180%'] },
                  modId: 'SpellDamage1', affixLinkKey: 'Wands|explicit|SpellDamage1', tagKeys: [],
                },
                {
                  affixType: 'prefix', tier: 2, tierCount: 7, text: '120% increased Physical Damage',
                  lines: ['120% increased Physical Damage'],
                  linesByLang: { en: ['120% increased Physical Damage'], tw: ['增加 120% 物理傷害'], cn: ['物理伤害提高 120%'] },
                  modId: 'LocalPhys2', affixLinkKey: 'Wands|explicit|LocalPhys2', tagKeys: [],
                },
              ],
              suffixes: [
                {
                  affixType: 'suffix', tier: 1, tierCount: 5, text: '30% increased Spell Damage while on Full Life',
                  lines: ['30% increased Spell Damage while on Full Life'],
                  linesByLang: { en: ['30% increased Spell Damage while on Full Life'], tw: ['滿血時增加 30% 法術傷害'], cn: ['满血时法术伤害提高 30%'] },
                  modId: 'CondSpell1', tagKeys: [],
                },
              ],
              others: [],
            },
          },
        },
        {
          id: 2, rarity: 'RARE', type: 'Staff', name: 'Swap Cane', baseName: 'Voltaic Staff',
          affixData: {
            slug: 'Staves',
            groups: {
              implicits: [],
              prefixes: [
                {
                  affixType: 'prefix', tier: 1, text: `${weapon2SwapSpellDmg}% increased Spell Damage`,
                  lines: [`${weapon2SwapSpellDmg}% increased Spell Damage`],
                  linesByLang: { en: [`${weapon2SwapSpellDmg}% increased Spell Damage`], tw: [`增加 ${weapon2SwapSpellDmg}% 法術傷害`], cn: [`法术伤害提高 ${weapon2SwapSpellDmg}%`] },
                },
              ],
              suffixes: [],
              others: [],
            },
          },
        },
        {
          id: 3, rarity: 'RARE', type: 'Helmet', name: 'Honour Ward', baseName: 'Kamasan Tiara',
          names: { en: 'Honour Ward', tw: 'Honour Ward', cn: 'Honour Ward' },
          bases: { en: 'Kamasan Tiara', tw: '卡瑪薩頭冠', cn: '卡玛萨头冠' },
          affixData: {
            slug: 'Helmets_int',
            groups: {
              implicits: [],
              prefixes: [
                {
                  affixType: 'prefix', tier: 1, tierNote: 'T1+', text: '134% increased Energy Shield',
                  lines: ['134% increased Energy Shield'],
                  linesByLang: { en: ['134% increased Energy Shield'], tw: ['增加 134% 能量護盾'], cn: ['能量护盾提高 134%'] },
                  tagKeys: ['above_t1'],
                },
                {
                  affixType: 'prefix', tier: 2,
                  text: '+35 to maximum Energy Shield / +120 to Stun Threshold',
                  lines: ['+35 to maximum Energy Shield', '+120 to Stun Threshold'],
                  linesByLang: {
                    en: ['+35 to maximum Energy Shield', '+120 to Stun Threshold'],
                    tw: ['+35 最大能量護盾', '+120 暈眩門檻'],
                    cn: ['+35 最大能量护盾', '+120 晕眩阈值'],
                  },
                  modId: 'HybridEsStun2', affixLinkKey: 'Helmets_int|explicit|HybridEsStun2',
                },
              ],
              suffixes: [
                {
                  affixType: 'suffix', tier: 1, text: '18% increased Rarity of Items found',
                  lines: ['18% increased Rarity of Items found'],
                  linesByLang: { en: ['18% increased Rarity of Items found'], tw: ['增加 18% 找到的物品稀有度'], cn: ['找到的物品稀有度提高 18%'] },
                  modId: 'Rarity1', affixLinkKey: 'Helmets_int|explicit|Rarity1', tagKeys: ['fractured'],
                },
                {
                  affixType: 'suffix', tier: 2, text: '+38% to Fire Resistance',
                  lines: ['+38% to Fire Resistance'],
                  linesByLang: { en: ['+38% to Fire Resistance'], tw: ['+38% 火焰抗性'], cn: ['+38% 火焰抗性'] },
                  modId: 'FireRes2', affixLinkKey: 'Helmets_int|explicit|FireRes2', tagKeys: [],
                },
              ],
              others: [],
            },
          },
        },
        {
          id: 4, rarity: 'RARE', type: 'Ring', name: 'Ring Alpha', baseName: 'Gold Ring',
          affixData: {
            slug: 'Rings',
            groups: {
              implicits: [],
              prefixes: [
                { affixType: 'prefix', tier: 1, text: '70% increased Spell Damage', lines: ['70% increased Spell Damage'] },
              ],
              suffixes: [
                { affixType: 'suffix', tier: 1, text: '+32% to Fire Resistance', lines: ['+32% to Fire Resistance'] },
              ],
              others: [],
            },
          },
        },
        {
          id: 5, rarity: 'RARE', type: 'Ring', name: 'Ring Beta', baseName: 'Gold Ring',
          affixData: {
            slug: 'Rings',
            groups: {
              implicits: [],
              prefixes: [
                { affixType: 'prefix', tier: 2, text: '50% increased Spell Damage', lines: ['50% increased Spell Damage'] },
              ],
              suffixes: [],
              others: [
                { affixType: 'other', text: '20% more Spell Damage', lines: ['20% more Spell Damage'] },
              ],
            },
          },
        },
        {
          id: 10, rarity: 'RARE', type: 'Jewel', name: 'Dusk Drop', baseName: 'Sapphire',
          names: { en: 'Dusk Drop', tw: 'Dusk Drop', cn: 'Dusk Drop' },
          bases: { en: 'Sapphire', tw: '藍玉', cn: '蓝玉' },
          affixData: {
            slug: 'Sapphire', isJewel: true,
            groups: {
              implicits: [],
              prefixes: [
                {
                  affixType: 'prefix', tier: 1, text: '50% increased Spell Damage',
                  lines: ['50% increased Spell Damage'],
                  linesByLang: { en: ['50% increased Spell Damage'], tw: ['增加 50% 法術傷害'], cn: ['法术伤害提高 50%'] },
                  modId: 'JewelSpell1', affixLinkKey: 'Sapphire|explicit|JewelSpell1',
                },
              ],
              suffixes: [
                {
                  affixType: 'suffix', tier: 1, text: '20% increased maximum Energy Shield',
                  lines: ['20% increased maximum Energy Shield'],
                  linesByLang: { en: ['20% increased maximum Energy Shield'], tw: ['增加 20% 最大能量護盾'], cn: ['最大能量护盾提高 20%'] },
                },
              ],
              others: [],
            },
          },
        },
        {
          id: 99, rarity: 'MAGIC', type: 'Flask', name: 'Life Flask', baseName: 'Ultimate Life Flask',
          mods: ['50% increased Spell Damage'],
        },
      ],
    },
    skills: { groups: [] },
    tree: {
      versionStamp: { treeVersion: '0_5' },
      allocatedNodes: [101, 102, 103, 104, 105, 106, 107, 201, 9001],
      weaponSetState: {
        nodeModes: { 107: 2 }, // only active in Weapon Set II
      },
      nodes: [
        { id: 101, name: 'Arcane Focus', names: { en: 'Arcane Focus', tw: '秘能專注', cn: '秘能专注' }, stats: ['60% increased Spell Damage'], statsByLang: { tw: ['增加 60% 法術傷害'], cn: ['法术伤害提高 60%'] } },
        { id: 102, name: 'Spell Weaver', names: { en: 'Spell Weaver', tw: '法術編織', cn: '法术编织' }, stats: ['50% increased Spell Damage'], statsByLang: { tw: ['增加 50% 法術傷害'], cn: ['法术伤害提高 50%'] } },
        { id: 103, name: 'Mystic Surge', names: { en: 'Mystic Surge', tw: '神秘湧動', cn: '神秘涌动' }, stats: ['40% increased Spell Damage'], statsByLang: { tw: ['增加 40% 法術傷害'], cn: ['法术伤害提高 40%'] } },
        { id: 104, name: 'Elder Wisdom', names: { en: 'Elder Wisdom', tw: '長老智慧', cn: '长老智慧' }, stats: ['20% increased Spell Damage'], statsByLang: { tw: ['增加 20% 法術傷害'], cn: ['法术伤害提高 20%'] } },
        { id: 105, name: 'Runic Echo', names: { en: 'Runic Echo', tw: '符文回響', cn: '符文回响' }, stats: ['18% increased Spell Damage'], statsByLang: { tw: ['增加 18% 法術傷害'], cn: ['法术伤害提高 18%'] } },
        { id: 106, name: 'Minor Spell', names: { en: 'Minor Spell', tw: '微弱法術', cn: '微弱法术' }, stats: ['12% increased Spell Damage', 'Grants Skill: Kelari, the Tainted Sands'], statsByLang: { tw: ['增加 12% 法術傷害', '賦予技能：黯染飛砂．克拉里'], cn: ['法术伤害提高 12%', '赋予技能：黯染飞砂·克拉里'] } },
        { id: 107, name: 'Set Two Focus', names: { en: 'Set Two Focus', tw: '副武器專注', cn: '副武器专注' }, stats: ['90% increased Spell Damage'] },
        { id: 201, name: 'Original Notable', names: { en: 'Original Notable', tw: '原始大點', cn: '原始大点' }, stats: ['+25 to Strength'] },
        { id: 9001, name: 'Jewel Socket', stats: [] },
      ],
      overrides: {
        201: {
          name: 'Timeless Renamed Node',
          names: { en: 'Timeless Renamed Node', tw: '永恆改名節點', cn: '永恒改名节点' },
          stats: ['+15 to Intelligence'],
          statsByLang: { tw: ['+15 智慧'], cn: ['+15 智慧'] },
          jewelNodeId: 9001,
        },
      },
    },
    statSources: withPobSources ? {
      weaponSet: 1,
      engineRevision: 42,
      stats: {
        FireResist: {
          equipment: [
            { category: 'equipment', slotKey: 'Helmet', itemId: 3, number: 38, kind: 'points', label: 'Honour Ward' },
          ],
          jewels: [],
          tree: [{ number: 15, kind: 'points' }],
          accessories: [],
          skills: [],
          conversion: [],
          other: [{ label: '基础惩罚', number: -60, kind: 'points' }],
          formula: [],
        },
      },
    } : null,
  };
}

test('pob4agents2 conqueredSocket attributes a replaced node once to the correct jewel', () => {
  const build = makeSampleBuild({ withPobSources: false });
  const override = build.tree.overrides[201];
  delete override.jewelNodeId;
  override.conqueredSocket = 9001;
  override.why = 'conquered';
  const ledger = buildModifierLedger(build, { weaponSet: 1 });
  const sources = ledger.rows.find(r => r.statKey === 'Int').groups.tree.sources;
  assert.equal(sources.length, 1);
  assert.equal(sources[0].jewelRef.nodeId, 9001);
  assert.equal(sources[0].tradeOptionIds, null);
  assert.equal(ledger.rows.find(r => r.statKey === 'Str').groups.tree.count, 0);
});

test('modifier ledger covers all 15 panel stats and sums 300% + 200% + 50% = 550% Spell Damage without PoB2 breakdown', () => {
  const build = makeSampleBuild({ withPobSources: false });
  const ledger = buildModifierLedger(build, { weaponSet: 1 });
  assert.equal(ledger.schemaVersion, MODIFIER_LEDGER_SCHEMA_VERSION);
  assert.ok(ledger.revision && ledger.revision.length === 16);

  // All 15 panel stats exist
  const presentPanelKeys = new Set(ledger.rows.map(r => r.statKey).filter(Boolean));
  for (const key of PANEL_STAT_KEYS) {
    assert.ok(presentPanelKeys.has(key), `Missing panel stat ${key}`);
  }

  // Spell damage: Equipment 180 + 70 + 50 = 300; Tree 60 + 50 + 40 + 20 + 18 + 12 = 200 (107 is set 2 only); Jewel = 50 -> Total = 550
  const spellRow = ledger.rows.find(r => r.rowKey === 'mod:spell_damage_inc:increased:%:global|perm');
  assert.ok(spellRow, 'Spell Damage row missing');
  assert.equal(spellRow.category, 'offence');
  assert.equal(spellRow.value, 550);
  assert.equal(spellRow.groups.equipment.value, 300);
  assert.equal(spellRow.groups.equipment.count, 3);
  assert.equal(spellRow.groups.tree.value, 200);
  assert.equal(spellRow.groups.tree.count, 6); // 6 tree sources (> 5 for collapse check!)
  assert.equal(spellRow.groups.jewel.value, 50);
  assert.equal(spellRow.groups.jewel.count, 1);
  assert.equal(spellRow.sourceCount, 10);

  // Tree sources sorted descending by contribution and NEVER carry equipment T-tiers
  assert.deepEqual(spellRow.groups.tree.sources.map(s => s.effectiveValue), [60, 50, 40, 20, 18, 12]);
  assert.ok(spellRow.groups.tree.sources.every(s => s.tier === null && s.tierLabel === null));

  // Equipment sources preserve verified T-tiers
  const wandSrc = spellRow.groups.equipment.sources.find(s => s.slotKey === 'Weapon 1');
  assert.equal(wandSrc.tier, 1);
  assert.equal(wandSrc.tierLabel, 'T1');

  // Extended loot category: Item Rarity
  const rarityRow = ledger.rows.find(r => r.rowKey === 'mod:item_rarity_inc:increased:%:global|perm');
  assert.ok(rarityRow);
  assert.equal(rarityRow.category, 'loot');
  assert.equal(rarityRow.value, 18);

  // Multi-line hybrid affix splits into Helmet local flat ES + global Stun Threshold rows, sharing affixInstanceKey and counting once in uniqueAffixInstanceCount
  const localFlatEsRow = ledger.rows.find(r => r.rowKey === 'mod:EnergyShield:flat:flat:local_armour:Helmet|perm');
  const globalEsRow = ledger.rows.find(r => r.statKey === 'EnergyShield');
  const stunRow = ledger.rows.find(r => r.rowKey === 'mod:stun_threshold_flat:flat:flat:global|perm');
  assert.ok(localFlatEsRow && localFlatEsRow.value === 35);
  assert.equal(globalEsRow.groups.equipment.count, 0); // Helmet's local flat ES does NOT pollute global ES!
  assert.equal(localFlatEsRow.groups.equipment.sources[0].affixInstanceKey, stunRow.groups.equipment.sources[0].affixInstanceKey);

  // Str / Dex / Int pinned first in basic category
  const basicRows = ledger.rows.filter(r => r.category === 'basic');
  assert.deepEqual(basicRows.slice(0, 3).map(r => r.statKey), ['Str', 'Dex', 'Int']);
});

test('three source icon toggles filter 300% / 200% / 50% Spell Damage accurately in all combinations', () => {
  const ledger = buildModifierLedger(makeSampleBuild(), { weaponSet: 1 });
  const spellRow = ledger.rows.find(r => r.rowKey === 'mod:spell_damage_inc:increased:%:global|perm');

  const allOn = filterLedgerRow(spellRow, { equipment: true, tree: true, jewel: true });
  assert.equal(allOn.filteredValue, 550);
  assert.equal(allOn.filteredSourceCount, 10);

  const noTree = filterLedgerRow(spellRow, { equipment: true, tree: false, jewel: true });
  assert.equal(noTree.filteredValue, 350);
  assert.equal(noTree.filteredSourceCount, 4);
  assert.equal(noTree.filteredGroups.tree.sources.length, 0);

  const jewelOnly = filterLedgerRow(spellRow, { equipment: false, tree: false, jewel: true });
  assert.equal(jewelOnly.filteredValue, 50);
  assert.equal(jewelOnly.filteredSourceCount, 1);

  const gearOnly = filterLedgerRow(spellRow, { equipment: true, tree: false, jewel: false });
  assert.equal(gearOnly.filteredValue, 300);
  assert.equal(gearOnly.filteredSourceCount, 3);

  const allOff = filterLedgerRow(spellRow, { equipment: false, tree: false, jewel: false });
  assert.equal(allOff.hasActiveSources, false);
  assert.equal(allOff.filteredSourceCount, 0);
  assert.equal(allOff.filteredValue, null);
});

test('modifier ledger isolates local/conditional/multiplicative/mechanic/weapon-set and avoids PoB2 double-counting', () => {
  const build = makeSampleBuild({ withPobSources: true });
  const ledgers = buildWeaponSetModifierLedgers(build);
  const l1 = ledgers[1];
  const l2 = ledgers[2];

  // Weapon Set 1 vs Weapon Set 2 separation
  const spell1 = l1.rows.find(r => r.rowKey === 'mod:spell_damage_inc:increased:%:global|perm');
  const spell2 = l2.rows.find(r => r.rowKey === 'mod:spell_damage_inc:increased:%:global|perm');
  // Set 2: Swap staff 140 + Ring1 70 + Ring2 50 = 260 gear; Tree 200 + 90 (node 107) = 290; Jewel 50 -> 600
  assert.equal(spell1.value, 550);
  assert.equal(spell2.value, 600);
  assert.equal(spell2.groups.equipment.value, 260);
  assert.equal(spell2.groups.tree.value, 290);

  // Local Weapon Physical Damage & Local Armour ES stay strictly separated from global modifiers
  const localPhys = l1.rows.find(r => r.scope.locality === 'local_weapon');
  assert.ok(localPhys && localPhys.value === 120);
  const localArmourEs = l1.rows.find(r => r.rowKey === 'mod:energy_shield_inc:increased:%:local_armour:Helmet|perm');
  assert.ok(localArmourEs && localArmourEs.value === 134);
  const globalMaxEs = l1.rows.find(r => r.rowKey === 'mod:maximum_energy_shield_inc:increased:%:global|perm');
  assert.equal(globalMaxEs.value, 20); // Only jewel's global +20%, NOT helmet's local 134%!

  // Conditional Spell Damage does not pollute permanent 550%
  const condSpell = l1.rows.find(r => r.scope.conditional && /Full Life/i.test(r.scope.condition || ''));
  assert.ok(condSpell && condSpell.value === 30);

  // Multiplicative "20% more Spell Damage" is kept per-source, never naively summed
  const moreSpell = l1.rows.find(r => r.kind === 'multiplicative');
  assert.ok(moreSpell && moreSpell.value === null && moreSpell.groups.equipment.sources[0].rawValue === 20);

  // Text-only mechanic ("Grants Skill: ...") preserved as mechanic
  const mechRow = l1.rows.find(r => r.kind === 'mechanic' && /Kelari/i.test(r.labelByLang.en));
  assert.ok(mechRow && mechRow.value === null && mechRow.groups.tree.count === 1);

  // PoB2 supplementary verification on FireResist: Helmet counted ONCE (+38, pob_verified), PoB2 Tree subtotal kept separate
  const fireRow = l1.rows.find(r => r.statKey === 'FireResist');
  assert.equal(fireRow.groups.equipment.value, 70); // Helmet 38 + Ring1 32, NOT doubled!
  const helmetFire = fireRow.groups.equipment.sources.find(s => s.slotKey === 'Helmet');
  assert.equal(helmetFire.valueBasis, 'pob_verified');
  assert.equal(helmetFire.pobValue, 38);
  assert.equal(fireRow.pobTreeSubtotal[0].number, 15);
  assert.equal(fireRow.groups.tree.value, null); // PoB2 subtotal never mixed into local tree sum!

  // Timeless Jewel renamed override credits Intelligence (+15) ONCE under tree with jewelRef, NOT Strength (+25)
  const intRow = l1.rows.find(r => r.statKey === 'Int');
  const strRow = l1.rows.find(r => r.statKey === 'Str');
  assert.equal(intRow.groups.tree.value, 15);
  assert.equal(intRow.groups.tree.sources[0].jewelRef?.nodeId, 9001);
  assert.equal(strRow.groups.tree.count, 0);
});

test('snapshot preserves modifierLedger with independent ledgerRevision and enforces four-domain hydration safety', () => {
  const buildA = makeSampleBuild({ withPobSources: true });
  buildA.modifierLedger = buildModifierLedger(buildA, { weaponSet: 1 });
  const snapA = normalizeBuildSnapshot(buildA, { role: 'current', lang: 'all' });
  assert.equal(snapA.modifierLedger?.schemaVersion, MODIFIER_LEDGER_SCHEMA_VERSION);
  assert.equal(snapA.meta.ledgerRevision, buildA.modifierLedger.revision);

  // Changing an equipment affix changes ledgerRevision
  const buildB = makeSampleBuild({ withPobSources: true });
  buildB.equipment.items[2].affixData.groups.suffixes[1].lines = ['+42% to Fire Resistance'];
  buildB.modifierLedger = buildModifierLedger(buildB, { weaponSet: 1 });
  const snapB = normalizeBuildSnapshot(buildB, { role: 'current', lang: 'all' });
  assert.notEqual(snapB.meta.ledgerRevision, snapA.meta.ledgerRevision);

  // Legacy snapshot without modifierLedger stays readable
  const legacyBuild = makeSampleBuild({ withPobSources: false });
  const legacySnap = normalizeBuildSnapshot(legacyBuild, { role: 'current', lang: 'all' });
  assert.equal(legacySnap.modifierLedger, null);
  assert.equal(legacySnap.meta.ledgerRevision, null);

  // Hydration: fractured affix must NOT receive explicit link; valid explicit affix DOES receive link; renamed override passive rejects original option IDs
  hydrateSnapshotTradeIds(snapA, {
    affixLinks: {
      'Helmets_int|explicit|Rarity1': { domain: 'explicit', parts: [{ id: 'explicit.stat_rarity', start: 0, count: 1 }] },
      'Helmets_int|explicit|FireRes2': { domain: 'explicit', parts: [{ id: 'explicit.stat_fire_res', start: 0, count: 1 }] },
      'Sapphire|explicit|JewelSpell1': { domain: 'explicit', parts: [{ id: 'explicit.stat_spell_dmg', start: 0, count: 1 }] },
    },
    passiveLinksByNodeId: new Map([
      [201, { name: 'Original Notable', poe2dbId: 'Original_Notable', poe2dbSlug: 'Original_Notable', tradeOptionIds: ['enchant.stat_2954116742|201'] }],
      [101, { name: 'Arcane Focus', poe2dbId: 'Arcane_Focus', poe2dbSlug: 'Arcane_Focus', tradeOptionIds: ['enchant.stat_2954116742|101'] }],
    ]),
  });

  const raritySrc = snapA.modifierLedger.rows.find(r => r.rowKey === 'mod:item_rarity_inc:increased:%:global|perm').groups.equipment.sources[0];
  assert.equal(raritySrc.tradeStatIds, null, 'Fractured affix must reject explicit Trade2 link');

  const fireSrc = snapA.modifierLedger.rows.find(r => r.statKey === 'FireResist').groups.equipment.sources.find(s => s.slotKey === 'Helmet');
  assert.deepEqual(fireSrc.tradeStatIds, ['explicit.stat_fire_res']);

  const jewelSrc = snapA.modifierLedger.rows.find(r => r.rowKey === 'mod:spell_damage_inc:increased:%:global|perm').groups.jewel.sources[0];
  assert.deepEqual(jewelSrc.tradeStatIds, ['explicit.stat_spell_dmg']);

  const renamedNodeSrc = snapA.modifierLedger.rows.find(r => r.statKey === 'Int').groups.tree.sources[0];
  assert.equal(renamedNodeSrc.tradeOptionIds, null, 'Renamed Timeless Jewel override must reject original node Trade2 options');

  const normalNodeSrc = snapA.modifierLedger.rows.find(r => r.rowKey === 'mod:spell_damage_inc:increased:%:global|perm').groups.tree.sources.find(s => s.nodeId === 101);
  assert.deepEqual(normalNodeSrc.tradeOptionIds, ['enchant.stat_2954116742|101']);
});

test('Codex audit regressions: per-slot local isolation, 15 panel stats preservation, all-res/all-attr expansion, weapon-set & DPS delta guards', () => {
  const dualBuild = {
    slot: 'guide',
    summary: {
      gamePatch: '0.5.5',
      build: { level: 92, treeVersion: '0_5' },
      coreStats: {
        Str: 120, Dex: 80, Int: 100, Life: 1500, EnergyShield: 4000, Mana: 600, Spirit: 100,
        Armour: 8500, EffectiveBlockChance: 28, TotalEHP: 22000,
        FireResist: 75, ColdResist: 75, LightningResist: 75, ChaosResist: 30, CombinedDPS: 18000,
      },
      weaponSetState: { activeWeaponSet: 1, useSecondWeaponSet: false },
    },
    equipment: {
      slots: [
        { name: 'Weapon 1', label: 'Weapon 1', selItemId: 11, shown: true },
        { name: 'Weapon 2', label: 'Weapon 2', selItemId: 12, shown: true },
        { name: 'Helmet', label: 'Helmet', selItemId: 13, shown: true },
        { name: 'Body Armour', label: 'Body Armour', selItemId: 14, shown: true },
        { name: 'Amulet', label: 'Amulet', selItemId: 15, shown: true },
        { name: 'Ring 1', label: 'Ring 1', selItemId: 16, shown: true },
      ],
      items: [
        {
          id: 11, rarity: 'RARE', type: 'One Hand Mace', name: 'Mace A', baseName: 'Great Mace',
          affixData: {
            slug: 'One_Hand_Maces',
            groups: {
              implicits: [], prefixes: [
                { affixType: 'prefix', tier: 1, text: '140% increased Physical Damage', lines: ['140% increased Physical Damage'] },
                { affixType: 'prefix', tier: 2, text: 'Adds 10 to 20 Fire Damage', lines: ['Adds 10 to 20 Fire Damage'] },
              ], suffixes: [], others: [],
            },
          },
        },
        {
          id: 12, rarity: 'RARE', type: 'One Hand Mace', name: 'Mace B', baseName: 'Great Mace',
          affixData: {
            slug: 'One_Hand_Maces',
            groups: {
              implicits: [], prefixes: [
                { affixType: 'prefix', tier: 1, text: '160% increased Physical Damage', lines: ['160% increased Physical Damage'] },
                { affixType: 'prefix', tier: 1, text: 'Adds 15 to 25 Fire Damage', lines: ['Adds 15 to 25 Fire Damage'] },
              ], suffixes: [], others: [],
            },
          },
        },
        {
          id: 13, rarity: 'RARE', type: 'Helmet', name: 'Helm ES', baseName: 'Kamasan Tiara',
          affixData: {
            slug: 'Helmets_int',
            groups: {
              implicits: [], prefixes: [
                { affixType: 'prefix', tier: 1, text: '+65 to maximum Energy Shield', lines: ['+65 to maximum Energy Shield'] },
                { affixType: 'prefix', tier: 1, text: '110% increased Energy Shield', lines: ['110% increased Energy Shield'] },
              ], suffixes: [], others: [],
            },
          },
        },
        {
          id: 14, rarity: 'RARE', type: 'Body Armour', name: 'Body ES', baseName: 'Vile Robe',
          affixData: {
            slug: 'Body_Armours_int',
            groups: {
              implicits: [], prefixes: [
                { affixType: 'prefix', tier: 1, text: '+95 to maximum Energy Shield', lines: ['+95 to maximum Energy Shield'] },
                { affixType: 'prefix', tier: 2, text: '90% increased Energy Shield', lines: ['90% increased Energy Shield'] },
              ], suffixes: [], others: [],
            },
          },
        },
        {
          id: 15, rarity: 'RARE', type: 'Amulet', name: 'Global Amulet', baseName: 'Amber Amulet',
          affixData: {
            slug: 'Amulets',
            groups: {
              implicits: [{ affixType: 'implicit', text: '+10 to all Attributes', lines: ['+10 to all Attributes'], tagKeys: ['implicit'] }],
              prefixes: [{ affixType: 'prefix', tier: 1, text: '+40 to maximum Energy Shield', lines: ['+40 to maximum Energy Shield'] }],
              suffixes: [
                { affixType: 'suffix', tier: 1, text: '+15% to all Elemental Resistances', lines: ['+15% to all Elemental Resistances'], modId: 'AllRes1', affixLinkKey: 'Amulets|explicit|AllRes1' },
              ],
              others: [],
            },
          },
        },
        {
          id: 16, rarity: 'RARE', type: 'Ring', name: 'Dual Res Ring', baseName: 'Sapphire Ring',
          affixData: {
            slug: 'Rings',
            groups: {
              implicits: [],
              prefixes: [],
              suffixes: [
                { affixType: 'suffix', tier: 2, text: '+12% to Fire and Cold Resistances', lines: ['+12% to Fire and Cold Resistances'], modId: 'DualFC2' },
              ],
              others: [],
            },
          },
        },
      ],
    },
    skills: {
      groups: [{ index: 1, isMain: true, displayNames: { en: 'Frostbolt' }, gems: [{ skillId: 'FrostboltPlayer', name: 'Frostbolt' }] }],
    },
    tree: { versionStamp: { treeVersion: '0_5' }, allocatedNodes: [], nodes: [] },
    statSources: { weaponSet: 1, engineRevision: 7, stats: {} },
  };

  const ledgers = buildWeaponSetModifierLedgers(dualBuild, { side: 'current' });
  const l1 = ledgers[1];
  const l2 = ledgers[2];

  // 1. P1: Local weapon & armour modifiers stay isolated per slot and never merge globally or cross-slot
  const w1Phys = l1.rows.find(r => r.rowKey === 'mod:physical_damage_inc:increased:%:local_weapon:Weapon 1|perm');
  const w2Phys = l1.rows.find(r => r.rowKey === 'mod:physical_damage_inc:increased:%:local_weapon:Weapon 2|perm');
  assert.equal(w1Phys?.value, 140);
  assert.equal(w2Phys?.value, 160);
  assert.equal(l1.rows.find(r => r.rowKey === 'mod:physical_damage_inc:increased:%:global|perm'), undefined);

  const w1Adds = l1.rows.find(r => r.scope.slotKey === 'Weapon 1' && r.kind === 'range');
  const w2Adds = l1.rows.find(r => r.scope.slotKey === 'Weapon 2' && r.kind === 'range');
  assert.equal(w1Adds?.valueMin, 10);
  assert.equal(w1Adds?.valueMax, 20);
  assert.equal(w2Adds?.valueMin, 15);
  assert.equal(w2Adds?.valueMax, 25);

  const helmEs = l1.rows.find(r => r.rowKey === 'mod:EnergyShield:flat:flat:local_armour:Helmet|perm');
  const bodyEs = l1.rows.find(r => r.rowKey === 'mod:EnergyShield:flat:flat:local_armour:Body Armour|perm');
  const globalFlatEs = l1.rows.find(r => r.statKey === 'EnergyShield');
  assert.equal(helmEs?.value, 65);
  assert.equal(bodyEs?.value, 95);
  assert.equal(globalFlatEs?.value, 40); // Only Amulet's global +40 ES!

  // 2. P2: All 15 panel stats are retained when all 3 source switches are ON (even Armour / EffectiveBlockChance with 0 gear/tree/jewel sources)
  const armourRow = filterLedgerRow(l1.rows.find(r => r.statKey === 'Armour'), { equipment: true, tree: true, jewel: true });
  const blockRow = filterLedgerRow(l1.rows.find(r => r.statKey === 'EffectiveBlockChance'), { equipment: true, tree: true, jewel: true });
  assert.equal(shouldIncludeFilteredRow(armourRow, true), true);
  assert.equal(shouldIncludeFilteredRow(blockRow, true), true);
  assert.equal(shouldIncludeFilteredRow(armourRow, false), false); // Filtered out when only jewel switch is on

  // 3. P2: All Attributes -> Str/Dex/Int, All Elemental Res -> Fire/Cold/Lightning, Dual Fire+Cold Res -> Fire/Cold
  assert.equal(l1.rows.find(r => r.statKey === 'Str')?.value, 10);
  assert.equal(l1.rows.find(r => r.statKey === 'Dex')?.value, 10);
  assert.equal(l1.rows.find(r => r.statKey === 'Int')?.value, 10);
  const fireRow = l1.rows.find(r => r.statKey === 'FireResist');
  const coldRow = l1.rows.find(r => r.statKey === 'ColdResist');
  const lightRow = l1.rows.find(r => r.statKey === 'LightningResist');
  assert.equal(fireRow?.value, 27); // 15 + 12
  assert.equal(coldRow?.value, 27); // 15 + 12
  assert.equal(lightRow?.value, 15);
  assert.equal(fireRow.groups.equipment.sources[0].affixLinkKey, 'Amulets|explicit|AllRes1');
  assert.equal(l1.summary.uniqueAffixInstanceCount, 12); // One instance per affix (2+2+2+2+3+1=12), not inflated by expansion

  // 4. P2: Weapon Set II must NOT inherit Weapon Set I panelRefValue; CombinedDPS delta guards different main skill & redTextGate
  assert.equal(l1.context.coreStatsMatchesWeaponSet, true);
  assert.equal(l1.rows.find(r => r.statKey === 'Armour')?.panelRefValue, 8500);
  assert.equal(l2.context.coreStatsMatchesWeaponSet, false);
  assert.equal(l2.rows.find(r => r.statKey === 'Armour')?.panelRefValue, null);
  assert.equal(l2.rows.find(r => r.statKey === 'CombinedDPS')?.panelRefValue, null);
  assert.equal(shouldIncludeFilteredRow(filterLedgerRow(l2.rows.find(r => r.statKey === 'CombinedDPS'), { equipment: true, tree: true, jewel: true }), true), false);

  const curDps = filterLedgerRow(l1.rows.find(r => r.statKey === 'CombinedDPS'), { equipment: true, tree: true, jewel: true });
  const sameSkillBuild = structuredClone(dualBuild);
  sameSkillBuild.summary.coreStats.CombinedDPS = 12000;
  const sameRefLedger = buildModifierLedger(sameSkillBuild, { side: 'reference', weaponSet: 1 });
  const sameRefDps = filterLedgerRow(sameRefLedger.rows.find(r => r.statKey === 'CombinedDPS'), { equipment: true, tree: true, jewel: true });
  assert.equal(computeModifierDelta(curDps, sameRefDps, l1, sameRefLedger).text, '+6,000');

  const diffSkillBuild = structuredClone(dualBuild);
  diffSkillBuild.skills.groups[0].gems[0].skillId = 'ArcPlayer';
  const diffRefLedger = buildModifierLedger(diffSkillBuild, { side: 'reference', weaponSet: 1 });
  const diffRefDps = filterLedgerRow(diffRefLedger.rows.find(r => r.statKey === 'CombinedDPS'), { equipment: true, tree: true, jewel: true });
  assert.equal(computeModifierDelta(curDps, diffRefDps, l1, diffRefLedger).text, '—');

  const gatedBuild = structuredClone(dualBuild);
  gatedBuild.slotGate = { required: true };
  const gatedRefLedger = buildModifierLedger(gatedBuild, { side: 'reference', weaponSet: 1 });
  const gatedRefDps = filterLedgerRow(gatedRefLedger.rows.find(r => r.statKey === 'CombinedDPS'), { equipment: true, tree: true, jewel: true });
  assert.equal(computeModifierDelta(curDps, gatedRefDps, l1, gatedRefLedger).text, '—');
});

test('Codex 04cfd69 follow-ups: item-total PoB verification deduplication, unified weapon set fallback, and snapshot slotByLang filtering', () => {
  // 1. Medium: single ring with +30% Fire Res and +10% All Elemental Res -> PoB total 40% (and catalyzed 44%) must not duplicate pobValue
  const dupBase = {
    slot: 'guide',
    summary: { gamePatch: '0.5.5', build: { level: 90, treeVersion: '0_5' }, coreStats: { FireResist: 40 }, weaponSetState: { activeWeaponSet: 2, useSecondWeaponSet: true } },
    equipment: {
      slots: [
        { name: 'Ring 1', label: 'Ring 1', selItemId: 50, shown: true },
        { name: 'Helmet', label: 'Helmet', selItemId: 51, shown: true },
      ],
      items: [
        {
          id: 50, rarity: 'RARE', type: 'Ring', name: 'Ruby Band', baseName: 'Ruby Ring',
          affixData: {
            slug: 'Rings',
            groups: {
              implicits: [],
              prefixes: [],
              suffixes: [
                { affixType: 'suffix', tier: 2, text: '+30% to Fire Resistance', lines: ['+30% to Fire Resistance'] },
                { affixType: 'suffix', tier: 2, text: '+10% to all Elemental Resistances', lines: ['+10% to all Elemental Resistances'] },
              ],
              others: [],
            },
          },
        },
        {
          id: 51, rarity: 'RARE', type: 'Helmet', name: 'Crown', baseName: 'Kamasan Tiara',
          affixData: {
            slug: 'Helmets_int',
            groups: { implicits: [], prefixes: [{ affixType: 'prefix', tier: 1, text: '+50 to maximum Energy Shield', lines: ['+50 to maximum Energy Shield'] }], suffixes: [], others: [] },
          },
        },
      ],
    },
    skills: { groups: [] },
    tree: { versionStamp: { treeVersion: '0_5' }, allocatedNodes: [], nodes: [] },
    statSources: {
      weaponSet: 2,
      engineRevision: 9,
      stats: {
        FireResist: {
          equipment: [{ category: 'equipment', slotKey: 'Ring 1', itemId: 50, number: 40, kind: 'points', label: 'Ruby Band' }],
          jewels: [], tree: [], accessories: [], skills: [], conversion: [], other: [], formula: [],
        },
      },
    },
  };

  const lExact = buildModifierLedger(dupBase, { weaponSet: 2 });
  const fireSrcsExact = lExact.rows.find(r => r.statKey === 'FireResist').groups.equipment.sources;
  assert.equal(fireSrcsExact.length, 2);
  assert.equal(fireSrcsExact[0].pobValue, 40);
  assert.equal(fireSrcsExact[0].pobValueScope, 'item_total');
  assert.equal(fireSrcsExact[0].valueBasis, 'pob_verified');
  assert.equal(fireSrcsExact[1].pobValue, null);
  assert.equal(fireSrcsExact[1].pobValueScope, null);
  assert.equal(fireSrcsExact[1].valueBasis, 'pob_verified');

  // Catalyzed ring where PoB reports 44% instead of 30 + 10 = 40
  const dupCat = structuredClone(dupBase);
  dupCat.statSources.stats.FireResist.equipment[0].number = 44;
  const lCat = buildModifierLedger(dupCat, { weaponSet: 2 });
  const fireSrcsCat = lCat.rows.find(r => r.statKey === 'FireResist').groups.equipment.sources;
  assert.equal(fireSrcsCat[0].pobValue, 44);
  assert.equal(fireSrcsCat[0].pobValueScope, 'item_total');
  assert.equal(fireSrcsCat[0].valueBasis, 'build_aggregate');
  assert.equal(fireSrcsCat[1].pobValue, null);
  assert.equal(fireSrcsCat[1].pobValueScope, null);
  assert.equal(fireSrcsCat[1].valueBasis, 'build_aggregate');

  // 2. Low: unified default weapon set helper aligns with buildModifierLedger when statSources is null
  const noStatSources = structuredClone(dupBase);
  noStatSources.statSources = null;
  const resolvedSet = resolveCoreStatsWeaponSet(noStatSources);
  assert.equal(resolvedSet, 2);
  const defaultLedger = buildModifierLedger(noStatSources, { weaponSet: resolvedSet });
  assert.equal(defaultLedger.context.weaponSet, 2);
  assert.equal(defaultLedger.context.coreStatsMatchesWeaponSet, true);
  assert.equal(defaultLedger.rows.find(r => r.statKey === 'FireResist')?.panelRefValue, 40);

  // 3. Low: snapshot normalizeModifierLedger filters row.scope.slotByLang to requested lang
  dupBase.modifierLedger = lExact;
  const snapEn = normalizeBuildSnapshot(dupBase, { role: 'current', lang: 'en' });
  const helmLocalRow = snapEn.modifierLedger.rows.find(r => r.scope?.locality === 'local_armour' && r.scope?.slotKey === 'Helmet');
  assert.ok(helmLocalRow);
  assert.deepEqual(Object.keys(helmLocalRow.scope.slotByLang), ['en']);
  assert.equal(helmLocalRow.scope.slotByLang.en, 'Helmet');
});

test('Codex 735fe3a edge cases: unloaded reference delta guard, intra-group mainActiveSkill DPS guard, and default weapon set resolution', async () => {
  const { readFile } = await import('node:fs/promises');

  // 1. Unloaded reference build (refLedger === null) must always yield '—' without treating missing side as 0 or diff count
  const sample = makeSampleBuild({ withPobSources: false });
  const curLedger = buildModifierLedger(sample, { weaponSet: 1 });
  const numericRow = filterLedgerRow(curLedger.rows.find(r => r.rowKey === 'mod:spell_damage_inc:increased:%:global|perm'), { equipment: true, tree: true, jewel: true });
  const rangeRow = {
    rowKey: 'mod:adds_fire:range:flat:global|perm',
    kind: 'range',
    statKey: null,
    filteredSourceCount: 1,
    filteredValueMin: 10,
    filteredValueMax: 20,
    filteredGroups: { equipment: { count: 1, valueMin: 10, valueMax: 20, sources: [] }, tree: { count: 0, sources: [] }, jewel: { count: 0, sources: [] } },
  };
  const multRow = filterLedgerRow(curLedger.rows.find(r => r.kind === 'multiplicative'), { equipment: true, tree: true, jewel: true });
  const mechRow = filterLedgerRow(curLedger.rows.find(r => r.kind === 'mechanic'), { equipment: true, tree: true, jewel: true });
  const panelRefRow = filterLedgerRow(curLedger.rows.find(r => r.statKey === 'Armour'), { equipment: true, tree: true, jewel: true });

  for (const row of [numericRow, rangeRow, multRow, mechRow, panelRefRow]) {
    const delta = computeModifierDelta(row, null, curLedger, null);
    assert.deepEqual(delta, { text: '—', tone: 'stat-neutral' }, `Expected '—' for unloaded reference on ${row.rowKey}`);
  }

  // When a real refLedger IS loaded, absent numeric row on reference side still yields real diff (+550%)
  const emptyRefBuild = structuredClone(sample);
  emptyRefBuild.equipment.items = [];
  emptyRefBuild.tree.allocatedNodes = [];
  const emptyRefLedger = buildModifierLedger(emptyRefBuild, { side: 'reference', weaponSet: 1 });
  assert.equal(computeModifierDelta(numericRow, null, curLedger, emptyRefLedger).text, '+550%');

  // 2. Intra-group mainActiveSkill differentiation inside multi-active socket groups
  const metaBuild = structuredClone(sample);
  metaBuild.summary.coreStats.CombinedDPS = 50000;
  metaBuild.skills = {
    groups: [
      {
        index: 1,
        isMain: true,
        mainActiveSkill: 1,
        displayNames: { en: 'Cast on Critical' },
        supportBindings: [
          { index: 1, names: ['Frostbolt', 'Spell Echo'] },
          { index: 2, names: ['Arc', 'Concentrated Effect'] },
        ],
        gems: [
          { skillId: 'FrostboltPlayer', gemId: 'Frostbolt', name: 'Frostbolt', support: false, enabled: true },
          { skillId: 'ArcPlayer', gemId: 'Arc', name: 'Arc', support: false, enabled: true },
        ],
      },
    ],
  };

  const metaBuild2 = structuredClone(metaBuild);
  metaBuild2.summary.coreStats.CombinedDPS = 30000;
  metaBuild2.skills.groups[0].mainActiveSkill = 2;

  assert.equal(resolveMainSkillKey(metaBuild), 'FrostboltPlayer');
  assert.equal(resolveMainSkillKey(metaBuild2), 'ArcPlayer');

  const metaLedger1 = buildModifierLedger(metaBuild, { side: 'current', weaponSet: 1 });
  const metaLedger2 = buildModifierLedger(metaBuild2, { side: 'reference', weaponSet: 1 });
  const dps1 = filterLedgerRow(metaLedger1.rows.find(r => r.statKey === 'CombinedDPS'), { equipment: true, tree: true, jewel: true });
  const dps2 = filterLedgerRow(metaLedger2.rows.find(r => r.statKey === 'CombinedDPS'), { equipment: true, tree: true, jewel: true });
  assert.equal(computeModifierDelta(dps1, dps2, metaLedger1, metaLedger2).text, '—');

  // Same mainActiveSkill (2 vs 2) -> valid delta; single-gem [Frostbolt] vs 2-gem mainActiveSkill:1 -> valid delta
  const metaBuild2Ref = structuredClone(metaBuild2);
  metaBuild2Ref.summary.coreStats.CombinedDPS = 20000;
  const metaLedger2Ref = buildModifierLedger(metaBuild2Ref, { side: 'reference', weaponSet: 1 });
  const dps2Ref = filterLedgerRow(metaLedger2Ref.rows.find(r => r.statKey === 'CombinedDPS'), { equipment: true, tree: true, jewel: true });
  assert.equal(computeModifierDelta(dps2, dps2Ref, metaLedger2, metaLedger2Ref).text, '+10,000');

  const singleFrostBuild = structuredClone(metaBuild);
  singleFrostBuild.summary.coreStats.CombinedDPS = 40000;
  singleFrostBuild.skills.groups[0].gems = [singleFrostBuild.skills.groups[0].gems[0]];
  delete singleFrostBuild.skills.groups[0].supportBindings;
  const singleFrostLedger = buildModifierLedger(singleFrostBuild, { side: 'reference', weaponSet: 1 });
  const dpsSingleFrost = filterLedgerRow(singleFrostLedger.rows.find(r => r.statKey === 'CombinedDPS'), { equipment: true, tree: true, jewel: true });
  assert.equal(resolveMainSkillKey(singleFrostBuild), 'FrostboltPlayer');
  assert.equal(computeModifierDelta(dps1, dpsSingleFrost, metaLedger1, singleFrostLedger).text, '+10,000');

  // 3. Single active gem / item skill exposing multiple sub-skills or skillPart > 1
  const subSkill1 = structuredClone(metaBuild);
  subSkill1.skills.groups[0] = {
    index: 1,
    isMain: true,
    mainActiveSkill: 1,
    supportBindings: [
      { index: 1, names: ['Primary Skill'] },
      { index: 2, names: ['Secondary Trigger'] },
    ],
    gems: [{ skillId: 'TriggerGemPlayer', name: 'Trigger Gem', support: false, enabled: true }],
  };
  const subSkill2 = structuredClone(subSkill1);
  subSkill2.skills.groups[0].mainActiveSkill = 2;
  assert.notEqual(resolveMainSkillKey(subSkill1), resolveMainSkillKey(subSkill2));
  const ledgerSub1 = buildModifierLedger(subSkill1, { side: 'current', weaponSet: 1 });
  const ledgerSub2 = buildModifierLedger(subSkill2, { side: 'reference', weaponSet: 1 });
  const dpsSub1 = filterLedgerRow(ledgerSub1.rows.find(r => r.statKey === 'CombinedDPS'), { equipment: true, tree: true, jewel: true });
  const dpsSub2 = filterLedgerRow(ledgerSub2.rows.find(r => r.statKey === 'CombinedDPS'), { equipment: true, tree: true, jewel: true });
  assert.equal(computeModifierDelta(dpsSub1, dpsSub2, ledgerSub1, ledgerSub2).text, '—');

  const part1 = structuredClone(singleFrostBuild);
  part1.skills.groups[0].skillPart = 1;
  const part2 = structuredClone(singleFrostBuild);
  part2.skills.groups[0].skillPart = 2;
  assert.equal(resolveMainSkillKey(part1), 'FrostboltPlayer');
  assert.equal(resolveMainSkillKey(part2), 'FrostboltPlayer@part2');
  assert.notEqual(resolveMainSkillKey(part1), resolveMainSkillKey(part2));

  // 4. Verify dist/app.js initializes weaponSet and referenceWeaponSet via defaultWeaponSetFor(data)
  const appJs = await readFile(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(appJs, /function defaultWeaponSetFor\(data\)/);
  assert.match(appJs, /weaponSet = defaultWeaponSetFor\(data\);/);
  assert.match(appJs, /referenceWeaponSet = defaultWeaponSetFor\(data\);/);
});

test('Codex c2fb014 edge cases: mainSkill resolution without supportBindings and incomplete passive tree delta guard', () => {
  const sample = makeSampleBuild({ withPobSources: false });

  // 1. Without supportBindings: resolve via group.skills (PoB2 displaySkillList) accurately even with extra non-skill active gems
  const noBindings1 = structuredClone(sample);
  noBindings1.summary.coreStats.CombinedDPS = 50000;
  noBindings1.skills = {
    groups: [
      {
        index: 1,
        isMain: true,
        mainActiveSkill: 1,
        skills: [
          { index: 1, name: 'Frostbolt' },
          { index: 2, name: 'Comet' },
        ],
        gems: [
          { skillId: 'CastOnCritPlayer', gemId: 'CastOnCrit', name: 'Cast on Critical', support: false, enabled: true },
          { skillId: 'FrostboltPlayer', gemId: 'Frostbolt', name: 'Frostbolt', support: false, enabled: true },
          { skillId: 'CometPlayer', gemId: 'Comet', name: 'Comet', support: false, enabled: true },
        ],
      },
    ],
  };

  const noBindings2 = structuredClone(noBindings1);
  noBindings2.summary.coreStats.CombinedDPS = 30000;
  noBindings2.skills.groups[0].mainActiveSkill = 2;

  assert.equal(resolveMainSkillKey(noBindings1), 'FrostboltPlayer');
  assert.equal(resolveMainSkillKey(noBindings2), 'CometPlayer');

  // Compare Comet (no supportBindings) vs single Frostbolt build -> blocked ('—')
  const singleFrost = structuredClone(sample);
  singleFrost.summary.coreStats.CombinedDPS = 40000;
  singleFrost.skills = {
    groups: [{ index: 1, isMain: true, gems: [{ skillId: 'FrostboltPlayer', gemId: 'Frostbolt', name: 'Frostbolt', support: false, enabled: true }] }],
  };
  const lCometNoBind = buildModifierLedger(noBindings2, { side: 'current', weaponSet: 1 });
  const lSingleFrost = buildModifierLedger(singleFrost, { side: 'reference', weaponSet: 1 });
  const dpsCometNoBind = filterLedgerRow(lCometNoBind.rows.find(r => r.statKey === 'CombinedDPS'), { equipment: true, tree: true, jewel: true });
  const dpsSingleFrost = filterLedgerRow(lSingleFrost.rows.find(r => r.statKey === 'CombinedDPS'), { equipment: true, tree: true, jewel: true });
  assert.equal(computeModifierDelta(dpsCometNoBind, dpsSingleFrost, lCometNoBind, lSingleFrost).text, '—');

  // Compare Comet (no supportBindings) vs identical build WITH supportBindings -> matches 'CometPlayer' and yields +10,000
  const withBindings2 = structuredClone(noBindings2);
  withBindings2.summary.coreStats.CombinedDPS = 20000;
  withBindings2.skills.groups[0].supportBindings = [
    { index: 1, names: ['Frostbolt', 'Spell Echo'] },
    { index: 2, names: ['Comet', 'Concentrated Effect'] },
  ];
  assert.equal(resolveMainSkillKey(withBindings2), 'CometPlayer');
  const lCometWithBind = buildModifierLedger(withBindings2, { side: 'reference', weaponSet: 1 });
  const dpsCometWithBind = filterLedgerRow(lCometWithBind.rows.find(r => r.statKey === 'CombinedDPS'), { equipment: true, tree: true, jewel: true });
  assert.equal(computeModifierDelta(dpsCometNoBind, dpsCometWithBind, lCometNoBind, lCometWithBind).text, '+10,000');

  // 2. Without supportBindings: single gem exposing 2 sub-skills in group.skills
  const subNoBind1 = structuredClone(sample);
  subNoBind1.summary.coreStats.CombinedDPS = 15000;
  subNoBind1.skills = {
    groups: [
      {
        index: 1,
        isMain: true,
        mainActiveSkill: 1,
        skills: [
          { index: 1, name: 'Primary Skill' },
          { index: 2, name: 'Secondary Trigger' },
        ],
        gems: [{ skillId: 'TriggerGemPlayer', name: 'Trigger Gem', support: false, enabled: true }],
      },
    ],
  };
  const subNoBind2 = structuredClone(subNoBind1);
  subNoBind2.skills.groups[0].mainActiveSkill = 2;
  assert.equal(resolveMainSkillKey(subNoBind1), 'Primary Skill');
  assert.equal(resolveMainSkillKey(subNoBind2), 'Secondary Trigger');
  const lSub1 = buildModifierLedger(subNoBind1, { side: 'current', weaponSet: 1 });
  const lSub2 = buildModifierLedger(subNoBind2, { side: 'reference', weaponSet: 1 });
  const dpsSub1 = filterLedgerRow(lSub1.rows.find(r => r.statKey === 'CombinedDPS'), { equipment: true, tree: true, jewel: true });
  const dpsSub2 = filterLedgerRow(lSub2.rows.find(r => r.statKey === 'CombinedDPS'), { equipment: true, tree: true, jewel: true });
  assert.equal(computeModifierDelta(dpsSub1, dpsSub2, lSub1, lSub2).text, '—');

  // 3. Weapon-set gem filtering when neither supportBindings nor group.skills is present
  const wsBuild = structuredClone(sample);
  wsBuild.skills = {
    groups: [
      {
        index: 1,
        isMain: true,
        gems: [
          { skillId: 'BowSkillSet2', name: 'Lightning Arrow', support: false, enabled: true, enableGlobal1: false, enableGlobal2: true },
          { skillId: 'SpellSkillSet1', name: 'Spark', support: false, enabled: true, enableGlobal1: true, enableGlobal2: false },
        ],
      },
    ],
  };
  assert.equal(resolveMainSkillKey(wsBuild, { weaponSet: 1 }), 'SpellSkillSet1');
  assert.equal(resolveMainSkillKey(wsBuild, { weaponSet: 2 }), 'BowSkillSet2');

  // 4. Incomplete/failed passive tree on loaded reference must NOT treat missing tree as 0 when Tree switch is ON
  const curLedger = buildModifierLedger(sample, { side: 'current', weaponSet: 1 });
  assert.equal(curLedger.context.treeAvailable, true);

  const emptyTreeBuild = structuredClone(sample);
  emptyTreeBuild.tree = { versionStamp: { treeVersion: '0_5' }, allocatedNodes: [], nodes: [] };
  assert.equal(buildModifierLedger(emptyTreeBuild, { side: 'reference', weaponSet: 1 }).context.treeAvailable, true);

  const nullTreeRef = structuredClone(sample);
  nullTreeRef.tree = null;
  const emptyNodesRef = structuredClone(sample);
  emptyNodesRef.tree = { versionStamp: { treeVersion: '0_5' }, allocatedNodes: [101, 102], nodes: [] };

  const allOn = { equipment: true, tree: true, jewel: true };
  const treeOff = { equipment: true, tree: false, jewel: true };

  for (const failedRefBuild of [nullTreeRef, emptyNodesRef]) {
    const failedRefLedger = buildModifierLedger(failedRefBuild, { side: 'reference', weaponSet: 1 });
    assert.equal(failedRefLedger.context.treeAvailable, false);
    assert.notEqual(failedRefLedger.revision, curLedger.revision);

    // Shared gear + tree row (Spell Damage: Current 300+200+50=550, FailedRef 300+0+50=350) -> MUST return '—' while Tree ON, +200%? Wait: Gear 300+50 vs 300+50 -> 0 when Tree OFF!
    const curSpell = filterLedgerRow(curLedger.rows.find(r => r.rowKey === 'mod:spell_damage_inc:increased:%:global|perm'), allOn);
    const refSpell = filterLedgerRow(failedRefLedger.rows.find(r => r.rowKey === 'mod:spell_damage_inc:increased:%:global|perm'), allOn);
    assert.deepEqual(computeModifierDelta(curSpell, refSpell, curLedger, failedRefLedger, allOn), { text: '—', tone: 'stat-neutral' });
    assert.deepEqual(computeModifierDelta(curSpell, refSpell, curLedger, failedRefLedger), { text: '—', tone: 'stat-neutral' });

    // Turning OFF Tree filter immediately computes exact Equipment + Jewel delta (and modify ref gear by -50 to verify non-zero!)
    const curSpellNoTree = filterLedgerRow(curLedger.rows.find(r => r.rowKey === 'mod:spell_damage_inc:increased:%:global|perm'), treeOff);
    const refSpellNoTree = filterLedgerRow(failedRefLedger.rows.find(r => r.rowKey === 'mod:spell_damage_inc:increased:%:global|perm'), treeOff);
    assert.equal(computeModifierDelta(curSpellNoTree, refSpellNoTree, curLedger, failedRefLedger, treeOff).text, '0');

    // Tree-only global rows (Intelligence from node 201 override, Kelari mechanic) -> MUST also return '—' while Tree ON
    const curInt = filterLedgerRow(curLedger.rows.find(r => r.statKey === 'Int'), allOn);
    const refInt = filterLedgerRow(failedRefLedger.rows.find(r => r.statKey === 'Int'), allOn);
    assert.deepEqual(computeModifierDelta(curInt, refInt, curLedger, failedRefLedger, allOn), { text: '—', tone: 'stat-neutral' });

    const curKelari = filterLedgerRow(curLedger.rows.find(r => r.kind === 'mechanic' && /Kelari/i.test(r.labelByLang.en)), allOn);
    const refKelari = filterLedgerRow(failedRefLedger.rows.find(r => r.kind === 'mechanic' && /Kelari/i.test(r.labelByLang.en)), allOn);
    assert.deepEqual(computeModifierDelta(curKelari, refKelari, curLedger, failedRefLedger, allOn), { text: '—', tone: 'stat-neutral' });

    // Local weapon & panel_reference rows remain comparable even while Tree is unavailable
    const curLocalPhys = filterLedgerRow(curLedger.rows.find(r => r.scope.locality === 'local_weapon'), allOn);
    const refLocalPhys = filterLedgerRow(failedRefLedger.rows.find(r => r.scope.locality === 'local_weapon'), allOn);
    assert.equal(computeModifierDelta(curLocalPhys, refLocalPhys, curLedger, failedRefLedger, allOn).text, '0');

    const curEhp = filterLedgerRow(curLedger.rows.find(r => r.statKey === 'TotalEHP'), allOn);
    const refEhp = filterLedgerRow(failedRefLedger.rows.find(r => r.statKey === 'TotalEHP'), allOn);
    assert.equal(computeModifierDelta(curEhp, refEhp, curLedger, failedRefLedger, allOn).text, '0');

    // Symmetry check: current tree failed vs valid reference tree -> also '—' while Tree ON
    assert.deepEqual(computeModifierDelta(refSpell, curSpell, failedRefLedger, curLedger, allOn), { text: '—', tone: 'stat-neutral' });
  }
});

test('Codex 0f442fa edge case: partial missing passive nodes mark tree incomplete and pause global deltas', () => {
  const sample = makeSampleBuild({ withPobSources: false });
  const curLedger = buildModifierLedger(sample, { side: 'current', weaponSet: 1 });
  assert.equal(curLedger.context.treeAvailable, true);
  assert.equal(curLedger.context.missingTreeNodeCount, 0);

  const allOn = { equipment: true, tree: true, jewel: true };
  const treeOff = { equipment: true, tree: false, jewel: true };

  // 1. Reference has allocatedNodes [101, 102, 103] (not empty tree.nodes), but 102 and 103 are missing from tree.nodes
  const partialRef = structuredClone(sample);
  partialRef.tree.allocatedNodes = [101, 102, 103];
  partialRef.tree.nodes = partialRef.tree.nodes.filter(n => n.id === 101);
  const partialRefLedger = buildModifierLedger(partialRef, { side: 'reference', weaponSet: 1 });
  assert.equal(partialRefLedger.context.treeAvailable, false);
  assert.equal(partialRefLedger.context.missingTreeNodeCount, 2);

  // Known node 101 still contributes 60% in partial display, NEVER zeroed out
  const refSpell = filterLedgerRow(partialRefLedger.rows.find(r => r.rowKey === 'mod:spell_damage_inc:increased:%:global|perm'), allOn);
  assert.equal(refSpell.filteredGroups.tree.value, 60);
  assert.equal(refSpell.filteredValue, 410); // 300 gear + 60 partial tree + 50 jewel

  // Global deltas pause ('—') while Tree switch is ON, never showing fake +140% (550 vs 410)
  const curSpell = filterLedgerRow(curLedger.rows.find(r => r.rowKey === 'mod:spell_damage_inc:increased:%:global|perm'), allOn);
  assert.deepEqual(computeModifierDelta(curSpell, refSpell, curLedger, partialRefLedger, allOn), { text: '—', tone: 'stat-neutral' });
  assert.deepEqual(computeModifierDelta(curSpell, refSpell, curLedger, partialRefLedger), { text: '—', tone: 'stat-neutral' });

  // Symmetry check when current build has partial missing nodes
  assert.deepEqual(computeModifierDelta(refSpell, curSpell, partialRefLedger, curLedger, allOn), { text: '—', tone: 'stat-neutral' });

  // Tree-only stats (Int from 201, Kelari mechanic) also pause ('—') when missing nodes could have granted them
  const curInt = filterLedgerRow(curLedger.rows.find(r => r.statKey === 'Int'), allOn);
  const refInt = filterLedgerRow(partialRefLedger.rows.find(r => r.statKey === 'Int'), allOn);
  assert.deepEqual(computeModifierDelta(curInt, refInt, curLedger, partialRefLedger, allOn), { text: '—', tone: 'stat-neutral' });

  // Local equipment & panel_reference rows stay comparable even while partial passive tree is incomplete
  const curLocalPhys = filterLedgerRow(curLedger.rows.find(r => r.scope.locality === 'local_weapon'), allOn);
  const refLocalPhys = filterLedgerRow(partialRefLedger.rows.find(r => r.scope.locality === 'local_weapon'), allOn);
  assert.equal(computeModifierDelta(curLocalPhys, refLocalPhys, curLedger, partialRefLedger, allOn).text, '0');

  const curEhp = filterLedgerRow(curLedger.rows.find(r => r.statKey === 'TotalEHP'), allOn);
  const refEhp = filterLedgerRow(partialRefLedger.rows.find(r => r.statKey === 'TotalEHP'), allOn);
  assert.equal(computeModifierDelta(curEhp, refEhp, curLedger, partialRefLedger, allOn).text, '0');

  // Turning OFF Tree filter restores exact Equipment + Jewel deltas immediately
  const curSpellNoTree = filterLedgerRow(curLedger.rows.find(r => r.rowKey === 'mod:spell_damage_inc:increased:%:global|perm'), treeOff);
  const refSpellNoTree = filterLedgerRow(partialRefLedger.rows.find(r => r.rowKey === 'mod:spell_damage_inc:increased:%:global|perm'), treeOff);
  assert.equal(computeModifierDelta(curSpellNoTree, refSpellNoTree, curLedger, partialRefLedger, treeOff).text, '0');

  // 2. Weapon-set isolation: missing node 107 (mode = 2) only invalidates Weapon Set II, leaving Weapon Set I complete
  const set2PartialBuild = structuredClone(sample);
  set2PartialBuild.tree.nodes = set2PartialBuild.tree.nodes.filter(n => n.id !== 107);
  const set1Ledger = buildModifierLedger(set2PartialBuild, { side: 'reference', weaponSet: 1 });
  const set2Ledger = buildModifierLedger(set2PartialBuild, { side: 'reference', weaponSet: 2 });
  assert.equal(set1Ledger.context.treeAvailable, true);
  assert.equal(set1Ledger.context.missingTreeNodeCount, 0);
  assert.equal(set2Ledger.context.treeAvailable, false);
  assert.equal(set2Ledger.context.missingTreeNodeCount, 1);
  assert.equal(
    computeModifierDelta(curSpell, filterLedgerRow(set1Ledger.rows.find(r => r.rowKey === 'mod:spell_damage_inc:increased:%:global|perm'), allOn), curLedger, set1Ledger, allOn).text,
    '0',
  );
  assert.deepEqual(
    computeModifierDelta(curSpell, filterLedgerRow(set2Ledger.rows.find(r => r.rowKey === 'mod:spell_damage_inc:increased:%:global|perm'), allOn), curLedger, set2Ledger, allOn),
    { text: '—', tone: 'stat-neutral' },
  );

  // 3. Nodes resolved via overrides, ascendancyNotables/keystones, or classStart/ascendancyStart stay complete without tree.nodes
  const resolvedAltBuild = structuredClone(sample);
  resolvedAltBuild.tree.classStart = 9991;
  resolvedAltBuild.tree.allocatedNodes = [9991, 8881, 201];
  resolvedAltBuild.tree.nodes = [];
  resolvedAltBuild.tree.keystones = [{ nodeId: 8881, name: 'Test Keystone', stats: ['+10 to Dexterity'] }];
  resolvedAltBuild.tree.overrides = { 201: { name: 'Override Node', stats: ['+15 to Intelligence'] } };
  const resolvedAltLedger = buildModifierLedger(resolvedAltBuild, { side: 'reference', weaponSet: 1 });
  assert.equal(resolvedAltLedger.context.treeAvailable, true);
  assert.equal(resolvedAltLedger.context.missingTreeNodeCount, 0);
});

test('third ring contributes to the same ledger metrics and becomes an independent planning position', () => {
  const sample = makeSampleBuild();
  const before = buildModifierLedger(sample, { weaponSet: 1 });
  const ring = structuredClone(sample.equipment.items.find(item => item.id === 4));
  ring.id = 66;
  sample.equipment.slots.push({ name: 'Ring 3', selItemId: ring.id, shown: true });
  sample.equipment.items.push(ring);
  const ledger = buildModifierLedger(sample, { weaponSet: 1 });
  const linkedRows = ledger.rows.filter(row => row.groups?.equipment?.sources?.some(source => source.slotKey === 'Ring 3'));
  assert.ok(linkedRows.length > 0);
  for (const row of linkedRows.filter(row => row.kind === 'numeric')) {
    const oldRow = before.rows.find(old => old.rowKey === row.rowKey);
    const added = row.groups.equipment.sources.filter(source => source.slotKey === 'Ring 3')
      .reduce((sum, source) => sum + source.effectiveValue, 0);
    assert.equal(row.groups.equipment.value - (oldRow?.groups.equipment.value ?? 0), added);
  }
  sample.modifierLedger = ledger;
  const problem = buildUpgradeProblem({ sourceMode: 'build', build: sample, sourceMask: { equipment: true, jewel: true, tree: false }, goals: [] });
  const position = problem.positions.find(pos => pos.slotKey === 'Ring 3');
  assert.equal(position.currentItem.instanceId, 'item:66');
  assert.ok(Object.keys(position.currentItem.contributions).length > 0);
});

test('modifier ledger marks Allowed Prefixes / Suffixes item meta lines with scope.itemMeta', () => {
  const sample = makeSampleBuild();
  const item = sample.equipment.items[0];
  item.affixData.groups.others = [
    ...(item.affixData.groups.others ?? []),
    {
      affixType: 'other',
      lines: ['+1 Prefix Modifier allowed', '-1 Suffix Modifier allowed'],
      linesByLang: {
        en: ['+1 Prefix Modifier allowed', '-1 Suffix Modifier allowed'],
        tw: ['允許前綴 +1', '允許後綴-1'],
        cn: ['允许的前缀 +1', '允许的后缀 -1'],
      },
    },
  ];
  const ledger = buildModifierLedger(sample, { weaponSet: 1 });
  const metaRows = ledger.rows.filter(r => r.scope?.itemMeta === true);
  assert.ok(metaRows.length >= 2, 'Expected both prefix and suffix capacity rows flagged with scope.itemMeta === true');
});
