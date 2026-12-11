import {
  TRADE_FILTER_SCHEMA_VERSION,
  buildTradeDraftFromItem,
  compileTradeLink,
} from './trade-search.mjs';
import { loadTradeRules } from './trade-rules.mjs';
import { getVerifiedFourDomainLinks } from './trade-affix-links.mjs';

function formatTemplateLinesWithValues(affix, values = []) {
  const rawLines = Array.isArray(affix?.lines) && affix.lines.length
    ? affix.lines
    : (affix?.template ? String(affix.template).split(/\r?\n/) : []);
  let cursor = 0;
  return rawLines.map(tpl => String(tpl).replace(/\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)|([+-]?\d+(?:\.\d+)?)|#/g, whole => {
    const val = values[cursor++];
    if (val === undefined || val === null || !Number.isFinite(Number(val))) return whole;
    return String(Number(val));
  }));
}

function resolveCategoryForPosition(pos, cand, rules) {
  const slug = String(cand?.slug ?? pos?.currentItem?.slug ?? '').trim();
  const slugLower = slug.toLowerCase();
  const pid = String(pos?.positionId ?? '').toLowerCase();
  if (rules?.categoryById && slugLower) {
    for (const [catId, catMeta] of rules.categoryById.entries()) {
      const catSlugs = Array.isArray(catMeta?.slugs) ? catMeta.slugs : [];
      if (catSlugs.some(s => String(s).toLowerCase() === slugLower)) return catId;
    }
  }
  if (pos?.positionKind === 'jewel' || slugLower === 'sapphire' || slugLower === 'ruby' || slugLower === 'emerald') return 'jewel';
  if (slugLower.includes('ring') || pid.startsWith('ring')) return 'accessory.ring';
  if (slugLower.includes('amulet') || pid.includes('amulet')) return 'accessory.amulet';
  if (slugLower.includes('belt') || pid.includes('belt')) return 'accessory.belt';
  if (slugLower.includes('helmet') || pid.includes('helmet')) return 'armour.helmet';
  if (slugLower.includes('body') || pid.includes('body')) return 'armour.chest';
  if (slugLower.includes('glove') || pid.includes('glove')) return 'armour.gloves';
  if (slugLower.includes('boot') || pid.includes('boot')) return 'armour.boots';
  if (slugLower.includes('wands') || slugLower === 'wand') return 'weapon.wand';
  if (slugLower.includes('foci') || slugLower.includes('focus')) return 'armour.focus';
  if (slugLower.includes('staves') || slugLower.includes('staff')) return 'weapon.staff';
  if (slugLower.includes('sceptre')) return 'weapon.sceptre';
  if (slugLower.includes('shield')) return 'armour.shield';
  if (slugLower.includes('quiver')) return 'armour.quiver';
  if (slugLower.includes('bow')) return 'weapon.bow';
  return null;
}

function findAffixThresholdForComponent(affix, thMap, idx, compIdx) {
  const ranges = Array.isArray(affix?.rollRanges) ? affix.rollRanges : [];
  const r = ranges[compIdx];
  const rMin = r ? Math.min(Number(r[0]), Number(r[1])) : null;
  const rMax = r ? Math.max(Number(r[0]), Number(r[1])) : null;
  const thList = thMap?.[idx] ?? affix?.rollThresholds ?? null;
  const th = Array.isArray(thList) ? thList[compIdx] : null;
  const min = th && th.min !== null && th.min !== undefined ? Number(th.min) : rMin;
  const max = th && th.max !== null && th.max !== undefined ? Number(th.max) : rMax;
  return { rMin, rMax, min, max };
}

function computeScalarConstraint(affix, compBounds, isImplicit) {
  const { rMin, rMax, min, max } = compBounds;
  if (rMin === null || rMax === null || min === null || max === null) {
    return { tradeMin: null, tradeMax: null, constrained: false };
  }
  const fixedRoll = rMax <= rMin;
  const tightMin = min > rMin;
  const tightMax = max < rMax;

  // Negative/penalty ranges (e.g. -10 to -5): Trade2 accepts min/max directly on signed numbers.
  if (rMax <= 0) {
    return {
      tradeMin: fixedRoll ? rMin : (tightMin ? min : null),
      tradeMax: fixedRoll ? null : (tightMax ? max : null),
      constrained: tightMin || tightMax,
    };
  }
  // Positive required explicit affixes must still include at least their lower bound so Trade2 enforces the floor!
  return {
    tradeMin: isImplicit ? (tightMin ? min : null) : min,
    tradeMax: tightMax ? max : null,
    constrained: tightMin || tightMax,
  };
}

export function buildTradeDraftForPlanPosition(problem, catalog, plan, positionId, {
  ctx = {},
  realm = 'intl',
  league = null,
  lang = 'cn',
  allowBroad = false,
  thresholdOverrides = null,
} = {}) {
  const pos = (problem?.positions ?? []).find(p => p.positionId === positionId);
  if (!pos) throw new Error(`找不到目标位置：${positionId}`);

  const validatedPos = plan?.validated?.positions?.find(p => p.positionId === positionId);
  const rep = (plan?.replacements ?? []).find(r => r.positionId === positionId);
  const toCandidateId = rep?.candidateId ?? validatedPos?.toCandidateId ?? `keep:${positionId}`;
  if (!rep || toCandidateId === `keep:${positionId}` || validatedPos?.changed === false) {
    return {
      positionId,
      candidateId: `keep:${positionId}`,
      isKeep: true,
      skipped: true,
      readiness: 'keep',
      manualReviewItems: [],
      acceptedLossesNote: '',
      draft: null,
      compiled: null,
    };
  }

  const cand = (catalog?.byPosition?.[positionId]?.candidates ?? []).find(c => c.candidateId === toCandidateId);
  if (!cand) throw new Error(`目录中找不到位置 ${positionId} 的候选件：${toCandidateId}`);

  const rules = loadTradeRules(ctx);
  const verifiedLinks = ctx?.baseRoot || ctx?.dataDir
    ? (getVerifiedFourDomainLinks({ baseRoot: ctx.baseRoot, dataDir: ctx.dataDir })?.links ?? {})
    : {};
  const category = resolveCategoryForPosition(pos, cand, rules);
  const affixes = Array.isArray(cand.affixes) ? cand.affixes : [];
  const reqIdxSet = new Set(plan?.difficulty?.requiredAffixIndexesByPos?.[positionId] ?? []);
  const thMap = thresholdOverrides ?? plan?.difficulty?.relaxedThresholdsByPos?.[positionId] ?? {};

  const manualReviewItems = [];
  const activeAffixEntries = [];

  for (let idx = 0; idx < affixes.length; idx++) {
    const affix = affixes[idx];
    const isImplicit = affix.pool === 'base_implicit' || affix.affixType === 'implicit';
    const isReq = reqIdxSet.has(idx);
    const ranges = Array.isArray(affix.rollRanges) ? affix.rollRanges : [];
    const compBoundsList = ranges.map((_, c) => findAffixThresholdForComponent(affix, thMap, idx, c));
    if (!isReq && !isImplicit) {
      continue;
    }

    const witnessVals = compBoundsList.map((b, c) => affix.rollValues?.[c] ?? b.min ?? b.rMin ?? 0);
    const lines = Array.isArray(affix.lines) && affix.lines.length
      ? formatTemplateLinesWithValues(affix, witnessVals)
      : formatTemplateLinesWithValues({ template: affix.template || affix.modId || '' }, witnessVals);
    const twLines = affix.twTemplate
      ? formatTemplateLinesWithValues({ template: affix.twTemplate }, witnessVals)
      : null;
    const cnLines = affix.cnTemplate
      ? formatTemplateLinesWithValues({ template: affix.cnTemplate }, witnessVals)
      : null;

    const linkedMeta = affix.affixLinkKey ? verifiedLinks[affix.affixLinkKey] ?? null : null;
    const verifiedParts = Array.isArray(affix.tradeParts) ? affix.tradeParts : (Array.isArray(linkedMeta?.parts) ? linkedMeta.parts : null);

    const record = {
      ...affix,
      text: lines.join(' '),
      lines,
      linesByLang: (twLines || cnLines)
        ? {
            en: lines,
            tw: twLines || lines,
            cn: cnLines || twLines || lines,
          }
        : (affix.linesByLang ?? null),
      values: witnessVals,
      verifiedParts,
      _origIdx: idx,
      _isImplicit: isImplicit,
      _compBoundsList: compBoundsList,
      _witnessVals: witnessVals,
    };
    activeAffixEntries.push(record);
  }

  // Decide whether to restrict exact base type:
  // lock base when candidate includes constrained implicits or non-empty base implicit on a different base than generic wildcard
  const implicitEntries = activeAffixEntries.filter(a => a._isImplicit);
  const explicitEntries = activeAffixEntries.filter(a => !a._isImplicit);
  const limitBaseType = Boolean(
    cand.baseName
    && (implicitEntries.length > 0 || cand.requireExactBase || cand.rarity === 'UNIQUE'),
  );

  // Build synthetic PoB2-like item so buildTradeDraftFromItem reuses exact official linking & localization
  const syntheticItem = {
    id: cand.candidateId,
    rarity: cand.rarity || 'RARE',
    type: cand.type || pos?.currentItem?.type || null,
    title: cand.rarity === 'UNIQUE' ? (cand.uniqueName || cand.title || cand.baseName) : '',
    baseName: cand.baseName || pos?.currentItem?.baseName || '',
    itemLevel: cand.itemLevel || pos?.currentItem?.itemLevel || 82,
    corrupted: false,
    affixData: {
      slug: cand.slug || pos?.currentItem?.slug || null,
      itemLevel: cand.itemLevel || pos?.currentItem?.itemLevel || 82,
      isUnique: cand.rarity === 'UNIQUE',
      groups: {
        implicits: implicitEntries,
        prefixes: explicitEntries.filter(a => a.affixType === 'prefix'),
        suffixes: explicitEntries.filter(a => a.affixType !== 'prefix'),
        others: [],
      },
    },
  };

  const draft = buildTradeDraftFromItem(syntheticItem, {
    side: 'current',
    slotKey: pos.slotKey ?? positionId,
    realm,
    league,
    relaxPct: 100,
    ctx,
  });

  if (category) draft.category = category;
  draft.limitBaseType = limitBaseType;
  if (!limitBaseType && cand.baseName) {
    draft.baseName = cand.baseName;
  }

  // Reconcile draft rows with per-item relaxed thresholds and check verified mapping completeness
  const entryLookup = [
    ...syntheticItem.affixData.groups.implicits,
    ...syntheticItem.affixData.groups.prefixes,
    ...syntheticItem.affixData.groups.suffixes,
  ];

  // Align each generated stat row back to its affix component bounds.
  // Because single-line affixes emit 1 row per affix and multi-line linked hybrids emit consecutive hybridGroupId rows,
  // tracking active component cursor keeps per-row relaxed thresholds accurate!
  let hybridGroupCounter = new Map();
  let curEntryCursor = 0;
  let curPartCursor = 0;
  const boundsByRow = new Map();

  for (const row of draft.stats) {
    let matchedEntry = null;
    if (row.hybridGroupId) {
      if (!hybridGroupCounter.has(row.hybridGroupId)) {
        // Find next multiline entry
        while (curEntryCursor < entryLookup.length && (entryLookup[curEntryCursor].lines?.length ?? 1) <= 1 && !entryLookup[curEntryCursor].verifiedParts) {
          curEntryCursor++;
        }
        matchedEntry = entryLookup[curEntryCursor] ?? null;
        hybridGroupCounter.set(row.hybridGroupId, { entry: matchedEntry, partOffset: 0 });
        curEntryCursor++;
      }
      const state = hybridGroupCounter.get(row.hybridGroupId);
      matchedEntry = state.entry;
      curPartCursor = state.partOffset;
      state.partOffset += Math.max(1, row.actualValues?.length ?? 1);
    } else {
      // Match by modId or next single entry
      matchedEntry = entryLookup.find(e => e.modId && row.modId && e.modId === row.modId)
        ?? entryLookup[curEntryCursor]
        ?? null;
      curPartCursor = 0;
      if (matchedEntry === entryLookup[curEntryCursor]) curEntryCursor++;
    }

    if (matchedEntry) {
      row.origAffixIdx = matchedEntry._origIdx;
      const compIdx = Math.min(curPartCursor, Math.max(0, matchedEntry._compBoundsList.length - 1));
      const comp = matchedEntry._compBoundsList[compIdx];
      if (comp) {
        const isDamageRange = row.actualValues?.length === 2
          && /(?:\d+(?:\.\d+)?|#)\s+to\s+(?:\d+(?:\.\d+)?|#)\s+.*\bdamage\b/i.test(row.textByLang?.en ?? '');
        let scalarBounds = comp;
        if (isDamageRange && matchedEntry._compBoundsList[compIdx + 1]) {
          const upper = matchedEntry._compBoundsList[compIdx + 1];
          // Trade2's scalar damage filter uses the two endpoints' mean.
          scalarBounds = Object.fromEntries(['rMin', 'rMax', 'min', 'max'].map(key => [key,
            Number.isFinite(comp[key]) && Number.isFinite(upper[key]) ? (comp[key] + upper[key]) / 2 : null,
          ]));
          manualReviewItems.push({
            code: 'damage_range_components',
            positionId,
            text: row.textByLang?.[lang] || row.textByLang?.en,
            componentBounds: [comp, upper].map(({ min, max }) => ({ min, max })),
            reason: `规划按伤害下限计算，当前市集适配使用两端均值筛选。请核对物品伤害下限至少为 ${comp.min}，并核对各端点门槛。`,
          });
        }
        let { tradeMin, tradeMax } = computeScalarConstraint(matchedEntry, scalarBounds, matchedEntry._isImplicit);
        if (isDamageRange) {
          if (tradeMin !== null) tradeMin = Math.floor(tradeMin * 10) / 10;
          if (tradeMax !== null) tradeMax = Math.ceil(tradeMax * 10) / 10;
        }
        row.min = tradeMin;
        row.max = tradeMax;
        boundsByRow.set(row, { min: scalarBounds.min, max: scalarBounds.max });
      }
      row.tier = matchedEntry.tier ?? row.tier ?? null;
      row.tierCount = matchedEntry.tierCount ?? row.tierCount ?? null;
      row.tierLabel = matchedEntry.tier ? `T${matchedEntry.tier}${matchedEntry.tierCount ? `/${matchedEntry.tierCount}` : ''}` : row.tierLabel;
    }

    // Force explicit non-hybrid single rows to keep enabled when mapped; inspect unmapped/ambiguous!
    if (row.matchStatus === 'matched') {
      row.enabled = true;
    } else if (row.matchStatus === 'ambiguous') {
      row.enabled = true;
      row.ambiguityConfirmed = Boolean(allowBroad);
      if (!allowBroad) {
        manualReviewItems.push({
          code: 'ambiguous_stat',
          positionId,
          text: row.textByLang?.[lang] || row.textByLang?.en || row.rowId,
          reason: row.reason || '该词条在官方市集中有多个同名候选项，请手动确认具体条目。',
        });
      }
    } else {
      row.enabled = false;
      manualReviewItems.push({
        code: 'unmapped_affix',
        positionId,
        text: row.textByLang?.[lang] || row.textByLang?.en || matchedEntry?.text || row.rowId,
        reason: row.reason || '该词条暂未关联官方 Trade2 stat ID，仅按宽搜条件打开后需在市集页人工复核。',
      });
    }
  }

  // Trade2 applies a stat filter to the item's combined value for that stat ID.
  const mergedRows = [];
  const rowsByStatId = new Map();
  for (const row of draft.stats) {
    if (!row.enabled || !row.statId) {
      mergedRows.push(row);
      continue;
    }
    const previous = rowsByStatId.get(row.statId);
    if (!previous) {
      rowsByStatId.set(row.statId, row);
      mergedRows.push(row);
      continue;
    }
    const previousBounds = boundsByRow.get(previous);
    const rowBounds = boundsByRow.get(row);
    const addBound = side => {
      if (previous[side] == null && row[side] == null) return null;
      const left = previous[side] ?? previousBounds?.[side];
      const right = row[side] ?? rowBounds?.[side];
      return left == null || right == null ? null : Number((left + right).toFixed(4));
    };
    const merged = {
      ...previous,
      min: addBound('min'),
      max: addBound('max'),
      origAffixIndexes: [...(previous.origAffixIndexes ?? [previous.origAffixIdx]), row.origAffixIdx],
      modId: null,
      affixLinkKey: null,
      matchMethod: null,
      affixType: null,
      tierLadder: null,
      tier: null,
      tierCount: null,
      tierLabel: null,
      textByLang: previous.officialTextByLang || previous.textByLang,
    };
    boundsByRow.set(merged, {
      min: previousBounds?.min == null || rowBounds?.min == null ? null : previousBounds.min + rowBounds.min,
      max: previousBounds?.max == null || rowBounds?.max == null ? null : previousBounds.max + rowBounds.max,
    });
    mergedRows[mergedRows.indexOf(previous)] = merged;
    rowsByStatId.set(row.statId, merged);
  }
  draft.stats = mergedRows;

  // Check if local-only class/subclass cannot be expressed without limitBaseType
  const rulesLocal = rules?.categoryById?.get(category);
  if (!limitBaseType && cand.slug && !rulesLocal) {
    manualReviewItems.push({
      code: 'unverified_category',
      positionId,
      text: `${cand.slug} (${cand.baseName || ''})`,
      reason: '该底材分类在当前规则中无一对一官方类别映射，请手动确认搜索范围。',
    });
  }

  // Check mechanism changes on this position (Section 6.4)
  const posMechs = (plan?.validated?.mechanismChanges ?? []).filter(m => m.positionId === positionId);
  const reviewMechs = posMechs.filter(m => m.needsReview);
  for (const m of reviewMechs) {
    manualReviewItems.push({
      code: 'mechanism_needs_review',
      positionId,
      text: m.text,
      reason: m.reason === 'tree_impact'
        ? '涉及天赋半径或改树机制，官方市集不能替代 PoB2 独立复算。'
        : (m.reason === 'granted_skill_removed'
          ? '替换将失去原装备授予的技能，请先确认主技能或替代来源。'
          : '该机制变动依赖关系未知，需人工复核。'),
    });
  }
  for (const reason of plan?.validated?.incompleteReasons ?? []) {
    if (reason.startsWith(`unverified_candidate:${positionId}:`)) {
      manualReviewItems.push({
        code: 'unverified_candidate',
        positionId,
        text: cand.baseName || positionId,
        reason: '该候选的物品合法性尚未验证，请先核对底材和词缀规则。',
      });
    }
  }
  const tradeoffTexts = posMechs.filter(m => !m.needsReview).map(m => m.text);
  const allowedLossItems = (plan?.validated?.losses ?? [])
    .filter(l => l.type === 'allowed_metric_loss')
    .map(l => `${l.metricKey} ${l.netChange ?? l.delta ?? 0}`);
  const acceptedLossesNote = [...tradeoffTexts, ...allowedLossItems].join('；');

  // Re-compile using official compiler
  const compiled = compileTradeLink({
    ...draft,
    allowDropUnresolved: Boolean(allowBroad),
    lang,
  }, ctx);

  const purchaseIssues = compiled.feasibilityIssues ?? [];
  const requirementsFailed = plan?.validated?.valid === false || plan?.validated?.feasibility === 'infeasible';
  if (purchaseIssues.length || requirementsFailed) {
    compiled.ready = false;
    compiled.tradeUrl = null;
    compiled.error = requirementsFailed
      ? '采购门槛未通过目标与保底复验，请调整后重新计算。'
      : '采购门槛未通过市集词池复验，请调整后重新计算。';
  }
  if (requirementsFailed) {
    manualReviewItems.push({ code: 'plan_requirements_not_met', positionId, reason: compiled.error });
  }
  for (const issue of purchaseIssues) {
    manualReviewItems.push({ ...issue, positionId, reason: issue.message });
  }

  // If allowBroad is false and draft still had unmapped/ambiguous stats blocking compiled.ready,
  // also pre-build a clean fallback preview without failing the bridge response!
  const unmappedAll = draft.stats.length > 0 && draft.stats.every(s => s.matchStatus === 'unmatched');
  let readiness = 'exact';
  if (purchaseIssues.length || requirementsFailed) {
    readiness = 'blocked';
  } else if (unmappedAll) {
    readiness = 'unmapped';
  } else if (!compiled.ready) {
    readiness = 'blocked';
  } else if (
    allowBroad
    || manualReviewItems.length > 0
    || (compiled.unresolvedFilters?.length ?? 0) > 0
    || plan?.validated?.mechanismStatus === 'needs_review'
    || (plan?.validated && plan.validated.feasibility !== 'feasible')
  ) {
    readiness = 'broad_review';
  }

  const labelBase = cand.baseName || category || positionId;
  const label = `[${pos.slotKey || positionId}] ${labelBase}`;

  return {
    schemaVersion: TRADE_FILTER_SCHEMA_VERSION,
    positionId,
    slotKey: pos.slotKey || positionId,
    candidateId: toCandidateId,
    label,
    dedupeKey: `upg:${problem.problemId}:${plan.planId}:${positionId}`,
    planTag: {
      problemId: problem.problemId,
      revision: problem.revision,
      planId: plan.planId,
      positionId,
    },
    isKeep: false,
    skipped: false,
    readiness,
    manualReviewItems,
    acceptedLossesNote,
    draft: { ...draft, schemaVersion: TRADE_FILTER_SCHEMA_VERSION },
    compiled,
  };
}

export function buildTradeBatchForPlan(problem, catalog, plan, opts = {}) {
  const items = [];
  for (const pos of problem?.positions ?? []) {
    const res = buildTradeDraftForPlanPosition(problem, catalog, plan, pos.positionId, opts);
    if (!res.skipped) items.push(res);
  }
  return {
    planId: plan?.planId ?? null,
    problemId: problem?.problemId ?? null,
    revision: problem?.revision ?? null,
    items,
    summary: {
      total: items.length,
      exactCount: items.filter(i => i.readiness === 'exact').length,
      broadReviewCount: items.filter(i => i.readiness === 'broad_review').length,
      unmappedCount: items.filter(i => i.readiness === 'unmapped').length,
      blockedCount: items.filter(i => i.readiness === 'blocked').length,
    },
  };
}
