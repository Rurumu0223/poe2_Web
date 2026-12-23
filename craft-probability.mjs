// A uniform, unordered subset models the requested instances. The chance of
// losing any one instance is different from hitting the entire named subset.
export function uniformChoice(event, candidateIds, selectedIds, count, evidence) {
  const n = candidateIds.length;
  const denominator = count === 2 ? n * (n - 1) / 2 : n;
  const complete = denominator > 0 && selectedIds.length === count
    && new Set(selectedIds).size === count && selectedIds.every(id => candidateIds.includes(id));
  return {
    event, model: count === 1 ? 'uniform_choice' : 'uniform_subset_without_replacement',
    status: complete ? 'known' : 'incomplete', candidateIds, selectionCount: count,
    selectedIds, combinationCount: denominator, evidence,
    numerator: complete ? 1 : null, denominator: complete ? denominator : null,
    probability: complete ? 1 / denominator : null,
    outcomes: candidateIds.map(id => ({ id, numerator: count, denominator: n, probability: count / n })),
  };
}

export function pendingChance(event, reason, extra = {}) {
  return { event, status: 'pending', probability: null, reason, ...extra };
}

export function chanceSummary(events, incomplete, notApplicable) {
  if (notApplicable) return { status: 'not_applicable', probability: null, events: [] };
  const known = events.length && events.every(e => e.status === 'known'
    && Number.isFinite(e.probability) && e.probability >= 0 && e.probability <= 1);
  const status = incomplete ? 'incomplete' : known ? 'known' : 'pending';
  return { status, probability: status === 'known' ? events.reduce((n, e) => n * e.probability, 1) : null, events };
}

// Each path represents one real prior removal. An impossible target in a
// branch contributes zero, never a smaller denominator. The PoB tags gate
// eligibility. Relative weights are PoE2DB data and are not certified odds.
export function buildDraw(act, paths, pool, verdict, index, count, coverage, revealRerolls = 0) {
  const model = act.results ? 'directed' : act.kind === 'reveal' ? 'unveil'
    : act.kind === 'desecrate' ? 'unrevealed' : 'weight_share';
  const weighted = model === 'weight_share';
  const branches = paths.map(path => {
    const rows = new Map();
    let totalWeight = 0, pendingCount = 0;
    for (const row of pool) {
      const error = verdict(path, row);
      if (error?.status === 'pending') pendingCount++;
      if (error) continue;
      rows.set(row.id, row);
      if (weighted) {
        if (!Number.isFinite(row.weight) || row.weight <= 0 || row.sourceCount !== 1) pendingCount++;
        else totalWeight += row.weight;
      }
    }
    return { removeIds: path.removeIds, rows, candidateCount: rows.size, pendingCount,
      totalWeight: weighted && !pendingCount && totalWeight > 0 && coverage?.mapped === coverage?.total
        && coverage?.total > 0 ? totalWeight : null };
  });
  return { model, index, count, branches, revealRerolls };
}

export function describeDraw(draw, rowIds, selectedRemoval = null, exactRemovalIds = null) {
  const { model, branches, index, count } = draw;
  const exact = exactRemovalIds == null ? null : new Set(exactRemovalIds);
  const selected = exact ? branches.filter(b => b.removeIds.length === exact.size
    && b.removeIds.every(id => exact.has(id)))
    : selectedRemoval == null ? branches : branches.filter(b => b.removeIds.includes(selectedRemoval));
  const detail = selected.map(b => {
    const hits = rowIds.map(id => b.rows.get(id)).filter(Boolean);
    const hitWeight = b.totalWeight == null ? null : hits.reduce((n, row) => n + row.weight, 0);
    return { removeIds: b.removeIds, candidateCount: b.candidateCount, pendingCount: b.pendingCount,
      matchedCount: hits.length, totalWeight: b.totalWeight, hitWeight,
      weightShare: b.totalWeight == null ? null : hitWeight / b.totalWeight };
  });
  const event = model === 'unveil' ? '揭示时出现指定词缀' : model === 'unrevealed' ? '生成指定位置的占位' : '选择新增词缀';
  const extra = { model, index, count, outcomeIds: rowIds, branches: detail,
    conditionalOnRemoval: exactRemovalIds ? [...exactRemovalIds] : selectedRemoval, excludesValues: true };
  if (model === 'directed') {
    const certain = selected.length && selected.every((b, i) => b.candidateCount > 0 && !b.pendingCount
      && detail[i].matchedCount === b.candidateCount);
    if (certain) return { event, status: 'known', probability: 1, evidence: '定向效果覆盖全部合法分支', ...extra };
    return pendingChance(event, '定向材料的可用分支或分支权重待核', extra);
  }
  if (model === 'weight_share') {
    const complete = detail.length && detail.every(b => b.weightShare != null);
    return pendingChance(event, '仅列当前编年史词池权重占比，实际倍率及分支分布未核实', {
      ...extra, weightShare: complete ? detail.reduce((n, b) => n + b.weightShare, 0) / detail.length : null,
      basis: 'poe2db_weights_uniform_removal',
    });
  }
  if (model === 'unrevealed' && selected.length && selected.every((b, i) =>
    b.candidateCount === 1 && !b.pendingCount && detail[i].matchedCount === 1)) {
    return { event, status: 'known', probability: 1, evidence: '仅有一个合法占位', ...extra };
  }
  if (model === 'unveil') {
    return pendingChance(event, '揭示选项、重掷与升阶分布待核', { ...extra, revealRerolls: draw.revealRerolls });
  }
  return pendingChance(event, '亵渎位置概率待核', extra);
}

// A named path fixes the loss set and the order of additions, including tier.
// A precise roll and the union over other possible orders are different events.
function pathChance(events, kind) {
  const factors = [];
  for (const e of events) {
    if (e.outcomeId && e.ranges) continue; // roll within an already selected tier
    if (e.model === 'uniform_choice' || e.model === 'uniform_subset_without_replacement') {
      factors.push({ model: e.model, operation: kind === 'fracture' ? 'fracture' : 'remove',
        candidateIds: e.candidateIds, candidateCount: e.candidateIds.length, selectedIds: e.selectedIds,
        selectionCount: e.selectionCount, combinationCount: e.combinationCount,
        numerator: e.numerator, denominator: e.denominator,
        probability: e.probability, evidence: e.evidence });
    } else if (e.model === 'weight_share') {
      const branch = e.branches.length === 1 ? e.branches[0] : null;
      const available = branch?.matchedCount === 1 && branch.hitWeight > 0 && branch.totalWeight >= branch.hitWeight;
      factors.push({ model: e.model, operation: 'add', index: e.index, outcomeIds: e.outcomeIds,
        ...branch, basis: e.basis, numerator: available ? branch.hitWeight : null,
        denominator: available ? branch.totalWeight : null, probability: available ? branch.weightShare : null,
        ...(!available ? { reason: e.reason } : {}) });
    } else if (e.status === 'known' && e.probability === 1) {
      factors.push({ model: e.model, operation: 'add', index: e.index, outcomeIds: e.outcomeIds,
        evidence: e.evidence, numerator: 1, denominator: 1, probability: 1 });
    } else {
      factors.push({ model: e.model ?? kind, probability: null, reason: e.reason,
        ...(e.candidateIds ? { candidateIds: e.candidateIds } : {}), ...(e.outcomeIds ? { outcomeIds: e.outcomeIds } : {}) });
    }
  }
  const complete = factors.length > 0 && factors.every(f => Number.isFinite(f.probability));
  return { version: 1, ordered: true, excludesValues: true, factors,
    status: !complete ? 'pending' : factors.some(f => f.model === 'weight_share') ? 'estimated' : 'known',
    probability: complete ? factors.reduce((p, f) => p * f.probability, 1) : null };
}

export function describeProbability(act, selection, result, events) {
  if (result.status !== 'available') return chanceSummary([], false, true);
  const { kind } = act;
  if (kind === 'fracture') {
    const choice = uniformChoice('破裂指定词缀', result.targetIds, selection.targetId ? [selection.targetId] : [], 1, '破溃等机会模型');
    result.targetProbabilities = choice.outcomes;
    events.push(choice);
  } else if (kind === 'divine') {
    events.push(pendingChance('重掷指定数值', '各数值的联合分布待核', { targetIds: result.targetIds }));
  } else if (kind === 'corrupt' || kind === 'double') {
    events.push(pendingChance('指定腐化分支', '腐化分支及其权重未完整核实', { branch: selection.branch }));
  }
  if (result.after) result.pathChance = pathChance(events, kind);
  if (result.requiredAdds > 1) events.push(pendingChance('完整新增组合', '逐次条件占比不能替代无序成品概率'));
  return chanceSummary(events, !result.after);
}
