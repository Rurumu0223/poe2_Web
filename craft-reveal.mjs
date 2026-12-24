import { checkValues } from './craft-item.mjs';

const optionCount = 3;

function weightedPick(rows, random) {
  if (!rows.length || rows.some(row => !Number.isFinite(row.weight) || row.weight <= 0)) return null;
  const totalWeight = rows.reduce((sum, row) => sum + row.weight, 0);
  let needle = random.next() * totalWeight;
  for (const row of rows) {
    needle -= row.weight;
    if (needle < 0) return { row, totalWeight, probability: row.weight / totalWeight };
  }
  const row = rows.at(-1);
  return { row, totalWeight, probability: row.weight / totalWeight };
}

export function drawRevealOptions(rows, random, { guaranteedPool = null } = {}) {
  if (!Array.isArray(rows) || rows.length < optionCount) return null;
  const remaining = [...rows];
  const options = [];
  if (guaranteedPool) {
    const guaranteed = remaining.filter(row => row.pool === 'desecrated' && row.evidence === guaranteedPool);
    const picked = weightedPick(guaranteed, random);
    if (!picked) return null;
    options.push({ row: picked.row, drawIndex: 1,
      probabilityAtDraw: picked.probability, totalWeightAtDraw: picked.totalWeight, guaranteedPool,
      isGuaranteedPool: true });
    remaining.splice(remaining.indexOf(picked.row), 1);
  }
  while (options.length < optionCount) {
    const picked = weightedPick(remaining, random);
    if (!picked) return null;
    options.push({ row: picked.row, drawIndex: options.length + 1,
      probabilityAtDraw: picked.probability, totalWeightAtDraw: picked.totalWeight });
    remaining.splice(remaining.indexOf(picked.row), 1);
  }
  return options;
}

function randomValue([min, max], random) {
  const digits = Math.max(...[min, max].map(value => String(value).split('.')[1]?.length ?? 0));
  const scale = 10 ** digits;
  const lo = Math.round(min * scale), hi = Math.round(max * scale);
  return (lo + Math.floor(random.next() * (hi - lo + 1))) / scale;
}

export function sampleRevealValues(row, random) {
  const values = row.ranges.map(range => randomValue(range, random));
  return checkValues(row, values) ? null : values;
}

function rowId(option) { return option.row?.id ?? option.id ?? option.origin?.outcomeId ?? null; }

export function revealCriterionMatches(option, criterion) {
  const id = rowId(option);
  if (criterion.outcomeIds?.length && !criterion.outcomeIds.includes(id)) return false;
  if (criterion.affixType && criterion.affixType !== option.affixType && criterion.affixType !== option.row?.affixType) return false;
  const tier = option.tier ?? option.row?.tier;
  if (criterion.maxTier != null && !(Number.isInteger(tier) && tier <= criterion.maxTier)) return false;
  const values = option.values ?? [];
  if (criterion.valueRanges && (criterion.valueRanges.length !== values.length
    || criterion.valueRanges.some(([min, max], index) => !Number.isFinite(values[index])
      || values[index] < min || values[index] > max))) return false;
  return true;
}

export function revealRollQuality(option) {
  const values = option.values ?? [];
  const ranges = option.row?.ranges ?? option.ranges ?? [];
  if (!values.length || values.length !== ranges.length) return 0;
  const scores = values.map((value, index) => {
    const [min, max] = ranges[index];
    if (!Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max)) return 0;
    if (min === max) return 1;
    if (max > 0 && min >= 0) return Math.max(0, Math.min(1, value / max));
    return Math.max(0, Math.min(1, (value - min) / (max - min)));
  });
  return scores.reduce((sum, score) => sum + score, 0) / scores.length;
}

function criteriaGroups(target) {
  if (Array.isArray(target?.revealPriorities) && target.revealPriorities.length) {
    return [...target.revealPriorities].sort((a, b) => a.rank - b.rank);
  }
  return target?.requiredAffixes?.length === 1 ? [{ rank: 1, criteria: target.requiredAffixes }] : [];
}

function randomTie(rows, random) {
  return rows[Math.floor(random.next() * rows.length)];
}

export function chooseRevealOption(options, target, random) {
  const groups = criteriaGroups(target);
  for (const group of groups) {
    const matches = options.filter(option => group.criteria.some(criterion => revealCriterionMatches(option, criterion)));
    if (!matches.length) continue;
    const bestScore = Math.max(...matches.map(revealRollQuality));
    const best = matches.filter(option => Math.abs(revealRollQuality(option) - bestScore) < 1e-9);
    return { option: best.length === 1 ? best[0] : randomTie(best, random), rank: group.rank,
      rollQuality: bestScore, targetHit: true };
  }
  if (target?.anyOutcome || !groups.length) {
    return { option: randomTie(options, random), rank: null, rollQuality: null, targetHit: true };
  }
  const bestScore = Math.max(...options.map(revealRollQuality));
  const best = options.filter(option => Math.abs(revealRollQuality(option) - bestScore) < 1e-9);
  return { option: best.length === 1 ? best[0] : randomTie(best, random), rank: null,
    rollQuality: bestScore, targetHit: false };
}

export function revealTargetMatchesOption(option, target) {
  if (target?.anyOutcome) return true;
  const groups = criteriaGroups(target);
  if (groups.length) return groups.some(group => group.criteria.some(criterion => revealCriterionMatches(option, criterion)));
  return true;
}

