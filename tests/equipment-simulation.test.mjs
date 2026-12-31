import assert from 'node:assert/strict';
import test from 'node:test';
import { diagnoseGate, mechanismDetail, simulateEquipment } from '../equipment-simulation.mjs';
import { activeSkills, replacementSlots, swapBlock } from '../dist/equipment-context.js';
import { differentRows } from '../dist/equipment-compare.js';
import { diagnosticSections, numericSection, sourceShares } from '../dist/pob-details.js';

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
