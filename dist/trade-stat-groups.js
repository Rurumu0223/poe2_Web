export function groupTradeStats(rows) {
  const groups = [];
  const hybrids = new Map();
  for (const row of rows) {
    if (!row.hybridGroupId) {
      groups.push({ hybridGroupId: null, rows: [row] });
      continue;
    }
    const key = `${row.group ?? ''}|${row.hybridGroupId}`;
    let group = hybrids.get(key);
    if (!group) {
      group = { hybridGroupId: row.hybridGroupId, rows: [] };
      hybrids.set(key, group);
      groups.push(group);
    }
    group.rows.push(row);
  }
  return groups;
}

export function summarizeAddedDamage(spec) {
  const rows = (spec.stats ?? []).filter(row => {
    const group = row.groupRole && row.groupRole !== 'main' ? row.groupRole : (spec.statGroupType || 'and');
    const text = row.officialTextByLang?.en || row.textByLang?.en || '';
    return row.enabled !== false && row.statId && (row.matchStatus === 'matched' || (row.matchStatus === 'ambiguous' && row.ambiguityConfirmed))
      && group !== 'not' && group !== 'if'
      && /^Adds # to # (?:Physical|Fire|Cold|Lightning|Chaos) damage(?: to Attacks)?$/i.test(text);
  });
  const hasValues = rows.length > 0 && rows.every(row => row.actualValues?.length === 2
    && row.actualValues.every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0)
    && row.actualValues[0] <= row.actualValues[1]);
  if (!hasValues) return { rows, min: null, max: null, average: null };
  const min = rows.reduce((sum, row) => sum + row.actualValues[0], 0);
  const max = rows.reduce((sum, row) => sum + row.actualValues[1], 0);
  return { rows, min, max, average: (min + max) / 2 };
}

export function buildAddedDamageSumSpec(spec) {
  const summary = summarizeAddedDamage(spec);
  if (!summary.rows.length) return spec;
  const damageRows = new Set(summary.rows);
  const weightedIds = new Set();
  const stats = spec.stats.map(row => {
    if (damageRows.has(row)) {
      // The official value already totals repeated occurrences of the same stat ID.
      const groupRole = weightedIds.has(row.statId) ? 'and' : 'main';
      weightedIds.add(row.statId);
      return { ...row, groupRole, weight: 1, min: null, max: null };
    }
    if (row.groupRole && row.groupRole !== 'main') return row;
    const groupRole = ['not', 'if'].includes(spec.statGroupType) ? spec.statGroupType : 'and';
    return { ...row, groupRole };
  });
  return { ...spec, statGroupType: 'weight', stats, weightMin: summary.average, weightMax: null };
}
