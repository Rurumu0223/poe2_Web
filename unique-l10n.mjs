// PoE2DB /Mageblood, keyed by Trade2 option number. Basalt and Granite have
// different effects despite overlapping translations in the source material.
export const legacies = [
  [1, 'Amethyst', '紫晶', '紫晶', '混沌抗性 +45%', '混沌抗性 +45%', '+45% to Chaos Resistance', '混抗'],
  [2, 'Basalt', '坚岩', '堅岩', '护甲提高 150%', '增加 150% 護甲', '150% increased Armour', '玄武岩遗产'],
  [3, 'Bismuth', '灰岩', '灰岩', '全部元素抗性 +45%', '全部元素抗性 +45%', '+45% to all Elemental Resistances', '全抗'],
  [4, 'Diamond', '宝钻', '寶鑽', '暴击几率提高 75%', '增加 75% 暴擊率', '75% increased Critical Hit Chance', '钻石遗产 暴击率'],
  [5, 'Gold', '黄金', '黃金', '物品稀有度提高 45%', '增加 45% 物品稀有度', '45% increased Rarity of Items found', '打宝'],
  [6, 'Granite', '石化', '石化', '护甲 +2000', '護甲 +2000', '+2000 to Armour', '坚岩遗产'],
  [7, 'Jade', '翠玉', '翠玉', '闪避值 +2000', '閃避值 +2000', '+2000 to Evasion Rating', '青玉遗产'],
  [8, 'Quicksilver', '水银', '水銀', '移动速度提高 30%', '增加 30% 移動速度', '30% increased Movement Speed', '跑速 移速'],
  [9, 'Ruby', '红玉', '紅玉', '火焰抗性 +60%，火焰抗性上限 +5%', '火焰抗性 +60%，火焰抗性上限 +5%', '+60% to Fire Resistance and +5% to Maximum Fire Resistance', '火抗 火抗上限'],
  [10, 'Sapphire', '蓝玉', '藍玉', '冰霜抗性 +60%，冰霜抗性上限 +5%', '冰冷抗性 +60%，冰冷抗性上限 +5%', '+60% to Cold Resistance and +5% to Maximum Cold Resistance', '冰抗 冰抗上限'],
  [11, 'Silver', '真银', '真銀', '技能速度提高 30%', '增加 30% 技能速度', '30% increased Skill Speed', '白银遗产'],
  [12, 'Stibnite', '迷雾', '迷霧', '闪避值提高 150%', '增加 150% 閃避值', '150% increased Evasion Rating', '黑锑遗产'],
  [13, 'Sulphur', '硫磺', '硫磺', '伤害提高 60%，静止时周围 2.5 米形成奉献地面', '增加 60% 傷害，靜止時周圍 2.5 公尺形成奉獻地面', '60% increased Damage. While stationary, the area within 2.5 metres of you is Consecrated Ground.'],
  [14, 'Topaz', '黄玉', '黃玉', '闪电抗性 +60%，闪电抗性上限 +5%', '閃電抗性 +60%，閃電抗性上限 +5%', '+60% to Lightning Resistance and +5% to Maximum Lightning Resistance', '电抗 电抗上限 雷抗'],
];

const legacyNames = new Map(legacies.map(([, en, cn, tw]) => ['Legacy of ' + en, { cn: cn + '之遗', tw: tw + '之遺' }]));
const legacyReverseNames = new Map();
for (const [, en, cn, tw] of legacies) {
  const canonical = 'Legacy of ' + en;
  legacyReverseNames.set(cn + '之遗', canonical);
  legacyReverseNames.set(tw + '之遺', canonical);
}
export function translateLegacyLine(line, lang) {
  return legacyNames.get(line)?.[lang] ?? null;
}
export function reverseLegacyLine(line) {
  return legacyReverseNames.get(String(line ?? '').trim()) ?? null;
}

// PoB may split a jewel effect into rows. Keep each row's roll and condition
// on that row. In particular the first row of The Adorned cannot imply rarity.
const jewelLines = {
  'The Adorned': [
    [/^(\d+|\(\d+-\d+\))% increased Effect of Jewel Socket Passive Skills$/, '珠寶插槽天賦效果增加 $1%', '珠宝插槽天赋效果提高 $1%'],
    [/^containing Corrupted Magic Jewels$/, '僅限鑲嵌已汙染魔法珠寶的插槽', '仅限镶嵌已腐化魔法珠宝的插槽'],
    [/^containing Corrupted Rare Jewels$/, '僅限鑲嵌已汙染稀有珠寶的插槽', '仅限镶嵌已腐化稀有珠宝的插槽'],
  ],
  'Heart of the Well': [
    [/^(\d+|\(\d+-\d+\))% reduced Slowing Potency of Debuffs on You$/, '你身上的減益效果緩速程度減少 $1%', '你身上减益效果的减速强度降低 $1%'],
    [/^Recover (\d+|\(\d+-\d+\))% of maximum Mana on Kill$/, '擊殺時恢復最大魔力的 $1%', '击杀时恢复最大魔力的 $1%'],
  ],
  'Controlled Metamorphosis': [
    [/^-(\d+|\(\d+-\d+\))% to all Elemental Resistances$/, '全元素抗性 -$1%', '所有元素抗性 -$1%'],
    [/^-(\d+|\(\d+-\d+\))% to Chaos Resistance$/, '混沌抗性 -$1%', '混沌抗性 -$1%'],
  ],
  Voices: [
    [/^Allocates (\d+) Sinister Jewel sockets$/, '配置 $1 個不祥珠寶插槽', '配置 $1 个不祥珠宝插槽'],
  ],
};

export function translateJewelLine(title, line, lang) {
  if (!Object.hasOwn(jewelLines, title)) return null;
  const rule = jewelLines[title].find(([pattern]) => pattern.test(line));
  return rule ? line.replace(rule[0], rule[lang === 'tw' ? 1 : 2]) : null;
}

// Companion names for the affinity branches listed on the PoE2DB item page.
// The Chinese pages still use English branch names. These are project translations.
const affinityRanks = { Lesser: ['次級', '次级'], Moderate: ['中階', '中阶'], Greater: ['高階', '高阶'] };
const affinityNames = new Map(Object.entries({
  Adjuration: ['敕令', '敕令'], Aegis: ['庇護', '庇护'], Agility: ['敏捷', '敏捷'],
  Alacrity: ['敏銳', '敏锐'], Anemia: ['貧血', '贫血'], Anima: ['元靈', '元灵'],
  Arcana: ['奧術', '奥术'], Arctic: ['極寒', '极寒'], Assault: ['突襲', '突袭'],
  Bastion: ['壁壘', '壁垒'], Berserk: ['狂暴', '狂暴'], Bewitchment: ['蠱惑', '蛊惑'],
  Boast: ['誇耀', '夸耀'], Bond: ['羈絆', '羁绊'], Charged: ['充能', '充能'],
  Conduction: ['傳導', '传导'], Crushing: ['碾壓', '碾压'], Defiance: ['抗爭', '抗争'],
  Dispersion: ['彌散', '弥散'], Elusion: ['閃避', '闪避'], Enhancement: ['強化', '强化'],
  Entropy: ['熵變', '熵变'], Flow: ['流轉', '流转'], Fulmination: ['雷鳴', '雷鸣'],
  Gelid: ['凝霜', '凝霜'], Glacial: ['冰川', '冰川'], Horde: ['群聚', '群聚'],
  Hunger: ['飢餓', '饥饿'], Idolatry: ['偶像崇拜', '偶像崇拜'], Impact: ['衝擊', '冲击'],
  Infernal: ['煉獄', '炼狱'], Influence: ['感召', '感召'], Initiative: ['先機', '先机'],
  Insulation: ['隔絕', '隔绝'], Lancing: ['穿刺', '穿刺'], Leadership: ['統御', '统御'],
  Liturgy: ['禮儀', '礼仪'], Marksman: ['神射', '神射'], Menace: ['威懾', '威慑'],
  Molten: ['熔火', '熔火'], Monument: ['豐碑', '丰碑'], Morale: ['士氣', '士气'],
  Order: ['秩序', '秩序'], Osteomancy: ['操骨', '操骨'], Principle: ['法則', '法则'],
  Reaper: ['收割', '收割'], Resilience: ['堅韌', '坚韧'], Root: ['根縛', '根缚'],
  Ruination: ['毀滅', '毁灭'], Sanguimancy: ['血術', '血术'], Satiety: ['飽足', '饱足'],
  Scorching: ['灼熱', '灼热'], Siege: ['圍攻', '围攻'], Skulking: ['潛伏', '潜伏'],
  Slinger: ['投擲', '投掷'], Static: ['靜電', '静电'], Subdual: ['制伏', '制伏'],
  Thirst: ['渴求', '渴求'], Tumble: ['翻滾', '翻滚'], Vigour: ['振奮', '振奋'],
  Virulence: ['劇毒', '剧毒'], Viscera: ['臟腑', '脏腑'], Vitae: ['生命', '生命'],
  Wasting: ['衰耗', '衰耗'], Welling: ['湧流', '涌流'],
}));

export function translateAffinityLine(line, lang) {
  const i = lang === 'tw' ? 0 : lang === 'cn' ? 1 : -1;
  if (i < 0) return null;
  const match = /^Grants (?:(a|0|1|\(0-1\)) random )?(Lesser|Moderate|Greater)(?: (.+))? Affinity$/.exec(line);
  if (!match) return null;
  const [, count, rank, name] = match;
  const prefix = i === 0 ? '賦予' : '赋予';
  const suffix = i === 0 ? '親和詞綴' : '亲和词缀';
  if (count && !name) {
    return `${prefix} ${count === 'a' ? '1' : count} ${i === 0 ? '個隨機' : '个随机'}${affinityRanks[rank][i]}${suffix}`;
  }
  const localized = affinityNames.get(name)?.[i];
  return !count && localized ? `${prefix}${affinityRanks[rank][i]}${localized}${suffix}` : null;
}

// PoB exports some sentences in fragments. Keep the original rows and only
// render these translations after verifying the entire contiguous sentence.
const uniqueSentenceTranslations = [
  {
    pattern: /^Spells you cast remove (\d+)% of your maximum Life from a nearby\nMinion to deal (\d+)% more Damage$/,
    tw: ['施放的法術會從附近一個召喚物扣除等同於你最大生命 $1% 的生命', '使該法術造成 $2% 更多傷害'],
    cn: ['施放的法术会从附近一个召唤生物扣除等同于你生命上限 $1% 的生命', '使该法术造成 $2% 更多伤害'],
  },
  {
    pattern: /^Attacks that consume Blood-Soaked deal (\d+) to (\d+) Added Physical\nDamage per (\d+) Blood Loss on you$/,
    tw: ['消耗血浸的攻擊附加 $1 至 $2 物理傷害', '你每有 $3 點失血便套用一次'],
    cn: ['消耗血浸的攻击附加 $1 至 $2 物理伤害', '你每有 $3 点失血便生效一次'],
  },
  {
    pattern: /^Minions explode on death, dealing (\d+)% of their maximum\nlife as Physical Damage to enemies within (\d+) metres$/,
    tw: ['召喚物死亡時爆炸，造成等同於其最大生命 $1% 的物理傷害', '影響 $2 公尺內的敵人'],
    cn: ['召唤生物死亡时爆炸，造成等同于其生命上限 $1% 的物理伤害', '影响 $2 米内的敌人'],
  },
  {
    pattern: /^When you cast a Spell, set a Mana Flask with greater than 50% of maximum Charges remaining to 50%\nThat Spell deals (\d+)% more Chaos Damage over Time per Flask Charge removed this way$/,
    tw: ['施放法術時，將一個剩餘充能超過 50% 的魔力藥劑充能降至 50%', '每消耗一點此類充能，該法術造成 $1% 更多混沌持續傷害'],
    cn: ['施放法术时，将一个剩余充能超过 50% 的魔力药剂充能降至 50%', '每消耗一点此类充能，该法术造成 $1% 更多混沌持续伤害'],
  },
  {
    pattern: /^Ambushing Hits with this Weapon inflict Corrupted Blood on\nHit equal to (\d+)% of Damage dealt$/,
    tw: ['使用此武器造成的伏擊擊中會施加腐化之血', '數值等同於所造成傷害的 $1%'],
    cn: ['使用此武器造成的伏击击中会施加腐化之血', '数值等同于所造成伤害的 $1%'],
  },
  {
    pattern: /^Incubating a new Modifier on drop$/,
    tw: ['掉落時正在孵化一條新詞綴'], cn: ['掉落时正在孵化一条新词缀'],
  },
  ...[['Chilled', '冰緩', '冰缓'], ['Shocked', '感電', '感电']].map(([ground, tw, cn]) => ({
    pattern: new RegExp('^Wind Skills which can be boosted by Elemental Ground Surfaces have (\\d+)% chance to count as being boosted by ' + ground + ' Ground$'),
    tw: ['可被元素地面強化的疾風技能有 $1% 機率視為受到' + tw + '地面強化'],
    cn: ['可被元素地面效果加持的风系技能有 $1% 的几率视作被' + cn + '地面加持'],
  })),
  ...[['Ignited', '點燃'], ['Chilled', '冰緩'], ['Shocked', '感電']].map(([ground, name]) => ({
    pattern: new RegExp('^Wind Skills which can be boosted by Elemental Ground Surfaces count\\nas being boosted by ' + ground + ' Ground$'),
    tw: ['可被元素地面強化的疾風技能視為', '受到' + name + '地面強化'],
  })),
  {
    pattern: /^Can Attack as though using a One Handed Mace while both of your hand slots are empty\nUnarmed Attacks that would use an Equipped One Hand Mace's damage use this Item's damage$/,
    tw: ['雙手欄位皆為空時，可視為使用單手錘進行攻擊', '原本會使用已裝備單手錘傷害的空手攻擊改為使用此物品的傷害'],
  },
  {
    pattern: /^On Hitting an enemy, gains maximum added Lightning damage equal to\nthe enemy's Power for 20 seconds, up to a total of (\d+)$/,
    tw: ['擊中敵人時，獲得等同於敵人強度的', '最大附加閃電傷害，持續 20 秒，最高總計 $1'],
  },
  {
    pattern: /^Gain 1 Explosive Rhythm every (\d+) times? you use a Grenade Skill\nRemove all Explosive Rhythm on reaching 10 to gain Explosive Fervour for 10 Seconds$/,
    tw: ['每使用擲彈技能 $1 次獲得 1 層炸裂節奏', '達到 10 層時移除所有炸裂節奏並獲得炸裂狂熱，持續 10 秒'],
  },
  {
    pattern: /^Non-Unique Life Flasks apply their Effects constantly\nRecovery from Life Flasks cannot be Instant\nRecovery from your Life Flasks cannot be applied to anything other than you$/,
    tw: ['非傳奇生命藥劑持續套用其效果', '生命藥劑的恢復無法立即生效', '生命藥劑的恢復僅能套用於你'],
  },
  {
    pattern: /^Copy a random Modifier from each enemy in your Presence when\nyou Shapeshift to an Animal form\nModifiers gained this way are lost after (\d+) seconds or when you next Shapeshift$/,
    tw: ['從你存在範圍中的每名敵人隨機複製一條詞綴', '條件為變形成動物型態', '以此方式獲得的詞綴會在 $1 秒後或下次變形時失去'],
  },
  {
    pattern: /^Gain 1 Runic Binding on Hit with Spells, no more than once every 0\.5 seconds\nLose all Runic Bindings when you Shapeshift to gain that much Unbound Potential$/,
    tw: ['法術擊中時獲得 1 層符文束縛，每 0.5 秒不超過一次', '變形時失去所有符文束縛，獲得等量的無縛潛能'],
  },
  {
    pattern: /^Leeching Life from your Hits causes Allies in your Presence to\nalso Leech the same amount of Life$/,
    tw: ['你的擊中偷取生命時，處於你存在範圍內的友方', '也會偷取等量的生命'],
    cn: ['你的击中偷取生命时，在场的友军', '也会偷取等量的生命'],
  },
  {
    pattern: /^Ignites you inflict spread to other Enemies that\nstay within 1\.5 metres for 0\.5 seconds$/,
    tw: ['你施加的點燃會擴散至其他敵人', '條件為在 1.5 公尺內停留 0.5 秒'],
    cn: ['你施加的点燃会扩散给其他敌人', '条件为在 1.5 米内停留 0.5 秒'],
  },
  {
    pattern: /^Bolts fired by Crossbow Attacks have (\d+)% chance to not\nexpend Ammunition if you've Reloaded Recently$/,
    tw: ['十字弓攻擊發射的弩箭有 $1% 機率不消耗彈藥', '條件為近期內曾裝填'],
    cn: ['战弩攻击发射的弩箭有 $1% 几率不消耗弹药', '条件为近期内装填过弹药'],
  },
  {
    pattern: /^Wind Skills which can be boosted by Elemental Ground Surfaces have:\n(\d+)% chance to count as being boosted by Ignited Ground,\n(\d+)% chance to count as being boosted by Shocked Ground,\n(\d+)% chance to count as being boosted by Chilled Ground$/,
    tw: ['可被元素地面強化的疾風技能', '有 $1% 機率視為受到點燃地面強化', '有 $2% 機率視為受到感電地面強化', '有 $3% 機率視為受到冰緩地面強化'],
    cn: ['可被元素地面效果加持的风系技能', '有 $1% 几率视作被点燃地面加持', '有 $2% 几率视作被感电地面加持', '有 $3% 几率视作被冰缓地面加持'],
  },
];

// Verified Chinese terminology with exact English wording, including direction
// and fixed conditions. Never borrow a positive Trade2 stat for a reduction.
const missingTraditional = [
  [/^Hits against you have (\d+)% reduced Critical Hit Chance while you are Chilled$/, '你處於冰緩狀態時，對你的擊中暴擊機率減少 $1%'],
  [/^Ice Crystals have ([+-]?\d+)% reduced maximum Life per 5% Cold Resistance you have$/, '你每擁有 5% 冰冷抗性，冰晶的最大生命減少 $1%'],
  [/^Your other Modifiers to Rarity of Items found do not apply$/, '你其他的物品稀有度詞綴無效'],
  [/^(\d+)% reduced maximum Divinity per Corrupted Item Equipped$/, '每裝備一件已污染物品，減少 $1% 最大神性'],
  [/^Take (\d+)% less Damage over time$/, '承受 $1% 更少持續傷害'],
  [/^Magnitudes of Curses you inflict are zero$/, '你施加的詛咒幅度為零'],
  [/^Repeatable Attacks with this Bow Repeat (\+?\d+) times if no enemies are in your Presence$/, '若你的存在範圍內沒有敵人，以此弓造成的可重複攻擊會重複 $1 次'],
  [/^(\d+)% reduced Global Armour, Evasion and Energy Shield$/, '減少 $1% 全域護甲、閃避和能量護盾'],
  [/^(\d+)% less Life Flask Recovery$/, '生命藥劑的恢復量有 $1% 更少'],
  [/^(\d+)% reduced Critical Spell Damage Bonus per Critical Hit you've dealt with Spells Recently$/, '近期你每使用法術造成一次暴擊擊中，減少 $1% 法術暴擊傷害加成'],
  [/^(\d+)% increased Spirit Reservation Efficiency$/, '增加 $1% 精魂保留效率'],
];

export function translateUniqueSentences(records, implicit = false) {
  const eligible = r => implicit ? r.tagKeys.length === 1 && r.tagKeys[0] === 'implicit' : !r.tagKeys.length;
  for (let start = 0; start < records.length; start++) {
    const record = records[start];
    if (!eligible(record)) continue;
    if (!/\p{Script=Han}/u.test(record.linesByLang.tw[0])) {
      const rule = missingTraditional.find(([pattern]) => pattern.test(record.text));
      if (rule) record.linesByLang.tw = [record.text.replace(...rule)];
    }
    for (const rule of uniqueSentenceTranslations) {
      if (start + rule.tw.length > records.length) continue;
      const parts = records.slice(start, start + rule.tw.length);
      if (!parts.every(eligible)) continue;
      const text = parts.map(part => part.text).join('\n');
      if (!rule.pattern.test(text)) continue;
      for (const lang of ['tw', 'cn']) {
        if (!rule[lang] || parts.every(part => /\p{Script=Han}/u.test(part.linesByLang[lang][0]))) continue;
        for (const [index, part] of parts.entries()) {
          part.linesByLang[lang] = [text.replace(rule.pattern, rule[lang][index])];
        }
      }
      start += parts.length - 1;
      break;
    }
  }
}
