import { createHash } from 'node:crypto';
import { isEffectiveAffix } from './item-effects.mjs';
import {
  fromScaledInt,
  getLedgerTreeCompleteness,
  isPlannerAdditiveRow,
  plannerRowValue,
  plannerSourceValue,
  normalizeSourceMask,
  projectLedgerRow,
  roundVal,
  toScaledInt,
  canCompareLedgerRow,
  computePlannerShortfall,
} from './dist/modifier-projection.js';
import {
  CANONICAL_STATS,
  PANEL_ROW_DEFS,
  parseModifierLine,
} from './modifier-ledger.mjs';

export const UPGRADE_PROBLEM_SCHEMA_VERSION = 'poe2-upgrade-problem/1.0';
export const UPGRADE_CATALOG_SCHEMA_VERSION = 'poe2-upgrade-catalog/1.0';
export const UPGRADE_PROPOSAL_SCHEMA_VERSION = 'poe2-upgrade-proposal/1.0';
export const UPGRADE_RESULT_SCHEMA_VERSION = 'poe2-upgrade-result/1.0';
export const PLANNER_RULES_VERSION = '1.1.0';

export class UpgradeProblemInputError extends Error {}

export const TRIPLE_RESIST_KEYS = [
  'stat:FireResist:points:global',
  'stat:ColdResist:points:global',
  'stat:LightningResist:points:global',
];

const LOWER_IS_BETTER_RE = /(?:mana_cost|life_cost|skill_cost|cost_inc|reservation_multiplier)/i;
const UNKNOWN_KIND_SET = new Set(['mechanic', 'multiplicative']);

const PANEL_DEF_BY_ROW_KEY = new Map(PANEL_ROW_DEFS.map(d => [d.rowKey, d]));
const CANONICAL_BY_ROW_KEY = new Map();
for (const entry of CANONICAL_STATS.values()) {
  const rk = entry.rowKey || null;
  if (rk && !CANONICAL_BY_ROW_KEY.has(rk)) CANONICAL_BY_ROW_KEY.set(rk, entry);
  for (const op of ['flat', 'increased', 'points', 'cap']) {
    const unit = (op === 'increased' || op === 'points' || op === 'cap') ? '%' : (entry.unit || 'flat');
    const modKey = `mod:${entry.id}:${op}:${unit}:global|perm`;
    if (!CANONICAL_BY_ROW_KEY.has(modKey)) CANONICAL_BY_ROW_KEY.set(modKey, entry);
  }
}

function stableHash(payload) {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
}

function defaultMetricMeta(metricKey, overrides = {}) {
  const panelDef = PANEL_DEF_BY_ROW_KEY.get(metricKey);
  const canon = CANONICAL_BY_ROW_KEY.get(metricKey);
  const labelByLang = overrides.labelByLang ?? panelDef?.labelByLang ?? canon?.labelByLang ?? {
    tw: overrides.label || metricKey,
    cn: overrides.label || metricKey,
    en: overrides.labelEn || overrides.label || metricKey,
  };
  const kind = overrides.kind ?? panelDef?.kind ?? (metricKey.includes(':range:flat:') ? 'range' : 'numeric');
  const operation = overrides.operation ?? panelDef?.operation ?? (kind === 'range' ? 'range' : metricKey.includes(':points:') ? 'points' : metricKey.includes(':increased:') ? 'increased' : metricKey.includes(':cap:') ? 'cap' : 'flat');
  const unit = overrides.unit ?? panelDef?.unit ?? (metricKey.includes(':%:') || metricKey.includes(':points:') || metricKey.includes(':cap:') ? '%' : (canon?.unit ?? ''));
  const scopeMatch = metricKey.match(/:(global|local_weapon|local_armour)(?::([^|]+))?\|(perm|cond:(.*))$/i);
  const scope = overrides.scope ?? {
    locality: scopeMatch?.[1] ?? 'global',
    slotKey: scopeMatch?.[2] ?? null,
    conditional: scopeMatch?.[4] != null,
    condition: scopeMatch?.[4] ?? null,
  };
  const statKey = overrides.statKey ?? panelDef?.statKey ?? canon?.statKey ?? null;
  const direction = inferMetricDirection({ metricKey, kind, scope, direction: overrides.direction });
  return {
    metricKey,
    statKey,
    kind,
    operation,
    unit,
    scope,
    direction,
    valueBasis: kind === 'range' ? 'range_minimum' : 'modifier_sum',
    labelByLang,
  };
}

export function inferMetricDirection(metric) {
  if (!metric || typeof metric !== 'object') return 'unknown';
  if (metric.direction === 'higher_is_better' || metric.direction === 'lower_is_better' || metric.direction === 'unknown') {
    return metric.direction;
  }
  const key = String(metric.metricKey ?? metric.rowKey ?? '');
  if (UNKNOWN_KIND_SET.has(metric.kind)) return 'unknown';
  if (metric.scope?.itemMeta) return 'unknown';
  if (/^mod:.+:range:flat:(?:global|local_(?:weapon|armour):[^|]+)\|/i.test(key)) return 'higher_is_better';
  if (LOWER_IS_BETTER_RE.test(key)) return 'lower_is_better';
  if (PANEL_DEF_BY_ROW_KEY.has(key) || CANONICAL_BY_ROW_KEY.has(key)) {
    return 'higher_is_better';
  }
  if (/^mod:.+:(?:flat|increased|points|cap):[^:]*:(?:global|local_(?:weapon|armour):[^|]+)\|/i.test(key)) {
    return 'higher_is_better';
  }
  return 'unknown';
}

function addScaledMap(target, metricKey, deltaScaled) {
  if (!Number.isInteger(deltaScaled) || deltaScaled === 0) return;
  target[metricKey] = (target[metricKey] ?? 0) + deltaScaled;
}

function mergeScaledMaps(a = {}, b = {}, sign = 1) {
  const out = {};
  for (const [k, v] of Object.entries(a)) {
    if (Number.isInteger(v)) out[k] = (out[k] ?? 0) + v;
  }
  for (const [k, v] of Object.entries(b)) {
    if (Number.isInteger(v)) out[k] = (out[k] ?? 0) + sign * v;
  }
  return out;
}

function toScaledRecord(rawMap = {}) {
  const out = {};
  if (!rawMap || typeof rawMap !== 'object') return out;
  for (const [k, v] of Object.entries(rawMap)) {
    if (Number.isFinite(v)) {
      const s = toScaledInt(v);
      if (s !== null) out[k] = s;
    }
  }
  return out;
}

function formatTemplateLine(template, values = []) {
  const tokenPattern = /\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)|([+-]?\d+(?:\.\d+)?)|#/g;
  let idx = 0;
  return String(template).replace(tokenPattern, whole => {
    const v = values[idx++];
    if (v === undefined || v === null) return whole;
    return Number.isInteger(v) ? String(v) : String(Number(Number(v).toFixed(4)));
  });
}

function extractAffixLinesWithValues(affix, values = null) {
  let lines = affix.templates;
  if (!Array.isArray(lines) || !lines.length) {
    if (affix.template) {
      lines = String(affix.template).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    } else if (Array.isArray(affix.lines) && affix.lines.length) {
      lines = affix.lines;
    } else {
      lines = String(affix.text || affix.en || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    }
  }
  if (!values) return Array.isArray(affix.lines) && affix.lines.length ? affix.lines : lines;
  let cursor = 0;
  return lines.map(line => {
    const count = [...String(line).matchAll(/\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)|([+-]?\d+(?:\.\d+)?)|#/g)].length;
    const componentValues = values.slice(cursor, cursor + count);
    cursor += count;
    return formatTemplateLine(line, componentValues);
  });
}

function computeAffixMetricContributions(affix, rollValuesOverride = null, context = {}, options = {}) {
  const { recordUnparsed = false } = options;
  const contribScaled = {};
  const unmodeled = [];
  const vals = rollValuesOverride ?? affix.rollValues ?? null;

  if (affix.contributions && typeof affix.contributions === 'object' && !rollValuesOverride) {
    if (Array.isArray(affix.contributions)) {
      for (const item of affix.contributions) {
        if (!item?.metricKey || !Number.isFinite(item.value)) continue;
        addScaledMap(contribScaled, item.metricKey, toScaledInt(item.value));
      }
    } else {
      for (const [k, v] of Object.entries(affix.contributions)) {
        if (Number.isFinite(v)) addScaledMap(contribScaled, k, toScaledInt(v));
      }
    }
    return { contribScaled, unmodeled };
  }

  const lines = extractAffixLinesWithValues(affix, vals);
  for (const enLine of lines) {
    const parsed = parseModifierLine(enLine, {}, context);
    if (!parsed) {
      if (recordUnparsed) unmodeled.push({ text: enLine, kind: 'unparsed' });
      continue;
    }
    const list = Array.isArray(parsed) ? parsed : [parsed];
    for (const p of list) {
      if (isPlannerAdditiveRow(p) && Number.isFinite(plannerRowValue(p))) {
        addScaledMap(contribScaled, p.rowKey, toScaledInt(plannerRowValue(p)));
      } else {
        unmodeled.push({ rowKey: p.rowKey, text: enLine, kind: p.kind, conditional: Boolean(p.scope?.conditional) });
      }
    }
  }
  return { contribScaled, unmodeled };
}

function evaluateTradeReadinessForCandidate(candidate) {
  if (!candidate || candidate.isKeep) {
    return { status: 'none', reviewReasons: [], affixCount: 0, mappedAffixCount: 0 };
  }
  if (candidate.trade?.status) {
    return {
      status: candidate.trade.status,
      reviewReasons: Array.isArray(candidate.trade.reviewReasons) ? [...candidate.trade.reviewReasons] : [],
      affixCount: Number(candidate.trade.affixCount) || (candidate.affixes?.length ?? 0),
      mappedAffixCount: Number(candidate.trade.mappedAffixCount) || 0,
    };
  }
  const affixes = Array.isArray(candidate.affixes) ? candidate.affixes : [];
  if (!affixes.length) {
    return {
      status: 'unmapped',
      reviewReasons: ['missing_affix_trade_ids'],
      affixCount: 0,
      mappedAffixCount: 0,
    };
  }
  let mapped = 0;
  const reasons = new Set();
  for (const affix of affixes) {
    const hasIds = Array.isArray(affix.tradeStatIds) && affix.tradeStatIds.length > 0;
    if (hasIds) mapped += 1;
    else reasons.add(`unmapped_affix:${affix.modId || affix.affixLinkKey || affix.text || 'unknown'}`);
    if (affix.tradeNeedsReview) reasons.add(String(affix.tradeReviewReason || 'trade_scope_review'));
    if (Array.isArray(affix.families) && affix.families.length > 0 && affix.tradeCannotLockFamily) {
      reasons.add('trade_cannot_filter_family');
    }
  }
  if (mapped === 0) {
    return { status: 'unmapped', reviewReasons: [...reasons], affixCount: affixes.length, mappedAffixCount: 0 };
  }
  if (mapped < affixes.length || reasons.size > 0) {
    return { status: 'needs_review', reviewReasons: [...reasons], affixCount: affixes.length, mappedAffixCount: mapped };
  }
  return { status: 'exact', reviewReasons: [], affixCount: affixes.length, mappedAffixCount: mapped };
}

function enumerateEndpointAssignments(boundsList, sharedRollGroupFallback = null) {
  if (!boundsList.length) return [[]];
  const groupKeys = [];
  const groupIndexByComponent = new Map();
  for (let c = 0; c < boundsList.length; c++) {
    const gk = boundsList[c].sharedGroup || sharedRollGroupFallback || `__ind_${c}`;
    if (!groupKeys.includes(gk)) groupKeys.push(gk);
    groupIndexByComponent.set(c, groupKeys.indexOf(gk));
  }
  if (groupKeys.length <= 6) {
    const results = [];
    const total = 1 << groupKeys.length;
    for (let mask = 0; mask < total; mask++) {
      const vals = [];
      for (let c = 0; c < boundsList.length; c++) {
        const gIdx = groupIndexByComponent.get(c);
        const takeMax = Boolean((mask >> gIdx) & 1);
        vals.push(takeMax ? boundsList[c].tMax : boundsList[c].tMin);
      }
      results.push(vals);
    }
    return results;
  }
  return [
    boundsList.map(b => b.tMin),
    boundsList.map(b => b.tMax),
  ];
}

export function evaluateCandidateLegality(candidate, {
  positionKind = 'equipment',
  rollOverrides = null,
} = {}) {
  if (!candidate || typeof candidate !== 'object') {
    return {
      status: 'illegal',
      legal: false,
      verified: false,
      issues: [{ code: 'invalid_candidate', message: '候选物品不是有效对象。' }],
      requiresMaxRoll: false,
      prefixCount: 0,
      suffixCount: 0,
      evidence: {
        itemLegality: 'illegal',
        additiveCoverage: 'partial_unmodeled',
        tradeExpressibility: 'unmapped',
        marketListingObserved: false,
      },
      contributionsScaled: {},
      worstCaseScaled: {},
      worstCaseMinScaled: {},
      worstCaseMaxScaled: {},
      unmodeledEffects: [],
    };
  }

  if (candidate.isKeep) {
    const contribScaled = candidate.contributionsScaled
      ? { ...candidate.contributionsScaled }
      : toScaledRecord(candidate.contributions);
    return {
      status: 'verified',
      legal: true,
      verified: true,
      issues: [],
      requiresMaxRoll: false,
      prefixCount: 0,
      suffixCount: 0,
      evidence: {
        itemLegality: 'verified',
        additiveCoverage: candidate.unmodeledEffects?.length ? 'partial_unmodeled' : 'full',
        tradeExpressibility: 'none',
        marketListingObserved: false,
      },
      contributionsScaled: contribScaled,
      worstCaseScaled: { ...contribScaled },
      worstCaseMinScaled: { ...contribScaled },
      worstCaseMaxScaled: { ...contribScaled },
      unmodeledEffects: Array.isArray(candidate.unmodeledEffects) ? [...candidate.unmodeledEffects] : [],
    };
  }

  const issues = [];
  let unverifiedReasons = [];
  let prefixCount = 0;
  let suffixCount = 0;
  let requiresMaxRoll = Boolean(candidate.requiresMaxRoll);
  let requiresWitnessMaxRoll = Boolean(candidate.requiresWitnessMaxRoll);
  const rarity = String(candidate.rarity ?? 'RARE').toUpperCase();
  const isJewel = positionKind === 'jewel' || candidate.positionKind === 'jewel' || candidate.type === 'Jewel';
  const defaultLimit = rarity === 'MAGIC' ? 1 : (isJewel ? 2 : 3);
  const prefixLimit = rarity === 'UNIQUE' ? Infinity : (Number(candidate.prefixLimit) || defaultLimit);
  const suffixLimit = rarity === 'UNIQUE' ? Infinity : (Number(candidate.suffixLimit) || defaultLimit);

  const itemLevel = Number.isFinite(Number(candidate.itemLevel)) ? Number(candidate.itemLevel) : null;
  const affixes = Array.isArray(candidate.affixes) ? candidate.affixes : [];
  const seenFamilies = new Map();
  const sharedRollPctByGroup = new Map();

  let contributionsScaled = {};
  const worstCaseMinScaled = {};
  const worstCaseMaxScaled = {};
  const unmodeledEffects = Array.isArray(candidate.unmodeledEffects) ? [...candidate.unmodeledEffects] : [];

  if (candidate.legalityHint === 'unverified') {
    unverifiedReasons.push(candidate.unverifiedReason || 'candidate_marked_unverified');
  }

  const slotContext = {
    slot: candidate.slotKey ? { name: candidate.slotKey } : null,
    item: { type: candidate.type ?? (isJewel ? 'Jewel' : null) },
    weaponSet: candidate.weaponSet ?? 1,
  };

  if (affixes.length) {
    const preparedAffixes = [];
    for (let idx = 0; idx < affixes.length; idx++) {
      const affix = affixes[idx];
      if (!affix || typeof affix !== 'object') {
        issues.push({ code: 'invalid_affix', index: idx, message: `词缀[${idx}]格式无效。` });
        continue;
      }
      const affixType = String(affix.affixType ?? 'other').toLowerCase();
      if (affixType === 'prefix') prefixCount += 1;
      else if (affixType === 'suffix') suffixCount += 1;

      if (affix.syntheticModId === true || (!affix.modId && !affix.affixLinkKey)) {
        unverifiedReasons.push(`synthetic_or_missing_mod_id:${idx}`);
      }
      if (!affix.pool || affix.pool === 'unknown') {
        unverifiedReasons.push(`unknown_affix_pool:${idx}`);
      }
      if (affix.unknownGenerationCondition) {
        unverifiedReasons.push(`unknown_generation_condition:${idx}`);
      }

      if (Number.isFinite(Number(affix.ilvlReq))) {
        const req = Number(affix.ilvlReq);
        if (itemLevel === null) {
          unverifiedReasons.push(`missing_item_level:${idx}`);
        } else if (itemLevel < req) {
          issues.push({ code: 'ilvl_too_low', index: idx, modId: affix.modId ?? null, itemLevel, ilvlReq: req });
        }
      }

      const families = Array.isArray(affix.families) ? affix.families.filter(Boolean) : (affix.family ? [affix.family] : []);
      for (const fam of families) {
        if (seenFamilies.has(fam)) {
          issues.push({
            code: 'mutually_exclusive_family',
            family: fam,
            firstIndex: seenFamilies.get(fam),
            secondIndex: idx,
          });
        } else {
          seenFamilies.set(fam, idx);
        }
      }

      const override = rollOverrides?.[idx] ?? rollOverrides?.[affix.modId] ?? rollOverrides?.[affix.affixLinkKey] ?? null;
      const rollValues = Array.isArray(override?.rollValues)
        ? override.rollValues
        : (Array.isArray(affix.rollValues) ? affix.rollValues : null);
      const rollRanges = Array.isArray(affix.rollRanges) ? affix.rollRanges : null;
      const rollStep = Number.isFinite(Number(affix.rollStep)) && Number(affix.rollStep) > 0 ? Number(affix.rollStep) : null;
      const thresholds = override?.rollThresholds ?? affix.rollThresholds ?? null;
      const hasThresholds = Array.isArray(thresholds) && rollRanges;

      if (rollValues && rollRanges) {
        if (rollValues.length !== rollRanges.length) {
          issues.push({ code: 'roll_component_count_mismatch', index: idx });
        } else {
          const pcts = [];
          for (let c = 0; c < rollRanges.length; c++) {
            const val = Number(rollValues[c]);
            const range = rollRanges[c];
            if (!Array.isArray(range) || range.length < 2) continue;
            const rMin = Math.min(Number(range[0]), Number(range[1]));
            const rMax = Math.max(Number(range[0]), Number(range[1]));
            const valS = toScaledInt(val);
            const minS = toScaledInt(rMin);
            const maxS = toScaledInt(rMax);
            if (valS === null || minS === null || maxS === null || valS < minS || valS > maxS) {
              issues.push({ code: 'roll_out_of_bounds', index: idx, component: c, value: val, range: [rMin, rMax] });
            } else {
              if (rollStep !== null) {
                const stepS = toScaledInt(rollStep);
                if (stepS > 0 && ((valS - minS) % stepS !== 0)) {
                  issues.push({ code: 'roll_step_invalid', index: idx, component: c, value: val, step: rollStep });
                }
              }
              if (maxS > minS) {
                if (valS === maxS) {
                  requiresWitnessMaxRoll = true;
                  if (!hasThresholds) requiresMaxRoll = true;
                }
                pcts.push((valS - minS) / (maxS - minS));
              }
            }
          }
          if (affix.sharedRollGroup && pcts.length > 1) {
            const firstPct = pcts[0];
            if (pcts.some(p => Math.abs(p - firstPct) > 0.0002)) {
              issues.push({ code: 'shared_roll_mismatch', index: idx, sharedRollGroup: affix.sharedRollGroup });
            }
          }
          if (affix.sharedRollGroup && pcts.length >= 1) {
            const key = String(affix.sharedRollGroup);
            const prev = sharedRollPctByGroup.get(key);
            if (prev !== undefined && Math.abs(prev - pcts[0]) > 0.0002) {
              issues.push({ code: 'shared_roll_mismatch', index: idx, sharedRollGroup: key });
            } else {
              sharedRollPctByGroup.set(key, pcts[0]);
            }
          }
        }
      }

      const { contribScaled, unmodeled } = computeAffixMetricContributions(affix, rollValues, slotContext);
      contributionsScaled = mergeScaledMaps(contributionsScaled, contribScaled, 1);
      unmodeledEffects.push(...unmodeled);

      let componentBounds = null;
      if (hasThresholds) {
        componentBounds = [];
        for (let c = 0; c < rollRanges.length; c++) {
          const range = rollRanges[c];
          const rMin = Math.min(Number(range[0]), Number(range[1]));
          const rMax = Math.max(Number(range[0]), Number(range[1]));
          const th = thresholds[c];
          const tMin = th && th.min !== null && th.min !== undefined ? Number(th.min) : rMin;
          const tMax = th && th.max !== null && th.max !== undefined ? Number(th.max) : rMax;
          const minS = toScaledInt(rMin);
          const maxS = toScaledInt(rMax);
          const tMinS = toScaledInt(tMin);
          const tMaxS = toScaledInt(tMax);
          if (tMinS === null || tMaxS === null || tMinS > tMaxS || tMinS < minS || tMaxS > maxS) {
            issues.push({ code: 'threshold_out_of_bounds', index: idx, component: c, threshold: [tMin, tMax], range: [rMin, rMax] });
            componentBounds.push({ tMin: rMin, tMax: rMax, rMin, rMax, sharedGroup: affix.sharedRollGroup ?? null });
          } else {
            if (maxS > minS && (tMinS === maxS || (tMaxS === minS && tMinS === minS))) {
              requiresMaxRoll = true;
            }
            componentBounds.push({ tMin, tMax, rMin, rMax, sharedGroup: affix.sharedRollGroup ?? null });
          }
        }
      }
      preparedAffixes.push({ idx, affix, contribScaled, componentBounds });
    }

    // Group affixes that share a cross-affix sharedRollGroup so their worst-case endpoints move in lockstep
    const sharedGroupsMap = new Map();
    const independentPrepared = [];
    for (const item of preparedAffixes) {
      const sg = item.affix.sharedRollGroup ? String(item.affix.sharedRollGroup) : null;
      if (sg && item.componentBounds) {
        if (!sharedGroupsMap.has(sg)) sharedGroupsMap.set(sg, []);
        sharedGroupsMap.get(sg).push(item);
      } else {
        independentPrepared.push(item);
      }
    }

    for (const item of independentPrepared) {
      if (!item.componentBounds) {
        for (const [k, s] of Object.entries(item.contribScaled)) {
          worstCaseMinScaled[k] = (worstCaseMinScaled[k] ?? 0) + s;
          worstCaseMaxScaled[k] = (worstCaseMaxScaled[k] ?? 0) + s;
        }
        continue;
      }
      const assignments = enumerateEndpointAssignments(item.componentBounds, null);
      const localMin = {};
      const localMax = {};
      for (const endpointVals of assignments) {
        const { contribScaled: epScaled } = computeAffixMetricContributions(item.affix, endpointVals, slotContext);
        for (const [k, s] of Object.entries(epScaled)) {
          localMin[k] = localMin[k] === undefined ? s : Math.min(localMin[k], s);
          localMax[k] = localMax[k] === undefined ? s : Math.max(localMax[k], s);
        }
      }
      for (const k of new Set([...Object.keys(localMin), ...Object.keys(localMax)])) {
        worstCaseMinScaled[k] = (worstCaseMinScaled[k] ?? 0) + (localMin[k] ?? 0);
        worstCaseMaxScaled[k] = (worstCaseMaxScaled[k] ?? 0) + (localMax[k] ?? 0);
      }
    }

    for (const [, groupItems] of sharedGroupsMap.entries()) {
      const groupMin = {};
      const groupMax = {};
      for (const takeMax of [false, true]) {
        let sumS = {};
        for (const item of groupItems) {
          const vals = item.componentBounds.map(b => (takeMax ? b.tMax : b.tMin));
          const { contribScaled: epScaled } = computeAffixMetricContributions(item.affix, vals, slotContext);
          sumS = mergeScaledMaps(sumS, epScaled, 1);
        }
        for (const [k, s] of Object.entries(sumS)) {
          groupMin[k] = groupMin[k] === undefined ? s : Math.min(groupMin[k], s);
          groupMax[k] = groupMax[k] === undefined ? s : Math.max(groupMax[k], s);
        }
      }
      for (const k of new Set([...Object.keys(groupMin), ...Object.keys(groupMax)])) {
        worstCaseMinScaled[k] = (worstCaseMinScaled[k] ?? 0) + (groupMin[k] ?? 0);
        worstCaseMaxScaled[k] = (worstCaseMaxScaled[k] ?? 0) + (groupMax[k] ?? 0);
      }
    }
  } else {
    // Explicit concise fixture/manual candidate with direct contributions
    contributionsScaled = candidate.contributionsScaled
      ? { ...candidate.contributionsScaled }
      : toScaledRecord(candidate.contributions);
    const directWorst = candidate.worstCaseContributions
      ? toScaledRecord(candidate.worstCaseContributions)
      : { ...contributionsScaled };
    Object.assign(worstCaseMinScaled, directWorst);
    Object.assign(worstCaseMaxScaled, candidate.worstCaseMaxContributions ? toScaledRecord(candidate.worstCaseMaxContributions) : directWorst);
    if (!candidate.contributions && !candidate.contributionsScaled && !candidate.isKeep) {
      unverifiedReasons.push('missing_affixes_and_contributions');
    }
  }

  if (prefixCount > prefixLimit) {
    issues.push({ code: 'prefix_limit_exceeded', prefixCount, prefixLimit });
  }
  if (suffixCount > suffixLimit) {
    issues.push({ code: 'suffix_limit_exceeded', suffixCount, suffixLimit });
  }

  const legal = issues.length === 0;
  const status = !legal ? 'illegal' : (unverifiedReasons.length ? 'unverified' : 'verified');
  const tradeInfo = evaluateTradeReadinessForCandidate(candidate);

  return {
    status,
    legal,
    verified: status === 'verified',
    issues,
    unverifiedReasons,
    requiresMaxRoll,
    requiresWitnessMaxRoll,
    prefixCount,
    suffixCount,
    prefixLimit: Number.isFinite(prefixLimit) ? prefixLimit : null,
    suffixLimit: Number.isFinite(suffixLimit) ? suffixLimit : null,
    evidence: {
      itemLegality: status,
      additiveCoverage: unmodeledEffects.length ? 'partial_unmodeled' : 'full',
      tradeExpressibility: tradeInfo.status,
      marketListingObserved: false,
    },
    trade: tradeInfo,
    contributionsScaled,
    worstCaseScaled: { ...worstCaseMinScaled },
    worstCaseMinScaled,
    worstCaseMaxScaled,
    unmodeledEffects,
  };
}

function normalizeCandidate(raw, positionId, positionKind = 'equipment') {
  const isKeep = Boolean(raw?.isKeep);
  const candidateId = raw?.candidateId ? String(raw.candidateId) : (isKeep ? `keep:${positionId}` : null);
  const occupies = Array.isArray(raw?.occupies) && raw.occupies.length
    ? raw.occupies.map(String)
    : [String(positionId)];
  const evaluation = evaluateCandidateLegality({ ...raw, slotKey: raw?.slotKey ?? positionId, isKeep, candidateId }, { positionKind });
  const contributions = {};
  for (const [k, s] of Object.entries(evaluation.contributionsScaled)) {
    contributions[k] = fromScaledInt(s);
  }
  const worstCaseContributions = {};
  for (const [k, s] of Object.entries(evaluation.worstCaseScaled)) {
    worstCaseContributions[k] = fromScaledInt(s);
  }

  return {
    candidateId,
    positionId: String(positionId),
    positionKind,
    slotKey: raw?.slotKey ?? positionId,
    weaponSet: raw?.weaponSet ?? 1,
    isKeep,
    instanceId: raw?.instanceId ?? null,
    occupies,
    rarity: raw?.rarity ?? (isKeep ? null : 'RARE'),
    type: raw?.type ?? null,
    baseName: raw?.baseName ?? null,
    slug: raw?.slug ?? null,
    itemLevel: raw?.itemLevel ?? null,
    requiresStats: raw?.requiresStats ?? null,
    legalityHint: raw?.legalityHint ?? null,
    unverifiedReason: raw?.unverifiedReason ?? null,
    prefixLimit: raw?.prefixLimit ?? null,
    suffixLimit: raw?.suffixLimit ?? null,
    hasTreeImpact: Boolean(raw?.hasTreeImpact),
    affixes: Array.isArray(raw?.affixes) ? raw.affixes : [],
    implicitEffects: Array.isArray(raw?.implicitEffects) ? raw.implicitEffects : [],
    grantedSkills: Array.isArray(raw?.grantedSkills) ? raw.grantedSkills : [],
    mechanisms: Array.isArray(raw?.mechanisms) ? raw.mechanisms : [],
    unmodeledEffects: evaluation.unmodeledEffects,
    contributions,
    contributionsScaled: evaluation.contributionsScaled,
    worstCaseContributions,
    worstCaseScaled: evaluation.worstCaseScaled,
    worstCaseMinScaled: evaluation.worstCaseMinScaled,
    worstCaseMaxScaled: evaluation.worstCaseMaxScaled,
    legality: {
      status: evaluation.status,
      legal: evaluation.legal,
      verified: evaluation.verified,
      issues: evaluation.issues,
      unverifiedReasons: evaluation.unverifiedReasons,
      requiresMaxRoll: evaluation.requiresMaxRoll,
      requiresWitnessMaxRoll: evaluation.requiresWitnessMaxRoll,
      prefixCount: evaluation.prefixCount,
      suffixCount: evaluation.suffixCount,
    },
    evidence: evaluation.evidence,
    trade: evaluation.trade,
  };
}

export function buildUpgradeCatalog(input = {}) {
  const rawPositions = input.byPosition ?? input.positions ?? {};
  const byPosition = {};
  const candidatesById = new Map();

  for (const [posId, posEntry] of Object.entries(rawPositions)) {
    const positionKind = posEntry?.positionKind ?? (posId.startsWith('J') || /^Jewel/i.test(posId) ? 'jewel' : 'equipment');
    const slotKey = posEntry?.slotKey ?? posEntry?.keepItem?.slotKey ?? posEntry?.currentItem?.slotKey ?? posId;
    const rawList = Array.isArray(posEntry) ? posEntry : (Array.isArray(posEntry?.candidates) ? posEntry.candidates : []);
    const list = [];
    let hasKeep = false;
    for (const rawCand of rawList) {
      const normalized = normalizeCandidate({ ...rawCand, slotKey: rawCand?.slotKey ?? slotKey }, posId, positionKind);
      if (normalized.isKeep) hasKeep = true;
      list.push(normalized);
      if (normalized.candidateId) candidatesById.set(`${posId}::${normalized.candidateId}`, normalized);
    }
    if (!hasKeep) {
      const keepBaseline = posEntry?.keepItem ?? posEntry?.currentItem ?? {};
      const keepCand = normalizeCandidate({
        ...keepBaseline,
        slotKey: keepBaseline.slotKey ?? slotKey,
        candidateId: `keep:${posId}`,
        isKeep: true,
      }, posId, positionKind);
      list.unshift(keepCand);
      candidatesById.set(`${posId}::${keepCand.candidateId}`, keepCand);
    }
    byPosition[posId] = {
      positionId: posId,
      positionKind,
      slotKey,
      candidates: list,
    };
  }

  const affixTemplates = {};
  for (const [key, tpl] of Object.entries(input.affixTemplates ?? {})) {
    affixTemplates[key] = { ...tpl, templateId: tpl?.templateId ?? key };
  }

  const dataFingerprints = {
    rulesVersion: input.dataFingerprints?.rulesVersion ?? PLANNER_RULES_VERSION,
    l10nPatch: input.dataFingerprints?.l10nPatch ?? null,
    affixLinksFingerprint: input.dataFingerprints?.affixLinksFingerprint ?? null,
    mappingFingerprint: input.dataFingerprints?.mappingFingerprint ?? null,
  };

  // Compute deterministic catalogRevision excluding trade mappingFingerprint so trade-only updates don't break solved plans
  const catalogRevision = input.catalogRevision || stableHash({
    schemaVersion: UPGRADE_CATALOG_SCHEMA_VERSION,
    byPosition: Object.entries(byPosition).map(([pid, entry]) => [
      pid,
      entry.positionKind,
      entry.candidates.map(c => [
        c.candidateId,
        c.isKeep,
        c.instanceId,
        c.occupies,
        c.baseName,
        c.itemLevel,
        c.affixes,
        c.contributionsScaled,
        c.worstCaseScaled,
        c.legality.status,
      ]),
    ]),
    affixTemplates,
    rulesVersion: dataFingerprints.rulesVersion,
    l10nPatch: dataFingerprints.l10nPatch,
    affixLinksFingerprint: dataFingerprints.affixLinksFingerprint,
  });

  return {
    schemaVersion: UPGRADE_CATALOG_SCHEMA_VERSION,
    catalogRevision,
    dataFingerprints,
    byPosition,
    affixTemplates,
  };
}

function resolveBuildLedgerForProblem(buildData, weaponSet) {
  if (!buildData) return null;
  if (buildData.schemaVersion && Array.isArray(buildData.rows)) {
    return buildData;
  }
  const ledger = buildData.modifierLedgers?.[weaponSet] ?? buildData.modifierLedger ?? null;
  return ledger;
}

function buildItemSnapshotFromBuildData(buildData, slotKey, ledger, sourceMask, side) {
  const itemContributions = {};
  const itemAffixes = [];
  const itemUnmodeled = [];

  for (const row of ledger?.rows ?? []) {
    const projected = projectLedgerRow(row, sourceMask);
    const matchingSources = [
      ...(projected.filteredGroups?.equipment?.sources ?? []),
      ...(projected.filteredGroups?.jewel?.sources ?? []),
    ].filter(s => s.slotKey === slotKey && s.side === side);
    if (!matchingSources.length) continue;

    if (isPlannerAdditiveRow(row)) {
      let sumS = 0;
      for (const s of matchingSources) {
        const val = plannerSourceValue(row, s);
        if (Number.isFinite(val)) sumS += toScaledInt(val);
      }
      if (sumS !== 0) addScaledMap(itemContributions, row.rowKey, sumS);
    } else {
      for (const s of matchingSources) {
        itemUnmodeled.push({
          rowKey: row.rowKey,
          kind: row.kind,
          scope: row.scope ?? null,
          affixType: s.affixType ?? null,
          tagKeys: Array.isArray(s.tagKeys) ? s.tagKeys : [],
          tagsByLang: s.tagsByLang ?? null,
          lineByLang: s.lineByLang ?? null,
          text: s.lineByLang?.en || row.labelByLang?.en || row.rowKey,
        });
      }
    }
  }

  return { itemContributions, itemAffixes, itemUnmodeled };
}

function getCurrentAffixLockComponents(affix, item, positionKind) {
  // Imported lines already contain the equipped item's actual roll.
  const rolledAffix = affix.lines?.length ? { ...affix, rollValues: null } : affix;
  const { contribScaled, unmodeled } = computeAffixMetricContributions(rolledAffix, null, {
    slot: { name: item.slotKey },
    item: { type: item.type ?? (positionKind === 'jewel' ? 'Jewel' : null) },
    weaponSet: item.weaponSet ?? 1,
  }, { recordUnparsed: true });
  const components = Object.entries(contribScaled).map(([metricKey, minScaled]) => ({
    metricKey,
    minScaled,
    minValue: fromScaledInt(minScaled),
    direction: inferMetricDirection({ metricKey }),
  }));
  return unmodeled.length || components.some(component => component.direction === 'unknown') ? [] : components;
}

function normalizePositionItem(rawItem, positionId, positionKind) {
  const contribsScaled = rawItem?.contributionsScaled
    ? { ...rawItem.contributionsScaled }
    : toScaledRecord(rawItem?.contributions);
  // If rawItem carries affixes without explicit contributions, evaluate them cleanly
  let finalScaled = contribsScaled;
  let unmodeledEffects = Array.isArray(rawItem?.unmodeledEffects) ? [...rawItem.unmodeledEffects] : [];
  if (!Object.keys(finalScaled).length && Array.isArray(rawItem?.affixes) && rawItem.affixes.length) {
    const ev = evaluateCandidateLegality({ ...rawItem, slotKey: rawItem.slotKey ?? positionId, isKeep: false }, { positionKind });
    finalScaled = ev.contributionsScaled;
    unmodeledEffects = ev.unmodeledEffects;
  }
  const contributions = {};
  for (const [k, s] of Object.entries(finalScaled)) contributions[k] = fromScaledInt(s);

  return {
    candidateId: rawItem?.candidateId ?? `keep:${positionId}`,
    isKeep: true,
    instanceId: rawItem?.instanceId ?? null,
    slotKey: rawItem?.slotKey ?? positionId,
    weaponSet: rawItem?.weaponSet ?? 1,
    rarity: rawItem?.rarity ?? null,
    title: rawItem?.title ?? null,
    name: rawItem?.name ?? rawItem?.title ?? null,
    names: rawItem?.names ?? null,
    bases: rawItem?.bases ?? null,
    baseName: rawItem?.baseName ?? null,
    type: rawItem?.type ?? null,
    iconNames: Array.isArray(rawItem?.iconNames) ? rawItem.iconNames : null,
    nodeId: rawItem?.nodeId ?? null,
    slug: rawItem?.slug ?? null,
    itemLevel: rawItem?.itemLevel ?? null,
    hasTreeImpact: Boolean(rawItem?.hasTreeImpact),
    affixes: (Array.isArray(rawItem?.affixes) ? rawItem.affixes : []).map(affix => ({
      ...affix,
      lockComponents: getCurrentAffixLockComponents(affix, { ...rawItem, slotKey: rawItem.slotKey ?? positionId }, positionKind),
    })),
    implicitEffects: Array.isArray(rawItem?.implicitEffects) ? rawItem.implicitEffects : [],
    grantedSkills: Array.isArray(rawItem?.grantedSkills) ? rawItem.grantedSkills : [],
    mechanisms: Array.isArray(rawItem?.mechanisms) ? rawItem.mechanisms : [],
    requiresStats: rawItem?.requiresStats ?? null,
    unmodeledEffects,
    contributions,
    contributionsScaled: finalScaled,
  };
}

function inferFallbackSlug(slotName, item, isJewel) {
  const explicitSlug = item?.affixData?.slug || item?.slug;
  if (explicitSlug) return explicitSlug;
  const itemType = String(item?.type ?? '').toLowerCase();
  const baseName = String(item?.baseName ?? '').toLowerCase();
  if (isJewel) {
    if (baseName.includes('ruby')) return 'Ruby';
    if (baseName.includes('emerald')) return 'Emerald';
    if (baseName.includes('sapphire')) return 'Sapphire';
    return 'Sapphire';
  }
  if (/^ring/i.test(slotName) || itemType === 'ring') return 'Rings';
  if (/^amulet/i.test(slotName) || itemType === 'amulet') return 'Amulets';
  if (/^belt/i.test(slotName) || itemType === 'belt') return 'Belts';
  if (/^helmet/i.test(slotName) || itemType === 'helmet') return 'Helmets';
  if (/^body/i.test(slotName) || itemType.includes('body')) return 'Body_Armours';
  if (/^gloves/i.test(slotName) || itemType === 'gloves') return 'Gloves';
  if (/^boots/i.test(slotName) || itemType === 'boots') return 'Boots';
  if (itemType === 'wand') return 'Wands';
  if (itemType === 'focus') return 'Foci';
  if (itemType === 'staff') return 'Staves';
  if (itemType === 'sceptre') return 'Sceptres';
  if (itemType === 'shield') return 'Shields';
  if (itemType === 'quiver') return 'Quivers';
  if (itemType === 'bow') return 'Bows';
  if (itemType === 'crossbow') return 'Crossbows';
  if (itemType === 'quarterstaff' || itemType === 'warstaff') return 'Quarterstaves';
  if (/^weapon 1/i.test(slotName)) return 'Wands';
  if (/^weapon 2/i.test(slotName)) return 'Foci';
  return null;
}

const TREE_IMPACT_JEWEL_NAME_RE = /\b(?:Time-Lost|From Nothing|Megalomaniac|Controlled Metamorphosis|Prism of Belief|Undying Hate|Heroic Tragedy|Unnatural Instinct)\b/i;
const TREE_IMPACT_LINE_RE = /\b(?:Passives?\s+in\s+Radius|Radius:|Allocates\b|without being connected|Small Passive Skills in Radius|Notable Passive Skills in Radius)\b/i;

function extractStructuredItemMeta(item, slot, buildData, slotName, isJewel, unmodeledEffects = []) {
  const groups = item?.affixData?.groups;
  const affixes = [];
  const allTextLines = [];

  const unparsedDisplayItems = [];
  if (groups && typeof groups === 'object') {
    for (const groupKey of ['implicits', 'prefixes', 'suffixes', 'others']) {
      const list = groups[groupKey];
      if (!Array.isArray(list)) continue;
      for (const entry of list) {
        if (!isEffectiveAffix(entry)) continue;
        const lines = Array.isArray(entry.lines) && entry.lines.length
          ? entry.lines
          : (entry.text ? [entry.text] : []);
        allTextLines.push(...lines);
        const fullText = lines.join(' / ');
        const nums = [...fullText.matchAll(/[+-]?\d+(?:\.\d+)?/g)].map(m => Number(m[0])).filter(Number.isFinite);
        let parsedRanges = null;
        if (entry.rangeText) {
          const rangeParts = [...String(entry.rangeText).matchAll(/([+-]?\d+(?:\.\d+)?)\s*[-–]\s*([+-]?\d+(?:\.\d+)?)/g)];
          if (rangeParts.length) {
            parsedRanges = rangeParts.map(m => [Number(m[1]), Number(m[2])]);
          }
        }
        const affixType = entry.affixType ?? (groupKey === 'implicits' ? 'implicit' : groupKey === 'prefixes' ? 'prefix' : groupKey === 'suffixes' ? 'suffix' : 'other');
        const isRune = affixType === 'rune' || entry.tagKeys?.includes('rune');
        lines.forEach((enLine, lineIdx) => {
          const cleaned = String(enLine || '').replace(/^(?:\{[^{}]+\}\s*)+/, '').trim();
          if (!cleaned || /^(?:corrupted|mirrored|split|unidentified|sanctified|已腐化|已复制|已複製)$/i.test(cleaned)) return;
          if (!parseModifierLine(cleaned, {}, { slot, item, weaponSet: 1 })) {
            const twLine = entry.linesByLang?.tw?.[lineIdx] ?? cleaned;
            const cnLine = entry.linesByLang?.cn?.[lineIdx] ?? twLine;
            unparsedDisplayItems.push({
              rowKey: null,
              kind: 'unparsed',
              scope: null,
              affixType: isRune ? 'rune' : affixType,
              tagKeys: Array.isArray(entry.tagKeys) ? entry.tagKeys : [],
              tagsByLang: entry.tagsByLang ?? null,
              lineByLang: { tw: twLine, cn: cnLine, en: cleaned },
              text: cleaned,
              unparsed: true,
            });
          }
        });
        affixes.push({
          affixType,
          pool: isRune ? 'rune' : (groupKey === 'implicits' ? 'base_implicit' : (item?.rarity === 'UNIQUE' ? 'unique' : entry.pool ?? 'normal')),
          origin: entry.origin ?? null,
          modId: entry.modId ?? null,
          affixLinkKey: entry.affixLinkKey ?? null,
          families: Array.isArray(entry.families) ? entry.families : (entry.family ? [entry.family] : []),
          tier: entry.tier ?? null,
          tierCount: entry.tierCount ?? null,
          tierNote: entry.tierNote ?? null,
          ilvlReq: entry.ilvlReq ?? null,
          rangeText: entry.rangeText ?? null,
          rollPct: typeof entry.rollPct === 'number' ? entry.rollPct : null,
          lines,
          linesByLang: entry.linesByLang ?? null,
          rollValues: nums,
          rollRanges: parsedRanges || nums.map(v => [v, v]),
          tagKeys: Array.isArray(entry.tagKeys) ? entry.tagKeys : [],
          tradeStatIds: Array.isArray(entry.tradeStatIds) ? entry.tradeStatIds : null,
          tradeParts: Array.isArray(entry.tradeParts) ? entry.tradeParts : null,
        });
      }
    }
  } else if (Array.isArray(item?.mods)) {
    allTextLines.push(...item.mods);
  }

  const rawText = String(item?.raw ?? '');
  const titleStr = String(item?.title || item?.name || '');
  const baseStr = String(item?.baseName || '');
  const hasTreeImpact = Boolean(
    item?.hasTreeImpact
    || (isJewel && (
      TREE_IMPACT_JEWEL_NAME_RE.test(`${titleStr} ${baseStr}`)
      || allTextLines.some(l => TREE_IMPACT_LINE_RE.test(l))
      || TREE_IMPACT_LINE_RE.test(rawText)
    )),
  );

  const grantedSkills = [];
  const seenSkills = new Set();
  for (const grp of buildData?.skills?.groups ?? []) {
    if (grp?.slot === slotName && grp?.fromItem) {
      const label = grp.displayLabel || grp.label || grp.gems?.[0]?.name || grp.skills?.[0]?.displayLabel;
      if (label && !seenSkills.has(label.toLowerCase())) {
        seenSkills.add(label.toLowerCase());
        grantedSkills.push(label);
      }
    }
  }
  for (const line of [...allTextLines, ...rawText.split(/\r?\n/)]) {
    const m = String(line).match(/Grants Skill:\s*(.+?)(?:\s*\(|$)/i);
    if (m?.[1]) {
      const sName = m[1].trim();
      if (!seenSkills.has(sName.toLowerCase())) {
        seenSkills.add(sName.toLowerCase());
        grantedSkills.push(sName);
      }
    }
  }

  const mechanisms = [];
  const seenMech = new Set();
  for (const eff of [...unmodeledEffects, ...unparsedDisplayItems]) {
    const txt = String(eff?.text || eff?.rowKey || '').trim();
    if (!txt || seenMech.has(txt)) continue;
    seenMech.add(txt);
    const isConditional = Boolean(eff?.scope?.conditional);
    const isCritical = Boolean(
      isConditional
      || eff?.kind === 'multiplicative'
      || eff?.kind === 'mechanic'
      || /\b(?:Keystone|Trigger|Allocate|Convert|Cannot|immune|Gain\s+\d+%\s+of|Socketed)\b/i.test(txt),
    );
    const isOrdinaryOrUnparsed = !isCritical && (
      eff?.kind === 'range'
      || eff?.kind === 'unparsed'
      || Boolean(eff?.scope?.itemMeta)
      || eff?.scope?.locality === 'local_armour'
      || eff?.scope?.locality === 'local_weapon'
    );
    mechanisms.push({
      effectId: eff?.rowKey || `mech:${txt.toLowerCase().slice(0, 48)}`,
      rowKey: eff?.rowKey ?? null,
      scope: eff?.scope ?? null,
      affixType: eff?.affixType ?? null,
      tagKeys: Array.isArray(eff?.tagKeys) ? eff.tagKeys : [],
      tagsByLang: eff?.tagsByLang ?? null,
      lineByLang: eff?.lineByLang ?? null,
      unparsed: Boolean(eff?.unparsed),
      text: txt,
      critical: isCritical,
      ...(isOrdinaryOrUnparsed ? { verifiedIndependent: true, dependencyClass: 'independent' } : {}),
    });
  }

  const iconNames = [item?.title, item?.name, item?.baseName, item?.type].filter(v => typeof v === 'string' && v.trim());

  return {
    slug: inferFallbackSlug(slotName, item, isJewel),
    affixes,
    hasTreeImpact,
    grantedSkills,
    mechanisms,
    unparsedDisplayItems,
    iconNames: [...new Set(iconNames)],
  };
}

function expandGoalInputs(rawGoals = []) {
  const out = [];
  for (const g of rawGoals) {
    if (!g || typeof g !== 'object') continue;
    if (g.type === 'tripleResist' || g.metricKey === 'tripleResist') {
      for (const key of TRIPLE_RESIST_KEYS) {
        out.push({
          ...g,
          type: 'metric',
          metricKey: key,
          expandedFrom: 'tripleResist',
        });
      }
    } else {
      out.push({ ...g });
    }
  }
  return out;
}

export function buildUpgradeProblem(input = {}, catalog = null) {
  const sourceMode = input.sourceMode === 'manual' ? 'manual' : 'build';
  const weaponSet = Number(input.weaponSet) === 2 ? 2 : 1;
  const sourceMask = normalizeSourceMask(input.sourceMask);
  const problemId = String(input.problemId || `upg_${stableHash({ t: input.title || 'upgrade', s: sourceMode, w: weaponSet })}`);

  const metricRegistry = new Map();
  const registerMetric = (key, overrides = {}) => {
    if (!key) return null;
    if (!metricRegistry.has(key)) {
      metricRegistry.set(key, defaultMetricMeta(key, overrides));
    } else if (overrides && Object.keys(overrides).length) {
      const prev = metricRegistry.get(key);
      metricRegistry.set(key, {
        ...prev,
        ...overrides,
        labelByLang: overrides.labelByLang ?? prev.labelByLang,
      });
    }
    return metricRegistry.get(key);
  };

  let curLedger = null;
  let refLedger = null;
  let ledgerRevision = null;
  let treeCompleteness = { available: true, missingNodeCount: 0 };
  let refTreeCompleteness = { available: true, missingNodeCount: 0 };
  const refProjectedByKey = new Map();
  const baselineScaled = {};
  const fixedScaled = {};
  const positions = [];
  const manualAssumptions = [];

  if (sourceMode === 'build') {
    curLedger = resolveBuildLedgerForProblem(input.buildLedger ?? input.build, weaponSet);
    if (!curLedger) {
      throw new UpgradeProblemInputError('角色模式必须提供有效的当前配装词条台账（build / buildLedger）。');
    }
    if (Number(curLedger.context?.weaponSet) && Number(curLedger.context.weaponSet) !== weaponSet) {
      throw new UpgradeProblemInputError(`武器组不匹配：请求为武器组 ${weaponSet}，但传入台账为武器组 ${curLedger.context.weaponSet}。`);
    }
    ledgerRevision = curLedger.revision ?? null;
    treeCompleteness = getLedgerTreeCompleteness(curLedger);

    const refWeaponSet = Number(input.referenceWeaponSet) === 2 ? 2 : (Number(input.referenceWeaponSet) === 1 ? 1 : weaponSet);
    refLedger = resolveBuildLedgerForProblem(input.referenceLedger ?? input.referenceBuild, refWeaponSet);
    if (refLedger) {
      refTreeCompleteness = getLedgerTreeCompleteness(refLedger);
      for (const row of refLedger.rows ?? []) {
        refProjectedByKey.set(row.rowKey, projectLedgerRow(row, sourceMask));
      }
    }

    for (const row of curLedger.rows ?? []) {
      const projected = projectLedgerRow(row, sourceMask);
      registerMetric(row.rowKey, {
        statKey: row.statKey ?? null,
        kind: row.kind,
        operation: row.operation,
        unit: row.unit ?? '',
        scope: row.scope,
        labelByLang: row.labelByLang,
      });
      if (isPlannerAdditiveRow(row) && Number.isFinite(plannerRowValue(projected))) {
        baselineScaled[row.rowKey] = toScaledInt(plannerRowValue(projected));
      }
    }

    if (Array.isArray(input.positions)) {
      for (const rawPos of input.positions) {
        const positionId = String(rawPos.positionId);
        const positionKind = rawPos.positionKind ?? (positionId.startsWith('J') || /^Jewel/i.test(positionId) ? 'jewel' : 'equipment');
        const currentItem = normalizePositionItem(rawPos.currentItem ?? rawPos, positionId, positionKind);
        positions.push({ positionId, positionKind, slotKey: rawPos.slotKey ?? currentItem.slotKey, currentItem });
      }
    } else if (Array.isArray(input.build?.equipment?.slots)) {
      const byId = new Map((input.build.equipment.items ?? []).map(it => [Number(it.id), it]));
      for (const slot of input.build.equipment.slots) {
        const slotName = String(slot?.name ?? '');
        if (!slotName || slot.isFlask || /^(?:Flask|Charm)\s*\d*$/i.test(slotName)) continue;
        if (/^(?:Arm|Leg)\s*\d+$/i.test(slotName)) continue;
        const isJewel = Boolean(slot.isJewel || slot.nodeId || /^Jewel\s+\d+$/i.test(slotName));
        if (!isJewel) {
          if (!slot.selItemId && /^Ring\s*3$/i.test(slotName)) continue;
          if ((slotName === 'Weapon 1' || slotName === 'Weapon 2') && weaponSet !== 1) continue;
          if ((slotName === 'Weapon 1 Swap' || slotName === 'Weapon 2 Swap') && weaponSet !== 2) continue;
          if (slot.weaponSet && Number(slot.weaponSet) !== weaponSet) continue;
        } else if (!slot.selItemId && !slot.active && slot.shown === false) {
          continue;
        }
        const item = slot.selItemId ? byId.get(Number(slot.selItemId)) ?? null : null;
        const { itemContributions, itemUnmodeled } = buildItemSnapshotFromBuildData(
          input.build,
          slotName,
          curLedger,
          sourceMask,
          curLedger.context?.side ?? 'current',
        );
        const meta = item
          ? extractStructuredItemMeta(item, slot, input.build, slotName, isJewel, itemUnmodeled)
          : { slug: inferFallbackSlug(slotName, null, isJewel), affixes: [], hasTreeImpact: false, grantedSkills: [], mechanisms: [], iconNames: [] };
        const currentItem = normalizePositionItem({
          candidateId: `keep:${slotName}`,
          instanceId: item?.id != null ? `item:${item.id}` : null,
          slotKey: slotName,
          weaponSet,
          rarity: item?.rarity ?? null,
          title: item?.title ?? item?.name ?? null,
          name: item?.title ?? item?.name ?? null,
          names: item?.names ?? null,
          bases: item?.bases ?? null,
          baseName: item?.baseName ?? null,
          type: item?.type ?? null,
          iconNames: meta.iconNames,
          nodeId: slot?.nodeId ?? null,
          slug: meta.slug,
          itemLevel: item?.affixData?.itemLevel ?? item?.itemLevel ?? null,
          hasTreeImpact: meta.hasTreeImpact,
          affixes: meta.affixes,
          grantedSkills: meta.grantedSkills,
          mechanisms: meta.mechanisms,
          requiresStats: item?.requiresStats ?? null,
          contributionsScaled: itemContributions,
          unmodeledEffects: [...itemUnmodeled, ...(meta.unparsedDisplayItems ?? [])],
        }, slotName, isJewel ? 'jewel' : 'equipment');
        positions.push({ positionId: slotName, positionKind: isJewel ? 'jewel' : 'equipment', slotKey: slotName, currentItem });
      }
    }

    // fixed = baseline - Σ positions.currentItem
    let sumPosScaled = {};
    for (const pos of positions) {
      sumPosScaled = mergeScaledMaps(sumPosScaled, pos.currentItem.contributionsScaled, 1);
    }
    const fixedComputed = mergeScaledMaps(baselineScaled, sumPosScaled, -1);
    Object.assign(fixedScaled, fixedComputed);
  } else {
    // Manual mode (works with zero imported build or reference!)
    const baselineMode = input.baselineMode === 'current_total' ? 'current_total' : 'fixed_plus_positions';
    manualAssumptions.push(`manual_mode:${baselineMode}`);
    const refTotals = input.referenceTotals ?? {};
    for (const [k, v] of Object.entries(refTotals)) {
      registerMetric(k);
      if (Number.isFinite(v)) {
        refProjectedByKey.set(k, {
          rowKey: k,
          filteredValue: v,
          filteredSourceCount: 1,
          kind: 'numeric',
          scope: { locality: 'global', conditional: false },
        });
      }
    }

    for (const rawPos of input.positions ?? []) {
      const positionId = String(rawPos.positionId);
      const positionKind = rawPos.positionKind ?? (positionId.startsWith('J') || /^Jewel/i.test(positionId) ? 'jewel' : 'equipment');
      const currentItem = normalizePositionItem(rawPos.currentItem ?? rawPos, positionId, positionKind);
      positions.push({ positionId, positionKind, slotKey: rawPos.slotKey ?? currentItem.slotKey, currentItem });
      for (const k of Object.keys(currentItem.contributionsScaled)) registerMetric(k);
    }

    let sumPosScaled = {};
    for (const pos of positions) {
      sumPosScaled = mergeScaledMaps(sumPosScaled, pos.currentItem.contributionsScaled, 1);
    }

    if (baselineMode === 'current_total') {
      const manualTotalScaled = toScaledRecord(input.currentTotal ?? {});
      for (const k of Object.keys(manualTotalScaled)) registerMetric(k);
      const computedFixed = mergeScaledMaps(manualTotalScaled, sumPosScaled, -1);
      Object.assign(fixedScaled, computedFixed);
      Object.assign(baselineScaled, manualTotalScaled);
    } else {
      const rawFixed = toScaledRecord(input.fixedContributions ?? {});
      for (const k of Object.keys(rawFixed)) registerMetric(k);
      Object.assign(fixedScaled, rawFixed);
      const computedTotal = mergeScaledMaps(rawFixed, sumPosScaled, 1);
      Object.assign(baselineScaled, computedTotal);
    }
  }

  // Register any metric keys declared in catalog or input metric definitions / goals / guards
  for (const mDef of input.metrics ?? []) {
    if (mDef?.metricKey) registerMetric(mDef.metricKey, mDef);
  }
  if (catalog?.byPosition) {
    for (const entry of Object.values(catalog.byPosition)) {
      for (const cand of entry.candidates ?? []) {
        for (const k of Object.keys(cand.contributionsScaled ?? {})) registerMetric(k);
      }
    }
  }

  // Determine locking per position
  const explicitSwappableSet = Array.isArray(input.swappablePositionIds)
    ? new Set(input.swappablePositionIds.map(String))
    : null;
  const explicitLockedSet = new Set((input.lockedPositionIds ?? []).map(String));

  const normalizedPositions = positions.map(pos => {
    let locked = false;
    let lockReason = null;
    if (pos.positionKind === 'equipment' && !sourceMask.equipment) {
      locked = true;
      lockReason = 'source_excluded';
    } else if (pos.positionKind === 'jewel' && !sourceMask.jewel) {
      locked = true;
      lockReason = 'source_excluded';
    } else if (pos.currentItem?.hasTreeImpact) {
      locked = true;
      lockReason = 'requires_tree_recalc';
    } else if (explicitLockedSet.has(pos.positionId)) {
      locked = true;
      lockReason = input.lockReasons?.[pos.positionId] ?? 'user_locked';
    } else if (explicitSwappableSet && !explicitSwappableSet.has(pos.positionId)) {
      locked = true;
      lockReason = 'not_selected_swappable';
    }
    return {
      ...pos,
      locked,
      lockReason,
    };
  });

  // Expand and freeze goals
  const expandedRawGoals = expandGoalInputs(input.goals ?? []);
  const goals = [];
  for (const g of expandedRawGoals) {
    const metricKey = String(g.metricKey);
    const meta = registerMetric(metricKey, g.metricMeta ?? {});
    const mode = g.mode ?? 'absolute';
    const curS = baselineScaled[metricKey] ?? null;
    let targetValue = null;

    if (mode === 'absolute') {
      targetValue = Number.isFinite(Number(g.target)) ? Number(g.target) : null;
    } else if (mode === 'delta') {
      if (curS === null || !Number.isFinite(Number(g.delta))) {
        throw new UpgradeProblemInputError(`目标 "${metricKey}" 使用当前加值偏移，但当前基线值为未知。`);
      }
      targetValue = fromScaledInt(curS + toScaledInt(Number(g.delta)));
    } else if (mode === 'match_reference' || mode === 'reference_plus') {
      if (sourceMode === 'build') {
        if (!refLedger) throw new UpgradeProblemInputError(`目标 "${metricKey}" 要求对照参照配装，但尚未加载参照配装。`);
        const refRow = refProjectedByKey.get(metricKey);
        const curRow = curLedger?.rows?.find(r => r.rowKey === metricKey) ?? refRow;
        const cmp = canCompareLedgerRow(curRow || refRow, curLedger, refLedger, sourceMask);
        if (!cmp.comparable) {
          throw new UpgradeProblemInputError(`目标 "${metricKey}" 当前口径不可与参照对比（原因：${cmp.reason}）。`);
        }
        const referenceValue = plannerRowValue(refRow);
        if (!Number.isFinite(referenceValue)) {
          throw new UpgradeProblemInputError(`参照配装在 "${metricKey}" 没有可用的当前口径数值。`);
        }
        const delta = mode === 'reference_plus' ? Number(g.delta || 0) : 0;
        targetValue = fromScaledInt(toScaledInt(referenceValue) + toScaledInt(delta));
      } else {
        const refRow = refProjectedByKey.get(metricKey);
        const referenceValue = plannerRowValue(refRow);
        if (!Number.isFinite(referenceValue)) {
          throw new UpgradeProblemInputError(`手工模式下参照对比目标 "${metricKey}" 缺少参照数值。`);
        }
        const delta = mode === 'reference_plus' ? Number(g.delta || 0) : 0;
        targetValue = fromScaledInt(toScaledInt(referenceValue) + toScaledInt(delta));
      }
    }
    if (!Number.isFinite(targetValue)) {
      throw new UpgradeProblemInputError(`目标 "${metricKey}" 缺少有效的 targetValue。`);
    }

    goals.push({
      metricKey,
      mode,
      targetValue: roundVal(targetValue),
      targetScaled: toScaledInt(targetValue),
      direction: meta.direction === 'unknown' ? (g.direction || 'higher_is_better') : meta.direction,
      expandedFrom: g.expandedFrom ?? null,
    });
  }

  // Guards & allowLoss policies
  const allowLossSet = new Set((input.allowLossKeys ?? []).map(String));
  const guardOnlySet = Array.isArray(input.guardOnlyKeys) ? new Set(input.guardOnlyKeys.map(String)) : null;
  const defaultGuardExisting = input.defaultGuardExisting !== false;

  const explicitGuardsByKey = new Map();
  for (const gd of input.guards ?? []) {
    if (!gd?.metricKey || !Number.isFinite(Number(gd.floorValue))) continue;
    const key = String(gd.metricKey);
    registerMetric(key);
    explicitGuardsByKey.set(key, {
      metricKey: key,
      floorValue: roundVal(Number(gd.floorValue)),
      floorScaled: toScaledInt(Number(gd.floorValue)),
      origin: 'explicit',
    });
  }

  const guards = [];
  const allMetricKeys = new Set([
    ...metricRegistry.keys(),
    ...Object.keys(baselineScaled),
    ...Object.keys(fixedScaled),
    ...goals.map(g => g.metricKey),
    ...allowLossSet,
    ...explicitGuardsByKey.keys(),
  ]);

  const confirmRequired = [];
  for (const pos of normalizedPositions) {
    if (pos.locked) continue;
    for (const eff of pos.currentItem?.unmodeledEffects ?? []) {
      if (eff?.unparsed) continue;
      confirmRequired.push({
        positionId: pos.positionId,
        text: eff.text ?? eff.rowKey ?? '未知效果',
        rowKey: eff.rowKey ?? null,
        reason: eff.conditional ? 'conditional_modifier' : 'non_additive_or_unmodeled',
      });
    }
  }

  const metricPolicies = {};
  for (const key of allMetricKeys) {
    const meta = registerMetric(key);
    const curS = baselineScaled[key];
    const hasExplicitGuard = explicitGuardsByKey.has(key);
    const hasGoal = goals.some(g => g.metricKey === key);

    if (hasExplicitGuard) {
      const eg = explicitGuardsByKey.get(key);
      guards.push(eg);
      metricPolicies[key] = 'guard';
    } else if (allowLossSet.has(key)) {
      metricPolicies[key] = hasGoal ? 'goal' : 'allow_loss';
    } else if (
      defaultGuardExisting
      && Number.isInteger(curS)
      && (sourceMode !== 'build' || curS !== 0)
      && (meta.direction === 'higher_is_better' || meta.direction === 'lower_is_better')
      && (!guardOnlySet || guardOnlySet.has(key))
      && (!sourceMask.tree || treeCompleteness.available)
    ) {
      guards.push({
        metricKey: key,
        floorValue: fromScaledInt(curS),
        floorScaled: curS,
        origin: 'default_preserve',
      });
      metricPolicies[key] = hasGoal ? 'goal_and_guard' : 'guard';
    } else if (hasGoal) {
      metricPolicies[key] = 'goal';
    } else {
      metricPolicies[key] = 'allow_loss';
      if (Number.isInteger(curS) && meta.direction === 'unknown') {
        confirmRequired.push({
          positionId: null,
          rowKey: key,
          text: meta.labelByLang?.cn || meta.labelByLang?.en || key,
          reason: 'unknown_direction',
        });
      }
    }
  }

  const numberOrNull = value => value != null && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
  const scaleOrNull = value => numberOrNull(value) === null ? null : toScaledInt(Number(value));
  const affixLocks = (input.affixLocks ?? []).map((lock, idx) => ({
    lockId: String(lock.lockId ?? `lock_${idx + 1}`),
    positionId: String(lock.positionId),
    matchMode: lock.matchMode === 'exact_id' ? 'exact_id' : 'family_or_metric',
    families: Array.isArray(lock.families) ? lock.families.filter(Boolean) : [],
    affixLinkKey: lock.affixLinkKey ?? null,
    modId: lock.modId ?? null,
    metricKey: lock.metricKey ?? null,
    minValue: numberOrNull(lock.minValue),
    minScaled: scaleOrNull(lock.minValue),
    direction: lock.direction ?? 'higher_is_better',
    components: Array.isArray(lock.components) ? lock.components.map(c => ({
      metricKey: c.metricKey ?? null,
      minValue: numberOrNull(c.minValue),
      minScaled: scaleOrNull(c.minValue),
      direction: c.direction ?? 'higher_is_better',
    })) : [],
  })).map((normalized, idx) => {
    const lock = input.affixLocks[idx];
    if (!lock.preserveCurrent) return normalized;
    const pos = normalizedPositions.find(position => position.positionId === normalized.positionId);
    const original = pos?.currentItem?.affixes?.[lock.affixIndex];
    if (!original || lock.instanceId !== pos.currentItem.instanceId || !original.lockComponents?.length) {
      throw new UpgradeProblemInputError(`无法保留 ${normalized.positionId} 的物品词缀，请重新选择词缀锁。`);
    }
    return {
      ...normalized,
      families: original.families ?? [],
      modId: original.modId ?? null,
      affixLinkKey: original.affixLinkKey ?? null,
      components: original.lockComponents,
    };
  });

  const fixedContributions = {};
  for (const [k, s] of Object.entries(fixedScaled)) fixedContributions[k] = fromScaledInt(s);

  const baselineValues = {};
  for (const [k, s] of Object.entries(baselineScaled)) baselineValues[k] = fromScaledInt(s);

  const catalogRevision = catalog?.catalogRevision ?? input.catalogRevision ?? null;
  const searchBudget = {
    maxChangedPositions: input.searchBudget?.maxChangedPositions ?? null,
    timeoutMs: input.searchBudget?.timeoutMs ?? 5000,
    maxVisitedNodes: input.searchBudget?.maxVisitedNodes ?? null,
    maxPlans: input.searchBudget?.maxPlans ?? 3,
  };

  const context = {
    weaponSet,
    sourceMask,
    mainSkillKey: curLedger?.context?.mainSkillKey ?? input.mainSkillKey ?? null,
    treeVersion: curLedger?.context?.treeVersion ?? input.treeVersion ?? null,
    gamePatch: curLedger?.context?.gamePatch ?? input.gamePatch ?? null,
    rulesVersion: PLANNER_RULES_VERSION,
    l10nPatch: input.l10nPatch ?? catalog?.dataFingerprints?.l10nPatch ?? null,
    ledgerRevision,
    treeCompleteness,
    referenceLoaded: Boolean(refLedger || Object.keys(input.referenceTotals ?? {}).length),
    referenceTreeCompleteness: refTreeCompleteness,
    manualAssumptions,
    tradeMappingFingerprint: catalog?.dataFingerprints?.mappingFingerprint ?? input.tradeMappingFingerprint ?? null,
  };

  const revision = input.revision || stableHash({
    schemaVersion: UPGRADE_PROBLEM_SCHEMA_VERSION,
    problemId,
    sourceMode,
    weaponSet,
    sourceMask,
    ledgerRevision,
    treeCompleteness,
    rulesVersion: context.rulesVersion,
    l10nPatch: context.l10nPatch,
    catalogRevision,
    fixedScaled,
    positions: normalizedPositions.map(p => [
      p.positionId,
      p.positionKind,
      p.locked,
      p.lockReason,
      p.currentItem.instanceId,
      p.currentItem.baseName,
      p.currentItem.contributionsScaled,
    ]),
    goals: goals.map(g => [g.metricKey, g.targetScaled, g.direction]),
    guards: guards.map(g => [g.metricKey, g.floorScaled]),
    allowLossKeys: [...allowLossSet].sort(),
    affixLocks,
  });

  return {
    schemaVersion: UPGRADE_PROBLEM_SCHEMA_VERSION,
    problemId,
    revision,
    catalogRevision,
    sourceMode,
    context,
    metrics: [...metricRegistry.values()].map(m => ({ ...m, policy: metricPolicies[m.metricKey] ?? 'allow_loss' })),
    fixedContributions,
    fixedScaled,
    baselineValues,
    baselineScaled,
    positions: normalizedPositions,
    goals,
    guards,
    allowLossKeys: [...allowLossSet],
    affixLocks,
    confirmRequired,
    searchBudget,
  };
}

function reconstructTemplateCandidate(catalog, positionId, positionKind, template) {
  if (!catalog?.affixTemplates || typeof template !== 'object' || !Array.isArray(template.affixes)) {
    return { ok: false, error: `位置 ${positionId} 的动态模板缺少 affixes 或目录无 affixTemplates。` };
  }
  const reconstructedAffixes = [];
  for (let i = 0; i < template.affixes.length; i++) {
    const ref = template.affixes[i];
    const tplId = ref?.templateId || ref?.affixLinkKey || ref?.modId;
    const libEntry = tplId ? catalog.affixTemplates[tplId] : null;
    if (!libEntry) {
      return { ok: false, error: `位置 ${positionId} 模板词缀 "${tplId || i}" 不在当前 catalog.affixTemplates 白名单中。` };
    }
    if (template.slug && Array.isArray(libEntry.allowedSlugs) && libEntry.allowedSlugs.length && !libEntry.allowedSlugs.includes(template.slug)) {
      return { ok: false, error: `位置 ${positionId} 模板词缀 "${tplId}" 不适用于底材 ${template.slug}。` };
    }
    reconstructedAffixes.push({
      ...libEntry,
      rollValues: Array.isArray(ref.rollValues) ? ref.rollValues : libEntry.rollValues,
      rollThresholds: Array.isArray(ref.rollThresholds) ? ref.rollThresholds : libEntry.rollThresholds,
    });
  }
  const cand = normalizeCandidate({
    candidateId: template.candidateId || `tpl:${positionId}:${stableHash(template)}`,
    slotKey: template.slotKey ?? catalog.byPosition?.[positionId]?.slotKey ?? positionId,
    isKeep: false,
    instanceId: template.instanceId ?? null,
    occupies: template.occupies,
    rarity: template.rarity ?? 'RARE',
    type: template.type ?? null,
    baseName: template.baseName ?? null,
    slug: template.slug ?? null,
    itemLevel: template.itemLevel ?? null,
    prefixLimit: template.prefixLimit,
    suffixLimit: template.suffixLimit,
    hasTreeImpact: Boolean(template.hasTreeImpact),
    affixes: reconstructedAffixes,
  }, positionId, positionKind);
  return { ok: true, candidate: cand };
}

function satisfiesAffixLock(candidate, lock, position, weaponSet) {
  if (!candidate) return { passed: false, reason: 'missing_candidate' };
  const affixes = Array.isArray(candidate.affixes) ? candidate.affixes : [];
  if (lock.components?.length) {
    const families = new Set(lock.families);
    for (const affix of affixes) {
      const idMatches = (lock.modId && affix.modId === lock.modId)
        || (lock.affixLinkKey && affix.affixLinkKey === lock.affixLinkKey);
      const familyMatches = (affix.families ?? []).some(family => families.has(family)) || families.has(affix.family);
      if (lock.matchMode === 'exact_id' ? !idMatches : !(idMatches || familyMatches)) continue;
      const roll = evaluateCandidateLegality({
        type: candidate.type ?? position?.currentItem?.type,
        slotKey: position?.slotKey ?? candidate.slotKey,
        weaponSet,
        affixes: [affix],
      }, { positionKind: position?.positionKind });
      const meetsThresholds = lock.components.every(component => {
        if (!component.metricKey || component.minScaled === null) return true;
        const lower = component.direction === 'lower_is_better';
        const bound = (lower ? roll.worstCaseMaxScaled : roll.worstCaseMinScaled)[component.metricKey];
        return Number.isFinite(bound) && (lower ? bound <= component.minScaled : bound >= component.minScaled);
      });
      if (meetsThresholds) return { passed: true, matchedModId: affix.modId ?? affix.affixLinkKey ?? null };
    }
    return { passed: false, reason: 'locked_affix_components_not_preserved' };
  }
  if (lock.matchMode === 'exact_id') {
    const matched = affixes.find(a =>
      (lock.modId && a.modId === lock.modId)
      || (lock.affixLinkKey && a.affixLinkKey === lock.affixLinkKey),
    );
    if (!matched) {
      return { passed: false, reason: `exact_id_missing:${lock.modId || lock.affixLinkKey}` };
    }
    const ev = evaluateAffixContributionScaled(matched);
    if (lock.metricKey && lock.minScaled !== null) {
      const valS = ev[lock.metricKey] ?? 0;
      if (valS < lock.minScaled) {
        return { passed: false, reason: `value_below_min:${lock.metricKey}` };
      }
    }
    return { passed: true, matchedModId: matched.modId ?? matched.affixLinkKey ?? null };
  }

  // family_or_metric: match family / affixLinkKey / modId, OR equivalent metric >= minValue
  if (lock.families?.length) {
    const famSet = new Set(lock.families);
    const byFamily = affixes.find(a => (a.families ?? []).some(f => famSet.has(f)) || (a.family && famSet.has(a.family)));
    if (byFamily) {
      if (lock.metricKey && lock.minScaled !== null) {
        const ev = evaluateAffixContributionScaled(byFamily);
        const valS = ev[lock.metricKey] ?? 0;
        if (lock.direction === 'lower_is_better' ? valS <= lock.minScaled : valS >= lock.minScaled) {
          return { passed: true, matchedModId: byFamily.modId ?? null };
        }
      } else {
        return { passed: true, matchedModId: byFamily.modId ?? null };
      }
    }
  }
  if (!lock.families?.length && !lock.metricKey) {
    const matched = affixes.find(a =>
      (lock.modId && a.modId === lock.modId)
      || (lock.affixLinkKey && a.affixLinkKey === lock.affixLinkKey),
    );
    if (matched) return { passed: true, matchedModId: matched.modId ?? matched.affixLinkKey ?? null };
  }
  if (lock.metricKey && lock.minScaled !== null) {
    const totalValS = candidate.worstCaseScaled?.[lock.metricKey] ?? candidate.contributionsScaled?.[lock.metricKey] ?? 0;
    const ok = lock.direction === 'lower_is_better' ? totalValS <= lock.minScaled : totalValS >= lock.minScaled;
    if (ok) return { passed: true, matchedMetric: lock.metricKey };
    return { passed: false, reason: `locked_affix_metric_below_min:${lock.metricKey}` };
  }
  return { passed: false, reason: 'locked_affix_not_satisfied' };
}

function evaluateAffixContributionScaled(affix) {
  return computeAffixMetricContributions(affix, null, {}).contribScaled;
}

function validateSinglePlan(problem, catalog, plan, minimalityProof = null) {
  const errors = [];
  if (!plan || typeof plan !== 'object') {
    return { planId: null, valid: false, errors: ['方案条目必须是对象。'] };
  }
  const planId = String(plan.planId || 'plan');
  if (!Array.isArray(plan.replacements)) {
    return { planId, valid: false, errors: [`方案 ${planId} 缺少 replacements 数组。`] };
  }

  const posById = new Map(problem.positions.map(p => [p.positionId, p]));
  const seenPositions = new Set();
  const chosenReplacementByPos = new Map();
  const occupiedBy = new Map();

  for (const rep of plan.replacements) {
    const pid = String(rep?.positionId ?? '');
    if (!posById.has(pid)) {
      errors.push(`未知位置：${pid}`);
      continue;
    }
    if (seenPositions.has(pid)) {
      errors.push(`同一方案重复指定了位置：${pid}`);
      continue;
    }
    seenPositions.add(pid);

    const pos = posById.get(pid);
    let cand = null;
    if (rep.template) {
      const recon = reconstructTemplateCandidate(catalog, pid, pos.positionKind, rep.template);
      if (!recon.ok) {
        errors.push(recon.error);
        continue;
      }
      cand = recon.candidate;
    } else if (rep.candidateId) {
      if (rep.candidateId === `keep:${pid}` || rep.isKeep) {
        cand = {
          ...pos.currentItem,
          candidateId: `keep:${pid}`,
          isKeep: true,
          occupies: [pid],
        };
      } else {
        const list = catalog?.byPosition?.[pid]?.candidates ?? [];
        cand = list.find(c => c.candidateId === rep.candidateId) ?? null;
        if (!cand) {
          errors.push(`位置 ${pid} 中不存在候选 ${rep.candidateId}。`);
          continue;
        }
      }
    } else {
      errors.push(`位置 ${pid} 的替换项缺少 candidateId 或 template。`);
      continue;
    }

    // Re-evaluate legality cleanly (including any rep.rollOverrides)
    const evalRes = rep.rollOverrides
      ? evaluateCandidateLegality(cand, { positionKind: pos.positionKind, rollOverrides: rep.rollOverrides })
      : {
          status: cand.legality?.status ?? (cand.isKeep ? 'verified' : 'unverified'),
          legal: cand.legality?.legal !== false,
          verified: cand.legality?.verified ?? Boolean(cand.isKeep),
          issues: cand.legality?.issues ?? [],
          unverifiedReasons: cand.legality?.unverifiedReasons ?? [],
          requiresMaxRoll: Boolean(cand.legality?.requiresMaxRoll),
          contributionsScaled: cand.contributionsScaled ?? {},
          worstCaseScaled: cand.worstCaseScaled ?? cand.contributionsScaled ?? {},
          worstCaseMinScaled: cand.worstCaseMinScaled ?? cand.worstCaseScaled ?? cand.contributionsScaled ?? {},
          worstCaseMaxScaled: cand.worstCaseMaxScaled ?? cand.worstCaseScaled ?? cand.contributionsScaled ?? {},
          unmodeledEffects: cand.unmodeledEffects ?? [],
          evidence: cand.evidence ?? { itemLegality: cand.isKeep ? 'verified' : 'unverified', additiveCoverage: 'full', tradeExpressibility: 'unmapped', marketListingObserved: false },
          trade: cand.trade ?? evaluateTradeReadinessForCandidate(cand),
        };

    if (!evalRes.legal) {
      errors.push(`位置 ${pid} 的候选 ${cand.candidateId} 不合法：${evalRes.issues.map(i => i.code).join(', ')}`);
      continue;
    }
    if (!cand.isKeep && pos.locked) {
      errors.push(`位置 ${pid} 已锁定（${pos.lockReason}），不能更换为 ${cand.candidateId}。`);
      continue;
    }

    const hydratedCand = {
      ...cand,
      contributionsScaled: evalRes.contributionsScaled,
      worstCaseScaled: evalRes.worstCaseScaled,
      worstCaseMinScaled: evalRes.worstCaseMinScaled ?? evalRes.worstCaseScaled,
      worstCaseMaxScaled: evalRes.worstCaseMaxScaled ?? evalRes.worstCaseScaled,
      legality: {
        status: evalRes.status,
        legal: evalRes.legal,
        verified: evalRes.verified,
        issues: evalRes.issues,
        unverifiedReasons: evalRes.unverifiedReasons,
        requiresMaxRoll: evalRes.requiresMaxRoll,
      },
      evidence: evalRes.evidence,
      trade: evalRes.trade,
      unmodeledEffects: evalRes.unmodeledEffects,
    };
    chosenReplacementByPos.set(pid, hydratedCand);

    // Track slot occupation (2H weapons displacing offhand etc.)
    for (const occSlot of (cand.occupies ?? [pid])) {
      if (!posById.has(occSlot)) {
        errors.push(`候选 ${cand.candidateId} 声称占用不存在的位置 ${occSlot}。`);
        continue;
      }
      if (occupiedBy.has(occSlot) && occupiedBy.get(occSlot) !== pid) {
        errors.push(`位置 ${occSlot} 同时被 ${occupiedBy.get(occSlot)} 与 ${pid} 冲突占用。`);
      } else {
        occupiedBy.set(occSlot, pid);
      }
    }
  }

  // Finalize per-position assignment including displaced slots
  const finalByPos = new Map();
  const displacedByMap = new Map();
  for (const pos of problem.positions) {
    const occOwner = occupiedBy.get(pos.positionId);
    if (chosenReplacementByPos.has(pos.positionId)) {
      finalByPos.set(pos.positionId, chosenReplacementByPos.get(pos.positionId));
    } else if (occOwner && occOwner !== pos.positionId) {
      // Displaced (emptied) by a multi-slot item like a two-handed weapon!
      if (pos.locked) {
        errors.push(`位置 ${pos.positionId} 已锁定（${pos.lockReason}），不能被 ${occOwner} 挤下。`);
      }
      displacedByMap.set(pos.positionId, occOwner);
      finalByPos.set(pos.positionId, {
        candidateId: `displaced:${pos.positionId}`,
        positionId: pos.positionId,
        isKeep: false,
        displacedBy: occOwner,
        instanceId: null,
        affixes: [],
        contributionsScaled: {},
        worstCaseScaled: {},
        worstCaseMinScaled: {},
        worstCaseMaxScaled: {},
        unmodeledEffects: [],
        implicitEffects: [],
        grantedSkills: [],
        mechanisms: [],
        legality: { status: 'verified', legal: true, verified: true, issues: [], unverifiedReasons: [], requiresMaxRoll: false },
        evidence: { itemLegality: 'verified', additiveCoverage: 'full', tradeExpressibility: 'none', marketListingObserved: false },
        trade: { status: 'none', reviewReasons: [], affixCount: 0, mappedAffixCount: 0 },
      });
    } else {
      finalByPos.set(pos.positionId, pos.currentItem);
    }
  }

  // Unique physical entity check (an item with instanceId may be used in at most 1 active position!)
  const usedInstances = new Map();
  for (const [pid, item] of finalByPos.entries()) {
    if (!item?.instanceId) continue;
    const inst = String(item.instanceId);
    if (usedInstances.has(inst)) {
      errors.push(`实体物品 ${inst} 同时被用于 ${usedInstances.get(inst)} 与 ${pid}。`);
    } else {
      usedInstances.set(inst, pid);
    }
  }

  if (errors.length) {
    return { planId, valid: false, errors };
  }

  // Compute exact witness and worst-case totals: fixed + Σ finalByPos
  let afterScaled = { ...(problem.fixedScaled ?? {}) };
  let worstCaseMinAfterScaled = { ...(problem.fixedScaled ?? {}) };
  let worstCaseMaxAfterScaled = { ...(problem.fixedScaled ?? {}) };
  let unverifiedCandidates = [];
  let treeImpactCandidates = [];
  let changedPositions = [];
  const losses = [];
  const mechanismChanges = [];
  const positionSummaries = [];
  const tradeByPosition = [];

  const goalsByKey = new Map(problem.goals.map(g => [g.metricKey, g]));
  const guardsByKey = new Map(problem.guards.map(g => [g.metricKey, g]));
  const acceptedSigSet = new Set([
    ...((problem.acceptedTradeoffs ?? []).map(a => a?.confirmationSignature ?? a).filter(Boolean)),
    ...((plan.acceptedTradeoffs ?? []).map(a => a?.confirmationSignature ?? a).filter(Boolean)),
  ]);

  const normalizeItemEffects = item => {
    const out = [];
    const seen = new Set();
    const pushEff = eff => {
      if (!eff) return;
      const obj = typeof eff === 'string' ? { text: eff } : eff;
      if (obj.unparsed || obj.kind === 'unparsed') return;
      const baseName = String(obj.id || obj.name || obj.rowKey || obj.text || '').trim().toLowerCase();
      if (!baseName) return;
      const cond = String(obj.condition || (obj.conditional ? 'conditional' : '')).trim().toLowerCase();
      const lvl = obj.level != null ? String(obj.level) : '';
      const scope = String(obj.scope || '').trim().toLowerCase();
      const sig = `${baseName}|${cond}|${lvl}|${scope}`;
      if (seen.has(sig)) return;
      seen.add(sig);
      const isMainSkill = Boolean(
        obj.grantsMainSkill
        || (obj.skillId && problem.context?.mainSkillKey && String(problem.context.mainSkillKey).includes(String(obj.skillId))),
      );
      const affectsGoalOrGuard = Boolean(obj.rowKey && (goalsByKey.has(obj.rowKey) || guardsByKey.has(obj.rowKey)));
      let dependencyClass = obj.dependencyClass;
      if (isMainSkill || obj.critical || obj.hasTreeImpact || affectsGoalOrGuard) {
        dependencyClass = 'goal_or_build_critical';
      } else if (dependencyClass !== 'independent' && dependencyClass !== 'goal_or_build_critical') {
        dependencyClass = obj.verifiedIndependent ? 'independent' : 'unknown';
      }
      out.push({
        baseIdentity: baseName,
        signature: sig,
        text: obj.text || obj.name || obj.rowKey,
        condition: cond || null,
        level: lvl || null,
        scope: scope || null,
        dependencyClass,
        rowKey: obj.rowKey ?? null,
      });
    };

    for (const m of item?.mechanisms ?? []) pushEff(m);
    for (const gs of item?.grantedSkills ?? []) {
      const obj = typeof gs === 'string' ? { name: `Grants Skill: ${gs}`, skillId: gs } : { ...gs, name: `Grants Skill: ${gs.name || gs.skillId}` };
      pushEff(obj);
    }
    for (const imp of item?.implicitEffects ?? []) pushEff(imp);
    for (const um of item?.unmodeledEffects ?? []) pushEff(um);
    if (item?.hasTreeImpact) {
      pushEff({ id: 'tree_impact', text: '改写天赋节点/范围珠宝', dependencyClass: 'goal_or_build_critical', hasTreeImpact: true });
    }
    return out;
  };

  for (const pos of problem.positions) {
    const oldItem = pos.currentItem;
    const newItem = finalByPos.get(pos.positionId);
    const isChanged = !newItem.isKeep;
    if (isChanged) {
      changedPositions.push(pos.positionId);
      if (newItem.hasTreeImpact) treeImpactCandidates.push(newItem.candidateId);
      if (!newItem.displacedBy && !newItem.legality?.verified) {
        unverifiedCandidates.push({
          positionId: pos.positionId,
          candidateId: newItem.candidateId,
          reasons: newItem.legality?.unverifiedReasons ?? ['unverified'],
        });
      }

      const oldEffects = normalizeItemEffects(oldItem);
      const newEffects = normalizeItemEffects(newItem);
      const newBySig = new Map(newEffects.map(e => [e.signature, e]));
      const newByIdentity = new Map(newEffects.map(e => [e.baseIdentity, e]));
      const oldByIdentity = new Map(oldEffects.map(e => [e.baseIdentity, e]));

      for (const oldEff of oldEffects) {
        if (newBySig.has(oldEff.signature)) {
          // Exact equivalent effect preserved on replacement item -> zero prompt/loss!
          continue;
        }
        const modMatch = newByIdentity.get(oldEff.baseIdentity) ?? null;
        const changeType = modMatch ? 'modified' : 'lost';
        const dep = modMatch
          ? (oldEff.dependencyClass === 'goal_or_build_critical' || modMatch.dependencyClass === 'goal_or_build_critical'
            ? 'goal_or_build_critical'
            : (oldEff.dependencyClass === 'independent' && modMatch.dependencyClass === 'independent' ? 'independent' : 'unknown'))
          : oldEff.dependencyClass;
        const confirmationSignature = stableHash([
          problem.revision,
          pos.positionId,
          oldEff.signature,
          modMatch?.signature ?? 'none',
        ]);
        const changeEntry = {
          positionId: pos.positionId,
          changeType,
          text: oldEff.text,
          newText: modMatch?.text ?? null,
          dependencyClass: dep,
          needsReview: dep !== 'independent',
          confirmationSignature,
          userAccepted: acceptedSigSet.has(confirmationSignature),
        };
        mechanismChanges.push(changeEntry);
        losses.push({
          positionId: pos.positionId,
          type: modMatch ? 'mechanism_modified' : 'unmodeled_effect_lost',
          rowKey: oldEff.rowKey,
          text: oldEff.text,
          dependencyClass: dep,
        });
      }
      for (const newEff of newEffects) {
        if (!oldByIdentity.has(newEff.baseIdentity) && !newItem.displacedBy) {
          const confirmationSignature = stableHash([
            problem.revision,
            pos.positionId,
            'none',
            newEff.signature,
          ]);
          mechanismChanges.push({
            positionId: pos.positionId,
            changeType: 'gained',
            text: newEff.text,
            dependencyClass: newEff.dependencyClass,
            needsReview: newEff.dependencyClass !== 'independent',
            confirmationSignature,
            userAccepted: acceptedSigSet.has(confirmationSignature),
          });
        }
      }

      if (!newItem.displacedBy) {
        tradeByPosition.push({
          positionId: pos.positionId,
          candidateId: newItem.candidateId,
          status: newItem.trade?.status ?? 'unmapped',
          reviewReasons: newItem.trade?.reviewReasons ?? [],
          requiresMaxRoll: Boolean(newItem.legality?.requiresMaxRoll),
        });
      }
    }

    afterScaled = mergeScaledMaps(afterScaled, newItem.contributionsScaled ?? {}, 1);
    const minWc = newItem.worstCaseMinScaled ?? newItem.worstCaseScaled ?? newItem.contributionsScaled ?? {};
    const maxWc = newItem.worstCaseMaxScaled ?? newItem.worstCaseScaled ?? newItem.contributionsScaled ?? {};
    worstCaseMinAfterScaled = mergeScaledMaps(worstCaseMinAfterScaled, minWc, 1);
    worstCaseMaxAfterScaled = mergeScaledMaps(worstCaseMaxAfterScaled, maxWc, 1);

    positionSummaries.push({
      positionId: pos.positionId,
      changed: isChanged,
      removed: isChanged ? { ...oldItem.contributions } : {},
      added: isChanged ? { ...newItem.contributions } : {},
      displacedBy: displacedByMap.get(pos.positionId) ?? null,
      fromCandidateId: oldItem.candidateId ?? `keep:${pos.positionId}`,
      toCandidateId: newItem.candidateId,
      requiresMaxRoll: Boolean(newItem.legality?.requiresMaxRoll),
      evidence: newItem.evidence,
    });
  }

  // Evaluate hard attribute usability requirements (requiresStats) on active/locked gear when Str/Dex/Int are tracked
  const reqIssues = [];
  const ATTR_METRIC_MAP = { Str: 'stat:Str:flat:global', Dex: 'stat:Dex:flat:global', Int: 'stat:Int:flat:global' };
  for (const pos of problem.positions) {
    const activeItem = finalByPos.get(pos.positionId);
    const reqs = activeItem?.requiresStats;
    if (!reqs || typeof reqs !== 'object') continue;
    for (const [attr, reqVal] of Object.entries(reqs)) {
      const mKey = ATTR_METRIC_MAP[attr];
      if (!mKey || !Number.isFinite(Number(reqVal))) continue;
      if (problem.baselineScaled?.[mKey] === undefined && afterScaled[mKey] === undefined) continue;
      const worstAttrS = worstCaseMinAfterScaled[mKey] ?? afterScaled[mKey] ?? 0;
      if (worstAttrS < toScaledInt(Number(reqVal))) {
        reqIssues.push({
          positionId: pos.positionId,
          candidateId: activeItem.candidateId,
          attr,
          required: Number(reqVal),
          worstCaseAvailable: fromScaledInt(worstAttrS),
        });
      }
    }
  }

  // Evaluate per-item affixLocks
  const affixLockResults = [];
  let allAffixLocksPassed = true;
  for (const lock of problem.affixLocks ?? []) {
    const newItem = finalByPos.get(lock.positionId);
    const pos = posById.get(lock.positionId);
    if (newItem?.isKeep) {
      affixLockResults.push({ lockId: lock.lockId, positionId: lock.positionId, passed: true, keptOriginal: true });
      continue;
    }
    const res = satisfiesAffixLock(newItem, lock, pos, problem.context?.weaponSet);
    if (!res.passed) allAffixLocksPassed = false;
    affixLockResults.push({ lockId: lock.lockId, positionId: lock.positionId, ...res });
  }

  // Recompute all metrics independently
  const metricBreakdown = [];
  const allMetricKeys = new Set([
    ...problem.metrics.map(m => m.metricKey),
    ...Object.keys(problem.baselineScaled ?? {}),
    ...Object.keys(afterScaled),
    ...Object.keys(worstCaseMinAfterScaled),
    ...Object.keys(worstCaseMaxAfterScaled),
  ]);

  let allGoalsPassed = true;
  let allGuardsPassed = true;
  let treeIncompleteBlocksGlobal = false;

  const treeMissing = Boolean(problem.context?.sourceMask?.tree && problem.context?.treeCompleteness?.available === false);

  for (const key of allMetricKeys) {
    const meta = problem.metrics.find(m => m.metricKey === key) ?? defaultMetricMeta(key);
    const beforeS = problem.baselineScaled?.[key] ?? 0;
    const afterS = afterScaled[key] ?? 0;
    const netChangeS = afterS - beforeS;

    // Removed & added across changed positions only
    let removedS = 0;
    let addedS = 0;
    for (const pid of changedPositions) {
      const oldS = posById.get(pid)?.currentItem?.contributionsScaled?.[key] ?? 0;
      const newS = finalByPos.get(pid)?.contributionsScaled?.[key] ?? 0;
      removedS += oldS;
      addedS += newS;
    }

    const goal = goalsByKey.get(key) ?? null;
    const guard = guardsByKey.get(key) ?? null;
    const isGlobal = !meta.scope?.locality || meta.scope.locality === 'global';

    if (treeMissing && isGlobal && (goal || guard)) {
      treeIncompleteBlocksGlobal = true;
    }

    const direction = goal?.direction ?? (meta.direction === 'unknown' ? 'higher_is_better' : meta.direction);
    const worstAfterS = direction === 'lower_is_better'
      ? (worstCaseMaxAfterScaled[key] ?? afterS)
      : (worstCaseMinAfterScaled[key] ?? afterS);
    // Strictest requirement between goal and guard governs worst-case threshold verification
    let requiredTarget = goal ? goal.targetValue : null;
    let requiredFloor = guard ? guard.floorValue : null;

    let goalShortfall = 0;
    let goalPassed = true;
    if (goal) {
      goalShortfall = computePlannerShortfall(fromScaledInt(worstAfterS), goal.targetValue, direction) ?? 0;
      goalPassed = goalShortfall === 0;
      if (!goalPassed) allGoalsPassed = false;
    }

    let guardShortfall = 0;
    let guardPassed = true;
    if (guard) {
      guardShortfall = computePlannerShortfall(fromScaledInt(worstAfterS), guard.floorValue, direction) ?? 0;
      guardPassed = guardShortfall === 0;
      if (!guardPassed) allGuardsPassed = false;
    }

    if (netChangeS < 0 && direction === 'higher_is_better' || netChangeS > 0 && direction === 'lower_is_better') {
      if (meta.policy === 'allow_loss') {
        losses.push({
          positionId: null,
          type: 'allowed_metric_loss',
          metricKey: key,
          before: fromScaledInt(beforeS),
          after: fromScaledInt(afterS),
          netChange: fromScaledInt(netChangeS),
        });
      }
    }

    metricBreakdown.push({
      metricKey: key,
      direction,
      policy: meta.policy,
      before: fromScaledInt(beforeS),
      removed: fromScaledInt(removedS),
      added: fromScaledInt(addedS),
      after: fromScaledInt(afterS),
      worstCaseAfter: fromScaledInt(worstAfterS),
      netChange: fromScaledInt(netChangeS),
      target: requiredTarget,
      floor: requiredFloor,
      shortfall: Math.max(goalShortfall, guardShortfall),
      goalPassed,
      guardPassed,
      passed: goalPassed && guardPassed,
    });
  }

  const criticalOrUnknownMechanisms = mechanismChanges.filter(m => m.needsReview);
  let mechanismStatus = 'clean';
  if (criticalOrUnknownMechanisms.length > 0 || treeImpactCandidates.length > 0) {
    mechanismStatus = 'needs_review';
  } else if (mechanismChanges.length > 0 || losses.some(l => l.type === 'allowed_metric_loss')) {
    mechanismStatus = 'tradeoff_notice';
  }

  let feasibility = 'feasible';
  if (!allGoalsPassed || !allGuardsPassed || !allAffixLocksPassed || reqIssues.length > 0) {
    feasibility = 'infeasible';
  } else if (
    treeIncompleteBlocksGlobal
    || unverifiedCandidates.length > 0
    || treeImpactCandidates.length > 0
    || criticalOrUnknownMechanisms.length > 0
  ) {
    feasibility = 'incomplete_data';
  }

  // Minimality is strictly separate from feasibility and NEVER trusts proposal assertions
  const changedPositionCount = changedPositions.length;
  let minimalityStatus = 'unproven';
  let minimalityNote = '未提供排除更小换件数的完整枚举证明。';
  if (feasibility === 'feasible' && changedPositionCount === 0) {
    minimalityStatus = 'proven_minimal';
    minimalityNote = '现有配置已达标，无需更换（0 件）。';
  } else if (
    feasibility === 'feasible'
    && minimalityProof
    && minimalityProof.catalogRevision === problem.catalogRevision
    && minimalityProof.exhaustive === true
    && Number.isInteger(minimalityProof.maxExcludedK)
    && minimalityProof.maxExcludedK >= changedPositionCount - 1
  ) {
    minimalityStatus = 'proven_minimal';
    minimalityNote = `已在当前候选目录范围内穷尽排除 0..${changedPositionCount - 1} 件方案，最少需更换 ${changedPositionCount} 件。`;
  }

  let overallTrade = 'exact';
  if (!tradeByPosition.length) {
    overallTrade = 'none';
  } else if (tradeByPosition.some(t => t.status === 'unmapped')) {
    overallTrade = 'unmapped';
  } else if (tradeByPosition.some(t => t.status === 'needs_review')) {
    overallTrade = 'needs_review';
  }

  return {
    planId,
    valid: true,
    feasibility,
    numericStatus: feasibility,
    mechanismStatus,
    mechanismChanges,
    requirementIssues: reqIssues,
    minimality: {
      status: minimalityStatus,
      changedPositionCount,
      maxExcludedK: minimalityProof?.maxExcludedK ?? null,
      note: minimalityNote,
    },
    tradeReadiness: {
      overall: overallTrade,
      byPosition: tradeByPosition,
    },
    changedPositionCount,
    changedPositions,
    positions: positionSummaries,
    metrics: metricBreakdown,
    affixLocks: affixLockResults,
    losses,
    incompleteReasons: [
      ...(treeIncompleteBlocksGlobal ? ['incomplete_passive_tree'] : []),
      ...unverifiedCandidates.map(u => `unverified_candidate:${u.positionId}:${u.candidateId}`),
      ...treeImpactCandidates.map(id => `requires_independent_tree_recalc:${id}`),
      ...criticalOrUnknownMechanisms.map(m => `mechanism_needs_review:${m.positionId}:${m.text}`),
    ],
  };
}

export function validateUpgradePlan(problem, catalog, proposal, { expectedTaskId = null, minimalityProof = null } = {}) {
  const envelopeErrors = [];
  if (!problem || problem.schemaVersion !== UPGRADE_PROBLEM_SCHEMA_VERSION) {
    envelopeErrors.push('problem 不是有效的 poe2-upgrade-problem/1.0 对象。');
  }
  if (!proposal || typeof proposal !== 'object' || Array.isArray(proposal)) {
    envelopeErrors.push('proposal 必须是 JSON 对象。');
  } else {
    if (proposal.schemaVersion !== UPGRADE_PROPOSAL_SCHEMA_VERSION) {
      envelopeErrors.push(`proposal.schemaVersion 必须为 "${UPGRADE_PROPOSAL_SCHEMA_VERSION}"。`);
    }
    if (expectedTaskId && proposal.taskId !== expectedTaskId) {
      envelopeErrors.push(`taskId 不匹配：期望 "${expectedTaskId}"，实际 "${proposal.taskId}"。`);
    }
    if (problem && proposal.problemId !== problem.problemId) {
      envelopeErrors.push(`problemId 不匹配：期望 "${problem.problemId}"，实际 "${proposal.problemId}"。`);
    }
    if (problem && proposal.revision !== problem.revision) {
      envelopeErrors.push(`problem revision 已过期或不一致：期望 "${problem.revision}"，实际 "${proposal.revision}"。`);
    }
    if (catalog && proposal.catalogRevision !== catalog.catalogRevision) {
      envelopeErrors.push(`catalogRevision 不匹配：期望 "${catalog.catalogRevision}"，实际 "${proposal.catalogRevision}"。`);
    }
    if (!Array.isArray(proposal.plans)) {
      envelopeErrors.push('proposal.plans 必须是数组。');
    }
  }

  if (envelopeErrors.length) {
    return {
      schemaVersion: UPGRADE_RESULT_SCHEMA_VERSION,
      valid: false,
      taskId: proposal?.taskId ?? expectedTaskId ?? null,
      problemId: problem?.problemId ?? null,
      revision: problem?.revision ?? null,
      catalogRevision: catalog?.catalogRevision ?? null,
      errors: envelopeErrors,
      results: [],
    };
  }

  const results = proposal.plans.map(plan => validateSinglePlan(problem, catalog, plan, minimalityProof));
  const anyValid = results.some(r => r.valid);

  return {
    schemaVersion: UPGRADE_RESULT_SCHEMA_VERSION,
    valid: anyValid,
    taskId: proposal.taskId ?? expectedTaskId ?? null,
    problemId: problem.problemId,
    revision: problem.revision,
    catalogRevision: catalog?.catalogRevision ?? problem.catalogRevision ?? null,
    coverage: {
      sourceMode: problem.sourceMode,
      weaponSet: problem.context.weaponSet,
      sourceMask: problem.context.sourceMask,
      treeCompleteness: problem.context.treeCompleteness,
      rulesVersion: problem.context.rulesVersion,
      l10nPatch: problem.context.l10nPatch,
      tradeMappingFingerprint: problem.context.tradeMappingFingerprint,
    },
    errors: [],
    results,
  };
}

const METRIC_ALIAS_MAP = new Map([
  ['stat:Life:flat:global', 'hp 血 血量 最大生命 life'],
  ['stat:EnergyShield:flat:global', 'es 护盾 能量护盾 護盾 shield'],
  ['stat:Mana:flat:global', 'mp 魔力 最大魔力 mana'],
  ['stat:Spirit:flat:global', '精魂 灵魂 spirit'],
  ['stat:FireResist:points:global', '火抗 火焰抗性 fire res'],
  ['stat:ColdResist:points:global', '冰抗 冰冷抗性 cold res'],
  ['stat:LightningResist:points:global', '电抗 閃電抗性 闪电抗性 lightning res'],
  ['stat:ChaosResist:points:global', '混抗 混沌抗性 chaos res'],
  ['mod:spell_damage_inc:increased:%:global|perm', '法伤 法术伤害 法術傷害 spell damage'],
  ['mod:cast_speed_inc:increased:%:global|perm', '施法速度 cast speed'],
  ['mod:movement_speed_inc:increased:%:global|perm', '移速 跑速 移动速度 movement speed'],
  ['mod:item_rarity_inc:increased:%:global|perm', '稀有度 物品稀有度 rarity iir'],
]);

export function listPlannerMetrics({ curLedger = null, refLedger = null } = {}, { query = '', limit = 60 } = {}) {
  const byKey = new Map();
  const addEntry = entry => {
    if (!entry?.metricKey) return;
    if (byKey.has(entry.metricKey)) return;
    const aliases = METRIC_ALIAS_MAP.get(entry.metricKey) || '';
    const hay = [
      entry.metricKey,
      entry.labelByLang?.tw,
      entry.labelByLang?.cn,
      entry.labelByLang?.en,
      aliases,
    ].filter(Boolean).join(' ').toLowerCase();
    byKey.set(entry.metricKey, { ...entry, ...(aliases ? { aliases } : {}), _hay: hay });
  };

  addEntry({
    metricKey: 'tripleResist',
    type: 'tripleResist',
    kind: 'shortcut',
    operation: 'points',
    unit: '%',
    direction: 'higher_is_better',
    labelByLang: {
      tw: '三抗（火 / 冰 / 電抗性同步目標）',
      cn: '三抗（火 / 冰 / 电抗性同步目标）',
      en: 'Triple Elemental Resistances (Fire / Cold / Lightning)',
    },
    _hay: 'tripleResist 三抗 全抗 全元素抗性 elemental resist',
  });

  for (const row of [...(curLedger?.rows ?? []), ...(refLedger?.rows ?? [])]) {
    if (!isPlannerAdditiveRow(row)) continue;
    const meta = defaultMetricMeta(row.rowKey, {
      statKey: row.statKey ?? null,
      kind: row.kind,
      operation: row.operation,
      unit: row.unit ?? '',
      scope: row.scope,
      labelByLang: row.labelByLang,
    });
    if (meta.direction !== 'unknown') addEntry(meta);
  }

  for (const def of PANEL_ROW_DEFS) {
    if (!def?.rowKey || def.kind === 'panel_reference') continue;
    const meta = defaultMetricMeta(def.rowKey, {
      statKey: def.statKey ?? null,
      kind: def.kind,
      operation: def.operation,
      unit: def.unit ?? '',
      labelByLang: def.labelByLang,
    });
    if (meta.direction !== 'unknown') addEntry(meta);
  }

  for (const [phrase, entry] of CANONICAL_STATS.entries()) {
    if (entry.rowKey) continue;
    const isCap = /^to\s+(?:all\s+)?maximum\s+.*resistance/i.test(phrase);
    const isInc = /\b(?:increased|faster)\b/i.test(phrase);
    const isFlatStat = /^to\s+(?:armour|evasion|accuracy|critical|stun)/i.test(phrase) || phrase.includes('per second');
    const operation = isCap ? 'cap' : isInc ? 'increased' : (isFlatStat ? 'flat' : 'points');
    const unit = entry.unit || (operation === 'flat' ? '' : '%');
    const metricKey = `mod:${entry.id}:${operation}:${unit || 'flat'}:global|perm`;
    const meta = defaultMetricMeta(metricKey, {
      statKey: entry.statKey ?? null,
      kind: 'numeric',
      operation,
      unit,
      labelByLang: entry.labelByLang,
    });
    if (meta.direction !== 'unknown') addEntry(meta);
  }

  const tokens = String(query ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const all = [...byKey.values()];
  const filtered = tokens.length
    ? all.filter(m => tokens.every(tok => m._hay.includes(tok)))
    : all;

  const cap = Math.min(Math.max(Number(limit) || 60, 1), 150);
  return filtered.slice(0, cap).map(({ _hay, ...clean }) => clean);
}
