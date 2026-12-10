import { toScaledInt } from './dist/modifier-projection.js';
import {
  enumerateClassAffixes,
  listBasesForSlug,
  resolveSlugsForTradeTarget,
} from './mod-affixes.mjs';
import { parseModifierLine } from './modifier-ledger.mjs';
import {
  buildUpgradeCatalog,
  evaluateCandidateLegality,
} from './upgrade-planner.mjs';

function evaluateTemplateContributionsScaled(affix, rollMode = 'max', slotContext = {}) {
  const ranges = Array.isArray(affix.rollRanges) ? affix.rollRanges : [];
  const vals = ranges.map(([min, max]) => (rollMode === 'mid' ? Number(((min + max) / 2).toFixed(2)) : max));
  const lines = Array.isArray(affix.lines) ? affix.lines : [];
  const out = {};
  let hasUnmodeled = false;

  // Format each template line with roll values
  const formattedLines = [];
  let cursor = 0;
  for (const tplLine of lines) {
    const tokenRe = /\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)|([+-]?\d+(?:\.\d+)?)|#/g;
    const lineStr = String(tplLine).replace(tokenRe, whole => {
      const v = vals[cursor++];
      if (v === undefined) return whole;
      return Number.isInteger(v) ? String(v) : String(v);
    });
    formattedLines.push(lineStr);
  }

  for (const enLine of formattedLines) {
    const parsed = parseModifierLine(enLine, {}, slotContext);
    if (!parsed) continue;
    const list = Array.isArray(parsed) ? parsed : [parsed];
    for (const p of list) {
      if (p.kind === 'numeric' && !p.scope?.conditional && (!p.scope?.locality || p.scope.locality === 'global') && Number.isFinite(p.value)) {
        const s = toScaledInt(p.value);
        if (s !== null) out[p.rowKey] = (out[p.rowKey] ?? 0) + s;
      } else {
        hasUnmodeled = true;
      }
    }
  }
  return { vals, contributionsScaled: out, hasUnmodeled };
}

function helpsRelevantMetrics(contribScaled, relevantDirections) {
  for (const [k, dir] of relevantDirections.entries()) {
    const s = contribScaled[k] ?? 0;
    if (s === 0) continue;
    if (dir === 'lower_is_better' ? s < 0 : s > 0) return true;
  }
  return false;
}

function scoreScaledForRelevant(contribScaled, relevantDirections) {
  let score = 0;
  for (const [k, dir] of relevantDirections.entries()) {
    const s = contribScaled[k] ?? 0;
    score += dir === 'lower_is_better' ? -s : s;
  }
  return score;
}

function familiesCollide(affixA, affixB) {
  const fA = affixA.families ?? (affixA.family ? [affixA.family] : []);
  const fB = new Set(affixB.families ?? (affixB.family ? [affixB.family] : []));
  return fA.some(f => fB.has(f));
}

function selectRepresentativeBases(allBases, originalBaseName, relevantDirections, baseMode) {
  const chosen = [];
  const orig = originalBaseName
    ? allBases.find(b => b.baseName.toLowerCase() === String(originalBaseName).toLowerCase()) ?? null
    : null;
  if (orig) {
    const ev = evaluateBaseContributions(orig, relevantDirections);
    chosen.push({ base: orig, ...ev, isOriginal: true });
  } else {
    chosen.push({
      base: { baseName: originalBaseName || null, reqLevel: 0, implicitAffixes: [], hasSpecialImplicit: false, implicitLines: [] },
      contribMax: {},
      contribMid: {},
      helpsGoal: false,
      isOriginal: true,
    });
  }

  if (baseMode === 'original_only') return chosen;

  // Keep best helpful pure-additive bases deduplicated by implicit signature
  const bestBySig = new Map();
  for (const b of allBases) {
    if (orig && b.baseName === orig.baseName) continue;
    if (b.hasSpecialImplicit) continue;
    const ev = evaluateBaseContributions(b, relevantDirections);
    if (!ev.helpsGoal) continue;
    const sig = Object.entries(ev.contribMax)
      .filter(([, s]) => s !== 0)
      .sort((a, bPair) => a[0].localeCompare(bPair[0]))
      .map(([k]) => k)
      .join('|');
    if (!sig) continue;
    const score = scoreScaledForRelevant(ev.contribMax, relevantDirections);
    const prev = bestBySig.get(sig);
    if (!prev || score > prev.score || (score === prev.score && b.reqLevel < prev.base.reqLevel)) {
      bestBySig.set(sig, { base: b, ...ev, score, isOriginal: false });
    }
  }
  for (const entry of bestBySig.values()) chosen.push(entry);
  return chosen;
}

function evaluateBaseContributions(base, relevantDirections) {
  const contribMax = {};
  const contribMid = {};
  for (const imp of base.implicitAffixes ?? []) {
    const evMax = evaluateTemplateContributionsScaled(imp, 'max', {});
    const evMid = evaluateTemplateContributionsScaled(imp, 'mid', {});
    for (const [k, s] of Object.entries(evMax.contributionsScaled)) contribMax[k] = (contribMax[k] ?? 0) + s;
    for (const [k, s] of Object.entries(evMid.contributionsScaled)) contribMid[k] = (contribMid[k] ?? 0) + s;
  }
  return {
    contribMax,
    contribMid,
    helpsGoal: helpsRelevantMetrics(contribMax, relevantDirections),
  };
}

function buildRepresentativeAffixes(poolAffixes, relevantDirections, lockIds, lockFamilies) {
  // Filter to affixes that help at least one target/guard metric or match a position affix lock
  const relevant = [];
  for (const affix of poolAffixes) {
    const evMax = evaluateTemplateContributionsScaled(affix, 'max', {});
    const matchesLock = lockIds.has(affix.modId)
      || (affix.affixLinkKey && lockIds.has(affix.affixLinkKey))
      || (affix.families ?? []).some(f => lockFamilies.has(f));
    if (!helpsRelevantMetrics(evMax.contributionsScaled, relevantDirections) && !matchesLock) continue;
    if (evMax.hasUnmodeled && !matchesLock && !helpsRelevantMetrics(evMax.contributionsScaled, relevantDirections)) continue;
    relevant.push({
      affix,
      evMax,
      evMid: evaluateTemplateContributionsScaled(affix, 'mid', {}),
      matchesLock,
      scoreMax: scoreScaledForRelevant(evMax.contributionsScaled, relevantDirections),
    });
  }

  // Group by (affixType, family, metric signature) and retain top T1, T2, and any locked mod
  const byBucket = new Map();
  for (const item of relevant) {
    const sigKeys = Object.keys(item.evMax.contributionsScaled).sort().join(',');
    const bucketKey = `${item.affix.affixType}:${item.affix.family}:${sigKeys}`;
    if (!byBucket.has(bucketKey)) byBucket.set(bucketKey, []);
    byBucket.get(bucketKey).push(item);
  }

  const kept = [];
  for (const list of byBucket.values()) {
    list.sort((a, b) => b.scoreMax - a.scoreMax || (a.affix.tier ?? 99) - (b.affix.tier ?? 99) || b.affix.ilvlReq - a.affix.ilvlReq);
    const selected = [];
    if (list[0]) selected.push(list[0]); // Top tier
    if (list[1]) selected.push(list[1]); // Second tier (wider purchase alternative)
    const midIdx = list.length >= 4 ? Math.floor(list.length / 2) : -1;
    if (midIdx >= 2 && list[midIdx]) selected.push(list[midIdx]);
    for (const item of list) {
      if (item.matchesLock && !selected.includes(item)) selected.push(item);
    }
    kept.push(...selected);
  }
  return kept;
}

function assembleExplicitCombinations(repAffixes, { prefixLimit, suffixLimit, maxAffixesPerCombo = 4, perSlotCap = 45 }) {
  // Rank best representatives per metric so top items for every relevant metric are combined
  const bestByType = repAffixes
    .slice()
    .sort((a, b) => b.scoreMax - a.scoreMax || (a.affix.tier ?? 99) - (b.affix.tier ?? 99));

  const prefixes = bestByType.filter(x => x.affix.affixType === 'prefix').slice(0, 14);
  const suffixes = bestByType.filter(x => x.affix.affixType === 'suffix').slice(0, 14);
  const all = [...prefixes, ...suffixes];

  const combos = [];
  const seenKey = new Set();

  const tryPush = items => {
    let p = 0;
    let s = 0;
    for (let i = 0; i < items.length; i++) {
      if (items[i].affix.affixType === 'prefix') p++;
      else if (items[i].affix.affixType === 'suffix') s++;
      for (let j = i + 1; j < items.length; j++) {
        if (familiesCollide(items[i].affix, items[j].affix)) return;
      }
    }
    if (p > prefixLimit || s > suffixLimit) return;
    const idKey = items.map(x => `${x.affix.modId}:${x.affix.ilvlReq}`).sort().join('+');
    if (seenKey.has(idKey)) return;
    seenKey.add(idKey);
    combos.push(items);
  };

  // 1-affix items (all distinct representative mods for extreme minimal-affix plans)
  for (const a of all) tryPush([a]);

  // 2-affix combinations
  for (let i = 0; i < all.length && combos.length < perSlotCap * 3; i++) {
    for (let j = i + 1; j < all.length && combos.length < perSlotCap * 3; j++) {
      tryPush([all[i], all[j]]);
    }
  }

  // 3-affix and up to maxAffixesPerCombo greedy complementary combinations seeded by best prefixes/suffixes
  if (maxAffixesPerCombo >= 3) {
    const topSeeds = combos.filter(c => c.length === 2).slice(0, 24);
    for (const pair of topSeeds) {
      for (const extra of all.slice(0, 16)) {
        if (pair.includes(extra)) continue;
        tryPush([...pair, extra]);
        if (maxAffixesPerCombo >= 4 && combos.length < perSlotCap * 4) {
          const triple = combos[combos.length - 1];
          if (triple.length === 3) {
            for (const fourth of all.slice(0, 10)) {
              if (!triple.includes(fourth)) tryPush([...triple, fourth]);
            }
          }
        }
      }
    }
  }

  return combos;
}

function buildConcreteAffixInstance(affix, rollMode) {
  const ranges = Array.isArray(affix.rollRanges) ? affix.rollRanges : [];
  const rollValues = ranges.map(([min, max]) => (rollMode === 'mid' ? Number(((min + max) / 2).toFixed(2)) : max));
  const rollThresholds = ranges.map(([min, max]) => ({
    min: rollMode === 'max' ? max : min,
    max,
  }));
  return {
    affixType: affix.affixType,
    pool: affix.pool,
    domain: affix.domain ?? 'explicit',
    modId: affix.modId,
    syntheticModId: affix.syntheticModId,
    affixLinkKey: affix.affixLinkKey,
    families: affix.families,
    family: affix.family,
    ilvlReq: affix.ilvlReq,
    tier: affix.tier,
    template: affix.template,
    lines: affix.lines,
    rollRanges: affix.rollRanges,
    rollValues,
    rollThresholds,
    tradeParts: affix.tradeParts,
    tradeStatIds: affix.tradeStatIds,
  };
}

function buildConcreteImplicitAffix(impAffix, rollMode) {
  const ranges = Array.isArray(impAffix.rollRanges) ? impAffix.rollRanges : [];
  const rollValues = ranges.map(([min, max]) => (rollMode === 'mid' ? Number(((min + max) / 2).toFixed(2)) : max));
  const rollThresholds = ranges.map(([min, max]) => ({
    min: rollMode === 'max' ? max : min,
    max,
  }));
  return {
    ...impAffix,
    rollValues,
    rollThresholds,
  };
}

export function buildRealPositionCatalog(problem, {
  rootDir,
  dataDir = rootDir,
  installRoot,
  maxCandidatesPerPosition = 80,
  baseMode = 'helpful_and_original',
  pools = ['normal'],
  maxReqLevel = null,
  itemLevelByPosition = null,
} = {}) {
  const startedAt = Date.now();
  const relevantDirections = new Map();
  for (const g of problem.goals ?? []) relevantDirections.set(g.metricKey, g.direction ?? 'higher_is_better');
  for (const g of problem.guards ?? []) {
    if (!relevantDirections.has(g.metricKey)) {
      const meta = problem.metrics?.find(m => m.metricKey === g.metricKey);
      relevantDirections.set(g.metricKey, meta?.direction === 'lower_is_better' ? 'lower_is_better' : 'higher_is_better');
    }
  }
  for (const lock of problem.affixLocks ?? []) {
    if (lock.metricKey && !relevantDirections.has(lock.metricKey)) {
      relevantDirections.set(lock.metricKey, lock.direction ?? 'higher_is_better');
    }
  }

  const byPosition = {};
  const truncationByPosition = {};
  let anyTruncated = false;
  const poolCoverage = { patch: null, source: null, poolsChecked: pools, byPosition: {} };

  for (const pos of problem.positions ?? []) {
    const posId = pos.positionId;
    const positionKind = pos.positionKind;

    if (pos.locked) {
      byPosition[posId] = {
        positionKind,
        keepItem: pos.currentItem,
        candidates: [],
      };
      truncationByPosition[posId] = { positionId: posId, locked: true, generatedCount: 0, keptCount: 0, truncated: false };
      continue;
    }

    const explicitSlug = pos.currentItem?.slug ?? null;
    const resolvedSlugs = explicitSlug
      ? [explicitSlug]
      : resolveSlugsForTradeTarget({ rootDir, dataDir, installRoot }, { baseName: pos.currentItem?.baseName, lockPoolSlug: true });
    const slug = resolvedSlugs[0] ?? null;

    if (!slug) {
      byPosition[posId] = {
        positionKind,
        keepItem: pos.currentItem,
        candidates: [],
      };
      truncationByPosition[posId] = { positionId: posId, slug: null, generatedCount: 0, keptCount: 0, truncated: false, reason: 'missing_slug' };
      continue;
    }

    const itemLevel = itemLevelByPosition?.[posId] ?? pos.currentItem?.itemLevel ?? 82;
    const lockIds = new Set((problem.affixLocks ?? []).filter(l => l.positionId === posId).flatMap(l => [l.modId, l.affixLinkKey].filter(Boolean)));
    const lockFamilies = new Set((problem.affixLocks ?? []).filter(l => l.positionId === posId).flatMap(l => l.families ?? []));

    const allBases = listBasesForSlug({ rootDir, dataDir }, { slug, maxReqLevel });
    const selectedBases = selectRepresentativeBases(allBases, pos.currentItem?.baseName, relevantDirections, baseMode);
    const poolRes = enumerateClassAffixes({ rootDir, dataDir, installRoot }, { slug, pools, itemLevel });
    poolCoverage.patch = poolCoverage.patch ?? poolRes.poolCoverage.patch;
    poolCoverage.source = poolCoverage.source ?? poolRes.poolCoverage.source;
    poolCoverage.byPosition[posId] = { slug, ...poolRes.poolCoverage, baseCount: selectedBases.length };

    const repAffixes = buildRepresentativeAffixes(poolRes.affixes, relevantDirections, lockIds, lockFamilies);
    const isJewel = positionKind === 'jewel';
    const prefixLimit = isJewel ? 2 : 3;
    const suffixLimit = isJewel ? 2 : 3;
    const explicitCombos = assembleExplicitCombinations(repAffixes, {
      prefixLimit,
      suffixLimit,
      maxAffixesPerCombo: isJewel ? 3 : 4,
      perSlotCap: maxCandidatesPerPosition,
    });

    const rawCandidates = [];
    let candSeq = 0;
    for (const baseEntry of selectedBases) {
      const b = baseEntry.base;
      const baseSlug = b.baseName || slug;
      // Include a clean implicit-only replacement base when base helps any goal
      if (baseEntry.helpsGoal) {
        rawCandidates.push({
          candidateId: `real:${posId}:${baseSlug}:imp:${++candSeq}`,
          rarity: 'RARE',
          type: isJewel ? 'Jewel' : null,
          baseName: b.baseName,
          slug,
          itemLevel,
          affixes: (b.implicitAffixes ?? []).map(ia => buildConcreteImplicitAffix(ia, 'mid')),
        });
      }
      for (const combo of explicitCombos) {
        for (const rollMode of ['mid', 'max']) {
          // Skip duplicating 'max' if every affix + base implicit has fixed non-floating rolls
          if (
            rollMode === 'max'
            && combo.every(x => (x.affix.rollRanges ?? []).every(([mn, mx]) => mn === mx))
            && (b.implicitAffixes ?? []).every(ia => (ia.rollRanges ?? []).every(([mn, mx]) => mn === mx))
          ) {
            continue;
          }
          const affixes = [
            ...(b.implicitAffixes ?? []).map(ia => buildConcreteImplicitAffix(ia, rollMode)),
            ...combo.map(x => buildConcreteAffixInstance(x.affix, rollMode)),
          ];
          const candidateId = `real:${posId}:${baseSlug}:${combo.length}a:${rollMode}:${++candSeq}`;
          const ev = evaluateCandidateLegality({
            candidateId,
            rarity: 'RARE',
            type: isJewel ? 'Jewel' : null,
            baseName: b.baseName,
            slug,
            itemLevel,
            affixes,
          }, { positionKind });
          if (!ev.legal) continue;
          rawCandidates.push({
            candidateId,
            rarity: 'RARE',
            type: isJewel ? 'Jewel' : null,
            baseName: b.baseName,
            slug,
            itemLevel,
            affixes,
            _score: scoreScaledForRelevant(ev.worstCaseMinScaled, relevantDirections),
            _affixCount: combo.length,
            _rollMode: rollMode,
          });
        }
      }
    }

    // Diverse truncation if rawCandidates > maxCandidatesPerPosition
    let finalCandidates = rawCandidates;
    let truncated = false;
    let truncationReason = null;
    if (rawCandidates.length > maxCandidatesPerPosition) {
      truncated = true;
      anyTruncated = true;
      truncationReason = `pool_cap_${maxCandidatesPerPosition}`;
      const picked = new Set();

      // 1. Keep highest-reach & relaxed single-affix extreme candidates
      for (const c of rawCandidates.filter(x => (x._affixCount ?? 0) === 1).sort((a, b) => (b._score ?? 0) - (a._score ?? 0)).slice(0, Math.ceil(maxCandidatesPerPosition * 0.25))) {
        picked.add(c);
      }
      // 2. Keep top per-metric specialists
      for (const mKey of relevantDirections.keys()) {
        const bestForMetric = rawCandidates
          .slice()
          .sort((a, b) => {
            const evA = evaluateCandidateLegality(a, { positionKind });
            const evB = evaluateCandidateLegality(b, { positionKind });
            const dir = relevantDirections.get(mKey);
            const va = evA.worstCaseMinScaled[mKey] ?? 0;
            const vb = evB.worstCaseMinScaled[mKey] ?? 0;
            return dir === 'lower_is_better' ? va - vb : vb - va;
          })
          .slice(0, 6);
        for (const c of bestForMetric) {
          if (picked.size < maxCandidatesPerPosition) picked.add(c);
        }
      }
      // 3. Fill remaining budget by overall synergy score & mid-roll preference
      const bySynergy = rawCandidates
        .slice()
        .sort((a, b) => (b._score ?? 0) - (a._score ?? 0) || (a._rollMode === 'mid' ? -1 : 1));
      for (const c of bySynergy) {
        if (picked.size >= maxCandidatesPerPosition) break;
        picked.add(c);
      }
      finalCandidates = [...picked];
    }

    byPosition[posId] = {
      positionKind,
      keepItem: pos.currentItem,
      candidates: finalCandidates.map(({ _score, _affixCount, _rollMode, ...clean }) => clean),
    };
    truncationByPosition[posId] = {
      positionId: posId,
      slug,
      itemLevel,
      generatedCount: rawCandidates.length,
      keptCount: finalCandidates.length,
      truncated,
      truncationReason,
    };
  }

  const catalog = buildUpgradeCatalog({
    byPosition,
    dataFingerprints: {
      l10nPatch: poolCoverage.patch,
    },
  });

  return {
    catalog,
    truncation: {
      anyTruncated,
      byPosition: truncationByPosition,
    },
    poolCoverage,
    elapsedMs: Date.now() - startedAt,
  };
}
