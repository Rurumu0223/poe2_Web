import { evaluateCraft } from './craft-rules.mjs';
import { checkValues } from './craft-item.mjs';
import { chooseRevealOption, drawRevealOptions, revealCriterionMatches, sampleRevealValues } from './craft-reveal.mjs';

export const CRAFT_SIMULATION_VERSION = 1;

const pending = reason => ({ status: 'pending', reason });
const blocked = reason => ({ status: 'blocked', reason });

export function createRandom(seed) {
  let state = Number(seed) >>> 0;
  if (!state) state = 0x6d2b79f5;
  return {
    next() {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return (state >>> 0) / 0x100000000;
    },
    get state() { return state >>> 0; },
    set state(value) { state = Number(value) >>> 0 || 0x6d2b79f5; },
  };
}

function choose(rows, random, weightOf = null) {
  if (!rows.length) return null;
  if (!weightOf) return rows[Math.floor(random.next() * rows.length)];
  const weights = rows.map(weightOf);
  if (weights.some(weight => !Number.isFinite(weight) || weight <= 0)) return null;
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let needle = random.next() * total;
  for (let i = 0; i < rows.length; i++) {
    needle -= weights[i];
    if (needle < 0) return rows[i];
  }
  return rows.at(-1);
}

function chooseSubset(rows, count, random) {
  const remaining = [...rows];
  const result = [];
  for (let i = 0; i < count; i++) {
    const index = Math.floor(random.next() * remaining.length);
    result.push(remaining.splice(index, 1)[0]);
  }
  return result;
}

function randomValue([min, max], random) {
  const digits = Math.max(...[min, max].map(value => String(value).split('.')[1]?.length ?? 0));
  const scale = 10 ** digits;
  const lo = Math.round(min * scale), hi = Math.round(max * scale);
  return (lo + Math.floor(random.next() * (hi - lo + 1))) / scale;
}

function selectedAuxiliaries(selection) {
  return selection.omens ?? (selection.omen == null ? [] : [selection.omen]);
}

function sampleAdd(row, random) {
  const values = row.ranges.map(range => randomValue(range, random));
  const invalid = checkValues(row, values);
  return invalid ? null : values;
}

function availableOptions(evaluation) {
  const pendingRows = evaluation.options.filter(row => row.status === 'pending');
  if (pendingRows.length) return { error: pending('可用词池包含待核结果，不能完整模拟分布'), pendingCount: pendingRows.length };
  const rows = evaluation.options.filter(row => row.status === 'available');
  if (!rows.length) return { error: blocked(evaluation.reason ?? '当前状态没有可生成词缀') };
  return { rows };
}

function drawAddition(rows, action, catalog, random) {
  if (action.kind === 'desecrate') {
    if (rows.length === 1) return { row: rows[0], model: { type: 'directed', status: 'known', probability: 1 } };
    const row = choose(rows, random);
    if (!row) return { error: pending('亵渎前后缀占位候选无效') };
    return { row, model: { type: 'uniform_choice', status: 'estimated', event: '随机选择亵渎占位位置',
      candidateIds: rows.map(candidate => candidate.id), outcomeId: row.id,
      denominator: rows.length, probability: 1 / rows.length,
      evidence: '无方向辅助时按当前合法前后缀占位等机会抽样，精确游戏权重待核' } };
  }
  if (action.results) {
    if (rows.length !== 1) return { error: pending('该定向材料有多个结果分支，实际分支概率尚未复核') };
    return { row: rows[0], model: { type: 'directed', status: 'known', probability: 1 } };
  }
  if (rows.some(row => row.pool !== 'normal')) return { error: pending('此来源的随机分布尚未复核') };
  const coverage = catalog.normalCoverage;
  if (!coverage || coverage.mapped !== coverage.total || coverage.total <= 0
      || rows.some(row => row.sourceCount !== 1 || !Number.isFinite(row.weight) || row.weight <= 0)) {
    return { error: pending('普通词池权重覆盖不完整，不能模拟新增分布') };
  }
  const row = choose(rows, random, candidate => candidate.weight);
  if (!row) return { error: pending('普通词池缺少有效权重') };
  const totalWeight = rows.reduce((sum, candidate) => sum + candidate.weight, 0);
  return { row, model: { type: 'relative_weight', status: 'estimated', hitWeight: row.weight,
    totalWeight, probability: row.weight / totalWeight,
    evidence: '本地普通词池相对权重。游戏内抽取倍率尚未由独立证据确认' } };
}

function omenRow(id, catalog) {
  const row = catalog.registry.auxiliaries[id];
  return row ? { id: row.id, names: { cn: row.cn, ...(row.tw ? { tw: row.tw } : {}),
    en: row.en ?? row.id.replaceAll('_', ' ') }, quantity: 1 } : null;
}

function actionMaterial(action) {
  return action ? { id: action.id, names: action.names, quantity: 1 } : null;
}

function rollRevealGroup(rows, random, guaranteedPool = null) {
  const drawn = drawRevealOptions(rows, random, { guaranteedPool });
  if (!drawn) return null;
  const candidates = [];
  for (const entry of drawn) {
    const values = sampleRevealValues(entry.row, random);
    if (!values) return null;
    candidates.push({ ...entry, id: entry.row.id, affixType: entry.row.affixType,
      tier: entry.row.tier ?? null, values, ranges: entry.row.ranges,
      guaranteedPool: entry.guaranteedPool ?? null, isGuaranteedPool: Boolean(entry.isGuaranteedPool) });
  }
  return candidates;
}

function summarizeRevealOptions(options, target, selectedId, rank) {
  return options.map(option => ({ id: option.row.id, affixType: option.row.affixType,
    tier: option.row.tier ?? null, values: option.values, templates: option.row.templates,
    weight: option.row.weight, drawIndex: option.drawIndex,
    guaranteedPool: option.guaranteedPool ?? null, isGuaranteedPool: Boolean(option.isGuaranteedPool),
    priorityRank: target?.revealPriorities?.find(group => group.criteria.some(criterion => revealCriterionMatches(option, criterion)))?.rank
      ?? (target?.requiredAffixes?.some(criterion => revealCriterionMatches(option, criterion)) ? 1 : null),
    selected: option.row.id === selectedId,
    selectedPriorityRank: option.row.id === selectedId ? rank : null }));
}

function matchingDesecrateAction(actions, item, placeholder) {
  const preferred = placeholder?.origin?.actionId;
  const byId = actions.find(row => row.id === preferred && row.kind === 'desecrate');
  if (byId) return byId;
  const slug = item.slug ?? '';
  const category = /^(Rings|Amulets|Belts|Talismans)$/.test(slug) ? 'accessory'
    : slug === 'Quivers' ? 'armour.quiver'
      : /^(Bows|Crossbows|Daggers|Flails|One_Hand_|Quarterstaves|Sceptres|Spears|Staves|Two_Hand_|Wands)/.test(slug) ? 'weapon'
        : slug.startsWith('Body_Armours') ? 'armour.chest'
          : slug.startsWith('Boots_') ? 'armour.boots'
            : slug.startsWith('Gloves_') ? 'armour.gloves'
              : slug.startsWith('Helmets_') ? 'armour.helmet'
                : slug.startsWith('Shields_') ? 'armour.shield'
                  : slug === 'Bucklers' ? 'armour.buckler' : null;
  return actions.filter(row => row.kind === 'desecrate'
    && (!row.categories?.length || row.categories.some(value => value === category
      || value === slug || slug.startsWith(value + '.')))
    && (!row.minLevel || (placeholder.minLevel ?? 1) >= row.minLevel)
    && (!row.maxLevel || item.itemLevel <= row.maxLevel))
    .sort((a, b) => (b.minLevel ?? 1) - (a.minLevel ?? 1))[0] ?? null;
}

function reapplyDesecration(item, sourceItem, catalog, actions, random, parent) {
  const removed = item.affixes.find(mod => mod.desecrated && !mod.unrevealed);
  if (!removed) return { error: pending('揭示失败后的亵渎词回退对象无法确认') };
  const annulment = actions.find(row => row.id === 'Orb_of_Annulment');
  const light = 'Omen_of_Light';
  if (!annulment || !catalog.registry.auxiliaries[light]) return { error: pending('光明预兆与剥离石回退关系未注册') };
  const remove = evaluateCraft(item, catalog, annulment, { omen: light, removeId: removed.instanceId }, parent + ':remove-reveal');
  if (remove.status !== 'available' || !remove.after) {
    return { error: { status: remove.status, reason: remove.reason ?? '无法通过光明预兆精准移除亵渎词缀' } };
  }
  const placeholder = sourceItem.affixes.find(mod => mod.unrevealed);
  const bone = matchingDesecrateAction(actions, item, placeholder);
  if (!bone) return { error: pending('原亵渎材料或其等级限制无法从装备快照恢复') };
  const directionOmen = placeholder?.desecrateOmen ?? null;
  const desecrateSelection = directionOmen ? { omen: directionOmen } : {};
  const ready = evaluateCraft(remove.after, catalog, bone, desecrateSelection, parent + ':reapply-reveal', false);
  if (ready.status !== 'available') return { error: { status: ready.status,
    reason: ready.reason ?? '清除亵渎词后无法重新添加未揭示占位' } };
  const placeholderRows = (ready.options ?? []).filter(row => row.status === 'available' && row.id.startsWith('unrevealed-'));
  const placeholderRow = choose(placeholderRows, random);
  if (!placeholderRow) return { error: pending('重新添加亵渎占位的方向结果无法复验') };
  const reapplied = evaluateCraft(remove.after, catalog, bone,
    { ...desecrateSelection, adds: [{ id: placeholderRow.id }] }, parent + ':reapply-reveal');
  if (reapplied.status !== 'available' || !reapplied.after) {
    return { error: { status: reapplied.status, reason: reapplied.reason ?? '重新添加亵渎占位失败' } };
  }
  return { after: reapplied.after, materials: [actionMaterial(annulment), omenRow(light, catalog),
    actionMaterial(bone), directionOmen ? omenRow(directionOmen, catalog) : null].filter(Boolean),
    recovery: { removedInstanceId: removed.instanceId, boneId: bone.id,
      removedSide: removed.affixType, side: placeholderRow.affixType, omenId: directionOmen,
      candidateIds: placeholderRows.map(row => row.id),
      after: reapplied.after } };
}

function randomRevealSelection(item, catalog, action, selection, target, random, parent, actions) {
  const auxiliaries = selectedAuxiliaries(selection);
  const baseSelection = auxiliaries.length > 1 ? { omens: auxiliaries } : auxiliaries.length ? { omen: auxiliaries[0] } : {};
  const evaluation = evaluateCraft(item, catalog, action, baseSelection, parent);
  if (evaluation.status !== 'available') return evaluation;
  const coverage = catalog.normalCoverage;
  if (!coverage || coverage.mapped !== coverage.total || coverage.total <= 0 || !catalog.exclusive?.length) {
    return pending('普通或专属亵渎词池覆盖未完整核实，不能模拟三选一');
  }
  const listed = availableOptions(evaluation);
  if (listed.error) return listed.error;
  if (listed.rows.length < 3) return pending('当前装备状态下不足 3 条合法揭示结果，无法模拟三选一');
  if (listed.rows.some(row => row.pool !== 'normal' && row.pool !== 'desecrated')) {
    return pending('揭示候选包含未支持的来源类型');
  }
  const guaranteedPool = auxiliaries.map(id => catalog.registry.auxiliaries[id]?.effect?.revealGuaranteedPool).find(Boolean) ?? null;
  const first = rollRevealGroup(listed.rows, random, guaranteedPool);
  if (!first) return pending('揭示词池权重或词缀数值范围不完整');
  const priorities = Boolean(target?.revealPriorities?.length || target?.requiredAffixes?.length === 1);
  let selected = chooseRevealOption(first, target, random);
  let offers = [{ index: 1, options: first, selectedId: selected.option.row.id,
    priorityRank: selected.rank }];
  let rerollUsed = false;
  if (!selected.targetHit && priorities && (evaluation.revealRerolls ?? 0) > 0) {
    const second = rollRevealGroup(listed.rows, random, guaranteedPool);
    if (!second) return pending('深渊回响重抽的词缀范围不完整');
    rerollUsed = true;
    selected = chooseRevealOption(second, target, random);
    offers.push({ index: 2, options: second, selectedId: selected.option.row.id,
      priorityRank: selected.rank });
  }
  const applied = evaluateCraft(item, catalog, action,
    { ...baseSelection, adds: [{ id: selected.option.row.id, values: selected.option.values }] }, parent + ':chosen-reveal');
  if (applied.status !== 'available' || !applied.after) {
    return { status: applied.status, reason: applied.reason ?? '揭示选项未通过装备规则复验' };
  }
  const hit = simulationTargetMatches(applied.after, target);
  const usedMaterials = rerollUsed ? [omenRow('Omen_of_Abyssal_Echoes', catalog)].filter(Boolean) : [];
  const appliedSelection = { ...baseSelection, adds: [{ id: selected.option.row.id, values: selected.option.values }] };
  const models = offers.map(offer => ({ type: 'reveal_three_choice', status: 'estimated',
    event: offer.index === 1 ? '亵渎揭示三选一' : '深渊回响重抽整组三选一',
    offerIndex: offer.index, optionCount: offer.options.length, selectedId: offer.selectedId,
    priorityRank: offer.priorityRank,
    options: summarizeRevealOptions(offer.options, target, offer.selectedId, offer.priorityRank),
    evidence: 'PoB2 亵渎揭示三选一机制；候选权重、升阶与数值分布按本地词池估算' }));
  if (hit) return { status: 'available', after: applied.after, selection: appliedSelection,
    models, materials: usedMaterials, targetHit: true };

  const recovery = reapplyDesecration(applied.after, item, catalog, actions, random, parent);
  if (recovery.error) return recovery.error;
  models.push({ type: 'reveal_recovery', status: recovery.recovery.candidateIds.length > 1 ? 'estimated' : 'known',
    event: '光明预兆移除并重新施加亵渎',
    removedId: recovery.recovery.removedInstanceId, boneId: recovery.recovery.boneId,
    removedSide: recovery.recovery.removedSide, side: recovery.recovery.side, omenId: recovery.recovery.omenId,
    candidateIds: recovery.recovery.candidateIds,
    sideProbability: 1 / recovery.recovery.candidateIds.length,
    sideModel: recovery.recovery.candidateIds.length > 1 ? 'estimated_equal_choice' : 'directed',
    evidence: recovery.recovery.omenId
      ? '光明预兆与剥离石精准移除亵渎词，再用原方向辅助预兆重新施加'
      : '光明预兆与剥离石精准移除亵渎词，再按重新施加时的合法占位候选抽取位置' });
  return { status: 'available', after: recovery.after, selection: appliedSelection, models,
    materials: [...usedMaterials, ...recovery.materials], targetHit: false };
}

function randomSelection(item, catalog, action, selection, random, parent, target, actions) {
  if (['corrupt', 'double'].includes(action.kind)) return pending('腐化或摧毁分支概率尚未复核');
  if (action.kind === 'reveal') return randomRevealSelection(item, catalog, action, selection, target, random, parent, actions);

  const auxiliaries = selectedAuxiliaries(selection);
  const baseSelection = auxiliaries.length > 1 ? { omens: auxiliaries } : auxiliaries.length ? { omen: auxiliaries[0] } : {};
  let evaluation = evaluateCraft(item, catalog, action, baseSelection, 'simulation');
  if (evaluation.status !== 'available') return evaluation;
  const models = [];

  if (action.kind === 'fracture') {
    const id = choose(evaluation.targetIds ?? [], random);
    if (!id) return blocked('没有可破裂词缀');
    const result = evaluateCraft(item, catalog, action, { ...baseSelection, targetId: id }, parent);
    if (!result.after) return { status: result.status, reason: result.reason ?? '破裂结果未通过规则复验' };
    return { status: 'available', after: result.after, selection: { ...baseSelection, targetId: id },
      models: [{ type: 'uniform_choice', status: 'known', event: '破裂选择', candidateIds: evaluation.targetIds,
        outcomeId: id, denominator: evaluation.targetIds.length, probability: 1 / evaluation.targetIds.length }] };
  }

  if (action.kind === 'divine') {
    if ((evaluation.unresolvedIds ?? []).length) return pending('存在缺少数值区间的词缀，神圣石抽取分布不完整');
    const rolls = Object.fromEntries((evaluation.targetIds ?? []).map(id => {
      const mod = [...item.implicits, ...item.affixes].find(row => row.instanceId === id);
      return [id, mod.ranges.map(range => randomValue(range, random))];
    }));
    const result = evaluateCraft(item, catalog, action, { ...baseSelection, rolls }, parent);
    if (!result.after) return { status: result.status, reason: result.reason ?? '重掷结果未通过规则复验' };
    return { status: 'available', after: result.after, selection: { ...baseSelection, rolls },
      models: [{ type: 'uniform_value_assumption', status: 'estimated', event: '数值重掷',
        evidence: '按每个分量允许的离散数值等机会抽样，具体游戏分布尚未复核' }] };
  }

  let removeIds = [];
  const removal = evaluation.impact?.removal;
  if (action.kind === 'remove' || (removal?.count > 0 && !evaluation.forcedRemoveId)) {
    const candidateIds = action.kind === 'remove' ? (evaluation.impact?.removal?.candidateIds ?? []) : removal.candidateIds;
    const count = action.kind === 'remove' ? (removal?.count ?? action.removeCount ?? 1) : removal.count;
    if (candidateIds.length < count) return blocked('当前可移除词缀数量不足');
    removeIds = chooseSubset(candidateIds, count, random);
    models.push({ type: 'uniform_subset', status: 'known', event: '随机移除', candidateIds,
      outcomeIds: removeIds, count, probability: 1 / (candidateIds.length < count ? 1
        : combinations(candidateIds.length, count)), evidence: '按当前规则的等机会移除模型' });
  }
  if (evaluation.forcedRemoveId) removeIds = [evaluation.forcedRemoveId];
  if (action.kind === 'rebuild') removeIds = item.affixes.map(mod => mod.instanceId);

  const removeSelection = { ...baseSelection,
    ...(removeIds.length === 1 ? { removeId: removeIds[0] } : removeIds.length > 1 ? { removeIds } : {}) };
  evaluation = evaluateCraft(item, catalog, action, removeSelection, parent);
  if (evaluation.status !== 'available') return evaluation;
  if (action.kind === 'remove') {
    if (!evaluation.after) return { status: evaluation.status, reason: evaluation.reason ?? '移除结果未通过规则复验' };
    return { status: 'available', after: evaluation.after, selection: removeSelection, models };
  }

  const count = evaluation.requiredAdds ?? 0;
  const adds = [];
  for (let index = 0; index < count; index++) {
    const partial = evaluateCraft(item, catalog, action, { ...removeSelection, adds }, parent);
    if (partial.status !== 'available') return partial;
    const listed = availableOptions(partial);
    if (listed.error) return listed.error;
    const draw = drawAddition(listed.rows, action, catalog, random);
    if (draw.error) return draw.error;
    const values = sampleAdd(draw.row, random);
    if (!values) return pending('抽出的数值无法通过词缀范围校验');
    adds.push({ id: draw.row.id, values });
    models.push({ ...draw.model, event: '随机新增词缀', outcomeId: draw.row.id, values });
  }
  const result = evaluateCraft(item, catalog, action, { ...removeSelection, adds }, parent);
  if (!result.after) return { status: result.status, reason: result.reason ?? '随机结果未通过规则复验' };
  return { status: 'available', after: result.after, selection: { ...removeSelection, adds }, models };
}

function combinations(n, k) {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let i = 1; i <= k; i++) result = result * (n - k + i) / i;
  return Math.round(result);
}

function rowId(mod) { return mod.origin?.outcomeId ?? null; }

export function validateSimulationTarget(target, catalog) {
  if (!target || typeof target !== 'object' || Array.isArray(target)) return { status: 'blocked', reason: '请指定模拟期望节点' };
  const allowed = ['requiredAffixes', 'revealPriorities', 'absentInstanceIds', 'affixCount', 'affixCounts', 'corrupted', 'rarity', 'anyOutcome'];
  if (Object.keys(target).some(key => !allowed.includes(key))) return { status: 'blocked', reason: '期望节点包含不支持的条件' };
  if (target.anyOutcome != null && typeof target.anyOutcome !== 'boolean') return { status: 'blocked', reason: '随机抽取模式参数无效' };
  const criteria = target.requiredAffixes ?? [];
  if (!Array.isArray(criteria) || criteria.length > 6) return { status: 'blocked', reason: '期望词缀条件无效' };
  for (const criterion of criteria) {
    if (!criterion || typeof criterion !== 'object' || Array.isArray(criterion)
      || Object.keys(criterion).some(key => !['outcomeIds', 'instanceIds', 'affixType', 'maxTier', 'fractured', 'valueRanges'].includes(key))) {
      return { status: 'blocked', reason: '期望词缀条件无效' };
    }
    const isKnownOutcomeId = id => catalog.byId.has(id) || id === 'unrevealed-prefix' || id === 'unrevealed-suffix';
    if (criterion.outcomeIds != null && (!Array.isArray(criterion.outcomeIds) || !criterion.outcomeIds.length
      || criterion.outcomeIds.some(id => !isKnownOutcomeId(id)))) return { status: 'blocked', reason: '期望词缀编号不属于当前底材词池' };
    if (criterion.instanceIds != null && (!Array.isArray(criterion.instanceIds) || !criterion.instanceIds.length
      || criterion.instanceIds.some(id => typeof id !== 'string' || !id))) return { status: 'blocked', reason: '期望实例编号无效' };
    if (criterion.affixType != null && !['prefix', 'suffix'].includes(criterion.affixType)) return { status: 'blocked', reason: '期望前后缀位置无效' };
    if (criterion.maxTier != null && (!Number.isInteger(criterion.maxTier) || criterion.maxTier < 1 || criterion.maxTier > 20)) {
      return { status: 'blocked', reason: '期望阶级无效' };
    }
    if (criterion.fractured != null && typeof criterion.fractured !== 'boolean') return { status: 'blocked', reason: '破裂状态条件无效' };
    if (criterion.valueRanges != null && (!Array.isArray(criterion.valueRanges)
      || criterion.valueRanges.some(range => !Array.isArray(range) || range.length !== 2
        || !range.every(Number.isFinite) || range[0] > range[1]))) return { status: 'blocked', reason: '数值目标区间无效' };
    if (!criterion.outcomeIds?.length && !criterion.instanceIds?.length && !criterion.affixType) return { status: 'blocked', reason: '期望词缀需要指定词条或前后缀位置' };
  }
  if (target.revealPriorities != null) {
    if (!Array.isArray(target.revealPriorities) || target.revealPriorities.length > 3
      || target.revealPriorities.some((group, index) => !group || typeof group !== 'object' || Array.isArray(group)
        || Object.keys(group).some(key => !['rank', 'criteria'].includes(key))
        || !Number.isInteger(group.rank) || group.rank < 1 || group.rank > 3
        || !Array.isArray(group.criteria) || !group.criteria.length || group.criteria.length > 40)
      || new Set(target.revealPriorities.map(group => group.rank)).size !== target.revealPriorities.length
      || target.revealPriorities.some((group, index, groups) => index > 0 && group.rank <= groups[index - 1].rank)) {
      return { status: 'blocked', reason: '亵渎揭示优先级须按 Top 1、Top 2、Top 3 排列，每组至少选择一条词缀' };
    }
    for (const group of target.revealPriorities) for (const criterion of group.criteria) {
      const checked = validateSimulationTarget({ requiredAffixes: [criterion] }, catalog);
      if (checked.status !== 'available') return checked;
    }
  }
  if (target.affixCounts != null && (!target.affixCounts || typeof target.affixCounts !== 'object'
    || Array.isArray(target.affixCounts) || Object.keys(target.affixCounts).some(k => !['prefix', 'suffix'].includes(k))
    || Object.values(target.affixCounts).some(n => !Number.isInteger(n) || n < 0 || n > 12))) {
    return { status: 'blocked', reason: '期望前后缀数量无效' };
  }
  if (target.affixCount != null && (!Number.isInteger(target.affixCount) || target.affixCount < 0 || target.affixCount > 12)) {
    return { status: 'blocked', reason: '期望词缀总数无效' };
  }
  if (target.corrupted != null && typeof target.corrupted !== 'boolean') return { status: 'blocked', reason: '污染状态条件无效' };
  if (target.absentInstanceIds != null && (!Array.isArray(target.absentInstanceIds)
    || target.absentInstanceIds.some(id => typeof id !== 'string' || !id))) return { status: 'blocked', reason: '期望移除实例条件无效' };
  if (target.rarity != null && !['normal', 'magic', 'rare'].includes(target.rarity)) return { status: 'blocked', reason: '期望稀有度无效' };
  if (!target.anyOutcome && !criteria.length && !target.revealPriorities?.length && !target.absentInstanceIds?.length && target.affixCount == null && !target.affixCounts
      && target.corrupted == null && target.rarity == null) {
    return { status: 'blocked', reason: '期望节点至少需要一项状态或词缀条件' };
  }
  return { status: 'available' };
}

export function simulationTargetMatches(item, target) {
  if (target.absentInstanceIds?.some(id => item.affixes.some(mod => mod.instanceId === id))) return false;
  if (target.affixCount != null && item.affixes.length !== target.affixCount) return false;
  if (target.corrupted != null && item.corrupted !== target.corrupted) return false;
  if (target.rarity != null && item.rarity !== target.rarity) return false;
  if (target.affixCounts) {
    for (const side of ['prefix', 'suffix']) {
      if (target.affixCounts[side] != null && item.affixes.filter(mod => mod.affixType === side).length !== target.affixCounts[side]) return false;
    }
  }
  const used = new Set();
  for (const criterion of target.requiredAffixes ?? []) {
    const match = item.affixes.find(mod => {
      if (used.has(mod.instanceId) || (criterion.outcomeIds?.length && !criterion.outcomeIds.includes(rowId(mod)))
        || (criterion.instanceIds?.length && !criterion.instanceIds.includes(mod.instanceId))) return false;
      if (criterion.affixType && criterion.affixType !== mod.affixType) return false;
      if (criterion.fractured != null && criterion.fractured !== Boolean(mod.fractured)) return false;
      if (criterion.maxTier != null && !(Number.isInteger(mod.tier) && mod.tier <= criterion.maxTier)) return false;
      if (criterion.valueRanges && (criterion.valueRanges.length !== mod.values.length
        || criterion.valueRanges.some(([min, max], i) => mod.values[i] < min || mod.values[i] > max))) return false;
      return true;
    });
    if (!match) return false;
    used.add(match.instanceId);
  }
  if (target.revealPriorities?.length) {
    const hasPriorityMatch = target.revealPriorities.some(group => group.criteria.some(criterion =>
      item.affixes.some(mod => revealCriterionMatches({ ...mod, id: rowId(mod) }, criterion))));
    if (!hasPriorityMatch) return false;
  }
  return true;
}

export function validateSimulationTargetForItem(target, item) {
  const ids = new Set((item?.affixes ?? []).map(mod => mod.instanceId));
  for (const id of target?.absentInstanceIds ?? []) {
    if (!ids.has(id)) return { status: 'blocked', reason: '要追踪移除的词缀不在阶段起始装备上' };
  }
  for (const criterion of target?.requiredAffixes ?? []) {
    if (criterion.instanceIds?.some(id => !ids.has(id))) return { status: 'blocked', reason: '期望锁定或重掷的实例不在阶段起始装备上' };
  }
  return { status: 'available' };
}

export function simulateCraftTrial(item, catalog, action, selection, random, parent = 'simulation', target = {}, actions = []) {
  return randomSelection(item, catalog, action, selection, random, parent, target, actions);
}
