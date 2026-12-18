import { digest, matchesCraftFilter } from './craft-catalog.mjs';
import { additionPool } from './craft-effects.mjs';
import { affixGroups } from './craft-groups.mjs';
import { requireInput } from './craft-item.mjs';

// The requested effect is independent of the ingredient and its mechanism.
// Same visible text alone is insufficient. Keep each source's own group,
// tier and outcome ID for verification when the player chooses a path.
const targetKey = row => JSON.stringify([row.affixType, [...row.families].sort(), row.templates.en, row.ranges]);

const indexes = new WeakMap();
function targetIndex(catalog) {
  if (indexes.has(catalog)) return indexes.get(catalog);
  const bySignature = new Map();
  const rows = [...catalog.normal, ...catalog.exclusive,
    ...[...catalog.directed.values()].flatMap(action => action.results)];
  for (const row of rows) {
    const signature = targetKey(row);
    if (!bySignature.has(signature)) {
      const { affixType, families, templates, ranges, categoryIds } = row;
      bySignature.set(signature, { affixType, families, templates, ranges, categoryIds, variants: [] });
    }
    bySignature.get(signature).variants.push({ id: row.id, pool: row.pool, tier: row.tier,
      groups: affixGroups(row, catalog.groupLimits) });
  }
  const entries = [...bySignature].map(([signature, record]) => {
    record.variants.sort((a, b) => a.id.localeCompare(b.id));
    // Source changes are checked by the snapshot revision. Adding a new
    // way to obtain this modifier must not change the target itself.
    const id = digest(['craft-target/v2', signature]).slice(0, 32);
    return [id, { ...record, id }];
  });
  const byId = new Map(entries);
  indexes.set(catalog, byId);
  return byId;
}

const operations = ['add', 'remove', 'lock', 'reroll', 'state'];
const instances = (item, operation) => operation === 'reroll'
  ? [...item.implicits.filter(m => m.baseImplicit), ...item.affixes] : item.affixes;

function checkSide(side, operation) {
  requireInput(side == null || side === 'prefix' || side === 'suffix'
    || (operation === 'reroll' && side === 'implicit'), '词缀位置与操作不匹配');
}

export function listTargets(operation, item, catalog, filter) {
  requireInput(operations.includes(operation) && operation !== 'state', '请选择词缀操作');
  checkSide(filter.affixType, operation);
  if (operation === 'add') {
    return [...targetIndex(catalog).values()].filter(row => matchesCraftFilter(row, filter));
  }
  return instances(item, operation).map(mod => ({
    ...mod, id: mod.instanceId, families: mod.families ?? [],
    groups: mod.baseImplicit ? [] : affixGroups(mod, catalog.groupLimits),
    categoryIds: catalog.byLinkKey.get(mod.affixLinkKey)?.categoryIds
      ?? catalog.byId.get(mod.origin?.outcomeId)?.categoryIds ?? [],
    templates: mod.templates ?? { en: mod.text ?? mod.lines?.join(' ') ?? '' },
  })).filter(row => matchesCraftFilter(row, filter));
}

// Resolve once before enumerating currencies. Do not let a request invent
// group memberships, positions or an ID from another equipment snapshot.
export function resolveIntent(intent, item, catalog) {
  if (intent == null) return null;
  requireInput(typeof intent === 'object' && !Array.isArray(intent)
    && Object.keys(intent).every(k => ['operation', 'affixType', 'targetId'].includes(k))
    && operations.includes(intent.operation), '制作意图无效');
  const { operation, affixType, targetId } = intent;
  checkSide(affixType, operation);
  if (operation === 'state') requireInput(affixType == null && targetId == null, '装备状态操作不接受词缀目标');
  if (targetId == null) return { operation, affixType };
  const target = operation === 'add' ? targetIndex(catalog).get(targetId)
    : instances(item, operation).find(mod => mod.instanceId === targetId);
  requireInput(target && (!affixType || target.affixType === affixType), '目标不存在或词缀位置与目标不一致');
  return { operation, affixType: target.affixType, targetId,
    variantIds: target.variants?.map(row => row.id) };
}

export function matchesTarget(row, intent) {
  return (!intent.affixType || row.affixType === intent.affixType)
    && (!intent.variantIds || intent.variantIds.includes(row.id));
}

// Static shortlist. A prefix added by replacement says nothing about the
// side of the removed modifier. Omens and item state belong to stage two.
export function supportsIntent(act, catalog, intent) {
  if (!intent) return true;
  if (intent.operation !== 'add' && intent.operation !== 'remove') return act.scopeTags.includes(intent.operation);
  const tag = intent.operation + ':';
  if (!act.scopeTags.some(t => intent.affixType ? t === tag + intent.affixType : t.startsWith(tag))) return false;
  if (intent.operation === 'remove') return true;
  return Boolean(act.effects.add && additionPool(act, catalog).some(row => matchesTarget(row, intent)));
}

const unique = values => [...new Set(values)];
const noMatch = reason => ({ status: 'blocked', reason });

// A UI projection only. Never constrain the random pool or mutate an
// evaluation. validSets always contains the complete loss set per path.
export function intentScope(item, evaluation, intent) {
  const { status, reason, options, impact } = evaluation;
  const base = { actionStatus: status, status, reason: status === 'available' ? undefined : reason };
  if (!intent) return base;
  const result = { ...base, targetIds: [], validSets: [] };
  if (status !== 'available') {
    const failed = intent.operation === 'add' && options.find(row => matchesTarget(row, intent) && row.conflicts);
    if (failed) Object.assign(result, { status: failed.status, reason: failed.reason, conflicts: failed.conflicts });
    return result;
  }
  if (intent.operation === 'state') return result;
  if (intent.operation === 'lock' || intent.operation === 'reroll') {
    const targets = instances(item, intent.operation).filter(mod =>
      (!intent.affixType || mod.affixType === intent.affixType) && (!intent.targetId || mod.instanceId === intent.targetId));
    const targetIds = targets.map(mod => mod.instanceId).filter(id => evaluation.targetIds?.includes(id));
    if (targetIds.length) return { ...result, targetIds };
    if (targets.some(mod => evaluation.unresolvedIds?.includes(mod.instanceId))) {
      return { ...result, status: 'pending', reason: '目标词缀的数值区间待核' };
    }
    return { ...result, ...noMatch('目标不在本次可变动范围内') };
  }
  if (intent.operation === 'remove') {
    const eligible = new Set(item.affixes.filter(mod =>
      (!intent.affixType || mod.affixType === intent.affixType)
      && (!intent.targetId || mod.instanceId === intent.targetId)).map(mod => mod.instanceId));
    const scope = impact?.removal;
    const sets = scope?.validSets ?? (scope?.forced ? [scope.selectedIds] : []);
    const validSets = sets.filter(set => set.some(id => eligible.has(id)));
    const targetIds = unique(validSets.flat().filter(id => eligible.has(id)));
    if (targetIds.length) return { ...result, targetIds, validSets };
    const locked = scope?.excluded?.some(m => eligible.has(m.instanceId) && m.reason === 'fractured');
    return { ...result, ...noMatch(locked ? '目标已破裂，不能移除' : '本次操作无法移除所选位置或目标') };
  }
  const rows = options.filter(row => matchesTarget(row, intent));
  const valid = rows.filter(row => row.status === 'available');
  if (valid.length) {
    const validSets = [...new Map(valid.flatMap(row => row.removableSets).map(set => [JSON.stringify(set), set])).values()];
    return { ...result, targetIds: valid.map(row => row.id), validSets };
  }
  const failed = rows.find(row => row.status === 'pending') ?? rows[0];
  if (failed) return { ...result, status: failed.status, reason: failed.reason, conflicts: failed.conflicts };
  return { ...result, ...noMatch('目标超出当前物等、预兆或新增范围') };
}
