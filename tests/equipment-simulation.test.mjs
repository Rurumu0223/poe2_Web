import { fileURLToPath } from 'node:url';
import { enrichItemAffixes } from '../mod-affixes.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { diagnoseGate, mechanismDetail, simulateEquipment } from '../equipment-simulation.mjs';
import { activeSkills, allEquipSlots, emptyJewelSlots, gatePreference, replacementSlots, swapBlock } from '../dist/equipment-context.js';
import { differentRows } from '../dist/equipment-compare.js';
import { diagnosticSections, numericSection, sourceShares } from '../dist/pob-details.js';
import { buildCombinedDpsPart } from '../stat-sources.mjs';
import {
  cardFromEquippedItem,
  cardFromWishlistItem,
  changedEquippedRows,
  createModFromCurrencyResult,
  createModFromSearchHit,
  resolveEquipmentRoll,
  resolveAffixSlugForCard,
  validateAndSynthesizePobItem,
  validateCurrencyScopeForCard,
} from '../dist/equipment-card-model.js';

function fixture() {
  const build = {
    slot: 'fixture', slotRevision: 5, slotGate: { required: false },
    summary: { coreStats: { CombinedDPS: 50, Life: 1025, FireResist: -45 } },
    equipment: {
      slots: [{ name: 'Ring 1', selItemId: 1 }, { name: 'Ring 2' }, { name: 'Ring 3', shown: false },
        { name: 'Weapon 1' }, { name: 'Weapon 1 Swap' }],
      items: [{ id: 1, type: 'Ring' }],
    },
    skills: { groups: [
      { index: 9, isMain: true, mainActiveSkill: 2, statSetIndex: 1, statSetCount: 3,
        skills: [{ index: 1, name: 'Trigger' }, { index: 2, name: 'Firestorm', nameZh: '烈炎风暴' }],
        gems: [{ name: 'Trigger' }, { name: 'Firestorm', names: { tw: '烈炎風暴' }, level: 20 }] },
      { index: 2, skills: [{ index: 1, name: 'Ice Nova' }] },
    ] },
  };
  const record = { item: { category: 'accessory.ring', raw: 'Rarity: RARE\nTest Circle\nIron Ring' } };
  const input = { skill: '2/1', position: 'Ring 1', revision: 5 };
  const calls = [];
  const cli = async args => {
    calls.push(args);
    if (args[0] === 'diagnose') return { redTextGate: { required: false } };
    if (args[0] === 'status') return { slots: { fixture: { rev: 5, hasLoadedBuild: true } } };
    assert.equal(args[0], 'what-if');
    assert.equal(args.includes('--apply'), false);
    const ops = JSON.parse(args[args.indexOf('--ops') + 1]);
    const equip = ops.find(o => o.equip);
    const before = { primaryDpsKey: 'CombinedDPS', primaryDps: 50, life: 1025 };
    return { applied: false, rev: 5, verified: true, before,
      after: { ...before, primaryDps: equip ? 42 : 32.2, life: equip ? 1075 : 1025 },
      ops: equip ? [{ op: 'equip_item', applied: true }] : [],
      diff: { deltas: equip ? [{ stat: 'FireResist', before: -45, after: -30 }] : [] } };
  };
  return { build, record, input, cli, calls };
}

test('active skill follows indexed child even when its trigger is first and group entries are reordered', () => {
  const { build } = fixture();
  build.skills.groups[0].skills.reverse();
  const main = activeSkills(build).find(s => s.main);
  assert.equal(main.key, '9/2');
  assert.equal(main.names.cn, '烈炎风暴');
  assert.equal(main.names.tw, '烈炎風暴');
  assert.equal(main.level, 20);
  assert.equal(main.branches, 3);
  build.skills.skillWeaponSets = [{ index: 2, set1: false }];
  assert.equal(activeSkills(build).find(s => s.key === '2/1').enabled, false);
});

test('red text reports individual mechanisms with current engine values and blocks even when status missed them', async () => {
  const f = fixture();
  const coreSuspects = [
    { sourceNameZh: '风暴编织者: 折射灌注', line: 'When collecting an Elemental Infusion, gain another different Elemental Infusion' },
    { line: 'mana_remnants_chance_to_spawn_orb_on_killing_enemy_with_elemental_ailment_%=25' },
    { line: 'ward_remnants_gain_per_globe=212, ward_remnants_chance_to_spawn_orb_on_killing_enemy_%=22, ward_remnants_chance_to_spawn_remnant_on_immobilise_%=40' },
  ];
  let calls = 0;
  f.cli = async args => {
    assert.equal(args[0], 'diagnose');
    calls++;
    return { audit: { unsupportedMods: { gate: { required: true }, coreSuspects } } };
  };
  const gate = await diagnoseGate(f.cli, f.build.slot);
  assert.equal(gate.coreCount, 3);
  const panel = { slotGate: gate };
  const rows = key => diagnosticSections(panel, key).flatMap(s => s.entries);
  assert.match(rows().map(e => e.label + e.note).join('\n'), /折射灌注.*另一种.*\n魔力残片.*25%.*\n卡古兰残片.*22%.*40%.*212/);
  assert.deepEqual(rows('CombinedDPS').map(e => e.label), ['风暴编织者: 折射灌注']);
  assert.deepEqual(rows('TotalEHP').map(e => e.label), ['魔力残片', '卡古兰残片']);
  assert.deepEqual(rows('Mana').map(e => e.label), ['魔力残片']);
  assert.match(mechanismDetail({ sourceNameZh: '未知', line: '效果原文' }), /未知.*效果原文/);
  await assert.rejects(simulateEquipment(f), /折射灌注/);
  f.build.slotGate = gate;
  await assert.rejects(simulateEquipment(f), /核心机制/);
  assert.equal(calls, 2);
});

test('requires a successful diagnostic, a known position, an active gem and a complete identified item', async () => {
  const f = fixture();
  await assert.rejects(simulateEquipment({ ...f, cli: async () => { throw Error('offline'); } }), /无法确认/);
  for (const input of [{ skill: '9/9' }, { position: 'Helmet' }, { position: 'Ring 3' }, { revision: 2 }]) {
    await assert.rejects(simulateEquipment({ ...f, input: { ...f.input, ...input } }));
  }
  f.record.item.unidentified = true;
  await assert.rejects(simulateEquipment(f), /未鉴定/);
  f.record.item.unidentified = false;
  f.record.item.affixData = { groups: { others: [{ clipboard: { mapping: 'unmapped' } }] } };
  await assert.rejects(simulateEquipment(f), /识别不完整/);
  assert.equal(f.calls.length, 0);
});

test('uses the active weapon set, visible rings and explicit item source restrictions', () => {
  const { build, record } = fixture();
  assert.deepEqual(replacementSlots(build, record.item).map(s => s.name), ['Ring 1', 'Ring 2']);
  build.summary.weaponSetState = { activeWeaponSet: 2 };
  record.item.category = 'weapon.staff';
  const [slot] = replacementSlots(build, record.item);
  assert.equal(slot.name, 'Weapon 1 Swap');
  assert.match(swapBlock(build, record, slot, { enabled: true, fromItem: true }), /装备提供/);
  build.equipment.slots.push({ name: 'Weapon 2 Swap', selItemId: 7 });
  build.equipment.items.push({ id: 7, type: 'Shield' });
  assert.match(swapBlock(build, record, slot, { enabled: true }), /另一只手/);
});

test('compares both sides on the same selected skill and sends only stored equipment text', async () => {
  const f = fixture();
  f.input.itemText = 'ignored';
  const result = await simulateEquipment(f);
  assert.equal(result.applied, false);
  assert.equal(result.rows[0].before, 32.2);
  assert.equal(result.rows[0].after, 42);
  assert.equal(result.rows.find(r => r.key === 'FireResist').delta, 15);
  const ops = f.calls.filter(args => args[0] === 'what-if').map(args => JSON.parse(args[args.indexOf('--ops') + 1]));
  assert.deepEqual(ops[0], [{ skill: { mainSocketGroup: 2, mainActiveSkill: 1 } }]);
  assert.deepEqual(ops[1], [...ops[0], { equip: { slot: 'Ring 1', itemText: f.record.item.raw } }]);
  f.calls.length = 0;
  f.input.skill = '9/2';
  assert.equal((await simulateEquipment(f)).rows[0].before, 50);
  assert.equal(f.calls.filter(args => args[0] === 'what-if').length, 1);
});

test('rejects drift, unverified rollback and changed DPS definitions, relays fallback verbatim', async () => {
  const f = fixture();
  for (const [patch, code] of [[{ rev: 6 }, /变更/], [{ verified: false }, /回滚/], [{ applied: true }, /回滚/],
    [{ after: { primaryDpsKey: 'FullDPS' } }, /口径/], [{ restoreFallback: 'engine fallback' }, /^Error: engine fallback$/]]) {
    const cli = async args => ({ ...await f.cli(args), ...(args[0] === 'what-if' ? patch : {}) });
    await assert.rejects(simulateEquipment({ ...f, cli }), code);
  }
});

test('modifier comparison tracks sides and duplicate counts', () => {
  const mk = (prefixes, suffixes) => ({ affixData: { groups: { prefixes, suffixes } } });
  const row = { text: '10% increased Rarity' };
  const extra = { ...row };
  const suffix = { ...row };
  assert.deepEqual([...differentRows(mk([row, extra], [suffix]), mk([row], []))], [extra, suffix]);
});

test('stat shares require comparable values and the correct total', () => {
  const stats = { CombinedDPS: 220265.47685813, TotalDPS: 207967.5727155, TotalDotDPS: 12297.904142632 };
  const shares = fields => numericSection(fields, 'CombinedDPS').entries.map(e => e.basisTag);
  assert.deepEqual(shares(stats), ['94.42%', '5.58%']);
  assert.deepEqual(shares({ ...stats, CombinedDPS: 300000 }), ['', '']);
  assert.deepEqual(shares({ CombinedDPS: 0, TotalDPS: 0, TotalDotDPS: 0 }), ['', '']);
  assert.deepEqual(numericSection({ Mana: 400, ManaUnreserved: 300 }, 'Mana').entries.map(e => e.basisTag), ['75%', '25%']);
  assert.deepEqual(numericSection({ Spirit: 100, SpiritUnreserved: -10 }, 'Spirit').entries.map(e => e.basisTag), ['', '']);
  assert.equal(numericSection({ TotalEHP: 123, FireMaximumHitTaken: 80 }, 'TotalEHP').entries[0].value, '80');
  const pair = [{ kind: 'flat', number: 30 }, { kind: 'flat', number: 10 }];
  assert.deepEqual(sourceShares(pair), ['75%', '25%']);
  assert.deepEqual(sourceShares(pair.map(e => ({ ...e, kind: 'more' }))), []);
  assert.deepEqual(sourceShares([pair[0], { kind: 'flat', number: -4 }]), []);
  assert.deepEqual(sourceShares([pair[0], { kind: 'points', number: 5 }]), []);
});

test('separates warnings from unmodeled effects, preserving missing or partial diagnostics', async () => {
  const { build } = fixture();
  build.summary.warnings = ['You do not meet the Intelligence requirement of Firestorm'];
  build.slotGate = await diagnoseGate(async () => ({ audit: { unsupportedMods: {
    gate: { required: true, coreCount: 2 },
    coreSuspects: [{ sourceNameZh: '未知机制', line: '效果', impactSummary: '尚未模拟' }],
    impactful: [{ sourceNameZh: '次要机制', line: '额外效果', affectedDimensions: ['Mana'] }],
  } } }), 'fixture');
  const rows = key => diagnosticSections(build, key).flatMap(s => s.entries);
  assert.match(rows()[1].label, /另有 1 项/);
  assert.equal(rows('Mana')[0].label, '次要机制');
  assert.deepEqual(rows('Int').map(e => e.label), ['烈炎风暴的智慧需求未满足。']);
  assert.deepEqual(rows('Life'), []);
  build.slotGate = await diagnoseGate(async () => null, 'fixture');
  assert.match(diagnosticSections(build)[0].title, /检查未完成/);
});

test('buildCombinedDpsPart preserves formulas for pure hit and hit+ignite DPS', () => {
  const emptyBuckets = { equipment: [], jewels: [], accessories: [], skills: [], conversion: [], tree: [], other: [], formula: [] };
  const hitOnly = buildCombinedDpsPart(
    { TotalDPS: { ...emptyBuckets, formula: ['100 (average damage)', 'x 2.50 (hit rate)', '= 250'] } },
    { CombinedDPS: 250, TotalDPS: 250, TotalDotDPS: 0 },
  );
  assert.deepEqual(hitOnly.formula, ['100 (average damage)', 'x 2.50 (hit rate)', '= 250']);
  assert.deepEqual(hitOnly.formulaGroups.map(g => g.key), ['TotalDPS']);

  const hitAndIgnite = buildCombinedDpsPart(
    {
      TotalDPS: { ...emptyBuckets, formula: ['41593.5 (average damage)', 'x 5.00 (hit rate)', '= 207967.6'] },
      AverageHit: { ...emptyBuckets, formula: ['32893.4 x (1 - 0.1603)', '= 41593.5'] },
      PreEffectiveCritChance: { ...emptyBuckets, formula: ['7 (base)', 'x 2.29 (increased/reduced)', '= 16.03%'] },
      IgniteDPS: { ...emptyBuckets, formula: ['Average DPS for all Ignites:', '10511.0 (base damage per second)', '= 12297.9 per second'] },
    },
    { CombinedDPS: 220265.5, TotalDPS: 207967.6, TotalDotDPS: 12297.9 },
  );
  assert.ok(hitAndIgnite.formula.length >= 2);
  assert.match(hitAndIgnite.formula[0], /207967\.6 \+ 12297\.9 = 220265\.5/);
  assert.deepEqual(
    hitAndIgnite.formulaGroups.map(g => g.key),
    ['TotalDPS', 'IgniteDPS', 'AverageHit', 'PreEffectiveCritChance'],
  );
});

test('cardFromWishlistItem strictly keeps only explicit values and blocks missing fields (A3)', () => {
  const wl = {
    id: 'wl_test',
    label: 'Ruby Ring',
    spec: {
      category: 'accessory.ring',
      rarity: 'rare',
      baseName: '',
      stats: [
        { id: 's1', enabled: true, group: 'prefix', text: '+# to maximum Life', min: 112, max: null },
        { id: 's2', enabled: true, group: 'suffix', text: '+#% to Fire Resistance', min: null, max: 35 },
        { id: 's3', enabled: true, group: 'suffix', text: '+#% to Cold Resistance', min: null, max: null },
        { id: 's4', enabled: true, group: 'suffix', groupRole: 'not', text: '+# to Intelligence', min: 10 },
      ],
    },
  };
  const card = cardFromWishlistItem(wl, 'cn');
  assert.equal(card.quality, null);
  assert.equal(card.baseName, '');
  assert.equal(card.prefixes[0].values[0], '112');
  assert.equal(card.suffixes[0].values[0], '35');
  assert.equal(card.suffixes[1].values[0], '');
  assert.equal(card.suffixes.length, 2); // NOT stat skipped

  const blocked = validateAndSynthesizePobItem(card);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.missingBase, true);
  assert.equal(blocked.missingModIds.length, 1);

  card.baseName = 'Ruby Ring';
  card.suffixes[1].values[0] = '28';
  const ok = validateAndSynthesizePobItem(card);
  assert.equal(ok.ok, true);
  assert.match(ok.itemText, /Rarity: RARE/);
  assert.match(ok.itemText, /Ruby Ring/);
  assert.match(ok.itemText, /\+112 to maximum Life/);
  assert.match(ok.itemText, /\+35% to Fire Resistance/);
  assert.match(ok.itemText, /\+28% to Cold Resistance/);
  assert.doesNotMatch(ok.itemText, /Quality:/);
});

test('cardFromEquippedItem synthesizes valid PoB2 item text and jewel slots are supported', () => {
  const item = {
    id: 10,
    rarity: 'RARE',
    title: 'Storm Band',
    baseName: 'Iron Ring',
    type: 'Ring',
    properties: ['Item Level: 80', 'Quality: 20', 'Sockets: S'],
    affixData: {
      groups: {
        implicits: [{ linesByLang: { en: ['Adds 2 to 4 Physical Damage to Attacks'] } }],
        prefixes: [{ linesByLang: { en: ['+65 to maximum Life'] }, sourceFlags: ['fractured'] }],
        suffixes: [{ linesByLang: { en: ['+30% to Fire Resistance'] } }],
      },
    },
  };
  const card = cardFromEquippedItem(item, 'Ring 1', 'cn');
  card.prefixes[0].values[0] = '95';
  const res = validateAndSynthesizePobItem(card);
  assert.equal(res.ok, true);
  assert.match(res.itemText, /Item Level: 80/);
  assert.match(res.itemText, /Quality: 20/);
  assert.match(res.itemText, /Implicits: 1/);
  assert.match(res.itemText, /\{fractured\}\+95 to maximum Life/);

  const { build } = fixture();
  build.equipment.slots.push({ name: 'Jewel 13511', nodeId: 13511, socketIndex: 1, shown: true, selItemId: 99 });
  build.equipment.items.push({ id: 99, type: 'Jewel', category: 'jewel', rarity: 'RARE', baseName: 'Sapphire' });
  const jewelSlots = replacementSlots(build, { type: 'Jewel', category: 'jewel' });
  assert.deepEqual(jewelSlots.map(s => s.name), ['Jewel 13511']);
  assert.ok(allEquipSlots(build).some(s => s.name === 'Jewel 13511' && s.isJewel));
});

test('jewel addition requires an allocated empty socket even when PoB reports active=false', async () => {
  const f = fixture();
  const { build, input, record } = f;
  build.tree = { allocatedNodes: [344, 345, 346, 347, 348, 349] };
  const socket = (id, extra) => ({ name: 'Jewel ' + id, nodeId: id, socketIndex: id - 343,
    active: false, inactive: false, shown: true, selItemId: 0, ...extra });
  build.equipment.slots.push(socket(344), socket(345, { selItemId: 42 }), socket(346, { inactive: true }),
    socket(347, { shown: false }), socket(348, { selItemId: 99 }), socket(349, { selItemId: null }), socket(350));
  build.equipment.items.push({ id: 42, type: 'Jewel', category: 'jewel' });
  assert.deepEqual(emptyJewelSlots(build).map(s => s.name), ['Jewel 344']);
  assert.deepEqual(emptyJewelSlots({ ...build, tree: null }), []);
  input.mode = 'add-jewel';
  await assert.rejects(simulateEquipment(f), /空天赋孔/);
  record.source = 'custom-card';
  record.item.category = 'jewel';
  input.position = 'Jewel 344';
  await assert.rejects(simulateEquipment(f), /底材/);
  record.item.raw = 'Rarity: RARE\nTest Spark\nSapphire\nImplicits: 0\n12% increased Spell Damage';
  for (const id of [345, 346, 347, 348, 349, 350]) {
    await assert.rejects(simulateEquipment({ ...f, input: { ...input, position: 'Jewel ' + id } }), /空天赋孔/);
  }
  assert.equal(f.calls.length, 0);
  assert.equal((await simulateEquipment(f)).position, 'Jewel 344');
  const ops = JSON.parse(f.calls.findLast(args => args.includes('--ops'))[5]);
  assert.deepEqual(ops.at(-1), { equip: { slot: 'Jewel 344', itemText: record.item.raw } });
  input.position = 'Jewel 345';
  delete input.mode;
  await assert.rejects(simulateEquipment(f), /明确选择替换/);
  input.mode = 'replace-jewel';
  assert.equal((await simulateEquipment(f)).position, 'Jewel 345');
  assert.equal(build.equipment.slots.find(s => s.name === 'Jewel 345').selItemId, 42);
});

test('acknowledgement is scoped to the build and the set of unmodeled mechanics', () => {
  const { build } = fixture();
  assert.equal(gatePreference(build, 'one'), null);
  build.slotGate = { required: true, gateKey: 'a', coreCount: 2, reasons: ['fire', 'ice'] };
  assert.equal(gatePreference(build), null);
  const original = gatePreference(build, 'one');
  assert.notEqual(gatePreference(build, 'two').key, original.key);
  assert.notEqual(gatePreference({ ...build, slot: 'other' }, 'one').key, original.key);
  build.slotGate.reasons.reverse();
  assert.deepEqual(gatePreference(build, 'one'), original);
  build.slotGate.reasons[0] = 'lightning';
  assert.notEqual(gatePreference(build, 'one').value, original.value);
  build.slotGate.gateKey = null;
  assert.equal(gatePreference(build, 'one'), null);
});

test('comparison respects duplicate modifiers and multi-line implicits keep their count', () => {
  const row = { lines: ['+10 to maximum Life'] };
  const item = { baseName: 'Iron Ring', affixData: { groups: { prefixes: [row, { ...row }] } } };
  const card = cardFromEquippedItem(item);
  assert.equal(changedEquippedRows(item, card).size, 0);
  card.prefixes[0].values[0] = '20';
  assert.equal(changedEquippedRows(item, card).size, 1);
  card.implicits = [createModFromSearchHit({ parts: [{ texts: { en: '+# to Strength' } },
    { texts: { en: '+# to Dexterity' } }] }, 'implicits', 'en', [3, 4])];
  assert.match(validateAndSynthesizePobItem(card).itemText, /Implicits: 2\n\+3 to Strength\n\+4 to Dexterity/);
  const result = buildCombinedDpsPart({}, { TotalDPS: 80, TotalDotDPS: 10, CombinedDPS: 100 });
  assert.deepEqual(result.formula, []);
});

test('simulateEquipment enforces explicit matching ackGateKey for red-text builds', async () => {
  const f = fixture();
  f.build.slotGate = { required: true, gateKey: 'abc123', coreCount: 1, reasons: ['折射灌注 · 未完整模拟'] };
  const calls = [];
  f.cli = async args => {
    calls.push(args);
    if (args[0] === 'diagnose') {
      return {
        audit: { unsupportedMods: {
          gate: { required: true, gateKey: 'abc123', coreCount: 1 },
          coreSuspects: [{ sourceNameZh: '折射灌注', line: 'When collecting an Elemental Infusion, gain another different Elemental Infusion' }],
        } },
      };
    }
    if (args[0] === 'status') return { slots: { fixture: { rev: 5, hasLoadedBuild: true, redTextGate: { required: true } } } };
    const before = { primaryDpsKey: 'CombinedDPS', primaryDps: 50, life: 1025 };
    return {
      applied: false, rev: 5, verified: true, redTextGate: { required: true },
      before, after: { ...before, primaryDps: 62, life: 1050 },
      ops: [{ op: 'equip_item', applied: true }],
      diff: { deltas: [{ stat: 'Life', before: 1025, after: 1050 }] },
    };
  };
  await assert.rejects(simulateEquipment(f), /核心机制/);
  await assert.rejects(simulateEquipment({ ...f, input: { ...f.input, ackGateKey: 'wrong' } }), /核心机制/);
  const result = await simulateEquipment({ ...f, input: { ...f.input, skill: '9/2', ackGateKey: 'abc123' } });
  assert.equal(result.redTextAcknowledged, true);
  assert.equal(result.unmodeledMechanisms.length, 1);
  assert.equal(result.rows.find(r => r.key === 'CombinedDPS').after, 62);
  const whatIfCall = calls.find(a => a[0] === 'what-if');
  assert.ok(whatIfCall.includes('--red-text-ack'));
  assert.equal(whatIfCall[whatIfCall.indexOf('--red-text-ack') + 1], 'abc123');
  const oldCli = f.cli;
  f.input.ackGateKey = 'abc123';
  for (const phase of ['diagnose', 'status', 'what-if']) {
    f.cli = async args => {
      const result = await oldCli(args);
      if (args[0] === phase) {
        const target = phase === 'status' ? result.slots.fixture : result;
        target.redTextGate = { required: true, gateKey: 'changed' };
      }
      return result;
    };
    await assert.rejects(simulateEquipment(f), /核心机制|配装已变更|验证回滚/);
  }
});

test('cardFromWishlistItem merges compiled.appliedSummary.stats and formats array sockets', () => {
  const wl = {
    id: 'wl_compiled',
    label: 'Compiled Vile Robe',
    spec: {
      category: 'armour.chest',
      rarity: 'rare',
      baseName: 'Vile Robe',
      stats: [
        { statId: 'explicit.stat_4015621042', enabled: true, group: 'prefix', min: 57, max: null },
        { statId: 'explicit.stat_4052037485', enabled: true, group: 'prefix', min: null, max: null },
      ],
    },
    compiled: {
      appliedSummary: {
        stats: [
          {
            id: 'explicit.stat_4015621042', domain: 'explicit', group: 'prefix', min: 57, max: null,
            texts: { en: '#% increased Energy Shield', cn: '提高 #% 能量护盾', tw: '增加 #% 能量護盾' },
          },
          {
            id: 'explicit.stat_4052037485', domain: 'explicit', group: 'prefix', min: null, max: null,
            texts: { en: '+# to maximum Energy Shield (Local)', cn: '+# 最大能量护盾', tw: '+# 最大能量護盾' },
          },
        ],
      },
    },
  };
  const card = cardFromWishlistItem(wl, 'tw');
  assert.equal(card.prefixes.length, 2);
  assert.equal(card.prefixes[0].values[0], '57');
  assert.equal(card.prefixes[1].values[0], '');
  const synth = validateAndSynthesizePobItem(card);
  assert.equal(synth.ok, false);
  assert.equal(synth.missingModIds.length, 1);

  card.prefixes[1].values[0] = '72';
  const ok = validateAndSynthesizePobItem(card);
  assert.equal(ok.ok, true);
  assert.match(ok.itemText, /57% increased Energy Shield/);
  assert.match(ok.itemText, /\+72 to maximum Energy Shield$/m);

  const equipped = cardFromEquippedItem({
    id: 5, rarity: 'RARE', title: 'Test Robe', baseName: 'Vile Robe', type: 'Body Armour',
    sockets: [{ group: 1 }, { group: 2 }],
    affixData: { groups: { prefixes: [{ linesByLang: { en: ['+72 to maximum Energy Shield'] } }] } },
  }, 'Body Armour', 'tw');
  assert.equal(equipped.sockets, 'S S');
});

test('cardFromEquippedItem keeps localized rune/origin tagChips and flags multi-line hybrids', () => {
  const item = {
    id: 20, rarity: 'RARE', title: 'Oblivion Gnarl', baseName: 'Paralysing Staff', type: 'Staff',
    affixData: {
      slug: 'Staves',
      groups: {
        implicits: [{
          linesByLang: { en: ['50% increased Spell Damage'], tw: ['增加 50%法術傷害'] },
          tagKeys: ['rune'],
          tagsByLang: { tw: ['符文'] },
          origin: { kind: 'rune', names: { tw: '高階鍛鐵符文', en: 'Greater Iron Rune' } },
        }],
        suffixes: [{
          linesByLang: {
            en: ['Gain 15% of Elemental Damage as Extra Cold Damage', '40% increased Cast Speed'],
            tw: ['獲得等同於15%元素傷害的額外冰冷傷害', '增加40%施法速度'],
          },
          tagKeys: ['alloy'],
          tagsByLang: { tw: ['合金'] },
          origin: { kind: 'alloy', evidence: 'inferred', names: { tw: '超凡合金', en: 'Transcendent Alloy' } },
        }],
      },
    },
  };
  const card = cardFromEquippedItem(item, 'Weapon 1', 'tw');
  assert.equal(card.affixSlug, 'Staves');
  assert.equal(card.implicits[0].tagChips[0].label, '高階鍛鐵符文');
  assert.equal(card.suffixes[0].isHybrid, true);
  assert.equal(card.suffixes[0].tagChips[0].label, '可能來自超凡合金');
  assert.equal(changedEquippedRows(item, card).size, 0);

  const curMod = createModFromCurrencyResult({
    id: 'ess_1',
    affixType: 'prefix',
    pool: 'essence',
    templates: { en: 'Adds (13-20) to (23-34) Physical Damage', tw: '附加(13-20)至(23-34)物理傷害' },
    ranges: [[13, 20], [23, 34]],
  }, { subKind: 'essence', names: { tw: '磨礪精髓', en: 'Essence of Abrasion' } }, 'tw');
  assert.equal(curMod.bucket, 'prefixes');
  assert.deepEqual(curMod.values, ['20', '34']);
  assert.equal(curMod.rangeText, '13–20 / 23–34');
  assert.equal(curMod.tagChips[0].label, '磨礪精髓');
  card.prefixes.push(curMod);
  const synth = validateAndSynthesizePobItem(card);
  assert.equal(synth.ok, true);
  assert.match(synth.itemText, /Adds 20 to 34 Physical Damage/);
});

test('resolveAffixSlugForCard and createModFromCurrencyResult handle normal, desecrated, and essence pools', () => {
  const gearSlugs = [
    { slug: 'Rings', cat: 'accessory.ring', hasNormalPool: true },
    { slug: 'Staves', cat: 'weapon.staff', hasNormalPool: true },
    { slug: 'Body_Armours_int', cat: 'armour.chest', hasNormalPool: true },
  ];
  assert.equal(resolveAffixSlugForCard({ affixSlug: 'Body_Armours_str', category: 'armour.chest' }, gearSlugs), 'Body_Armours_str');
  assert.equal(resolveAffixSlugForCard({ affixSlug: '', category: 'weapon.staff' }, gearSlugs), 'Staves');
  assert.equal(resolveAffixSlugForCard({ affixSlug: '', category: 'accessory.ring' }, gearSlugs), 'Rings');
  assert.equal(resolveAffixSlugForCard({ affixSlug: '', category: 'unknown.slot' }, gearSlugs), '');
  assert.equal(resolveAffixSlugForCard(null, gearSlugs), '');

  const normalMod = createModFromCurrencyResult({
    id: 'ex_1',
    affixType: 'suffix',
    pool: 'normal',
    tier: 1,
    templates: { en: '+(41-45)% to Lightning Resistance', tw: '+(41-45)%閃電抗性' },
    ranges: [[41, 45]],
  }, { subKind: 'currency', names: { tw: '崇高石', en: 'Exalted Orb' } }, 'tw');
  assert.equal(normalMod.bucket, 'suffixes');
  assert.deepEqual(normalMod.values, ['45']);
  assert.deepEqual(normalMod.sourceFlags, []);
  assert.deepEqual(normalMod.tagChips, []);

  const desecMod = createModFromCurrencyResult({
    id: 'des_1',
    affixType: 'prefix',
    pool: 'desecrated',
    templates: { en: '(20-29)% increased Spell Damage', tw: '增加(20-29)%法術傷害' },
    ranges: [[20, 29]],
  }, { subKind: 'bone', names: { tw: '遠古鎖骨', en: 'Ancient Collarbone' } }, 'tw');
  assert.equal(desecMod.bucket, 'prefixes');
  assert.deepEqual(desecMod.sourceFlags, ['desecrated']);
  assert.equal(desecMod.tagChips[0].key, 'desecrated');
  assert.equal(desecMod.tagChips[0].label, '遠古鎖骨');
});

test('currency mod fixes: flat damage range alignment, multi-subtype slug guard, desecrated reveal origin, and pending review blocking', () => {
  // 1. Flat damage with fixed min/max must not shift range index
  const flatLight = createModFromCurrencyResult({
    id: 'flat_l',
    affixType: 'prefix',
    pool: 'normal',
    tier: 5,
    templates: { en: 'Adds 1 to (28-32) Lightning damage to Attacks', tw: '攻擊附加1至(28-32)閃電傷害' },
    ranges: [[1, 1], [28, 32]],
  }, { subKind: 'currency', names: { tw: '崇高石', en: 'Exalted Orb' } }, 'tw');
  assert.deepEqual(flatLight.values, ['32']);
  assert.equal(flatLight.rangeText, '28–32');

  const flatPhys = createModFromCurrencyResult({
    id: 'flat_p',
    affixType: 'prefix',
    pool: 'normal',
    tier: 7,
    templates: { en: 'Adds (1-2) to 3 Physical Damage to Attacks', tw: '攻擊附加(1-2)至3物理傷害' },
    ranges: [[1, 2], [3, 3]],
  }, { subKind: 'currency', names: { tw: '崇高石', en: 'Exalted Orb' } }, 'tw');
  assert.deepEqual(flatPhys.values, ['2']);
  assert.equal(flatPhys.rangeText, '1–2');

  const hybridFixed = createModFromCurrencyResult({
    id: 'hyb_f',
    affixType: 'suffix',
    pool: 'normal',
    tier: 6,
    templates: { en: '(18-22)% increased Mana Regeneration Rate\n15% increased Light Radius', tw: '增加(18-22)%魔力回復率\n增加15%照亮範圍' },
    ranges: [[18, 22], [15, 15]],
  }, { subKind: 'currency', names: { tw: '崇高石', en: 'Exalted Orb' } }, 'tw');
  assert.deepEqual(hybridFixed.values, ['22']);
  assert.equal(hybridFixed.rangeText, '18–22');

  // 2. Normal-pool mod chosen via Reveal_Desecrated or bone must keep {desecrated} origin
  const revealedNormal = createModFromCurrencyResult({
    id: 'rev_n',
    affixType: 'suffix',
    pool: 'normal',
    tier: 1,
    templates: { en: '+(41-45)% to Fire Resistance', tw: '+(41-45)%火焰抗性' },
    ranges: [[41, 45]],
  }, { subKind: 'reveal', names: { tw: '揭示褻瀆詞綴', en: 'Reveal Desecrated' } }, 'tw');
  assert.deepEqual(revealedNormal.sourceFlags, ['desecrated']);
  assert.equal(revealedNormal.tagChips[0].key, 'desecrated');

  const boneNormal = createModFromCurrencyResult({
    id: 'bone_n',
    affixType: 'suffix',
    pool: 'normal',
    tier: 1,
    templates: { en: '+(41-45)% to Cold Resistance', tw: '+(41-45)%冰冷抗性' },
    ranges: [[41, 45]],
  }, { subKind: 'bone', names: { tw: '遠古鎖骨', en: 'Ancient Collarbone' } }, 'tw');
  assert.deepEqual(boneNormal.sourceFlags, ['desecrated']);
  assert.equal(boneNormal.tagChips[0].key, 'desecrated');

  // 3. Pending-review mod (e.g. Sceptre Adaptive Alloy) stays marked and blocks simulation while enabled
  const pendingAlloy = createModFromCurrencyResult({
    id: 'alloy_p',
    affixType: 'prefix',
    pool: 'perfect_essence',
    status: 'pending',
    pending: '权杖适性合金缺少对应的 PoB 结果',
    templates: { en: '(30-50)% Surpassing Chance to gain a Puppet Master stack whenever you use a Command Skill', tw: '每當你使用號令技能時，有(30-50)%滿溢機率獲得一層傀儡大師' },
    ranges: [[30, 50]],
  }, { subKind: 'alloy', names: { tw: '適性合金', en: 'Adaptive Alloy' } }, 'tw');
  assert.equal(pendingAlloy.pending, true);
  assert.match(pendingAlloy.pendingReason, /权杖适性合金/);

  const testCard = {
    sourceKind: 'custom', dirty: true, rarity: 'RARE', title: 'Test Ring', baseName: 'Ruby Ring',
    implicits: [], prefixes: [flatLight, pendingAlloy], suffixes: [revealedNormal], others: [],
  };
  const blocked = validateAndSynthesizePobItem(testCard);
  assert.equal(blocked.ok, false);
  assert.deepEqual(blocked.pendingModIds, [pendingAlloy.id]);
  assert.match(blocked.errors.join('\n'), /待核词条/);

  pendingAlloy.enabled = false;
  const unblocked = validateAndSynthesizePobItem(testCard);
  assert.equal(unblocked.ok, true);
  assert.match(unblocked.itemText, /Adds 1 to 32 Lightning damage to Attacks/);
  assert.match(unblocked.itemText, /\{desecrated\}\+45% to Fire Resistance/);
  assert.doesNotMatch(unblocked.itemText, /Puppet Master/);

  // 4. Multi-subtype categories (e.g. armour.chest) must NOT silently fall back to Body_Armours_int
  const multiSlugs = [
    { slug: 'Body_Armours_int', cat: 'armour.chest', hasNormalPool: true },
    { slug: 'Body_Armours_str', cat: 'armour.chest', hasNormalPool: true },
    { slug: 'Staves', cat: 'weapon.staff', hasNormalPool: true },
  ];
  assert.equal(resolveAffixSlugForCard({ affixSlug: '', category: 'armour.chest' }, multiSlugs), '');
  assert.equal(resolveAffixSlugForCard({ affixSlug: 'Body_Armours_str', category: 'armour.chest' }, multiSlugs), 'Body_Armours_str');
  assert.equal(resolveAffixSlugForCard({ affixSlug: '', category: 'weapon.staff' }, multiSlugs), 'Staves');
});

test('validateCurrencyScopeForCard blocks unresolved or mismatched pool/directed scopes including omens', () => {
  assert.deepEqual(validateCurrencyScopeForCard({ mode: 'state_only' }, ''), { ok: true, mode: 'state_only' });
  assert.deepEqual(
    validateCurrencyScopeForCard({ mode: 'pool', selectedSlug: 'Rings', applicableSlugs: ['Rings', 'Body_Armours_str'] }, ''),
    { ok: false, reason: 'unresolved_base' },
  );
  assert.deepEqual(
    validateCurrencyScopeForCard({ mode: 'directed', selectedSlug: 'Rings', applicableSlugs: ['Rings'] }, ''),
    { ok: false, reason: 'unresolved_base' },
  );
  assert.deepEqual(
    validateCurrencyScopeForCard({ mode: 'pool', selectedSlug: 'Rings', applicableSlugs: ['Rings', 'Body_Armours_str'] }, 'Body_Armours_str'),
    { ok: false, reason: 'slug_mismatch', selectedSlug: 'Rings', applicableSlugs: ['Rings', 'Body_Armours_str'] },
  );
  assert.deepEqual(
    validateCurrencyScopeForCard({ mode: 'pool', selectedSlug: 'Rings', applicableSlugs: ['Rings'] }, 'Body_Armours_str'),
    { ok: false, reason: 'inapplicable_slot', applicableSlugs: ['Rings'] },
  );
  assert.deepEqual(
    validateCurrencyScopeForCard({ mode: 'pool', selectedSlug: 'Body_Armours_str', applicableSlugs: ['Rings', 'Body_Armours_str'] }, 'Body_Armours_str'),
    { ok: true, mode: 'pool', selectedSlug: 'Body_Armours_str' },
  );
});

test('editing a copied robe updates actual tiers, outliers and blank rolls without changing its original stats', () => {
  const item = { baseName: 'Runeforged Vile Robe', type: 'Body Armour', rarity: 'RARE',
    raw: 'Item Level: 67\nImplicits: 0\n+72 to maximum Energy Shield' };
  const enriched = { ...item, ...enrichItemAffixes({ rootDir: fileURLToPath(new URL('..', import.meta.url)) }, item) };
  const [mod] = cardFromEquippedItem(enriched, 'Body Armour').prefixes;
  for (const [value, status, tier, rangeText] of [
    ['72', 'matched', 4, '61–73'], ['80', 'matched', 3, '74–80'], ['96', 'matched', 1, '91–96'],
    ['100', 'above', null, '10–96'], ['5', 'below', null, '10–96'], ['', 'blank', null, ''],
  ]) {
    mod.values[0] = value;
    assert.deepEqual(resolveEquipmentRoll(mod), { status, tier, rangeText });
  }
  assert.equal(enriched.affixData.groups.prefixes[0].tier, 4);
  assert.equal(enriched.affixData.groups.prefixes[0].values[0], 72);
  const old = { ...mod, values: ['100'], rollTiers: [], partialRollTiers: true };
  assert.equal(resolveEquipmentRoll(old).status, 'outside');
});

test('rolls use both damage endpoints and every hybrid part rather than a Trade2 average', () => {
  const mod = createModFromSearchHit({ texts: { en: 'Adds # to # Fire Damage' },
    tierLadder: { tiers: [
      { tier: 1, rollRanges: [[10, 15], [24, 36]] }, { tier: 2, rollRanges: [[8, 12], [20, 29]] },
    ] } }, 'prefixes', 'en', [10, 25]);
  assert.equal(resolveEquipmentRoll(mod).tier, 'T1 / T2');
  mod.values = ['9', '32'];
  assert.equal(resolveEquipmentRoll(mod).status, 'outside');
  const parts = ['# to maximum Energy Shield', '#% increased Energy Shield'].map((en, i) => ({
    texts: { en }, tierLadder: { tiers: [
      { tier: 1, min: [26,39][i], max: [30,42][i] }, { tier: 2, min: [21,33][i], max: [25,38][i] },
    ] },
  }));
  const compound = createModFromSearchHit({ parts }, 'prefixes', 'en', [27, 40]);
  assert.equal(resolveEquipmentRoll(compound).tier, 1);
  compound.values[1] = '36';
  assert.equal(resolveEquipmentRoll(compound).status, 'outside');
});

test('same-skill swap reports EHP, all five maximum hits, panel changes and unchanged stats even with identical DPS', async () => {
  const f = fixture();
  f.input.skill = '9/2';
  const changes = { PhysicalMaximumHitTaken: 123, FireMaximumHitTaken: 200, ColdMaximumHitTaken: 50,
    LightningMaximumHitTaken: 0, ChaosMaximumHitTaken: -40, EnergyShield: 100, Int: 5, ManaRegenRecovery: 2.4,
    EvadeChance: 1, DeflectionRating: 2, DeflectChance: 3 };
  const result = await simulateEquipment({ ...f, cli: async args => {
    const reply = await f.cli(args);
    if (args[0] === 'what-if') {
      reply.before.totalEhp = 1100;
      reply.after = { ...reply.before, totalEhp: 1250 };
      reply.diff.deltas = Object.entries(changes).map(([stat, delta]) => ({ stat, before: 100, after: 100 + delta }));
    }
    return reply;
  } });
  const byKey = new Map(result.rows.map(row => [row.key, row]));
  assert.equal(byKey.get('CombinedDPS').delta, 0);
  assert.equal(byKey.get('TotalEHP').delta, 150);
  for (const [key, delta] of Object.entries(changes)) {
    assert.equal(byKey.get(key).before, 100);
    assert.equal(byKey.get(key).after, 100 + delta);
    assert.ok(Math.abs(byKey.get(key).delta - delta) < 0.000001);
  }
  assert.equal(byKey.has('Armour'), false);
});

test('unchanged capped resistance does not imply the same excess after a swap', async () => {
  const f = fixture();
  f.input.skill = '9/2';
  f.build.summary.defence = { ColdResistOverCap: 25 };
  f.build.summary.coreStats.ColdResist = 75;
  const result = await simulateEquipment(f);
  assert.equal(result.beforeStats.ColdResistOverCap, 25);
  assert.equal(result.afterStats.ColdResistOverCap, undefined);
  const { resistOverCapForPhase } = await import('../dist/equipment-diff-panel.js');
  assert.equal(resistOverCapForPhase('ColdResist', 'after', { delta: 0 }, result, f.build), null);
});
