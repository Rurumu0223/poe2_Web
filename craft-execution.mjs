import { isDeepStrictEqual as same } from 'node:util';
import { additionPool, outcomeWithinScope } from './craft-effects.mjs';
import { appendCraftAffix, blocked, capacity, checkAdd, checkValues, craftAffixId, plannedAffix, renderValues, withoutIds } from './craft-item.mjs';

const failed = reason => ({ ...blocked('制作结果复验失败，' + reason), code: 'invalid_craft_result' });
const ids = rows => rows.map(m => m.instanceId);
const without = (record, keys) => Object.fromEntries(Object.entries(record).filter(([key]) => !keys.includes(key)));
const renderedFields = ['values', 'lines', 'linesByLang', 'text', 'rollPct'];

function creationFlags(act, item, effect = {}) {
  if (act.kind === 'desecrate') return { desecrated: true, unrevealed: true, contributes: false,
    minLevel: act.minLevel ?? 1, elevated: item.affixes.some(m => m.mark),
    desecrateOmen: effect.desecrateOmen ?? null };
  return act.kind === 'reveal' ? { desecrated: true } : {};
}

function unknownRoll(mod) {
  return { ...mod, values: [], lines: [], linesByLang: null, text: null, rollPct: null,
    unresolvedRoll: true, contributes: false };
}

function verifyAffixChanges(item, after, catalog, act, parent, effect) {
  const removed = new Set(effect.removeIds);
  const original = item.affixes.filter(m => removed.has(m.instanceId));
  if (original.length !== removed.size || original.some(m => m.fractured)) return failed('删除实例超出可修改范围');
  const kept = item.affixes.filter(m => !removed.has(m.instanceId));
  if (!same(after.affixes.slice(0, kept.length), kept) || !same(after.implicits, item.implicits)) {
    return failed('存在未经选择的词缀变动');
  }
  const added = after.affixes.slice(kept.length);
  if (added.length !== effect.additions.length) return failed('新增词缀数量不符');
  const pool = added.length ? additionPool(act, catalog) : [];
  const state = { ...item, ...act.stateChanges };
  const forced = act.kind === 'desecrate' ? item.affixes.find(m => m.mark)
    : act.kind === 'reveal' ? item.affixes.find(m => m.unrevealed) : null;
  if (forced && (original.length !== 1 || original[0] !== forced)) return failed('未替换指定占位');
  const scope = { addSide: effect.addSide, inheritedSide: forced?.affixType,
    inheritedMinLevel: act.kind === 'reveal' ? forced?.minLevel : undefined };
  const cap = capacity(state, catalog);
  if (['prefix', 'suffix'].some(side => after.affixes.filter(m => m.affixType === side).length > cap[side])) {
    return failed('实际词缀超出装备容量');
  }
  const history = [...kept];
  for (const [index, mod] of added.entries()) {
    const choice = effect.additions[index];
    const row = pool.find(r => r.id === mod.origin?.outcomeId);
    if (!row || row.id !== choice.id || mod.origin.actionId !== act.id || mod.origin.evidence !== 'plan'
        || mod.instanceId !== craftAffixId(row, act, parent, index) || !outcomeWithinScope(row, item, act, scope)
        || (row.mark && original.length && original[0].affixType !== row.affixType)
        || checkAdd({ ...state, affixes: history }, row, catalog)) {
      return failed('新增词缀不在当前操作的可用范围');
    }
    if (!same(mod.values, choice.values) || checkValues(row, mod.values)) return failed('实际数值不符合已选结果或词缀区间');
    const metadata = { pool: row.pool, affixType: row.affixType, families: row.families, ranges: row.ranges,
      tier: row.tier, level: row.level ?? null, affixLinkKey: row.affixLinkKey, modId: row.pobModId, pobGroup: row.pobGroup,
      templates: row.templates, mark: row.mark, crafted: row.crafted, fractured: row.fractured, desecrated: false,
      unrevealed: false, contributes: !row.mark, ...creationFlags(act, item, effect) };
    if (Object.entries(metadata).some(([key, value]) => !same(mod[key], value))) return failed('词缀来源、品阶或状态不符');
    history.push(mod);
  }
  const expected = { ...state, fractured: added.reduce((flag, mod) => flag || mod.fractured, item.fractured) };
  return verifyItemFields(expected, after);
}

function verifyItemFields(expected, after) {
  return same(without(expected, ['affixes', 'implicits']), without(after, ['affixes', 'implicits']))
    ? null : failed('装备属性或状态超出影响范围');
}

function verifyReroll(item, after, effect) {
  const seen = new Set();
  const unknown = new Set(effect.unresolvedIds);
  for (const key of ['affixes', 'implicits']) {
    if (!same(ids(item[key]), ids(after[key]))) return failed('重掷不应增删词缀');
    for (const [index, mod] of item[key].entries()) {
      const next = after[key][index];
      const chosen = Object.hasOwn(effect.rolls, mod.instanceId);
      const unresolved = unknown.has(mod.instanceId);
      if (!chosen && !unresolved) {
        if (!same(mod, next)) return failed('重掷变更了范围外的词缀');
        continue;
      }
      seen.add(mod.instanceId);
      if (mod.fractured || mod.mark || mod.unrevealed || (key === 'implicits' && !mod.baseImplicit)
          || (effect.implicitOnly && key !== 'implicits')) return failed('重掷目标不在操作范围');
      if (unresolved) {
        if (chosen || !same(next, unknownRoll(mod))) return failed('未知重掷值未正确标记为待核');
      } else if (!same(next.values, effect.rolls[mod.instanceId]) || checkValues(mod, next.values)
          || !same(without(next, renderedFields), without(mod, renderedFields))) {
        return failed('重掷词缀的实际数值或属性不符');
      }
    }
  }
  if (seen.size !== Object.keys(effect.rolls).length + unknown.size) return failed('重掷目标不存在');
  return verifyItemFields(item, after);
}

// Check the concrete delta against the validated effect. Legacy modifiers
// are preserved as-is and do not have to qualify as newly generated mods.
export function verifyCraftResult(item, after, catalog, act, parent, effect) {
  const allIds = [...ids(after.affixes), ...ids(after.implicits)];
  if (new Set(allIds).size !== allIds.length) return failed('结果包含重复词缀实例');
  if (effect.kind === 'affixes') return verifyAffixChanges(item, after, catalog, act, parent, effect);
  if (effect.kind === 'divine' && act.kind === 'divine') return verifyReroll(item, after, effect);
  if (!same(item.implicits, after.implicits)) return failed('操作变更了固有词缀');
  if (effect.kind === 'fracture' && act.kind === 'fracture') {
    const target = item.affixes.find(m => m.instanceId === effect.targetId);
    if (!target || target.fractured || target.desecrated || target.mark) return failed('破裂目标不在操作范围');
    if (!same(after.affixes, item.affixes.map(m => m === target ? { ...m, fractured: true } : m))) {
      return failed('破裂变更超出指定词缀');
    }
    return verifyItemFields({ ...item, fractured: true }, after);
  }
  const destroyed = effect.kind === 'double' && act.kind === 'double' && effect.branch === 'destroyed';
  if (destroyed || (effect.kind === 'corrupt' && act.kind === 'corrupt' && effect.branch === 'unchanged')) {
    if (!same(item.affixes, after.affixes)) return failed('腐化改变了所选分支以外的词缀');
    return verifyItemFields({ ...item, corrupted: true, destroyed }, after);
  }
  return failed('无法识别已选效果');
}

export function executeCraft(item, catalog, act, parent, effect) {
  let after;
  const warnings = [];
  switch (effect.kind) {
    case 'affixes': {
      after = withoutIds({ ...item, ...act.stateChanges }, effect.removeIds);
      const pool = effect.additions.length ? additionPool(act, catalog) : [];
      const extra = creationFlags(act, item, effect);
      for (const [index, { id, values }] of effect.additions.entries()) {
        const row = pool.find(r => r.id === id);
        if (!row || checkValues(row, values)) return { failure: failed('词缀或数值无法生成') };
        after = appendCraftAffix(after, plannedAffix(row, values, act, parent, index, extra));
      }
      break;
    }
    case 'fracture':
      after = { ...item, fractured: true, affixes: item.affixes.map(m =>
        m.instanceId === effect.targetId ? { ...m, fractured: true } : m) };
      break;
    case 'divine': {
      const unknown = new Set(effect.unresolvedIds);
      const reroll = m => {
        if (unknown.has(m.instanceId)) return unknownRoll(m);
        if (!Object.hasOwn(effect.rolls, m.instanceId)) return m;
        const rendered = renderValues(m, effect.rolls[m.instanceId]);
        if (!rendered.lines) warnings.push('词缀 ' + m.instanceId + ' 缺少可渲染模板，仅记录新数值');
        return rendered;
      };
      after = { ...item, affixes: item.affixes.map(reroll), implicits: item.implicits.map(reroll) };
      break;
    }
    case 'corrupt':
    case 'double':
      after = { ...item, corrupted: true, destroyed: effect.kind === 'double' };
      break;
    default: return { failure: failed('无法识别已选效果') };
  }
  const failure = verifyCraftResult(item, after, catalog, act, parent, effect);
  return failure ? { failure } : { after, warnings };
}
