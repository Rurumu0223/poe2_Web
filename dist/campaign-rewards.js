export const CAMPAIGN_VERSION = '1.0';

// The Chinese 1.0 campaign guide is current for Acts 5–6. The English overview
// and PoB 0.25.0 still include the previous interludes.
export const campaignChapters = [
  { act: 1, rewards: [
    { id: 'beira', name: '腐败兽群的贝拉', area: '克里费尔', task: '击败贝拉并使用冬狼之首。', effect: '+10% 冰冷抗性', stat: 'cold', amount: 10, config: 'questAct 1ClearfellBeira' },
    { id: 'crowbell', name: '悬铃巨鸦', area: '猎场', task: '击败悬铃巨鸦并使用专精之书。', stat: 'points', amount: 2 },
    { id: 'king-in-the-mists', name: '迷雾之王', area: '茂棘深林', task: '击败迷雾之王并使用颅骨奖励。', effect: '+30 精魂', stat: 'spirit', amount: 30, config: 'questAct 1FreythornKing In The Mists' },
    { id: 'unas-lute', name: '丢失的鲁特琴', area: '欧甘农地', task: '找到鲁特琴交给乌娜，再使用专精之书。', stat: 'points', amount: 2 },
    { id: 'candlemass', name: '烛火雕像', area: '欧甘庄园', task: '击败烛火雕像并使用烛火精华。', effect: '+20 最大生命', config: 'questAct 1Ogham ManorCandlemass' },
  ] },
  { act: 2, rewards: [
    { id: 'kabala', name: '狂蟒女王卡芭菈', area: '克斯', task: '击败卡芭菈并使用专精之书。', stat: 'points', amount: 2 },
    { id: 'ancient-vows', name: '远古誓言', area: '巨人之谷', task: '把卡芭菈和烈日部族遗物放入祭坛并选择奖励。', effect: '+1 护符栏位，另选充能获取或效果持续时间', config: 'questAct 2Valley of the TitansMedallion', choices: [
      { id: 'charges', label: '护符充能获取提高 30%', configValue: '30% increased Charm Charges Gained\n+1 Charm Slot' },
      { id: 'duration', label: '护符效果持续时间延长 30%', configValue: '30% increased Charm Effect Duration\n+1 Charm Slot' },
    ] },
    { id: 'final-letter', name: '传统的重负', area: '德莎尔', task: '把最后的书信交给岑柏琳，再使用专精之书。', stat: 'points', amount: 2 },
    { id: 'garukhan', name: '卡洛翰的姐妹', area: '德莎尔的高塔', task: '与姐妹祭坛互动。', effect: '+10% 闪电抗性', stat: 'lightning', amount: 10, config: 'questAct 2Spires of DesharSisters of Garukhan Shrine' },
  ] },
  { act: 3, rewards: [
    { id: 'silverfist', name: '威猛银拳', area: '丛林废墟', task: '击败威猛银拳并使用专精之书。', stat: 'points', amount: 2 },
    { id: 'ignagduk', name: '沼泽老妪伊格纳杜克', area: '阿扎卡泥沼', task: '击败伊格纳杜克并使用颅骨奖励。', effect: '+30 精魂', stat: 'spirit', amount: 30, config: 'questAct 3Azak BogIgnagduk' },
    { id: 'venom', name: '蠕动与逝去', area: '蛇毒地窟', task: '把骸蛇毒液交给塞尔维，选择并使用饮剂。', effect: '三种永久饮剂任选一项', config: 'questAct 3Venom CryptsVenom Draught', choices: [
      { id: 'stone', label: '晕眩门槛提高 25%', configValue: '25% increased Stun Threshold' },
      { id: 'veil', label: '元素异常门槛提高 30%', configValue: '30% increased Elemental Ailment Threshold' },
      { id: 'clarity', label: '魔力回复速度提高 25%', configValue: '25% increased Mana Regeneration Rate' },
    ] },
    { id: 'blackjaw', name: '遗世的黑颚', area: '佳华尼的机械迷城', task: '击败黑颚并使用烈焰之核。', effect: '+10% 火焰抗性', stat: 'fire', amount: 10, config: "questAct 3Jiquani's MachinariumBlackjaw" },
    { id: 'sacrificial-heart', name: '奉献之核', area: '阿戈拉特', task: '拾取奉献之核，在祭坛完成献祭。', stat: 'points', amount: 2 },
  ] },
  { act: 4, rewards: [
    { id: 'sulphite', name: '盲眼凶兽', area: '亲眷岛', task: '击败盲眼凶兽，领取并饮用亚硫酸药剂。', effect: '+10% 闪电抗性', stat: 'lightning', amount: 10 },
    { id: 'silent-hall', name: '沉默之厅', area: '辛格拉之眼', task: '在辛格拉之眼完成试炼，进入沉默之厅互动。', effect: '最大魔力提高 5%', config: 'questAct 4Eye of HinekoraSilent Hall' },
    { id: 'yama', name: '白之雅玛', area: '亡者之境', task: '击败白之雅玛并使用掉落的专精之书。', stat: 'points', amount: 2 },
    { id: 'tawhoa', name: '塔赫亚的考验', area: '亡者之境', task: '完成考验，选择并使用文身。', effect: '+5 敏捷或 +5% 闪电抗性', config: "questAct 4Halls Of The DeadTawhoa's Test", choices: [
      { id: 'dexterity', label: '+5 敏捷', configValue: '+5 to Dexterity' },
      { id: 'lightning', label: '+5% 闪电抗性', stat: 'lightning', amount: 5, configValue: '+5% to Lightning Resistance' },
    ] },
    { id: 'tasalio', name: '塔萨里奥的考验', area: '亡者之境', task: '完成考验，选择并使用文身。', effect: '+5 智慧或 +5% 冰冷抗性', config: "questAct 4Halls Of The DeadTasalio's Test", choices: [
      { id: 'intelligence', label: '+5 智慧', configValue: '+5 to Intelligence' },
      { id: 'cold', label: '+5% 冰冷抗性', stat: 'cold', amount: 5, configValue: '+5% to Cold Resistance' },
    ] },
    { id: 'ngamahu', name: '努葛玛呼的考验', area: '亡者之境', task: '完成考验，选择并使用文身。', effect: '+5 力量或 +5% 火焰抗性', config: "questAct 4Halls Of The DeadNgamahu's Test", choices: [
      { id: 'strength', label: '+5 力量', configValue: '+5 to Strength' },
      { id: 'fire', label: '+5% 火焰抗性', stat: 'fire', amount: 5, configValue: '+5% to Fire Resistance' },
    ] },
    { id: 'hinekora', name: '命运试炼', area: '命运试炼', task: '完成试炼，向娜瓦莉领取并使用辛格拉的文身。', stat: 'points', amount: 2 },
    { id: 'justice', name: '正义女神', area: '废弃监牢', task: '与正义女神互动，选择一项药剂永久奖励。', effect: '药剂生命或魔力恢复提高 30%', config: 'questAct 4Abandoned PrisonGoddess of Justice', choices: [
      { id: 'life', label: '药剂生命恢复提高 30%', configValue: '30% increased Life Recovery from Flasks' },
      { id: 'mana', label: '药剂魔力恢复提高 30%', configValue: '30% increased Mana Recovery from Flasks' },
    ] },
    { id: 'tribal-medicine', name: '部落医术', area: '瓦卡帕努岛', task: '击败巨白鲨，完成部落医术并选择一项训诫。', effect: '两项永久防御奖励任选一项', config: 'questAct 4Eye of HinekoraTribal Medicine', choices: [
      { id: 'global', label: '全局护甲、闪避与能量护盾提高 30%', configValue: '30% increased Global Armour, Evasion and Energy Shield' },
      { id: 'mixed', label: '15% 护甲套用至元素伤害、12% 闪避转为偏斜值、能量护盾提前 12% 开始充能', configValue: '+15% of Armour also applies to Elemental Damage\nGain Deflection Rating equal to 12% of Evasion Rating\n12% faster start of Energy Shield Recharge' },
    ] },
  ] },
  { act: 5, rewards: [
    { id: 'waterwheel', name: '恢复供水', area: '储水区', task: '清除储水区水车附近的堵塞，取得并饮用神秘小瓶。', effect: '最大生命提高 5%' },
    { id: 'veronica', name: '亲爱的薇若妮卡', area: '大竞技场', task: '击败独眼巨人，找回薇若妮卡交任务并使用专精之书。', stat: 'points', amount: 2 },
    { id: 'gemcrust-skull', name: '枯萎菌潮', area: '菌潮地穴', task: '击败菌潮憎恶并使用宝石外壳徽记。', effect: '+40 精魂', stat: 'spirit', amount: 40 },
    { id: 'pleasure-and-pain', name: '欢愉与痛楚', area: '极乐之巢', task: '在血肉剧场击败作秀大师并使用专精之书。', stat: 'points', amount: 2 },
  ] },
  { act: 6, rewards: [
    { id: 'oriana', name: '破碎之人奥莉安娜', area: '奥莉安娜之梦', task: '击败奥莉安娜并使用专精之书。', stat: 'points', amount: 2 },
    { id: 'the-beast', name: '邪兽', area: '梦魇枢纽', task: '击败邪兽，向多里亚尼领取并使用专精之书。', stat: 'points', amount: 2 },
  ] },
];

const rewards = new Map(campaignChapters.flatMap(chapter => chapter.rewards.map(reward => [reward.id, reward])));
const emptyTotals = () => ({ points: 0, spirit: 0, fire: 0, cold: 0, lightning: 0 });

export function validCampaignCheck(id, state) {
  const reward = rewards.get(id);
  return Boolean(reward && (state === '' || state === 'claimed' || state === 'missing'
    || reward.choices?.some(choice => choice.id === state)));
}

export function campaignTotals(checks = {}) {
  const maximum = emptyTotals();
  const confirmed = emptyTotals();
  const checked = emptyTotals();
  const optional = emptyTotals();
  let claimed = 0;
  let missing = 0;
  let confirmedResistances = 0;
  let fixedResistances = 0;
  for (const reward of rewards.values()) {
    const state = checks[reward.id];
    const choice = reward.choices?.find(option => option.id === state);
    const fixedResistance = ['fire', 'cold', 'lightning'].includes(reward.stat);
    if (reward.stat) maximum[reward.stat] += reward.amount;
    if (fixedResistance) fixedResistances++;
    if (state === 'missing') missing++;
    if (reward.stat && (state === 'missing' || state === 'claimed')) checked[reward.stat]++;
    if (state !== 'claimed' && !choice) continue;
    claimed++;
    if (reward.stat) confirmed[reward.stat] += reward.amount;
    if (choice?.stat) optional[choice.stat] += choice.amount;
    if (fixedResistance) confirmedResistances++;
  }
  return { maximum, confirmed, checked, optional, confirmedResistances, fixedResistances, claimed, missing,
    unknown: rewards.size - claimed - missing };
}

export function campaignConfigHints(treeVersion, inputs) {
  if (!/^1_0(?:_|$)/.test(treeVersion ?? '') || !inputs) return {};
  const modeled = {};
  for (const reward of rewards.values()) {
    if (!reward.config || !Object.hasOwn(inputs, reward.config)) continue;
    const value = inputs[reward.config];
    if (typeof value === 'boolean') modeled[reward.id] = value ? 'on' : 'off';
  }
  return modeled;
}

function normalizeConfigChoice(value) {
  return value.split(/\r?\n/).map(line => line.trim().toLowerCase()).join('\n');
}

export function campaignConfigChecks(treeVersion, inputs) {
  if (!/^1_0(?:_|$)/.test(treeVersion ?? '') || !inputs) return {};
  const checks = {};
  for (const reward of rewards.values()) {
    if (!reward.config || !Object.hasOwn(inputs, reward.config)) continue;
    const value = inputs[reward.config];
    if (!reward.choices && typeof value === 'boolean') {
      checks[reward.id] = value ? 'claimed' : 'missing';
    } else if (reward.choices && typeof value === 'string') {
      const normalized = normalizeConfigChoice(value);
      const choice = reward.choices.find(option => normalizeConfigChoice(option.configValue) === normalized);
      if (choice) checks[reward.id] = choice.id;
      else if (normalized === 'none') checks[reward.id] = 'missing';
    }
  }
  return checks;
}

export function assessCampaignRewards(treeVersion, inputs) {
  const checks = campaignConfigChecks(treeVersion, inputs);
  const unavailable = {};
  for (const reward of rewards.values()) {
    if (Object.hasOwn(checks, reward.id)) continue;
    let reason;
    if (!/^1_0(?:_|$)/.test(treeVersion ?? '')) reason = 'unsupported-tree';
    else if (!inputs) reason = 'config-unavailable';
    else if (!reward.config) reason = 'not-modeled';
    else if (!Object.hasOwn(inputs, reward.config)) reason = 'not-exported';
    else reason = 'unknown-value';
    unavailable[reward.id] = reason;
  }
  return { version: CAMPAIGN_VERSION, treeVersion: treeVersion ?? null, checks, unavailable };
}
