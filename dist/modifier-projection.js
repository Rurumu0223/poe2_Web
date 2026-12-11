export const VALUE_SCALE = 10000;

const numberFmt = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });

export function toScaledInt(value) {
  if (!Number.isFinite(value)) return null;
  return Math.round(value * VALUE_SCALE);
}

export function fromScaledInt(intVal) {
  if (!Number.isFinite(intVal)) return null;
  return Number((intVal / VALUE_SCALE).toFixed(4));
}

export function roundVal(n) {
  return Number.isFinite(n) ? Number(n.toFixed(4)) : null;
}

export function normalizeSourceMask(mask) {
  if (!mask || typeof mask !== 'object') {
    return { equipment: true, tree: true, jewel: true };
  }
  return {
    equipment: mask.equipment !== false,
    tree: mask.tree !== false,
    jewel: mask.jewel !== false,
  };
}

export function getLedgerTreeCompleteness(ledger) {
  return {
    available: ledger?.context?.treeAvailable !== false,
    missingNodeCount: Number(ledger?.context?.missingTreeNodeCount) || 0,
  };
}

export function isGlobalAdditiveRow(row) {
  return row?.kind === 'numeric' && isPlannerAdditiveRow(row) && !row.scope?.conditional
    && (!row.scope?.locality || row.scope.locality === 'global');
}

export function isPlannerAdditiveRow(row) {
  return Boolean(
    row
    && (row.kind === 'numeric' || row.kind === 'range' && row.operation === 'range')
    && !row.scope?.itemMeta
    && (!row.scope?.locality || ['global', 'local_weapon', 'local_armour'].includes(row.scope.locality)),
  );
}

export function plannerRowValue(row) {
  if (!row) return null;
  const projected = Object.hasOwn(row, 'filteredValue');
  return row.kind === 'range'
    ? (projected ? row.filteredValueMin : row.valueMin)
    : (projected ? row.filteredValue : row.value);
}

export function plannerSourceValue(row, source) {
  return row.kind === 'range' ? source.valueMin
    : Number.isFinite(source.effectiveValue) ? source.effectiveValue : source.rawValue;
}

export function projectLedgerRow(row, activeSources) {
  if (!row) return null;
  if (row.kind === 'panel_reference') {
    return {
      ...row,
      filteredSourceCount: 0,
      filteredValue: row.panelRefValue,
      filteredValueMin: null,
      filteredValueMax: null,
      filteredGroups: {
        equipment: { count: 0, value: null, valueMin: null, valueMax: null, sources: [] },
        tree: { count: 0, value: null, valueMin: null, valueMax: null, sources: [] },
        jewel: { count: 0, value: null, valueMin: null, valueMax: null, sources: [] },
      },
      hasActiveSources: false,
    };
  }

  let count = 0;
  let sumScaled = 0;
  let sumMinScaled = 0;
  let sumMaxScaled = 0;
  let hasNumeric = false;
  let hasUnknown = false;
  const multParts = [];
  const filteredGroups = {};

  for (const type of ['equipment', 'tree', 'jewel']) {
    const enabled = Boolean(activeSources?.[type]);
    const g = row.groups?.[type];
    if (!enabled || !g || !g.sources?.length) {
      filteredGroups[type] = { count: 0, value: null, valueMin: null, valueMax: null, hasUnknown: false, sources: [] };
      continue;
    }
    filteredGroups[type] = g;
    count += g.sources.length;
    if (g.hasUnknown) hasUnknown = true;

    if (row.kind === 'range') {
      if (Number.isFinite(g.valueMin) && Number.isFinite(g.valueMax)) {
        const minS = toScaledInt(g.valueMin);
        const maxS = toScaledInt(g.valueMax);
        sumMinScaled += minS;
        sumMaxScaled += maxS;
        sumScaled += Math.round((minS + maxS) / 2);
        hasNumeric = true;
      }
    } else if (row.kind === 'numeric') {
      if (Number.isFinite(g.value)) {
        sumScaled += toScaledInt(g.value);
        hasNumeric = true;
      }
    } else if (row.kind === 'multiplicative') {
      for (const s of g.sources) {
        if (Number.isFinite(s.rawValue)) {
          multParts.push(`${s.rawValue > 0 ? '+' : ''}${numberFmt.format(s.rawValue)}${row.unit || '%'}`);
        }
      }
    }
  }

  return {
    ...row,
    filteredSourceCount: count,
    filteredValue: row.kind === 'multiplicative'
      ? (multParts.length ? multParts.join(' · ') : null)
      : row.kind === 'mechanic'
        ? (count > 0 ? count : null)
        : (hasNumeric ? fromScaledInt(sumScaled) : null),
    filteredValueMin: row.kind === 'range' && hasNumeric ? fromScaledInt(sumMinScaled) : null,
    filteredValueMax: row.kind === 'range' && hasNumeric ? fromScaledInt(sumMaxScaled) : null,
    filteredHasUnknown: hasUnknown,
    filteredGroups,
    hasActiveSources: count > 0,
  };
}

export function canCompareCombinedDps(curLedger, refLedger) {
  if (!curLedger || !refLedger) return false;
  const c = curLedger.context ?? {};
  const r = refLedger.context ?? {};
  if (c.coreStatsMatchesWeaponSet === false || r.coreStatsMatchesWeaponSet === false) return false;
  if (c.slotGateRequired || r.slotGateRequired) return false;
  if (!c.mainSkillKey || !r.mainSkillKey || c.mainSkillKey !== r.mainSkillKey) return false;
  return true;
}

export function canCompareLedgerRow(sample, curLedger, refLedger, activeSources = null) {
  if (!curLedger || !refLedger) return { comparable: false, reason: 'missing_ledger' };
  if (!sample) return { comparable: false, reason: 'missing_row' };
  if (sample.statKey === 'CombinedDPS' && !canCompareCombinedDps(curLedger, refLedger)) {
    return { comparable: false, reason: 'dps_gate' };
  }
  const treeIncluded = activeSources ? Boolean(activeSources.tree) : true;
  const isGlobalRow = !sample.scope?.locality || sample.scope.locality === 'global';
  if (
    treeIncluded
    && sample.kind !== 'panel_reference'
    && isGlobalRow
    && (curLedger.context?.treeAvailable === false || refLedger.context?.treeAvailable === false)
  ) {
    return { comparable: false, reason: 'incomplete_tree' };
  }
  return { comparable: true, reason: null };
}

export function computePlannerShortfall(currentVal, targetVal, direction = 'higher_is_better') {
  const curS = toScaledInt(currentVal);
  const tgtS = toScaledInt(targetVal);
  if (curS === null || tgtS === null) return null;
  if (direction === 'lower_is_better') {
    return fromScaledInt(Math.max(0, curS - tgtS));
  }
  if (direction === 'higher_is_better') {
    return fromScaledInt(Math.max(0, tgtS - curS));
  }
  return null;
}
