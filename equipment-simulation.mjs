import { activeSkills, replacementSlots, swapBlock } from './dist/equipment-context.js';

export function mechanismDetail(entry) {
  const line = String(entry.line ?? '');
  const source = entry.sourceNameZh || entry.sourceName || '';
  const stat = key => line.match(new RegExp(key + '\\s*[:=]\\s*(\\d+)'))?.[1];
  if (/When collecting an Elemental Infusion, gain another different Elemental Infusion/i.test(line)) {
    return (entry.sourceNameZh || '折射灌注') + ' · 拾取元素灌注时额外获得另一种灌注，相关联动未完整模拟。';
  }
  const mana = stat('mana_remnants_chance_to_spawn_orb_on_killing_enemy_with_elemental_ailment_%');
  if (mana) return '魔力残片 · 击杀受元素异常状态影响的敌人时有 ' + mana + '% 几率生成残片。魔力恢复与溢出循环未计入有效生命池。';
  const ward = stat('ward_remnants_gain_per_globe');
  const kill = stat('ward_remnants_chance_to_spawn_orb_on_killing_enemy_%');
  const stop = stat('ward_remnants_chance_to_spawn_remnant_on_immobilise_%');
  if (ward && kill && stop) return '卡古兰残片 · 击杀有 ' + kill + '%、使敌人无法行动有 ' + stop +
    '% 几率生成残片，每颗获得 ' + ward + ' 防护。此循环未计入有效生命池。';
  const parts = [source || entry.slot, line, entry.impactSummary || entry.gateQuestionZh];
  return [...new Set(parts.filter(text => typeof text === 'string' && text.trim()))].join(' · ');
}

function mechanismRows(entries) {
  if (!Array.isArray(entries)) return [];
  return entries.flatMap(entry => {
    if (!entry) return [];
    const text = mechanismDetail(entry);
    if (!text) return [];
    const dimensions = Array.isArray(entry.affectedDimensions) ? entry.affectedDimensions.filter(d => typeof d === 'string') : [];
    if (/mana_remnants_/.test(entry.line)) dimensions.push('Mana', 'TotalEHP');
    if (/ward_remnants_/.test(entry.line)) dimensions.push('TotalEHP');
    if (/When collecting an Elemental Infusion/i.test(entry.line)) dimensions.push('CombinedDPS');
    return [{ text, dimensions: [...new Set(dimensions)], slot: entry.slot, weaponSet: entry.weaponSet }];
  });
}

export async function diagnoseGate(cli, slot, fallback) {
  const result = await cli(['diagnose', '--target', slot, '--fields', 'audit.unsupportedMods']).catch(() => null);
  const mods = result?.audit?.unsupportedMods;
  const gate = result?.redTextGate ?? mods?.gate;
  const core = mechanismRows(mods?.coreSuspects);
  const reasons = core.map(entry => entry.text);
  const impactful = mechanismRows(mods?.impactful).filter(entry => !reasons.includes(entry.text));
  const blocked = gate?.required || mods?.gate?.required || fallback?.required || reasons.length > 0;
  const gateKey = gate?.gateKey ?? mods?.gate?.gateKey ?? fallback?.gateKey ?? null;
  return { required: blocked ? true : gate?.required === false ? false : null,
    state: blocked ? 'BLOCKED' : gate?.required === false ? 'CLEAR' : 'UNKNOWN',
    gateKey: blocked ? gateKey : null,
    coreCount: Math.max(gate?.coreCount ?? 0, mods?.gate?.coreCount ?? 0, fallback?.coreCount ?? 0, reasons.length),
    reasons, core, impactful };
}

function reject(message) {
  throw Object.assign(new Error(message), { status: 409 });
}

export async function simulateEquipment({ cli, build, record, input }) {
  const slot = replacementSlots(build, record.item).find(s => s.name === input.position);
  const addingJewel = input.mode === 'add-jewel';
  if (addingJewel && (!slot?.isJewel || slot.equipped)) reject('添加珠宝只能选择已解锁的空天赋孔，不会替换已有珠宝。');
  if (slot?.isJewel && !slot.equipped && !addingJewel) reject('请使用添加珠宝模式选择空孔。');
  if (slot?.isJewel && slot.equipped && input.mode !== 'replace-jewel') reject('该孔已有珠宝，请明确选择替换或改用空孔。');
  if (input.mode === 'replace-jewel' && (!slot?.isJewel || !slot.equipped)) reject('待替换的珠宝已变更。');
  if (record.source === 'custom-card') {
    const [rarity, name, base] = record.item.raw.split(/\r?\n/);
    const actualBase = /^Rarity:\s*(?:RARE|UNIQUE)$/i.test(rarity) ? base : name;
    const isJewel = /^(?:(?:Time-Lost )?(?:Ruby|Emerald|Sapphire|Diamond)|Timeless Jewel)$/i.test(actualBase?.trim());
    if (isJewel !== Boolean(slot?.isJewel)) reject('装备底材和珠宝孔位不匹配。');
  }
  const skill = activeSkills(build).find(s => s.key === input.skill);
  const wantsRedTextAck = Boolean(build.slotGate?.required && build.slotGate.gateKey && input.ackGateKey === build.slotGate.gateKey);
  const blocked = swapBlock(build, record, slot, skill, { allowRedTextAck: wantsRedTextAck });
  if (blocked) reject(blocked);
  const stale = '配装已变更，请重新加载角色后再试算。';
  if (input.revision !== build.slotRevision) reject(stale);
  const gate = await diagnoseGate(cli, build.slot);
  let redTextAck = null;
  if (gate.required === true) {
    if (wantsRedTextAck && gate.gateKey && input.ackGateKey.trim() === gate.gateKey) {
      redTextAck = gate.gateKey;
    } else {
      reject(['无法确认核心机制已完整模拟，已停止试算。', ...gate.reasons].join(' '));
    }
  } else if (gate.required !== false) {
    reject(['无法确认核心机制已完整模拟，已停止试算。', ...gate.reasons].join(' '));
  }
  async function checkRevision() {
    const status = await cli(['status', '--no-start', '--fields', 'slots']);
    const current = status.slots?.[build.slot];
    if (!current?.hasLoadedBuild || current.rev !== build.slotRevision ||
        (current.redTextGate?.required && (!redTextAck || (current.redTextGate.gateKey && current.redTextGate.gateKey !== redTextAck)))) reject(stale);
  }
  await checkRevision();
  const ops = skill.main ? [] : [{ skill: { mainSocketGroup: skill.group, mainActiveSkill: skill.index } }];
  const run = async operations => {
    const args = ['what-if', 'apply', '--target', build.slot, '--ops', JSON.stringify(operations), '--full'];
    if (redTextAck) args.push('--red-text-ack', redTextAck);
    const result = await cli(args);
    if (result.restoreFallback) reject(String(result.restoreFallback));
    if (result.rev !== build.slotRevision) reject(stale);
    if (result.applied !== false || result.verified !== true ||
        (result.redTextGate?.required && (!redTextAck || (result.redTextGate.gateKey && result.redTextGate.gateKey !== redTextAck))) ||
        result.before?.primaryDpsKey !== 'CombinedDPS' || result.after?.primaryDpsKey !== 'CombinedDPS' ||
        !Number.isFinite(result.after.primaryDps) || !Number.isFinite(result.before.primaryDps)) {
      reject('未能验证回滚状态或同一技能的伤害口径，无法对比。');
    }
    return result;
  };
  // Combined operations start from the original main skill. Establish the selected skill's own baseline first.
  const baseline = ops.length ? await run(ops) : null;
  const changed = await run([...ops, { equip: { slot: slot.name, itemText: record.item.raw } }]);
  if (!changed.ops?.some(o => o.op === 'equip_item' && o.applied)) reject('未能确认装备替换，未生成差值。');
  await checkRevision();
  const original = build.summary.coreStats;
  if (Math.abs(original.CombinedDPS - changed.before.primaryDps) > 0.01 ||
      (baseline && baseline.before.primaryDps !== changed.before.primaryDps)) reject(stale);
  const panel = (result, phase) => {
    const values = { ...original };
    for (const row of result.diff?.deltas ?? []) {
      if (Number.isFinite(row[phase])) values[row.stat] = row[phase];
    }
    const stats = result[phase];
    for (const [key, value] of Object.entries({ CombinedDPS: stats.primaryDps, TotalEHP: stats.totalEhp,
      Life: stats.life, Mana: stats.mana, Spirit: stats.spirit, SpiritUnreserved: stats.spiritUnreserved,
      AverageDamage: stats.offence?.averageDamage, Speed: stats.offence?.speed, ManaCost: stats.offence?.manaCost })) {
      if (Number.isFinite(value)) values[key] = value;
    }
    return values;
  };
  const before = baseline ? panel(baseline, 'after') : panel(changed, 'before');
  const after = panel(changed, 'after');
  const keys = ['CombinedDPS', 'TotalDPS', 'TotalDotDPS', 'Life', 'EnergyShield', 'TotalEHP', 'Mana',
    'Spirit', 'SpiritUnreserved', 'Armour', 'Evasion', 'EffectiveBlockChance', 'FireResist', 'ColdResist',
    'LightningResist', 'ChaosResist', 'Str', 'Dex', 'Int'];
  const rows = keys.filter(k => Number.isFinite(before[k]) && Number.isFinite(after[k]))
    .map(key => ({ key, before: before[key], after: after[key], delta: after[key] - before[key] }));
  const extras = ['LifeUnreserved', 'ManaUnreserved', 'AverageDamage', 'Speed', 'CritChance', 'CritMultiplier',
    'HitChance', 'ManaCost', 'LifeRegenRecovery', 'ManaRegenRecovery', 'PhysicalMaximumHitTaken', 'FireMaximumHitTaken',
    'ColdMaximumHitTaken', 'LightningMaximumHitTaken', 'ChaosMaximumHitTaken'];
  const selectStats = stats => Object.fromEntries([...keys, ...extras].filter(k => Number.isFinite(stats[k])).map(k => [k, stats[k]]));
  return { position: slot.name, skill: skill.key, applied: false, rows,
    beforeStats: selectStats(before), afterStats: selectStats(after),
    warnings: changed.diff?.allWarningsAfter ?? changed.diff?.newWarnings ?? [],
    redTextAcknowledged: Boolean(redTextAck),
    unmodeledMechanisms: redTextAck ? gate.reasons : [] };
}
