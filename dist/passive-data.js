export function passiveText(value) {
  return value?.replace(/\^x[\da-f]{6}|\^\d/gi, '')
    .replace(/\[[^|\]]+\|([^\]]+)\]/g, '$1')
    .replace(/\[([^\]]+)\]/g, '$1')
    .replace(/<[\w-]+>\{([^{}]*)\}/g, '$1')
    .trim();
}

export function treeVersion(tree) {
  return tree?.versionStamp?.treeVersion ?? tree?.specs?.find(spec => spec.active)?.treeVersion;
}

export function nodeDetails(tree, graphNode, id = graphNode?.id, lang = 'tw') {
  graphNode = tree?.nodes?.find(node => node.id === id) ?? graphNode;
  const override = tree?.overrides?.[id];
  const named = [...(tree?.ascendancyNotables ?? []), ...(tree?.keystones ?? [])]
    .find(node => node.nodeId === id);
  const startName = id === tree?.classStart ? (lang === 'en' ? tree?.className : tree?.classNameZh || tree?.className)
    : id === tree?.ascendancyStart ? (lang === 'en' ? tree?.ascendClassName : tree?.ascendClassNameZh || tree?.ascendClassName) : null;
  const stats = override?.stats ?? named?.stats ?? graphNode?.stats ?? override?.statsZh ?? [];
  const translatedByLang = override?.statsByLang?.[lang]
    ?? (override?.stats ? override.statsZh ?? override.stats : named?.statsByLang?.[lang] ?? graphNode?.statsByLang?.[lang]);
  const translated = lang === 'en'
    ? stats
    : (translatedByLang?.length ? translatedByLang : (override?.statsZh ?? named?.statsZh ?? []));
  const pickNodeName = () => {
    if (startName) return startName;
    if (lang === 'en') return override?.name || named?.name || graphNode?.name || startName;
    return override?.names?.[lang] || override?.nameZh || override?.name || named?.names?.[lang] || graphNode?.names?.[lang]
      || named?.nameZh || graphNode?.name || named?.name;
  };
  const isRenamedOverride = Boolean(
    override?.conqueredSocket || (override?.name && graphNode?.name
    && override.name.trim().toLowerCase() !== graphNode.name.trim().toLowerCase()),
  );
  return {
    id,
    treeVersion: treeVersion(tree) ?? graphNode?.treeVersion ?? null,
    name: passiveText(pickNodeName()) || '天赋 ' + id,
    rawName: override?.name || named?.name || graphNode?.name || null,
    names: isRenamedOverride ? (override?.names ?? null) : (override?.names ?? named?.names ?? graphNode?.names ?? null),
    stats: stats.map(passiveText).filter(Boolean),
    translated: translated.map(passiveText),
    weaponMode: Number(tree?.weaponSetState?.nodeModes?.[id]) || 0,
    isQuestReward: Boolean(graphNode?.isQuestReward),
    ascendancy: Boolean(graphNode?.ascendancy || tree?.ascendancyNotables?.some(node => node.nodeId === id)),
    isRenamedOverride,
    jewelNodeId: Number(override?.conqueredSocket ?? override?.jewelNodeId) || null,
    originalName: override?.conqueredSocket ? (graphNode?.names?.[lang] || override.originalName || graphNode?.name) : null,
    dbUrls: isRenamedOverride ? (override?.dbUrls ?? null) : (override?.dbUrls ?? named?.dbUrls ?? graphNode?.dbUrls ?? null),
    poe2dbSlug: isRenamedOverride ? (override?.poe2dbSlug ?? null) : (override?.poe2dbSlug ?? named?.poe2dbSlug ?? graphNode?.poe2dbSlug ?? null),
    tradeOptionIds: isRenamedOverride ? (override?.tradeOptionIds ?? null) : (override?.tradeOptionIds ?? named?.tradeOptionIds ?? graphNode?.tradeOptionIds ?? null),
    isKeystone: Boolean(graphNode?.isKeystone),
  };
}

const numberPattern = /(?<![\w.])[+-]?\d+(?:\.\d+)?%?(?![\w.])/g;
const additive = /\b(?:increased|reduced|chance to|to maximum|faster|slower)\b|^[+-]\d|^Gain additional\b/i;
const complex = /\b(?:more|less|at most|at least|up to|instead|doubled|tripled|maximum of|(?:passives|passive skills) in (?:(?:its|the) )?radius)\b/i;
const textGroups = ['异常状态', '升华天赋', '属性', '伤害', '防御', '速度与暴击', '召唤生物', '功能与其他'];
const attributeOrder = new Map([['to strength', 0], ['to dexterity', 1], ['to intelligence', 2]]);
const translations = new Map(Object.entries({
  'to strength': '力量', 'to dexterity': '敏捷', 'to intelligence': '智慧',
  'to maximum life': '最大生命', 'to maximum mana': '最大魔力',
  'to maximum energy shield': '最大能量护盾',
  'increased maximum energy shield': '最大能量护盾提高',
  'increased maximum life': '最大生命提高', 'increased maximum mana': '最大魔力提高',
  'increased damage': '伤害提高', 'increased spell damage': '法术伤害提高',
  'increased fire damage': '火焰伤害提高', 'increased cold damage': '冰冷伤害提高',
  'increased lightning damage': '闪电伤害提高', 'increased chaos damage': '混沌伤害提高',
  'increased attack speed': '攻击速度提高', 'increased cast speed': '施法速度提高',
  'increased attack and cast speed': '攻击与施法速度提高', 'increased movement speed': '移动速度提高',
  'increased armour': '护甲提高', 'increased evasion rating': '闪避值提高',
  'increased light radius': '光照范围提高',
  'gain additional ailment threshold equal to of maximum energy shield': '额外异常状态阈值（基于最大能量护盾）',
  'gain additional stun threshold equal to of maximum energy shield': '额外晕眩阈值（基于最大能量护盾）',
  'increased energy shield from equipped helmet': '已装备头盔提供的能量护盾提高',
  'increased mana cost efficiency of command skills': '指令技能的魔力消耗效率提高',
  'of damage taken bypasses energy shield': '承受的伤害绕过能量护盾',
  'minions deal increased damage': '召唤生物伤害提高',
  'minions have increased maximum life': '召唤生物最大生命提高',
  'minions have increased attack and cast speed': '召唤生物攻击与施法速度提高',
  'minions have increased cooldown recovery rate': '召唤生物冷却回复速度提高',
  'minions have increased cooldown recovery rate for command skills': '召唤生物的指令技能冷却回复速度提高',
  'minions deal increased damage with command skills': '召唤生物的指令技能伤害提高',
  "minions deal increased damage if you've hit recently": '近期击中后，召唤生物伤害提高',
  'minions deal increased damage with command skills for each different type of persistent minion in your presence': '每种存在范围内的持续召唤生物提高指令技能伤害',
  'minions gain of physical damage as chaos damage': '召唤生物获得额外混沌伤害（基于物理伤害）',
  'minions have to chaos resistance': '召唤生物混沌抗性',
  'minions revive faster': '召唤生物复苏速度提高',
  'temporary minion skills have to limit of minions summoned': '临时召唤生物数量上限',
  'increased minion duration': '召唤生物持续时间提高',
  'minions have increased area of effect': '召唤生物效果范围提高',
  'minions have increased critical hit chance': '召唤生物暴击率提高',
  'minions have increased critical damage bonus': '召唤生物暴击伤害加成提高',
  'increased reservation efficiency of minion skills': '召唤生物技能保留效率提高',
  'increased effect of puppet master': 'Puppet Master 效果提高',
  'increased duration of each puppet master stack': 'Puppet Master 每层持续时间提高',
  'maximum stacks of puppet master': 'Puppet Master 层数上限',
  'surpassing chance to gain a puppet master stack whenever you use a command skill': '使用指令技能时获得 Puppet Master 层数的超越几率',
}));
const textTranslations = new Map([
  ['Grants Skill: Kelari, the Tainted Sands', '获得技能：凯拉里，污秽沙暴'],
  ["Grants Skill: Kelari's Deception", '获得技能：凯拉里之诡计'],
]);

function effectGroup(text) {
  if (/\bminions?\b/i.test(text)) return '召唤生物';
  if (/\b(?:ailments?|shock|freeze|chill|ignite|ignited|bleed|bleeding|poison|flammability|electrocute)\b/i.test(text)) return '异常状态';
  if (/\b(?:strength|dexterity|intelligence|attributes)\b/i.test(text)) return '属性';
  if (/\b(?:life|mana|spirit|shield|armou?r|evasion|resistances?|threshold|block|deflection|recovery|regeneration)\b/i.test(text)) return '防御';
  if (/\b(?:damage|penetrat|exposure)\b/i.test(text)) return '伤害';
  if (/\b(?:speed|critical|attack|cast|cooldown)\b/i.test(text)) return '速度与暴击';
  return '功能与其他';
}

function labelFromTranslated(translated) {
  if (!translated) return '';
  return translated
    .replace(/[+-]?\d+(?:\.\d+)?%?/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[：:·\s]+|[：:·\s]+$/g, '')
    .replace(/^[點点]\s*(?=(?:力量|敏捷|智慧|全屬性|全属性))/, '')
    .trim();
}

function effectLine(text, translated, mode, lang = 'tw', ascendancy = false) {
  const numbers = [...text.matchAll(numberPattern)];
  const group = ascendancy ? '升华天赋' : effectGroup(text);
  const scope = mode === 1 ? ' · 武器组 1' : mode === 2 ? ' · 武器组 2' : '';
  const sourceScope = ascendancy ? 'ascendancy' : `mode-${mode}`;
  const hasLocalized = lang !== 'en' && translated && translated !== text;
  if (numbers.length !== 1 || /[<>=]|(?:every|per) \d/i.test(text) || !/[%+-]/.test(numbers[0][0])) {
    const shownText = lang === 'en' ? text : (translated || textTranslations.get(text) || text);
    return { key: 'text:' + text.toLowerCase() + ':' + sourceScope, name: shownText + scope, group, kind: 'text', weaponMode: mode, ascendancy };
  }
  const [{ 0: token, index }] = numbers;
  const unit = token.endsWith('%') ? '%' : '';
  const tail = text.slice(index + token.length);
  const isReduction = /^\s+(?:reduced|slower)\b/i.test(tail);
  const kind = (additive.test(text) || /^[+-]/.test(token)) && !complex.test(text) ? 'sum' : 'list';
  const value = Number(token.replace('%', '')) * (kind === 'sum' && isReduction ? -1 : 1);
  const prefix = text.slice(0, index).trim();
  const normalize = value => kind === 'sum' && isReduction ? value.replace(/\breduced\b/i, 'increased').replace(/\bslower\b/i, 'faster') : value;
  const description = normalize([prefix, tail.trim()].filter(Boolean).join(' '));
  const normalized = description.toLowerCase();
  let displayName;
  if (lang === 'en') {
    displayName = prefix ? normalize(prefix + ' … ' + tail.trim()).trimEnd() : description;
  } else if (hasLocalized) {
    displayName = labelFromTranslated(translated) || translated;
  } else {
    displayName = translations.get(normalized) ?? (prefix ? normalize(prefix + ' … ' + tail.trim()).trimEnd() : description);
  }
  return {
    key: [kind, unit, normalized, sourceScope].join(':'),
    name: displayName + scope,
    group, kind, unit, value, weaponMode: mode, ascendancy, priority: attributeOrder.get(normalized),
  };
}

export function allocatedPassiveIds(tree) {
  return [...new Set([...(tree?.allocatedNodes ?? []), ...Object.keys(tree?.weaponSetState?.nodeModes ?? {})]
    .map(Number).filter(Number.isFinite))];
}

export function collectTreeNodes(tree, lang = 'tw') {
  const byId = new Map((tree?.nodes ?? []).map(node => [node.id, node]));
  return new Map(allocatedPassiveIds(tree).map(id => [id, nodeDetails(tree, byId.get(id), id, lang)]));
}

export function passivePointCounts(tree, nodes = collectTreeNodes(tree)) {
  const counts = { common: 0, weapon1: 0, weapon2: 0, ascendancy: 0 };
  for (const node of nodes.values()) {
    if (node.isQuestReward || node.id === tree?.classStart || node.id === tree?.ascendancyStart) continue;
    if (node.ascendancy) counts.ascendancy++;
    else if (node.weaponMode === 1) counts.weapon1++;
    else if (node.weaponMode === 2) counts.weapon2++;
    else counts.common++;
  }
  return {
    common: tree?.points?.used ?? counts.common,
    weapon1: tree?.points?.weaponSets?.[0]?.used ?? tree?.weaponSetState?.weaponSet1Used ?? counts.weapon1,
    weapon2: tree?.points?.weaponSets?.[1]?.used ?? tree?.weaponSetState?.weaponSet2Used ?? counts.weapon2,
    ascendancy: tree?.points?.ascUsed ?? tree?.points?.ascendancyUsed ?? counts.ascendancy,
  };
}

function sameBenefit(node, other) {
  if (!other || node.weaponMode !== other.weaponMode || node.ascendancy !== other.ascendancy || node.stats.length !== other.stats.length) return false;
  const otherStats = [...other.stats].sort();
  return [...node.stats].sort().every((line, index) => line === otherStats[index]);
}

export function passiveBenefitRows(current, reference, { differences = false, comparable = true, lang = 'tw' } = {}) {
  const rows = new Map();
  const sides = [current, reference];
  for (const [side, nodes] of sides.entries()) {
    for (const node of nodes.values()) {
      if (differences && comparable && sameBenefit(node, sides[1 - side].get(node.id))) continue;
      for (const [index, text] of node.stats.entries()) {
        const translated = node.translated[index];
        const effect = effectLine(text, translated, node.weaponMode, lang, node.ascendancy);
        if (!rows.has(effect.key)) rows.set(effect.key, { ...effect, sources: [[], []] });
        rows.get(effect.key).sources[side].push({ node, text: (lang === 'en' ? text : (translated || text)), value: effect.value });
      }
    }
  }
  return [...rows.values()].sort((a, b) =>
    textGroups.indexOf(a.group) - textGroups.indexOf(b.group) ||
    (a.priority ?? attributeOrder.size) - (b.priority ?? attributeOrder.size) ||
    a.name.localeCompare(b.name, lang === 'tw' ? 'zh-TW' : lang === 'cn' ? 'zh-CN' : 'en'));
}

const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3 });
const signedNumber = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3, signDisplay: 'exceptZero' });

export function benefitDisplay(row) {
  const { kind, unit = '', sources } = row;
  if (kind === 'sum') {
    const totals = sources.map(entries => entries.reduce((sum, source) => sum + source.value, 0));
    const difference = signedNumber.format(totals[0] - totals[1]);
    return { sides: totals.map(value => number.format(value) + unit), delta: difference + unit, equal: difference === '0' };
  }
  if (kind === 'list') {
    const entries = sources.map(group => group.map(source => source.value).sort((a, b) => a - b).map(value => number.format(value) + unit));
    const equal = String(entries[0]) === String(entries[1]);
    return { sides: entries.map(values => values.length ? values.join(' · ') : '—'), delta: equal ? '＝' : '≠', equal };
  }
  const equal = Boolean(sources[0].length) === Boolean(sources[1].length);
  return {
    sides: sources.map(entries => entries.length ? '有' : '—'),
    delta: equal ? '＝' : '≠',
    equal,
  };
}
