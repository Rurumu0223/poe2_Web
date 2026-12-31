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
      const zh = gem?.names?.cn || entry.nameZh || gem?.nameZh || name;
      const names = { en: name, cn: zh, tw: gem?.names?.tw || zh };
      return {
        group: group.index, index, names, level: gem?.level, fromItem: Boolean(gem?.fromItem || group.source),
        key: group.index + '/' + index, branch: gem?.statSetIndex ?? group.statSetIndex,
        branches: gem?.statSetCount ?? group.statSetCount,
        main: Boolean(group.isMain && index === Number(group.mainActiveSkill || 1)),
        enabled: Boolean(enabled && gem?.enabled !== false && name && index > 0 && group.index > 0),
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

export function replacementSlots(build, item) {
  const set = weaponSetOf(build);
  const suffix = ['', '', ' Swap', ' Set 3'][set];
  const category = item?.category ?? '';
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

export function swapBlock(build, record, slot, skill) {
  if (!slot) return '当前武器组没有可替换的对应栏位。';
  if (build.slotGate?.required) return '核心机制未完整模拟，仅展示原面板与装备词条。';
  if (build.slotGate?.required !== false || !Number.isInteger(build.slotRevision)) return '无法核实配装状态，请重新加载角色。';
  const item = record.item;
  if (!item?.raw || item.unidentified || item.tradeable === false || record.warnings?.some(w => /冲突|不同的物品等级|尚未匹配|尚未收录/.test(w))
      || Object.values(item.affixData?.groups ?? {}).flat().some(m => m.clipboard?.mapping === 'unmapped')) {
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
