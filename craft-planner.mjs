import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { craftCatalog, digest, matchesCraftFilter } from './craft-catalog.mjs';
import { buildTemplateItem, capacity, normalizeCraftItem, requireInput, templateConflict } from './craft-item.mjs';
import { craftActions, evaluateCraft, goalMatches, omenCatalog, RULE_VERSION, selectedOmens } from './craft-rules.mjs';
import { describeDraw } from './craft-probability.mjs';
import { equipmentGate, equipmentScope } from './craft-scope.mjs';
import { additionPool, compileRelations, relations } from './craft-effects.mjs';
import { intentScope, listTargets, matchesTarget, resolveIntent, supportsIntent } from './craft-intent.mjs';
import { statCategoryFacets } from './trade-search.mjs';
import { foldSearchText } from './search-fold.mjs';
import { createRandom, simulateCraftTrial, simulationTargetMatches, validateSimulationTarget, validateSimulationTargetForItem, CRAFT_SIMULATION_VERSION } from './craft-simulation.mjs';
import { drawRevealOptions, sampleRevealValues } from './craft-reveal.mjs';

const isPlainObject = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));

function sanitizeLangMap(value) {
  if (!isPlainObject(value)) return null;
  const out = {};
  for (const key of ['en', 'cn', 'tw']) {
    if (typeof value[key] === 'string' && value[key].trim()) out[key] = value[key].trim();
  }
  return Object.keys(out).length ? out : null;
}

function sanitizeRuneNames(value) {
  if (!isPlainObject(value)) return null;
  const out = {};
  for (const [runeKey, labels] of Object.entries(value)) {
    if (typeof runeKey !== 'string' || !runeKey.trim()) continue;
    const clean = sanitizeLangMap(labels);
    if (clean) out[runeKey.trim()] = clean;
  }
  return Object.keys(out).length ? out : null;
}

function sanitizeDisplayMeta(input) {
  if (!isPlainObject(input)) return null;
  const title = typeof input.title === 'string' && input.title.trim() ? input.title.trim() : null;
  const names = sanitizeLangMap(input.names);
  const bases = sanitizeLangMap(input.bases);
  const runeNames = sanitizeRuneNames(input.runeNames);
  if (!title && !names && !bases && !runeNames) return null;
  return {
    ...(title ? { title } : {}),
    ...(names ? { names } : {}),
    ...(bases ? { bases } : {}),
    ...(runeNames ? { runeNames } : {}),
  };
}

function current(plan) {
  return plan.frames[plan.cursor];
}

function view(plan) {
  const frame = current(plan);
  return structuredClone({
    planId: plan.planId, snapshotId: frame.snapshotId, generation: plan.generation,
    revision: plan.revision, rules: { ...plan.catalog.version, ruleVersion: RULE_VERSION }, item: frame.item, step: frame.step,
    display: plan.display ?? null,
    equipmentScope: equipmentScope(frame.item, plan.catalog),
    capacity: capacity(frame.item, plan.catalog), stepCount: plan.cursor, canUndo: plan.cursor > 0,
    omens: plan.omens, materialTotals: materialTotals(plan.frames.slice(1, plan.cursor + 1)),
    canRedo: plan.cursor + 1 < plan.frames.length,
  });
}

function stateDifferences(before, after) {
  const changes = [];
  for (const key of ['rarity', 'itemLevel', 'quality', 'sockets', 'corrupted', 'mirrored',
    'sanctified', 'unidentified', 'destroyed', 'fractured', 'runes']) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      changes.push({ field: key, before: before[key], after: after[key] });
    }
  }
  const beforeMods = new Map([...before.implicits, ...before.affixes].map(mod => [mod.instanceId, mod]));
  const afterMods = new Map([...after.implicits, ...after.affixes].map(mod => [mod.instanceId, mod]));
  const removed = [...beforeMods].filter(([id]) => !afterMods.has(id)).map(([, mod]) => mod);
  const added = [...afterMods].filter(([id]) => !beforeMods.has(id)).map(([, mod]) => mod);
  const modified = [...beforeMods].flatMap(([id, mod]) => {
    const next = afterMods.get(id);
    return next && JSON.stringify(mod) !== JSON.stringify(next) ? [{ instanceId: id, before: mod, after: next }] : [];
  });
  return { removed, added, modified, states: changes };
}

function materialTotals(frames) {
  const totals = new Map();
  for (const { step } of frames) for (const material of step.materials) {
    const prev = totals.get(material.id);
    if (prev) prev.quantity += material.quantity;
    else totals.set(material.id, { ...material });
  }
  return [...totals.values()];
}

function history(plan, request) {
  const { offset = 0, limit = 25 } = request;
  requireInput(Number.isInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit > 0 && limit <= 100,
    '历史分页无效');
  return {
    planId: plan.planId, cursor: plan.cursor, generation: plan.generation, revision: plan.revision,
    total: plan.frames.length, offset, limit, snapshotId: current(plan).snapshotId,
    materialTotals: materialTotals(plan.frames.slice(1, plan.cursor + 1)),
    frames: plan.frames.slice(offset, offset + limit).map((frame, position) => ({
      index: offset + position, snapshotId: frame.snapshotId, item: frame.item, step: frame.step,
      isCurrent: offset + position === plan.cursor, isRedo: offset + position > plan.cursor,
    })),
  };
}

function compare(plan, request) {
  const from = plan.frames.find(frame => frame.snapshotId === request.fromSnapshotId);
  const to = plan.frames.find(frame => frame.snapshotId === request.toSnapshotId);
  requireInput(from && to, '找不到要对比的制作快照', 404);
  const first = plan.frames.indexOf(from), last = plan.frames.indexOf(to);
  const between = plan.frames.slice(Math.min(first, last) + 1, Math.max(first, last) + 1);
  return {
    direction: first > last ? 'backward' : 'forward', materialTotals: materialTotals(between),
    planId: plan.planId, fromSnapshotId: from.snapshotId, toSnapshotId: to.snapshotId,
    from: from.item, to: to.item, changes: stateDifferences(from.item, to.item),
    steps: between.map(frame => frame.step),
  };
}

const revisionOf = catalog => digest([RULE_VERSION, catalog.version, catalog.base]);
function resolveBase(input, ctx, registry) {
  requireInput(input && typeof input === 'object' && !Array.isArray(input), '请提供装备或底材');
  const slug = input.slug ?? input.affixData?.slug;
  return craftCatalog(ctx, { slug, baseName: input.baseName }, registry);
}

function createPlan(input, ctx, planId, registry, template) {
  const catalog = resolveBase(input, ctx, registry);
  requireInput(catalog && (!input.baseName || catalog.base), '底材与分类不对应或缺少词池');
  if (template !== undefined) {
    const gate = equipmentGate({ slug: catalog.slug }, catalog);
    requireInput(!gate, gate?.reason, 422);
  }
  const item = template === undefined ? normalizeCraftItem(input, catalog) : buildTemplateItem(input, template, catalog);
  const revision = revisionOf(catalog);
  const display = sanitizeDisplayMeta(input);
  const frame = { item, snapshotId: digest([revision, item]), step: null };
  const actions = craftActions(catalog);
  return { planId, catalog, revision, display, actions, omens: omenCatalog(actions, catalog.registry), generation: 0, cursor: 0, frames: [frame] };
}

function evaluate(plan, request) {
  const act = plan.actions.find(a => a.id === request.actionId);
  requireInput(act, '当前底材没有该制作动作');
  const { item, snapshotId } = current(plan);
  return evaluateCraft(item, plan.catalog, act, request.selection, snapshotId);
}

function checkState(plan, request, ctx) {
  const { item, snapshotId } = current(plan);
  if (request) {
    requireInput(request.snapshotId === snapshotId && request.revision === plan.revision
      && request.generation === plan.generation, '装备快照或规则已变化，请重新预览', 409);
  }
  const catalog = craftCatalog(ctx, item, plan.catalog.registry);
  requireInput(catalog && revisionOf(catalog) === plan.revision, '底材或词库已更新，请重新建立规划', 409);
}

const summary = ({ results, ...act }) => ({ ...act, branchCount: results?.length ?? 0 });
function countByStatus(rows) {
  const counts = { total: rows.length, available: 0, pending: 0, blocked: 0 };
  for (const row of rows) counts[row.status]++;
  return counts;
}

function materialMatches(act, query) {
  return !query || Object.values(act.names ?? {}).some(name => foldSearchText(name).includes(foldSearchText(query)));
}

// Facet counts describe the whole matching list, before side selection and pagination.
function countSides(rows) {
  const counts = { prefix: 0, suffix: 0 };
  for (const row of rows) if (Object.hasOwn(counts, row.affixType)) counts[row.affixType]++;
  return counts;
}

function listCraftTargets(plan, { operation = 'add', filter = {} }) {
  requireInput(filter && typeof filter === 'object' && !Array.isArray(filter), '词缀筛选格式无效');
  const { item } = current(plan);
  requireInput(Object.keys(filter).every(key => ['query','statCategory','family','affixType','offset','limit'].includes(key)),
    '目标列表筛选条件无效');
  const options = listTargets(operation, item, plan.catalog, filter);
  const all = operation === 'add' && filter.affixType
    ? listTargets(operation, item, plan.catalog, { ...filter, affixType: undefined }) : options;
  return { operation, snapshotId: current(plan).snapshotId, equipmentScope: equipmentScope(item, plan.catalog),
    ...(operation === 'add' ? { sideCounts: countSides(all) } : {}),
    ...page(options, filter) };
}

function candidates(plan, intent, materialQuery) {
  return plan.actions.filter(act => supportsIntent(act, plan.catalog, intent) && materialMatches(act, materialQuery));
}

export function listCraftActions(plan, { selection, materialQuery, intent, availableOnly = false } = {}) {
  const { item } = current(plan);
  const request = resolveIntent(intent, item, plan.catalog);
  requireInput(typeof availableOnly === 'boolean', '仅显示可用的参数格式无效');
  const shortlist = candidates(plan, request, materialQuery);
  const actions = shortlist.map(act => {
    const evaluation = evaluateCraft(item, plan.catalog, act, selection, '', false);
    const scope = intentScope(item, evaluation, request);
    const omenIds = plan.omens.filter(omen => omen.actionIds.includes(act.id)).map(omen => omen.id);
    return { ...summary(act), rarityMatch: act.rarity.includes(item.rarity), ...scope, omenIds,
      requiredSelection: scope.status === 'available' ? evaluation.requiredSelection : undefined };
  }).filter(act => !availableOnly || act.status === 'available');
  const directed = actions.filter(a => ['essence', 'alloy'].includes(a.group));
  return { equipmentScope: equipmentScope(item, plan.catalog), actions, candidateCount: shortlist.length, omens: plan.omens, counts: countByStatus(actions), directed: {
    ...countByStatus(directed), rarityMatch: directed.filter(a => a.rarityMatch).length,
  } };
}

// Test each compatible modifier against this snapshot and the existing selection.
// The directory on the plan describes compatibility only and never changes.
function listCraftAuxiliaries(plan, { actionId, intent, selection = {}, availableOnly = false }) {
  const act = plan.actions.find(a => a.id === actionId);
  requireInput(act, '当前底材没有该主动作');
  requireInput(typeof availableOnly === 'boolean', '仅显示可用的参数格式无效');
  const { item } = current(plan);
  const request = resolveIntent(intent, item, plan.catalog);
  const evaluate = sel => evaluateCraft(item, plan.catalog, act, sel, '', false);
  const base = evaluate(selection);
  const matches = supportsIntent(act, plan.catalog, request);
  const ids = selectedOmens(selection);
  const compatible = plan.omens.filter(row => row.actionIds.includes(actionId));
  const auxiliaries = compatible.map(row => {
    const selected = ids.includes(row.id);
    const summary = { ...row, selected };
    if (!matches) return { ...summary, status: 'blocked', reason: '主动作不支持所选操作或目标' };
    if (!selected && ids.length === 2) {
      return { ...summary, status: 'blocked', reason: '最多选择两个不同的预兆' };
    }
    const evaluation = selected ? base : evaluate({ ...selection, omen: undefined, omens: [...ids, row.id] });
    const scope = intentScope(item, evaluation, request);
    return { ...summary, ...scope, possibleLossIds: evaluation.possibleLossIds ?? [],
      requiredSelection: scope.status === 'available' ? evaluation.requiredSelection : undefined };
  }).filter(row => !availableOnly || row.status === 'available');
  return { actionId, equipmentScope: equipmentScope(item, plan.catalog), auxiliaries,
    candidateCount: compatible.length, counts: countByStatus(auxiliaries) };
}

function page(options, { offset = 0, limit = 40 }) {
  requireInput(Number.isInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit >= 1 && limit <= 200,
    '分页位置须为非负整数，每页允许 1 至 200 条');
  return { total: options.length, offset, limit, options: options.slice(offset, offset + limit) };
}

const statusOrder = { available: 0, pending: 1, blocked: 2 };
const bestFirst = (a, b) => statusOrder[a.status] - statusOrder[b.status];

function templateOptions({ item: input, template = [], filter = {} }, ctx, registry) {
  const catalog = resolveBase(input, ctx, registry);
  if (!catalog?.base) return { status: 'pending', reason: '此底材缺少已匹配的词池，请选择其他底材' };
  const gate = equipmentGate({ slug: catalog.slug }, catalog);
  if (gate) return gate;
  const item = buildTemplateItem(input, template, catalog);
  requireInput(filter && typeof filter === 'object' && !Array.isArray(filter), '起始词缀筛选无效');
  requireInput(Object.keys(filter).every(key => ['query', 'family', 'statCategory', 'statCategories', 'affixType', 'offset', 'limit'].includes(key)),
    '起始词缀筛选条件无效');
  const { affixType, statCategory, statCategories, ...search } = filter;
  requireInput(statCategories == null || (Array.isArray(statCategories) && statCategories.every(id => typeof id === 'string')),
    '起始词缀分类筛选无效');
  const selectedCats = [...new Set([...(statCategories ?? []), ...(statCategory ? [statCategory] : [])].filter(Boolean))];
  const matchesCategory = row => !selectedCats.length || selectedCats.some(id => row.categoryIds.includes(id));
  const available = [...catalog.byId.values()].filter(row => matchesCraftFilter(row, search)
    && !templateConflict(item, row, catalog));
  const sideCounts = countSides(available.filter(matchesCategory));
  const matches = available.filter(row => !affixType || row.affixType === affixType);
  const categories = statCategoryFacets(matches).filter(c => c.count);
  const result = page(matches.filter(matchesCategory), filter);
  return { status: 'available', item, capacity: capacity(item, catalog), sideCounts, categories, ...result,
    options: result.options.map(row => ({ ...row, sourceNames: catalog.directed.get(row.material)?.names })) };
}

function unavailableOptions(act, catalog, { status, reason }) {
  return additionPool(act, catalog).map(row => ({ ...row, status, reason,
    removeIds: [], removableSets: [], chance: null }));
}

export function listCraftOutcomes(plan, request) {
  const { after, options, ...result } = evaluate(plan, request);
  const filter = request.filter ?? {};
  const intent = filter.targetId == null ? null : resolveIntent({ operation: 'add', targetId: filter.targetId,
    affixType: filter.affixType || undefined }, current(plan).item, plan.catalog);
  const { statCategory, availableOnly, affixType, ...search } = filter;
  // A blocked step still has a source list. Keep these read-only entries
  // separate from the evaluated pool and from the event denominator.
  const act = plan.actions.find(candidate => candidate.id === request.actionId);
  const rows = !options.length && result.status !== 'available' && act.effects.add
    ? unavailableOptions(act, plan.catalog, result) : options;
  const allSides = rows.filter(row => (!intent || matchesTarget(row, intent)) && matchesCraftFilter(row, search));
  const matches = affixType ? allSides.filter(row => row.affixType === affixType) : allSides;
  const sideCounts = countSides(allSides.filter(row => row.status === 'available'
    && (!statCategory || row.categoryIds.includes(statCategory))));
  const categories = statCategoryFacets(matches);
  const selected = matches.filter(row => !statCategory || row.categoryIds.includes(statCategory));
  const counts = countByStatus(selected);
  const filtered = selected.filter(row => !availableOnly || row.status === 'available').sort(bestFirst);
  return { ...result, equipmentScope: equipmentScope(current(plan).item, plan.catalog), complete: Boolean(after), counts, sideCounts, categories, ...page(filtered, filter) };
}

export function findCraftActionsForGoal(plan, { goal, selection = {} }) {
  requireInput(goal && typeof goal === 'object' && !Array.isArray(goal)
    && (!goal.scope || goal.scope === 'affix'), '反查目标限单条新增词缀');
  requireInput(Object.keys(goal).every(key => ['query', 'materialQuery', 'statCategory', 'affixType', 'family', 'min', 'max', 'component', 'scope', 'targetId'].includes(key)),
    '反查包含未支持的目标条件');
  const { item } = current(plan);
  const matches = [];
  const intent = resolveIntent({ operation: 'add', affixType: goal.affixType || undefined, targetId: goal.targetId }, item, plan.catalog);
  for (const act of candidates(plan, intent, goal.materialQuery)) {
    if (act.effects.add === 'placeholder') continue;
    const evaluation = evaluateCraft(item, plan.catalog, act, selection);
    // A directed source may match its exact name. Generic currency names
    // never turn a keyword into a match for the entire ordinary pool.
    const exactMaterial = act.results && goal.query && Object.values(act.names ?? {})
      .some(name => foldSearchText(name) === foldSearchText(goal.query));
    let rows = evaluation.requiredRarity && act.results
      ? unavailableOptions(act, plan.catalog, evaluation) : evaluation.options;
    if (intent.targetId) {
      rows = rows.filter(row => matchesTarget(row, intent));
      if (!rows.length) {
        const scope = intentScope(item, evaluation, intent);
        rows = unavailableOptions(act, plan.catalog, scope).filter(row => matchesTarget(row, intent));
      }
    }
    const options = goalMatches(rows, exactMaterial ? { ...goal, query: '' } : goal).sort(bestFirst);
    if (!options.length) continue;
    const best = options[0];
    const valid = options.filter(row => row.status === 'available');
    const chance = valid.length && evaluation.draw ? describeDraw(evaluation.draw, valid.map(row => row.id)) : null;
    if (chance) {
      chance.partialRanges = valid.some(row => row.targetRange && row.targetRange.some((v, i) =>
        v !== row.ranges[goal.component ?? 0][i]));
      // Row probability covers only selecting the modifier. Its roll can still miss.
      if (chance.partialRanges) {
        chance.status = 'pending';
        chance.probability = null;
        chance.reason = '匹配词缀后仍有部分数值不满足目标，数值分布待核';
      }
    }
    matches.push({ ...summary(act), actionStatus: evaluation.status, status: best.status, reason: evaluation.requiredRarity ? evaluation.reason : best.reason,
      requiredRarity: evaluation.requiredRarity, options, chance, impact: evaluation.impact,
      warnings: evaluation.warnings, possibleLossIds: evaluation.possibleLossIds });
  }
  return { equipmentScope: equipmentScope(item, plan.catalog), actions: matches.sort(bestFirst), counts: countByStatus(matches) };
}

export function previewCraftStep(plan, request) {
  const { after, options, ...result } = evaluate(plan, request);
  if (!after) return { ...result, complete: false, reason: result.reason ?? '请指定完整的制作结果' };
  const { item, snapshotId } = current(plan);
  const selection = request.selection ?? {};
  const act = plan.actions.find(candidate => candidate.id === request.actionId);
  const materialUse = act.role === 'step' ? null : { id: act.id, names: act.names, quantity: 1 };
  const triggered = selectedOmens(selection).map(id => plan.omens.find(o => o.id === id));
  const changes = stateDifferences(item, after);
  const step = {
    actionId: request.actionId, selection, revision: plan.revision, parentId: snapshotId,
    materialUse, omen: triggered.length === 1 ? triggered[0] : null, omens: triggered,
    materials: [materialUse, ...triggered.map(({ id, names }) => ({ id, names, quantity: 1 }))].filter(Boolean),
    probability: result.probability, changes, impact: result.impact,
    removed: changes.removed, added: changes.added, changed: changes.modified,
    warnings: result.warnings,
  };
  const nextId = digest([step, after]);
  // Derived evidence must not invalidate existing v4 snapshots during replay.
  step.pathChance = result.pathChance;
  const previewId = digest([plan.sessionId, plan.planId, plan.generation, nextId]);
  return { ...result, complete: true, previewId, next: { snapshotId: nextId, item: after, step } };
}

export function applyCraftStep(plan, request) {
  const preview = previewCraftStep(plan, request);
  requireInput(preview.complete, preview.reason, 422);
  requireInput(preview.previewId === request.previewId, '预览内容已变更，请重新预览', 409);
  plan.frames.splice(plan.cursor + 1, Infinity, preview.next);
  plan.cursor++;
  plan.generation++;
  return view(plan);
}

// Store path factors for analysis. Replay always recomputes them from choices.
function buildSimulationCommitFrame(plan, simulation) {
  const { item: beforeItem, snapshotId } = current(plan);
  const afterItem = structuredClone(simulation.item);
  const action = plan.actions.find(row => row.id === simulation.actionId)
    ?? simulation.actions.find(row => row.id === simulation.actionId);
  const materialList = [...simulation.materials.values()].map(m => structuredClone(m));
  const primaryMat = action && action.role !== 'step'
    ? (materialList.find(m => m.id === action.id) ?? { id: action.id, names: action.names, quantity: 1 })
    : null;
  const triggeredIds = selectedOmens(simulation.selection ?? {});
  const triggered = triggeredIds.map(id => plan.omens.find(o => o.id === id)).filter(Boolean);
  const changes = stateDifferences(beforeItem, afterItem);
  const simSummary = {
    simulationId: simulation.simulationId,
    mode: simulation.target?.anyOutcome ? 'single_roll' : 'targeted',
    status: simulation.status,
    targetHit: simulation.status === 'complete',
    attemptCount: simulation.attemptCount,
    baseUnitsUsed: simulation.baseUnitsUsed,
    seed: simulation.seed,
    stageCount: simulation.stages.length,
    actionId: simulation.actionId,
    materials: materialList,
    target: structuredClone(simulation.target),
  };
  const step = {
    actionId: simulation.actionId,
    selection: structuredClone(simulation.selection ?? {}),
    revision: plan.revision,
    parentId: snapshotId,
    materialUse: primaryMat,
    omen: triggered.length === 1 ? triggered[0] : null,
    omens: triggered,
    materials: materialList,
    probability: null,
    changes,
    impact: null,
    removed: changes.removed,
    added: changes.added,
    changed: changes.modified,
    warnings: [],
    simulation: simSummary,
  };
  const nextId = digest([step, afterItem]);
  return { snapshotId: nextId, item: afterItem, step };
}

function persistPlan(dir, plan) {
  if (!dir) return;
  const { planId, revision, generation, cursor, frames, display } = plan;
  const journal = { planId, revision, generation, cursor, initial: frames[0],
    ...(display ? { display } : {}),
    steps: frames.slice(1).map(({ snapshotId, step }) => (
      step.simulation
        ? { snapshotId, kind: 'simulation', simulationId: step.simulation.simulationId }
        : { snapshotId, actionId: step.actionId, selection: step.selection, pathChance: step.pathChance }
    )) };
  const file = join(dir, planId + '.json');
  const temp = file + '.' + plan.sessionId + '.tmp';
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(temp, JSON.stringify(journal));
    renameSync(temp, file);
  } catch {
    try { unlinkSync(temp); } catch { /* no pending write */ }
    requireInput(false, '制作规划未保存，请检查本地数据目录是否可写', 503);
  }
}

function readPlan(dir, planId, ctx, sessionId, registry, resolveSimulation = null) {
  if (!dir || typeof planId !== 'string' || !/^craft-[0-9a-f-]{36}$/.test(planId)) return null;
  try {
    const saved = JSON.parse(readFileSync(join(dir, planId + '.json'), 'utf8'));
    const { initial, revision, cursor, generation, steps } = saved;
    requireInput(planId === saved.planId && initial.snapshotId === digest([revision, initial.item])
      && Number.isSafeInteger(cursor) && cursor >= 0 && cursor <= steps.length
      && Number.isSafeInteger(generation) && generation >= steps.length, '制作规划记录不完整', 409);
    const catalog = craftCatalog(ctx, initial.item, registry);
    requireInput(catalog && revision === revisionOf(catalog), '底材或规则已更新，请重新建立规划', 409);
    const actions = craftActions(catalog);
    const plan = { planId, sessionId, revision, display: sanitizeDisplayMeta(saved.display), catalog, actions, omens: omenCatalog(actions, catalog.registry),
      cursor: 0, generation, frames: [initial] };
    for (const step of steps) {
      if (step.kind === 'simulation') {
        const sim = resolveSimulation ? resolveSimulation(step.simulationId, ctx) : null;
        requireInput(sim && sim.sourcePlanId === plan.planId
          && sim.sourceSnapshotId === current(plan).snapshotId
          && sim.attemptCount > 0, '随机模拟步骤无法按原结果重放', 409);
        const next = buildSimulationCommitFrame(plan, sim);
        requireInput(next.snapshotId === step.snapshotId, '随机模拟步骤校验不一致', 409);
        plan.frames.push(next);
        plan.cursor++;
        continue;
      }
      const preview = previewCraftStep(plan, step);
      requireInput(preview.complete && preview.next.snapshotId === step.snapshotId, '制作步骤无法按原结果重放', 409);
      plan.frames.push(preview.next);
      plan.cursor++;
    }
    plan.cursor = cursor;
    return plan;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    if (error.status === 409) throw error;
    requireInput(false, '制作规划无法读取或重放，已保留原记录', 409);
  }
}

export function createCraftWorkspace({ maxPlans = 32, storageDir, relationData } = {}) {
  const registry = relationData === undefined ? relations : compileRelations(relationData);
  const plans = new Map();
  const simulations = new Map();
  const revealOffers = new Map();
  const sessionId = randomUUID();
  function cache(plan) {
    plans.delete(plan.planId);
    if (plans.size >= maxPlans) plans.delete(plans.keys().next().value);
    plans.set(plan.planId, plan);
  }
  function simulationView(simulation) {
    return structuredClone({
      simulationId: simulation.simulationId, sourcePlanId: simulation.sourcePlanId,
      sourceSnapshotId: simulation.sourceSnapshotId, revision: simulation.revision,
      actionId: simulation.actionId, target: simulation.target, resetOnMiss: simulation.resetOnMiss,
      stageIndex: simulation.stageIndex, stages: simulation.stages.map(({ actionId, target, resetOnMiss }) => ({ actionId, target, resetOnMiss })),
      seed: simulation.seed, item: simulation.item, initialItem: simulation.initialItem,
      actions: simulation.actions.map(({ results, ...action }) => action),
      omens: omenCatalog(simulation.actions, simulation.catalog.registry),
      attemptCount: simulation.attemptCount, status: simulation.status, reason: simulation.reason ?? null,
      baseUnitsUsed: simulation.baseUnitsUsed, materialTotals: [...simulation.materials.values()],
      attempts: simulation.attempts,
    });
  }
  function revealOptionsView(rows, rng, guaranteedPool = null) {
    const drawn = drawRevealOptions(rows, rng, { guaranteedPool });
    if (!drawn) return null;
    const options = [];
    for (const entry of drawn) {
      const values = sampleRevealValues(entry.row, rng);
      if (!values) return null;
      options.push({ id: entry.row.id, affixType: entry.row.affixType,
        tier: entry.row.tier ?? null, level: entry.row.level ?? null,
        values, ranges: entry.row.ranges, templates: entry.row.templates,
        weight: entry.row.weight, drawIndex: entry.drawIndex,
        guaranteedPool: entry.guaranteedPool ?? null, isGuaranteedPool: Boolean(entry.isGuaranteedPool) });
    }
    return options;
  }
  function validateRevealContext(plan, offer) {
    requireInput(offer && offer.planId === plan.planId, '揭示候选不存在或已失效', 404);
    requireInput(offer.snapshotId === current(plan).snapshotId && offer.generation === plan.generation
      && offer.revision === plan.revision, '装备快照或词库已变化，请重新生成揭示候选', 409);
  }
  function startRevealOffer(plan, request) {
    requireInput(Object.keys(request).every(key => ['planId', 'snapshotId', 'generation', 'revision', 'actionId', 'selection', 'seed'].includes(key)),
      '揭示候选请求包含未知字段');
    const action = plan.actions.find(row => row.id === request.actionId && row.kind === 'reveal');
    requireInput(action, '当前装备没有可用的亵渎揭示步骤', 422);
    const selection = request.selection ?? {};
    requireInput(selection && typeof selection === 'object' && !Array.isArray(selection)
      && Object.keys(selection).every(key => ['omen', 'omens'].includes(key)), '揭示候选只接受辅助预兆');
    const evaluation = evaluateCraft(current(plan).item, plan.catalog, action, selection,
      plan.planId + ':manual-reveal:' + plan.generation, false);
    requireInput(evaluation.status === 'available', evaluation.reason ?? '当前装备不能揭示', 422);
    const coverage = plan.catalog.normalCoverage;
    requireInput(coverage && coverage.mapped === coverage.total && coverage.total > 0 && plan.catalog.exclusive?.length,
      '普通或专属亵渎词池覆盖未完整核实，不能生成三选一', 422);
    const pendingCount = (evaluation.options ?? []).filter(row => row.status === 'pending').length;
    requireInput(!pendingCount, '揭示候选中包含待核词缀，不能生成完整三选一', 422);
    const rows = (evaluation.options ?? []).filter(row => row.status === 'available');
    requireInput(rows.length >= 3, '当前装备状态下不足 3 条合法揭示结果', 422);
    const seed = request.seed == null ? Number.parseInt(randomUUID().replaceAll('-', '').slice(0, 8), 16) >>> 0 : request.seed;
    requireInput(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff, '随机种子须为 32 位非负整数');
    const rng = createRandom(seed);
    const guaranteedPool = selectedOmens(selection).map(id => plan.catalog.registry.auxiliaries[id]?.effect?.revealGuaranteedPool).find(Boolean) ?? null;
    const options = revealOptionsView(rows, rng, guaranteedPool);
    requireInput(options?.length === 3, '揭示词池的权重或数值范围不完整', 422);
    const offerId = 'craftreveal-' + randomUUID();
    const offer = { offerId, planId: plan.planId, snapshotId: current(plan).snapshotId,
      generation: plan.generation, revision: plan.revision, actionId: action.id,
      selection: structuredClone(selection), rows, rng, options, previousOptions: [],
      echoAvailable: selectedOmens(selection).includes('Omen_of_Abyssal_Echoes') && evaluation.revealRerolls > 0,
      echoUsed: false, rerolled: false };
    revealOffers.set(offerId, offer);
    return structuredClone({ offerId, snapshotId: offer.snapshotId, actionId: action.id,
      options, echoAvailable: offer.echoAvailable, echoUsed: false, rerolled: false });
  }
  function rerollRevealOffer(plan, request) {
    requireInput(Object.keys(request).every(key => ['planId', 'snapshotId', 'generation', 'revision', 'offerId'].includes(key)),
      '揭示重抽请求包含未知字段');
    const offer = revealOffers.get(request.offerId);
    validateRevealContext(plan, offer);
    requireInput(offer.echoAvailable && !offer.rerolled, '深渊回响只能重抽整组三条一次', 422);
    const guaranteedPool = selectedOmens(offer.selection).map(id => plan.catalog.registry.auxiliaries[id]?.effect?.revealGuaranteedPool).find(Boolean) ?? null;
    const options = revealOptionsView(offer.rows, offer.rng, guaranteedPool);
    requireInput(options?.length === 3, '深渊回响重抽结果不完整', 422);
    offer.previousOptions = offer.options;
    offer.options = options;
    offer.rerolled = true;
    offer.echoUsed = true;
    return structuredClone({ offerId: offer.offerId, snapshotId: offer.snapshotId,
      actionId: offer.actionId, options, previousOptions: offer.previousOptions,
      echoAvailable: false, echoUsed: true, rerolled: true });
  }
  function selectRevealOffer(plan, request) {
    requireInput(Object.keys(request).every(key => ['planId', 'snapshotId', 'generation', 'revision', 'offerId', 'outcomeId'].includes(key)),
      '揭示选项请求包含未知字段');
    const offer = revealOffers.get(request.offerId);
    validateRevealContext(plan, offer);
    const option = offer.options.find(row => row.id === request.outcomeId);
    requireInput(option, '所选词缀不属于当前揭示候选', 422);
    let omenIds = selectedOmens(offer.selection);
    if (!offer.echoUsed) omenIds = omenIds.filter(id => id !== 'Omen_of_Abyssal_Echoes');
    const selection = { ...(omenIds.length > 1 ? { omens: omenIds } : omenIds.length ? { omen: omenIds[0] } : {}),
      adds: [{ id: option.id, values: option.values }] };
    const actionRequest = { planId: plan.planId, snapshotId: offer.snapshotId, generation: offer.generation,
      revision: offer.revision, actionId: offer.actionId, selection };
    const preview = previewCraftStep(plan, actionRequest);
    requireInput(preview.complete && preview.previewId, preview.reason ?? '揭示结果没有通过规则复验', 422);
    const updated = { ...plan, frames: plan.frames.slice() };
    const result = applyCraftStep(updated, { ...actionRequest, previewId: preview.previewId });
    revealOffers.delete(offer.offerId);
    persistPlan(storageDir, updated);
    cache(updated);
    return result;
  }
  function saveSimulation(simulation) {
    if (!storageDir) return;
    const dir = join(storageDir, 'simulations');
    const file = join(dir, simulation.simulationId + '.json');
    const temp = file + '.tmp';
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(temp, JSON.stringify({ version: CRAFT_SIMULATION_VERSION,
        simulationId: simulation.simulationId, sourcePlanId: simulation.sourcePlanId,
        sourceSnapshotId: simulation.sourceSnapshotId, revision: simulation.revision,
        initialItem: simulation.initialItem, actionId: simulation.actionId,
        selection: simulation.selection, target: simulation.target, resetOnMiss: simulation.resetOnMiss,
        stageIndex: simulation.stageIndex, stages: simulation.stages,
        seed: simulation.seed, rngState: simulation.rng.state, attemptCount: simulation.attemptCount,
        item: simulation.item, status: simulation.status, reason: simulation.reason ?? null,
        baseUnitsUsed: simulation.baseUnitsUsed, materials: [...simulation.materials.values()],
        attempts: simulation.attempts }));
      renameSync(temp, file);
    } catch {
      try { unlinkSync(temp); } catch { /* no pending write */ }
      requireInput(false, '模拟记录未保存，请检查本地数据目录是否可写', 503);
    }
  }
  function startSimulation(plan, request) {
    requireInput(Object.keys(request).every(key => ['planId', 'snapshotId', 'generation', 'revision',
      'actionId', 'selection', 'target', 'seed', 'resetOnMiss'].includes(key)), '模拟启动请求包含未知字段');
    const action = plan.actions.find(row => row.id === request.actionId);
    requireInput(action, '当前底材没有该制作动作');
    const selection = request.selection ?? {};
    requireInput(selection && typeof selection === 'object' && !Array.isArray(selection)
      && Object.keys(selection).every(key => ['omen', 'omens'].includes(key)), '随机模拟只接受辅助预兆选择，结果由模拟器抽取');
    const readiness = evaluateCraft(current(plan).item, plan.catalog, action, selection, 'simulation-start', false);
    requireInput(readiness.status === 'available', readiness.reason ?? '当前装备不满足模拟动作条件', 422);
    requireInput(request.resetOnMiss == null || typeof request.resetOnMiss === 'boolean', '失败后重置选项无效');
    const targetStatus = validateSimulationTarget(request.target, plan.catalog);
    requireInput(targetStatus.status === 'available', targetStatus.reason, 422);
    const seed = request.seed == null ? (Number.parseInt(randomUUID().replaceAll('-', '').slice(0, 8), 16) >>> 0)
      : request.seed;
    requireInput(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff, '随机种子须为 32 位非负整数');
    const simulationId = 'craftsim-' + randomUUID();
    const initialItem = structuredClone(current(plan).item);
    const itemTargetStatus = validateSimulationTargetForItem(request.target, initialItem);
    requireInput(itemTargetStatus.status === 'available', itemTargetStatus.reason, 422);
    const simulation = { simulationId, sourcePlanId: plan.planId, sourceSnapshotId: current(plan).snapshotId,
      revision: plan.revision, catalog: plan.catalog, actions: plan.actions,
      initialItem, item: structuredClone(initialItem), actionId: action.id,
      selection: structuredClone(selection), target: structuredClone(request.target),
      resetOnMiss: Boolean(request.resetOnMiss), stages: [{ actionId: action.id, selection: structuredClone(selection),
        target: structuredClone(request.target), resetOnMiss: Boolean(request.resetOnMiss), startItem: structuredClone(initialItem) }],
      stageIndex: 0, seed, rng: createRandom(seed),
      attemptCount: 0, attempts: [], materials: new Map(), baseUnitsUsed: 1,
      status: 'ready', reason: null };
    simulations.set(simulationId, simulation);
    saveSimulation(simulation);
    return simulationView(simulation);
  }
  function loadSimulation(simulationId, ctx) {
    if (simulations.has(simulationId)) return simulations.get(simulationId);
    if (!storageDir || typeof simulationId !== 'string' || !/^craftsim-[0-9a-f-]{36}$/.test(simulationId)) return null;
    try {
      const saved = JSON.parse(readFileSync(join(storageDir, 'simulations', simulationId + '.json'), 'utf8'));
      requireInput(saved.version === CRAFT_SIMULATION_VERSION && saved.simulationId === simulationId,
        '模拟记录版本或编号无效', 409);
      const catalog = craftCatalog(ctx, saved.initialItem, registry);
      requireInput(catalog && revisionOf(catalog) === saved.revision, '底材或规则已更新，模拟记录不能继续', 409);
      const actions = craftActions(catalog);
      const action = actions.find(row => row.id === saved.actionId);
      requireInput(action && Number.isSafeInteger(saved.seed) && saved.seed >= 0 && saved.seed <= 0xffffffff
        && Number.isSafeInteger(saved.attemptCount) && saved.attemptCount >= 0
        && Array.isArray(saved.attempts) && saved.attempts.length === saved.attemptCount,
      '模拟记录内容不完整', 409);
      const targetStatus = validateSimulationTarget(saved.target, catalog);
      requireInput(targetStatus.status === 'available', targetStatus.reason, 409);
      requireInput(Array.isArray(saved.stages) && saved.stages.length > 0
        && Number.isInteger(saved.stageIndex) && saved.stageIndex >= 0 && saved.stageIndex < saved.stages.length,
      '模拟阶段记录无效', 409);
      for (const stage of saved.stages) {
        requireInput(actions.some(row => row.id === stage.actionId)
          && validateSimulationTarget(stage.target, catalog).status === 'available'
          && validateSimulationTargetForItem(stage.target, stage.startItem).status === 'available'
          && stage.selection && typeof stage.selection === 'object' && !Array.isArray(stage.selection),
        '模拟阶段无法按当前规则复验', 409);
      }
      const simulation = { ...saved, catalog, actions, rng: createRandom(saved.seed),
        materials: new Map(), attempts: [], item: structuredClone(saved.initialItem),
        attemptCount: 0, baseUnitsUsed: 1, status: 'ready', reason: null, stageIndex: 0 };
      for (const expected of saved.attempts) {
        if (expected.stageIndex !== simulation.stageIndex) {
          const nextStage = saved.stages[expected.stageIndex];
          requireInput(expected.stageIndex === simulation.stageIndex + 1
            && ['complete', 'blocked', 'pending', 'stopped'].includes(simulation.status)
            && nextStage && digest(nextStage.startItem) === digest(simulation.item), '模拟阶段无法衔接', 409);
          simulation.stageIndex = expected.stageIndex;
          simulation.actionId = nextStage.actionId;
          simulation.selection = nextStage.selection;
          simulation.target = nextStage.target;
          simulation.resetOnMiss = nextStage.resetOnMiss;
          simulation.status = 'ready';
        }
        const result = advanceSimulationAttempt(simulation);
        requireInput(result?.status === 'available' && result.attempt, '模拟记录无法按当前规则重放', 409);
        const changed = Object.keys({ ...result.attempt, ...expected }).filter(key => digest(result.attempt[key]) !== digest(expected[key]));
        requireInput(!changed.length, '模拟历史校验失败（' + changed.join(', ') + '）', 409);
      }
      while (simulation.stageIndex < saved.stageIndex) {
        const nextStage = saved.stages[simulation.stageIndex + 1];
        requireInput(['complete', 'blocked', 'pending', 'stopped'].includes(simulation.status) && nextStage
          && digest(nextStage.startItem) === digest(simulation.item), '模拟阶段无法衔接', 409);
        simulation.stageIndex++;
        simulation.actionId = nextStage.actionId;
        simulation.selection = nextStage.selection;
        simulation.target = nextStage.target;
        simulation.resetOnMiss = nextStage.resetOnMiss;
        simulation.status = 'ready';
      }
      requireInput(digest(simulation.item) === digest(saved.item) && simulation.rng.state === saved.rngState,
        '模拟当前装备或随机状态校验失败', 409);
      simulation.status = saved.status;
      simulation.reason = saved.reason;
      simulations.set(simulationId, simulation);
      return simulation;
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      if (error.status) throw error;
      requireInput(false, '模拟记录无法读取或复验，原文件已保留', 409);
    }
  }
  function advanceSimulationAttempt(simulation) {
    if (simulation.status === 'complete') return { status: 'complete', reason: '已到达目标节点' };
    const stage = simulation.stages[simulation.stageIndex];
    const action = simulation.actions.find(row => row.id === stage.actionId);
    const before = structuredClone(simulation.item);
    const randomState = simulation.rng.state;
    const result = simulateCraftTrial(before, simulation.catalog, action, stage.selection, simulation.rng,
      simulation.simulationId + ':' + simulation.stageIndex + ':' + (simulation.attemptCount + 1),
      stage.target, simulation.actions);
    if (result.status !== 'available' || !result.after) {
      simulation.rng.state = randomState;
      simulation.status = result.status;
      simulation.reason = result.reason ?? '本次随机结果未能通过规则校验';
      return { status: result.status, reason: simulation.reason };
    }
    const auxiliaries = selectedOmens(result.selection ?? stage.selection)
      .map(id => simulation.catalog.registry.auxiliaries[id]).filter(Boolean);
    const materials = result.materials ?? [
      ...(action.role === 'step' ? [] : [{ id: action.id, names: action.names, quantity: 1 }]),
      ...auxiliaries.map(row => ({ id: row.id,
        names: { cn: row.cn, ...(row.tw ? { tw: row.tw } : {}), en: row.en ?? row.id.replaceAll('_', ' ') }, quantity: 1 })),
    ];
    for (const material of materials) {
      const previous = simulation.materials.get(material.id);
      if (previous) previous.quantity += material.quantity;
      else simulation.materials.set(material.id, { ...material });
    }
    const hit = simulationTargetMatches(result.after, stage.target);
    const attempt = { index: simulation.attemptCount + 1, stageIndex: simulation.stageIndex,
      actionId: action.id, target: stage.target, before, after: structuredClone(result.after),
      selection: result.selection, models: result.models, materials, targetHit: hit };
    simulation.attempts.push(attempt);
    simulation.attemptCount++;
    simulation.item = structuredClone(result.after);
    simulation.status = hit ? 'complete' : 'ready';
    simulation.reason = hit ? null : null;
    if (!hit && stage.resetOnMiss) {
      simulation.item = structuredClone(stage.startItem);
      simulation.baseUnitsUsed++;
    }
    return { status: 'available', attempt };
  }
  function runSimulation(simulation, request) {
    requireInput(Object.keys(request).every(key => ['simulationId', 'limit'].includes(key)), '模拟运行请求包含未知字段');
    const limit = request.limit ?? 50;
    requireInput(Number.isInteger(limit) && limit >= 1 && limit <= 500, '每次模拟最多执行 500 次');
    const startIndex = simulation.attemptCount;
    if (simulation.status !== 'complete') simulation.status = 'ready';
    while (simulation.attemptCount - startIndex < limit && simulation.attemptCount < 10000) {
      const result = advanceSimulationAttempt(simulation);
      if (result.status !== 'available' || simulation.status === 'complete') break;
    }
    if (simulation.attemptCount >= 10000 && simulation.status !== 'complete') {
      simulation.status = 'stopped';
      simulation.reason = '单个模拟最多记录 10000 次尝试';
    }
    saveSimulation(simulation);
    return simulationView(simulation);
  }
  function nextSimulationStage(simulation, request) {
    requireInput(Object.keys(request).every(key => ['simulationId', 'actionId', 'selection', 'target', 'resetOnMiss'].includes(key)),
      '下一階段請求包含未知欄位');
    requireInput(['complete', 'blocked', 'pending', 'stopped'].includes(simulation.status),
      '只有当前阶段完成或因规则停止后才能开始下一阶段', 409);
    requireInput(simulation.stages.length < 100, '單次模拟最多支持 100 个阶段', 422);
    const action = simulation.actions.find(row => row.id === request.actionId);
    requireInput(action, '当前底材没有该制作动作');
    const selection = request.selection ?? {};
    requireInput(selection && typeof selection === 'object' && !Array.isArray(selection)
      && Object.keys(selection).every(key => ['omen', 'omens'].includes(key)), '随机模拟只接受辅助预兆选择，结果由模拟器抽取');
    const readiness = evaluateCraft(simulation.item, simulation.catalog, action, selection,
      simulation.simulationId + ':stage:' + (simulation.stageIndex + 1), false);
    requireInput(readiness.status === 'available', readiness.reason ?? '当前装备不满足模拟动作条件', 422);
    requireInput(request.resetOnMiss == null || typeof request.resetOnMiss === 'boolean', '失败后重置选项无效');
    const targetStatus = validateSimulationTarget(request.target, simulation.catalog);
    requireInput(targetStatus.status === 'available', targetStatus.reason, 422);
    const stage = { actionId: action.id, selection: structuredClone(selection), target: structuredClone(request.target),
      resetOnMiss: Boolean(request.resetOnMiss), startItem: structuredClone(simulation.item) };
    const itemTargetStatus = validateSimulationTargetForItem(stage.target, stage.startItem);
    requireInput(itemTargetStatus.status === 'available', itemTargetStatus.reason, 422);
    simulation.stages.push(stage);
    simulation.stageIndex++;
    simulation.actionId = stage.actionId;
    simulation.selection = stage.selection;
    simulation.target = stage.target;
    simulation.resetOnMiss = stage.resetOnMiss;
    simulation.status = 'ready';
    simulation.reason = null;
    saveSimulation(simulation);
    return simulationView(simulation);
  }
  return (operation, request, ctx) => {
    requireInput(request && typeof request === 'object', '缺少制作请求体');
    requireInput(!Object.hasOwn(request, 'relationData') && !Object.hasOwn(request, 'registry'),
      '制作分类仅由服务端加载');
    if (operation === 'template') return structuredClone(templateOptions(request, ctx, registry));
    if (operation === 'start') {
      const plan = createPlan(request.item, ctx, 'craft-' + randomUUID(), registry, request.template);
      plan.sessionId = sessionId;
      persistPlan(storageDir, plan);
      cache(plan);
      return view(plan);
    }
    if (operation === 'simulate-start') {
      const plan = plans.get(request.planId) ?? readPlan(storageDir, request.planId, ctx, sessionId, registry, loadSimulation);
      requireInput(plan, '规划不存在或已过期，请重新建立规划', 404);
      checkState(plan, request, ctx);
      return startSimulation(plan, request);
    }
    if (operation === 'simulate-commit') {
      requireInput(Object.keys(request).every(key => ['planId', 'snapshotId', 'generation', 'revision', 'simulationId'].includes(key)),
        '确认模拟请求包含未知字段');
      const plan = plans.get(request.planId) ?? readPlan(storageDir, request.planId, ctx, sessionId, registry, loadSimulation);
      requireInput(plan, '规划不存在或已过期，请重新建立规划', 404);
      checkState(plan, request, ctx);
      const simulation = loadSimulation(request.simulationId, ctx);
      requireInput(simulation, '模拟不存在或已过期', 404);
      requireInput(simulation.sourcePlanId === plan.planId
        && simulation.sourceSnapshotId === current(plan).snapshotId, '该模拟不基于当前装备快照，无法写入', 409);
      requireInput(simulation.attemptCount > 0, '尚未产生任何模拟结果，无法写入', 422);
      requireInput(simulation.status === 'complete' || !simulation.resetOnMiss,
        '该模拟未命中期望目标且失败已重置底材，不能写入下一步', 422);
      const updated = { ...plan, frames: plan.frames.slice() };
      const next = buildSimulationCommitFrame(updated, simulation);
      updated.frames.splice(updated.cursor + 1, Infinity, next);
      updated.cursor++;
      updated.generation++;
      persistPlan(storageDir, updated);
      cache(updated);
      return view(updated);
    }
    if (operation === 'simulate-run' || operation === 'simulate-resume') {
      requireInput(Object.keys(request).every(key => operation === 'simulate-run'
        ? ['simulationId', 'limit'].includes(key) : ['simulationId'].includes(key)), '模拟请求包含未知字段');
      const simulation = loadSimulation(request.simulationId, ctx);
      requireInput(simulation, '模拟不存在或已过期', 404);
      if (operation === 'simulate-resume') return simulationView(simulation);
      return runSimulation(simulation, request);
    }
    if (operation === 'simulate-next') {
      const simulation = loadSimulation(request.simulationId, ctx);
      requireInput(simulation, '模拟不存在或已过期', 404);
      return nextSimulationStage(simulation, request);
    }
    if (operation === 'simulate-targets') {
      requireInput(Object.keys(request).every(key => ['simulationId', 'actionId', 'operation', 'selection', 'filter'].includes(key)), '模拟目标查询包含未知字段');
      requireInput(['add', 'remove', 'lock', 'reroll'].includes(request.operation), '模拟目标操作无效');
      const simulation = loadSimulation(request.simulationId, ctx);
      requireInput(simulation, '模拟不存在或已过期', 404);
      const action = simulation.actions.find(row => row.id === request.actionId);
      requireInput(action, '模拟目标查询缺少有效主通货', 422);
      const filter = request.filter ?? {};
      requireInput(filter && typeof filter === 'object' && !Array.isArray(filter)
        && Object.keys(filter).every(key => ['query', 'statCategory', 'family', 'affixType', 'offset', 'limit'].includes(key)),
      '模拟目标筛选条件无效');
      listTargets(request.operation, simulation.item, simulation.catalog, filter);
      const selection = request.selection ?? {};
      requireInput(selection && typeof selection === 'object' && !Array.isArray(selection)
        && Object.keys(selection).every(key => ['omen', 'omens'].includes(key)), '模拟候选只接受辅助预兆选择');
      const evaluation = evaluateCraft(simulation.item, simulation.catalog, action, selection,
        simulation.simulationId + ':target:' + action.id, false);
      const eligibleIds = request.operation === 'add'
        ? (evaluation.options ?? []).filter(row => row.status === 'available').map(row => row.id)
        : request.operation === 'remove' ? (evaluation.impact?.removal?.candidateIds ?? [])
          : (evaluation.targetIds ?? []);
      const listed = request.operation === 'add'
        ? eligibleIds.map(id => simulation.catalog.byId.get(id)).filter(Boolean)
        : listTargets(request.operation, simulation.item, simulation.catalog, filter)
          .filter(row => eligibleIds.includes(row.instanceId));
      const options = listed.filter(row => matchesCraftFilter(row, filter));
      const hasEligible = eligibleIds.length > 0;
      const status = evaluation.status !== 'available' ? evaluation.status
        : hasEligible ? 'available' : (evaluation.options ?? []).some(row => row.status === 'pending') ? 'pending' : 'blocked';
      return structuredClone({ operation: request.operation, actionId: action.id,
        snapshotId: simulation.simulationId, status,
        requiredAdds: evaluation.requiredAdds ?? action.count ?? 1,
        ...(!hasEligible || evaluation.status !== 'available'
          ? { reason: evaluation.reason ?? '当前动作没有可选目标' } : {}),
        equipmentScope: equipmentScope(simulation.item, simulation.catalog),
        ...(request.operation === 'add' ? { sideCounts: countSides(listed) } : {}),
        ...page(options, filter) });
    }
    const plan = plans.get(request.planId) ?? readPlan(storageDir, request.planId, ctx, sessionId, registry, loadSimulation);
    requireInput(plan, '规划不存在或已过期，请重新建立规划', 404);
    checkState(plan, operation === 'resume' ? null : request, ctx);
    cache(plan);
    switch (operation) {
      case 'resume': return view(plan);
      case 'history': return structuredClone(history(plan, request));
      case 'compare': return structuredClone(compare(plan, request));
      case 'targets': return structuredClone(listCraftTargets(plan, request));
      case 'actions': return structuredClone(listCraftActions(plan, request));
      case 'auxiliaries': return structuredClone(listCraftAuxiliaries(plan, request));
      case 'outcomes': return structuredClone(listCraftOutcomes(plan, request));
      case 'goal': return structuredClone(findCraftActionsForGoal(plan, request));
      case 'preview': return structuredClone(previewCraftStep(plan, request));
      case 'reveal-offer': return startRevealOffer(plan, request);
      case 'reveal-reroll': return rerollRevealOffer(plan, request);
      case 'reveal-select': return selectRevealOffer(plan, request);
      case 'apply': {
        const updated = { ...plan, frames: plan.frames.slice() };
        const output = applyCraftStep(updated, structuredClone(request));
        persistPlan(storageDir, updated);
        cache(updated);
        return output;
      }
      case 'undo':
      case 'redo': {
        const next = plan.cursor + (operation === 'undo' ? -1 : 1);
        requireInput(next >= 0 && next < plan.frames.length, '没有可以撤销或重做的步骤', 409);
        const updated = { ...plan, cursor: next, generation: plan.generation + 1 };
        persistPlan(storageDir, updated);
        cache(updated);
        return view(updated);
      }
      default: requireInput(false, '未知制作请求', 404);
    }
  };
}
