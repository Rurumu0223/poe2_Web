import { createHash } from 'node:crypto';
import { nodeDetails, passiveText } from './dist/passive-data.js';
import { isEffectiveAffix, unresolvedBondedLine } from './item-effects.mjs';

export const MODIFIER_LEDGER_SCHEMA_VERSION = 'poe2-modifier-ledger/1.0';

export const PANEL_STAT_KEYS = [
  'Str', 'Dex', 'Int', 'Life', 'EnergyShield', 'Mana', 'Spirit', 'Armour',
  'EffectiveBlockChance', 'TotalEHP', 'FireResist', 'ColdResist', 'LightningResist', 'ChaosResist', 'CombinedDPS',
];

export const MODIFIER_CATEGORIES = [
  { id: 'basic', labels: { tw: '基礎與資源', cn: '基础与资源', en: 'Attributes & Resources' } },
  { id: 'defence', labels: { tw: '防禦', cn: '防御', en: 'Defences' } },
  { id: 'resistance', labels: { tw: '抗性', cn: '抗性', en: 'Resistances' } },
  { id: 'offence', labels: { tw: '傷害與速度', cn: '伤害与速度', en: 'Offence & Speed' } },
  { id: 'loot', labels: { tw: '掉落與稀有度', cn: '掉落与稀有度', en: 'Loot & Rarity' } },
  { id: 'other', labels: { tw: '其他效果', cn: '其他效果', en: 'Other Effects' } },
];

const CATEGORY_ORDER = new Map(MODIFIER_CATEGORIES.map((c, i) => [c.id, i]));

const SLOT_I18N = {
  'Weapon 1': { tw: '主手', cn: '主手', en: 'Main Hand' },
  'Weapon 2': { tw: '副手', cn: '副手', en: 'Off Hand' },
  'Weapon 1 Swap': { tw: '主手 II', cn: '主手 II', en: 'Main Hand II' },
  'Weapon 2 Swap': { tw: '副手 II', cn: '副手 II', en: 'Off Hand II' },
  Helmet: { tw: '頭盔', cn: '头盔', en: 'Helmet' },
  'Body Armour': { tw: '胸甲', cn: '胸甲', en: 'Body Armour' },
  Amulet: { tw: '護身符', cn: '项链', en: 'Amulet' },
  'Ring 1': { tw: '戒指 I', cn: '戒指 I', en: 'Ring 1' },
  'Ring 2': { tw: '戒指 II', cn: '戒指 II', en: 'Ring 2' },
  'Ring 3': { tw: '戒指 III', cn: '戒指 III', en: 'Ring 3' },
  Belt: { tw: '腰帶', cn: '腰带', en: 'Belt' },
  Gloves: { tw: '手套', cn: '手套', en: 'Gloves' },
  Boots: { tw: '鞋子', cn: '鞋履', en: 'Boots' },
};

const ARMOUR_SLOTS = new Set(['Helmet', 'Body Armour', 'Gloves', 'Boots']);
const WEAPON_SLOTS = new Set(['Weapon 1', 'Weapon 2', 'Weapon 1 Swap', 'Weapon 2 Swap']);
const OFFHAND_ARMOUR_TYPES = /shield|focus|foci|buckler/i;
const OFFHAND_QUIVER_TYPES = /quiver/i;

export const PANEL_ROW_DEFS = [
  { statKey: 'Str', rowKey: 'stat:Str:flat:global', category: 'basic', priority: 0, kind: 'numeric', operation: 'flat', unit: '', labelByLang: { tw: '力量', cn: '力量', en: 'Strength' } },
  { statKey: 'Dex', rowKey: 'stat:Dex:flat:global', category: 'basic', priority: 1, kind: 'numeric', operation: 'flat', unit: '', labelByLang: { tw: '敏捷', cn: '敏捷', en: 'Dexterity' } },
  { statKey: 'Int', rowKey: 'stat:Int:flat:global', category: 'basic', priority: 2, kind: 'numeric', operation: 'flat', unit: '', labelByLang: { tw: '智慧', cn: '智慧', en: 'Intelligence' } },
  { statKey: 'Life', rowKey: 'stat:Life:flat:global', category: 'basic', priority: 10, kind: 'numeric', operation: 'flat', unit: '', labelByLang: { tw: '最大生命', cn: '最大生命', en: 'Maximum Life' } },
  { statKey: 'Mana', rowKey: 'stat:Mana:flat:global', category: 'basic', priority: 12, kind: 'numeric', operation: 'flat', unit: '', labelByLang: { tw: '最大魔力', cn: '最大魔力', en: 'Maximum Mana' } },
  { statKey: 'Spirit', rowKey: 'stat:Spirit:flat:global', category: 'basic', priority: 14, kind: 'numeric', operation: 'flat', unit: '', labelByLang: { tw: '精魂', cn: '精魂', en: 'Spirit' } },
  { statKey: 'EnergyShield', rowKey: 'stat:EnergyShield:flat:global', category: 'defence', priority: 10, kind: 'numeric', operation: 'flat', unit: '', labelByLang: { tw: '最大能量護盾', cn: '最大能量护盾', en: 'Maximum Energy Shield' } },
  { statKey: 'Armour', rowKey: 'stat:Armour:flat:global', category: 'defence', priority: 14, kind: 'numeric', operation: 'flat', unit: '', labelByLang: { tw: '護甲', cn: '护甲', en: 'Armour' } },
  { statKey: 'EffectiveBlockChance', rowKey: 'stat:EffectiveBlockChance:points:global', category: 'defence', priority: 18, kind: 'numeric', operation: 'points', unit: '%', labelByLang: { tw: '格擋機率', cn: '格挡率', en: 'Block Chance' } },
  { statKey: 'TotalEHP', rowKey: 'panel:TotalEHP', category: 'defence', priority: 25, kind: 'panel_reference', operation: 'panel', unit: '', labelByLang: { tw: '有效生命池', cn: '有效生命池', en: 'Effective Health Pool' } },
  { statKey: 'FireResist', rowKey: 'stat:FireResist:points:global', category: 'resistance', priority: 10, kind: 'numeric', operation: 'points', unit: '%', labelByLang: { tw: '火焰抗性', cn: '火焰抗性', en: 'Fire Resistance' } },
  { statKey: 'ColdResist', rowKey: 'stat:ColdResist:points:global', category: 'resistance', priority: 11, kind: 'numeric', operation: 'points', unit: '%', labelByLang: { tw: '冰冷抗性', cn: '冰冷抗性', en: 'Cold Resistance' } },
  { statKey: 'LightningResist', rowKey: 'stat:LightningResist:points:global', category: 'resistance', priority: 12, kind: 'numeric', operation: 'points', unit: '%', labelByLang: { tw: '閃電抗性', cn: '闪电抗性', en: 'Lightning Resistance' } },
  { statKey: 'ChaosResist', rowKey: 'stat:ChaosResist:points:global', category: 'resistance', priority: 13, kind: 'numeric', operation: 'points', unit: '%', labelByLang: { tw: '混沌抗性', cn: '混沌抗性', en: 'Chaos Resistance' } },
  { statKey: 'CombinedDPS', rowKey: 'panel:CombinedDPS', category: 'offence', priority: 1, kind: 'panel_reference', operation: 'panel', unit: '', labelByLang: { tw: '當前技能每秒傷害', cn: '当前技能每秒伤害', en: 'Combined DPS' } },
];

export const CANONICAL_STATS = new Map([
  // Basic & Resources
  ['to strength', { id: 'Str', statKey: 'Str', rowKey: 'stat:Str:flat:global', category: 'basic', priority: 0, labelByLang: { tw: '力量', cn: '力量', en: 'Strength' } }],
  ['to dexterity', { id: 'Dex', statKey: 'Dex', rowKey: 'stat:Dex:flat:global', category: 'basic', priority: 1, labelByLang: { tw: '敏捷', cn: '敏捷', en: 'Dexterity' } }],
  ['to intelligence', { id: 'Int', statKey: 'Int', rowKey: 'stat:Int:flat:global', category: 'basic', priority: 2, labelByLang: { tw: '智慧', cn: '智慧', en: 'Intelligence' } }],
  ['to all attributes', { id: 'all_attributes', category: 'basic', priority: 5, labelByLang: { tw: '全屬性', cn: '全属性', en: 'All Attributes' } }],
  ['to maximum life', { id: 'Life', statKey: 'Life', rowKey: 'stat:Life:flat:global', category: 'basic', priority: 10, labelByLang: { tw: '最大生命', cn: '最大生命', en: 'Maximum Life' } }],
  ['increased maximum life', { id: 'maximum_life_inc', category: 'basic', priority: 11, labelByLang: { tw: '最大生命提高', cn: '最大生命提高', en: 'Increased Maximum Life' } }],
  ['to maximum mana', { id: 'Mana', statKey: 'Mana', rowKey: 'stat:Mana:flat:global', category: 'basic', priority: 12, labelByLang: { tw: '最大魔力', cn: '最大魔力', en: 'Maximum Mana' } }],
  ['increased maximum mana', { id: 'maximum_mana_inc', category: 'basic', priority: 13, labelByLang: { tw: '最大魔力提高', cn: '最大魔力提高', en: 'Increased Maximum Mana' } }],
  ['to spirit', { id: 'Spirit', statKey: 'Spirit', rowKey: 'stat:Spirit:flat:global', category: 'basic', priority: 14, labelByLang: { tw: '精魂', cn: '精魂', en: 'Spirit' } }],
  ['to maximum spirit', { id: 'Spirit', statKey: 'Spirit', rowKey: 'stat:Spirit:flat:global', category: 'basic', priority: 14, labelByLang: { tw: '精魂', cn: '精魂', en: 'Spirit' } }],
  ['increased mana regeneration rate', { id: 'mana_regen_rate', category: 'basic', priority: 20, labelByLang: { tw: '魔力回復率提高', cn: '魔力回复率提高', en: 'Increased Mana Regeneration Rate' } }],
  ['increased life regeneration rate', { id: 'life_regen_rate', category: 'basic', priority: 21, labelByLang: { tw: '生命回復率提高', cn: '生命回复率提高', en: 'Increased Life Regeneration Rate' } }],
  ['regenerate life per second', { id: 'life_regen_flat', category: 'basic', priority: 22, unit: '/s', labelByLang: { tw: '每秒生命回復', cn: '每秒生命回复', en: 'Life Regenerated per second' } }],
  ['regenerate mana per second', { id: 'mana_regen_flat', category: 'basic', priority: 23, unit: '/s', labelByLang: { tw: '每秒魔力回復', cn: '每秒魔力回复', en: 'Mana Regenerated per second' } }],

  // Defences
  ['to maximum energy shield', { id: 'EnergyShield', statKey: 'EnergyShield', rowKey: 'stat:EnergyShield:flat:global', category: 'defence', priority: 10, labelByLang: { tw: '最大能量護盾', cn: '最大能量护盾', en: 'Maximum Energy Shield' } }],
  ['increased maximum energy shield', { id: 'maximum_energy_shield_inc', category: 'defence', priority: 11, labelByLang: { tw: '最大能量護盾提高', cn: '最大能量护盾提高', en: 'Increased Maximum Energy Shield' } }],
  ['increased energy shield', { id: 'energy_shield_inc', category: 'defence', priority: 12, labelByLang: { tw: '能量護盾提高', cn: '能量护盾提高', en: 'Increased Energy Shield' } }],
  ['increased energy shield recharge rate', { id: 'es_recharge_rate', category: 'defence', priority: 13, labelByLang: { tw: '能量護盾充能率提高', cn: '能量护盾充能率提高', en: 'Increased Energy Shield Recharge Rate' } }],
  ['faster start of energy shield recharge', { id: 'es_recharge_start', category: 'defence', priority: 13.5, labelByLang: { tw: '能量護盾開始充能加速', cn: '能量护盾开始充能加快', en: 'Faster Start of Energy Shield Recharge' } }],
  ['to armour', { id: 'Armour', statKey: 'Armour', rowKey: 'stat:Armour:flat:global', category: 'defence', priority: 14, labelByLang: { tw: '護甲', cn: '护甲', en: 'Armour' } }],
  ['increased armour', { id: 'armour_inc', category: 'defence', priority: 15, labelByLang: { tw: '護甲提高', cn: '护甲提高', en: 'Increased Armour' } }],
  ['to evasion rating', { id: 'evasion_flat', category: 'defence', priority: 16, labelByLang: { tw: '閃避值', cn: '闪避值', en: 'Evasion Rating' } }],
  ['increased evasion rating', { id: 'evasion_inc', category: 'defence', priority: 17, labelByLang: { tw: '閃避值提高', cn: '闪避值提高', en: 'Increased Evasion Rating' } }],
  ['increased armour, evasion and energy shield', { id: 'all_defences_inc', category: 'defence', priority: 17.5, labelByLang: { tw: '護甲、閃避與能量護盾提高', cn: '护甲、闪避与能量护盾提高', en: 'Increased Armour, Evasion and Energy Shield' } }],
  ['increased global defences', { id: 'global_defences_inc', category: 'defence', priority: 17.6, labelByLang: { tw: '全域防禦提高', cn: '全局防御提高', en: 'Increased Global Defences' } }],
  ['to block chance', { id: 'EffectiveBlockChance', statKey: 'EffectiveBlockChance', rowKey: 'stat:EffectiveBlockChance:points:global', category: 'defence', priority: 18, labelByLang: { tw: '格擋機率', cn: '格挡率', en: 'Block Chance' } }],
  ['increased block chance', { id: 'block_chance_inc', category: 'defence', priority: 19, labelByLang: { tw: '格擋機率提高', cn: '格挡率提高', en: 'Increased Block Chance' } }],
  ['to stun threshold', { id: 'stun_threshold_flat', category: 'defence', priority: 20, labelByLang: { tw: '暈眩門檻', cn: '晕眩阈值', en: 'Stun Threshold' } }],
  ['increased stun threshold', { id: 'stun_threshold_inc', category: 'defence', priority: 21, labelByLang: { tw: '暈眩門檻提高', cn: '晕眩阈值提高', en: 'Increased Stun Threshold' } }],
  ['increased ailment threshold', { id: 'ailment_threshold_inc', category: 'defence', priority: 22, labelByLang: { tw: '異常狀態門檻提高', cn: '异常状态阈值提高', en: 'Increased Ailment Threshold' } }],

  // Resistances
  ['to fire resistance', { id: 'FireResist', statKey: 'FireResist', rowKey: 'stat:FireResist:points:global', category: 'resistance', priority: 10, labelByLang: { tw: '火焰抗性', cn: '火焰抗性', en: 'Fire Resistance' } }],
  ['to cold resistance', { id: 'ColdResist', statKey: 'ColdResist', rowKey: 'stat:ColdResist:points:global', category: 'resistance', priority: 11, labelByLang: { tw: '冰冷抗性', cn: '冰冷抗性', en: 'Cold Resistance' } }],
  ['to lightning resistance', { id: 'LightningResist', statKey: 'LightningResist', rowKey: 'stat:LightningResist:points:global', category: 'resistance', priority: 12, labelByLang: { tw: '閃電抗性', cn: '闪电抗性', en: 'Lightning Resistance' } }],
  ['to chaos resistance', { id: 'ChaosResist', statKey: 'ChaosResist', rowKey: 'stat:ChaosResist:points:global', category: 'resistance', priority: 13, labelByLang: { tw: '混沌抗性', cn: '混沌抗性', en: 'Chaos Resistance' } }],
  ['to all elemental resistances', { id: 'all_ele_resist', category: 'resistance', priority: 14, labelByLang: { tw: '全元素抗性', cn: '全元素抗性', en: 'All Elemental Resistances' } }],
  ['to maximum fire resistance', { id: 'max_fire_resist', category: 'resistance', priority: 20, labelByLang: { tw: '火焰抗性上限', cn: '火焰抗性上限', en: 'Maximum Fire Resistance' } }],
  ['to maximum cold resistance', { id: 'max_cold_resist', category: 'resistance', priority: 21, labelByLang: { tw: '冰冷抗性上限', cn: '冰冷抗性上限', en: 'Maximum Cold Resistance' } }],
  ['to maximum lightning resistance', { id: 'max_lightning_resist', category: 'resistance', priority: 22, labelByLang: { tw: '閃電抗性上限', cn: '闪电抗性上限', en: 'Maximum Lightning Resistance' } }],
  ['to maximum chaos resistance', { id: 'max_chaos_resist', category: 'resistance', priority: 23, labelByLang: { tw: '混沌抗性上限', cn: '混沌抗性上限', en: 'Maximum Chaos Resistance' } }],
  ['to all maximum elemental resistances', { id: 'max_all_ele_resist', category: 'resistance', priority: 24, labelByLang: { tw: '全元素抗性上限', cn: '全元素抗性上限', en: 'Maximum Elemental Resistances' } }],

  // Offence & Speed
  ['increased spell damage', { id: 'spell_damage_inc', category: 'offence', priority: 10, labelByLang: { tw: '法術傷害提高', cn: '法术伤害提高', en: 'Increased Spell Damage' } }],
  ['increased damage', { id: 'damage_inc', category: 'offence', priority: 11, labelByLang: { tw: '傷害提高', cn: '伤害提高', en: 'Increased Damage' } }],
  ['increased elemental damage', { id: 'elemental_damage_inc', category: 'offence', priority: 12, labelByLang: { tw: '元素傷害提高', cn: '元素伤害提高', en: 'Increased Elemental Damage' } }],
  ['increased fire damage', { id: 'fire_damage_inc', category: 'offence', priority: 13, labelByLang: { tw: '火焰傷害提高', cn: '火焰伤害提高', en: 'Increased Fire Damage' } }],
  ['increased cold damage', { id: 'cold_damage_inc', category: 'offence', priority: 14, labelByLang: { tw: '冰冷傷害提高', cn: '冰冷伤害提高', en: 'Increased Cold Damage' } }],
  ['increased lightning damage', { id: 'lightning_damage_inc', category: 'offence', priority: 15, labelByLang: { tw: '閃電傷害提高', cn: '闪电伤害提高', en: 'Increased Lightning Damage' } }],
  ['increased physical damage', { id: 'physical_damage_inc', category: 'offence', priority: 16, labelByLang: { tw: '物理傷害提高', cn: '物理伤害提高', en: 'Increased Physical Damage' } }],
  ['increased chaos damage', { id: 'chaos_damage_inc', category: 'offence', priority: 17, labelByLang: { tw: '混沌傷害提高', cn: '混沌伤害提高', en: 'Increased Chaos Damage' } }],
  ['increased attack damage', { id: 'attack_damage_inc', category: 'offence', priority: 18, labelByLang: { tw: '攻擊傷害提高', cn: '攻击伤害提高', en: 'Increased Attack Damage' } }],
  ['minions deal increased damage', { id: 'minion_damage_inc', category: 'offence', priority: 19, labelByLang: { tw: '召喚生物傷害提高', cn: '召唤生物伤害提高', en: 'Minions deal Increased Damage' } }],
  ['increased cast speed', { id: 'cast_speed_inc', category: 'offence', priority: 25, labelByLang: { tw: '施法速度提高', cn: '施法速度提高', en: 'Increased Cast Speed' } }],
  ['increased attack speed', { id: 'attack_speed_inc', category: 'offence', priority: 26, labelByLang: { tw: '攻擊速度提高', cn: '攻击速度提高', en: 'Increased Attack Speed' } }],
  ['increased attack and cast speed', { id: 'attack_cast_speed_inc', category: 'offence', priority: 27, labelByLang: { tw: '攻擊與施法速度提高', cn: '攻击与施法速度提高', en: 'Increased Attack and Cast Speed' } }],
  ['increased movement speed', { id: 'movement_speed_inc', category: 'offence', priority: 28, labelByLang: { tw: '移動速度提高', cn: '移动速度提高', en: 'Increased Movement Speed' } }],
  ['increased critical hit chance', { id: 'crit_chance_inc', category: 'offence', priority: 30, labelByLang: { tw: '暴擊機率提高', cn: '暴击率提高', en: 'Increased Critical Hit Chance' } }],
  ['increased critical hit chance for spells', { id: 'spell_crit_chance_inc', category: 'offence', priority: 31, labelByLang: { tw: '法術暴擊機率提高', cn: '法术暴击率提高', en: 'Increased Critical Hit Chance for Spells' } }],
  ['increased critical damage bonus', { id: 'crit_damage_bonus_inc', category: 'offence', priority: 32, labelByLang: { tw: '暴擊傷害加成提高', cn: '暴击伤害加成提高', en: 'Increased Critical Damage Bonus' } }],
  ['to critical damage bonus', { id: 'crit_damage_bonus_flat', category: 'offence', priority: 33, labelByLang: { tw: '暴擊傷害加成', cn: '暴击伤害加成', en: 'Critical Damage Bonus' } }],
  ['to level of all spell skills', { id: 'all_spell_skill_levels', category: 'offence', priority: 35, labelByLang: { tw: '所有法術技能等級', cn: '所有法术技能等级', en: 'Level of all Spell Skills' } }],
  ['to level of all minion skills', { id: 'all_minion_skill_levels', category: 'offence', priority: 36, labelByLang: { tw: '所有召喚生物技能等級', cn: '所有召唤生物技能等级', en: 'Level of all Minion Skills' } }],
  ['to level of all projectile skills', { id: 'all_projectile_skill_levels', category: 'offence', priority: 37, labelByLang: { tw: '所有投射物技能等級', cn: '所有投射物技能等级', en: 'Level of all Projectile Skills' } }],
  ['to level of all melee skills', { id: 'all_melee_skill_levels', category: 'offence', priority: 38, labelByLang: { tw: '所有近戰技能等級', cn: '所有近战技能等级', en: 'Level of all Melee Skills' } }],
  ['to accuracy rating', { id: 'accuracy_flat', category: 'offence', priority: 40, labelByLang: { tw: '命中值', cn: '命中值', en: 'Accuracy Rating' } }],

  // Loot & Rarity
  ['increased rarity of items found', { id: 'item_rarity_inc', category: 'loot', priority: 10, labelByLang: { tw: '物品稀有度提高', cn: '物品稀有度提高', en: 'Increased Rarity of Items Found' } }],
  ['increased item rarity', { id: 'item_rarity_inc', category: 'loot', priority: 10, labelByLang: { tw: '物品稀有度提高', cn: '物品稀有度提高', en: 'Increased Rarity of Items Found' } }],
  ['increased quantity of items found', { id: 'item_quantity_inc', category: 'loot', priority: 11, labelByLang: { tw: '物品數量提高', cn: '物品数量提高', en: 'Increased Quantity of Items Found' } }],
  ['increased gold found', { id: 'gold_found_inc', category: 'loot', priority: 12, labelByLang: { tw: '金幣掉落提高', cn: '金币掉落提高', en: 'Increased Gold Found' } }],

  // Other
  ['increased area of effect', { id: 'aoe_inc', category: 'other', priority: 10, labelByLang: { tw: '效果範圍提高', cn: '效果范围提高', en: 'Increased Area of Effect' } }],
  ['increased skill effect duration', { id: 'duration_inc', category: 'other', priority: 11, labelByLang: { tw: '技能效果持續時間提高', cn: '技能效果持续时间提高', en: 'Increased Skill Effect Duration' } }],
  ['increased cooldown recovery rate', { id: 'cdr_inc', category: 'other', priority: 12, labelByLang: { tw: '冷卻恢復率提高', cn: '冷却回复速度提高', en: 'Increased Cooldown Recovery Rate' } }],
  ['increased light radius', { id: 'light_radius_inc', category: 'other', priority: 20, labelByLang: { tw: '光照範圍提高', cn: '光照范围提高', en: 'Increased Light Radius' } }],
]);

const CONDITION_PATTERNS = [
  /\b(if you(?:'ve| have| haven't| have not) [^.;,]+)/i,
  /\b(while [^.;,]+)/i,
  /\b(when [^.;,]+)/i,
  /\b(against [^.;,]+)/i,
  /\b(during [^.;,]+)/i,
  /\b(on (?:kill|hit|block|critical hit|full life|low life|full energy shield|low mana)[^.;,]*)/i,
  /\b(for each [^.;,]+)/i,
  /\b(per \d+ [^.;,]+)/i,
  /\b(every \d+(?:\.\d+)? seconds?[^.;,]*)/i,
  /\b(recently)\b/i,
  /\b(in your presence)\b/i,
];

const ITEM_META_RE = /(?:(?:allowed|permitted)\s+(?:prefix|suffix)(?:\s+modifiers?)?|(?:prefix|suffix)(?:es)?(?:\s+modifiers?)?\s+(?:allowed|permitted)|maximum\s+(?:number\s+of\s+)?(?:prefix|suffix)(?:es)?(?:\s+modifiers?)?|effect\s+of\s+(?:prefix|suffix)es|允許(?:的)?(?:前|後)綴|允许(?:的)?(?:前|后)缀|(?:前|後|后)(?:綴|缀)效果)/i;

const LOCAL_WEAPON_PATTERNS = [
  /^[+-]?\d+(?:\.\d+)?%\s+(?:increased|reduced)\s+(?:physical damage|attack speed|critical (?:hit|strike) chance|reload speed)$/i,
  /^adds\s+\d+(?:\.\d+)?\s+to\s+\d+(?:\.\d+)?\s+(?:physical|fire|cold|lightning|chaos)\s+damage$/i,
  /^[+-]?\d+(?:\.\d+)?%?\s+to\s+critical\s+(?:hit|strike)\s+chance$/i,
  /^[+-]?\d+(?:\.\d+)?\s+to\s+accuracy\s+rating$/i,
];

const LOCAL_ARMOUR_PATTERNS = [
  /^[+-]?\d+(?:\.\d+)?%\s+(?:increased|reduced)\s+(?:armour|evasion(?:\s+rating)?|energy shield|block chance|armour and evasion|armour and energy shield|evasion and energy shield|armour,\s*evasion and energy shield)$/i,
  /^[+-]?\d+(?:\.\d+)?\s+to\s+(?:armour|evasion(?:\s+rating)?|maximum\s+energy\s+shield)$/i,
  /^[+-]?\d+(?:\.\d+)?%\s+to\s+block\s+chance$/i,
];

export const COMPOSITE_EXPANSIONS = new Map([
  ['to all attributes', ['to strength', 'to dexterity', 'to intelligence']],
  ['to strength and dexterity', ['to strength', 'to dexterity']],
  ['to strength and intelligence', ['to strength', 'to intelligence']],
  ['to dexterity and intelligence', ['to dexterity', 'to intelligence']],
  ['to all elemental resistances', ['to fire resistance', 'to cold resistance', 'to lightning resistance']],
  ['to fire and cold resistances', ['to fire resistance', 'to cold resistance']],
  ['to fire and lightning resistances', ['to fire resistance', 'to lightning resistance']],
  ['to cold and lightning resistances', ['to cold resistance', 'to lightning resistance']],
  ['to all maximum elemental resistances', ['to maximum fire resistance', 'to maximum cold resistance', 'to maximum lightning resistance']],
]);

const NUMBER_RE = /(?<![\w.])[+-]?\d+(?:\.\d+)?%?(?![\w.])/g;
const RANGE_RE = /^(adds|.+?\b(?:deal|deals|gain|gains|have))\s+(\d+(?:\.\d+)?)\s+to\s+(\d+(?:\.\d+)?)\s+((?:(?:added|additional|attack|spell)\s+)*(?:physical|fire|cold|lightning|chaos|elemental)\s+damage.*)$/i;
const ADDITIVE_RE = /\b(?:increased|reduced|chance to|to maximum|faster|slower|regenerate|regeneration|additional|gain|gains|gained|grants|recover|restore)\b|^[+-]\d/i;
const MORE_LESS_RE = /\b(?:more|less)\b/i;
const COMPLEX_RE = /\b(?:at most|at least|up to|instead|doubled|tripled|maximum of|(?:passives|passive skills) in (?:(?:its|the) )?radius|grants? skill|grants? (?:level )?\d+\s+(?!life\b|mana\b|rage\b|guard\b|charges?\b)|trigger)\b/i;

function cleanLine(raw) {
  return String(passiveText(raw) ?? '')
    .replace(/^(?:\{[^{}]+\}\s*)+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function roundVal(n) {
  if (!Number.isFinite(n)) return null;
  return Number(n.toFixed(4));
}

function stripNumberLabel(text) {
  if (!text) return '';
  return String(text)
    .replace(/[+-]?\d+(?:\.\d+)?%?/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[：:·\s+]+|[：:·\s]+$/g, '')
    .replace(/^[點点]\s*(?=(?:力量|敏捷|智慧|全屬性|全属性))/, '')
    .trim();
}

function inferCategory(enLower) {
  if (/\b(?:rarity of items|item rarity|quantity of items|item quantity|gold found|gold dropped)\b/.test(enLower)) return 'loot';
  if (/\b(?:resistance|resistances)\b/.test(enLower)) return 'resistance';
  if (/\b(?:strength|dexterity|intelligence|all attributes|maximum life|maximum mana|\blife\b|\bmana\b|\bspirit\b)\b/.test(enLower)
    && !/\b(?:damage|minion|leech|on kill|on hit|energy shield|armour|evasion)\b/.test(enLower)) {
    return 'basic';
  }
  if (/\b(?:energy shield|armou?r|evasion|block|ward|defences?|stun threshold|ailment threshold|damage taken|suppress|recoup|life regeneration|mana regeneration)\b/.test(enLower)) {
    return /\b(?:life regeneration|mana regeneration)\b/.test(enLower) ? 'basic' : 'defence';
  }
  if (/\b(?:damage|speed|critical|attack|cast|spell|minion|accuracy|penetration|bleed|ignite|shock|chill|freeze|poison|ailment|level of all .* skills|projectile|melee|weapon|bow|crossbow|wand|staff|mace|quarterstaff)\b/.test(enLower)) {
    return 'offence';
  }
  return 'other';
}

function formatSlotByLang(slot) {
  const raw = slot?.name ?? '';
  const jewel = raw.match(/^Jewel\s+(\d+)$/i);
  if (jewel) {
    const idx = slot.socketIndex ? `#${slot.socketIndex}` : jewel[1];
    return { tw: `天賦孔 ${idx}`, cn: `天赋孔 ${idx}`, en: `Socket ${idx}` };
  }
  if (SLOT_I18N[raw]) return SLOT_I18N[raw];
  const baseKey = raw.replace(/ Swap$/, '');
  if (SLOT_I18N[baseKey]) return SLOT_I18N[baseKey];
  const fallback = slot?.labelZh || slot?.label || raw;
  return { tw: fallback, cn: fallback, en: slot?.label || raw };
}

function isWeaponItemSlot(slot, item) {
  if (!WEAPON_SLOTS.has(slot?.name ?? '')) return false;
  const typeStr = `${item?.type ?? ''} ${item?.affixData?.slug ?? ''} ${item?.baseName ?? ''}`;
  if (OFFHAND_ARMOUR_TYPES.test(typeStr) || OFFHAND_QUIVER_TYPES.test(typeStr)) return false;
  return true;
}

function isArmourItemSlot(slot, item) {
  if (ARMOUR_SLOTS.has(slot?.name ?? '')) return true;
  if (WEAPON_SLOTS.has(slot?.name ?? '')) {
    const typeStr = `${item?.type ?? ''} ${item?.affixData?.slug ?? ''} ${item?.baseName ?? ''}`;
    if (OFFHAND_ARMOUR_TYPES.test(typeStr)) return true;
  }
  return false;
}

function detectLocality(enLine, slot, item) {
  if (!slot || !item) return 'global';
  if (isWeaponItemSlot(slot, item) && LOCAL_WEAPON_PATTERNS.some(re => re.test(enLine))) {
    return 'local_weapon';
  }
  if (isArmourItemSlot(slot, item) && LOCAL_ARMOUR_PATTERNS.some(re => re.test(enLine))) {
    return 'local_armour';
  }
  return 'global';
}

function extractCondition(enLine) {
  for (const re of CONDITION_PATTERNS) {
    const m = enLine.match(re);
    if (m) {
      return { condition: m[1].trim(), conditional: true };
    }
  }
  return { condition: null, conditional: false };
}

function buildItemLabelByLang(item) {
  const enTitle = item.names?.en || item.title || item.name || item.baseName || '';
  const enBase = item.bases?.en || item.baseName || '';
  const twTitle = item.names?.tw || item.titleZh || item.nameZh || enTitle;
  const cnTitle = item.names?.cn || item.nameZh || item.titleZh || twTitle;
  const twBase = item.bases?.tw || item.baseNameZh || enBase;
  const cnBase = item.bases?.cn || item.baseNameZh || twBase;
  const join = (title, base) => {
    if (!title) return base || '';
    if (!base || title === base || title.includes(base)) return title;
    return `${title}, ${base}`;
  };
  return {
    tw: join(twTitle, twBase),
    cn: join(cnTitle, cnBase),
    en: join(enTitle, enBase),
  };
}

export function parseModifierLine(rawEn, translatedByLang = {}, context = {}) {
  const en = cleanLine(rawEn);
  if (!en || unresolvedBondedLine(en)) return null;
  if (/^(?:corrupted|mirrored|split|unidentified|sanctified|已腐化|已复制|已複製)$/i.test(en)) return null;

  const locality = detectLocality(en, context.slot, context.item);
  const localSlotKey = locality !== 'global' ? (context.slot?.name ?? null) : null;
  const localSlotLabel = localSlotKey ? formatSlotByLang(context.slot) : null;
  const { condition, conditional } = extractCondition(en);
  const twLine = cleanLine(translatedByLang?.tw || en);
  const cnLine = cleanLine(translatedByLang?.cn || twLine || en);

  const scope = {
    locality,
    slotKey: localSlotKey,
    slotByLang: localSlotLabel,
    conditional,
    condition,
    ...(ITEM_META_RE.test(`${en} ${twLine} ${cnLine}`) ? { itemMeta: true } : {}),
    weaponSet: context.weaponSet ?? 1,
  };
  const localitySig = localSlotKey ? `${locality}:${localSlotKey}` : locality;
  const scopeSig = [localitySig, conditional ? `cond:${condition.toLowerCase()}` : 'perm'].join('|');

  // 1. Range damage lines: "Adds 12 to 24 Fire Damage ..."
  const rangeMatch = en.match(RANGE_RE);
  if (rangeMatch) {
    const prefix = rangeMatch[1];
    const valueMin = Number(rangeMatch[2]);
    const valueMax = Number(rangeMatch[3]);
    const tail = rangeMatch[4].trim();
    const normKey = `${prefix} ${tail}`.toLowerCase();
    const enLabel = `${prefix} # to # ${tail}`;
    const locTw = twLine.replace(/\d+(?:\.\d+)?\s*(?:至|到|-|–)\s*\d+(?:\.\d+)?/, '#–#');
    const locCn = cnLine.replace(/\d+(?:\.\d+)?\s*(?:至|到|-|–)\s*\d+(?:\.\d+)?/, '#–#');
    return {
      rowKey: `mod:${normKey}:range:flat:${scopeSig}`,
      statKey: null,
      category: inferCategory(normKey),
      priority: 50,
      kind: 'range',
      operation: 'range',
      unit: '',
      scope,
      value: roundVal((valueMin + valueMax) / 2),
      valueMin: roundVal(valueMin),
      valueMax: roundVal(valueMax),
      labelByLang: {
        tw: locTw && locTw !== en ? locTw : enLabel,
        cn: locCn && locCn !== en ? locCn : enLabel,
        en: enLabel,
      },
      lineByLang: { tw: twLine, cn: cnLine, en },
    };
  }

  // 2. Single-number numeric modifiers
  const conditionStart = conditional ? en.toLowerCase().indexOf(condition.toLowerCase()) : -1;
  const conditionEnd = conditionStart + (condition?.length ?? 0);
  const numbers = [...en.matchAll(NUMBER_RE)].filter(match => conditionStart < 0
    || match.index < conditionStart || match.index >= conditionEnd);
  const numericExpression = conditionStart < 0 ? en : en.slice(0, conditionStart) + en.slice(conditionEnd);
  if (numbers.length === 1 && !/[<>]|(?:every)\s+\d/i.test(numericExpression) && !COMPLEX_RE.test(numericExpression)) {
    const [{ 0: token, index }] = numbers;
    const isPct = token.endsWith('%');
    const numericRaw = Number(token.replace('%', ''));
    if (Number.isFinite(numericRaw)) {
      const prefix = en.slice(0, index).trim();
      const tail = en.slice(index + token.length).trim();

      // More / Less multipliers are NOT summed naively
      if (MORE_LESS_RE.test(en)) {
        const isLess = /^\s*less\b/i.test(tail);
        const signed = isLess ? -Math.abs(numericRaw) : numericRaw;
        const normalizedDesc = [prefix, tail.replace(/\bless\b/i, 'more')].filter(Boolean).join(' ').toLowerCase();
        return {
          rowKey: `mod:${normalizedDesc}:more:%:${scopeSig}`,
          statKey: null,
          category: inferCategory(normalizedDesc),
          priority: 60,
          kind: 'multiplicative',
          operation: 'more',
          unit: isPct ? '%' : '',
          scope,
          value: roundVal(signed),
          labelByLang: {
            tw: stripNumberLabel(twLine) || twLine,
            cn: stripNumberLabel(cnLine) || cnLine,
            en: [prefix, tail].filter(Boolean).join(' '),
          },
          lineByLang: { tw: twLine, cn: cnLine, en },
        };
      }

      const isReduction = /^(?:reduced|slower)\b/i.test(tail);
      const isAdditive = ADDITIVE_RE.test(en) || /^[+-]/.test(token) || isPct;
      if (isAdditive) {
        const signed = isReduction ? -Math.abs(numericRaw) : numericRaw;
        const normTail = isReduction
          ? tail.replace(/^reduced\b/i, 'increased').replace(/^slower\b/i, 'faster')
          : tail;
        const description = [prefix, normTail].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
        const normalized = description.toLowerCase();

        const isCap = /^to\s+(?:all\s+)?maximum\s+.*resistance/i.test(normalized);
        const operation = isCap
          ? 'cap'
          : /\b(?:increased|faster)\b/i.test(normalized)
            ? 'increased'
            : isPct ? 'points' : 'flat';
        const unit = isPct ? '%' : '';

        // Expand global permanent composite stats (All Attributes, All Elemental Resistances, dual stats)
        if (locality === 'global' && !conditional && COMPOSITE_EXPANSIONS.has(normalized)) {
          const targets = COMPOSITE_EXPANSIONS.get(normalized);
          const expanded = [];
          for (const targetKey of targets) {
            const targetCanonical = CANONICAL_STATS.get(targetKey);
            if (!targetCanonical) continue;
            const targetOp = /^to\s+maximum\s+.*resistance/i.test(targetKey)
              ? 'cap'
              : (targetCanonical.statKey && /Resist$/.test(targetCanonical.statKey)) ? 'points' : 'flat';
            const rowKey = targetCanonical.rowKey || `mod:${targetCanonical.id}:${targetOp}:${unit || 'flat'}:${scopeSig}`;
            expanded.push({
              rowKey,
              statKey: targetCanonical.statKey ?? null,
              category: targetCanonical.category,
              priority: targetCanonical.priority ?? 50,
              kind: 'numeric',
              operation: targetOp,
              unit: targetCanonical.unit ?? unit,
              scope,
              value: roundVal(signed),
              derivedFrom: normalized,
              expansionKey: targetCanonical.statKey ?? targetCanonical.id,
              labelByLang: { ...targetCanonical.labelByLang },
              lineByLang: { tw: twLine, cn: cnLine, en },
            });
          }
          if (expanded.length) return expanded;
        }

        // Only match canonical global panel stats when permanent & global!
        const canonical = (locality === 'global' && !conditional) ? CANONICAL_STATS.get(normalized) : null;
        if (canonical) {
          const rowKey = canonical.rowKey || `mod:${canonical.id}:${operation}:${unit || 'flat'}:${scopeSig}`;
          return {
            rowKey,
            statKey: canonical.statKey ?? null,
            category: canonical.category,
            priority: canonical.priority ?? 50,
            kind: 'numeric',
            operation,
            unit: canonical.unit ?? unit,
            scope,
            value: roundVal(signed),
            labelByLang: { ...canonical.labelByLang },
            lineByLang: { tw: twLine, cn: cnLine, en },
          };
        }

        // Non-global / conditional / extended canonical label lookup
        const baseCanonical = CANONICAL_STATS.get(normalized);
        const locTw = baseCanonical?.labelByLang?.tw || stripNumberLabel(twLine) || description;
        const locCn = baseCanonical?.labelByLang?.cn || stripNumberLabel(cnLine) || locTw;
        const locEn = baseCanonical?.labelByLang?.en || description;
        const rowIdBase = baseCanonical?.id || normalized;
        return {
          rowKey: `mod:${rowIdBase}:${operation}:${unit || 'flat'}:${scopeSig}`,
          statKey: null,
          category: baseCanonical?.category || inferCategory(normalized),
          priority: (baseCanonical?.priority ?? 55) + (locality !== 'global' ? 20 : 0) + (conditional ? 30 : 0),
          kind: 'numeric',
          operation,
          unit: baseCanonical?.unit ?? unit,
          scope,
          value: roundVal(signed),
          labelByLang: { tw: locTw, cn: locCn, en: locEn },
          lineByLang: { tw: twLine, cn: cnLine, en },
        };
      }
    }
  }

  // 3. Text-only / mechanic / complex lines
  const normText = en.toLowerCase();
  return {
    rowKey: `mech:${normText}:${scopeSig}`,
    statKey: null,
    category: inferCategory(normText),
    priority: 85,
    kind: 'mechanic',
    operation: 'text',
    unit: '',
    scope,
    value: null,
    labelByLang: { tw: twLine, cn: cnLine, en },
    lineByLang: { tw: twLine, cn: cnLine, en },
  };
}

function collectEquippedEntries(buildData, weaponSet) {
  const slots = buildData?.equipment?.slots ?? [];
  const items = buildData?.equipment?.items ?? [];
  const byId = new Map(items.map(it => [Number(it.id), it]));
  const allocated = Array.isArray(buildData?.tree?.allocatedNodes)
    ? new Set(buildData.tree.allocatedNodes.map(Number))
    : null;

  const gearSlots = [];
  const jewelSlots = [];

  for (const slot of slots) {
    if (!slot?.selItemId) continue;
    const item = byId.get(Number(slot.selItemId));
    if (!item) continue;
    const rawName = String(slot.name ?? '');

    // Jewels
    const jewelMatch = rawName.match(/^Jewel\s+(\d+)$/i);
    if (jewelMatch || item.type === 'Jewel') {
      const nodeId = Number(slot.nodeId ?? jewelMatch?.[1]);
      const active = allocated?.has(nodeId)
        || slot.active === true
        || (slot.inactive !== true && ((slot.shown === true && Number(slot.socketIndex) > 0) || (!allocated && slot.shown !== false)));
      if (active && Number.isInteger(nodeId)) {
        jewelSlots.push({ slot, item, nodeId, socketIndex: Number(slot.socketIndex) || null });
      }
      continue;
    }

    // Skip Flasks & Charms from equipment/tree/jewel additive calculator (they remain in PoB2 panel extras)
    if (slot.isFlask || item.type === 'Flask' || item.type === 'Charm' || /^(?:Flask|Charm)\s*\d*$/i.test(rawName)) {
      continue;
    }

    // Weapon set filtering
    if (rawName === 'Weapon 1' || rawName === 'Weapon 2') {
      if (weaponSet !== 1) continue;
    } else if (rawName === 'Weapon 1 Swap' || rawName === 'Weapon 2 Swap') {
      if (weaponSet !== 2) continue;
    } else if (slot.weaponSet && Number(slot.weaponSet) !== weaponSet) {
      continue;
    }

    gearSlots.push({ slot, item });
  }

  return { gearSlots, jewelSlots };
}

export function extractItemAffixLines(item) {
  const out = [];
  const groups = item?.affixData?.groups;
  if (groups && typeof groups === 'object') {
    for (const groupKey of ['implicits', 'prefixes', 'suffixes', 'others']) {
      const list = groups[groupKey];
      if (!Array.isArray(list)) continue;
      for (let idx = 0; idx < list.length; idx++) {
        const entry = list[idx];
        if (!isEffectiveAffix(entry) || entry.unresolvedRoll) continue;
        const enLines = Array.isArray(entry.lines) && entry.lines.length
          ? entry.lines
          : (entry.text ? [entry.text] : []);
        const twLines = entry.linesByLang?.tw ?? enLines;
        const cnLines = entry.linesByLang?.cn ?? twLines;
        const affixInstanceKey = `${groupKey}:${idx}`;
        for (let lineIdx = 0; lineIdx < enLines.length; lineIdx++) {
          out.push({
            affixInstanceKey,
            lineIndex: lineIdx,
            groupKey,
            en: enLines[lineIdx],
            translatedByLang: {
              tw: twLines[lineIdx] ?? enLines[lineIdx],
              cn: cnLines[lineIdx] ?? twLines[lineIdx] ?? enLines[lineIdx],
              en: enLines[lineIdx],
            },
            affixMeta: {
              affixType: entry.affixType ?? (groupKey === 'implicits' ? 'implicit' : groupKey === 'prefixes' ? 'prefix' : groupKey === 'suffixes' ? 'suffix' : 'other'),
              tier: entry.tier ?? null,
              tierCount: entry.tierCount ?? null,
              tierNote: entry.tierNote ?? null,
              tierLabel: entry.tierNote || (entry.tier ? `T${entry.tier}` : null),
              rangeText: entry.rangeText ?? null,
              rollPct: typeof entry.rollPct === 'number' ? entry.rollPct : null,
              tagKeys: Array.isArray(entry.tagKeys) ? entry.tagKeys : [],
              tagsByLang: entry.tagsByLang ?? null,
              origin: entry.origin ?? null,
              modId: entry.modId ?? null,
              affixLinkKey: entry.affixLinkKey ?? null,
              tradeStatIds: Array.isArray(entry.tradeStatIds) ? entry.tradeStatIds : null,
              tradeParts: Array.isArray(entry.tradeParts) ? entry.tradeParts : null,
              dbUrls: entry.dbUrls ?? null,
              isUnique: Boolean(item.rarity === 'UNIQUE' || item.affixData?.isUnique),
            },
          });
        }
      }
    }
    return out;
  }

  // Fallback for raw/synthetic items without affixData.groups
  const mods = Array.isArray(item?.mods) ? item.mods : [];
  for (let i = 0; i < mods.length; i++) {
    if (unresolvedBondedLine(mods[i])) continue;
    out.push({
      affixInstanceKey: `raw:${i}`,
      lineIndex: 0,
      groupKey: 'others',
      en: mods[i],
      translatedByLang: { tw: mods[i], cn: mods[i], en: mods[i] },
      affixMeta: {
        affixType: 'other',
        tier: null,
        tierCount: null,
        tierNote: null,
        tierLabel: null,
        rangeText: null,
        rollPct: null,
        tagKeys: [],
        tagsByLang: null,
        modId: null,
        affixLinkKey: null,
        tradeStatIds: null,
        tradeParts: null,
        dbUrls: item?.affixData?.dbUrls ?? null,
        isUnique: Boolean(item?.rarity === 'UNIQUE'),
      },
    });
  }
  return out;
}

function emptyGroup() {
  return { count: 0, value: null, valueMin: null, valueMax: null, hasUnknown: false, sources: [] };
}

function createRowFromDef(def) {
  return {
    rowKey: def.rowKey,
    statKey: def.statKey ?? null,
    category: def.category,
    priority: def.priority ?? 50,
    kind: def.kind,
    operation: def.operation,
    unit: def.unit ?? '',
    scope: def.scope ?? { locality: 'global', conditional: false, condition: null, weaponSet: 1 },
    labelByLang: { ...def.labelByLang },
    value: null,
    valueMin: null,
    valueMax: null,
    valueBasis: def.kind === 'panel_reference' ? 'panel_reference' : 'build_aggregate',
    coverage: def.kind === 'panel_reference' ? 'panel_only' : 'complete',
    panelRefValue: null,
    pobTreeSubtotal: null,
    pobExtras: null,
    sourceCount: 0,
    groups: {
      equipment: emptyGroup(),
      tree: emptyGroup(),
      jewel: emptyGroup(),
    },
  };
}

function matchPobEntryForSource(pobBucket, sourceEntry, rowOperation) {
  if (!Array.isArray(pobBucket) || !pobBucket.length) return null;
  const kindMatch = entry => {
    if (rowOperation === 'increased') return entry.kind === 'increased';
    if (rowOperation === 'points') return entry.kind === 'points';
    if (rowOperation === 'flat') return entry.kind === 'flat';
    if (rowOperation === 'cap') return entry.kind === 'cap';
    return false;
  };
  const candidates = pobBucket.filter(entry =>
    kindMatch(entry)
    && entry.itemId === sourceEntry.itemId
    && (!entry.slotKey || !sourceEntry.slotKey || entry.slotKey === sourceEntry.slotKey)
    && Number.isFinite(entry.number),
  );
  if (candidates.length === 1) return candidates[0];
  return null;
}

function sortSourcesStable(list) {
  return list.sort((a, b) => {
    const absA = Math.abs(a.effectiveValue ?? a.rawValue ?? 0);
    const absB = Math.abs(b.effectiveValue ?? b.rawValue ?? 0);
    if (absB !== absA) return absB - absA;
    const slotCmp = String(a.slotKey ?? '').localeCompare(String(b.slotKey ?? ''));
    if (slotCmp !== 0) return slotCmp;
    const nodeCmp = (a.nodeId ?? 0) - (b.nodeId ?? 0);
    if (nodeCmp !== 0) return nodeCmp;
    return String(a.sourceKey).localeCompare(String(b.sourceKey));
  });
}

function finalizeRow(row) {
  let totalCount = 0;
  let totalSum = 0;
  let totalMin = 0;
  let totalMax = 0;
  let hasNumeric = false;
  let hasUnknown = false;

  for (const type of ['equipment', 'tree', 'jewel']) {
    const g = row.groups[type];
    sortSourcesStable(g.sources);
    g.count = g.sources.length;
    totalCount += g.count;

    if (!g.count) {
      g.value = null;
      g.valueMin = null;
      g.valueMax = null;
      g.hasUnknown = false;
      continue;
    }

    if (row.kind === 'range') {
      let sMin = 0;
      let sMax = 0;
      let valid = 0;
      for (const s of g.sources) {
        if (Number.isFinite(s.valueMin) && Number.isFinite(s.valueMax)) {
          sMin += s.valueMin;
          sMax += s.valueMax;
          valid++;
        } else {
          g.hasUnknown = true;
        }
      }
      g.valueMin = valid ? roundVal(sMin) : null;
      g.valueMax = valid ? roundVal(sMax) : null;
      g.value = valid ? roundVal((sMin + sMax) / 2) : null;
      if (valid) {
        totalMin += sMin;
        totalMax += sMax;
        totalSum += (sMin + sMax) / 2;
        hasNumeric = true;
      }
      if (g.hasUnknown) hasUnknown = true;
    } else if (row.kind === 'numeric') {
      let sum = 0;
      let valid = 0;
      for (const s of g.sources) {
        const v = Number.isFinite(s.effectiveValue) ? s.effectiveValue : s.rawValue;
        if (Number.isFinite(v)) {
          sum += v;
          valid++;
        } else {
          g.hasUnknown = true;
        }
      }
      g.value = valid ? roundVal(sum) : null;
      if (valid) {
        totalSum += sum;
        hasNumeric = true;
      }
      if (g.hasUnknown) hasUnknown = true;
    } else {
      g.value = null;
    }
  }

  row.sourceCount = totalCount;
  if (row.kind === 'panel_reference') {
    row.value = Number.isFinite(row.panelRefValue) ? roundVal(row.panelRefValue) : null;
    row.coverage = 'panel_only';
    row.valueBasis = 'panel_reference';
  } else if (row.kind === 'range') {
    row.valueMin = hasNumeric ? roundVal(totalMin) : null;
    row.valueMax = hasNumeric ? roundVal(totalMax) : null;
    row.value = hasNumeric ? roundVal(totalSum) : null;
    row.coverage = !totalCount ? 'empty' : hasUnknown ? 'partial' : 'complete';
  } else if (row.kind === 'numeric') {
    row.value = hasNumeric ? roundVal(totalSum) : null;
    row.coverage = !totalCount ? 'empty' : hasUnknown ? 'partial' : 'complete';
  } else if (row.kind === 'multiplicative') {
    row.value = null;
    row.coverage = 'per_source_only';
  } else {
    row.value = null;
    row.coverage = 'text_only';
  }
}

export function computeLedgerRevision(ledger) {
  if (!ledger || typeof ledger !== 'object') return null;
  const payload = {
    schemaVersion: ledger.schemaVersion,
    weaponSet: ledger.context?.weaponSet ?? 1,
    treeVersion: ledger.context?.treeVersion ?? null,
    treeAvailable: ledger.context?.treeAvailable !== false,
    missingTreeNodeCount: ledger.context?.missingTreeNodeCount ?? 0,
    engineRevision: ledger.context?.engineRevision ?? null,
    rows: (ledger.rows ?? []).map(r => [
      r.rowKey,
      r.value,
      r.valueMin,
      r.valueMax,
      r.panelRefValue,
      r.groups?.equipment?.sources?.map(s => [s.sourceKey, s.effectiveValue, s.tierLabel, s.affixLinkKey]) ?? [],
      r.groups?.tree?.sources?.map(s => [s.sourceKey, s.effectiveValue, s.nodeId]) ?? [],
      r.groups?.jewel?.sources?.map(s => [s.sourceKey, s.effectiveValue, s.nodeId, s.affixLinkKey]) ?? [],
    ]),
  };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
}

export function resolveMainSkillKey(buildData, { weaponSet = null } = {}) {
  const group = buildData?.skills?.groups?.find(g => g.isMain);
  if (!group) return null;
  const activeWeaponSet = Number(weaponSet) || resolveCoreStatsWeaponSet(buildData);
  const gems = Array.isArray(group.gems) ? group.gems : [];
  const enabledActiveGems = gems.filter(g => !g.support && g.enabled !== false);
  const wsActiveGems = enabledActiveGems.filter(g => (activeWeaponSet === 2 ? g.enableGlobal2 !== false : g.enableGlobal1 !== false));
  const activeGems = wsActiveGems.length ? wsActiveGems : enabledActiveGems;
  const allActiveGems = activeGems.length ? activeGems : gems.filter(g => !g.support);

  const rawIndex = Number(group.mainActiveSkill);
  const hasExplicitIndex = Number.isInteger(rawIndex) && rawIndex >= 1;
  const effectiveIndex = hasExplicitIndex ? rawIndex : 1;

  const gemKeyOf = g => g?.skillId || g?.gemId || g?.nameSpec || g?.name || null;
  const gemNamesOf = g => [g?.name, g?.nameSpec, g?.names?.en].filter(Boolean).map(n => String(n).trim());

  const hasSupportBindings = Array.isArray(group.supportBindings) && group.supportBindings.length > 0;
  const hasGroupSkills = Array.isArray(group.skills) && group.skills.length > 0;

  const binding = hasSupportBindings
    ? group.supportBindings.find(entry => Number(entry?.index) === effectiveIndex) ?? null
    : null;
  const bindingName = binding?.names?.[0]?.trim() || null;

  const skillsHaveIndex = hasGroupSkills && group.skills.some(entry => entry && typeof entry === 'object' && entry.index != null);
  const skillEntry = hasGroupSkills
    ? (skillsHaveIndex
      ? (group.skills.find(entry => Number(entry?.index) === effectiveIndex) ?? null)
      : (group.skills[effectiveIndex - 1] ?? null))
    : null;
  const skillEntryId = skillEntry && typeof skillEntry === 'object' ? (skillEntry.skillId || null) : null;
  const skillEntryName = typeof skillEntry === 'string'
    ? (skillEntry.trim() || null)
    : (skillEntry?.name ? String(skillEntry.name).trim() : null);

  const authoritativeName = bindingName || skillEntryName || null;

  let chosenGem = null;
  let baseId = null;

  if (skillEntryId || authoritativeName) {
    if (skillEntryId) {
      chosenGem = allActiveGems.find(g => g.skillId === skillEntryId || g.gemId === skillEntryId) ?? null;
    }
    if (!chosenGem && authoritativeName) {
      chosenGem = allActiveGems.find(g => gemNamesOf(g).includes(authoritativeName)) ?? null;
    }

    if (chosenGem) {
      const gemKey = gemKeyOf(chosenGem);
      const duplicateGemCount = gemKey ? allActiveGems.filter(g => gemKeyOf(g) === gemKey).length : 0;
      const bindingDupCount = bindingName && hasSupportBindings
        ? group.supportBindings.filter(e => e?.names?.[0]?.trim() === bindingName).length
        : 0;
      const skillsDupCount = skillEntryName && hasGroupSkills
        ? group.skills.filter(e => (typeof e === 'string' ? e.trim() : e?.name?.trim()) === skillEntryName).length
        : 0;
      if (gemKey && effectiveIndex > 1 && (duplicateGemCount > 1 || bindingDupCount > 1 || skillsDupCount > 1)) {
        baseId = `${gemKey}#${effectiveIndex}`;
      } else {
        baseId = gemKey;
      }
    } else {
      const skillKey = skillEntryId || authoritativeName;
      const bindingDupCount = bindingName && hasSupportBindings
        ? group.supportBindings.filter(e => e?.names?.[0]?.trim() === bindingName).length
        : 0;
      const skillsDupCount = skillEntryName && hasGroupSkills
        ? group.skills.filter(e => (typeof e === 'string' ? e.trim() : e?.name?.trim()) === skillEntryName).length
        : 0;
      if (effectiveIndex > 1 && (bindingDupCount > 1 || skillsDupCount > 1)) {
        baseId = `${skillKey}#${effectiveIndex}`;
      } else {
        baseId = skillKey;
      }
    }
  } else if (hasSupportBindings || hasGroupSkills) {
    const fb = group.displayNames?.en || group.displayLabel || gemKeyOf(activeGems[0] ?? allActiveGems[0] ?? gems[0]) || null;
    baseId = fb ? (effectiveIndex > 1 ? `${fb}#${effectiveIndex}` : fb) : null;
  } else if (hasExplicitIndex) {
    chosenGem = activeGems[rawIndex - 1] ?? allActiveGems[rawIndex - 1] ?? null;
    if (chosenGem) {
      const gemKey = gemKeyOf(chosenGem);
      const duplicateGemCount = gemKey ? allActiveGems.filter(g => gemKeyOf(g) === gemKey).length : 0;
      baseId = gemKey && rawIndex > 1 && duplicateGemCount > 1 ? `${gemKey}#${rawIndex}` : gemKey;
    } else {
      const fb = gemKeyOf(activeGems[0] ?? allActiveGems[0] ?? gems[0]) || group.displayNames?.en || group.displayLabel || null;
      baseId = fb ? (rawIndex > 1 ? `${fb}#${rawIndex}` : fb) : null;
    }
  } else {
    chosenGem = activeGems[0] ?? allActiveGems[0] ?? gems[0] ?? null;
    baseId = gemKeyOf(chosenGem) || group.displayNames?.en || group.displayLabel || null;
  }

  if (!baseId) return null;
  const part = Number(chosenGem?.skillPart ?? group.mainActiveSkillPart ?? group.skillPart);
  const partSuffix = Number.isInteger(part) && part > 1 ? `@part${part}` : '';
  return `${baseId}${partSuffix}`;
}

export function resolveCoreStatsWeaponSet(buildData) {
  const pobStatSources = buildData?.statSources ?? null;
  return Number(pobStatSources?.weaponSet)
    || Number(buildData?.summary?.weaponSetState?.activeWeaponSet)
    || (buildData?.summary?.weaponSetState?.useSecondWeaponSet ? 2 : 1);
}

function attachPobVerification(sources, pobBucket, rowOperation) {
  if (!Array.isArray(sources) || !sources.length || !Array.isArray(pobBucket) || !pobBucket.length) return;
  const byItem = new Map();
  for (const src of sources) {
    const key = `${src.slotKey ?? ''}::${src.itemId ?? ''}`;
    if (!byItem.has(key)) byItem.set(key, []);
    byItem.get(key).push(src);
  }
  for (const itemSources of byItem.values()) {
    const hit = matchPobEntryForSource(pobBucket, itemSources[0], rowOperation);
    if (!hit) continue;
    const hitVal = roundVal(hit.number);
    if (itemSources.length === 1) {
      const src = itemSources[0];
      src.pobValue = hitVal;
      src.pobValueScope = 'source';
      if (Number.isFinite(src.rawValue) && Math.abs(src.rawValue - hit.number) < 0.001) {
        src.valueBasis = 'pob_verified';
      }
      continue;
    }
    // Multiple sources from the same item (e.g. +30% Fire Res and +10% All Res):
    // attach item-total PoB2 value once on the first source only, and verify against the item sum.
    itemSources[0].pobValue = hitVal;
    itemSources[0].pobValueScope = 'item_total';
    for (let i = 1; i < itemSources.length; i++) {
      itemSources[i].pobValue = null;
      itemSources[i].pobValueScope = null;
    }
    const allFinite = itemSources.every(s => Number.isFinite(s.rawValue));
    const itemRawSum = allFinite ? itemSources.reduce((sum, s) => sum + s.rawValue, 0) : null;
    if (itemRawSum !== null && Math.abs(itemRawSum - hit.number) < 0.001) {
      for (const s of itemSources) s.valueBasis = 'pob_verified';
    }
  }
}

export function buildModifierLedger(buildData, { side = 'current', weaponSet = null } = {}) {
  const pobStatSources = buildData?.statSources ?? null;
  const coreStatsWeaponSet = resolveCoreStatsWeaponSet(buildData);
  const activeWeaponSet = Number(weaponSet) || coreStatsWeaponSet;
  const treeVersion = buildData?.tree?.versionStamp?.treeVersion
    ?? buildData?.tree?.specs?.find?.(s => s.active)?.treeVersion
    ?? buildData?.summary?.build?.treeVersion
    ?? null;
  const gamePatch = buildData?.summary?.gamePatch ?? null;
  const coreStats = buildData?.summary?.coreStats ?? {};
  const coreStatsMatchesWeaponSet = activeWeaponSet === coreStatsWeaponSet;
  const pobMatchesWeaponSet = Boolean(
    pobStatSources
    && coreStatsMatchesWeaponSet
    && (!pobStatSources.weaponSet || Number(pobStatSources.weaponSet) === activeWeaponSet),
  );
  const mainSkillKey = resolveMainSkillKey(buildData, { weaponSet: activeWeaponSet });
  const slotGateRequired = Boolean(buildData?.slotGate?.required);

  const rowMap = new Map();
  // Always seed all 15 panel stat rows so the panel is a strict superset of the original character panel
  for (const def of PANEL_ROW_DEFS) {
    const row = createRowFromDef({
      ...def,
      scope: { locality: 'global', slotKey: null, slotByLang: null, conditional: false, condition: null, weaponSet: activeWeaponSet },
    });
    if (coreStatsMatchesWeaponSet && Number.isFinite(coreStats[def.statKey])) {
      row.panelRefValue = roundVal(coreStats[def.statKey]);
    }
    rowMap.set(row.rowKey, row);
  }

  const getOrCreateRow = parsed => {
    let row = rowMap.get(parsed.rowKey);
    if (!row) {
      row = createRowFromDef(parsed);
      rowMap.set(parsed.rowKey, row);
    }
    return row;
  };

  const toParsedList = res => (!res ? [] : Array.isArray(res) ? res : [res]);

  const uniqueAffixInstances = new Set();
  const { gearSlots, jewelSlots } = collectEquippedEntries(buildData, activeWeaponSet);

  // 1. Equipped Gear Sources
  for (const { slot, item } of gearSlots) {
    const slotByLang = formatSlotByLang(slot);
    const labelByLang = buildItemLabelByLang(item);
    const lines = extractItemAffixLines(item);
    for (const line of lines) {
      const parsedList = toParsedList(parseModifierLine(line.en, line.translatedByLang, { slot, item, weaponSet: activeWeaponSet }));
      if (!parsedList.length) continue;
      const instanceId = `eq:${slot.name}:${item.id}:${line.affixInstanceKey}`;
      uniqueAffixInstances.add(instanceId);
      for (const parsed of parsedList) {
        const row = getOrCreateRow(parsed);
        const expSuffix = parsed.expansionKey ? `:${parsed.expansionKey}` : '';
        const sourceEntry = {
          sourceKey: `${side}:${slot.name}:${item.id}:${line.affixInstanceKey}:${line.lineIndex}${expSuffix}`,
          sourceType: 'equipment',
          side,
          slotKey: slot.name,
          slotByLang,
          itemId: item.id,
          itemRarity: item.rarity ?? null,
          itemNameByLang: labelByLang,
          poe2dbId: item.poe2dbId ?? null,
          affixInstanceKey: line.affixInstanceKey,
          lineIndex: line.lineIndex,
          affixType: line.affixMeta.affixType,
          tier: line.affixMeta.tier,
          tierCount: line.affixMeta.tierCount,
          tierNote: line.affixMeta.tierNote,
          tierLabel: line.affixMeta.tierLabel,
          rangeText: line.affixMeta.rangeText,
          rollPct: line.affixMeta.rollPct,
          tagKeys: line.affixMeta.tagKeys,
          tagsByLang: line.affixMeta.tagsByLang,
          origin: line.affixMeta.origin,
          modId: line.affixMeta.modId,
          affixLinkKey: line.affixMeta.affixLinkKey,
          tradeStatIds: line.affixMeta.tradeStatIds,
          tradeParts: line.affixMeta.tradeParts,
          dbUrls: line.affixMeta.dbUrls,
          isUniqueItem: line.affixMeta.isUnique,
          rawValue: parsed.value,
          valueMin: parsed.valueMin ?? null,
          valueMax: parsed.valueMax ?? null,
          pobValue: null,
          pobValueScope: null,
          effectiveValue: parsed.value,
          valueBasis: 'build_aggregate',
          derivedFrom: parsed.derivedFrom ?? null,
          condition: parsed.scope.condition,
          locality: parsed.scope.locality,
          lineByLang: parsed.lineByLang,
        };
        row.groups.equipment.sources.push(sourceEntry);
      }
    }
  }

  // 2. Socketed Jewel Sources (jewel's own modifiers only; passive overrides stay under tree!)
  const jewelByNodeId = new Map();
  for (const { slot, item, nodeId, socketIndex } of jewelSlots) {
    jewelByNodeId.set(nodeId, { slot, item, nodeId, socketIndex });
    const slotByLang = formatSlotByLang(slot);
    const labelByLang = buildItemLabelByLang(item);
    const lines = extractItemAffixLines(item);
    for (const line of lines) {
      const parsedList = toParsedList(parseModifierLine(line.en, line.translatedByLang, { slot, item, weaponSet: activeWeaponSet }));
      if (!parsedList.length) continue;
      const instanceId = `jw:${nodeId}:${item.id}:${line.affixInstanceKey}`;
      uniqueAffixInstances.add(instanceId);
      for (const parsed of parsedList) {
        const row = getOrCreateRow(parsed);
        const expSuffix = parsed.expansionKey ? `:${parsed.expansionKey}` : '';
        const sourceEntry = {
          sourceKey: `${side}:Jewel:${nodeId}:${item.id}:${line.affixInstanceKey}:${line.lineIndex}${expSuffix}`,
          sourceType: 'jewel',
          side,
          slotKey: slot.name,
          slotByLang,
          nodeId,
          socketIndex,
          itemId: item.id,
          itemRarity: item.rarity ?? null,
          itemNameByLang: labelByLang,
          poe2dbId: item.poe2dbId ?? null,
          affixInstanceKey: line.affixInstanceKey,
          lineIndex: line.lineIndex,
          affixType: line.affixMeta.affixType,
          tier: line.affixMeta.tier,
          tierCount: line.affixMeta.tierCount,
          tierNote: line.affixMeta.tierNote,
          tierLabel: line.affixMeta.tierLabel,
          rangeText: line.affixMeta.rangeText,
          rollPct: line.affixMeta.rollPct,
          tagKeys: line.affixMeta.tagKeys,
          tagsByLang: line.affixMeta.tagsByLang,
          origin: line.affixMeta.origin,
          modId: line.affixMeta.modId,
          affixLinkKey: line.affixMeta.affixLinkKey,
          tradeStatIds: line.affixMeta.tradeStatIds,
          tradeParts: line.affixMeta.tradeParts,
          dbUrls: line.affixMeta.dbUrls,
          isUniqueItem: line.affixMeta.isUnique,
          rawValue: parsed.value,
          valueMin: parsed.valueMin ?? null,
          valueMax: parsed.valueMax ?? null,
          pobValue: null,
          pobValueScope: null,
          effectiveValue: parsed.value,
          valueBasis: 'build_aggregate',
          derivedFrom: parsed.derivedFrom ?? null,
          condition: parsed.scope.condition,
          locality: 'global',
          lineByLang: parsed.lineByLang,
        };
        row.groups.jewel.sources.push(sourceEntry);
      }
    }
  }

  // 3. Allocated Passive Tree Sources (filtered by weaponSet mode, no T-tier!)
  const tree = buildData?.tree;
  let treeAvailable = false;
  let missingTreeNodeCount = 0;
  if (tree && typeof tree === 'object' && Array.isArray(tree.allocatedNodes)) {
    const graphNodeById = new Map((tree.nodes ?? []).map(n => [Number(n.id), n]));
    const namedById = new Map(
      [...(tree.ascendancyNotables ?? []), ...(tree.keystones ?? [])]
        .filter(n => Number.isInteger(Number(n?.nodeId)))
        .map(n => [Number(n.nodeId), n]),
    );
    const startIds = new Set(
      [Number(tree.classStart), Number(tree.ascendancyStart)].filter(Number.isInteger),
    );
    const seenNodeIds = new Set();
    const missingTreeNodeIds = [];
    let malformedNodeCount = 0;
    for (const rawId of tree.allocatedNodes) {
      const nodeId = Number(rawId);
      if (!Number.isInteger(nodeId)) {
        malformedNodeCount += 1;
        continue;
      }
      if (seenNodeIds.has(nodeId)) continue;
      seenNodeIds.add(nodeId);
      const mode = Number(tree.weaponSetState?.nodeModes?.[nodeId]) || 0;
      if (mode !== 0 && mode !== activeWeaponSet) continue;

      const graphNode = graphNodeById.get(nodeId) ?? null;
      const override = tree.overrides?.[nodeId] ?? null;
      const named = namedById.get(nodeId) ?? null;
      const hasResolvedDefinition = Boolean(
        graphNode
        || (override && (Array.isArray(override.stats) || Array.isArray(override.statsZh)))
        || (named && Array.isArray(named.stats))
        || startIds.has(nodeId),
      );
      if (!hasResolvedDefinition) {
        missingTreeNodeIds.push(nodeId);
        continue;
      }

      const detailsTw = nodeDetails(tree, graphNode, nodeId, 'tw');
      const detailsCn = nodeDetails(tree, graphNode, nodeId, 'cn');
      const detailsEn = nodeDetails(tree, graphNode, nodeId, 'en');
      const jewelRef = override?.jewelNodeId
        ? jewelByNodeId.get(Number(override.jewelNodeId)) ?? null
        : null;

      for (let i = 0; i < detailsEn.stats.length; i++) {
        const enStat = detailsEn.stats[i];
        const parsedList = toParsedList(parseModifierLine(enStat, {
          tw: detailsTw.translated[i] ?? enStat,
          cn: detailsCn.translated[i] ?? detailsTw.translated[i] ?? enStat,
          en: enStat,
        }, { weaponSet: activeWeaponSet }));
        for (const parsed of parsedList) {
          const row = getOrCreateRow(parsed);
          const expSuffix = parsed.expansionKey ? `:${parsed.expansionKey}` : '';
          const sourceEntry = {
            sourceKey: `${side}:tree:${treeVersion ?? 'unknown'}:${nodeId}:${i}${expSuffix}`,
            sourceType: 'tree',
            side,
            treeVersion,
            nodeId,
            weaponMode: mode,
            isKeystone: detailsTw.isKeystone,
            isRenamedOverride: detailsTw.isRenamedOverride,
            nodeNameByLang: {
              tw: detailsTw.name,
              cn: detailsCn.name,
              en: detailsEn.rawName || detailsEn.name,
            },
            jewelRef: jewelRef ? {
              nodeId: jewelRef.nodeId,
              itemId: jewelRef.item.id,
              itemNameByLang: buildItemLabelByLang(jewelRef.item),
            } : null,
            poe2dbSlug: detailsTw.poe2dbSlug ?? null,
            tradeOptionIds: detailsTw.tradeOptionIds ?? null,
            dbUrls: detailsTw.dbUrls ?? null,
            // Passive nodes NEVER carry equipment T-tiers
            tier: null,
            tierLabel: null,
            rawValue: parsed.value,
            valueMin: parsed.valueMin ?? null,
            valueMax: parsed.valueMax ?? null,
            pobValue: null,
            effectiveValue: parsed.value,
            valueBasis: 'build_aggregate',
            derivedFrom: parsed.derivedFrom ?? null,
            condition: parsed.scope.condition,
            locality: 'global',
            lineByLang: parsed.lineByLang,
          };
          row.groups.tree.sources.push(sourceEntry);
        }
      }
    }
    missingTreeNodeCount = missingTreeNodeIds.length + malformedNodeCount;
    treeAvailable = missingTreeNodeCount === 0;
  }

  // 4. Attach PoB2 Supplementary Details to the 15 Panel Rows (strictly without double-counting!)
  if (pobMatchesWeaponSet && pobStatSources?.stats) {
    for (const def of PANEL_ROW_DEFS) {
      const row = rowMap.get(def.rowKey);
      const pob = pobStatSources.stats[def.statKey];
      if (!row || !pob) continue;

      if (Array.isArray(pob.tree) && pob.tree.length) {
        row.pobTreeSubtotal = pob.tree;
      }

      // Match unique per-item PoB2 values as supplementary verification (keep rawValue intact for Trade2!)
      if (row.kind === 'numeric') {
        attachPobVerification(row.groups.equipment.sources, pob.equipment, row.operation);
        attachPobVerification(row.groups.jewel.sources, pob.jewels, row.operation);
      }

      const extras = {};
      if (pob.accessories?.length) extras.accessories = pob.accessories;
      if (pob.skills?.length) extras.skills = pob.skills;
      if (pob.conversion?.length) extras.conversion = pob.conversion;
      if (pob.other?.length) extras.other = pob.other;
      if (pob.formula?.length) extras.formula = pob.formula;
      if (pob.relatedGroups) extras.relatedGroups = pob.relatedGroups;
      if (Object.keys(extras).length) row.pobExtras = extras;
    }
  }

  // Finalize and sort rows
  const rows = [...rowMap.values()];
  for (const row of rows) finalizeRow(row);
  rows.sort((a, b) =>
    (CATEGORY_ORDER.get(a.category) ?? 99) - (CATEGORY_ORDER.get(b.category) ?? 99)
    || (a.priority ?? 50) - (b.priority ?? 50)
    || (a.labelByLang.en || a.rowKey).localeCompare(b.labelByLang.en || b.rowKey),
  );

  const summary = {
    totalRowCount: rows.length,
    panelRowCount: PANEL_ROW_DEFS.length,
    extendedRowCount: rows.filter(r => !r.statKey).length,
    activeModifierRowCount: rows.filter(r => r.sourceCount > 0 || r.kind === 'panel_reference').length,
    uniqueAffixInstanceCount: uniqueAffixInstances.size,
    sourceCounts: {
      equipment: rows.reduce((s, r) => s + r.groups.equipment.count, 0),
      tree: rows.reduce((s, r) => s + r.groups.tree.count, 0),
      jewel: rows.reduce((s, r) => s + r.groups.jewel.count, 0),
    },
  };

  const ledger = {
    schemaVersion: MODIFIER_LEDGER_SCHEMA_VERSION,
    context: {
      side,
      weaponSet: activeWeaponSet,
      coreStatsWeaponSet,
      coreStatsMatchesWeaponSet,
      mainSkillKey,
      slotGateRequired,
      gamePatch,
      treeVersion,
      treeAvailable,
      missingTreeNodeCount,
      engineRevision: pobMatchesWeaponSet ? (pobStatSources?.engineRevision ?? null) : null,
      pobBreakdownAvailable: Boolean(pobMatchesWeaponSet && pobStatSources?.stats && Object.keys(pobStatSources.stats).length),
      pobWeaponSet: pobStatSources?.weaponSet ?? null,
    },
    categories: MODIFIER_CATEGORIES,
    summary,
    rows,
  };
  ledger.revision = computeLedgerRevision(ledger);
  return ledger;
}

export function buildWeaponSetModifierLedgers(buildData, { side = 'current' } = {}) {
  return {
    1: buildModifierLedger(buildData, { side, weaponSet: 1 }),
    2: buildModifierLedger(buildData, { side, weaponSet: 2 }),
  };
}
