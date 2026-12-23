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
  requireInput(Object.keys(filter).every(key => ['query', 'family', 'statCategory', 'affixType', 'offset', 'limit'].includes(key)),
    '起始词缀筛选条件无效');
  const { affixType, statCategory, ...search } = filter;
  const available = [...catalog.byId.values()].filter(row => matchesCraftFilter(row, search)
    && !templateConflict(item, row, catalog));
  const sideCounts = countSides(available.filter(row => !statCategory || row.categoryIds.includes(statCategory)));
  const matches = available.filter(row => !affixType || row.affixType === affixType);
  const categories = statCategoryFacets(matches).filter(c => c.count);
  const result = page(matches.filter(row => !statCategory || row.categoryIds.includes(statCategory)), filter);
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
function persistPlan(dir, plan) {
  if (!dir) return;
  const { planId, revision, generation, cursor, frames, display } = plan;
  const journal = { planId, revision, generation, cursor, initial: frames[0],
    ...(display ? { display } : {}),
    steps: frames.slice(1).map(({ snapshotId, step }) => ({
      snapshotId, actionId: step.actionId, selection: step.selection, pathChance: step.pathChance,
    })) };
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

function readPlan(dir, planId, ctx, sessionId, registry) {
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
  const sessionId = randomUUID();
  function cache(plan) {
    plans.delete(plan.planId);
    if (plans.size >= maxPlans) plans.delete(plans.keys().next().value);
    plans.set(plan.planId, plan);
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
    const plan = plans.get(request.planId) ?? readPlan(storageDir, request.planId, ctx, sessionId, registry);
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
