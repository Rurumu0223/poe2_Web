import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { l10nFileCandidates } from './l10n-store.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rulesCache = new Map();
const customFeasibilityRules = [];

const SAFE_FALLBACK_RULES = {
  schema: 1,
  rulesVersion: '0.0.0-fallback',
  gamePatch: '1.0.0',
  updatedAt: null,
  defaultRealm: 'intl',
  realmAdapters: {
    intl: {
      id: 'intl',
      label: { tw: '國際服 (GGG)', cn: '国际服 (GGG)', en: 'International (GGG)' },
      webBaseUrl: 'https://www.pathofexile.com/trade2/search/poe2',
      prefillVerified: true,
      queryMode: 'prefill_q',
      defaultStatusOption: 'securable',
    },
  },
  currencies: [
    { id: 'exalted', labels: { tw: '崇高石', cn: '崇高石', en: 'Exalted Orb' } },
    { id: 'divine', labels: { tw: '神聖石', cn: '神圣石', en: 'Divine Orb' } },
  ],
  domainLabels: {
    explicit: { tw: '詞綴', cn: '词缀', en: 'Explicit' },
    implicit: { tw: '基底', cn: '基底', en: 'Implicit' },
    fractured: { tw: '破裂', cn: '破裂', en: 'Fractured' },
    desecrated: { tw: '褻瀆', cn: '亵渎', en: 'Desecrated' },
    rune: { tw: '符文', cn: '符文', en: 'Rune' },
    augment: { tw: '符文', cn: '符文', en: 'Augment' },
    enchant: { tw: '附魔', cn: '附魔', en: 'Enchant' },
    crafted: { tw: '工藝', cn: '工艺', en: 'Crafted' },
    pseudo: { tw: '合計', cn: '合计', en: 'Pseudo' },
    sanctum: { tw: '聖所', cn: '圣所', en: 'Sanctum' },
    skill: { tw: '技能', cn: '技能', en: 'Skill' },
  },
  baseSubTypes: {
    default: { order: 10, labels: { tw: '通用基底', cn: '通用基底', en: 'Standard' } },
  },
  categories: [],
  affixRules: {
    defaultMaxAffixPerSide: 3,
    baseNameStripPrefixes: ['Superior', 'Exceptional', 'Runeforged', 'Runemastered'],
    nonExplicitRollDomains: ['implicit', 'rune', 'augment', 'enchant', 'pseudo', 'skill', 'sanctum'],
    explicitPoolOrder: ['normal', 'essence', 'perfect_essence', 'desecrated'],
    domainPriorityByTag: {
      fractured: ['fractured', 'explicit'],
      desecrated: ['desecrated', 'explicit'],
      rune: ['rune', 'augment', 'enchant', 'implicit'],
      enchant: ['enchant', 'implicit'],
      implicit: ['implicit', 'explicit'],
      default: ['explicit', 'desecrated', 'fractured', 'implicit'],
    },
    localStatKeywords: {
      armour: ['armour', 'evasion', 'energy shield', 'block chance', 'spirit'],
      weapon: ['physical damage', 'attack speed', 'critical hit chance', 'accuracy rating', 'fire damage', 'cold damage', 'lightning damage'],
      weaponExclude: ['to attacks', 'with spells', 'spell'],
    },
    feasibilityChecks: {
      enableSlotCap: true,
      enablePoolCheck: true,
      enableAffixOverflow: true,
      enableForeignUnique: true,
    },
  },
};

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildKeywordRegex(list) {
  const clean = (Array.isArray(list) ? list : []).map(s => String(s).trim()).filter(Boolean);
  if (!clean.length) return null;
  return new RegExp(`\\b(?:${clean.map(escapeRegex).join('|')})\\b`, 'i');
}

function isPlainObject(v) {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}

function isStringArray(v) {
  return Array.isArray(v) && v.every(item => typeof item === 'string');
}

export function validateRulesPayload(raw) {
  if (!isPlainObject(raw) || raw.schema !== 1) return false;
  if (!Array.isArray(raw.categories) || !raw.categories.length) return false;
  if (!raw.categories.every(c => isPlainObject(c) && typeof c.id === 'string' && c.id && isPlainObject(c.labels) && (c.slugs === undefined || isStringArray(c.slugs)))) {
    return false;
  }
  if (!isPlainObject(raw.realmAdapters) || !Object.keys(raw.realmAdapters).length) return false;
  for (const cfg of Object.values(raw.realmAdapters)) {
    if (!isPlainObject(cfg) || typeof cfg.webBaseUrl !== 'string' || !cfg.webBaseUrl) return false;
  }
  if (raw.currencies !== undefined && (!Array.isArray(raw.currencies) || !raw.currencies.every(c => isPlainObject(c) && typeof c.id === 'string'))) {
    return false;
  }
  if (raw.domainLabels !== undefined && !isPlainObject(raw.domainLabels)) return false;
  if (raw.baseSubTypes !== undefined && !isPlainObject(raw.baseSubTypes)) return false;
  if (!isPlainObject(raw.affixRules)) return false;
  const ar = raw.affixRules;
  if (ar.baseNameStripPrefixes !== undefined && !isStringArray(ar.baseNameStripPrefixes)) return false;
  if (ar.nonExplicitRollDomains !== undefined && !isStringArray(ar.nonExplicitRollDomains)) return false;
  if (ar.explicitPoolOrder !== undefined && !isStringArray(ar.explicitPoolOrder)) return false;
  if (ar.domainPriorityByTag !== undefined) {
    if (!isPlainObject(ar.domainPriorityByTag)) return false;
    for (const v of Object.values(ar.domainPriorityByTag)) {
      if (!isStringArray(v)) return false;
    }
  }
  if (ar.localStatKeywords !== undefined) {
    if (!isPlainObject(ar.localStatKeywords)) return false;
    for (const key of ['armour', 'weapon', 'weaponExclude']) {
      if (ar.localStatKeywords[key] !== undefined && !isStringArray(ar.localStatKeywords[key])) return false;
    }
  }
  if (ar.feasibilityChecks !== undefined && !isPlainObject(ar.feasibilityChecks)) return false;
  return true;
}

function compileRulesPayload(raw, source) {
  const affixRules = {
    ...SAFE_FALLBACK_RULES.affixRules,
    ...(raw.affixRules ?? {}),
    feasibilityChecks: {
      ...SAFE_FALLBACK_RULES.affixRules.feasibilityChecks,
      ...(raw.affixRules?.feasibilityChecks ?? {}),
    },
  };

  const categories = Array.isArray(raw.categories) ? raw.categories : [];
  const categoryById = new Map(categories.map(c => [c.id, c]));
  const categoryToSlugs = Object.fromEntries(
    categories.filter(c => Array.isArray(c.slugs) && c.slugs.length).map(c => [c.id, c.slugs]),
  );

  const stripList = (affixRules.baseNameStripPrefixes ?? []).map(escapeRegex).filter(Boolean);
  const baseNameStripRegex = stripList.length ? new RegExp(`^(?:${stripList.join('|')})\\s+`, 'i') : null;

  return {
    source,
    raw,
    rulesVersion: raw.rulesVersion || '1.0.0',
    gamePatch: raw.gamePatch || '1.0.0',
    updatedAt: raw.updatedAt || null,
    defaultRealm: raw.defaultRealm || 'intl',
    realmAdapters: raw.realmAdapters || SAFE_FALLBACK_RULES.realmAdapters,
    currencies: Array.isArray(raw.currencies) && raw.currencies.length ? raw.currencies : SAFE_FALLBACK_RULES.currencies,
    domainLabels: { ...SAFE_FALLBACK_RULES.domainLabels, ...(raw.domainLabels ?? {}) },
    baseSubTypes: { ...SAFE_FALLBACK_RULES.baseSubTypes, ...(raw.baseSubTypes ?? {}) },
    categories,
    categoryById,
    categoryToSlugs,
    affixRules,
    nonExplicitRollDomainsSet: new Set(affixRules.nonExplicitRollDomains ?? []),
    baseNameStripRegex,
    armourLocalRegex: buildKeywordRegex(affixRules.localStatKeywords?.armour),
    weaponLocalRegex: buildKeywordRegex(affixRules.localStatKeywords?.weapon),
    weaponExcludeRegex: buildKeywordRegex(affixRules.localStatKeywords?.weaponExclude),
  };
}

export function reloadTradeRules() {
  rulesCache.clear();
}

export function loadTradeRules({ rootDir, baseRoot, dataDir } = {}) {
  const resolvedBase = baseRoot || rootDir || __dirname;
  const resolvedData = dataDir || resolvedBase;
  const key = `${resolvedBase}|${resolvedData}`;
  if (rulesCache.has(key)) return rulesCache.get(key);

  const candidates = [
    ...l10nFileCandidates(resolvedBase, resolvedData, 'trade-rules.json'),
    [join(__dirname, 'l10n', 'trade-rules.json'), 'module-builtin'],
  ];

  let compiled = null;
  for (const [filePath, tag] of candidates) {
    if (!existsSync(filePath)) continue;
    try {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
      if (!validateRulesPayload(parsed)) continue;
      // Compile inside try/catch so any malformed nested structure falls back cleanly to builtin/fallback
      compiled = compileRulesPayload(parsed, tag);
      break;
    } catch { /* fall through to next valid rules file */ }
  }
  if (!compiled) {
    compiled = compileRulesPayload(SAFE_FALLBACK_RULES, 'fallback');
  }

  rulesCache.set(key, compiled);
  return compiled;
}

export function stripBaseNamePrefix(baseName, rules) {
  const s = String(baseName ?? '').trim();
  if (!s) return '';
  if (!rules?.baseNameStripRegex) return s;
  return s.replace(rules.baseNameStripRegex, '').trim();
}

export function getMaxAffixPerSideFromRules(categoryId, rules) {
  const cat = rules?.categoryById?.get(categoryId);
  if (Number.isFinite(cat?.maxAffixPerSide) && cat.maxAffixPerSide > 0) return cat.maxAffixPerSide;
  return rules?.affixRules?.defaultMaxAffixPerSide ?? 3;
}

// Saved drafts, icons and the PoB base index use "charm". Trade2's category
// menu exposes it under flasks. Map only at the outgoing query boundary.
export function tradeCategoryOption(category) {
  return category === 'charm' ? 'flask.charm' : category;
}

/**
 * Decoupled realm URL adapter: resolves realm settings from trade-rules.json overlaid onto mapping metadata.
 * Adding a new realm or flipping prefillVerified requires only editing trade-rules.json.
 */
export function getRealmAdapter(rules, realmId, mappingRealmCfg = null) {
  const id = String(realmId || rules?.defaultRealm || 'intl').toLowerCase();
  const ruleCfg = rules?.realmAdapters?.[id] || null;
  const merged = {
    ...(mappingRealmCfg ?? {}),
    ...(ruleCfg ?? {}),
    id,
    leagues: mappingRealmCfg?.leagues ?? [{ id: 'Standard', text: 'Standard' }],
  };
  if (!merged.webBaseUrl) return null;

  const prefillVerified = Boolean(merged.prefillVerified);
  const queryMode = merged.queryMode || (prefillVerified ? 'prefill_q' : 'portal_checklist');

  return {
    id,
    config: merged,
    prefillVerified,
    queryMode,
    buildUrls(league, queryPayload) {
      const encodedLeague = encodeURIComponent(league);
      const portalUrl = `${merged.webBaseUrl}/${encodedLeague}`;
      const prefillUrl = `${portalUrl}?q=${encodeURIComponent(JSON.stringify(queryPayload))}`;
      const tradeUrl = (queryMode === 'prefill_q' && prefillVerified) ? prefillUrl : portalUrl;
      return { portalUrl, prefillUrl, tradeUrl };
    },
  };
}

/**
 * Pluggable Feasibility Rule Registry:
 * External or patch-specific validators can register custom checks without modifying compileTradeLink.
 */
export function registerFeasibilityRule(id, evaluateFn) {
  if (!id || typeof evaluateFn !== 'function') return;
  const idx = customFeasibilityRules.findIndex(r => r.id === id);
  if (idx >= 0) customFeasibilityRules[idx] = { id, evaluate: evaluateFn };
  else customFeasibilityRules.push({ id, evaluate: evaluateFn });
}

export function runFeasibilityPipeline({
  rules,
  spec,
  target,
  lang,
  groupType,
  maxAffixPerSide,
  enabledPrefixCount,
  enabledSuffixCount,
  evaluatedRows,
  resolveTierForMinValue,
}) {
  const checks = rules?.affixRules?.feasibilityChecks ?? {};
  const issues = [];

  for (const item of evaluatedRows) {
    const { row, entry, ladder, minVal, maxVal, rowLabel } = item;
    if (entry.domain === 'skill') {
      if (!ladder?.poolChecked) continue;
      const mismatch = !ladder.available;
      const outside = (minVal != null && ladder.maxRoll != null && minVal > ladder.maxRoll)
        || (maxVal != null && ladder.minRoll != null && maxVal < ladder.minRoll);
      if (mismatch ? checks.enablePoolCheck !== false : outside && checks.enableSlotCap !== false) {
        const range = `${ladder.minRoll}–${ladder.maxRoll}`;
        issues.push({
          code: mismatch ? 'granted_skill_mismatch' : 'granted_skill_range',
          severity: 'warn', rowId: row.rowId, statId: entry.id, text: rowLabel,
          message: mismatch ? {
            cn: `当前装备的自带技能中未匹配到「${rowLabel}」，仍可搜索。`,
            tw: `目前裝備的自帶技能中未匹配到「${rowLabel}」，仍可搜尋。`,
            en: `No match for "${rowLabel}" among this item's granted skills. You can still search.`,
          }[lang] : {
            cn: `「${rowLabel}」的条件超出自带技能参考等级 ${range}，仍可搜索。`,
            tw: `「${rowLabel}」的條件超出自帶技能參考等級 ${range}，仍可搜尋。`,
            en: `"${rowLabel}" falls outside the reference level range ${range}. You can still search.`,
          }[lang],
        });
      }
      continue;
    }
    if (checks.enableForeignUnique !== false && ladder?.foreignUnique) {
      const ownerStr = (ladder.foreignOwners ?? []).slice(0, 3).map(o => o[lang] || o.en).join(' / ');
      issues.push({
        code: 'foreign_unique_mod',
        severity: 'warn',
        rowId: row.rowId,
        statId: entry.id,
        text: rowLabel,
        message: lang === 'en'
          ? `Hint: "${rowLabel}" is exclusive to Unique(s): ${ownerStr || 'another Unique'} (still searchable if intended).`
          : lang === 'tw'
            ? `提示：「${rowLabel}」屬於其他暗金專屬詞條（${ownerStr || '其他暗金'}），當前目標裝備通常不會出現（仍可直接搜尋）。`
            : `提示：「${rowLabel}」属于其他暗金专属词条（${ownerStr || '其他暗金'}），当前目标装备通常不会出现（仍可直接搜索）。`,
      });
    } else if (ladder?.poolChecked) {
      if (checks.enablePoolCheck !== false && !ladder.available) {
        issues.push({
          code: 'unavailable_on_slot',
          severity: 'warn',
          rowId: row.rowId,
          statId: entry.id,
          text: rowLabel,
          message: lang === 'en'
            ? `Hint: "${rowLabel}" does not roll in this slot's regular pool (still searchable if intended).`
            : lang === 'tw'
              ? `提示：「${rowLabel}」不在當前部位常規詞池中，可能無結果（不影響直接搜尋）。`
              : `提示：「${rowLabel}」不在当前部位常规词池中，可能无结果（不影响直接搜索）。`,
        });
      } else if (checks.enableSlotCap !== false && minVal !== null) {
        const evalRes = resolveTierForMinValue(minVal, ladder);
        if (evalRes?.status === 'exceeds_max') {
          issues.push({
            code: 'exceeds_slot_max',
            severity: 'warn',
            rowId: row.rowId,
            statId: entry.id,
            text: rowLabel,
            minVal,
            maxRoll: ladder.maxRoll,
            combinedMaxRoll: evalRes.combinedMaxRoll,
            message: lang === 'en'
              ? `Hint (T?): "${rowLabel}" min ${minVal} exceeds this ${target.isUnique ? 'unique roll' : 'slot'} cap (${evalRes.combinedMaxRoll}${ladder.hybridMax ? `, single T1 max ${ladder.maxRoll}` : ''}) — still searchable.`
              : lang === 'tw'
                ? `提示（T?）：「${rowLabel}」下限 ${minVal} 超出${target.isUnique ? '此暗金浮動' : '此部位詞池'}上限（最高 ${evalRes.combinedMaxRoll}${ladder.hybridMax ? `，單條 T1 最高 ${ladder.maxRoll}` : ''}），仍可直接搜尋。`
                : `提示（T?）：「${rowLabel}」下限 ${minVal} 超出${target.isUnique ? '此暗金浮动' : '此部位词池'}上限（最高 ${evalRes.combinedMaxRoll}${ladder.hybridMax ? `，单条 T1 最高 ${ladder.maxRoll}` : ''}），仍可直接搜索。`,
          });
        }
      }
    }
  }

  if (checks.enableAffixOverflow !== false && !target.isUnique && (groupType === 'and' || enabledPrefixCount > maxAffixPerSide || enabledSuffixCount > maxAffixPerSide)) {
    if (enabledPrefixCount > maxAffixPerSide) {
      issues.unshift({
        code: 'prefix_overflow',
        severity: 'warn',
        count: enabledPrefixCount,
        limit: maxAffixPerSide,
        message: lang === 'en'
          ? `Selected ${enabledPrefixCount} Prefixes in AND mode, but this slot supports at most ${maxAffixPerSide} Prefixes.`
          : lang === 'tw'
            ? `AND 模式下已勾選 ${enabledPrefixCount} 條前綴，但此部位最多僅能擁有 ${maxAffixPerSide} 條前綴（建議改用 COUNT 模式或取消多餘詞條）。`
            : `AND 模式下已勾选 ${enabledPrefixCount} 条前缀，但此部位最多仅能拥有 ${maxAffixPerSide} 条前缀（建议改用 COUNT 模式或取消多余词条）。`,
      });
    }
    if (enabledSuffixCount > maxAffixPerSide) {
      issues.unshift({
        code: 'suffix_overflow',
        severity: 'warn',
        count: enabledSuffixCount,
        limit: maxAffixPerSide,
        message: lang === 'en'
          ? `Selected ${enabledSuffixCount} Suffixes in AND mode, but this slot supports at most ${maxAffixPerSide} Suffixes.`
          : lang === 'tw'
            ? `AND 模式下已勾選 ${enabledSuffixCount} 條後綴，但此部位最多僅能擁有 ${maxAffixPerSide} 條後綴（建議改用 COUNT 模式或取消多餘詞條）。`
            : `AND 模式下已勾选 ${enabledSuffixCount} 条后缀，但此部位最多仅能拥有 ${maxAffixPerSide} 条后缀（建议改用 COUNT 模式或取消多余词条）。`,
      });
    }
  }

  for (const plugin of customFeasibilityRules) {
    try {
      const extra = plugin.evaluate({
        rules, spec, target, lang, groupType, maxAffixPerSide, enabledPrefixCount, enabledSuffixCount, evaluatedRows,
      });
      if (Array.isArray(extra) && extra.length) issues.push(...extra);
    } catch { /* isolate custom rule errors */ }
  }

  return issues;
}
