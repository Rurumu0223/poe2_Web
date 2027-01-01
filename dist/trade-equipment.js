// Native Trade2 equipment_filters. Keep field names, labels and category
// compatibility shared by the editor, compiler and wishlist.
const fields = {
  damage: ['平均伤害', '平均傷害', 'Average Damage'],
  dps: ['总 DPS', '總 DPS', 'Total DPS'],
  pdps: ['物理 DPS', '物理 DPS', 'Physical DPS'],
  edps: ['元素 DPS', '元素 DPS', 'Elemental DPS'],
  aps: ['每秒攻击次数', '每秒攻擊次數', 'Attacks per Second'],
  crit: ['暴击率 (%)', '暴擊率 (%)', 'Critical Chance (%)'],
  reload_time: ['装填时间 (秒)', '裝填時間 (秒)', 'Reload Time (s)'],
  ar: ['总护甲值', '總護甲值', 'Total Armour'],
  ev: ['总闪避值', '總閃避值', 'Total Evasion'],
  es: ['总能量护盾', '總能量護盾', 'Total Energy Shield'],
  ward: ['符文结界', '符文保護', 'Runic Ward'],
  block: ['格挡率 (%)', '格擋率 (%)', 'Block (%)'],
  spirit: ['精魂', '精魂', 'Spirit'],
  rune_sockets: ['可增幅插槽', '可增幅插槽', 'Augmentable Sockets'],
  total_augment_sockets: ['增幅插槽总数', '增幅插槽總數', 'Total Augment Sockets'],
};

export const equipmentKeys = Object.keys(fields);
export const equipmentLabels = Object.fromEntries(['cn', 'tw', 'en'].map((lang, i) =>
  [lang, Object.fromEntries(equipmentKeys.map(key => [key, fields[key][i]]))]));
export const socketKeys = ['rune_sockets', 'total_augment_sockets'];
const weapon = ['damage', 'dps', 'pdps', 'edps', 'aps', 'crit'];
const defence = ['ar', 'ev', 'es', 'block'];
const shields = ['armour.shield', 'armour.buckler'];
const armour = ['armour.helmet', 'armour.chest', 'armour.gloves', 'armour.boots', ...shields];

export function equipmentKeysFor(category) {
  if (!category) return equipmentKeys;
  if (category.startsWith('weapon.')) {
    return [...weapon, ...(category === 'weapon.crossbow' ? ['reload_time'] : []),
      'ward', ...(category === 'weapon.wand' ? [] : ['spirit']), ...socketKeys];
  }
  if (category === 'armour.focus') return ['es', 'ward', ...socketKeys];
  if (armour.includes(category)) {
    return ['ar', 'ev', ...(category === 'armour.buckler' ? [] : ['es']), 'ward',
      ...(shields.includes(category) ? ['block'] : category === 'armour.gloves' ? [] : ['spirit']), ...socketKeys];
  }
  if (category === 'accessory.amulet') return ['spirit'];
  if (category === 'accessory.ring') return ['ward'];
  return [];
}

export function mixedEquipmentTypes(keys) {
  return keys.some(k => weapon.includes(k) || k === 'reload_time') && keys.some(k => defence.includes(k));
}
