import { available, blocked, pending, capacity, checkAdd, checkValues, craftAffixId, requireInput, rollDigits, appendCraftAffix, withoutIds } from './craft-item.mjs';
import { matchesCraftFilter } from './craft-catalog.mjs';
import { buildDraw, describeDraw, pendingChance, uniformChoice } from './craft-probability.mjs';
import { equipmentGate, removalScope } from './craft-scope.mjs';
import { additionPool, compatible, outcomeWithinScope, selectedOmens, stackable } from './craft-effects.mjs';

function prerequisites(item, catalog, act, omenIds) {
  const gate = equipmentGate(item, catalog, act.kind === 'double');
  if (gate) return gate;
  if (item.rarity && !act.rarity.includes(item.rarity)) {
    const labels = { normal: '普通', magic: '魔法', rare: '稀有' };
    return { ...blocked('需要' + act.rarity.map(r => labels[r]).join('或') + '装备'), requiredRarity: act.rarity };
  }
  if (act.maxLevel && item.itemLevel > act.maxLevel) return blocked('物等 ' + item.itemLevel + '，允许最高 ' + act.maxLevel);
  const omens = catalog.registry.auxiliaries;
  for (const omenId of omenIds) {
    if (!Object.hasOwn(omens, omenId)) return pending('预兆效果或组合尚未核实');
    const omen = omens[omenId];
    if (!compatible(omen, act)) return blocked('预兆与当前动作不相容');
  }
  if (omenIds.length === 2 && !stackable(...omenIds.map(id => omens[id]))) return blocked('预兆组合不相容或尚未核实');
  if (item.fractured && act.createsCraftedFracture && !item.affixes.some(m => m.fractured && m.crafted)) return pending('已有破裂词时能否再施加破裂工艺词待核');
  if (act.kind === 'fracture' && item.fractured) return blocked('不能对已经破裂的物品使用破溃宝珠');
  if (act.kind === 'rebuild' && item.fractured) return pending('破裂词在整件重建时的保留规则待核');
  if (act.kind === 'desecrate' && item.affixes.some(m => m.desecrated)) return blocked('已有亵渎词，不能再次常规亵渎');
  if (act.createsMark && item.affixes.some(m => m.desecrated || m.mark)) {
    return blocked('深渊印记与亵渎词互斥，已有亵渎词或印记时不能施加');
  }
  if (act.kind === 'reveal' && !item.affixes.some(m => m.unrevealed)) return blocked('没有待揭示的亵渎词');
  if (act.kind === 'corrupt' && !catalog.reviewedGear) return pending('珠宝的具体腐化结果待核');
  return null;
}

const ids = list => list.map(m => m.instanceId);


function special(item, act, sel, result, limits) {
  const { kind } = act;
  const targets = item.affixes.filter(m => !m.fractured && !m.desecrated && !m.mark);
  if (kind === 'fracture') {
    result.targetIds = ids(targets);
    result.impact = { kind, candidateIds: result.targetIds, count: 1,
      excluded: item.affixes.filter(m => !targets.includes(m)).map(m => ({
        instanceId: m.instanceId, reason: m.desecrated ? 'desecrated' : m.mark ? 'mark' : 'fractured',
      })) };
    if (targets.length < 4) return blocked('仅 ' + targets.length + ' 条可破裂，至少需要 4 条');
    if (!sel.targetId) return needs(result, 'targetId', '请指定要破裂的词缀');
    if (!result.targetIds.includes(sel.targetId)) return blocked('选中的词缀不能破裂');
    result.effect = { kind, targetId: sel.targetId };
  } else if (kind === 'corrupt' || kind === 'double') {
    result.branches = kind === 'corrupt' ? ['unchanged'] : ['destroyed'];
    result.warnings.push(kind === 'corrupt' ? '仅支持其余属性不变的腐化分支，游戏中可能改变装备' : '建筑师宝珠可能摧毁物品，其他分支待核');
    if (!sel.branch) return needs(result, 'branch', '请指定腐化结果');
    if (!result.branches.includes(sel.branch)) return pending('该腐化分支未核实');
    result.effect = { kind, branch: sel.branch };
  } else if (kind === 'divine') {
    const implicits = item.implicits.filter(m => m.baseImplicit);
    const pool = limits.implicitOnly ? implicits : [...implicits, ...item.affixes];
    const mutable = pool.filter(m => !m.fractured && !m.mark && !m.unrevealed);
    const unknown = mutable.filter(m => m.unresolvedRoll || (m.values.length && !m.ranges.length)
      || (m.ranges.length && m.values.length && m.ranges.length !== m.values.length));
    const variable = mutable.filter(m => !unknown.includes(m) && m.ranges.some(([lo, hi]) => lo !== hi));
    result.targetIds = ids(variable);
    result.unresolvedIds = ids(unknown);
    result.impact = { kind, candidateIds: result.targetIds, count: variable.length,
      excluded: [...item.implicits, ...item.affixes].filter(m => !variable.includes(m)).map(m => ({
        instanceId: m.instanceId, reason: m.fractured ? 'fractured' : unknown.includes(m) ? 'unresolved'
          : !pool.includes(m) ? 'out_of_scope' : m.mark || m.unrevealed ? 'placeholder' : 'fixed',
      })) };
    if (unknown.length) result.warnings.push('部分词缀缺少可信区间，重掷后数值将标记待核，不计入收益');
    if (!variable.length) return unknown.length ? pending('缺少原始数值区间') : blocked('没有可变动的数值');
    if (!sel.rolls) return needs(result, 'rolls', '请指定所有可重掷词缀的数值');
    if (Object.keys(sel.rolls).length !== variable.length) return blocked('请指定所有可重掷词缀的结果');
    for (const m of variable) {
      const invalid = checkValues(m, sel.rolls[m.instanceId]);
      if (invalid) return invalid;
    }
    result.effect = { kind, rolls: sel.rolls, unresolvedIds: ids(unknown), implicitOnly: Boolean(limits.implicitOnly) };
  }
  return null;
}

function needs(result, field, reason) {
  result.requiredSelection = field;
  result.reason = reason;
  return null;
}

function selectedValue(row, add) {
  if (add.values != null) return add.values;
  return row.ranges.every(([lo, hi]) => lo === hi) ? row.ranges.map(([lo]) => lo) : null;
}

function subsets(values, count) {
  const result = [];
  function visit(start, picked) {
    if (picked.length === count) { result.push(picked); return; }
    for (let i = start; i <= values.length - (count - picked.length); i++) {
      visit(i + 1, [...picked, values[i]]);
    }
  }
  visit(0, []);
  return result;
}

// Player filters narrow displayed options. Only explicit choices constrain
// the simulated branch.
export function validateCraft(item, catalog, act, sel, parent, result, events, details) {
  const { kind } = act;
  const omenIds = selectedOmens(sel);
  const pre = prerequisites(item, catalog, act, omenIds);
  if (pre) return pre;
  const limits = { add: act.add, remove: act.remove };
  for (const id of omenIds) Object.assign(limits, catalog.registry.auxiliaries[id].effect);
  const next = { ...item, ...act.stateChanges };
  const adds = sel.adds ?? [];
  const keep = new Set(sel.keepIds ?? []);
  if ([...keep].some(id => !item.affixes.some(m => m.instanceId === id))) return blocked('保留目标已不存在');
  const cap = capacity(next, catalog);
  const addSlots = limits.add ? cap[limits.add] - item.affixes.filter(m => m.affixType === limits.add).length
    : cap.prefix + cap.suffix - item.affixes.length;
  const addCount = limits.addCount ? Math.min(limits.addCount, Math.max(0, addSlots)) : null;
  const count = addCount ?? act.count ?? (act.effects.add ? 1 : 0);
  const removeCount = limits.removeCount ?? act.removeCount ?? 1;
  const rawRemoveIds = sel.removeIds ?? (sel.removeId == null ? [] : [sel.removeId]);
  if (sel.removeIds != null && sel.removeId != null) return blocked('请只提交一组待移除词缀');
  if (new Set(rawRemoveIds).size !== rawRemoveIds.length) return blocked('不能重复指定同一条待移除词缀');
  if (adds.length > count) return blocked('新增数量超出动作允许范围');
  if ((sel.targetId != null && kind !== 'fracture') || (sel.rolls != null && kind !== 'divine')
      || (sel.branch != null && !['corrupt', 'double'].includes(kind))) return blocked('指定结果与通货不匹配');
  if (['fracture', 'divine', 'corrupt', 'double'].includes(kind)) {
    if (sel.removeId != null || sel.removeIds != null) return blocked('此操作不指定删除词缀');
    result.impact ??= { kind, candidateIds: [], excluded: [] };
    return special(item, act, sel, result, limits);
  }
  result.rarityAfter = next.rarity;
  const mark = item.affixes.find(m => m.mark);
  const hidden = item.affixes.find(m => m.unrevealed);
  const forced = kind === 'desecrate' ? mark : kind === 'reveal' ? hidden : null;
  if (kind === 'desecrate' && forced && limits.add && forced.affixType !== limits.add) {
    return blocked('定向亵渎与深渊印记的原位置不相容');
  }
  result.capacityAfter = cap;
  const full = item.affixes.length >= cap.prefix + cap.suffix;
  const directionalDesecration = kind === 'desecrate' && Boolean(limits.add);
  // Either the whole item or the side forced by the Omen can run out of space.
  const randomRemoval = act.effects.remove === 'random'
    || (act.effects.remove === 'conditional' && !forced && (directionalDesecration ? addSlots <= 0 : full));
  const removalLimits = directionalDesecration ? { ...limits, remove: limits.add } : limits;
  const scope = randomRemoval ? removalScope(item, removalLimits, null)
    : forced ? removalScope(item, {}, forced) : { candidates: [], excluded: [] };
  if (scope.error) return scope.error;
  const removals = scope.candidates ?? [];
  result.impact = { kind, removal: { candidateIds: ids(removals), excluded: scope.excluded ?? [],
    count: randomRemoval ? removeCount : forced ? 1 : 0, selectedIds: rawRemoveIds },
  addition: { candidateIds: [], excluded: [] } };
  result.possibleLossIds = kind === 'rebuild' ? ids(item.affixes) : ids(removals);
  if (kind === 'rebuild') {
    if (keep.size) return blocked('重建不保留原词缀');
    if (cap.prefix + cap.suffix < count) return blocked('重建后没有足够位置容纳 ' + count + ' 条词缀');
  }
  if (kind === 'add' && !cap.prefix && !cap.suffix) return blocked('目标稀有度没有可用的前后缀位置');
  if (act.count && limits.add && cap[limits.add] < count) return blocked('指定位置没有足够空位');
  if (kind === 'add' && act.count && addSlots < count) return blocked('新增词缀没有足够空位');
  if (limits.addCount && addSlots <= 0) return blocked('没有可用的前后缀位置');
  if (randomRemoval && removals.length < removeCount) {
    return blocked('需要移除 ' + removeCount + ' 条词缀，当前范围内只有 ' + removals.length + ' 条可移除');
  }
  if (forced?.fractured) return blocked('强制替换的词缀已破裂');
  if (forced) result.forcedRemoveId = forced.instanceId;
  if (rawRemoveIds.some(id => !removals.some(m => m.instanceId === id))) return blocked('指定词缀不可移除或不在本次移除范围');
  if (randomRemoval && rawRemoveIds.length && rawRemoveIds.length !== removeCount) {
    return blocked('本次必须指定 ' + removeCount + ' 条不同的待移除词缀');
  }
  if (forced) result.impact.removal.selectedIds = [forced.instanceId];
  const choices = removals.filter(m => !keep.has(m.instanceId)
    && (!rawRemoveIds.length || rawRemoveIds.includes(m.instanceId)));
  if ((randomRemoval || forced) && choices.length < (forced ? 1 : removeCount)) return blocked('没有满足保留要求的可移除词缀');
  if (randomRemoval) result.warnings.push('游戏内随机移除，保留要求不会保护其他词缀');
  result.removeIds = ids(choices);
  if (randomRemoval) {
    result.impact.removal.validSets = subsets(ids(choices), removeCount);
    if (directionalDesecration) events.push(pendingChance('定向亵渎移除指定词缀',
      '已列出可腾出指定位置的词缀，指定侧已满时的随机移除分布待核', { candidateIds: ids(removals) }));
    else events.push(uniformChoice('随机移除指定词缀', ids(removals), rawRemoveIds, removeCount,
      limits.lowest ? '最低需求等级并列时等机会' : '等机会移除模型，实际机制以游戏为准'));
  } else if (forced) {
    events.push(uniformChoice('强制替换占位', [forced.instanceId], [forced.instanceId], 1, '原位置替换'));
  } else if (kind === 'rebuild') {
    result.impact.removal = { candidateIds: ids(item.affixes), count: item.affixes.length,
      selectedIds: ids(item.affixes), excluded: [], forced: true };
  }
  if (kind === 'remove') {
    if (!rawRemoveIds.length) return needs(result, removeCount === 1 ? 'removeId' : 'removeIds',
      '请选择 ' + removeCount + ' 条要移除的词缀');
    result.effect = { kind: 'affixes', removeIds: rawRemoveIds, additions: [], addSide: limits.add };
    return null;
  }
  const addScope = { addSide: limits.add, inheritedSide: forced?.affixType, inheritedMinLevel: hidden?.minLevel };
  const pool = additionPool(act, catalog).filter(row => outcomeWithinScope(row, item, act, addScope));
  if (kind === 'reveal') {
    result.revealRerolls = limits.revealRerolls ?? 0;
    if (!catalog.exclusive.length) result.warnings.push('此底材仅列普通揭示池，专属词待核');
    if (hidden.elevated) result.warnings.push('印记会提高阶级，具体升阶幅度及出现概率未知');
  }
  if (!pool.length && kind === 'reveal' && !catalog.exclusive.length) return pending('普通池无匹配结果，专属词池待核');
  if (!pool.length) return blocked('没有符合物等、位置和来源的词缀');
  const realSets = randomRemoval ? subsets(ids(removals), removeCount)
    : forced ? [[forced.instanceId]] : kind === 'rebuild' ? [ids(item.affixes)] : [[]];
  let allPaths = realSets.map(removeIds => ({ removeIds, state: withoutIds(next, removeIds) }));
  const acceptable = path => !path.removeIds.some(id => keep.has(id))
    && rawRemoveIds.every(id => path.removeIds.includes(id));
  let paths = allPaths.filter(acceptable);
  const verdict = (path, row) => {
    if (row.mark && path.removeIds.length && item.affixes.find(m => m.instanceId === path.removeIds[0])?.affixType !== row.affixType) {
      return blocked('深渊印记须继承被移除词缀的位置');
    }
    return checkAdd(path.state, row, catalog);
  };
  function nextDraw(index) {
    const draw = buildDraw(act, allPaths, pool, verdict, index, count, catalog.normalCoverage, result.revealRerolls);
    result.impact.addition = { count, index,
      candidateIds: [...new Set(draw.branches.flatMap(b => [...b.rows.keys()]))],
      branches: draw.branches.map(({ rows, ...summary }) => summary) };
    return draw;
  }
  result.requiredAdds = count;
  const additions = [];
  for (const [index, add] of adds.entries()) {
    const row = pool.find(r => r.id === add.id);
    if (!row) return blocked('指定词缀不属于当前底材、动作、物等或位置');
    const draw = details ? nextDraw(index) : null;
    if (draw) events.push(describeDraw(draw, [row.id], randomRemoval ? rawRemoveIds[0] : null,
      randomRemoval && rawRemoveIds.length > 1 ? rawRemoveIds : null));
    const values = selectedValue(row, add);
    if (values == null) return needs(result, 'adds[' + index + '].values', '请指定新增词缀的完整数值');
    const invalid = checkValues(row, values);
    if (invalid) return invalid;
    if (add.goal) {
      const [match] = goalMatches([row], add.goal);
      const value = values[add.goal.component ?? 0];
      if (!match || match.status === 'blocked' || (match.targetRange &&
        (value < match.targetRange[0] || value > match.targetRange[1]))) return blocked('该分量的计划值不符合反查目标');
    }
    if (row.ranges.some(([lo, hi]) => lo !== hi)) events.push(pendingChance('随机数值命中指定分量',
      '词缀命中与数值命中分开计算，数值分布待核', { outcomeId: row.id, ranges: row.ranges, values }));
    let failure;
    additions.push({ id: row.id, values });
    // Only context for subsequent candidate checks. Execution independently
    // constructs the stored modifier, including reveal and source flags.
    const mod = { instanceId: craftAffixId(row, act, parent, index), affixType: row.affixType,
      families: row.families, pobGroup: row.pobGroup, modId: row.pobModId, crafted: row.crafted, fractured: row.fractured };
    allPaths = allPaths.flatMap(path => {
      const error = verdict(path, row);
      if (error) { if (acceptable(path)) failure = error; return []; }
      return [{ ...path, state: appendCraftAffix(path.state, mod) }];
    });
    paths = allPaths.filter(acceptable);
    if (!paths.length) return failure ?? blocked('所选新增词缀与删除目标不相容');
    if (row.groupReview) result.warnings.push('PoB 组名与编年史词族不同，已保留双方标识，跨来源互斥关系待核');
  }
  if (adds.length === count) {
    const viableSets = paths.map(path => path.removeIds).filter(set => set.length);
    result.removeIds = kind === 'rebuild' ? [] : [...new Set(viableSets.flat())];
    result.impact.removal.validSets = viableSets;
    if (randomRemoval && !rawRemoveIds.length) return needs(result, removeCount === 1 ? 'removeId' : 'removeIds',
      '请选择 ' + removeCount + ' 条要移除的词缀');
    const desecrateOmen = kind === 'desecrate'
      ? omenIds.find(id => ['Omen_of_Sinistral_Necromancy', 'Omen_of_Dextral_Necromancy'].includes(id)) ?? null
      : null;
    result.effect = { kind: 'affixes', removeIds: paths[0].removeIds, additions, addSide: limits.add,
      ...(kind === 'desecrate' ? { desecrateOmen } : {}) };
    if (kind !== 'rebuild') result.impact.removal.selectedIds = result.removeIds;
    return null;
  }
  const draw = details ? nextDraw(adds.length) : null;
  if (draw) Object.defineProperty(result, 'draw', { value: draw });
  result.options = pool.map(row => {
    const failures = paths.map(path => verdict(path, row));
    const valid = paths.filter((path, i) => !failures[i]);
    const status = valid.length ? available : failures.find(f => f.status === 'pending') ?? failures[0];
    const sets = kind === 'rebuild' ? [] : valid.map(p => p.removeIds).filter(set => set.length);
    return { ...row, ...status, removeIds: [...new Set(sets.flat())], removableSets: sets,
      ...(draw && valid.length ? { chance: describeDraw(draw, [row.id], randomRemoval ? rawRemoveIds[0] : null,
        randomRemoval && rawRemoveIds.length > 1 ? rawRemoveIds : null) } : {}) };
  });
  if (!result.options.some(row => row.status === 'available')) {
    const reason = result.options.find(row => row.status === 'pending') ?? result.options[0];
    return { status: reason.status, reason: reason.reason, ...(reason.conflicts ? { conflicts: reason.conflicts } : {}) };
  }
  result.removeIds = [...new Set(result.options.flatMap(row => row.removeIds))];
  if (randomRemoval || forced) {
    result.impact.removal.validSets = [...new Map(result.options.flatMap(row => row.removableSets)
      .map(set => [JSON.stringify(set), set])).values()];
  }
  return needs(result, 'adds', '还需指定 ' + (count - adds.length) + ' 条新增词缀');
}

export function validateCraftSelection(selection) {
  requireInput(selection && typeof selection === 'object' && !Array.isArray(selection), '制作选择格式无效');
  requireInput(Object.keys(selection).every(key => ['adds', 'removeId', 'removeIds', 'keepIds', 'omen', 'omens', 'targetId', 'branch', 'rolls'].includes(key)), '存在无法识别的制作选择');
  requireInput(selection.adds == null || Array.isArray(selection.adds) && selection.adds.every(m => typeof m?.id === 'string'
    && Object.keys(m).every(key => key === 'id' || key === 'values' || key === 'goal')), '新增词缀格式无效');
  requireInput(selection.omen == null || selection.omens == null, '两种预兆字段不能同时填写');
  for (const add of selection.adds ?? []) {
    if (add.goal != null) requireInput(typeof add.goal === 'object' && !Array.isArray(add.goal)
      && Object.keys(add.goal).every(k => ['min', 'max', 'targetRange', 'component','family','affixType','statCategory'].includes(k))
      && (add.goal.targetRange == null || Array.isArray(add.goal.targetRange) && add.goal.targetRange.length === 2
        && add.goal.targetRange.every(Number.isFinite) && add.goal.targetRange[0] <= add.goal.targetRange[1])
      && (add.goal.targetRange == null || add.goal.min == null && add.goal.max == null), '新增目标格式无效');
  }
  requireInput(selection.omen == null || typeof selection.omen === 'string', '预兆 ID 无效');
  requireInput(selection.omens == null || Array.isArray(selection.omens) && selection.omens.length <= 2
    && selection.omens.every(id => typeof id === 'string') && new Set(selection.omens).size === selection.omens.length, '最多选择两个不同的预兆');
  requireInput(selection.removeId == null || typeof selection.removeId === 'string', '删除目标 ID 无效');
  requireInput(selection.removeIds == null || Array.isArray(selection.removeIds)
    && selection.removeIds.every(id => typeof id === 'string'), '删除目标列表无效');
  requireInput(selection.rolls == null || typeof selection.rolls === 'object' && !Array.isArray(selection.rolls), '重掷格式无效');
  requireInput(selection.keepIds == null || Array.isArray(selection.keepIds), '保留目标格式无效');
}

function snapStep(value) {
  const nearest = Math.round(value);
  return Math.abs(value - nearest) <= Number.EPSILON * Math.max(1, Math.abs(value)) * 2 ? nearest : value;
}

export function goalMatches(options, goal) {
  const { component = 0 } = goal;
  const min = goal.targetRange?.[0] ?? goal.min;
  const max = goal.targetRange?.[1] ?? goal.max;
  requireInput(Number.isInteger(component) && component >= 0 && (min == null || Number.isFinite(min))
    && (max == null || Number.isFinite(max)) && !(min > max && min != null && max != null), '数值目标格式无效');
  return options.filter(row => matchesCraftFilter(row, goal)).map(row => {
    if (min == null && max == null) return row;
    const range = row.ranges[component];
    const scale = range ? 10 ** rollDigits(range) : 1;
    const lo = range && Math.max(range[0], min == null ? -Infinity : Math.ceil(snapStep(min * scale)) / scale);
    const hi = range && Math.min(range[1], max == null ? Infinity : Math.floor(snapStep(max * scale)) / scale);
    if (!range || lo > hi) {
      return { ...row, ...blocked('该分量的取值区间无法满足目标'), removeIds: [], removableSets: [], chance: null };
    }
    return { ...row, targetRange: [lo, hi] };
  });
}
