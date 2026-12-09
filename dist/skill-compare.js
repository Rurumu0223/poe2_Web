const tierPattern = /\s+(I|II|III|IV|V)$/;
const normal = value => (value ?? '').trim().toLowerCase();
const nameOf = gem => gem.nameZh || gem.name || gem.nameSpec || '未识别宝石';
const variantOf = gem => gem.gemId || gem.skillId || gem.nameSpec || gem.name;
const familyOf = gem => normal((gem.name || gem.nameSpec || gem.nameZh || '').replace(tierPattern, ''));
const tierOf = gem => gem.supportTier ?? (gem.name || gem.nameSpec || '').match(tierPattern)?.[1];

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

function originOf(data, group, gem) {
  if (!group.source && !gem.fromItem && !gem.fromNode) return '技能宝石';
  const slot = data.equipment?.slots?.find(entry => entry.name === group.slot);
  const item = data.equipment?.items?.find(entry => entry.id === slot?.selItemId);
  const slotLabel = {
    'Weapon 1': '主手', 'Weapon 2': '副手', 'Weapon 1 Swap': '主手', 'Weapon 2 Swap': '副手',
  }[group.slot] ?? slot?.labelZh;
  if (gem.fromItem || group.slot) {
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
    const entries = new Map();
    const supports = (group.gems ?? []).filter(gem => gem.support);
    for (const gem of (group.gems ?? []).filter(gem => !gem.support)) {
      const id = variantOf(gem);
      if (!id) continue;
      const sets = weaponSets(bindings.get(group.index), group, gem);
      const names = [gem.name, gem.nameSpec].filter(Boolean);
      const native = group.supportBindings?.find(entry => entry.index === group.mainActiveSkill && names.includes(entry.names[0]))
        ?? group.supportBindings?.find(entry => names.includes(entry.names[0]));
      const signature = JSON.stringify([id, gem.level, gem.quality, gem.corrupted, gem.corruptionLevel, gem.enabled, sets]);
      const duplicate = entries.get(signature);
      if (duplicate) {
        duplicate.copies++;
        continue;
      }
      entries.set(signature, {
        gem, sets, copies: 1, origin: originOf(data, group, gem), enabled: group.enabled !== false && gem.enabled !== false,
        detail: details.get(group.index + '/' + gem.index),
        supports: supports.map(support => ({
          ...support,
          applied: native ? [support.name, support.nameSpec].some(name => native.names.includes(name)) : undefined,
          weaponSets: sets?.map((enabled, i) => enabled && (i === 0 ? support.enableGlobal1 : support.enableGlobal2) !== false),
        })),
      });
    }
    return [...entries.values()];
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

function effectValues(gem) {
  return (gem?.supportStats ?? []).map(line => {
    const match = line.match(/^(.*):\s*(.+)$/);
    const key = match?.[1] ?? line;
    const translated = statLabels[key];
    if (!translated && /^(?:support [a-z ]+ )?lightning damage \+%(?: final)?$/i.test(key)) {
      return { key, label: '闪电伤害', value: (match?.[2] ?? '') + (/\+% final/.test(key) ? '% 更多' : /%/.test(key) ? '%' : '') };
    }
    return { key, label: translated?.[0] ?? key, value: (match?.[2] ?? '') + (translated?.[1] ?? '') };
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

export function renderSkillComparison(container, current, reference, { make, art, describeOnHover }) {
  function gemCard(gem, active, side) {
    if (!gem) return make('div', 'compare-gem-empty', '—');
    const tier = tierOf(gem);
    const button = make('button', 'compare-gem' + (active ? ' compare-active' : ''));
    button.type = 'button';
    const icon = gem.nameSpec || gem.name;
    button.append(art([icon, icon?.replace(tierPattern, '')], 'compare-gem-art', gem.support ? '辅' : '技'));
    const text = make('span', 'compare-gem-copy');
    text.append(make('strong', '', nameOf(gem)));
    if (active) {
      text.append(make('small', '', weaponLabel(active.sets)));
      text.append(make('small', '', active.origin + (active.copies > 1 ? ' · ×' + active.copies : '') + (!active.enabled ? ' · 停用' : '')));
    } else {
      text.append(make('small', '', [tier ? '辅助 ' + tier : '辅助', gem.enabled === false ? '停用'
        : gem.applied === false ? '未作用于该主动技能' : ''].filter(Boolean).join(' · ')));
      if (gem.weaponSets && !gem.weaponSets.every(Boolean)) text.append(make('small', '', weaponLabel(gem.weaponSets)));
    }
    button.append(text);
    const corrupted = corruption(gem);
    describeOnHover(button, {
      title: nameOf(gem),
      subtitle: [side, tier ? '辅助 ' + tier : active?.origin].filter(Boolean).join(' · '),
      properties: ['等级 ' + shown(gem.level), '品质 ' + shown(gem.quality, '%'), corrupted === '—' ? null : corrupted,
        active ? weaponLabel(active.sets) : null].filter(Boolean),
      mods: effectValues(gem).map(effect => [effect.label, effect.value].filter(Boolean).join(' · '))
        .concat(gem.supportDescription && !gem.supportStats?.length ? [gem.supportDescription] : []),
    });
    return button;
  }

  function gemColumn(active, pairs, index) {
    const side = index === 0 ? '当前' : '参照';
    const column = make('div', 'compare-skill-side');
    if (!active) {
      column.append(make('p', 'compare-skill-missing', '无对应技能'));
      return column;
    }
    column.append(gemCard(active.gem, active, side));
    if (pairs.length) {
      const supports = make('div', 'compare-supports');
      supports.append(make('h4', '', '关联辅助'));
      for (const pair of pairs) supports.append(gemCard(pair[index], null, side));
      column.append(supports);
    }
    return column;
  }

  function parameterRow(table, label, left, right, sources, delta) {
    const row = table.insertRow();
    const heading = make('th', '', label);
    heading.scope = 'row';
    row.append(heading);
    for (const [index, value] of [left, right].entries()) {
      const cell = make('td', left !== right && value !== '—' ? 'skill-value-diff' : '');
      const source = sources?.[index];
      if (source && value !== '—') {
        const button = make('button', 'stat-value', value);
        button.type = 'button';
        button.setAttribute('aria-label', (index ? '参照 ' : '当前 ') + label + ' ' + value + '，查看来源');
        describeOnHover(button, {
          title: label + ' · ' + value, subtitle: index ? '参照配装' : '当前配装',
          properties: [source], alignLeft: index === 1,
        });
        cell.append(button);
      } else cell.textContent = value;
      row.append(cell);
    }
    if (delta !== undefined) row.append(make('td', 'skill-value-delta', delta));
  }

  function skillDetail(left, right, supports) {
    const middle = make('div', 'compare-skill-detail');
    const table = make('table', 'skill-value-table skill-base-table');
    const heading = table.createTHead().insertRow();
    for (const title of ['参数', '当前', '参照', '差值']) {
      const cell = make('th', '', title);
      cell.scope = 'col';
      heading.append(cell);
    }
    const body = table.createTBody();
    for (const [label, a, b, delta] of detailRows(left, right)) {
      const source = active => {
        if (!active) return null;
        if (label === '武器组') return 'PoB2 技能组的武器组绑定 · ' + active.origin;
        if (label === '生效等级' || label === '生效品质') return 'PoB2 技能组的生效值 · ' + nameOf(active.gem);
        return active.origin + ' · ' + nameOf(active.gem);
      };
      parameterRow(body, label, a, b, [source(left), source(right)], delta);
    }
    middle.append(table);
    const qualityRows = alignGems(left?.detail?.inherentQualityStats ?? [], right?.detail?.inherentQualityStats ?? [], stat => stat.stat);
    if (qualityRows.some(pair => pair.some(stat => stat?.totalAtGemQuality))) {
      const quality = make('table', 'skill-value-table skill-effect-table');
      quality.append(make('caption', '', '宝石固有品质效果'));
      const body = quality.createTBody();
      for (const [a, b] of qualityRows.filter(pair => pair.some(stat => stat?.totalAtGemQuality))) {
        const label = statLabels[(a ?? b).stat]?.[0] ?? (a ?? b).label;
        const unit = statLabels[(a ?? b).stat]?.[1] ?? '';
        parameterRow(body, label, shown(a?.totalAtGemQuality, unit), shown(b?.totalAtGemQuality, unit),
          [a && '固有品质 · ' + nameOf(left.gem), b && '固有品质 · ' + nameOf(right.gem)]);
      }
      middle.append(quality);
    }
    const effects = make('table', 'skill-value-table skill-effect-table');
    const effectRows = effects.createTBody();
    const effectSource = gem => gem && '辅助宝石 · ' + nameOf(gem) +
      (gem.enabled === false || gem.applied === false ? ' · 未作用于该主动技能' : '');
    for (const [a, b] of supports) {
      const pairs = alignGems(effectValues(a), effectValues(b), effect => effect.key);
      if (!pairs.length && (variantOf(a ?? {}) !== variantOf(b ?? {}) || a?.applied !== b?.applied)) {
        parameterRow(effectRows, '辅助配置', a ? nameOf(a) : '—', b ? nameOf(b) : '—',
          [a && [effectSource(a), a.supportDescription].filter(Boolean).join(' · '),
            b && [effectSource(b), b.supportDescription].filter(Boolean).join(' · ')]);
      }
      for (const [one, two] of pairs) {
        if (one?.value === two?.value && a?.applied === b?.applied && a?.enabled === b?.enabled) continue;
        parameterRow(effectRows, (one ?? two).label, one?.value || '—', two?.value || '—',
          [one && effectSource(a), two && effectSource(b)]);
      }
    }
    if (effectRows.rows.length) {
      const caption = make('caption', '', '辅助词条差异');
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
  const headings = make('div', 'compare-skill-labels');
  headings.append(make('span', '', '当前技能'), make('span', '', '技能差异'), make('span', '', '参照技能'));
  container.replaceChildren(headings, ...rows.map(([left, right]) => {
    const supports = supportPairs(left?.supports ?? [], right?.supports ?? []);
    const row = make('article', 'compare-skill-row');
    row.dataset.match = left && right ? 'shared' : left ? 'current' : 'reference';
    row.append(gemColumn(left, supports, 0), skillDetail(left, right, supports), gemColumn(right, supports, 1));
    return row;
  }));
}
