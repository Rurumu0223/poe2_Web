// PoE2DB item cards (1.0.1) and reviewed PoB wording. Keys are complete
// effects with their signed intervals. A changed roll or incomplete sentence
// must be reviewed again. Optional fourth column preserves a raw client alias.
const reviewedTemplates = new Map([
  ["-(10-5)% to all Maximum Elemental Resistances","(-10--5)%最大全元素抗性","(-10--5)% 元素抗性上限"],
  ["-(12-6)% to amount of Damage Prevented by Deflection","(-12--6)%偏斜抵禦傷害量","偏转阻挡的伤害(-12--6)%"],
  ["-(15-10)% to Cold Resistance","(-15--10)%冰冷抗性","冰霜抗性 (-15--10)%"],
  ["-(15-10)% to Fire Resistance","(-15--10)%火焰抗性","火焰抗性 (-15--10)%"],
  ["-(20-10) to Strength","(-20--10)點力量","(-20--10) 力量"],
  ["-(20-10)% to Cold Resistance","(-20--10)%冰冷抗性","冰霜抗性 (-20--10)%"],
  ["-(20-10)% to Fire Resistance","(-20--10)%火焰抗性","火焰抗性 (-20--10)%"],
  ["-(20-5)% to all Elemental Resistances","(-20--5)%全元素抗性","所有元素抗性 (-20--5)%"],
  ["-(300-200) to Accuracy Rating","(-300--200)命中值","(-300--200) 命中值"],
  ["-(40-20)% to Lightning Resistance","(-40--20)%閃電抗性","闪电抗性 (-40--20)%"],
  ["-(40-30)% to Lightning Resistance","(-40--30)%閃電抗性","闪电抗性 (-40--30)%"],
  ["-1.5 seconds to Minion Revival timer when you cast Bunkerbuster","施放掩體爆彈時-1.5秒復甦召喚物的倒數","施放堡垒粉碎者时，召唤生物复活计时器 -1.5 秒"],
  ["-10% to amount of Damage Prevented by Deflection","-10%偏斜抵禦傷害量","偏转阻挡的伤害-10%"],
  ["(10-20)% increased Duration","增加(10-20)%持續時間","持续时间延长 (10-20)%"],
  ["(15-25)% increased Duration","增加(15-25)%持續時間","持续时间延长 (15-25)%"],
  ["(200-250)% increased Duration","增加(200-250)%持續時間","持续时间延长 (200-250)%"],
  ["(25-50)% increased Duration","增加(25-50)%持續時間","持续时间延长 (25-50)%"],
  ["+(1-3) Charm Slot","+(1-3)護符欄位","咒符栏 +(1-3)"],
  ["+2 metres to Dodge Roll distance if you haven't Dodge Rolled Recently","若你近期沒有使用過閃避翻滾，閃避翻滾距離+2公尺","若你近期未进行闪避翻滚，闪避翻滚距离 +2 米"],
  ["10% increased Mana Cost of Skills","增加10%技能魔力消耗","技能魔力消耗提高 10%"],
  ["100% reduced Spirit","減少100%精魂","该装备精魂降低 100%"],
  ["30% slower start of Energy Shield Recharge","能量護盾開始充能速度減緩30%","能量护盾充能时间延后 30%"],
  ["50% increased Flask Charges used","增加50%藥劑充能使用","使用的药剂充能提高 50%"],
  ["50% reduced Spirit","減少50%精魂","该装备精魂降低 50%"],
  ["70% reduced Spirit","減少70%精魂","该装备精魂降低 70%"],
  ["Aggravate Bleeding on targets you Critically Hit with Attacks","你的攻擊暴擊時，加劇目標身上的流血","攻击暴击使目标身上的流血效果变为恶性"],
  ["Always Poison on Hit with this weapon","用此武器擊中時會造成中毒","此武器击中时必定使目标中毒"],
  ["Ambushing Hits with this Weapon inflict Corrupted Blood on Hit equal to (21-37)% of Damage dealt","以此武器造成的伏擊擊中會於擊中時施加等同於(21-37)%造成傷害的腐化之血","伏击使用此武器击中会在击中时施加等同于所造成伤害 (21-37)% 的腐化之血"],
  ["Attacks Chain 2 additional times","攻擊會額外連鎖2次","攻击有额外 2 次连锁弹射"],
  ["Cannot be used more than once per second","每秒最多使用一次","每秒最多使用一次"],
  ["Current Energy Shield also grants Elemental Damage reduction","現有能量護盾也會賦予元素傷害減免","当前能量护盾也会提供元素伤害减免"],
  ["Curse Enemies with Enfeeble on Block","格擋時，會對敵人施加衰弱詛咒","格挡时对敌人附加衰弱诅咒","格擋時，會對敵人施加衰弱衰弱詛咒"],
  ["Damaging Attacks which do not already consume Endurance Charges consume an Endurance Charges if able to Gain 150% of damage as Chaos damage","原本不消耗耐力球的傷害性攻擊會盡可能消耗一顆耐力球，獲得等同於傷害150%的額外混沌傷害","原本不消耗耐力球的伤害性攻击会尽可能消耗一颗耐力球，获得等同于伤害150%的额外混沌伤害"],
  ["Enemies you Curse have -(8-5)% to Chaos Resistance","你詛咒的敵人有(-8--5)%混沌抗性","被你诅咒的敌人混沌抗性 (-8--5)%"],
  ["Every 10 seconds, gain a random non-damaging Shrine buff for 20 seconds","每10秒獲得一種隨機非傷害型神殿增益效果，持續20秒","每 10 秒获得一个随机的非伤害性神龛增益，持续 20 秒"],
  ["Every second, inflicts Critical Weakness on enemies in your Presence for (15-20) seconds","每秒對你存在範圍內的敵人造成暴擊弱點，持續(15-20)秒","每秒对在场的敌人施加暴击弱点，持续 (15-20) 秒"],
  ["Gain an additional Charge when you gain a Charge","當你獲得一顆能量球時，獲得一顆額外的能量球","获得一个能量球时，获得一个额外能量球"],
  ["Gain Unholy Might for 10 seconds when your Minions Revive","當你的召喚物復甦時，獲得不潔之力，持續10秒","你的召唤生物复活时，获得不洁之力，持续 10 秒"],
  ["Has +2 Charm Slots","擁有+2護符欄位","咒符栏 +2"],
  ["Has 3 Sockets","有3個插槽","有 3 个插槽"],
  ["Has 4 Augment Sockets","具有 4 個增幅插槽","具有 4 个增幅器插槽"],
  ["Hits with this Weapon Impale 5 times","以此武器造成的擊中會穿刺5次","使用此武器击中时穿刺 5 次","以此MartialWeapon造成的擊中會穿刺5次"],
  ["Hits with this Weapon Impale Frozen Enemies 5 times","以此武器所造成的擊中會穿刺冰凍敵人5次","使用此武器击中时会穿刺冻结的敌人 5 次"],
  ["Incubating a new Modifier on drop","掉落時正在孵化一條新詞綴","掉落时正在孵化一条新词缀"],
  ["Inflict Elemental Exposure on Hit, lowering Total Elemental Resistances by (50-60)%","擊中時造成元素曝曬，使元素抗性總值降低(50-60)%","击中时施加元素曝露，使总元素抗性降低 (50-60)%"],
  ["Intimidate Enemies on Block for 8 seconds","格擋時威嚇敵人，持續8秒","格挡时威吓敌人 8 秒"],
  ["Life that would be lost by taking Damage is instead Reserved until you take no Damage to Life for 3 seconds","將承受傷害損失的生命改為保留，直到你3秒內沒受到傷害","失去的生命被保留起来，直到你的生命在 3 秒内没有再受到伤害"],
  ["Lightning Damage of Enemies Hitting you is Unlucky","敵人擊中你的閃電傷害相當不幸","敌人对你的击中闪电伤害不幸"],
  ["Lightning Damage of Enemies Hitting you is Unlucky during effect","在效果期間，敵人擊中你的閃電傷害相當不幸","效果期间，敌人对你的击中闪电伤害不幸"],
  ["Lose 1% of maximum Life on Kill","擊殺時失去1%最大生命","生命在击败敌人时失去 1%"],
  ["Lose 1% of maximum Mana on Kill","擊殺時失去1%魔力","魔力在击败敌人时失去 1%"],
  ["Lose 10 Life per enemy killed","每個被擊殺的敵人，失去10生命","每击败一名敌人损失 10 点生命"],
  ["Lose 10% of your maximum Mana when you Block","當你格擋時，你損失10%最大魔力","格挡时失去魔力上限的 10%"],
  ["Lose 2% of maximum Life on Kill","擊殺時失去2%最大生命","生命在击败敌人时失去 2%"],
  ["Magnitudes of Curses you inflict are zero","你施加的詛咒幅度為零","你造成的诅咒强度为 0"],
  ["Minions Revive (30-50)% slower","召喚物的復甦速度減緩(30-50)%","召唤生物的复活速度减慢 (30-50)%"],
  ["No Physical Damage","無物理傷害","没有物理伤害"],
  ["Parrying applies 10 Stacks of Critical Weakness","招架時施加10層暴擊弱點","招架施加 10 层暴击弱点"],
  ["Physical Damage of Enemies Hitting you is Unlucky","敵人對你造成的物理擊中傷害視為不幸","敌人击中你时造成的物理伤害为不幸"],
  ["Projectile Attacks Chain an additional time","投射物攻擊會額外連鎖一次","投射物攻击额外连锁一次"],
  ["Repeatable Attacks with this Bow Repeat +2 times if no enemies are in your Presence","若你的存在範圍內沒有敵人，以此弓造成的可重複攻擊會重複+2次","若你在场时没有敌人，使用该弓造成的可重复攻击会重复 +2 次"],
  ["Require (2-4) fewer enemies to be Surrounded","視為被包圍的敵人需求數量減少(2-4)個","被包围需要的敌人减少 (2-4) 名"],
  ["Skill Mana Costs Converted to Life Costs","技能魔力消耗轉換為生命消耗","技能的魔力消耗转化为生命消耗"],
  ["Skills have -(2-1) seconds to Cooldown","技能有(-2--1)秒冷卻時間","技能的冷却时间 (-2--1)"],
  ["Spells have +0.1 seconds to Total Cast Time","+0.1秒法術總施法時間","法术的总施放时间 +0.1 秒"],
  ["The next (2-3) Fire Spells you cast after gaining a Fire Infusion are Ancestrally Boosted","你在獲得火焰灌注後接下來的(2-3)次火焰法術會被先祖強化","获得火焰灌注后，你施放的下 (2-3) 个火焰法术会获得先祖加持"],
  ["Trigger skills refund half of Energy spent","觸發技能返還消耗的一半能量","触发技能有 100% 的几率返还消耗能量的一半"],
  ["When you Consume a Charge Trigger Chaotic Surge to gain 2 Chaos Surges","每當你消耗1顆能量球時，會觸發混沌波動，並獲得2混沌波動","当你消耗一个能量球时，触发混沌涌动以获得 2 次混沌涌动"],
  ["When you Reload, triggers Gemini Surge to alternately gain (2-6) Cold Surges or (2-6) Fire Surges","當你裝填時，觸發雙靈波動，交替獲得(2-6)冰冷波動或(2-6)火焰波動","当你装填时，触发双灵涌动交替获得 (2-6) 次冰霜涌动或 (2-6) 次火焰涌动"],
  ["Wind Skills which can be boosted by Elemental Ground Surfaces count as being boosted by Ignited Ground","可被元素地面強化的疾風技能視為受到點燃地面強化","可被元素地面效果加持的风系技能视作被点燃地面加持"],
  ["Wind Skills which can be boosted by Elemental Ground Surfaces count as being boosted by Shocked Ground","可被元素地面強化的疾風技能視為受到感電地面強化","可被元素地面效果加持的风系技能视作被感电地面加持"],
  ["Wind Skills which can be boosted by Elemental Ground Surfaces have (25-50)% chance to count as being boosted by Chilled Ground","可被元素地面強化的疾風技能有 (25-50)% 機率視為受到冰緩地面強化","可被元素地面效果加持的风系技能有 (25-50)% 的几率视作被冰缓地面加持"],
  ["Wind Skills which can be boosted by Elemental Ground Surfaces have (25-50)% chance to count as being boosted by Shocked Ground","可被元素地面強化的疾風技能有 (25-50)% 機率視為受到感電地面強化","可被元素地面效果加持的风系技能有 (25-50)% 的几率视作被感电地面加持"],
  ["You can apply an additional Curse","你可以施加1個額外的詛咒","你能施加一个额外诅咒"],
  ["You can Socket 2 additional copies of each Lineage Support Gem, in different Skills","你可以在不同技能中，額外鑲嵌2個相同的族裔輔助寶石","你可以在不同技能中额外镶嵌 2 颗每种血脉辅助宝石的复制品"],
  ["You cannot be Chilled for 6 seconds after being Chilled","你在被冰緩後，有6秒無法被冰緩","你被冰缓后在接下来 6 秒不能被冰缓"],
  ["You cannot be Frozen for 6 seconds after being Frozen","你在被冰凍後，有6秒無法被冰凍","你被冻结后在接下来 6 秒不能被冻结"],
  ["You cannot be Ignited for 6 seconds after being Ignited","你在被點燃後，有6秒無法被點燃","你被点燃后在接下来 6 秒不能被点燃"],
  ["You cannot be Shocked for 6 seconds after being Shocked","你在被感電後，有6秒無法被感電","被感电后，你有 6 秒免疫感电"],
  ["You count as on Low Life if you reached Low Life in the past 20 seconds","若你在過去20秒內達到貧血狀態，你視為處於貧血狀態","若你在过去 20 秒内曾达到低血，则仍被视为处于低血"],
  ["Your base Energy Shield Recharge Delay is 10 seconds","你的基礎能量護盾充能延遲為10秒","你的基础能量护盾充能延迟为 10 秒"],
  ["Your Minions Gain Unholy Might for 10 seconds when they Revive","當你的召喚物復甦時獲得不潔之力，持續10秒","你的召唤生物复活时，会获得不洁之力，持续 10 秒"],
].map(([en, tw, cn, ...aliases]) => [en, { en, tw, cn, aliases }]));

export function reviewedUniqueTemplate(en) {
  return reviewedTemplates.get(en);
}

export function reviewedUniqueTemplates() {
  return reviewedTemplates.values();
}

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

// Mainland client labels differ from the old simplified Taiwan aliases.
// In particular 坚岩遗产 is Granite, while 坚岩之遗 was Basalt.
const legacyCn = { Basalt: '玄武岩', Diamond: '钻石', Granite: '坚岩', Jade: '青玉', Silver: '白银', Stibnite: '黑锑' };
const legacyNames = new Map(legacies.map(([, en, cn, tw]) => ['Legacy of ' + en, { cn: (legacyCn[en] ?? cn) + '遗产', tw: tw + '之遺' }]));
const legacyReverseNames = new Map();
for (const [, en, cn, tw] of legacies) {
  const canonical = 'Legacy of ' + en;
  legacyReverseNames.set(cn + '之遗', canonical);
  legacyReverseNames.set(legacyNames.get(canonical).cn, canonical);
  legacyReverseNames.set(tw + '之遺', canonical);
}
export function translateLegacyLine(line, lang) {
  return legacyNames.get(line)?.[lang] ?? null;
}
export function reverseLegacyLine(line) {
  return legacyReverseNames.get(String(line ?? '').trim()) ?? null;
}

export function radiusClientLine(name, lang) {
  if (lang === 'tw') return '範圍' + name + '內的天賦可以在沒有連結你的天賦樹下被配置';
  if (lang === 'cn') return name + '范围内的天赋可以在未连结至天赋树的情况下配置';
  return 'Passives in Radius of ' + name + ' can be Allocated\nwithout being connected to your tree';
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

// Keep project labels for older snapshots and search. Each branch also has
// client TW/CN names from the same PoE2DB card, verified against Trade2 IDs.
const affinityRanks = { Lesser: ['次級', '次级'], Moderate: ['中階', '中阶'], Greater: ['高階', '高阶'] };
const affinityNames = new Map(Object.entries({
  Adjuration: ['敕令', '敕令', '懇求', '号令'], Aegis: ['庇護', '庇护', '神盾', '护盾'], Agility: ['敏捷', '敏捷', '敏捷', '灵巧'],
  Alacrity: ['敏銳', '敏锐', '迅捷', '迅捷'], Anemia: ['貧血', '贫血', '貧血', '贫血'], Anima: ['元靈', '元灵', '靈魂', '灵魄'],
  Arcana: ['奧術', '奥术', '奧術', '秘法'], Arctic: ['極寒', '极寒', '極地', '极地'], Assault: ['突襲', '突袭', '突襲', '强袭'],
  Bastion: ['壁壘', '壁垒', '堡壘', '堡垒'], Berserk: ['狂暴', '狂暴', '狂暴', '盛怒'], Bewitchment: ['蠱惑', '蛊惑', '巫幻', '蛊惑'],
  Boast: ['誇耀', '夸耀', '誇耀', '夸耀'], Bond: ['羈絆', '羁绊', '羈絆', '羁绊'], Charged: ['充能', '充能', '充能', '充能'],
  Conduction: ['傳導', '传导', '傳導', '传导'], Crushing: ['碾壓', '碾压', '粉碎', '碾压'], Defiance: ['抗爭', '抗争', '不屈', '抗争'],
  Dispersion: ['彌散', '弥散', '消散', '弥散'], Elusion: ['閃避', '闪避', '閃避', '闪避'], Enhancement: ['強化', '强化', '強化', '强化'],
  Entropy: ['熵變', '熵变', '熵滅', '熵增'], Flow: ['流轉', '流转', '流動', '流转'], Fulmination: ['雷鳴', '雷鸣', '雷鳴', '雷鸣'],
  Gelid: ['凝霜', '凝霜', '冰冷', '冰寒'], Glacial: ['冰川', '冰川', '冰川', '冰川'], Horde: ['群聚', '群聚', '群體', '部族'],
  Hunger: ['飢餓', '饥饿', '飢餓', '饥饿'], Idolatry: ['偶像崇拜', '偶像崇拜', '偶像', '偶像崇拜'], Impact: ['衝擊', '冲击', '衝擊', '冲击'],
  Infernal: ['煉獄', '炼狱', '煉獄', '狱炎'], Influence: ['感召', '感召', '影響', '影响'], Initiative: ['先機', '先机', '先手', '先机'],
  Insulation: ['隔絕', '隔绝', '絕緣', '隔绝'], Lancing: ['穿刺', '穿刺', '貫穿', '突刺'], Leadership: ['統御', '统御', '領導', '统御'],
  Liturgy: ['禮儀', '礼仪', '禮儀', '圣礼'], Marksman: ['神射', '神射', '射手', '神射'], Menace: ['威懾', '威慑', '威脅', '威慑'],
  Molten: ['熔火', '熔火', '熔火', '熔火'], Monument: ['豐碑', '丰碑', '豐碑', '丰碑'], Morale: ['士氣', '士气', '士氣', '士气'],
  Order: ['秩序', '秩序', '秩序', '秩序'], Osteomancy: ['操骨', '操骨', '骨術', '白骨法术'], Principle: ['法則', '法则', '原則', '信条'],
  Reaper: ['收割', '收割', '收割', '收割'], Resilience: ['堅韌', '坚韧', '韌性', '坚韧'], Root: ['根縛', '根缚', '根源', '根须'],
  Ruination: ['毀滅', '毁灭', '毀滅', '毁灭'], Sanguimancy: ['血術', '血术', '血術', '血咒'], Satiety: ['飽足', '饱足', '飽足', '饱足'],
  Scorching: ['灼熱', '灼热', '灼熱', '酷热'], Siege: ['圍攻', '围攻', '攻城', '攻城'], Skulking: ['潛伏', '潜伏', '潛行', '匿踪'],
  Slinger: ['投擲', '投掷', '投擲', '投射'], Static: ['靜電', '静电', '靜電', '静电'], Subdual: ['制伏', '制伏', '制服', '压制'],
  Thirst: ['渴求', '渴求', '渴望', '渴求'], Tumble: ['翻滾', '翻滚', '翻滾', '翻滚'], Vigour: ['振奮', '振奋', '活力', '活力'],
  Virulence: ['劇毒', '剧毒', '劇毒', '毒力'], Viscera: ['臟腑', '脏腑', '內臟', '脏腑'], Vitae: ['生命', '生命', '生命', '生机'],
  Wasting: ['衰耗', '衰耗', '凋零', '耗散'], Welling: ['湧流', '涌流', '湧動', '涌流'],
}));

// Generate aliases only for full options supplied by the active Trade2 mapping.
export function affinityClientLines(line) {
  const match = /^Grants (Lesser|Moderate|Greater) (\w+) Affinity$/.exec(line);
  if (!match) return null;
  const [, rank, branch] = match;
  const names = affinityNames.get(branch);
  if (!names) return null;
  const [tw, cn] = rank === 'Lesser' ? ['低階', '低阶'] : affinityRanks[rank];
  return { tw: '賦予' + tw + names[2] + '親和', cn: '赋予' + cn + names[3] + '亲和' };
}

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
    pattern: /^When you Reload, triggers Gemini Surge to alternately\ngain (\d+) Cold Surges or (\d+) Fire Surges$/,
    tw: ['當你裝填時，觸發雙靈波動，交替', '獲得 $1 冰冷波動或 $2 火焰波動'],
    cn: ['当你装填时，触发双灵涌动，交替', '获得 $1 次冰霜涌动或 $2 次火焰涌动'],
  },
  {
    pattern: /^Life that would be lost by taking Damage is instead Reserved\nuntil you take no Damage to Life for 3 seconds$/,
    tw: ['將承受傷害損失的生命改為保留', '直到你的生命連續 3 秒未受到傷害'],
    cn: ['因承受伤害而损失的生命改为保留', '直到你的生命连续 3 秒未受到伤害'],
  },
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
