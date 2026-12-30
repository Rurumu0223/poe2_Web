const tierPattern = /\s+(I|II|III|IV|V)$/;
const normal = value => (value ?? '').trim().toLowerCase();
const nameOf = (gem, lang = 'tw') => gem?.names?.[lang] || gem?.nameZh || gem?.name || gem?.nameSpec || '未识别宝石';
const variantOf = gem => gem.gemId || gem.skillId || gem.nameSpec || gem.name;
const familyOf = gem => normal((gem.name || gem.nameSpec || gem.nameZh || '').replace(tierPattern, ''));
const tierOf = gem => gem.supportTier ?? (gem.name || gem.nameSpec || '').match(tierPattern)?.[1];

export function gemIconNames(gem, fallback) {
  const name = gem.nameSpec || gem.name || fallback;
  if (gem.skillId === 'SummonSpectrePlayer') return ['Bind Spectre', name];
  return [name, name?.replace(tierPattern, '')];
}

export function alignGems(current, reference, keyOf, score = () => 0) {
  const matched = [];
  const unmatched = [];
  const remaining = new Set(reference.keys());
  for (const left of current) {
    let best;
    let bestScore = -Infinity;
    const key = keyOf(left);
    for (const index of remaining) {
      if (!key || keyOf(reference[index]) !== key) continue;
      const value = score(left, reference[index]);
      if (value > bestScore) {
        best = index;
        bestScore = value;
      }
    }
    if (best === undefined) unmatched.push([left, null]);
    else {
      matched.push([left, reference[best]]);
      remaining.delete(best);
    }
  }
  return [...matched, ...unmatched, ...[...remaining].map(index => [null, reference[index]])];
}

function weaponSets(binding, group, gem) {
  if (binding) {
    return [binding.set1 && (binding.forcedBoth || gem.enableGlobal1 !== false),
      binding.set2 && (binding.forcedBoth || gem.enableGlobal2 !== false)];
  }
  if (group.source && /^Weapon \d Swap$/.test(group.slot ?? '')) return [false, true];
  if (group.source && /^Weapon \d$/.test(group.slot ?? '')) return [true, false];
  if (typeof gem.enableGlobal1 === 'boolean' && typeof gem.enableGlobal2 === 'boolean') {
    return [gem.enableGlobal1, gem.enableGlobal2];
  }
  return null;
}

function weaponLabel(sets) {
  if (!sets) return '未知';
  if (sets[0] && sets[1]) return '武器组 I / II';
  if (sets[0]) return '武器组 I';
  if (sets[1]) return '武器组 II';
  return '未启用';
}

function weaponTone(sets) {
  if (sets?.[0] && sets[1]) return 'both';
  if (sets?.[0]) return '1';
  if (sets?.[1]) return '2';
  return '';
}

export function groupActiveGems(group, binding) {
  const bySignature = new Map();
  const byGem = new Map();
  for (const gem of group.gems ?? []) {
    if (gem.support) continue;
    const sets = weaponSets(binding, group, gem);
    const id = variantOf(gem);
    const signature = id ? JSON.stringify([
      id, gem.skillId, gem.nameSpec, gem.level, gem.quality, gem.effectiveLevel, gem.effectiveQuality,
      gem.reqLevel, gem.corrupted, gem.corruptionLevel, gem.enabled, gem.fromItem, gem.fromNode, sets,
    ]) : gem;
    const existing = bySignature.get(signature);
    if (existing) existing.copies++;
    else {
      const entry = { sets, copies: 1 };
      bySignature.set(signature, entry);
      byGem.set(gem, entry);
    }
  }
  return byGem;
}

export function groupWeaponPresentation(group, binding) {
  const activeGem = group.gems?.find(gem => !gem.support);
  const sets = weaponSets(binding, group, activeGem ?? {});
  return { label: weaponLabel(sets), tone: weaponTone(sets) };
}

function originOf(data, group, gem) {
  if (!group.source && !gem.fromItem && !gem.fromNode) return '技能宝石';
  const slot = data.equipment?.slots?.find(entry => entry.name === group.slot);
  const item = data.equipment?.items?.find(entry => entry.id === slot?.selItemId);
  const slotLabel = {
    'Weapon 1': '主手', 'Weapon 2': '副手', 'Weapon 1 Swap': '主手', 'Weapon 2 Swap': '副手',
  }[group.slot] ?? slot?.labelZh;
  if (!gem.fromNode && (gem.fromItem || group.slot)) {
    const name = item?.nameZh ?? group.sourceName;
    return [slotLabel, name].filter(Boolean).join(' · ') || '装备授予';
  }
  const node = data.tree?.ascendancyNotables?.find(item => item.name === group.sourceName);
  return node?.nameZh || group.sourceName || '天赋授予';
}

function activeSkills(data) {
  const skills = data?.skills;
  if (!skills) return [];
  const bindings = new Map((skills.skillWeaponSets ?? []).map(binding => [binding.index, binding]));
  const details = new Map((skills.activeSkillDetails ?? []).map(detail => [detail.groupIndex + '/' + detail.gemIndex, detail]));
  return (skills.groups ?? []).flatMap(group => {
    const supports = (group.gems ?? []).filter(gem => gem.support);
    return [...groupActiveGems(group, bindings.get(group.index))].filter(([gem]) => variantOf(gem)).map(([gem, { sets, copies }]) => {
      const names = [gem.name, gem.nameSpec].filter(Boolean);
      const native = group.supportBindings?.find(entry => entry.index === group.mainActiveSkill && names.includes(entry.names[0]))
        ?? group.supportBindings?.find(entry => names.includes(entry.names[0]));
      return {
        gem, sets, copies, origin: originOf(data, group, gem), enabled: group.enabled !== false && gem.enabled !== false,
        detail: details.get(group.index + '/' + gem.index),
        supports: supports.map(support => ({
          ...support,
          applied: native ? [support.name, support.nameSpec].some(name => native.names.includes(name)) : undefined,
          weaponSets: sets?.map((enabled, i) => enabled && (i === 0 ? support.enableGlobal1 : support.enableGlobal2) !== false),
        })),
      };
    });
  });
}

function sameSets(a, b) {
  return String(a) === String(b);
}

export function skillPairs(current, reference) {
  return alignGems(activeSkills(current), activeSkills(reference), row => row.gem.skillId || variantOf(row.gem),
    (a, b) => Number(sameSets(a.sets, b.sets)) * 2 + Number(a.origin === b.origin));
}

export function supportPairs(current, reference) {
  const exact = alignGems(current, reference, variantOf);
  return [
    ...exact.filter(([a, b]) => a && b),
    ...alignGems(exact.filter(([, b]) => !b).map(([a]) => a), exact.filter(([a]) => !a).map(([, b]) => b), familyOf),
  ];
}

const statLabels = {
  'support command skill damage +% final': ['指令技能伤害', '% 更多'],
  'minion command skill cooldown speed +%': ['指令技能冷却恢复速度', '% 提高'],
  'support brutality physical damage +% final': ['物理伤害', '% 更多'],
  'support more duration skill effect duration +% final': ['技能效果持续时间', '% 更多'],
  'support last gasp duration ms': ['继续战斗时间', ' 毫秒'],
  'support varied troops damage +% final per different persistent ominion': ['每种不同的持续性召唤生物提供的伤害', '% 更多'],
  'marked target % physical damage taken as armour break': ['标记目标受到的物理伤害转为破甲的比例', '%'],
  'hits ignore enemy monster physical damage reduction % chance': ['击中无视敌人物理减伤的几率', '%'],
  number_of_chains: ['连锁次数', ''],
  orb_of_storms_maximum_number_of_hits: ['风暴漩涡最大击中次数', ''],
  'active_skill_minion_life_+%_final': ['召唤生物生命', '% 更多'],
  base_skill_effect_duration: ['技能效果持续时间', ' 毫秒'],
};

function effectValues(gem, lang = 'tw') {
  return (gem?.supportStats ?? []).map((line, index) => {
    const pre = gem?.supportEffects?.[index];
    if (pre) {
      const label = pre.labelByLang?.[lang] ?? pre.labelByLang?.tw ?? pre.key;
      const text = pre.textByLang?.[lang] ?? pre.textByLang?.tw ?? line;
      return {
        key: pre.key,
        label,
        value: pre.displayValue,
        numeric: pre.numeric,
        unit: pre.unit,
        fullText: text,
      };
    }
    const match = line.match(/^(.*):\s*(.+)$/);
    const key = match?.[1] ?? line;
    const translated = statLabels[key];
    const numeric = /^[+-]?\d+(?:\.\d+)?$/.test(match?.[2] ?? '') ? Number(match[2]) : undefined;
    const unit = /%/.test(key) ? '%' : /\bms\b/.test(key) ? ' 毫秒' : '';
    if (!translated && /^(?:support [a-z ]+ )?lightning damage \+%(?: final)?$/i.test(key)) {
      return { key, label: '闪电伤害', value: (match?.[2] ?? '') + (/\+% final/.test(key) ? '% 更多' : '% 提高'), numeric, unit };
    }
    return { key, label: translated?.[0] ?? key, value: (match?.[2] ?? '') + (translated?.[1] ?? unit), numeric, unit };
  });
}

const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
const signedNumber = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
function shown(value, unit = '') {
  return Number.isFinite(value) ? number.format(value) + unit : '—';
}

function difference(left, right, unit = '') {
  if (!Number.isFinite(left) || !Number.isFinite(right)) return '—';
  return signedNumber.format(left - right) + (unit === '%' ? ' 点' : unit);
}

function modifierDifference(left, right, unit) {
  const delta = difference(left, right, unit);
  return delta === '—' ? '≠' : delta;
}

function corruption(gem) {
  if (!gem) return '—';
  if (gem.fromItem || gem.fromNode || /SkillGemAscendancy/.test(gem.gemId ?? '')) return '—';
  if (gem.corrupted === false) return '未腐化';
  if (gem.corrupted !== true) return '未知';
  const change = gem.corruptionLevel;
  return '已腐化' + (change ? '（等级 ' + (change > 0 ? '+' : '') + change + '）' : '');
}

const baseFields = [
  ['魔力消耗', 'manaCost'], ['精魂保留', 'spiritReservation'], ['施法时间', 'castTime', ' 秒'],
  ['基础暴击率', 'critChance', '%'], ['冷却时间', 'cooldown', ' 秒'], ['基础伤害倍率', 'baseMultiplier', '×'],
];

function detailRows(current, reference) {
  const a = current?.gem;
  const b = reference?.gem;
  const rows = [];
  const add = (label, left, right, delta = '—') => rows.push([label, left, right, delta]);
  for (const [label, key, unit] of [['等级', 'level'], ['品质', 'quality', '%']]) {
    add(label, shown(a?.[key], unit), shown(b?.[key], unit), difference(a?.[key], b?.[key], unit));
  }
  for (const [label, effective, base, unit] of [
    ['生效等级', 'effectiveLevel', 'level'], ['生效品质', 'effectiveQuality', 'quality', '%'],
  ]) {
    if ([a, b].some(gem => Number.isFinite(gem?.[effective]) && gem[effective] !== gem[base])) {
      add(label, shown(a?.[effective], unit), shown(b?.[effective], unit), difference(a?.[effective], b?.[effective], unit));
    }
  }
  if ([a,b].some(gem => gem && corruption(gem) !== '—')) add('腐化', corruption(a), corruption(b));
  add('武器组', current ? weaponLabel(current.sets) : '—', reference ? weaponLabel(reference.sets) : '—');
  if ([current, reference].some(item => item?.enabled === false)) add('启用状态',
    current ? (current.enabled ? '启用' : '停用') : '—', reference ? (reference.enabled ? '启用' : '停用') : '—');
  for (const [label, key, unit] of baseFields) {
    const left = current?.detail?.[key], right = reference?.detail?.[key];
    if (Number.isFinite(left) || Number.isFinite(right)) add(label, shown(left, unit), shown(right, unit), difference(left, right, unit));
  }
  return rows;
}

export function renderSkillComparison(container, current, reference, { make, art, describeOnHover, getLang, makeGemTradeButton, makeInlineCopyButton }) {
  const lang = getLang?.() ?? 'tw';
  const gemLabel = gem => nameOf(gem, lang);
  let highlight;

  function clearHighlight() {
    if (!highlight) return;
    for (const tile of highlight.tiles) tile.classList.remove(highlight.style);
    highlight = undefined;
  }

  function linkHighlight(trigger, tiles, style) {
    const visible = tiles.filter(Boolean);
    if (!visible.length) return;
    const show = () => {
      clearHighlight();
      highlight = { trigger, tiles: visible, style };
      for (const tile of visible) tile.classList.add(style);
    };
    const stop = () => { if (highlight?.trigger === trigger) clearHighlight(); };
    trigger.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') show(); });
    trigger.addEventListener('pointerleave', stop);
    trigger.addEventListener('focus', show);
    trigger.addEventListener('blur', stop);
  }

  function gemIcon(gem, active, side) {
    if (!gem) {
      const gap = make('span', 'compare-gem-gap', '—');
      gap.setAttribute('aria-hidden', 'true');
      return gap;
    }
    const tier = tierOf(gem);
    const button = make('button', 'gem' + (active ? ' is-active' : '') + (gem.enabled === false ? ' muted' : ''));
    button.type = 'button';
    button.setAttribute('aria-label', gemLabel(gem));
    button.append(art(gemIconNames(gem), 'gear-art', gem.support ? '辅' : '技'));
    if (active) {
      button.setAttribute('aria-label', '查看' + side + '技能 ' + gemLabel(gem) + ' 的对比');
      return button;
    }
    if (tier) button.append(make('small', 'gem-tier', tier));
    const corrupted = corruption(gem);
    const gemEn = gem.names?.en || gem.nameSpec || gem.name || '';
    const effects = effectValues(gem, lang);
    const effectsEn = (gem?.supportEffects ?? []).map((eff, i) => eff?.textByLang?.en || gem.supportStats?.[i]).filter(Boolean);
    describeOnHover(button, {
      title: gemLabel(gem),
      titleEn: gemEn,
      copyEnText: gemEn,
      subtitle: side + ' · ' + (tier ? '辅助 ' + tier : '辅助'),
      alignLeft: side === '参照',
      dbUrls: gem.dbUrls,
      tradeGem: (!gem.fromItem && !gem.fromNode && !/SkillGemAscendancy/.test(gem.gemId ?? '')) ? gem : null,
      tradeSide: side === '参照' ? 'reference' : 'current',
      properties: ['等级 ' + shown(gem.level), '品质 ' + shown(gem.quality, '%'), corrupted === '—' ? null : corrupted,
        gem.weaponSets && !gem.weaponSets.every(Boolean) ? weaponLabel(gem.weaponSets) : null,
        gem.enabled === false ? '停用' : gem.applied === false ? '未作用于该主动技能' : null].filter(Boolean),
      mods: effects.map(effect => effect.fullText || [effect.label, effect.value].filter(Boolean).join(' · '))
        .concat(gem.supportDescription && !gem.supportStats?.length ? [gem.supportDescription] : []),
      modsEn: effectsEn.length ? effectsEn : undefined,
    });
    return button;
  }

  function skillCard(active, supports, sideIndex, select) {
    if (!active) {
      const placeholder = make('div', 'compare-skill-missing', '—');
      placeholder.setAttribute('aria-label', '无对应技能');
      return { card: placeholder, picker: null, supports: [] };
    }
    const side = sideIndex === 0 ? '当前' : '参照';
    const card = make('article', 'skill-card compare-skill-card');
    card.dataset.weaponSet = weaponTone(active.sets);
    const picker = make('button', 'compare-skill-picker');
    picker.type = 'button';
    picker.setAttribute('aria-pressed', 'false');
    picker.setAttribute('aria-controls', 'skill-comparison-detail');
    const title = make('strong', '', gemLabel(active.gem));
    const activeEn = active.gem.names?.en || active.gem.nameSpec || active.gem.name || '';
    if (activeEn && activeEn !== title.textContent) title.dataset.enOriginal = activeEn;
    const origin = make('small', '', active.origin + (active.copies > 1 ? ' · ×' + active.copies : ''));
    if (!title.dataset.enOriginal) title.title = title.textContent;
    origin.title = origin.textContent;
    picker.append(title);
    const tradeBtn = makeGemTradeButton?.(active.gem, sideIndex === 0 ? 'current' : 'reference');
    const copyBtn = activeEn && activeEn !== title.textContent ? makeInlineCopyButton?.(activeEn) : null;
    const headWrap = make('div', 'compare-skill-head-row');
    const titleWrap = make('div', 'compare-skill-title-wrap name-copy-wrap');
    titleWrap.append(picker, ...(copyBtn ? [copyBtn] : []));
    headWrap.append(titleWrap, ...(tradeBtn ? [tradeBtn] : []));
    const meta = make('div', 'compare-skill-meta');
    meta.append(make('span', '', weaponLabel(active.sets) + (!active.enabled ? ' · 停用' : '')), origin);
    const gems = make('div', 'gem-row');
    const activeIcon = gemIcon(active.gem, active, side);
    const supportIcons = supports.map(pair => gemIcon(pair[sideIndex], null, side));
    gems.append(activeIcon, ...supportIcons);
    card.append(headWrap, meta, gems);
    card.addEventListener('click', select);
    return { card, picker, activeIcon, supports: supportIcons };
  }

  function parameterRow(table, label, left, right, { sources, sides, delta, tiles, changed = left !== right }) {
    const row = table.insertRow();
    const heading = make('th', '', label);
    heading.scope = 'row';
    row.append(heading);
    const values = [left, right];
    for (const index of sides) {
      const value = values[index];
      const cell = make('td', sides.length === 2 && changed && value !== '—' ? 'skill-value-diff' : '');
      const source = sources?.[index];
      if (source && value !== '—') {
        const button = make('button', 'stat-value', value);
        button.type = 'button';
        button.setAttribute('aria-label', (index ? '参照 ' : '当前 ') + label + ' ' + value + '，查看来源');
        describeOnHover(button, {
          title: label + ' · ' + value, subtitle: index ? '参照配装' : '当前配装',
          properties: [source], alignLeft: index === 1,
        });
        linkHighlight(button, [tiles[index]], 'is-gem-linked');
        cell.append(button);
      } else cell.textContent = value;
      row.append(cell);
    }
    if (delta === undefined) return;
    const differenceCell = make('td', 'skill-value-delta');
    if (changed && delta !== '—') {
      const button = make('button', 'stat-value skill-difference-trigger', delta);
      button.type = 'button';
      button.setAttribute('aria-label', label + '差异 ' + delta + '，查看来源');
      const absentIsZero = delta !== '≠' && values.includes('—');
      describeOnHover(button, {
        title: label + '差异 · ' + delta,
        alignLeft: true,
        properties: values.map((value, index) => [index ? '参照' : '当前',
          absentIsZero && value === '—' ? '0（缺少该词条）' : value, sources?.[index]].filter(Boolean).join(' · ')),
      });
      linkHighlight(button, tiles, 'is-gem-difference');
      differenceCell.append(button);
    } else differenceCell.textContent = delta;
    row.append(differenceCell);
  }

  function skillDetail(left, right, supports, cards) {
    const middle = make('div', 'compare-skill-detail');
    const comparing = Boolean(left && right);
    const sides = comparing ? [0, 1] : [left ? 0 : 1];
    const table = make('table', 'skill-value-table' + (comparing ? ' skill-base-table' : ''));
    const heading = table.createTHead().insertRow();
    for (const title of comparing ? ['参数', '当前', '参照', '差值'] : ['参数', left ? '当前' : '参照']) {
      const cell = make('th', '', title);
      cell.scope = 'col';
      heading.append(cell);
    }
    const body = table.createTBody();
    for (const [label, a, b, delta] of detailRows(left, right)) {
      const source = active => {
        if (!active) return null;
        if (label === '武器组') return 'PoB2 技能组的武器组绑定 · ' + active.origin;
        if (label === '生效等级' || label === '生效品质') return 'PoB2 生效值 · ' + nameOf(active.gem) + ' · 加成来源未细分';
        return active.origin + ' · ' + nameOf(active.gem);
      };
      const comparableText = a !== '—' && b !== '—' && a !== '未知' && b !== '未知' &&
        ['腐化', '武器组', '启用状态'].includes(label);
      parameterRow(body, label, a, b, {
        sources: [source(left), source(right)], sides, tiles: cards.map(card => card.activeIcon),
        delta: comparing ? (delta === '—' && a !== b && comparableText ? '≠' : delta) : undefined,
      });
    }
    middle.append(table);
    const qualityRows = alignGems(left?.detail?.inherentQualityStats ?? [], right?.detail?.inherentQualityStats ?? [], stat => stat.stat);
    if (qualityRows.some(pair => pair.some(stat => stat?.totalAtGemQuality))) {
      const quality = make('table', 'skill-value-table skill-effect-table' + (comparing ? ' skill-base-table' : ''));
      quality.append(make('caption', '', '宝石固有品质效果'));
      const body = quality.createTBody();
      for (const [a, b] of qualityRows.filter(pair => pair.some(stat => stat?.totalAtGemQuality))) {
        const label = statLabels[(a ?? b).stat]?.[0] ?? (a ?? b).label;
        const unit = statLabels[(a ?? b).stat]?.[1] ?? '';
        parameterRow(body, label, shown(a?.totalAtGemQuality, unit), shown(b?.totalAtGemQuality, unit), {
          sources: [a && '固有品质 · ' + gemLabel(left.gem), b && '固有品质 · ' + gemLabel(right.gem)],
          sides, tiles: cards.map(card => card.activeIcon),
          delta: comparing ? modifierDifference(a ? a.totalAtGemQuality : 0, b ? b.totalAtGemQuality : 0, unit) : undefined,
        });
      }
      middle.append(quality);
    }
    const effects = make('table', 'skill-value-table skill-effect-table' + (comparing ? ' skill-base-table' : ''));
    const effectRows = effects.createTBody();
    const effectSource = gem => gem && '辅助宝石 · ' + gemLabel(gem) +
      (gem.enabled === false || gem.applied === false ? ' · 未作用于该主动技能' : '');
    for (const [index, [a, b]] of supports.entries()) {
      const tiles = cards.map(card => card.supports[index]);
      const pairs = alignGems(effectValues(a, lang), effectValues(b, lang), effect => effect.key);
      if (!pairs.length && (variantOf(a ?? {}) !== variantOf(b ?? {}) || a?.applied !== b?.applied)) {
        parameterRow(effectRows, '辅助配置', a ? gemLabel(a) : '—', b ? gemLabel(b) : '—', {
          sources: [a && [effectSource(a), a.supportDescription].filter(Boolean).join(' · '),
            b && [effectSource(b), b.supportDescription].filter(Boolean).join(' · ')],
          sides, tiles, changed: true, delta: comparing ? '≠' : undefined,
        });
      }
      for (const [one, two] of pairs) {
        const statusChanged = a?.applied !== b?.applied || a?.enabled !== b?.enabled;
        const changed = one?.value !== two?.value || statusChanged;
        if (!changed) continue;
        const delta = one && two && one.value === two.value
          ? '≠'
          : modifierDifference(one ? one.numeric : 0, two ? two.numeric : 0, (one ?? two).unit);
        parameterRow(effectRows, (one ?? two).label, one?.value || '—', two?.value || '—', {
          sources: [one && effectSource(a), two && effectSource(b)], sides, tiles, changed,
          delta: comparing ? delta : undefined,
        });
      }
    }
    if (effectRows.rows.length) {
      const caption = make('caption', '', comparing ? '辅助词条差异' : '辅助词条');
      effects.prepend(caption);
      middle.append(effects);
    }
    return middle;
  }

  const rows = skillPairs(current, reference);
  if (!rows.length) {
    container.replaceChildren(make('p', 'compare-skill-empty', '没有可展示的技能宝石。'));
    return;
  }
  const layout = make('div', 'compare-skills-layout');
  const currentList = make('div', 'compare-skill-list');
  const referenceList = make('div', 'compare-skill-list');
  const leftPanel = make('section', 'compare-skill-side compare-skill-current');
  const rightPanel = make('section', 'compare-skill-side compare-skill-reference');
  leftPanel.append(make('h3', 'compare-skill-label', '当前技能'), currentList);
  rightPanel.append(make('h3', 'compare-skill-label', '参照技能'), referenceList);
  const middle = make('section', 'compare-skill-pane');
  middle.id = 'skill-comparison-detail';
  const heading = make('h3', 'compare-skill-label', '技能差异');
  heading.setAttribute('aria-live', 'polite');
  const content = make('div', 'compare-skill-content');
  content.append(make('p', 'compare-skill-empty', '点击任一侧技能查看对比。'));
  middle.append(heading, content);
  layout.append(leftPanel, middle, rightPanel);

  let selected = [];
  function selectPair(left, right, supports, cards) {
    clearHighlight();
    for (const { picker, card } of selected) {
      picker?.setAttribute('aria-pressed', 'false');
      card.classList.remove('is-selected');
    }
    selected = cards;
    for (const { picker, card } of selected) {
      if (!picker) continue;
      picker.setAttribute('aria-pressed', 'true');
      card.classList.add('is-selected');
    }
    const chosenGem = (left ?? right).gem;
    const chosenName = gemLabel(chosenGem);
    const chosenEn = chosenGem?.names?.en || chosenGem?.nameSpec || chosenGem?.name || '';
    if (chosenEn && chosenEn !== chosenName) {
      const wrap = make('span', 'name-copy-wrap');
      const span = make('span', '', chosenName);
      span.dataset.enOriginal = chosenEn;
      span.dataset.enCopyable = '1';
      wrap.append(span);
      const copyBtn = makeInlineCopyButton?.(chosenEn);
      if (copyBtn) wrap.append(copyBtn);
      heading.replaceChildren(wrap);
    } else {
      heading.textContent = chosenName;
    }
    const missing = left && right ? null : make('p', 'compare-skill-empty', left ? '参照配装没有这项技能。' : '当前配装没有这项技能。');
    content.replaceChildren(...[missing, skillDetail(left, right, supports, cards)].filter(Boolean));
    if (matchMedia('(max-width: 760px)').matches) middle.scrollIntoView({ block: 'nearest' });
  }

  for (const [left, right] of rows) {
    const supports = supportPairs(left?.supports ?? [], right?.supports ?? []);
    const select = () => selectPair(left, right, supports, cards);
    const cards = [skillCard(left, supports, 0, select), skillCard(right, supports, 1, select)];
    for (const [index, pair] of supports.entries()) {
      const icons = cards.map(card => card.supports[index]);
      for (const [side, gem] of pair.entries()) {
        if (gem && icons[side]) linkHighlight(icons[side], icons.filter((_, i) => pair[i]), 'is-gem-linked');
      }
    }
    const match = left && right ? 'shared' : left ? 'current' : 'reference';
    for (const { card } of cards) card.dataset.match = match;
    currentList.append(cards[0].card);
    referenceList.append(cards[1].card);
  }
  for (const [list, other] of [[currentList, referenceList], [referenceList, currentList]]) {
    list.addEventListener('scroll', () => {
      if (other.scrollTop !== list.scrollTop) other.scrollTop = list.scrollTop;
    }, { passive: true });
  }
  container.replaceChildren(layout);
}
