import {
  fromScaledInt,
  toScaledInt,
} from './dist/modifier-projection.js';
import {
  buildUpgradeCatalog,
  evaluateCandidateLegality,
  UPGRADE_PROPOSAL_SCHEMA_VERSION,
  validateUpgradePlan,
} from './upgrade-planner.mjs';
import { buildTradeBatchForPlan } from './upgrade-trade-bridge.mjs';

export const SOLVER_ALGORITHM_VERSION = 'k-layered-bnb/1.0';

function metricDirectionForProblem(problem, metricKey) {
  const goal = problem.goals?.find(g => g.metricKey === metricKey);
  if (goal?.direction) return goal.direction;
  const meta = problem.metrics?.find(m => m.metricKey === metricKey);
  if (meta?.direction && meta.direction !== 'unknown') return meta.direction;
  return 'higher_is_better';
}

function buildStrictRequirementBounds(problem) {
  const reqs = new Map();
  for (const g of problem.goals ?? []) {
    reqs.set(g.metricKey, { direction: g.direction ?? 'higher_is_better', boundScaled: g.targetScaled });
  }
  for (const gd of problem.guards ?? []) {
    const dir = metricDirectionForProblem(problem, gd.metricKey);
    const prev = reqs.get(gd.metricKey);
    if (!prev) {
      reqs.set(gd.metricKey, { direction: dir, boundScaled: gd.floorScaled });
    } else if (dir === 'lower_is_better') {
      reqs.set(gd.metricKey, { direction: dir, boundScaled: Math.min(prev.boundScaled, gd.floorScaled) });
    } else {
      reqs.set(gd.metricKey, { direction: dir, boundScaled: Math.max(prev.boundScaled, gd.floorScaled) });
    }
  }
  return reqs;
}

function candidateForReplacement(problem, catalog, rep) {
  const pos = problem.positions.find(p => p.positionId === rep.positionId);
  if (!pos) return null;
  if (rep.candidateId === `keep:${rep.positionId}` || rep.isKeep) {
    return { ...pos.currentItem, candidateId: `keep:${rep.positionId}`, isKeep: true, occupies: [rep.positionId] };
  }
  return (catalog?.byPosition?.[rep.positionId]?.candidates ?? []).find(c => c.candidateId === rep.candidateId) ?? null;
}

function cloneCandidateWithAffixSubset(cand, keepMaskByAffixIdx, thresholdOverrides = null) {
  const origCount = cand.affixes?.length ?? 0;
  const affixes = (cand.affixes ?? [])
    .map((aff, idx) => {
      if (keepMaskByAffixIdx && !keepMaskByAffixIdx[idx]) return null;
      const thOv = thresholdOverrides?.[idx] ?? null;
      return thOv ? { ...aff, rollThresholds: thOv } : { ...aff };
    })
    .filter(Boolean);
  const {
    contributionsScaled: _cs,
    worstCaseContributions: _wc,
    worstCaseScaled: _ws,
    worstCaseMinScaled: _wmin,
    worstCaseMaxScaled: _wmax,
    legality: _leg,
    evidence: _ev,
    trade: _tr,
    ...rest
  } = cand;
  if (origCount > 0 && affixes.length === 0) {
    delete rest.contributions;
    rest.contributions = {};
  }
  return {
    ...rest,
    affixes,
  };
}

function fastValidateOverrideCandidates(problem, catalog, replacements, overrideCandidatesByPos) {
  // Build a minimal overlay catalog containing ONLY the active replacement items for this plan
  const overlayByPosition = {};
  for (const rep of replacements) {
    const pos = problem.positions.find(p => p.positionId === rep.positionId);
    if (!pos) continue;
    const ov = overrideCandidatesByPos.get(rep.positionId) ?? candidateForReplacement(problem, catalog, rep);
    overlayByPosition[rep.positionId] = {
      positionKind: pos.positionKind,
      keepItem: pos.currentItem,
      candidates: ov ? [ov] : [],
    };
  }
  const tempCatalog = buildUpgradeCatalog({
    catalogRevision: problem.catalogRevision,
    byPosition: overlayByPosition,
    affixTemplates: catalog?.affixTemplates,
    dataFingerprints: catalog?.dataFingerprints,
  });
  const prop = {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: problem.problemId,
    revision: problem.revision,
    catalogRevision: tempCatalog.catalogRevision,
    plans: [{
      planId: 'relax-check',
      replacements: replacements.map(r => ({ positionId: r.positionId, candidateId: r.candidateId })),
    }],
  };
  return validateUpgradePlan(problem, tempCatalog, prop).results[0];
}

function passesPurchaseRequirements(result) {
  return result?.valid
    && (result.feasibility === 'feasible' || result.feasibility === 'incomplete_data')
    && !result.incompleteReasons?.includes('incomplete_passive_tree');
}

function computePlanDifficultyMetrics(problem, replacements, candByPos, requiredExplicitSetByPos, relaxedThresholdsByPos) {
  let extremeRollCount = 0;
  let tightestRatio = 0;
  let constrainedAffixCount = 0;
  let tightestTierRank = 0;
  let requiredAffixCount = 0;
  const bottlenecks = [];

  for (const rep of replacements) {
    const pos = problem.positions.find(p => p.positionId === rep.positionId);
    const cand = candByPos.get(rep.positionId);
    if (!cand || cand.isKeep || cand.displacedBy) continue;
    const reqSet = requiredExplicitSetByPos.get(rep.positionId) ?? new Set();
    const thOvMap = relaxedThresholdsByPos.get(rep.positionId) ?? {};
    const affixes = cand.affixes ?? [];

    if (!affixes.length) {
      // Synthetic fixture candidate without explicit affixes
      const hasContributions = Object.values(cand.contributionsScaled ?? {}).some(s => s !== 0);
      if (hasContributions) requiredAffixCount += 1;
      if (cand.legality?.requiresMaxRoll) {
        extremeRollCount += 1;
        tightestRatio = Math.max(tightestRatio, 1);
        constrainedAffixCount += 1;
      }
      continue;
    }

    for (let idx = 0; idx < affixes.length; idx++) {
      const affix = affixes[idx];
      const isImplicit = affix.pool === 'base_implicit' || affix.affixType === 'implicit';
      const isRequired = !isImplicit && reqSet.has(idx);
      if (isRequired) requiredAffixCount += 1;

      const ranges = Array.isArray(affix.rollRanges) ? affix.rollRanges : [];
      const thresholds = thOvMap[idx] ?? affix.rollThresholds ?? null;
      let affixConstrained = false;
      for (let c = 0; c < ranges.length; c++) {
        const range = ranges[c];
        const rMin = Math.min(Number(range[0]), Number(range[1]));
        const rMax = Math.max(Number(range[0]), Number(range[1]));
        const minS = toScaledInt(rMin);
        const maxS = toScaledInt(rMax);
        if (minS === null || maxS === null || maxS <= minS) continue; // fixed value never counts as floating / max-roll!

        const th = Array.isArray(thresholds) ? thresholds[c] : null;
        const tMin = th && th.min !== null && th.min !== undefined ? Number(th.min) : (affix.rollValues?.[c] ?? rMin);
        const tMax = th && th.max !== null && th.max !== undefined ? Number(th.max) : (affix.rollValues?.[c] ?? rMax);
        const tMinS = toScaledInt(tMin);
        const tMaxS = toScaledInt(tMax);
        const allowedSpan = Math.max(0, tMaxS - tMinS);
        const fullSpan = maxS - minS;
        const tightness = Number((1 - (allowedSpan / fullSpan)).toFixed(4));

        if (!isRequired && !isImplicit && tightness <= 0) continue;
        if (isRequired && affix.tier) {
          const tierScore = 1 / Number(affix.tier);
          tightestTierRank = Math.max(tightestTierRank, tierScore);
        }
        if (tightness > 0) {
          affixConstrained = true;
          tightestRatio = Math.max(tightestRatio, tightness);
          const tierScore = affix.tier ? (1 / Number(affix.tier)) : 1;
          tightestTierRank = Math.max(tightestTierRank, tierScore);
          if (tMinS === maxS || tMaxS === minS) {
            extremeRollCount += 1;
          }
          bottlenecks.push({
            positionId: rep.positionId,
            modId: affix.modId ?? affix.lines?.[0] ?? `affix_${idx}`,
            isImplicit,
            tier: affix.tier ?? null,
            range: [rMin, rMax],
            threshold: [tMin, tMax],
            tightness,
            requiresExtremeRoll: tMinS === maxS || tMaxS === minS,
          });
        }
      }
      if (affixConstrained && !isImplicit) constrainedAffixCount += 1;
    }
    if (pos?.positionKind === 'jewel') {
      // keep consistent
    }
  }

  return {
    extremeRollCount,
    tightestRatio,
    constrainedAffixCount,
    tightestTierRank,
    requiredAffixCount,
    changedPositionCount: replacements.filter(r => r.candidateId !== `keep:${r.positionId}`).length,
    bottlenecks: bottlenecks.sort((a, b) => b.tightness - a.tightness),
  };
}

export function relaxPurchaseThresholds(problem, catalog, validatedPlan, rawReplacements = null) {
  const replacements = rawReplacements
    ?? (validatedPlan?.positions ?? [])
      .filter(p => p.changed && !p.displacedBy)
      .map(p => ({ positionId: p.positionId, candidateId: p.toCandidateId }));

  const candByPos = new Map();
  const affixMaskByPos = new Map();
  const thresholdByPos = new Map();

  for (const rep of replacements) {
    const cand = candidateForReplacement(problem, catalog, rep);
    if (!cand) continue;
    candByPos.set(rep.positionId, cand);
    const affixes = cand.affixes ?? [];
    affixMaskByPos.set(rep.positionId, affixes.map(() => true));
    const thOv = {};
    for (let idx = 0; idx < affixes.length; idx++) {
      const aff = affixes[idx];
      if (!Array.isArray(aff.rollRanges)) continue;
      thOv[idx] = aff.rollRanges.map(([a, b], c) => {
        const rMin = Math.min(a, b);
        const rMax = Math.max(a, b);
        const curTh = aff.rollThresholds?.[c];
        if (curTh && (curTh.min != null || curTh.max != null)) {
          return {
            min: curTh.min != null ? Number(curTh.min) : rMin,
            max: curTh.max != null ? Number(curTh.max) : rMax,
          };
        }
        const witnessVal = aff.rollValues?.[c];
        return witnessVal !== undefined
          ? { min: Number(witnessVal), max: Number(witnessVal) }
          : { min: rMin, max: rMax };
      });
    }
    thresholdByPos.set(rep.positionId, thOv);
  }

  const buildOverrides = () => {
    const map = new Map();
    for (const [pid, cand] of candByPos.entries()) {
      map.set(pid, cloneCandidateWithAffixSubset(cand, affixMaskByPos.get(pid), thresholdByPos.get(pid)));
    }
    return map;
  };

  // Step A: Identify minimal required explicit affixes (drop redundant optional explicit affixes first)
  const requiredExplicitSetByPos = new Map();
  for (const [pid, cand] of candByPos.entries()) {
    const affixes = cand.affixes ?? [];
    const mask = affixMaskByPos.get(pid);
    const reqSet = new Set();
    for (let idx = 0; idx < affixes.length; idx++) {
      const aff = affixes[idx];
      if (aff.pool === 'base_implicit' || aff.affixType === 'implicit') continue;
      mask[idx] = false;
      const check = fastValidateOverrideCandidates(problem, catalog, replacements, buildOverrides());
      if (passesPurchaseRequirements(check)) {
        // Explicit affix is truly optional; leave excluded during Step B so required affixes carry true threshold demand
      } else {
        reqSet.add(idx);
        mask[idx] = true;
      }
    }
    requiredExplicitSetByPos.set(pid, reqSet);
  }

  // Step B: Iteratively relax tightest floating requirement until no further relaxation preserves worst-case feasibility
  let guardIter = 0;
  let progress = true;
  const blocked = new Set();
  while (progress && guardIter < 250) {
    guardIter++;
    progress = false;

    const candidatesToRelax = [];
    for (const [pid, cand] of candByPos.entries()) {
      const affixes = cand.affixes ?? [];
      const thOv = thresholdByPos.get(pid);
      for (let idx = 0; idx < affixes.length; idx++) {
        if (!affixMaskByPos.get(pid)[idx]) continue;
        const aff = affixes[idx];
        const ranges = Array.isArray(aff.rollRanges) ? aff.rollRanges : [];
        const stepSize = Number.isFinite(Number(aff.rollStep)) && Number(aff.rollStep) > 0 ? Number(aff.rollStep) : 1;
        for (let c = 0; c < ranges.length; c++) {
          const rMin = Math.min(Number(ranges[c][0]), Number(ranges[c][1]));
          const rMax = Math.max(Number(ranges[c][0]), Number(ranges[c][1]));
          if (rMax <= rMin) continue;
          const th = thOv[idx][c];
          const curSpan = Math.max(0, th.max - th.min);
          const fullSpan = rMax - rMin;
          const tightness = 1 - (curSpan / fullSpan);
          if (tightness <= 0.0001) continue;
          const isExtreme = (th.min >= rMax || th.max <= rMin) ? 1 : 0;

          if (th.min > rMin) {
            const key = `${pid}:${idx}:${c}:min`;
            if (!blocked.has(key)) {
              candidatesToRelax.push({
                key, pid, idx, c, side: 'min', rBound: rMin, stepSize,
                tightness, isExtreme, tier: aff.tier ?? 99,
              });
            }
          }
          if (th.max < rMax) {
            const key = `${pid}:${idx}:${c}:max`;
            if (!blocked.has(key)) {
              candidatesToRelax.push({
                key, pid, idx, c, side: 'max', rBound: rMax, stepSize,
                tightness, isExtreme, tier: aff.tier ?? 99,
              });
            }
          }
        }
      }
    }

    candidatesToRelax.sort((a, b) =>
      b.isExtreme - a.isExtreme
      || b.tightness - a.tightness
      || a.tier - b.tier
      || a.pid.localeCompare(b.pid),
    );

    for (const move of candidatesToRelax) {
      const th = thresholdByPos.get(move.pid)[move.idx][move.c];
      const prevVal = th[move.side];
      const dist = move.side === 'min' ? (th.min - move.rBound) : (move.rBound - th.max);
      const qStep = Math.max(move.stepSize, Math.ceil(dist / 4));
      const eStep = Math.max(move.stepSize, Math.floor(dist / 8));
      const stepOptions = [...new Set([qStep, eStep, move.stepSize])];

      let accepted = false;
      for (const delta of stepOptions) {
        const nextVal = move.side === 'min'
          ? Math.max(move.rBound, prevVal - delta)
          : Math.min(move.rBound, prevVal + delta);
        if (nextVal === prevVal) continue;
        th[move.side] = nextVal;
        const check = fastValidateOverrideCandidates(problem, catalog, replacements, buildOverrides());
        if (passesPurchaseRequirements(check)) {
          accepted = true;
          progress = true;
          break;
        }
      }
      if (!accepted) {
        th[move.side] = prevVal;
        blocked.add(move.key);
      } else {
        break; // Re-rank tightest bottleneck after each accepted relaxation!
      }
    }
  }

  const difficulty = computePlanDifficultyMetrics(problem, replacements, candByPos, requiredExplicitSetByPos, thresholdByPos);
  const finalValidated = fastValidateOverrideCandidates(problem, catalog, replacements, buildOverrides());

  for (const [pid, thresholds] of thresholdByPos.entries()) {
    const mask = affixMaskByPos.get(pid);
    for (const idx of Object.keys(thresholds)) {
      if (!mask[Number(idx)]) delete thresholds[idx];
    }
  }

  return {
    ...difficulty,
    requiredAffixIndexesByPos: Object.fromEntries([...requiredExplicitSetByPos.entries()].map(([k, s]) => [k, [...s]])),
    relaxedThresholdsByPos: Object.fromEntries(thresholdByPos.entries()),
    validated: finalValidated,
  };
}

export function revalidatePlanThresholds(problem, catalog, replacements = [], thresholdOverridesByPos = {}, requiredAffixIndexesByPos = {}) {
  const candByPos = new Map();
  const reqSetByPos = new Map();
  const thresholdByPos = new Map();
  const overrideCands = new Map();

  for (const rep of replacements) {
    const origCand = candidateForReplacement(problem, catalog, rep);
    if (!origCand || origCand.isKeep) continue;
    candByPos.set(rep.positionId, origCand);
    const reqIdxs = Array.isArray(requiredAffixIndexesByPos?.[rep.positionId])
      ? requiredAffixIndexesByPos[rep.positionId]
      : (origCand.affixes ?? []).map((_, i) => i);
    reqSetByPos.set(rep.positionId, new Set(reqIdxs));

    const posOv = thresholdOverridesByPos?.[rep.positionId] ?? {};
    const thOv = {};
    for (let idx = 0; idx < (origCand.affixes ?? []).length; idx++) {
      const aff = origCand.affixes[idx];
      if (aff.pool !== 'base_implicit' && aff.affixType !== 'implicit' && !reqSetByPos.get(rep.positionId).has(idx)) continue;
      if (!Array.isArray(aff.rollRanges)) continue;
      thOv[idx] = aff.rollRanges.map(([a, b], c) => {
        const rMin = Math.min(a, b);
        const rMax = Math.max(a, b);
        const edited = posOv[idx]?.[c] ?? aff.rollThresholds?.[c] ?? null;
        if (edited && (edited.min != null || edited.max != null)) {
          return {
            min: edited.min != null ? Number(edited.min) : rMin,
            max: edited.max != null ? Number(edited.max) : rMax,
          };
        }
        return { min: rMin, max: rMax };
      });
    }
    thresholdByPos.set(rep.positionId, thOv);
    const mask = (origCand.affixes ?? []).map((aff, idx) =>
      aff.pool === 'base_implicit' || aff.affixType === 'implicit' || reqSetByPos.get(rep.positionId).has(idx),
    );
    overrideCands.set(rep.positionId, cloneCandidateWithAffixSubset(origCand, mask, thOv));
  }

  const overlayByPosition = {};
  for (const pos of problem?.positions ?? []) {
    const rep = replacements.find(r => r.positionId === pos.positionId);
    const cand = rep
      ? (overrideCands.get(pos.positionId) ?? candidateForReplacement(problem, catalog, rep))
      : null;
    overlayByPosition[pos.positionId] = {
      positionKind: pos.positionKind,
      keepItem: pos.currentItem,
      candidates: cand ? [cand] : [],
    };
  }
  const tempCatalog = buildUpgradeCatalog({
    catalogRevision: problem?.catalogRevision,
    byPosition: overlayByPosition,
    affixTemplates: catalog?.affixTemplates,
    dataFingerprints: catalog?.dataFingerprints,
  });
  const prop = {
    schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
    problemId: problem.problemId,
    revision: problem.revision,
    catalogRevision: tempCatalog.catalogRevision,
    plans: [{
      planId: 'manual-revalidate',
      replacements: replacements.map(r => ({ positionId: r.positionId, candidateId: r.candidateId })),
    }],
  };
  const validated = validateUpgradePlan(problem, tempCatalog, prop).results[0];
  const difficulty = computePlanDifficultyMetrics(problem, replacements, candByPos, reqSetByPos, thresholdByPos);
  return {
    validated,
    tempCatalog,
    difficulty: {
      ...difficulty,
      requiredAffixIndexesByPos: Object.fromEntries([...reqSetByPos.entries()].map(([k, s]) => [k, [...s]])),
      relaxedThresholdsByPos: Object.fromEntries(thresholdByPos.entries()),
    },
  };
}

function compareDefaultEasy(a, b) {
  const da = a.difficulty;
  const db = b.difficulty;
  return da.extremeRollCount - db.extremeRollCount
    || Number((da.tightestTierRank - db.tightestTierRank).toFixed(4))
    || Number((da.tightestRatio - db.tightestRatio).toFixed(4))
    || da.constrainedAffixCount - db.constrainedAffixCount
    || da.changedPositionCount - db.changedPositionCount
    || a.signature.localeCompare(b.signature);
}

function compareExtremeMinAffixes(a, b) {
  const da = a.difficulty;
  const db = b.difficulty;
  return da.requiredAffixCount - db.requiredAffixCount
    || da.changedPositionCount - db.changedPositionCount
    || compareDefaultEasy(a, b);
}

function compareMinChanges(a, b) {
  return a.difficulty.changedPositionCount - b.difficulty.changedPositionCount
    || compareDefaultEasy(a, b);
}

export function proposeUpgrades(problem, catalog, limits = {}) {
  const startedAt = Date.now();
  const maxPlans = Number(limits.maxPlans ?? problem.searchBudget?.maxPlans ?? 3);
  const timeoutMs = Number(limits.timeoutMs ?? problem.searchBudget?.timeoutMs ?? 5000);
  const maxVisitedNodes = limits.maxVisitedNodes ?? problem.searchBudget?.maxVisitedNodes ?? Infinity;
  const stopAfterMinK = Boolean(limits.stopAfterMinK);
  const signal = limits.signal ?? null;
  const catalogTruncated = Boolean(limits.catalogTruncated || catalog?.truncated);
  let purchaseRejectedCount = 0;
  const passesTradeValidation = plan => {
    if (!limits.tradeContext || !plan.replacements.length) return true;
    const batch = buildTradeBatchForPlan(problem, catalog, plan, { ctx: limits.tradeContext });
    if (batch.items.some(item => item.compiled?.feasibilityIssues?.length)) {
      purchaseRejectedCount += 1;
      return false;
    }
    return true;
  };

  const reqs = buildStrictRequirementBounds(problem);
  const unlockedPositions = (problem.positions ?? []).filter(p => !p.locked);
  const maxChangedPositions = Math.min(
    unlockedPositions.length,
    Number.isInteger(Number(limits.maxChangedPositions)) && limits.maxChangedPositions !== null
      ? Number(limits.maxChangedPositions)
      : (Number.isInteger(Number(problem.searchBudget?.maxChangedPositions)) && problem.searchBudget?.maxChangedPositions !== null
        ? Number(problem.searchBudget.maxChangedPositions)
        : unlockedPositions.length),
  );

  // Initial shortfalls on hard goals & guards
  const initialShortfalls = new Map();
  let totalInitialShortfall = 0;
  for (const [mKey, { direction, boundScaled }] of reqs.entries()) {
    const curS = problem.baselineScaled?.[mKey] ?? 0;
    const gap = direction === 'lower_is_better' ? Math.max(0, curS - boundScaled) : Math.max(0, boundScaled - curS);
    if (gap > 0) {
      initialShortfalls.set(mKey, gap);
      totalInitialShortfall += gap;
    }
  }

  // Prepare per-position legal replacement candidates & safe optimistic upper bounds
  let hasAnyMultiSlot = false;
  const candidatesByPosIdx = [];
  for (let pIdx = 0; pIdx < unlockedPositions.length; pIdx++) {
    const pos = unlockedPositions[pIdx];
    const poolList = (catalog?.byPosition?.[pos.positionId]?.candidates ?? [])
      .filter(c => !c.isKeep && c.legality?.legal !== false);
    const oldScaled = pos.currentItem?.contributionsScaled ?? {};

    // Sort candidates: highest positive shortfall reduction first, never discarding low-gain options!
    const scoredList = poolList.map(c => {
      if ((c.occupies?.length ?? 1) > 1) hasAnyMultiSlot = true;
      let gainScore = 0;
      for (const [mKey, gap] of initialShortfalls.entries()) {
        const dir = reqs.get(mKey)?.direction ?? 'higher_is_better';
        const cS = (dir === 'lower_is_better' ? (c.worstCaseMaxScaled?.[mKey] ?? c.worstCaseScaled?.[mKey]) : (c.worstCaseMinScaled?.[mKey] ?? c.worstCaseScaled?.[mKey])) ?? c.contributionsScaled?.[mKey] ?? 0;
        const oS = oldScaled[mKey] ?? 0;
        const delta = dir === 'lower_is_better' ? (oS - cS) : (cS - oS);
        if (delta > 0) gainScore += delta / Math.max(1, gap);
      }
      return { cand: c, gainScore };
    }).sort((a, b) => b.gainScore - a.gainScore || a.cand.candidateId.localeCompare(b.cand.candidateId));

    const maxPositiveDeltaByMetric = new Map();
    for (const [mKey, { direction }] of reqs.entries()) {
      let best = 0;
      const oS = oldScaled[mKey] ?? 0;
      for (const { cand: c } of scoredList) {
        const cS = (direction === 'lower_is_better'
          ? (c.worstCaseMaxScaled?.[mKey] ?? c.worstCaseScaled?.[mKey] ?? c.contributionsScaled?.[mKey])
          : (c.worstCaseMinScaled?.[mKey] ?? c.worstCaseScaled?.[mKey] ?? c.contributionsScaled?.[mKey])) ?? 0;
        const gain = direction === 'lower_is_better' ? (oS - cS) : (cS - oS);
        if (gain > best) best = gain;
      }
      maxPositiveDeltaByMetric.set(mKey, best);
    }

    candidatesByPosIdx.push({
      pos,
      list: scoredList.map(x => x.cand),
      maxPositiveDeltaByMetric,
    });
  }

  // Order unlocked positions with highest net improvement first while keeping all positions in search!
  candidatesByPosIdx.sort((a, b) => {
    const scoreOf = entry => {
      let s = 0;
      for (const [mKey, gap] of initialShortfalls.entries()) {
        s += (entry.maxPositiveDeltaByMetric.get(mKey) ?? 0) / Math.max(1, gap);
      }
      return s;
    };
    return scoreOf(b) - scoreOf(a) || a.pos.positionId.localeCompare(b.pos.positionId);
  });

  // Independent bounds are necessary conditions. Each metric can use a
  // different candidate, so reaching these bounds does not prove joint feasibility.
  const requirementBounds = hasAnyMultiSlot ? [] : [...reqs].map(([metricKey, { direction, boundScaled }]) => {
    const baseline = problem.baselineScaled?.[metricKey] ?? 0;
    const sign = direction === 'lower_is_better' ? -1 : 1;
    const gains = candidatesByPosIdx.map(entry => entry.maxPositiveDeltaByMetric.get(metricKey) ?? 0)
      .sort((a, b) => b - a).slice(0, maxChangedPositions);
    const deficit = Math.max(0, sign * (boundScaled - baseline));
    const totalGain = gains.reduce((sum, gain) => sum + gain, 0);
    let minimumChangedPositions = deficit === 0 ? 0 : null;
    let accumulatedGain = 0;
    for (let i = 0; i < gains.length && minimumChangedPositions === null; i++) {
      accumulatedGain += gains[i];
      if (accumulatedGain >= deficit) minimumChangedPositions = i + 1;
    }

    const selectedCurrent = candidatesByPosIdx.reduce((sum, entry) => sum + (entry.pos.currentItem?.contributionsScaled?.[metricKey] ?? 0), 0);
    const fixedContribution = baseline - selectedCurrent;
    const requiredSelectedContribution = boundScaled - fixedContribution;
    const bestContributions = candidatesByPosIdx.map(entry => (entry.pos.currentItem?.contributionsScaled?.[metricKey] ?? 0)
      + (entry.maxPositiveDeltaByMetric.get(metricKey) ?? 0)).sort((a, b) => b - a);
    let minimumContributingPositions = null;
    if (direction !== 'lower_is_better' && requiredSelectedContribution > 0 && bestContributions.every(value => value >= 0)) {
      let sum = 0;
      for (let i = 0; i < bestContributions.length; i++) {
        sum += bestContributions[i];
        if (sum >= requiredSelectedContribution) {
          minimumContributingPositions = i + 1;
          break;
        }
      }
    }
    return {
      metricKey,
      direction,
      before: fromScaledInt(baseline),
      target: fromScaledInt(boundScaled),
      shortfallAtBaseline: fromScaledInt(deficit),
      optimisticAfter: fromScaledInt(baseline + sign * totalGain),
      shortfallAtOptimistic: fromScaledInt(Math.max(0, deficit - totalGain)),
      minimumChangedPositions,
      fixedContribution: fromScaledInt(fixedContribution),
      currentSelectedContribution: fromScaledInt(selectedCurrent),
      requiredSelectedContribution: fromScaledInt(requiredSelectedContribution),
      maximumSingleContribution: direction === 'lower_is_better' ? null : fromScaledInt(bestContributions[0] ?? 0),
      minimumContributingPositions,
    };
  });

  const feasibleRecords = new Map(); // signature -> record
  const reviewRecords = new Map();
  const nearMisses = [];
  let visitedNodes = 0;
  let prunedBranches = 0;
  const completedLayers = [];
  let interruptedLayer = null;
  let terminatedReason = 'completed';

  const checkBudgetStop = currentLayer => {
    if (signal?.aborted) {
      interruptedLayer = currentLayer;
      terminatedReason = 'cancelled';
      return true;
    }
    if (visitedNodes >= maxVisitedNodes) {
      interruptedLayer = currentLayer;
      terminatedReason = 'node_budget';
      return true;
    }
    if ((Date.now() - startedAt) > timeoutMs) {
      interruptedLayer = currentLayer;
      terminatedReason = 'timeout';
      return true;
    }
    return false;
  };

  const canReachGoalsFrom = (posIdx, remSlots, runningWorstByMetric) => {
    if (hasAnyMultiSlot) return true; // Disable additive upper-bound pruning when multi-slot displacement exists
    for (const [mKey, { direction, boundScaled }] of reqs.entries()) {
      const curS = runningWorstByMetric.get(mKey) ?? (problem.baselineScaled?.[mKey] ?? 0);
      const deficit = direction === 'lower_is_better' ? (curS - boundScaled) : (boundScaled - curS);
      if (deficit <= 0) continue;
      if (remSlots <= 0) return false;
      const gains = [];
      for (let i = posIdx; i < candidatesByPosIdx.length; i++) {
        gains.push(candidatesByPosIdx[i].maxPositiveDeltaByMetric.get(mKey) ?? 0);
      }
      gains.sort((a, b) => b - a);
      let topSum = 0;
      for (let t = 0; t < Math.min(remSlots, gains.length); t++) topSum += gains[t];
      if (topSum < deficit) return false;
    }
    return true;
  };

  const candLookupByPos = new Map();
  for (const entry of candidatesByPosIdx) {
    const byId = new Map();
    for (const c of entry.list) byId.set(c.candidateId, c);
    candLookupByPos.set(entry.pos.positionId, byId);
  }

  const computePreRelaxSummary = (chosenReps, res) => {
    let rawExplicitCount = 0;
    let tightestTierScore = 0;
    let witnessMaxCount = 0;
    for (const rep of chosenReps) {
      const cand = candLookupByPos.get(rep.positionId)?.get(rep.candidateId);
      if (!cand || cand.isKeep) continue;
      const affixes = cand.affixes ?? [];
      if (!affixes.length) {
        if (Object.values(cand.contributionsScaled ?? {}).some(s => s !== 0)) rawExplicitCount += 1;
        if (cand.legality?.requiresMaxRoll) witnessMaxCount += 1;
        continue;
      }
      for (const aff of affixes) {
        const isImplicit = aff.pool === 'base_implicit' || aff.affixType === 'implicit';
        if (!isImplicit) rawExplicitCount += 1;
        const tScore = aff.tier ? (1 / Number(aff.tier)) : 1;
        if (tScore > tightestTierScore) tightestTierScore = tScore;
        const ranges = Array.isArray(aff.rollRanges) ? aff.rollRanges : [];
        for (let c = 0; c < ranges.length; c++) {
          const rMin = Math.min(Number(ranges[c][0]), Number(ranges[c][1]));
          const rMax = Math.max(Number(ranges[c][0]), Number(ranges[c][1]));
          if (rMax > rMin && aff.rollValues?.[c] !== undefined && Number(aff.rollValues[c]) >= rMax) {
            witnessMaxCount += 1;
          }
        }
      }
    }
    let minSlackRatio = Infinity;
    for (const m of res.metrics ?? []) {
      const targetVal = m.target ?? m.floor ?? m.ceiling;
      if (targetVal == null || m.worstCaseAfter == null) continue;
      const slack = m.direction === 'lower_is_better' ? (targetVal - m.worstCaseAfter) : (m.worstCaseAfter - targetVal);
      const scaleDen = Math.max(1, Math.abs(targetVal));
      minSlackRatio = Math.min(minSlackRatio, slack / scaleDen);
    }
    if (!Number.isFinite(minSlackRatio)) minSlackRatio = 0;
    return {
      changedPositionCount: res.changedPositionCount,
      rawExplicitCount,
      tightestTierScore,
      witnessMaxCount,
      minSlackRatio,
    };
  };

  const evaluateLeaf = (chosenReps, targetK) => {
    const prop = {
      schemaVersion: UPGRADE_PROPOSAL_SCHEMA_VERSION,
      problemId: problem.problemId,
      revision: problem.revision,
      catalogRevision: catalog?.catalogRevision ?? problem.catalogRevision,
      plans: [{
        planId: `k${targetK}_${chosenReps.map(r => `${r.positionId}=${r.candidateId}`).join('+') || 'keep'}`,
        replacements: chosenReps.map(r => ({ positionId: r.positionId, candidateId: r.candidateId })),
      }],
    };
    const res = validateUpgradePlan(problem, catalog, prop).results[0];
    if (!res?.valid) return;

    if (res.feasibility === 'feasible' || res.feasibility === 'incomplete_data') {
      const signature = res.positions
        .filter(p => p.changed)
        .map(p => `${p.positionId}:${p.toCandidateId}`)
        .sort()
        .join('|') || 'keep_all';
      const records = res.feasibility === 'feasible' ? feasibleRecords : reviewRecords;
      if (records.has(signature)) return;

      records.set(signature, {
        signature,
        planId: res.planId,
        replacements: chosenReps.map(r => ({ positionId: r.positionId, candidateId: r.candidateId })),
        validated: res,
        pre: computePreRelaxSummary(chosenReps, res),
      });
    } else if (!feasibleRecords.size && res.feasibility === 'infeasible' && (res.affixLocks ?? []).every(l => l.passed) && !(res.requirementIssues ?? []).length) {
      let normShortfall = 0;
      const missingMetrics = [];
      for (const m of res.metrics ?? []) {
        if (m.shortfall > 0) {
          const baseGap = initialShortfalls.get(m.metricKey) ?? toScaledInt(m.shortfall);
          normShortfall += toScaledInt(m.shortfall) / Math.max(1, baseGap);
          missingMetrics.push({ metricKey: m.metricKey, shortfall: m.shortfall, after: m.worstCaseAfter, target: m.target ?? m.floor });
        }
      }
      nearMisses.push({
        planId: res.planId,
        changedPositionCount: res.changedPositionCount,
        replacements: chosenReps.map(r => ({ positionId: r.positionId, candidateId: r.candidateId })),
        normalizedShortfall: Number(normShortfall.toFixed(4)),
        missingMetrics,
        validated: res,
      });
    }
  };

  const allowMaxRoll = limits.allowMaxRoll !== false;
  const rankingMode = limits.rankingMode || 'default_easy';
  let minFeasibleKFound = null;

  for (let k = 0; k <= maxChangedPositions; k++) {
    if (checkBudgetStop(k)) break;
    if (stopAfterMinK && minFeasibleKFound !== null && k > minFeasibleKFound) break;

    const dfs = (posIdx, remToPick, chosenReps, runningWorstByMetric, usedInstances) => {
      if (checkBudgetStop(k)) return true; // aborted
      if (remToPick === 0) {
        visitedNodes += 1;
        evaluateLeaf(chosenReps, k);
        return false;
      }
      if ((candidatesByPosIdx.length - posIdx) < remToPick) return false;

      if (!canReachGoalsFrom(posIdx, remToPick, runningWorstByMetric)) {
        prunedBranches += 1;
        return false;
      }

      const entry = candidatesByPosIdx[posIdx];
      const pid = entry.pos.positionId;
      const oldScaled = entry.pos.currentItem?.contributionsScaled ?? {};

      // Branch 1: pick a replacement candidate at posIdx
      for (const cand of entry.list) {
        if (cand.instanceId && usedInstances.has(String(cand.instanceId))) continue;
        visitedNodes += 1;
        if (checkBudgetStop(k)) return true;

        const nextRunning = new Map(runningWorstByMetric);
        for (const [mKey, { direction }] of reqs.entries()) {
          const curS = nextRunning.get(mKey) ?? (problem.baselineScaled?.[mKey] ?? 0);
          const cS = (direction === 'lower_is_better'
            ? (cand.worstCaseMaxScaled?.[mKey] ?? cand.worstCaseScaled?.[mKey] ?? cand.contributionsScaled?.[mKey])
            : (cand.worstCaseMinScaled?.[mKey] ?? cand.worstCaseScaled?.[mKey] ?? cand.contributionsScaled?.[mKey])) ?? 0;
          const oS = oldScaled[mKey] ?? 0;
          nextRunning.set(mKey, curS + (cS - oS));
        }

        if (!hasAnyMultiSlot && feasibleRecords.size > 0 && !canReachGoalsFrom(posIdx + 1, remToPick - 1, nextRunning)) {
          prunedBranches += 1;
          continue;
        }

        if (cand.instanceId) usedInstances.add(String(cand.instanceId));
        chosenReps.push({ positionId: pid, candidateId: cand.candidateId });
        const aborted = dfs(posIdx + 1, remToPick - 1, chosenReps, nextRunning, usedInstances);
        chosenReps.pop();
        if (cand.instanceId) usedInstances.delete(String(cand.instanceId));
        if (aborted) return true;
      }

      // Branch 2: skip posIdx (keep current item)
      if ((candidatesByPosIdx.length - (posIdx + 1)) >= remToPick) {
        const aborted = dfs(posIdx + 1, remToPick, chosenReps, runningWorstByMetric, usedInstances);
        if (aborted) return true;
      }
      return false;
    };

    const abortedThisLayer = dfs(0, k, [], new Map(), new Set());
    if (abortedThisLayer) break;
    completedLayers.push(k);
    if (minFeasibleKFound === null && [...feasibleRecords.values()].some(r =>
      r.pre.changedPositionCount === k && (allowMaxRoll || r.pre.witnessMaxCount === 0))) {
      minFeasibleKFound = k;
    }
  }

  // Defer purchase-threshold relaxation until after DFS: exhaustive when <= 48 feasible plans, diversified shortlist otherwise
  const rawFeasibleList = [...feasibleRecords.values()];
  let recordsToRelax;
  if (rawFeasibleList.length <= 48) {
    recordsToRelax = rawFeasibleList;
  } else {
    const pickedSig = new Set();
    recordsToRelax = [];
    const addSlice = (sortedList, take) => {
      let count = 0;
      for (const r of sortedList) {
        if (count >= take) break;
        if (!pickedSig.has(r.signature)) {
          pickedSig.add(r.signature);
          recordsToRelax.push(r);
          count++;
        }
      }
    };
    addSlice(rawFeasibleList.slice().sort((a, b) =>
      a.pre.witnessMaxCount - b.pre.witnessMaxCount
      || a.pre.tightestTierScore - b.pre.tightestTierScore
      || b.pre.minSlackRatio - a.pre.minSlackRatio
      || a.pre.changedPositionCount - b.pre.changedPositionCount
      || a.signature.localeCompare(b.signature),
    ), 16);
    addSlice(rawFeasibleList.slice().sort((a, b) =>
      a.pre.rawExplicitCount - b.pre.rawExplicitCount
      || a.pre.changedPositionCount - b.pre.changedPositionCount
      || b.pre.minSlackRatio - a.pre.minSlackRatio
      || a.signature.localeCompare(b.signature),
    ), 16);
    addSlice(rawFeasibleList.slice().sort((a, b) =>
      a.pre.changedPositionCount - b.pre.changedPositionCount
      || a.pre.rawExplicitCount - b.pre.rawExplicitCount
      || b.pre.minSlackRatio - a.pre.minSlackRatio
      || a.signature.localeCompare(b.signature),
    ), 16);
  }

  const relaxRecord = rec => {
    const relaxed = rec.pre.changedPositionCount === 0
      ? {
          extremeRollCount: 0,
          tightestRatio: 0,
          constrainedAffixCount: 0,
          tightestTierRank: 0,
          requiredAffixCount: 0,
          changedPositionCount: 0,
          bottlenecks: [],
          relaxedThresholdsByPos: {},
          requiredAffixIndexesByPos: {},
          validated: rec.validated,
        }
      : relaxPurchaseThresholds(problem, catalog, rec.validated, rec.replacements);
    return {
      signature: rec.signature,
      planId: rec.planId,
      replacements: rec.replacements,
      validated: relaxed.validated ?? rec.validated,
      difficulty: relaxed,
    };
  };
  const allFeasible = recordsToRelax.map(relaxRecord)
    .filter(rec => passesPurchaseRequirements(rec.validated) && passesTradeValidation(rec));
  if (!allFeasible.length && purchaseRejectedCount > 0 && rawFeasibleList.length > recordsToRelax.length) {
    const attempted = new Set(recordsToRelax.map(rec => rec.signature));
    for (const rec of rawFeasibleList) {
      if (attempted.has(rec.signature)) continue;
      if (checkBudgetStop(maxChangedPositions)) break;
      const relaxed = relaxRecord(rec);
      if (passesPurchaseRequirements(relaxed.validated) && passesTradeValidation(relaxed)) allFeasible.push(relaxed);
    }
  }

  // Select the 3 distinct perspective winners per Section 6.3
  const candidatePlans = allowMaxRoll
    ? allFeasible
    : allFeasible.filter(rec => (rec.difficulty?.extremeRollCount ?? 0) === 0);
  let excludedMaxRollCount = allowMaxRoll ? 0 : (allFeasible.length - candidatePlans.length);

  const bestDefaultEasy = candidatePlans.slice().sort(compareDefaultEasy)[0] ?? null;
  const bestExtremeMinAffixes = candidatePlans.slice().sort(compareExtremeMinAffixes)[0] ?? null;
  const bestMinChanges = candidatePlans.slice().sort(compareMinChanges)[0] ?? null;

  const pickedBySig = new Map();
  const addRole = (rec, role) => {
    if (!rec) return;
    if (!pickedBySig.has(rec.signature)) {
      pickedBySig.set(rec.signature, { ...rec, roles: [role] });
    } else {
      pickedBySig.get(rec.signature).roles.push(role);
    }
  };
  if (rankingMode === 'extreme_min_affixes') {
    addRole(bestExtremeMinAffixes, 'extreme_min_affixes');
    addRole(bestDefaultEasy, 'default_easy');
    addRole(bestMinChanges, 'min_changes');
  } else if (rankingMode === 'min_changes') {
    addRole(bestMinChanges, 'min_changes');
    addRole(bestDefaultEasy, 'default_easy');
    addRole(bestExtremeMinAffixes, 'extreme_min_affixes');
  } else {
    addRole(bestDefaultEasy, 'default_easy');
    addRole(bestExtremeMinAffixes, 'extreme_min_affixes');
    addRole(bestMinChanges, 'min_changes');
  }

  // Fill remaining slots up to maxPlans with genuinely distinct alternatives
  if (pickedBySig.size < maxPlans) {
    const altCmp = rankingMode === 'extreme_min_affixes'
      ? compareExtremeMinAffixes
      : rankingMode === 'min_changes'
        ? compareMinChanges
        : compareDefaultEasy;
    for (const rec of candidatePlans.slice().sort(altCmp)) {
      if (pickedBySig.size >= maxPlans) break;
      if (!pickedBySig.has(rec.signature)) {
        pickedBySig.set(rec.signature, { ...rec, roles: ['alternative'] });
      }
    }
  }

  // Keep numerically promising plans with unresolved evidence visible. Their
  // validator status remains incomplete, and they do not establish optimality.
  const pendingReview = [...reviewRecords.values()]
    .sort((a, b) => a.pre.changedPositionCount - b.pre.changedPositionCount
      || a.pre.rawExplicitCount - b.pre.rawExplicitCount
      || a.signature.localeCompare(b.signature));
  const effectivePendingReview = [];
  for (let index = 0; index < pendingReview.length; index++) {
    const rec = pendingReview[index];
    if (pickedBySig.size >= maxPlans || checkBudgetStop(rec.pre.changedPositionCount)) {
      effectivePendingReview.push(...pendingReview.slice(index));
      break;
    }
    const difficulty = relaxPurchaseThresholds(problem, catalog, rec.validated, rec.replacements);
    if (!allowMaxRoll && (difficulty.extremeRollCount ?? 0) > 0) {
      excludedMaxRollCount += 1;
      continue;
    }
    if (!passesPurchaseRequirements(difficulty.validated)) {
      effectivePendingReview.push(rec);
      continue;
    }
    if (!passesTradeValidation({ ...rec, difficulty, validated: difficulty.validated })) continue;
    effectivePendingReview.push(rec);
    if (pickedBySig.size < maxPlans && !pickedBySig.has(rec.signature)) {
      pickedBySig.set(rec.signature, {
        ...rec,
        validated: difficulty.validated ?? rec.validated,
        difficulty,
        roles: ['alternative'],
      });
    }
  }

  const plans = [...pickedBySig.values()].slice(0, maxPlans).map((rec, idx) => ({
    rank: idx + 1,
    planId: rec.planId,
    roles: rec.roles,
    changedPositionCount: rec.difficulty.changedPositionCount,
    replacements: rec.replacements,
    difficulty: {
      extremeRollCount: rec.difficulty.extremeRollCount,
      tightestRatio: rec.difficulty.tightestRatio,
      constrainedAffixCount: rec.difficulty.constrainedAffixCount,
      requiredAffixCount: rec.difficulty.requiredAffixCount,
      bottlenecks: rec.difficulty.bottlenecks,
      relaxedThresholdsByPos: rec.difficulty.relaxedThresholdsByPos,
      requiredAffixIndexesByPos: rec.difficulty.requiredAffixIndexesByPos,
    },
    validated: rec.validated,
  }));

  const fullSearchExhausted = terminatedReason === 'completed' && !catalogTruncated && purchaseRejectedCount === 0 && completedLayers.length === (maxChangedPositions + 1);
  const fullLayersUpTo = k => !catalogTruncated && purchaseRejectedCount === 0 && terminatedReason !== 'cancelled' && Array.from({ length: k }, (_, i) => i).every(i => completedLayers.includes(i));

  const incompleteRelaxShortlist = !allowMaxRoll && rawFeasibleList.length > recordsToRelax.length && !candidatePlans.length;
  let minChangesProof = 'unproven_incomplete_search';
  if (bestMinChanges) {
    const kMin = bestMinChanges.difficulty.changedPositionCount;
    const unresolvedSmallerPlan = effectivePendingReview.some(r => r.pre.changedPositionCount < kMin);
    minChangesProof = (!unresolvedSmallerPlan && (kMin === 0 || (fullLayersUpTo(kMin) && (interruptedLayer === null || interruptedLayer > kMin))))
      ? 'proven_minimal'
      : 'found_within_budget';
  } else if (fullSearchExhausted && !effectivePendingReview.length && !incompleteRelaxShortlist) {
    minChangesProof = 'proven_infeasible';
  }

  // Propagate proven_minimal into validated.minimality for proven minimum plans
  for (const p of plans) {
    if (p.validated && minChangesProof === 'proven_minimal' && p.changedPositionCount === bestMinChanges?.difficulty.changedPositionCount) {
      p.validated = {
        ...p.validated,
        minimality: {
          status: 'proven_minimal',
          changedPositionCount: p.changedPositionCount,
          maxExcludedK: Math.max(-1, p.changedPositionCount - 1),
          note: p.changedPositionCount === 0
            ? '现有配置已达标，无需更换（0 件）。'
            : `已在完整候选目录下排除 0..${p.changedPositionCount - 1} 件方案，最少需更换 ${p.changedPositionCount} 件。`,
        },
      };
    }
  }

  const optimalProof = keyRec => {
    if (!keyRec) {
      return fullSearchExhausted && !effectivePendingReview.length && !incompleteRelaxShortlist
        ? 'proven_infeasible'
        : 'unproven_incomplete_search';
    }
    return fullSearchExhausted && !effectivePendingReview.length ? 'proven_optimal_in_scope' : 'found_within_budget';
  };

  nearMisses.sort((a, b) => a.normalizedShortfall - b.normalizedShortfall || a.changedPositionCount - b.changedPositionCount);
  const searchScopeNote = (!allowMaxRoll && excludedMaxRollCount > 0 && !plans.length)
    ? '已关闭「允许满 Roll」，已排除必须依赖满 Roll 才能达标的候选方案；如需此类方案请重新勾选「允许满 Roll」。'
    : purchaseRejectedCount > 0
      ? '部分候选未通过市集词池与采购门槛复验，已排除；当前结果仅覆盖通过复验的候选，无法据此证明全局无解或最优。'
    : catalogTruncated
      ? '部分位置候选经过裁剪或上限截断，结论仅代表当前目录样本范围，不构成全局最省或无解证明。'
      : (effectivePendingReview.length
        ? '部分数值候选仍需复核，无法据此证明无解或最优。'
        : !fullSearchExhausted
          ? `搜索于阶段 (${terminatedReason}) 中止，已完成层 [${completedLayers.join(', ')}]，最优性与最少件数待确认。`
          : `已在允许位置和无截断候选目录下穷尽搜索 k = 0..${maxChangedPositions}。`);

  return {
    algorithmVersion: SOLVER_ALGORITHM_VERSION,
    problemId: problem.problemId,
    revision: problem.revision,
    catalogRevision: catalog?.catalogRevision ?? problem.catalogRevision,
    plans,
    perspectives: {
      defaultEasy: bestDefaultEasy ? bestDefaultEasy.planId : null,
      extremeMinAffixes: bestExtremeMinAffixes ? bestExtremeMinAffixes.planId : null,
      minChanges: bestMinChanges ? bestMinChanges.planId : null,
    },
    proofs: {
      catalogTruncated,
      exhaustedAllAllowedLayers: fullSearchExhausted,
      minChanges: minChangesProof,
      defaultEasy: optimalProof(bestDefaultEasy),
      extremeMinAffixes: optimalProof(bestExtremeMinAffixes),
      searchScopeNote,
    },
    nearMisses: plans.length ? [] : nearMisses.slice(0, 3),
    requirementBounds,
    stats: {
      visitedNodes,
      prunedBranches,
      feasibleCount: allFeasible.length,
      purchaseRejectedCount,
      relaxedShortlistCount: allFeasible.length,
      excludedMaxRollCount,
      completedLayers,
      interruptedLayer,
      terminatedReason,
      elapsedMs: Date.now() - startedAt,
      maxChangedPositions,
      totalInitialShortfall: fromScaledInt(totalInitialShortfall),
    },
  };
}
