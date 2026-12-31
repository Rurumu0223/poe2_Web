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
  createModFromSearchHit,
  validateAndSynthesizePobItem,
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
