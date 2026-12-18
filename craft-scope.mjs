import { blocked, capacity, pending } from './craft-item.mjs';
const sides = ['prefix', 'suffix'];

const ids = list => list.map(m => m.instanceId);

// All occupied affixes count, even when the instance cannot be modified.
// Whole-item restrictions, individual protection and auxiliary filters are separate.
export function equipmentGate(item, catalog, requiresCorruption = false) {
  if (item.destroyed) return { ...blocked('装备已摧毁'), code: 'destroyed' };
  if (item.mirrored || item.sanctified || item.unidentified) return {
    ...blocked('镜像、圣化或未鉴定物品不能进行这项常规制作'),
    code: item.mirrored ? 'mirrored' : item.sanctified ? 'sanctified' : 'unidentified',
  };
  if (item.corrupted && !requiresCorruption) return { ...blocked('物品已腐化，常规制作已关闭'), code: 'corrupted' };
  if (!item.corrupted && requiresCorruption) return { ...blocked('该操作需要已腐化物品'), code: 'requires_corrupted' };
  if (item.unknown) return { ...pending(item.unknown), code: 'unresolved' };
  if (!catalog.reviewedGear && !/^(Ruby|Sapphire|Emerald|Diamond)$/.test(item.slug)) {
    return { ...pending('此底材的特殊制作规则待核'), code: 'unreviewed_base' };
  }
  return null;
}

export function equipmentScope(item, catalog) {
  const gate = equipmentGate(item, catalog);
  const cap = capacity(item, catalog);
  const removable = gate ? [] : removalScope(item, {}).candidates;
  const result = { regular: gate ?? { status: 'available' } };
  for (const side of sides) {
    const rows = item.affixes.filter(m => m.affixType === side);
    const free = Math.max(0, cap[side] - rows.length);
    result[side] = { limit: cap[side], used: rows.length, free, instanceIds: ids(rows),
      removableIds: ids(removable.filter(m => m.affixType === side)),
      fracturedIds: ids(rows.filter(m => m.fractured)), desecratedIds: ids(rows.filter(m => m.desecrated)),
      unrevealedIds: ids(rows.filter(m => m.unrevealed)), markIds: ids(rows.filter(m => m.mark)) };
  }
  return result;
}

// Compute exclusions once, before applying any user choice. This is also the
// equipment card's highlight contract. Never include plan-only filters here.
export function removalScope(item, limits, forced) {
  const excluded = [];
  let candidates = item.affixes.filter(m => {
    const reason = m.fractured ? 'fractured' : forced && m !== forced ? 'forced_target'
      : limits.remove && limits.remove !== m.affixType ? 'wrong_side'
      : limits.desecrated && !m.desecrated ? 'not_desecrated' : null;
    if (reason) excluded.push({ instanceId: m.instanceId, reason });
    return !reason;
  });
  if (limits.lowest && candidates.length > 1) {
    if (candidates.some(m => !Number.isInteger(m.level) || m.level < 1)) {
      return { error: pending('削切范围内有词缀的需求等级待核') };
    }
    const min = Math.min(...candidates.map(m => m.level));
    candidates = candidates.filter(m => {
      if (m.level === min) return true;
      excluded.push({ instanceId: m.instanceId, reason: 'higher_level' });
      return false;
    });
  }
  return { candidates, excluded };
}
