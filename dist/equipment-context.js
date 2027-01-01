// Shared by the character panel and server-side swap validation.
export function activeSkills(build) {
  const set = weaponSetOf(build);
  const bindings = build?.skills?.skillWeaponSets ?? [];
  return (build?.skills?.groups ?? []).flatMap(group => {
    const binding = bindings.find(b => b.index === group.index);
    const enabled = group.enabled !== false && group.slotEnabled !== false &&
      binding?.enabled !== false && binding?.['set' + set] !== false;
    return (group.skills ?? []).map((entry, i) => {
      const index = Number(entry.index ?? i + 1);
      const name = typeof entry === 'string' ? entry : entry.name;
      const gem = group.gems?.find(g => !g.support && ((entry.skillId && g.skillId === entry.skillId)
        || (name && [g.name, g.nameSpec, g.names?.en].includes(name))));
      const supports = (group.gems ?? []).filter(g => g.support);
      const groupLabel = {
        en: group.displayNames?.en || group.displayLabel || '',
        cn: group.displayNames?.cn || group.displayLabelZh || group.displayLabel || '',
        tw: group.displayNames?.tw || group.displayNames?.cn || group.displayLabelZh || group.displayLabel || '',
      };
      const zh = gem?.names?.cn || entry.nameZh || gem?.nameZh || name;
      const names = { en: name, cn: zh, tw: gem?.names?.tw || zh };
      return {
        group: group.index, index, names, level: gem?.level, fromItem: Boolean(gem?.fromItem || group.source),
        key: group.index + '/' + index, branch: gem?.statSetIndex ?? group.statSetIndex,
        branches: gem?.statSetCount ?? group.statSetCount,
        main: Boolean(group.isMain && index === Number(group.mainActiveSkill || 1)),
        enabled: Boolean(enabled && gem?.enabled !== false && name && index > 0 && group.index > 0),
        gem: gem || null,
        isGemBacked: Boolean(gem),
        supports,
        groupLabel,
      };
    });
  });
}

export function weaponSetOf(build) {
  return Number(build?.statSources?.weaponSet) || Number(build?.summary?.weaponSetState?.activeWeaponSet)
    || (build?.summary?.weaponSetState?.useSecondWeaponSet ? 2 : 1);
}

const slotsByCategory = new Map([
  ['accessory.ring', ['Ring 1', 'Ring 2', 'Ring 3']], ['accessory.amulet', ['Amulet']],
  ['accessory.belt', ['Belt']], ['armour.helmet', ['Helmet']], ['armour.chest', ['Body Armour']],
  ['armour.boots', ['Boots']], ['armour.gloves', ['Gloves']],
]);

const equipSlotOrder = [
  ['Weapon 1', '主手'],
  ['Weapon 2', '副手'],
  ['Helmet', '头盔'],
  ['Body Armour', '胸甲'],
  ['Amulet', '项链'],
  ['Ring 1', '戒指 I'],
  ['Ring 2', '戒指 II'],
  ['Ring 3', '戒指 III'],
  ['Belt', '腰带'],
  ['Gloves', '手套'],
  ['Boots', '鞋履'],
];

const slotToDefaultCategory = new Map([
  ['Helmet', 'armour.helmet'],
  ['Body Armour', 'armour.chest'],
  ['Amulet', 'accessory.amulet'],
  ['Ring 1', 'accessory.ring'],
  ['Ring 2', 'accessory.ring'],
  ['Ring 3', 'accessory.ring'],
  ['Belt', 'accessory.belt'],
  ['Gloves', 'armour.gloves'],
  ['Boots', 'armour.boots'],
]);

export function activeJewelSlots(build) {
  const slots = build?.equipment?.slots ?? [];
  const items = build?.equipment?.items ?? [];
  const byId = new Map(items.map(i => [Number(i.id), i]));
  const allocated = Array.isArray(build?.tree?.allocatedNodes) ? new Set(build.tree.allocatedNodes.map(Number)) : null;
  return slots.flatMap(slot => {
    const m = slot?.name?.match(/^Jewel\s+(\d+)$/i);
    if (!m || slot.parent) return [];
    const nodeId = Number(slot.nodeId ?? m[1]);
    // PoB marks unlocked empty sockets active=false. An unknown selection is never proof of vacancy.
    const unlocked = allocated ? allocated.has(nodeId) : Number(slot.selItemId) > 0 && slot.shown === true && Number(slot.socketIndex) > 0;
    if (!unlocked || slot.inactive || slot.shown === false || nodeId !== Number(m[1]) || !nodeId) return [];
    if (slot.selItemId !== 0 && slot.selItemId !== '0' && !byId.has(Number(slot.selItemId))) return [];
    const equipped = Number(slot.selItemId) > 0 ? byId.get(Number(slot.selItemId)) : undefined;
    const socketIndex = Number(slot.socketIndex) || null;
    const label = socketIndex ? `天赋孔 #${socketIndex}` : `天赋孔 ${nodeId}`;
    return [{ name: slot.name, label, equipped, isJewel: true, socketIndex, nodeId, category: 'jewel' }];
  }).sort((a, b) => (a.socketIndex ?? Infinity) - (b.socketIndex ?? Infinity) || a.nodeId - b.nodeId);
}

export function emptyJewelSlots(build) {
  return activeJewelSlots(build).filter(slot => !slot.equipped);
}

export function gatePreference(build, historyId) {
  const gate = build?.slotGate;
  const id = build?.historyId || historyId || build?.equipmentFingerprint;
  if (!id || !gate?.required || !gate.gateKey) return null;
  return {
    key: 'poe2.ack.v1.' + JSON.stringify([build.slot, id]),
    value: JSON.stringify([gate.gateKey, gate.coreCount, [...(gate.reasons ?? [])].sort()]),
  };
}

export function allEquipSlots(build) {
  const set = weaponSetOf(build);
  const suffix = ['', '', ' Swap', ' Set 3'][set] ?? '';
  const slotMap = new Map((build?.equipment?.slots ?? []).filter(s => !s.parent).map(s => [s.name, s]));
  const items = new Map((build?.equipment?.items ?? []).map(i => [Number(i.id), i]));
  const list = [];
  for (const [baseName, fallbackLabel] of equipSlotOrder) {
    const name = baseName.startsWith('Weapon ') ? baseName + suffix : baseName;
    const slot = slotMap.get(name);
    if (!slot || slot.inactive) continue;
    if (baseName === 'Ring 3' && !slot.shown && !slot.selItemId) continue;
    const equipped = Number(slot.selItemId) > 0 ? items.get(Number(slot.selItemId)) : undefined;
    list.push({
      name,
      baseSlot: baseName,
      label: slot.labelZh || fallbackLabel,
      equipped,
      isJewel: false,
      socketIndex: null,
      nodeId: null,
      category: equipped?.category || slotToDefaultCategory.get(baseName) || '',
    });
  }
  return [...list, ...activeJewelSlots(build)];
}

export function replacementSlots(build, item) {
  const set = weaponSetOf(build);
  const suffix = ['', '', ' Swap', ' Set 3'][set];
  const category = item?.category ?? '';
  if (category === 'jewel' || item?.type === 'Jewel') {
    return activeJewelSlots(build);
  }
  let names = slotsByCategory.get(category) ?? [];
  if (suffix != null) {
    if (/^armour\.(shield|buckler|focus|quiver)$/.test(category)) names = ['Weapon 2' + suffix];
    if (category.startsWith('weapon.')) {
      names = ['Weapon 1' + suffix];
      if (/^weapon\.(sceptre|oneaxe|onesword|onemace|flail|dagger|claw)$/.test(category)) names.push('Weapon 2' + suffix);
    }
  }
  return names.flatMap(name => {
    const slot = build?.equipment?.slots?.find(s => s.name === name && !s.parent);
    if (!slot || slot.inactive || (name === 'Ring 3' && !slot.shown)) return [];
    const equipped = build.equipment.items.find(i => i.id === slot.selItemId);
    return [{ name, label: slot.labelZh || name, equipped }];
  });
}

export function swapBlock(build, record, slot, skill, { allowRedTextAck = false } = {}) {
  if (!slot) return '当前武器组没有可替换的对应栏位。';
  const isCustomCard = record?.source === 'custom-card';
  if (build.slotGate?.required && !(allowRedTextAck && build.slotGate?.gateKey)) {
    return '核心机制未完整模拟，仅展示原面板与装备词条。';
  }
  if (build.slotGate?.required !== false && build.slotGate?.required !== true || !Number.isInteger(build.slotRevision)) {
    return '无法核实配装状态，请重新加载角色。';
  }
  const item = record.item;
  if (!item?.raw) return '缺少可用于试算的装备文本。';
  if (!isCustomCard && (item.unidentified || item.tradeable === false || record.warnings?.some(w => /冲突|不同的物品等级|尚未匹配|尚未收录/.test(w))
      || Object.values(item.affixData?.groups ?? {}).flat().some(m => m.clipboard?.mapping === 'unmapped'))) {
    return '装备未鉴定或识别不完整，仅可对比词条。';
  }
  if (!skill?.enabled) return '没有可用于当前武器组的主动技能。';
  if (skill.fromItem) return '装备提供的技能可能随换装失效，请另选主动技能宝石。';
  if (slot.name.startsWith('Weapon ')) {
    const other = slot.name.replace(/^Weapon ([12])/, (_, n) => 'Weapon ' + (3 - n));
    const otherId = build.equipment.slots.find(s => s.name === other)?.selItemId;
    const pair = build.equipment.items.find(i => i.id === otherId);
    if (item.category === 'armour.quiver' && pair?.type !== 'Bow'
      || item.category === 'weapon.bow' && pair && pair.type !== 'Quiver'
      || pair?.type === 'Quiver' && item.category !== 'weapon.bow'
      || pair && /^weapon\.(two|staff|warstaff|crossbow|talisman)/.test(item.category)
      || /^(Bow|Staff|Quarterstaff|Crossbow|Talisman|Two Hand.*)$/.test(pair?.type) && item.category !== 'armour.quiver') {
      return '此组合涉及另一只手的装备或特殊持握规则，暂仅对比词条。';
    }
  }
  return '';
}

export const equipmentStatLabels = {
  CombinedDPS: ['技能每秒伤害', '技能每秒傷害', 'Combined DPS'],
  TotalEHP: ['有效生命池', '有效生命池', 'Total EHP'],
  PhysicalMaximumHitTaken: ['物理一击上限', '物理一擊上限', 'Physical Max Hit'],
  FireMaximumHitTaken: ['火焰一击上限', '火焰一擊上限', 'Fire Max Hit'],
  ColdMaximumHitTaken: ['冰冷一击上限', '冰冷一擊上限', 'Cold Max Hit'],
  LightningMaximumHitTaken: ['闪电一击上限', '閃電一擊上限', 'Lightning Max Hit'],
  ChaosMaximumHitTaken: ['混沌一击上限', '混沌一擊上限', 'Chaos Max Hit'],
  TotalDPS: ['命中 DPS', '命中 DPS', 'Hit DPS'],
  TotalDotDPS: ['持续 DPS', '持續 DPS', 'DoT DPS'],
  Life: ['生命', '生命', 'Life'],
  EnergyShield: ['能量护盾', '能量護盾', 'Energy Shield'],
  Mana: ['魔力', '魔力', 'Mana'],
  Spirit: ['精魂', '精魂', 'Spirit'],
  SpiritUnreserved: ['未保留精魂', '未保留精魂', 'Unreserved Spirit'],
  Armour: ['护甲', '護甲', 'Armour'],
  Evasion: ['闪避', '閃避', 'Evasion'],
  EffectiveBlockChance: ['格挡率', '格擋率', 'Block Chance'],
  FireResist: ['火焰抗性', '火焰抗性', 'Fire Resist'],
  ColdResist: ['冰冷抗性', '冰冷抗性', 'Cold Resist'],
  LightningResist: ['闪电抗性', '閃電抗性', 'Lightning Resist'],
  ChaosResist: ['混沌抗性', '混沌抗性', 'Chaos Resist'],
  LifeUnreserved: ['未保留生命', '未保留生命', 'Unreserved Life'],
  ManaUnreserved: ['未保留魔力', '未保留魔力', 'Unreserved Mana'],
  LifeRegenRecovery: ['每秒生命回复', '每秒生命回復', 'Life Regen/s'],
  ManaRegenRecovery: ['每秒魔力回复', '每秒魔力回復', 'Mana Regen/s'],
  EvadeChance: ['闪避率', '閃避率', 'Evade Chance'],
  DeflectionRating: ['偏斜值', '偏斜值', 'Deflection Rating'],
  DeflectChance: ['偏斜率', '偏斜率', 'Deflect Chance'],
  Str: ['力量', '力量', 'Strength'],
  Dex: ['敏捷', '敏捷', 'Dexterity'],
  Int: ['智慧', '智慧', 'Intelligence'],
  AverageDamage: ['平均伤害', '平均傷害', 'Average Damage'],
  Speed: ['每秒攻击或施法次数', '每秒攻擊或施法次數', 'Attacks or Casts/s'],
  CritChance: ['暴击率', '暴擊率', 'Critical Chance'],
  CritMultiplier: ['暴击倍率', '暴擊倍率', 'Critical Multiplier'],
  HitChance: ['命中率', '命中率', 'Hit Chance'],
  ManaCost: ['魔力消耗', '魔力消耗', 'Mana Cost'],
};
