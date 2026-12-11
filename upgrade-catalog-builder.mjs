import { fromScaledInt, isPlannerAdditiveRow, plannerRowValue, toScaledInt } from './dist/modifier-projection.js';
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
      if (isPlannerAdditiveRow(p) && Number.isFinite(plannerRowValue(p))) {
        const s = toScaledInt(plannerRowValue(p));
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

function scoreScaledForRelevant(contribScaled, relevantDirections, goalMetrics = null, metricScales = null) {
  let score = 0;
  for (const [k, dir] of relevantDirections.entries()) {
    const s = contribScaled[k] ?? 0;
    if (s === 0) continue;
    const scale = metricScales?.get(k) || 10000;
    const weight = goalMetrics?.has(k) ? 10 : 1;
    const norm = (dir === 'lower_is_better' ? -s : s) / scale;
    score += norm * weight;
  }
  return score;
}

function familiesCollide(affixA, affixB) {
  const fA = affixA.families ?? (affixA.family ? [affixA.family] : []);
  const fB = new Set(affixB.families ?? (affixB.family ? [affixB.family] : []));
  return fA.some(f => fB.has(f));
}

function selectRepresentativeBases(allBases, originalBaseName, relevantDirections, baseMode, slotContext) {
  const chosen = [];
  const orig = originalBaseName
    ? allBases.find(b => b.baseName.toLowerCase() === String(originalBaseName).toLowerCase()) ?? null
    : null;
  if (orig) {
    const ev = evaluateBaseContributions(orig, relevantDirections, slotContext);
    chosen.push({ base: orig, ...ev, isOriginal: true });
  } else {
    chosen.push({
      base: { baseName: originalBaseName || null, reqLevel: 0, implicitAffixes: [], hasSpecialImplicit: false, implicitLines: [] },
      contribMax: {},
      contribMid: {},
      helpsGoal: false,
      isOriginal: true,
      baseUnverified: true,
    });
  }

  if (baseMode === 'original_only') return chosen;

  // Keep best helpful pure-additive bases deduplicated by implicit signature
  const bestBySig = new Map();
  for (const b of allBases) {
    if (orig && b.baseName === orig.baseName) continue;
    if (b.hasSpecialImplicit) continue;
    const ev = evaluateBaseContributions(b, relevantDirections, slotContext);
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

function evaluateBaseContributions(base, relevantDirections, slotContext) {
  const contribMax = {};
  const contribMid = {};
  for (const imp of base.implicitAffixes ?? []) {
    const evMax = evaluateTemplateContributionsScaled(imp, 'max', slotContext);
    const evMid = evaluateTemplateContributionsScaled(imp, 'mid', slotContext);
    for (const [k, s] of Object.entries(evMax.contributionsScaled)) contribMax[k] = (contribMax[k] ?? 0) + s;
    for (const [k, s] of Object.entries(evMid.contributionsScaled)) contribMid[k] = (contribMid[k] ?? 0) + s;
  }
  return {
    contribMax,
    contribMid,
    helpsGoal: helpsRelevantMetrics(contribMax, relevantDirections),
  };
}

function buildRepresentativeAffixes(poolAffixes, relevantDirections, lockIds, lockFamilies, goalMetrics, slotContext) {
  // Filter to affixes that help at least one target/guard metric or match a position affix lock
  const relevant = [];
  const metricScales = new Map();
  for (const affix of poolAffixes) {
    const evMax = evaluateTemplateContributionsScaled(affix, 'max', slotContext);
    const matchesLock = lockIds.has(affix.modId)
      || (affix.affixLinkKey && lockIds.has(affix.affixLinkKey))
      || (affix.families ?? []).some(f => lockFamilies.has(f));
    if (!helpsRelevantMetrics(evMax.contributionsScaled, relevantDirections) && !matchesLock) continue;
    if (evMax.hasUnmodeled && !matchesLock && !helpsRelevantMetrics(evMax.contributionsScaled, relevantDirections)) continue;
    for (const [k, dir] of relevantDirections.entries()) {
      const s = evMax.contributionsScaled[k] ?? 0;
      const eff = dir === 'lower_is_better' ? -s : s;
      if (eff > 0) metricScales.set(k, Math.max(metricScales.get(k) ?? 10000, eff));
    }
    relevant.push({
      affix,
      evMax,
      evMid: evaluateTemplateContributionsScaled(affix, 'mid', slotContext),
      matchesLock,
      scoreMax: 0,
    });
  }
  for (const item of relevant) {
    item.scoreMax = scoreScaledForRelevant(item.evMax.contributionsScaled, relevantDirections, goalMetrics, metricScales);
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
  return { kept, metricScales };
}

function assembleExplicitCombinations(repAffixes, { prefixLimit, suffixLimit, maxAffixesPerCombo = 4, perSlotCap = 45, goalMetrics = null, relevantDirections = null }) {
  // Guarantee locked affixes first, then best prefixes/suffixes for each GOAL metric, then overall normalized best
  const prefixPicked = [];
  const suffixPicked = [];
  const seenRep = new Set();
  const pushRep = x => {
    if (seenRep.has(x)) return false;
    seenRep.add(x);
    if (x.affix.affixType === 'prefix') prefixPicked.push(x);
    else if (x.affix.affixType === 'suffix') suffixPicked.push(x);
    return true;
  };

  // Never let goal/score caps evict affixes required by active position affixLocks
  const lockedReps = repAffixes
    .filter(x => x.matchesLock)
    .sort((a, b) => (a.affix.tier ?? 99) - (b.affix.tier ?? 99) || b.scoreMax - a.scoreMax);
  for (const x of lockedReps) pushRep(x);

  const lockedPrefixCount = prefixPicked.length;
  const lockedSuffixCount = suffixPicked.length;
  const goalPrefixCap = Math.max(12, lockedPrefixCount + 8);
  const goalSuffixCap = Math.max(12, lockedSuffixCount + 8);
  const fillPrefixCap = Math.max(14, lockedPrefixCount + 10);
  const fillSuffixCap = Math.max(14, lockedSuffixCount + 10);

  if (goalMetrics?.size && relevantDirections) {
    const perGoalSlice = Math.max(2, Math.floor(10 / goalMetrics.size));
    for (const gKey of goalMetrics) {
      const dir = relevantDirections.get(gKey) ?? 'higher_is_better';
      const matching = repAffixes
        .filter(x => {
          const s = x.evMax.contributionsScaled[gKey] ?? 0;
          return dir === 'lower_is_better' ? s < 0 : s > 0;
        })
        .sort((a, b) => {
          const sa = a.evMax.contributionsScaled[gKey] ?? 0;
          const sb = b.evMax.contributionsScaled[gKey] ?? 0;
          return dir === 'lower_is_better' ? sa - sb : sb - sa;
        });
      let pGot = 0;
      let sGot = 0;
      for (const x of matching) {
        if (x.affix.affixType === 'prefix' && pGot < perGoalSlice && prefixPicked.length < goalPrefixCap) {
          if (pushRep(x)) pGot++;
        } else if (x.affix.affixType === 'suffix' && sGot < perGoalSlice && suffixPicked.length < goalSuffixCap) {
          if (pushRep(x)) sGot++;
        }
      }
    }
  }

  const bestByType = repAffixes
    .slice()
    .sort((a, b) => b.scoreMax - a.scoreMax || (a.affix.tier ?? 99) - (b.affix.tier ?? 99));
  for (const x of bestByType) {
    if (x.affix.affixType === 'prefix' && prefixPicked.length < fillPrefixCap) pushRep(x);
    else if (x.affix.affixType === 'suffix' && suffixPicked.length < fillSuffixCap) pushRep(x);
  }
  const all = [...prefixPicked, ...suffixPicked];
  const nonLockedAll = all.filter(x => !x.matchesLock);
  const lockedAll = all.filter(x => x.matchesLock);

  const combos = [];
  const seenKey = new Set();

  const tryPush = items => {
    let p = 0;
    let s = 0;
    for (let i = 0; i < items.length; i++) {
      if (items[i].affix.affixType === 'prefix') p++;
      else if (items[i].affix.affixType === 'suffix') s++;
      for (let j = i + 1; j < items.length; j++) {
        if (familiesCollide(items[i].affix, items[j].affix)) return false;
      }
    }
    if (p > prefixLimit || s > suffixLimit) return false;
    const idKey = items.map(x => `${x.affix.modId}:${x.affix.ilvlReq}`).sort().join('+');
    if (seenKey.has(idKey)) return false;
    seenKey.add(idKey);
    combos.push(items);
    return true;
  };

  // Seed combinations guaranteed to carry locked affixes before generic pair caps fill up
  if (lockedAll.length) {
    for (const locked of lockedAll) tryPush([locked]);
    for (let i = 0; i < lockedAll.length; i++) {
      for (let j = i + 1; j < lockedAll.length; j++) {
        tryPush([lockedAll[i], lockedAll[j]]);
      }
    }
    for (const locked of lockedAll) {
      let added = 0;
      for (const extra of nonLockedAll) {
        if (tryPush([locked, extra]) && ++added >= 10) break;
      }
    }
    if (maxAffixesPerCombo >= 3) {
      const lockedSeeds = combos.filter(c => c.length === 2 && c.some(x => x.matchesLock)).slice(0, 18);
      for (const pair of lockedSeeds) {
        let added3 = 0;
        for (const extra of all) {
          if (pair.includes(extra)) continue;
          if (tryPush([...pair, extra])) {
            added3++;
            if (maxAffixesPerCombo >= 4 && combos.length < perSlotCap * 4) {
              const triple = combos[combos.length - 1];
              if (triple.length === 3) {
                for (const fourth of all.slice(0, 10)) {
                  if (!triple.includes(fourth)) tryPush([...triple, fourth]);
                }
              }
            }
            if (added3 >= 8) break;
          }
        }
      }
    }
  }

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

function resolvePositionSlug(pos, ctx) {
  const explicitSlug = pos?.currentItem?.slug ?? null;
  if (explicitSlug) return explicitSlug;
  const resolvedSlugs = resolveSlugsForTradeTarget(ctx, { baseName: pos?.currentItem?.baseName, lockPoolSlug: true });
  return resolvedSlugs[0] ?? null;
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
    tierCount: affix.tierCount ?? null,
    name: affix.name ?? null,
    template: affix.template,
    twTemplate: affix.twTemplate ?? null,
    cnTemplate: affix.cnTemplate ?? null,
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
  const goalMetricSet = new Set((problem.goals ?? []).map(g => g.metricKey));
  const unlockedAffectedMetrics = new Set();
  for (const pos of problem.positions ?? []) {
    if (pos.locked) continue;
    for (const [k, s] of Object.entries(pos.currentItem?.contributionsScaled ?? {})) {
      if (s !== 0) unlockedAffectedMetrics.add(k);
    }
  }

  const relevantDirections = new Map();
  for (const g of problem.goals ?? []) relevantDirections.set(g.metricKey, g.direction ?? 'higher_is_better');
  for (const g of problem.guards ?? []) {
    if (!relevantDirections.has(g.metricKey) && unlockedAffectedMetrics.has(g.metricKey)) {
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

    const slug = resolvePositionSlug(pos, { rootDir, dataDir, installRoot });

    if (!slug) {
      anyTruncated = true;
      byPosition[posId] = {
        positionKind,
        keepItem: pos.currentItem,
        candidates: [],
      };
      truncationByPosition[posId] = { positionId: posId, slug: null, generatedCount: 0, keptCount: 0, truncated: true, reason: 'missing_slug' };
      continue;
    }

    const itemLevel = itemLevelByPosition?.[posId] ?? pos.currentItem?.itemLevel ?? 82;
    const slotKey = pos.slotKey ?? posId;
    const type = pos.currentItem?.type ?? (positionKind === 'jewel' ? 'Jewel' : slug);
    const slotContext = { slot: { name: slotKey }, item: { type }, weaponSet: problem.context?.weaponSet ?? 1 };
    const lockIds = new Set((problem.affixLocks ?? []).filter(l => l.positionId === posId).flatMap(l => [l.modId, l.affixLinkKey].filter(Boolean)));
    const lockFamilies = new Set((problem.affixLocks ?? []).filter(l => l.positionId === posId).flatMap(l => l.families ?? []));

    const allBases = listBasesForSlug({ rootDir, dataDir }, { slug, maxReqLevel });
    const selectedBases = selectRepresentativeBases(allBases, pos.currentItem?.baseName, relevantDirections, baseMode, slotContext);
    const poolRes = enumerateClassAffixes({ rootDir, dataDir, installRoot }, { slug, pools, itemLevel });
    poolCoverage.patch = poolCoverage.patch ?? poolRes.poolCoverage.patch;
    poolCoverage.source = poolCoverage.source ?? poolRes.poolCoverage.source;
    poolCoverage.byPosition[posId] = { slug, ...poolRes.poolCoverage, baseCount: selectedBases.length };

    const { kept: repAffixes, metricScales } = buildRepresentativeAffixes(poolRes.affixes, relevantDirections, lockIds, lockFamilies, goalMetricSet, slotContext);
    const isJewel = positionKind === 'jewel';
    const prefixLimit = isJewel ? 2 : 3;
    const suffixLimit = isJewel ? 2 : 3;
    const explicitCombos = assembleExplicitCombinations(repAffixes, {
      prefixLimit,
      suffixLimit,
      maxAffixesPerCombo: 4,
      perSlotCap: maxCandidatesPerPosition,
      goalMetrics: goalMetricSet,
      relevantDirections,
    });

    const rawCandidates = [];
    let candSeq = 0;
    for (const baseEntry of selectedBases) {
      const b = baseEntry.base;
      const baseSlug = b.baseName || slug;
      const implicitEffects = b.hasSpecialImplicit
        ? (b.implicitLines ?? []).map(text => ({ text }))
        : [];
      const changesAffixLimits = implicitEffects.some(effect => /\b(?:prefix|suffix) modifier allowed\b/i.test(effect.text));
      const baseEvidence = { implicitEffects };
      if (baseEntry.baseUnverified || changesAffixLimits) {
        baseEvidence.legalityHint = 'unverified';
        baseEvidence.unverifiedReason = baseEntry.baseUnverified ? 'unknown_base' : 'base_affix_limits_unverified';
      }
      // Include a clean implicit-only replacement base when base helps any goal
      if (baseEntry.helpsGoal) {
        rawCandidates.push({
          candidateId: `real:${posId}:${baseSlug}:imp:${++candSeq}`,
          rarity: 'RARE',
          type,
          slotKey,
          baseName: b.baseName,
          slug,
          itemLevel,
          ...baseEvidence,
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
            type,
            slotKey,
            baseName: b.baseName,
            slug,
            itemLevel,
            ...baseEvidence,
            affixes,
          }, { positionKind });
          if (!ev.legal) continue;
          rawCandidates.push({
            candidateId,
            rarity: 'RARE',
            type,
            slotKey,
            baseName: b.baseName,
            slug,
            itemLevel,
            ...baseEvidence,
            affixes,
            _score: scoreScaledForRelevant(ev.worstCaseMinScaled, relevantDirections, goalMetricSet, metricScales),
            _affixCount: combo.length,
            _rollMode: rollMode,
            _minScaled: ev.worstCaseMinScaled,
            _maxScaled: ev.worstCaseMaxScaled,
          });
        }
      }
    }

    // Diverse truncation if rawCandidates > maxCandidatesPerPosition
    let finalCandidates = rawCandidates;
    // Representative tiers, bases, roll values and combinations are sampled
    // before this final cap, so the generated directory is never exhaustive.
    let truncated = true;
    anyTruncated = true;
    let truncationReason = 'representative_candidates';
    if (rawCandidates.length > maxCandidatesPerPosition) {
      truncated = true;
      anyTruncated = true;
      truncationReason = `pool_cap_${maxCandidatesPerPosition}`;
      const picked = new Set();

      // 1. Keep highest-reach & relaxed single-affix extreme candidates
      for (const c of rawCandidates.filter(x => (x._affixCount ?? 0) === 1).sort((a, b) => (b._score ?? 0) - (a._score ?? 0)).slice(0, Math.ceil(maxCandidatesPerPosition * 0.25))) {
        picked.add(c);
      }
      // 2. Keep top per-metric specialists (goal metrics first, reading cached _minScaled / _maxScaled in O(N log N))
      const prioritizedMetrics = [
        ...[...relevantDirections.keys()].filter(k => goalMetricSet.has(k)),
        ...[...relevantDirections.keys()].filter(k => !goalMetricSet.has(k)),
      ];
      for (const mKey of prioritizedMetrics) {
        if (picked.size >= maxCandidatesPerPosition) break;
        const dir = relevantDirections.get(mKey);
        const take = goalMetricSet.has(mKey) ? 8 : 3;
        const bestForMetric = rawCandidates
          .slice()
          .sort((a, b) => {
            const va = dir === 'lower_is_better' ? (a._maxScaled?.[mKey] ?? 0) : (a._minScaled?.[mKey] ?? 0);
            const vb = dir === 'lower_is_better' ? (b._maxScaled?.[mKey] ?? 0) : (b._minScaled?.[mKey] ?? 0);
            return dir === 'lower_is_better' ? va - vb : vb - va;
          })
          .slice(0, take);
        for (const c of bestForMetric) {
          if (picked.size < maxCandidatesPerPosition) picked.add(c);
        }
      }
      // 3. Fill remaining budget by overall normalized synergy score & mid-roll preference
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
      candidates: finalCandidates.map(({ _score, _affixCount, _rollMode, _minScaled, _maxScaled, ...clean }) => clean),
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
  catalog.truncated = anyTruncated;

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

/**
 * Fast position summary: returns current contributions, known affix tiers,
 * and optimistic single-slot max net achievable gain per active metric so UI
 * can display "同底材/同类可提高范围" on hover and sort positions by net improvement space.
 */
export function summarizePositionPotentials(problem, opts = {}) {
  const rootDir = opts.rootDir ?? process.cwd();
  const dataDir = opts.dataDir ?? rootDir;
  const installRoot = opts.installRoot ?? null;
  const relevantMetrics = (problem?.goals ?? []).map(g => g.metricKey);
  for (const gd of problem?.guards ?? []) {
    if (!relevantMetrics.includes(gd.metricKey)) relevantMetrics.push(gd.metricKey);
  }
  const metricDirs = new Map((problem?.metrics ?? []).map(m => [m.metricKey, m.direction ?? 'higher_is_better']));
  const slotCache = new Map();

  return (problem?.positions ?? []).map(pos => {
    const cur = pos.currentItem ?? {};
    const slug = resolvePositionSlug(pos, { rootDir, dataDir, installRoot });
    const ilvl = Number(cur.itemLevel) || 82;
    const isJewel = pos.positionKind === 'jewel';
    const prefixLimit = isJewel ? 2 : 3;
    const suffixLimit = isJewel ? 2 : 3;
    const slotKey = pos.slotKey ?? pos.positionId;
    const slotContext = { slot: { name: slotKey }, item: { type: cur.type ?? (isJewel ? 'Jewel' : slug) } };

    let poolMaxByMetric = {};
    if (slug) {
      const cacheKey = `${slug}|${ilvl}|${pos.positionKind}|${slotKey}|${slotContext.item.type}`;
      if (!slotCache.has(cacheKey)) {
        const computed = {};
        try {
          const poolRes = enumerateClassAffixes({ rootDir, dataDir, installRoot }, {
            slug,
            pools: ['normal'],
            itemLevel: ilvl,
          });
          const bases = listBasesForSlug({ rootDir, dataDir, installRoot }, { slug });
          const maxImplicitByKey = {};
          for (const b of bases) {
            const evB = evaluateBaseContributions(b, metricDirs, slotContext);
            for (const [k, s] of Object.entries(evB.contribMax)) {
              const dir = metricDirs.get(k) ?? 'higher_is_better';
              if (!(k in maxImplicitByKey) || (dir === 'lower_is_better' ? s < maxImplicitByKey[k] : s > maxImplicitByKey[k])) {
                maxImplicitByKey[k] = s;
              }
            }
          }

          for (const mKey of relevantMetrics) {
            const dir = metricDirs.get(mKey) ?? 'higher_is_better';
            // Pick best non-colliding affixes up to prefixLimit + suffixLimit
            const candidates = [];
            for (const a of poolRes.affixes ?? []) {
              const { contributionsScaled } = evaluateTemplateContributionsScaled(a, 'max', slotContext);
              const s = contributionsScaled[mKey] ?? 0;
              if (dir === 'lower_is_better' ? s < 0 : s > 0) {
                candidates.push({ affix: a, scaled: s });
              }
            }
            candidates.sort((a, b) => dir === 'lower_is_better' ? a.scaled - b.scaled : b.scaled - a.scaled);
            const picked = [];
            let pCount = 0;
            let sCount = 0;
            for (const c of candidates) {
              if (picked.some(x => familiesCollide(x.affix, c.affix))) continue;
              if (c.affix.affixType === 'prefix') {
                if (pCount >= prefixLimit) continue;
                pCount++;
              } else if (c.affix.affixType === 'suffix') {
                if (sCount >= suffixLimit) continue;
                sCount++;
              }
              picked.push(c);
            }
            const explicitSum = picked.reduce((sum, x) => sum + x.scaled, 0);
            const impBest = maxImplicitByKey[mKey] ?? 0;
            computed[mKey] = explicitSum + (dir === 'lower_is_better' ? Math.min(0, impBest) : Math.max(0, impBest));
          }
        } catch { /* keep empty on missing pool */ }
        slotCache.set(cacheKey, computed);
      }
      poolMaxByMetric = slotCache.get(cacheKey) ?? {};
    }

    const currentContributions = { ...(cur.contributions ?? {}) };
    const maxAchievableByMetric = {};
    const maxNetGainByMetric = {};
    for (const mKey of relevantMetrics) {
      const dir = metricDirs.get(mKey) ?? 'higher_is_better';
      const curVal = Number(currentContributions[mKey] ?? 0);
      const bestScaled = poolMaxByMetric[mKey];
      if (Number.isFinite(bestScaled)) {
        const bestVal = fromScaledInt(bestScaled);
        maxAchievableByMetric[mKey] = bestVal;
        maxNetGainByMetric[mKey] = Number((dir === 'lower_is_better' ? (curVal - bestVal) : (bestVal - curVal)).toFixed(3));
      } else {
        maxAchievableByMetric[mKey] = null;
        maxNetGainByMetric[mKey] = 0;
      }
    }

    const knownAffixTiers = (cur.affixes ?? []).map(a => ({
      modId: a.modId ?? null,
      affixType: a.affixType ?? null,
      tier: a.tier ?? null,
      tierCount: a.tierCount ?? null,
      lines: a.lines ?? [],
      linesByLang: a.linesByLang ?? null,
      rangeText: a.rangeText ?? null,
    }));

    return {
      positionId: pos.positionId,
      positionKind: pos.positionKind,
      slotKey: pos.slotKey,
      slug,
      baseName: cur.baseName ?? null,
      itemLevel: cur.itemLevel ?? null,
      locked: Boolean(pos.locked),
      lockReason: pos.lockReason ?? null,
      hasTreeImpact: Boolean(cur.hasTreeImpact),
      currentContributions,
      knownAffixTiers,
      maxAchievableByMetric,
      maxNetGainByMetric,
    };
  });
}
