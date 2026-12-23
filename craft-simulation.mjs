import { evaluateCraft } from './craft-rules.mjs';
import { checkValues } from './craft-item.mjs';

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
  if (action.kind === 'desecrate' || action.kind === 'reveal') {
    return { error: pending(action.kind === 'reveal'
      ? '揭示选项、重掷和升阶分布尚未复核'
      : '亵渎前后缀占位的抽取分布尚未复核') };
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

function randomSelection(item, catalog, action, selection, random, parent) {
  if (['corrupt', 'double'].includes(action.kind)) return pending('腐化或摧毁分支概率尚未复核');
  if (action.kind === 'desecrate' || action.kind === 'reveal') return pending(action.kind === 'reveal'
    ? '揭示选项、重掷和升阶分布尚未复核' : '亵渎前后缀占位的抽取分布尚未复核');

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
  const allowed = ['requiredAffixes', 'absentInstanceIds', 'affixCount', 'affixCounts', 'corrupted', 'rarity', 'anyOutcome'];
  if (Object.keys(target).some(key => !allowed.includes(key))) return { status: 'blocked', reason: '期望节点包含不支持的条件' };
  if (target.anyOutcome != null && typeof target.anyOutcome !== 'boolean') return { status: 'blocked', reason: '随机抽取模式参数无效' };
  const criteria = target.requiredAffixes ?? [];
  if (!Array.isArray(criteria) || criteria.length > 6) return { status: 'blocked', reason: '期望词缀条件无效' };
  for (const criterion of criteria) {
    if (!criterion || typeof criterion !== 'object' || Array.isArray(criterion)
      || Object.keys(criterion).some(key => !['outcomeIds', 'instanceIds', 'affixType', 'maxTier', 'fractured', 'valueRanges'].includes(key))) {
      return { status: 'blocked', reason: '期望词缀条件无效' };
    }
    if (criterion.outcomeIds != null && (!Array.isArray(criterion.outcomeIds) || !criterion.outcomeIds.length
      || criterion.outcomeIds.some(id => !catalog.byId.has(id)))) return { status: 'blocked', reason: '期望词缀编号不属于当前底材词池' };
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
  if (!target.anyOutcome && !criteria.length && !target.absentInstanceIds?.length && target.affixCount == null && !target.affixCounts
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

export function simulateCraftTrial(item, catalog, action, selection, random, parent = 'simulation') {
  return randomSelection(item, catalog, action, selection, random, parent);
}
