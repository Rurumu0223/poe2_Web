import { equipmentLabels as EQUIPMENT_FILTER_LABELS, equipmentKeysFor, mixedEquipmentTypes, socketKeys } from './dist/trade-equipment.js';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { smartFetch } from './net-fetch.mjs';
import { resolveTierForMinValue } from './dist/trade-stat-groups.js';
import { buildPoE2DBUrls, lookupPoE2DBItemNames, translateGemName, translateJewelOption } from './l10n.mjs';
import { reviewedUniqueTemplate, translateAffinityLine } from './unique-l10n.mjs';
import { uniqueEffectCatalog, uniqueEffectOwner } from './unique-effects.mjs';
import { foldSearchText } from './search-fold.mjs';
import { jewelTemplateLabels, lookupStatTierLadder, parseBaseImplicits, resolveSlugsForTradeTarget } from './mod-affixes.mjs';
import { isEffectiveAffix } from './item-effects.mjs';
import { l10nFileCandidates, MODS_FILE, TRADE_MAPPING_FILE } from './l10n-store.mjs';
import { affixLinkKey, getVerifiedFourDomainLinks, getVerifiedTradeAffixLinks, isAscendancySkill, readTradeAffixInputs, tradePartRolls, tradeRolls, tradeSkeleton as normalizeSkeleton, hashData, PASSIVE_TREE_VERSIONS } from './trade-affix-links.mjs';
import {
  getMaxAffixPerSideFromRules,
  getRealmAdapter,
  loadTradeRules,
  registerFeasibilityRule,
  reloadTradeRules,
  runFeasibilityPipeline,
  stripBaseNamePrefix,
  tradeCategoryOption,
} from './trade-rules.mjs';

export { registerFeasibilityRule };

export const TRADE_FILTER_SCHEMA_VERSION = 'poe2-trade-filter/1.0';
export const TRADE_BATCH_SCHEMA_VERSION = 'poe2-trade-batch/1.0';

const RARITY_LABELS = {
  cn: { normal: '普通', magic: '魔法', rare: '稀有', unique: '传奇', nonunique: '非传奇' },
  tw: { normal: '普通', magic: '魔法', rare: '稀有', unique: '傳奇', nonunique: '非傳奇' },
  en: { normal: 'Normal', magic: 'Magic', rare: 'Rare', unique: 'Unique', nonunique: 'Non-unique' },
};

const mappingCache = new Map();
const uniquesIndexCache = new Map();
const basesIndexCache = new Map();
const gemsCatalogCache = new Map();
let liveLeagueCache = { checkedAt: 0, realms: {}, pending: null, complete: false };

export function reloadTradeMapping() {
  mappingCache.clear();
  uniquesIndexCache.clear();
  basesIndexCache.clear();
  gemsCatalogCache.clear();
  liveLeagueCache = { checkedAt: 0, realms: {}, pending: null, complete: false };
  reloadTradeRules();
}

function foldAccentKey(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function loadGemCatalog({ baseRoot, dataDir = baseRoot, installRoot } = {}) {
  const key = `${baseRoot ?? ''}|${dataDir ?? ''}`;
  if (gemsCatalogCache.has(key)) return gemsCatalogCache.get(key);
  let entries = [];
  let gemLinks = null;
  try {
    gemLinks = loadTradeMapping({ baseRoot, dataDir, installRoot })?.gemLinks ?? null;
  } catch { /* fallback to mods-only catalog */ }

  const verifiedByFoldedName = new Map();
  const byGemId = new Map();
  if (gemLinks && typeof gemLinks === 'object') {
    for (const [gemId, meta] of Object.entries(gemLinks)) {
      const folded = foldAccentKey(meta.name);
      if (folded && !verifiedByFoldedName.has(folded)) verifiedByFoldedName.set(folded, { gemId, ...meta });
    }
  }

  for (const [file] of l10nFileCandidates(baseRoot, dataDir, MODS_FILE)) {
    if (!existsSync(file)) continue;
    try {
      const parsed = JSON.parse(gunzipSync(readFileSync(file)).toString('utf8'));
      const gemsObj = parsed?.gems ?? {};
      entries = Object.entries(gemsObj).map(([enName, meta]) => {
        const tw = meta?.tw || enName;
        const cn = meta?.cn || tw || enName;
        const slug = meta?.s || enName.replace(/\s+/g, '_');
        const verified = verifiedByFoldedName.get(foldAccentKey(enName)) || null;
        return {
          name: enName,
          gemId: verified?.gemId ?? null,
          gameId: verified?.gameId ?? null,
          slug: verified?.poe2dbSlug || slug,
          tradeCategory: verified?.tradeCategory ?? null,
          tradeOptionIds: verified?.tradeOptionIds ?? null,
          names: { en: enName, tw, cn },
          searchHaystack: `${enName} ${tw} ${cn} ${slug}`.toLowerCase(),
        };
      });
      entries.sort((a, b) => a.name.localeCompare(b.name));
      break;
    } catch { /* try next candidate */ }
  }
  const byName = new Map();
  for (const e of entries) {
    byName.set(e.name.toLowerCase(), e);
    const folded = foldAccentKey(e.name);
    if (folded && !byName.has(folded)) byName.set(folded, e);
  }
  if (gemLinks && typeof gemLinks === 'object') {
    const aliases = new Map();
    for (const [gemId, meta] of Object.entries(gemLinks)) {
      const matched = byName.get(meta.name.toLowerCase()) || byName.get(foldAccentKey(meta.name)) || null;
      const canonicalName = matched?.name || meta.name;
      const entry = {
        gemId,
        gameId: meta.gameId ?? null,
        name: canonicalName,
        slug: meta.poe2dbSlug || matched?.slug || null,
        poe2dbSlug: meta.poe2dbSlug || matched?.slug || null,
        tradeCategory: meta.tradeCategory || null,
        tradeOptionIds: meta.tradeOptionIds || null,
        names: matched?.names ?? { en: canonicalName, tw: canonicalName, cn: canonicalName },
      };
      byGemId.set(gemId, entry);
      // PoB 0.26 uses renamed gem keys and singular Items/Gem game IDs.
      // Preserve exact game identities from earlier imported builds as aliases.
      for (const id of new Set([meta.gameId, meta.gameId?.replace('/Items/Gem/', '/Items/Gems/')].filter(Boolean))) {
        if (!aliases.has(id)) aliases.set(id, []);
        aliases.get(id).push(entry);
      }
    }
    for (const [id, entries] of aliases) if (entries.length === 1 && !byGemId.has(id)) byGemId.set(id, entries[0]);
  }
  // Keep non-tradeable identities for old snapshots and manual validation.
  const result = { entries: entries.filter(gem => !isAscendancySkill(gem)), byName, byGemId };
  gemsCatalogCache.set(key, result);
  return result;
}

export function searchTradeGems(ctx = {}, { query = '', category = '', limit = 30 } = {}) {
  const catalog = loadGemCatalog(ctx);
  const raw = String(query ?? '').trim().toLowerCase();
  const catFilter = ['gem.activegem', 'gem.supportgem', 'gem.metagem'].includes(category) ? category : '';
  const pool = catFilter ? catalog.entries.filter(item => item.tradeCategory === catFilter) : catalog.entries;
  const cap = Math.min(Math.max(Number(limit) || 30, 1), 80);
  if (!raw) {
    return { total: pool.length, items: pool.slice(0, cap) };
  }
  const tokens = raw.split(/\s+/).filter(Boolean);
  const scored = [];
  for (const item of pool) {
    if (!tokens.every(tok => item.searchHaystack.includes(tok))) continue;
    let score = 0;
    const enL = item.name.toLowerCase();
    const twL = item.names.tw.toLowerCase();
    const cnL = item.names.cn.toLowerCase();
    if (enL === raw || twL === raw || cnL === raw) score += 200;
    else if (enL.startsWith(raw) || twL.startsWith(raw) || cnL.startsWith(raw)) score += 100;
    else score += 40;
    score -= Math.min(30, item.name.length);
    scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
  return { total: scored.length, items: scored.slice(0, cap).map(x => x.item) };
}

export function getTradeRulesSnapshot(ctx = {}) {
  const rules = loadTradeRules(ctx);
  return {
    source: rules.source,
    rulesVersion: rules.rulesVersion,
    gamePatch: rules.gamePatch,
    updatedAt: rules.updatedAt,
    rules: rules.raw,
  };
}

function loadBasesIndex({ baseRoot, dataDir = baseRoot } = {}) {
  const key = `${baseRoot ?? ''}|${dataDir ?? ''}`;
  if (basesIndexCache.has(key)) return basesIndexCache.get(key);

  const candidates = l10nFileCandidates(baseRoot, dataDir, 'bases-index.json.gz').map(([path]) => path);

  let payload = null;
  for (const p of candidates) {
    if (!existsSync(p)) continue;
    try {
      const parsed = JSON.parse(gunzipSync(readFileSync(p)).toString('utf8'));
      if (parsed && Array.isArray(parsed.bases) && parsed.bases.length > 0) {
        payload = parsed;
        break;
      }
    } catch { /* fall through */ }
  }

  if (!payload) {
    const empty = { bases: [], categoryCounts: {} };
    basesIndexCache.set(key, empty);
    return empty;
  }

  const categoryCounts = {};
  const bases = payload.bases.map(b => {
    const chronicle = lookupPoE2DBItemNames(baseRoot, dataDir, { baseName: b.n }).bases;
    const parsedImplicit = parseBaseImplicits(b.n, b.imp, { rootDir: baseRoot, dataDir });
    categoryCounts[b.cat] = (categoryCounts[b.cat] || 0) + 1;
    return {
      name: b.n,
      names: { en: b.n, tw: chronicle?.tw || b.tw || b.n, cn: chronicle?.cn || b.cn || b.tw || b.n },
      category: b.cat,
      subType: b.sub || 'default',
      slug: b.slug || null,
      lvl: b.lvl ?? 0,
      requirements: b.req ?? null,
      ar: b.ar ?? null,
      ev: b.ev ?? null,
      es: b.es ?? null,
      blk: b.blk ?? null,
      sp: b.sp ?? null,
      dmg: b.dmg ?? null,
      aps: b.aps ?? null,
      crit: b.crit ?? null,
      imp: b.imp ?? null,
      implicitLines: parsedImplicit.implicitLines,
      implicitAffixes: parsedImplicit.implicitAffixes,
      hasSpecialImplicit: parsedImplicit.hasSpecialImplicit,
      searchBlob: [b.n, b.tw, b.cn, chronicle?.tw, chronicle?.cn, b.imp].filter(Boolean).join(' ').toLowerCase(),
    };
  });

  const compiled = {
    indexVersion: payload.indexVersion || '1.0.0',
    baseCount: bases.length,
    categoryCounts,
    bases,
  };
  basesIndexCache.set(key, compiled);
  return compiled;
}

export function queryTradeBases(ctx, { category = null, subType = null, query = '' } = {}) {
  const idx = loadBasesIndex(ctx);
  const rules = loadTradeRules(ctx);
  const raw = String(query ?? '').trim().toLowerCase();
  const inCat = category ? idx.bases.filter(b => b.category === category) : idx.bases;

  const subMap = new Map();
  for (const b of inCat) {
    const prev = subMap.get(b.subType);
    if (!prev) {
      const meta = rules.baseSubTypes[b.subType] || rules.baseSubTypes.default || { order: 99, labels: { tw: b.subType, cn: b.subType, en: b.subType } };
      subMap.set(b.subType, {
        id: b.subType,
        order: meta.order,
        labels: meta.labels,
        count: 1,
        slug: b.slug || null,
      });
    } else {
      prev.count++;
    }
  }
  const subTypes = [...subMap.values()]
    .sort((a, b) => a.order - b.order)
    .map(({ order, ...rest }) => rest);

  let filtered = subType ? inCat.filter(b => b.subType === subType) : inCat;
  if (raw) {
    const tokens = raw.split(/\s+/).filter(Boolean);
    const folded = tokens.map(foldSearchText);
    let grants;
    if (inCat.some(b => b.imp?.includes('Grants Skill: Level'))) {
      try { grants = grantedSkillIndex(ctx).byBase; } catch { /* Keep base lookup available without Trade2. */ }
    }
    filtered = filtered.filter(b => tokens.every((tok, i) => b.searchBlob.includes(tok)
      || grants?.get(b.name)?.some(skill => Object.values(skill.texts).some(s => foldSearchText(s).includes(folded[i])))));
  }

  return {
    totalCatalog: idx.baseCount,
    category: category || null,
    categoryTotal: inCat.length,
    categoryCounts: idx.categoryCounts,
    subTypes,
    matchedCount: filtered.length,
    items: filtered.map(({ searchBlob, ...rest }) => rest),
  };
}

// Bind only after seeing the full English effect, its domain and its rolls.
// Shared wording can supply a translation without proving a particular ID.
function supplementUniqueMod(mod, owner, mapping, gems) {
  if (mod.tw && mod.cn) return mod;
  const reviewed = reviewedUniqueTemplate(mod.en);
  const grant = /^Grants Skill: (Level \(\d+-\d+\) )?(.+)$/.exec(mod.en);
  // PoB's -(15-10) is the signed interval [-15,-10]. Keep its original
  // wording for ownership but use signed endpoints for Trade2 and the UI.
  const signed = /-\((\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\)/;
  const normalized = mod.en.replace(signed, '(-$1--$2)');
  const matches = findTradeStatMatches(mapping, normalized, grant ? 'skill' : mod.d);
  const aliases = new Set();
  let source = 'trade';
  let { tw, cn } = mod;
  if (reviewed) {
    source = 'reviewed';
    tw ||= reviewed.tw;
    cn ||= reviewed.cn;
    for (const alias of reviewed.aliases) aliases.add(alias);
  } else if (grant) {
    const gem = gems.get(grant[2].toLowerCase());
    if (gem?.name === grant[2]) {
      source = 'gem';
      const level = grant[1]?.slice(6).trim();
      tw ||= '賦予技能: ' + (level ? '等級 ' + level + ' ' : '') + gem.names.tw;
      cn ||= '获得技能: ' + (level ? '等级 ' + level + ' ' : '') + gem.names.cn;
    }
  }
  for (const { entry, rolls } of matches) {
    for (const lang of ['tw', 'cn']) {
      let i = 0;
      const text = entry.texts[lang];
      if (!/\p{Script=Han}/u.test(text) || (text.match(/#/g) ?? []).length !== rolls.length) continue;
      const bound = text.replace(/#/g, () => {
        const [lo, hi] = rolls[i++];
        return lo === hi ? String(lo) : '(' + lo + '-' + hi + ')';
      });
      if (lang === 'tw') tw ||= bound;
      else cn ||= bound;
      aliases.add(bound);
    }
  }
  if (!tw && !cn) return mod;
  aliases.delete(tw);
  aliases.delete(cn);
  // Base-granted and triggered variants have identical names and level ranges.
  const skillId = grant && ({
    'Choir of the Storm': 'skill.unique_breach_lightning_bolt',
    Earthbound: 'skill.lightning_bolt',
    Corpsewade: 'skill.corpse_cloud_triggered',
    Cursecarver: 'skill.corpse_cloud',
  })[owner];
  const ids = matches.map(({ entry }) => entry.id);
  const statId = mod.statId ?? (ids.length === 1 ? ids[0] : ids.includes(skillId) ? skillId : null);
  if (normalized !== mod.en && !mod.isRange && mod.min >= 0 && mod.max > 0) {
    mod = { ...mod, min: -mod.max, max: -mod.min, range: '-' + mod.max + '–-' + mod.min };
  }
  if (mod.fixed && mod.isRange && matches.length && matches.every(m => !m.rolls.length)) {
    // Two fixed durations are conditions, not the endpoints of a damage roll.
    mod = { ...mod, min: null, max: null, range: null, isRange: false };
  }
  return { ...mod, tw, cn, localeSource: source, localeAliases: [...aliases], statId,
    ...(statId ? { d: grant ? 'skill' : mod.d, reason: undefined } : ids.length > 1 ? { candidateIds: ids } : {}) };
}

function loadUniquesIndex({ baseRoot, dataDir = baseRoot, installRoot } = {}) {
  const key = `${baseRoot ?? ''}|${dataDir ?? ''}|${installRoot ?? ''}`;
  if (uniquesIndexCache.has(key)) return uniquesIndexCache.get(key);

  const candidates = l10nFileCandidates(baseRoot, dataDir, 'uniques-index.json.gz').map(([path]) => path);

  let payload = null;
  for (const p of candidates) {
    if (!existsSync(p)) continue;
    try {
      const parsed = JSON.parse(gunzipSync(readFileSync(p)).toString('utf8'));
      if (parsed && Array.isArray(parsed.uniques) && parsed.uniques.length > 0) {
        payload = parsed;
        break;
      }
    } catch { /* fall through */ }
  }

  if (!payload) {
    const empty = { uniques: [], byNameLower: new Map(), exclByStatId: new Map(), exclBySkel: new Map() };
    uniquesIndexCache.set(key, empty);
    return empty;
  }

  let mapping;
  try {
    mapping = loadTradeMapping({ baseRoot, dataDir, installRoot });
  } catch { /* Unique names and raw tiers remain available without a market mapping. */ }

  const exclByStatId = new Map(Object.entries(payload.exclByStatId ?? {}));
  const effects = mapping?.uniqueEffects;
  for (const [id, effect] of effects?.verified ?? []) exclByStatId.set(id, [effect.owner.en]);
  const exclBySkel = new Map(Object.entries(payload.exclBySkel ?? {}));
  const gems = loadGemCatalog({ baseRoot, dataDir, installRoot }).byName;
  const mergeIndexedRows = (rows, owner) => mergeTradeStatRows(rows, mapping, m => m.en, (parts, text) => {
    const first = parts[0];
    if (parts.some(m => m.d !== first.d || (m.tags ?? []).join('|') !== (first.tags ?? []).join('|'))) return null;
    const matches = findTradeStatMatches(mapping, text, first.d);
    if (!matches.length) {
      if (!reviewedUniqueTemplate(text) || parts.some(m => m.statId || m.tw || m.cn)) return null;
      // Keep the component metadata that actually carries the roll.
      const rolled = parts.find(m => m.range) ?? first;
      return { ...rolled, en: text, parts: parts.map(m => m.en) };
    }
    const ids = matches.map(({ entry }) => entry.id);
    const exclusive = parts.some(m => m.excl);
    if (exclusive) {
      for (const id of ids) {
        const owners = exclByStatId.get(id) ?? [];
        if (!owners.includes(owner)) exclByStatId.set(id, [...owners, owner]);
      }
    }
    const rolls = sharedTradeRolls(matches);
    const [roll] = rolls.length === 1 ? rolls : [];
    // A merged stat needs the complete localized sentence, not its first fragment.
    const localized = matches.length === 1 ? matches[0].entry.texts : null;
    return {
      ...first, en: text, statId: ids.length === 1 ? ids[0] : null,
      tw: localized?.tw ?? null, cn: localized?.cn ?? null,
      candidateIds: ids.length > 1 ? ids : undefined,
      min: roll?.[0] ?? null, max: roll?.[1] ?? null,
      range: roll ? (roll[0] === roll[1] ? String(roll[0]) : `${roll[0]}–${roll[1]}`) : null,
      fixed: Boolean(roll && roll[0] === roll[1]), isRange: false, excl: exclusive,
    };
  }).map(m => supplementUniqueMod(m, owner, mapping, gems));

  const byNameLower = new Map();
  const uniques = payload.uniques.map(u => {
    const chronicle = lookupPoE2DBItemNames(baseRoot, dataDir, { uniqueName: u.n, baseName: u.b });
    const info = effects?.byOwner.get(u.n);
    // The PoB template can include an illustrative variant. Only real item
    // snapshots should carry a preselected option into the editor.
    const rawExp = Array.isArray(u.exp) ? u.exp : [];
    const currentVersion = rawExp.filter(m => /^Version:/.test(m.en)).findIndex(m => /^Version: Current$/.test(m.en)) + 1;
    const exp = rawExp.filter(m => {
      const version = m.tags?.find(tag => tag.startsWith('version:'));
      if (currentVersion && version && !version.slice(8).split(',').includes(String(currentVersion))) return false;
      return !/^Version:/.test(m.en) && uniqueEffectOwner(m.statId) !== u.n;
    });
    const rec = {
      name: u.n,
      poe2dbId: chronicle.id,
      names: { en: u.n, tw: chronicle.names?.tw || u.tw || u.n, cn: chronicle.names?.cn || u.cn || u.tw || u.n },
      baseName: u.b,
      previousBase: u.previousBase,
      bases: { en: u.b, tw: chronicle.bases?.tw || u.btw || u.b, cn: chronicle.bases?.cn || u.bcn || u.btw || u.b },
      category: u.cat || null,
      imp: mergeIndexedRows(Array.isArray(u.imp) ? u.imp : [], u.n),
      exp: mergeIndexedRows(exp, u.n),
      effectGroups: info?.groups ?? [],
      searchBlob: [u.n, u.tw, u.cn, u.b, u.btw, u.bcn, chronicle.id, chronicle.names?.tw, chronicle.names?.cn,
        chronicle.bases?.tw, chronicle.bases?.cn, ...(info?.aliases ?? [])].filter(Boolean).join(' ').toLowerCase(),
    };
    byNameLower.set(u.n.toLowerCase(), rec);
    for (const alias of info?.aliases ?? []) byNameLower.set(alias.toLowerCase(), rec);
    if (u.tw) byNameLower.set(u.tw.toLowerCase(), rec);
    if (u.cn) byNameLower.set(u.cn.toLowerCase(), rec);
    return rec;
  });
  for (const rec of uniques) {
    for (const key of [rec.poe2dbId, rec.names.tw, rec.names.cn]) {
      if (key && !byNameLower.has(key.toLowerCase())) byNameLower.set(key.toLowerCase(), rec);
    }
  }

  const compiled = {
    indexVersion: payload.indexVersion || '1.0.0',
    effects,
    uniqueCount: uniques.length,
    uniques,
    byNameLower,
    exclByStatId,
    exclBySkel,
  };
  uniquesIndexCache.set(key, compiled);
  return compiled;
}

function ownerNameObjects(uIdx, names) {
  return (names ?? []).map(enName => {
    const rec = uIdx.byNameLower.get(String(enName).toLowerCase());
    return rec ? rec.names : { en: enName, tw: enName, cn: enName };
  });
}

function resolveExclusiveOwners(uIdx, row) {
  if (!uIdx || !uIdx.uniques.length) return [];
  const statId = row?.statId || null;
  if (statId && uIdx.exclByStatId.has(statId)) {
    return ownerNameObjects(uIdx, uIdx.exclByStatId.get(statId));
  }
  const enText = row?.officialTextByLang?.en || row?.textByLang?.en || '';
  const skel = normalizeSkeleton(enText);
  if (skel && uIdx.exclBySkel.has(skel)) {
    return ownerNameObjects(uIdx, uIdx.exclBySkel.get(skel));
  }
  return [];
}

function findMatchingModOnUnique(uRec, row) {
  if (!uRec) return null;
  const statId = row?.statId || null;
  const enText = row?.officialTextByLang?.en || row?.textByLang?.en || '';
  const skel = normalizeSkeleton(enText);
  const allMods = [...uRec.imp.map(m => ({ ...m, _isImp: true })), ...uRec.exp.map(m => ({ ...m, _isImp: false }))];
  if (statId) {
    const byId = allMods.find(m => m.statId === statId || m.candidateIds?.includes(statId));
    if (byId) return byId;
  }
  if (skel) {
    const bySkel = allMods.find(m => normalizeSkeleton(m.en) === skel);
    if (bySkel) return bySkel;
  }
  return null;
}

function mergeTradeStatRows(rows, mapping, getText, merge) {
  if (!mapping) return rows;
  const result = [];
  for (let i = 0; i < rows.length; i++) {
    let combined;
    // Prefer the longest complete official stat over matches for individual lines.
    for (let count = Math.min(mapping.maxStatLines, rows.length - i); count >= 2; count--) {
      const parts = rows.slice(i, i + count);
      combined = merge(parts, parts.map(getText).join(' '));
      if (combined) {
        i += count - 1;
        break;
      }
    }
    result.push(combined ?? rows[i]);
  }
  return result;
}

function findTradeStatMatches(mapping, text, domain) {
  const candidates = mapping?.bySkeleton.get(normalizeSkeleton(text)) ?? [];
  const result = [];
  for (const entry of candidates) {
    if (domain && entry.domain !== domain) continue;
    const rolls = tradeRolls(entry.texts.en, text);
    if (rolls) result.push({ entry, rolls });
  }
  return result;
}

function sharedTradeRolls(matches) {
  const rolls = matches[0]?.rolls ?? [];
  return matches.every(match => JSON.stringify(match.rolls) === JSON.stringify(rolls)) ? rolls : [];
}

function scalarTradeRolls(matches) {
  return sharedTradeRolls(matches).filter(([min, max]) => min === max).map(([value]) => value);
}

function extractNumbers(lines) {
  const nums = [];
  for (const line of lines ?? []) {
    const clean = String(line ?? '').replace(/\[([^|\]]+)\|([^\]]+)\]/g, '$2').replace(/\[([^\]]+)\]/g, '$1');
    for (const m of clean.matchAll(/(?<![A-Za-z0-9_])[+-]?\d+(?:\.\d+)?(?![A-Za-z0-9_])/g)) {
      const n = Number(m[0]);
      if (Number.isFinite(n)) nums.push(n);
    }
  }
  return nums;
}

export function validateMappingPayload(payload) {
  return Boolean(
    payload
    && typeof payload === 'object'
    && Array.isArray(payload.stats)
    && payload.stats.length > 50
    && payload.realms?.intl?.webBaseUrl
  );
}

function buildFallbackFromPob2Meta(installRoot) {
  if (!installRoot) return null;
  const metaDir = join(installRoot, 'bin', 'assets', 'ssot', 'trade2_meta', 'drifted_1_0');
  const intlPath = join(metaDir, 'intl_stats.json');
  if (!existsSync(intlPath)) return null;
  try {
    const intl = JSON.parse(readFileSync(intlPath, 'utf8'));
    const tw = existsSync(join(metaDir, 'tw_stats.json')) ? JSON.parse(readFileSync(join(metaDir, 'tw_stats.json'), 'utf8')) : null;
    const cn = existsSync(join(metaDir, 'cn_stats.json')) ? JSON.parse(readFileSync(join(metaDir, 'cn_stats.json'), 'utf8')) : null;
    const twMap = new Map();
    const cnMap = new Map();
    for (const g of tw?.result ?? []) for (const e of g.entries ?? []) twMap.set(e.id, e.text);
    for (const g of cn?.result ?? []) for (const e of g.entries ?? []) cnMap.set(e.id, e.text);
    const stats = [];
    for (const g of intl?.result ?? []) {
      const d = g.id || 'explicit';
      for (const e of g.entries ?? []) {
        stats.push({ id: e.id, d: e.type || d, en: e.text, tw: twMap.get(e.id), cn: cnMap.get(e.id) });
      }
    }
    const readLeagues = (file, def) => {
      const p = join(metaDir, file);
      if (!existsSync(p)) return def;
      try {
        const list = JSON.parse(readFileSync(p, 'utf8'))?.result ?? [];
        return list.length ? list.map(l => ({ id: l.id, text: l.text || l.id })) : def;
      } catch {
        return def;
      }
    };
    return {
      schema: 1,
      mappingVersion: 'pob2-fallback',
      gamePatch: '1.0.0',
      updatedAt: null,
      source: 'pob4agents2 offline trade2_meta',
      statCount: stats.length,
      realms: {
        intl: {
          id: 'intl',
          label: { tw: '國際服 (GGG)', cn: '国际服 (GGG)', en: 'International (GGG)' },
          webBaseUrl: 'https://www.pathofexile.com/trade2/search/poe2',
          prefillVerified: true,
          leagues: readLeagues('intl_leagues.json', [{ id: 'Standard', text: 'Standard' }]),
        },
        tw: {
          id: 'tw',
          label: { tw: '台服 (pathofexile.tw)', cn: '台服 (pathofexile.tw)', en: 'Taiwan (pathofexile.tw)' },
          webBaseUrl: 'https://pathofexile.tw/trade2/search/poe2',
          prefillVerified: false,
          leagues: readLeagues('tw_leagues.json', [{ id: '標準模式', text: '標準模式' }]),
        },
        cn: {
          id: 'cn',
          label: { tw: '國服 (騰訊 WeGame)', cn: '国服 (腾讯 WeGame)', en: 'China (Tencent)' },
          webBaseUrl: 'https://poe.game.qq.com/trade2/search/poe2',
          prefillVerified: false,
          leagues: readLeagues('cn_leagues.json', [{ id: '标准模式', text: '标准模式' }]),
        },
      },
      stats,
    };
  } catch {
    return null;
  }
}

function loadTradeMapping({ baseRoot, dataDir = baseRoot, installRoot } = {}) {
  const key = `${baseRoot}|${dataDir}|${installRoot ?? ''}`;
  if (mappingCache.has(key)) return mappingCache.get(key);

  const candidates = l10nFileCandidates(baseRoot, dataDir, TRADE_MAPPING_FILE);

  let payload = null;
  let links = null;
  let fingerprint = null;
  let source = 'none';
  for (const [filePath, tag] of candidates) {
    if (!existsSync(filePath)) continue;
    try {
      const bytes = readFileSync(filePath);
      const parsed = JSON.parse(gunzipSync(bytes).toString('utf8'));
      if (validateMappingPayload(parsed)) {
        payload = parsed;
        fingerprint = hashData(bytes);
        links = getVerifiedTradeAffixLinks({ baseRoot, dataDir }, fingerprint);
        source = tag;
        break;
      }
    } catch { /* fall through to next valid mapping */ }
  }

  if (!payload) {
    payload = buildFallbackFromPob2Meta(installRoot);
    if (payload) source = 'pob2-fallback';
  }
  fingerprint ??= hashData(JSON.stringify(payload));
  if (!payload) {
    throw new Error('无法加载 Trade2 市集词条映射包（l10n/trade2-mapping.json.gz）。');
  }

  const byId = new Map();
  const bySkeleton = new Map();
  const affixPartsByStat = new Map();
  for (const [key, link] of Object.entries(links?.links ?? {})) for (const part of link.parts) {
    const parts = affixPartsByStat.get(part.id) ?? [];
    parts.push({ key, count: part.count, ranges: part.ranges });
    affixPartsByStat.set(part.id, parts);
  }
  const searchable = [];
  const uniqueEffects = uniqueEffectCatalog(payload.stats);
  // Share wording only, never a stat ID, domain, weight or eligibility. Include
  // the option and complete English text, and refuse conflicting translations.
  const siblingNames = new Map();
  const nameKey = row => row.id.slice(row.id.indexOf('.') + 1) + '\0' + row.en;
  for (const row of payload.stats) {
    const key = nameKey(row);
    const known = siblingNames.get(key) ?? {};
    const effect = uniqueEffects.verified.get(row.id);
    const labels = effect?.displayTexts ?? (effect?.names.en === row.en ? effect.names : row);
    for (const lang of ['tw', 'cn']) {
      const label = labels[lang];
      if (!/\p{Script=Han}/u.test(label ?? '') || label.split('#').length !== row.en.split('#').length) continue;
      if (known[lang] === undefined) known[lang] = label;
      else if (known[lang] !== label) known[lang] = null;
    }
    siblingNames.set(key, known);
  }
  let maxStatLines = 2;

  for (const raw of payload.stats) {
    const isLocal = /\(Local\)/i.test(raw.en);
    const skel = normalizeSkeleton(raw.en);
    maxStatLines = Math.max(maxStatLines, String(raw.en ?? '').split('\n').length);
    const texts = {
      en: raw.en,
      tw: raw.tw || raw.en,
      cn: raw.cn || raw.tw || raw.en,
    };
    // Only add display names for actual Trade2 options. Preserve source text
    // and the full option ID for matching, tier lookup and query compilation.
    const effect = uniqueEffects.verified.get(raw.id);
    let displayTexts = effect?.displayTexts ?? (effect && !effect.rewards && effect.names.en === raw.en ? effect.names
      : raw.id.includes('|') && raw.d === 'explicit' && /^Grants (Lesser|Moderate|Greater) .+ Affinity$/.test(raw.en)
      ? Object.fromEntries(Object.entries(texts).map(([lang, text]) => [
          lang, /(?:Lesser|Moderate|Greater) .+ Affinity\b/.test(text) ? translateAffinityLine(raw.en, lang) ?? text : text,
        ]))
      : texts);
    if (/^(?:explicit\.stat_448592698|(?:enchant|explicit|crafted|fractured)\.stat_2954116742)\|/.test(raw.id)) {
      for (const lang of ['tw', 'cn']) {
        if (!/[a-z]{3}/i.test(texts[lang])) continue;
        const localized = translateJewelOption(raw.en, lang, { rootDir: baseRoot, dataDir });
        if (localized) displayTexts = { ...displayTexts, [lang]: localized };
      }
    }
    const sibling = siblingNames.get(nameKey(raw));
    for (const lang of ['tw', 'cn']) {
      if (sibling?.[lang] && !/\p{Script=Han}/u.test(displayTexts[lang] ?? '')) {
        displayTexts = { ...displayTexts, [lang]: sibling[lang] };
      }
    }
    const preferredAliases = Array.isArray(raw.a) ? raw.a : [];
    const aliases = [...new Set([...preferredAliases, ...(links?.aliases?.[raw.id] ?? [])])];
    const entry = {
      id: raw.id,
      domain: raw.d || 'explicit',
      isLocal,
      skeleton: skel,
      texts,
      displayTexts,
      effect,
      aliases,
      popular: preferredAliases.length > 0,
      options: Array.isArray(raw.opt) ? raw.opt : null,
      searchBlob: [raw.id, texts.en, texts.tw, texts.cn,
        ...(displayTexts === texts ? [] : [displayTexts.tw, displayTexts.cn]), ...aliases].join(' ').toLowerCase(),
    };
    byId.set(entry.id, entry);
    if (skel) {
      let bucket = bySkeleton.get(skel);
      if (!bucket) {
        bucket = [];
        bySkeleton.set(skel, bucket);
      }
      bucket.push(entry);
    }
    searchable.push(entry);
  }

  const compiled = {
    source,
    uniqueEffects,
    mappingVersion: payload.mappingVersion || '1.0.0',
    fingerprint,
    gamePatch: payload.gamePatch || '1.0.0',
    updatedAt: payload.updatedAt || null,
    originSource: payload.source || null,
    statCount: searchable.length,
    realms: payload.realms,
    maxStatLines,
    affixLinks: links?.links ?? {},
    affixModsSha256: links?.sources?.mods?.sha256 ?? null,
    gemLinks: links?.gems ?? {},
    passiveLinks: links?.passives ?? {},
    affixPartsByStat,
    affixLinkCoverage: links?.coverage ?? null,
    affixLinksCreatedAt: links?.createdAt ?? null,
    byId,
    bySkeleton,
    searchable,
  };
  mappingCache.set(key, compiled);
  return compiled;
}

// Only dictionary keys are needed to localize a user-supplied listing snapshot.
export function tradeListingLabels(ctx, input) {
  const db = loadTradeMapping(ctx);
  const labels = (keys, lookup) => Object.fromEntries((Array.isArray(keys) ? keys : [])
    .slice(0, 512).filter(k => typeof k === 'string' && k.length > 0 && k.length <= 160)
    .map(k => [k, lookup(k)]).filter(([, label]) => label));
  return {
    stats: labels(input?.stats, id => db.byId.get(id)?.displayTexts),
    bases: labels(input?.bases, baseName => lookupPoE2DBItemNames(ctx.baseRoot, ctx.dataDir, { baseName }).bases),
    skills: labels(input?.skills, name => translateGemName(ctx.baseRoot, ctx.engineDir, ctx.installRoot, name, null, null, ctx.dataDir).names),
  };
}

export function getTradeMappingRevision(ctx) {
  return loadTradeMapping(ctx).fingerprint;
}

export function getUniqueEffectDirectory(ctx) {
  try {
    return loadTradeMapping(ctx).uniqueEffects;
  } catch {
    // Preserve the local descriptions when no valid market package is present.
    return uniqueEffectCatalog([]);
  }
}

export function pickDefaultLeague(leagues, fallback = 'Standard') {
  const list = Array.isArray(leagues) ? leagues.filter(l => l?.id) : [];
  if (!list.length) return fallback;
  const isPermanentOrHardcore = id => {
    const s = String(id ?? '').trim();
    if (!s) return true;
    return /^(?:standard|hardcore|hc\b|ssf\b|solo\s+self[- ]?found|標準模式|專家模式|标准模式|专家模式|永久(?:（专家）|\(专家\))?)/i.test(s)
      || /\b(?:hardcore|ruthless|ssf)\b/i.test(s)
      || /(?:專家|专家)/.test(s);
  };
  const tempSoftcore = list.find(l => !isPermanentOrHardcore(l.id));
  const standard = list.find(l => /^(?:Standard|標準模式|标准模式|永久服?)$/i.test(l.id));
  return (tempSoftcore ?? standard ?? list[0])?.id ?? fallback;
}

export async function refreshLiveLeaguesIfStale(force = false) {
  const cache = liveLeagueCache;
  const now = Date.now();
  if (cache.pending) return cache.pending;
  const refreshInterval = cache.complete ? 10 * 60_000 : 60_000;
  if (!force && now - cache.checkedAt < refreshInterval) {
    return cache.realms;
  }
  cache.checkedAt = now;
  cache.pending = Promise.all([
    ['intl', 'https://www.pathofexile.com/api/trade2/data/leagues'],
    ['tw', 'https://pathofexile.tw/api/trade2/data/leagues'],
  ].map(async ([realm, url]) => {
    try {
      const res = await smartFetch(url, { timeoutMs: 3500, retries: 0 });
      if (!res?.ok) return null;
      const parsed = JSON.parse(res.body.toString('utf8'));
      const leagues = (parsed?.result ?? [])
        .filter(l => l?.id && (!l.realm || l.realm === 'poe2'))
        .map(l => ({ id: l.id, text: l.text || l.id }));
      return leagues.length ? [realm, leagues] : null;
    } catch { return null; }
  })).then(results => {
    const received = results.filter(Boolean);
    cache.realms = { ...cache.realms, ...Object.fromEntries(received) };
    cache.complete = received.length === 2;
    return cache.realms;
  }).finally(() => { cache.pending = null; });
  return cache.pending;
}

// Trade2 gives item-granted skills their own skill.* IDs. Only a levelled
// implicit or an indexed unique is evidence for a base-specific match.
function grantedSkillIndex(ctx) {
  const db = loadTradeMapping(ctx);
  if (db.grantedSkills) return db.grantedSkills;
  const byBase = new Map(), byCategory = new Map(), byUnique = new Map();
  const byText = new Map();
  for (const entry of db.searchable) {
    if (entry.domain !== 'skill') continue;
    if (!byText.has(entry.texts.en)) byText.set(entry.texts.en, []);
    byText.get(entry.texts.en).push(entry);
  }
  function add(map, key, entry, min, max) {
    if (!key) return;
    if (!map.has(key)) map.set(key, []);
    const list = map.get(key);
    if (!list.some(x => x.id === entry.id)) list.push({ id: entry.id, domain: 'skill', texts: entry.texts, min, max });
  }
  for (const base of loadBasesIndex(ctx).bases) {
    for (const line of base.imp?.split(' / ') ?? []) {
      const grant = /^(?:\{variant:[^}]+\})?Grants Skill: Level \((\d+)-(\d+)\) (.+)$/.exec(line);
      if (!grant) continue;
      const matches = byText.get('Grants Skill: Level # ' + grant[3]) ?? [];
      // These bases grant the active skill, not the triggered unique variant.
      const activeId = { 'Voltaic Staff': 'skill.lightning_bolt', 'Acrid Wand': 'skill.corpse_cloud' }[base.name];
      const entry = matches.length === 1 ? matches[0] : matches.find(x => x.id === activeId);
      if (!entry) continue;
      add(byBase, base.name, entry, Number(grant[1]), Number(grant[2]));
      add(byCategory, base.category, entry, Number(grant[1]), Number(grant[2]));
    }
  }
  for (const item of loadUniquesIndex(ctx).uniques) {
    for (const mod of [...item.imp, ...item.exp]) {
      // Both Storm Caster variants are eligible. This index narrows the
      // choices, while the draft still requires confirmation for ties.
      for (const id of mod.candidateIds ?? [mod.statId]) {
        const entry = db.byId.get(id);
        if (entry?.domain === 'skill') add(byUnique, item.name, entry, mod.min, mod.max);
      }
    }
  }
  db.grantedSkills = { byBase, byCategory, byUnique };
  return db.grantedSkills;
}

function targetSkills(target, ctx) {
  const index = grantedSkillIndex(ctx);
  if (target.isUnique && target.uniqueName) {
    const item = loadUniquesIndex(ctx).byNameLower.get(String(target.uniqueName).toLowerCase());
    return index.byUnique.get(item?.name) ?? [];
  }
  if (target.limitBaseType && target.baseName) return index.byBase.get(target.baseName) ?? [];
  return index.byCategory.get(target.category) ?? [];
}

export async function getTradeMeta(ctx, { refreshLeagues = false } = {}) {
  const db = loadTradeMapping(ctx);
  const rules = loadTradeRules(ctx);
  const uIdx = loadUniquesIndex(ctx);
  const bIdx = loadBasesIndex(ctx);
  const liveLeagues = refreshLeagues ? await refreshLiveLeaguesIfStale(true) : liveLeagueCache.realms;
  const realmIds = [...new Set([...Object.keys(rules.realmAdapters ?? {}), ...Object.keys(db.realms ?? {})])];
  const realms = {};
  for (const id of realmIds) {
    const adapter = getRealmAdapter(rules, id, db.realms?.[id]);
    if (!adapter) continue;
    const cfg = adapter.config;
    const leagues = liveLeagues[id]?.length ? liveLeagues[id] : cfg.leagues;
    realms[id] = {
      ...cfg,
      prefillVerified: adapter.prefillVerified,
      queryMode: adapter.queryMode,
      leagues,
      defaultLeague: pickDefaultLeague(leagues, 'Standard'),
    };
  }
  return {
    schemaVersion: TRADE_FILTER_SCHEMA_VERSION,
    rulesVersion: rules.rulesVersion,
    rulesSource: rules.source,
    mappingVersion: db.mappingVersion,
    gamePatch: db.gamePatch,
    updatedAt: db.updatedAt,
    mappingSource: db.source,
    statCount: db.statCount,
    uniqueCount: uIdx.uniqueCount ?? 0,
    uniqueEffects: [...db.uniqueEffects.byOwner.values()],
    grantedSkills: {
      byBase: Object.fromEntries(grantedSkillIndex(ctx).byBase),
      byCategory: Object.fromEntries(grantedSkillIndex(ctx).byCategory),
    },
    baseCount: bIdx.baseCount ?? 0,
    dataBundle: {
      tradeRules: { version: rules.rulesVersion, source: rules.source },
      tradeMapping: { version: db.mappingVersion, source: db.source, count: db.statCount },
      tradeAffixLinks: db.affixLinkCoverage,
      uniquesIndex: { version: uIdx.indexVersion ?? null, count: uIdx.uniqueCount ?? 0 },
      basesIndex: { version: bIdx.indexVersion ?? null, count: bIdx.baseCount ?? 0 },
    },
    defaultRealm: rules.defaultRealm,
    realms,
    categories: rules.categories,
    currencies: rules.currencies,
    domainLabels: rules.domainLabels,
  };
}

export function inferTradeCategory(item) {
  const type = String(item?.type ?? '').toLowerCase();
  const slotKey = String(item?.slotKey ?? item?.slot ?? item?.primarySlot ?? '').toLowerCase();
  const slug = String(item?.affixData?.slug ?? item?.slug ?? '').toLowerCase();
  const combined = `${type} ${slotKey} ${slug}`;

  if (item?.affixData?.isJewel || /\bjewel\b/.test(combined)) return 'jewel';
  if (/\bcharms?\b/.test(combined)) return 'charm';
  if (/\bflask\b/.test(combined)) return 'flask';
  if (/\bhelmet/.test(combined)) return 'armour.helmet';
  if (/body\s*armour|body_armour|\bchest\b/.test(combined)) return 'armour.chest';
  if (/\bglove/.test(combined)) return 'armour.gloves';
  if (/\bboot/.test(combined)) return 'armour.boots';
  if (/\bbuckler/.test(combined)) return 'armour.buckler';
  if (/\bfocus|foci\b/.test(combined)) return 'armour.focus';
  if (/\bshield|\btarges?\b|_(?:shields?)\b/.test(combined)) return 'armour.shield';
  if (/\bquiver/.test(combined)) return 'armour.quiver';
  if (/\bamulet/.test(combined)) return 'accessory.amulet';
  if (/\bring\b|rings/.test(combined)) return 'accessory.ring';
  if (/\bbelt/.test(combined)) return 'accessory.belt';
  if (/\bquarterstaff|warstaff/.test(combined)) return 'weapon.warstaff';
  if (/\bstaff|staves/.test(combined)) return 'weapon.staff';
  if (/\bwand/.test(combined)) return 'weapon.wand';
  if (/\bsceptre/.test(combined)) return 'weapon.sceptre';
  if (/\bcrossbow/.test(combined)) return 'weapon.crossbow';
  if (/\bbow\b|bows/.test(combined)) return 'weapon.bow';
  if (/\bspear/.test(combined)) return 'weapon.spear';
  if (/two\s*hand\s*mace|two_hand_mace/.test(combined)) return 'weapon.twomace';
  if (/one\s*hand\s*mace|one_hand_mace|\bmace/.test(combined)) return 'weapon.onemace';
  if (/two\s*hand\s*sword|two_hand_sword/.test(combined)) return 'weapon.twosword';
  if (/one\s*hand\s*sword|one_hand_sword|\bsword/.test(combined)) return 'weapon.onesword';
  if (/two\s*hand\s*axe|two_hand_axe/.test(combined)) return 'weapon.twoaxe';
  if (/one\s*hand\s*axe|one_hand_axe|\baxe/.test(combined)) return 'weapon.oneaxe';
  if (/\bdagger/.test(combined)) return 'weapon.dagger';
  if (/\bclaw/.test(combined)) return 'weapon.claw';
  if (/\bflail/.test(combined)) return 'weapon.flail';
  if (/\btalisman/.test(combined)) return 'weapon.talisman';
  return null;
}

function preferredDomainsForAffix(affix, rules) {
  const map = rules?.affixRules?.domainPriorityByTag ?? {};
  const tags = new Set(affix?.tagKeys ?? []);
  const type = affix?.affixType ?? '';
  if (tags.has('fractured')) return map.fractured ?? ['fractured', 'explicit'];
  if (tags.has('desecrated')) return map.desecrated ?? ['desecrated', 'explicit'];
  if (tags.has('rune') || type === 'rune') return map.rune ?? ['rune', 'augment', 'enchant', 'implicit'];
  if (tags.has('enchant') || tags.has('anoint') || type === 'enchant') return map.enchant ?? ['enchant', 'implicit'];
  if (type === 'implicit' || tags.has('implicit') || tags.has('corrupted')) return map.implicit ?? ['implicit', 'explicit'];
  return map.default ?? ['explicit', 'desecrated', 'fractured', 'implicit'];
}

function isDamageRangeLine(text) {
  const s = String(text ?? '');
  return /\badds\s+[+-]?\d+(?:\.\d+)?\s+to\s+[+-]?\d+(?:\.\d+)?\b/i.test(s)
    || /[+-]?\d+(?:\.\d+)?\s+to\s+[+-]?\d+(?:\.\d+)?\s+(?:physical|fire|cold|lightning|chaos|elemental)\s+damage/i.test(s);
}

function resolveLinkedAffix(db, affix, rawLines, rules) {
  const link = db.affixLinks[affix.affixLinkKey];
  if (!link?.parts?.length || preferredDomainsForAffix(affix, rules)[0] !== link.domain) return null;
  let offset = 0;
  const rows = [];
  for (const part of link.parts) {
    const entry = db.byId.get(part.id);
    if (!entry || entry.domain !== link.domain || part.start !== offset || part.count < 1) return null;
    offset += part.count;
    if (offset > rawLines.length) return null;
    const lines = rawLines.slice(part.start, offset);
    const text = lines.join(' ');
    const rolls = tradePartRolls(part, entry.texts.en, text);
    if (!rolls || rolls.some(([min, max]) => min !== max)) return null;
    const localized = affix.linesByLang;
    const linesByLang = localized && Object.fromEntries(['en', 'tw', 'cn'].map(lang => [lang,
      localized[lang]?.length === rawLines.length ? localized[lang].slice(part.start, offset) : [entry.texts[lang]],
    ]));
    rows.push({
      affix: { ...affix, text, lines, linesByLang },
      match: {
        matchStatus: 'matched', statId: entry.id, domain: entry.domain, officialTexts: entry.texts,
        actualValues: rolls.map(([value]) => value), upperBound: part.negate, reason: null, candidates: [], matchMethod: 'affix-id',
      },
    });
  }
  return offset === rawLines.length ? rows : null;
}

function matchAffixToTradeStats(db, affix, categoryId, rules) {
  const lines = Array.isArray(affix?.lines) && affix.lines.length
    ? affix.lines
    : (affix?.text ? [affix.text] : []);
  let actualValues = Array.isArray(affix?.values) && affix.values.length
    ? affix.values
    : extractNumbers(lines);

  const joined = lines.join(' ');
  const fullSkel = normalizeSkeleton(joined);

  const domains = preferredDomainsForAffix(affix, rules);
  const localGroup = rules?.categoryById?.get(categoryId)?.localGroup ?? 'global';
  const expectLocal = localGroup === 'armour' || localGroup === 'weapon';

  const isArmourLocalText = Boolean(rules?.armourLocalRegex?.test(joined));
  const isWeaponLocalText = Boolean(rules?.weaponLocalRegex?.test(joined))
    && !Boolean(rules?.weaponExcludeRegex?.test(joined));
  const preferLocalForThisMod = (localGroup === 'armour' && isArmourLocalText)
    || (localGroup === 'weapon' && isWeaponLocalText);

  const skeletonMatches = db.bySkeleton.get(fullSkel) ?? [];
  const isMultiline = lines.length > 1 || affix.joinedTradeStat || /\r?\n/.test(joined)
    || skeletonMatches.some(entry => /\r?\n/.test(entry.texts.en));
  const exactMatches = isMultiline ? findTradeStatMatches(db, joined) : null;
  const matchedEntries = exactMatches?.map(({ entry }) => entry) ?? skeletonMatches;

  if (!matchedEntries.length) {
    // These PoB reductions use a signed Trade2 "increased" stat. Require
    // the verified hash, wording and domain before reversing the bound.
    const reduction = /^(\d+(?:\.\d+)?)% reduced (Attribute Requirements|Recovery rate|maximum Charges)$/i.exec(joined);
    if (reduction) {
      const hash = { 'attribute requirements': '3639275092', 'recovery rate': '173226756', 'maximum charges': '1366840608' }[reduction[2].toLowerCase()];
      const entry = db.byId.get(domains[0] + '.stat_' + hash);
      if (entry && entry.texts.en.toLowerCase() === ('#% increased ' + reduction[2]).toLowerCase()) {
        return { matchStatus: 'matched', statId: entry.id, domain: entry.domain, officialTexts: entry.texts,
          actualValues: [-Number(reduction[1])], upperBound: true, candidates: [], reason: null };
      }
    }
    return {
      matchStatus: 'unmatched',
      statId: null,
      domain: null,
      actualValues,
      candidates: [],
      reason: '官方 Trade2 词条库中未找到精确对应的可搜索词条 ID（可能为特殊/复合/未收录词条，可手动搜索替换或取消勾选）。',
    };
  }

  // Filter by preferred domain priority
  let domainHits = [];
  for (const dom of domains) {
    const inDom = matchedEntries.filter(e => e.domain === dom);
    if (inDom.length) {
      domainHits = inDom;
      break;
    }
  }
  if (!domainHits.length) domainHits = matchedEntries;

  // Exclude option-based stats if non-option exact match exists
  const nonOpt = domainHits.filter(e => !e.options);
  if (nonOpt.length) domainHits = nonOpt;
  if (exactMatches) actualValues = scalarTradeRolls(exactMatches.filter(({ entry }) => domainHits.includes(entry)));

  if (domainHits.length === 1) {
    const hit = domainHits[0];
    return {
      matchStatus: 'matched',
      statId: hit.id,
      domain: hit.domain,
      officialTexts: hit.texts,
      actualValues,
      upperBound: ['explicit.stat_1427421137', 'fractured.stat_1427421137'].includes(hit.id)
        && hit.texts.en === 'Enemies in your Storms have #% to all Elemental Resistances' && actualValues[0] < 0,
      candidates: [{ id: hit.id, domain: hit.domain, texts: hit.texts, isLocal: hit.isLocal }],
      reason: null,
    };
  }

  // Disambiguate Local vs Global cleanly when applicable
  const localHits = domainHits.filter(e => e.isLocal);
  const globalHits = domainHits.filter(e => !e.isLocal);
  if (localHits.length === 1 && globalHits.length === 1) {
    const picked = (expectLocal && preferLocalForThisMod) ? localHits[0] : globalHits[0];
    return {
      matchStatus: 'matched',
      statId: picked.id,
      domain: picked.domain,
      officialTexts: picked.texts,
      actualValues,
      candidates: domainHits.map(h => ({ id: h.id, domain: h.domain, texts: h.texts, isLocal: h.isLocal })),
      reason: null,
    };
  }

  // True ambiguity: let the user pick explicitly
  return {
    matchStatus: 'ambiguous',
    statId: domainHits[0].id,
    domain: domainHits[0].domain,
    officialTexts: domainHits[0].texts,
    actualValues,
    candidates: domainHits.slice(0, 6).map(h => ({ id: h.id, domain: h.domain, texts: h.texts, isLocal: h.isLocal })),
    reason: `官方市集存在 ${domainHits.length} 个同名候选词条，请确认所选具体词条项。`,
  };
}

function suggestInitialMin(actualValues, lineText = '') {
  if (!Array.isArray(actualValues) || !actualValues.length) return null;
  if (actualValues.length === 1) return actualValues[0];
  if (actualValues.length === 2 && isDamageRangeLine(lineText)) {
    return Math.round(((actualValues[0] + actualValues[1]) / 2) * 10) / 10;
  }
  return null;
}

function getMaxAffixPerSide(category, rules) {
  return getMaxAffixPerSideFromRules(category, rules);
}

function classifyTradeRowGroup(row, ladder, isUnique) {
  if (row?.domain === 'skill') return 'skill';
  const tags = new Set(row?.tagKeys ?? []);
  const domain = row?.domain || '';
  const affixType = row?.affixType || '';
  if (tags.has('rune') || affixType === 'rune' || domain === 'rune' || domain === 'augment') {
    return 'rune';
  }
  if (
    row?.group === 'implicit'
    || affixType === 'implicit'
    || affixType === 'enchant'
    || domain === 'implicit'
    || domain === 'enchant'
    || tags.has('implicit')
    || tags.has('enchant')
    || tags.has('anoint')
  ) {
    return 'implicit';
  }
  if (isUnique) {
    return 'unique';
  }
  if (row?.matchMethod === 'affix-total' && (ladder?.hasBothSides || ladder?.additionalAffixMax)) return 'other';
  if (ladder?.poolChecked && ladder?.available && (ladder.affixType === 'prefix' || ladder.affixType === 'suffix')) {
    return ladder.affixType;
  }
  if (row?.group === 'prefix' || row?.group === 'suffix') {
    return row.group;
  }
  if (affixType === 'prefix' || affixType === 'suffix') {
    return affixType;
  }
  return 'other';
}

function buildRowTierLadder(row, target, ctx = {}) {
  if (row?.domain === 'skill' || (typeof row?.statId === 'string' && row.statId.startsWith('skill.'))) {
    const options = targetSkills(target, ctx);
    const matched = options.find(skill => skill.id === row.statId);
    return {
      pool: 'skill', poolChecked: options.length > 0, available: !options.length || Boolean(matched),
      affixType: 'skill', tierCount: 0, tiers: [], slugs: [],
      minRoll: matched?.min ?? null, maxRoll: matched?.max ?? null, combinedMaxRoll: matched?.max ?? null,
    };
  }
  const uIdx = loadUniquesIndex(ctx);
  const exclusiveOwners = resolveExclusiveOwners(uIdx, row);
  const originUnique = row?.originUnique || null;

  if (target?.isUnique) {
    const uRec = target.uniqueName ? uIdx.byNameLower.get(String(target.uniqueName).toLowerCase()) : null;
    const effect = uIdx.effects?.verified.get(row.statId);
    if (effect && uRec?.name === effect.owner.en) {
      const { group, description, rewards, tags, names, inlineDescription, displayTexts } = effect;
      return {
        poolChecked: true, available: true, isUniqueRoll: true, fixed: false,
        slugs: [], affixType: 'unique', pool: 'unique', isRangeMod: false,
        minRoll: null, maxRoll: null, hybridMax: null, combinedMaxRoll: null, rangeText: null,
        tierCount: 0, tiers: [], exclusiveOwners, foreignUnique: false, foreignOwners: [],
        uniqueEffect: { group, description, rewards, tags, names, inlineDescription, displayTexts },
      };
    }
    const matchedMod = findMatchingModOnUnique(uRec, row);
    if (matchedMod) {
      const hasRange = matchedMod.min !== null && matchedMod.min !== undefined && matchedMod.max !== null && matchedMod.max !== undefined;
      return {
        poolChecked: hasRange,
        available: true,
        isUniqueRoll: true,
        fixed: Boolean(matchedMod.fixed),
        slugs: [],
        affixType: matchedMod._isImp ? 'implicit' : 'unique',
        pool: 'unique',
        isRangeMod: Boolean(matchedMod.isRange),
        minRoll: matchedMod.min ?? null,
        maxRoll: matchedMod.max ?? null,
        hybridMax: null,
        combinedMaxRoll: matchedMod.max ?? null,
        rangeText: matchedMod.range ?? null,
        tierCount: 0,
        tiers: [],
        exclusiveOwners,
        foreignUnique: false,
        foreignOwners: [],
      };
    }

    const targetEnLower = (uRec?.name || target.uniqueName || '').toLowerCase();
    const isForeignByExcl = Boolean(targetEnLower && exclusiveOwners.length > 0 && !exclusiveOwners.some(o => o.en.toLowerCase() === targetEnLower));
    const isForeignByOrigin = Boolean(originUnique && targetEnLower && originUnique.toLowerCase() !== targetEnLower);
    if (isForeignByExcl || isForeignByOrigin) {
      const owners = isForeignByExcl
        ? exclusiveOwners
        : ownerNameObjects(uIdx, [originUnique]);
      return {
        poolChecked: true,
        available: false,
        isUniqueRoll: false,
        slugs: [],
        affixType: null,
        pool: 'foreign_unique',
        isRangeMod: false,
        minRoll: null,
        maxRoll: null,
        hybridMax: null,
        combinedMaxRoll: null,
        tierCount: 0,
        tiers: [],
        exclusiveOwners,
        foreignUnique: true,
        foreignOwners: owners,
      };
    }

    return {
      poolChecked: false,
      available: true,
      isUniqueRoll: false,
      slugs: [],
      affixType: null,
      pool: 'unique',
      isRangeMod: false,
      minRoll: null,
      maxRoll: null,
      hybridMax: null,
      combinedMaxRoll: null,
      tierCount: 0,
      tiers: [],
      exclusiveOwners,
      foreignUnique: false,
      foreignOwners: [],
    };
  }

  const linked = row.statId ? loadTradeMapping(ctx) : null;
  const enText = linked?.byId.get(row.statId)?.texts.en || row?.officialTextByLang?.en || row?.textByLang?.en || '';
  const hybrid = Boolean(row.isHybridPart || row.hybridGroupId);
  if (hybrid && linked) loadHybridAffixCatalog(ctx, linked);
  const hybridKeys = hybrid ? linked?.hybridSeriesByKey.get(row.affixLinkKey) : null;
  if (hybrid && !hybridKeys) {
    // Never substitute a standalone roll for an unidentified compound part.
    return { poolChecked: false, available: true, tierCount: 0, tiers: [], slugs: [] };
  }
  // Fracturing or revealing an ordinary modifier changes its search domain,
  // but the rolls still come from the verified original modifier.
  const sourceLink = hybridKeys && linked.affixLinks[row.affixLinkKey];
  const sourcePart = sourceLink?.parts.find(part => part.id === row.statId
    || (sourceLink.domain === 'explicit' && ['fractured', 'desecrated'].includes(row.domain)
      && part.id === row.statId.replace(/^[^.]+\./, 'explicit.')));
  const ladder = lookupStatTierLadder(
    { rootDir: ctx.baseRoot, dataDir: ctx.dataDir, installRoot: ctx.installRoot },
    {
      slug: target?.slug || null,
      baseName: target?.baseName || null,
      limitBaseType: Boolean(target?.limitBaseType),
      lockPoolSlug: Boolean(target?.lockPoolSlug),
      category: target?.category || null,
      enText,
      domain: row?.domain || 'explicit',
      revealedNormal: row?.domain === 'desecrated' && row.origin?.kind === 'desecrated'
        && linked?.affixLinks?.[row.affixLinkKey]?.domain === 'explicit',
      affixType: ['affix-id', 'affix-side'].includes(row.matchMethod) ? row.affixType : null,
      hybridKeys,
      includeStackableKeys: Boolean(row.includeStackableKeys),
      linkedParts: linked?.affixPartsByStat.get(sourcePart?.id ?? row.statId),
      knownAffixes: linked?.affixLinks,
    },
  );

  // If this stat is exclusive to specific Uniques (not in normal/crafting pools), mark foreignUnique for dimming!
  if (exclusiveOwners.length > 0 && (!ladder.poolChecked || !ladder.available)) {
    return {
      ...ladder,
      poolChecked: true,
      available: false,
      exclusiveOwners,
      foreignUnique: true,
      foreignOwners: exclusiveOwners,
    };
  }
  return {
    ...ladder,
    exclusiveOwners,
    foreignUnique: false,
    foreignOwners: [],
  };
}

export function evaluateTradeStats(spec, ctx = {}) {
  const isUnique = Boolean(spec?.isUnique || spec?.rarity === 'unique');
  const uniqueName = isUnique ? (spec?.uniqueName || null) : null;
  const category = spec?.category || null;
  const baseName = spec?.baseName || null;
  const limitBaseType = Boolean(spec?.limitBaseType);
  const lockPoolSlug = Boolean(spec?.lockPoolSlug);
  const slug = spec?.slug || spec?.source?.slug || null;
  const autoDisableForeign = spec?.autoDisableForeign !== false;
  const target = { isUnique, uniqueName, category, baseName, limitBaseType, lockPoolSlug, slug };
  const poolSlugs = isUnique
    ? []
    : resolveSlugsForTradeTarget(
        { rootDir: ctx.baseRoot, dataDir: ctx.dataDir, installRoot: ctx.installRoot },
        { slug, baseName, limitBaseType, lockPoolSlug, category },
      );

  const rows = Array.isArray(spec?.stats) ? spec.stats : [];
  const stats = rows.map(row => {
    const tierLadder = buildRowTierLadder(row, target, ctx);
    const group = classifyTradeRowGroup(row, tierLadder, isUnique);
    const enabled = row.enabled !== false && !(autoDisableForeign && tierLadder.foreignUnique);
    return {
      ...row,
      enabled,
      group,
      tierLadder,
    };
  });

  const rules = loadTradeRules(ctx);
  return {
    poolSlugs,
    maxAffixPerSide: getMaxAffixPerSide(category, rules),
    stats,
  };
}

export function listTradeUniques(ctx) {
  return loadUniquesIndex(ctx).uniques;
}

export function searchTradeUniques(ctx, { query = '', category = null, limit = 20 } = {}) {
  const uIdx = loadUniquesIndex(ctx);
  const raw = String(query ?? '').trim().toLowerCase();
  const cap = Math.min(Math.max(Number(limit) || 20, 1), 60);

  if (!raw) {
    const list = category
      ? uIdx.uniques.filter(u => u.category === category)
      : uIdx.uniques;
    return {
      total: list.length,
      items: list.slice(0, cap).map(u => ({
        name: u.name,
        names: u.names,
        baseName: u.baseName,
        bases: u.bases,
        category: u.category,
        modCount: u.imp.length + u.exp.length,
        effectCount: u.effectGroups.reduce((n, g) => n + g.count, 0),
      })),
    };
  }

  const tokens = foldSearchText(raw).split(' ').filter(Boolean);
  const scored = [];
  for (const u of uIdx.uniques) {
    u.foldedSearchBlob ??= foldSearchText(u.searchBlob);
    if (!tokens.every(tok => u.foldedSearchBlob.includes(tok))) continue;
    let score = 0;
    if (u.name.toLowerCase() === raw || u.names.tw.toLowerCase() === raw || u.names.cn.toLowerCase() === raw) score += 120;
    else if (u.name.toLowerCase().startsWith(raw) || u.names.tw.toLowerCase().startsWith(raw) || u.names.cn.toLowerCase().startsWith(raw)) score += 70;
    else score += 30;
    if (category && u.category === category) score += 20;
    scored.push({ u, score });
  }
  scored.sort((a, b) => b.score - a.score || a.u.name.localeCompare(b.u.name));
  return {
    total: scored.length,
    items: scored.slice(0, cap).map(({ u }) => ({
      name: u.name,
      names: u.names,
      baseName: u.baseName,
      bases: u.bases,
      category: u.category,
      modCount: u.imp.length + u.exp.length,
      effectCount: u.effectGroups.reduce((n, g) => n + g.count, 0),
    })),
  };
}

export function getTradeUniqueTemplate(ctx, { name = '' } = {}) {
  const db = loadTradeMapping(ctx);
  const uIdx = loadUniquesIndex(ctx);
  const rec = uIdx.byNameLower.get(String(name ?? '').trim().toLowerCase());
  if (!rec) return null;

  const target = {
    isUnique: true,
    uniqueName: rec.name,
    category: rec.category,
    baseName: rec.baseName,
    limitBaseType: true,
    slug: null,
  };

  const makeModRow = (m, isImp, idx) => {
    const candidates = (m.candidateIds ?? (m.statId ? [m.statId] : [])).map(id => db.byId.get(id)).filter(Boolean);
    const entry = candidates[0];
    const ambiguous = candidates.length > 1;
    const jewel = !entry && rec.category === 'jewel'
      ? jewelTemplateLabels(ctx, rec.name, m.en, isImp ? 'implicit' : 'explicit') : null;
    const textByLang = {
      en: m.en,
      tw: entry?.displayTexts?.tw || m.tw || jewel?.tw || m.en,
      cn: entry?.displayTexts?.cn || m.cn || jewel?.cn || m.tw || m.en,
    };
    const baseRow = {
      rowId: `uniq_${isImp ? 'imp' : 'exp'}_${idx + 1}_${rec.name.replace(/[^a-z0-9]/gi, '').slice(0, 8)}`,
      enabled: false,
      group: entry?.domain === 'skill' ? 'skill' : isImp ? 'implicit' : 'unique',
      affixType: isImp ? 'implicit' : 'unique',
      originUnique: rec.name,
      defaultOnUnique: true,
      tagKeys: isImp ? ['implicit'] : [],
      tier: null,
      tierCount: null,
      tierLabel: null,
      rangeText: m.range ?? null,
      modId: null,
      statId: entry ? entry.id : null,
      domain: entry ? entry.domain : (isImp ? 'implicit' : 'explicit'),
      matchStatus: ambiguous ? 'ambiguous' : (entry ? 'matched' : 'unmatched'),
      reason: ambiguous ? '此完整词条对应多个同名官方筛选项，请确认后再搜索。'
        : (entry ? null : '此暗金默认词条暂未对应单一官方 Trade2 数值词条（按暗金名搜索时会自动包含）。'),
      candidates: candidates.map(({ id, domain, texts, isLocal }) => ({ id, domain, texts, isLocal })),
      actualValues: [],
      min: null,
      max: null,
      textByLang,
      officialTextByLang: entry?.texts ?? null,
    };
    const tierLadder = buildRowTierLadder(baseRow, target, ctx);
    return { ...baseRow, tierLadder };
  };

  const stats = [
    ...rec.imp.map((m, i) => makeModRow(m, true, i)),
    ...rec.exp.map((m, i) => makeModRow(m, false, i)),
  ];

  return {
    name: rec.name,
    poe2dbId: rec.poe2dbId,
    effectGroups: rec.effectGroups,
    names: rec.names,
    baseName: rec.baseName,
    bases: rec.bases,
    category: rec.category,
    stats,
  };
}

// Migrate only the reviewed unique + former base pair on the search copy.
function migratedUnique(ctx, name, base) {
  if (!name || !base) return null;
  const rec = loadUniquesIndex(ctx).byNameLower.get(String(name).trim().toLowerCase());
  return rec?.previousBase === base && rec.baseName !== base ? rec : null;
}

export function buildTradeDraftFromItem(item, {
  side = 'current',
  slotKey = null,
  realm = 'intl',
  league = null,
  relaxPct = 100,
  ctx = {},
} = {}) {
  if (item?.importInfo && item.importInfo.identity !== 'matched') throw Object.assign(new Error('请先核对游戏装备底材和类别'), { status: 422 });
  const db = loadTradeMapping(ctx);
  const rules = loadTradeRules(ctx);
  const realmAdapter = getRealmAdapter(rules, realm, db.realms?.[realm]) || getRealmAdapter(rules, rules.defaultRealm, db.realms?.intl);
  const realmCfg = realmAdapter.config;
  const knownLeagues = liveLeagueCache.realms[realmCfg.id]?.length ? liveLeagueCache.realms[realmCfg.id] : realmCfg.leagues;
  const resolvedLeague = league || pickDefaultLeague(knownLeagues, 'Standard');
  const isUnique = item?.rarity === 'UNIQUE' || Boolean(item?.affixData?.isUnique);
  const title = isUnique ? (item?.title || item?.name || null) : null;
  const originalBase = item?.baseName ? stripBaseNamePrefix(item.baseName, rules) : null;
  const migrated = migratedUnique(ctx, title, originalBase);
  const category = migrated?.category ?? inferTradeCategory(item);
  const uniqueName = migrated?.name ?? title;
  const baseName = migrated?.baseName ?? originalBase;
  const slug = item?.affixData?.slug ?? item?.slug ?? null;
  const limitBaseType = isUnique || Boolean(baseName);
  const groups = item?.affixData?.groups ?? item?.affixes ?? {};

  const affixes = [
    ...(migrated ? [] : groups.implicits ?? []).map(a => ({ ...a, _group: 'implicit' })),
    ...(groups.prefixes ?? []).map(a => ({ ...a, _group: 'prefix' })),
    ...(groups.suffixes ?? []).map(a => ({ ...a, _group: 'suffix' })),
    ...(groups.others ?? []).map(a => ({ ...a, _group: isUnique ? 'unique' : 'other' })),
  ].filter(isEffectiveAffix);
  const orderedAffixes = mergeTradeStatRows(
    affixes,
    db,
    affix => affix.lines?.join(' ') || affix.text || '',
    (parts, text) => {
      const first = parts[0];
      if (parts.some(a => a.clipboard?.raw && a.clipboard.start !== first.clipboard?.start)) return null;
      if (parts.some(affix => db.affixLinks[affix.affixLinkKey])) return null;
      const modIds = new Set(parts.map(a => a.modId).filter(Boolean));
      if (modIds.size > 1 || parts.some(a => first._group !== a._group || first.affixType !== a.affixType
        || (first.tagKeys ?? []).join('|') !== (a.tagKeys ?? []).join('|'))) return null;
      const allMatches = findTradeStatMatches(db, text);
      const domains = preferredDomainsForAffix(first, rules);
      const domain = domains.find(value => allMatches.some(({ entry }) => entry.domain === value));
      if (!domain) return null;
      const matches = allMatches.filter(({ entry }) => entry.domain === domain);
      const entry = matches[0].entry;
      const values = scalarTradeRolls(matches);
      const localized = s => {
        let index = 0;
        return s.replace(/\s*\r?\n\s*/g, ' ').replace(/#/g, () => String(values[index++] ?? '#'));
      };
      return {
        ...first,
        text,
        lines: [text],
        joinedTradeStat: true,
        linesByLang: {
          en: [text],
          tw: [localized(entry.texts.tw)],
          cn: [localized(entry.texts.cn)],
        },
      };
    },
  );

  const ratio = Number.isFinite(Number(relaxPct)) && Number(relaxPct) > 0 ? Number(relaxPct) / 100 : 1;
  const target = { isUnique, uniqueName, category, baseName, limitBaseType, slug };
  const poolSlugs = isUnique
    ? []
    : resolveSlugsForTradeTarget(
        { rootDir: ctx.baseRoot, dataDir: ctx.dataDir, installRoot: ctx.installRoot },
        { slug, baseName, limitBaseType, category },
      );

  const buildDraftRow = (affix, matched, rowId, { isHybridPart = false, hybridGroupId = null } = {}) => {
    const lineText = (Array.isArray(affix.lines) && affix.lines.length ? affix.lines.join(' ') : (affix.text || ''));
    if (matched.domain === 'skill' && matched.matchStatus === 'ambiguous') {
      const ids = new Set(targetSkills(target, ctx).map(skill => skill.id));
      const candidates = matched.candidates.filter(c => ids.has(c.id));
      if (candidates.length === 1) matched = { ...matched, matchStatus: 'matched', reason: null,
        statId: candidates[0].id, officialTexts: candidates[0].texts, candidates };
    }
    if (affix.unresolvedRoll) matched = { ...matched, actualValues: [], reason: '只有词缀范围，未提供实际数值，请手动确认筛选条件。' };
    const multiNonRange = matched.actualValues.length > 1 && !isDamageRangeLine(lineText);
    const rawMin = suggestInitialMin(matched.actualValues, lineText);
    const isRune = (affix.tagKeys ?? []).includes('rune') || affix.affixType === 'rune';
    // When a single line has multiple non-range numbers and Trade2 numeric semantics cannot be inferred, prompt user explicitly instead of guessing
    let matchStatus = matched.matchStatus;
    let reason = matched.reason;
    if (matchStatus === 'matched' && multiNonRange) {
      reason = '该词条包含多个数值，官方市集单一数值筛选语义需由玩家确认后手动填写下限。';
    }
    const enabled = !affix.unresolvedRoll && !isUnique && matchStatus === 'matched' && !isRune && !multiNonRange;
    const displayByLang = affix.linesByLang
      ? {
          tw: (affix.linesByLang.tw ?? []).filter(Boolean).join(' / '),
          cn: (affix.linesByLang.cn ?? []).filter(Boolean).join(' / '),
          en: (affix.linesByLang.en ?? []).filter(Boolean).join(' / '),
        }
      : {
          tw: matched.officialTexts?.tw || affix.text || '',
          cn: matched.officialTexts?.cn || affix.text || '',
          en: matched.officialTexts?.en || affix.text || '',
        };

    const baseRow = {
      rowId,
      enabled,
      group: affix._group,
      affixType: affix.affixType ?? affix._group,
      isHybridPart: isHybridPart || undefined,
      hybridGroupId: hybridGroupId || undefined,
      upperBound: Boolean(matched.upperBound) || undefined,
      originUnique: isUnique ? uniqueName : null,
      defaultOnUnique: isUnique && !db.uniqueEffects.verified.has(matched.statId),
      tagKeys: Array.isArray(affix.tagKeys) ? affix.tagKeys : [],
      origin: affix.origin ?? null,
      tier: affix.tier ?? null,
      tierCount: affix.tierCount ?? null,
      tierLabel: affix.tierNote || affix.tierLabel || (affix.tier ? `T${affix.tier}` : null),
      rangeText: isHybridPart ? null : (affix.rangeText ?? null),
      modId: affix.modId ?? null,
      affixLinkKey: affix.affixLinkKey ?? null,
      matchMethod: matched.matchMethod ?? (['prefix', 'suffix'].includes(affix.affixType) ? 'affix-side' : null),
      statId: matched.statId,
      domain: matched.domain,
      matchStatus,
      reason,
      candidates: matched.candidates,
      actualValues: matched.actualValues,
      min: null,
      max: null,
      weight: 1,
      groupRole: 'main',
      textByLang: db.uniqueEffects.verified.has(matched.statId) ? db.byId.get(matched.statId).displayTexts : displayByLang,
      officialTextByLang: matched.officialTexts ?? null,
    };
    const tierLadder = buildRowTierLadder(baseRow, target, ctx);
    const group = classifyTradeRowGroup(baseRow, tierLadder, isUnique);
    // The original item's two rolls and an advanced copy's explicit tier
    // provide more information than the editable Trade2 average.
    if (!isUnique && !isHybridPart && tierLadder.isRangeMod && !multiNonRange
      && matched.actualValues.length === 2 && !affix.tierNote) {
      const candidates = tierLadder.tiers.filter(t => t.rollRanges?.every(([lo, hi], i) =>
        lo <= matched.actualValues[i] && matched.actualValues[i] <= hi));
      const copied = candidates.find(t => t.tier === affix.clipboard?.tier);
      const possible = copied ? [copied] : candidates;
      if (possible.length) {
        baseRow.tier = possible.length === 1 ? possible[0].tier : null;
        baseRow.tierLabel = possible.map(t => 'T' + t.tier).join(' / ');
        baseRow.rangeText = possible.length === 1 ? possible[0].rangeText : null;
      }
    }
    const isFixedRoll = Boolean(
      rawMin != null
      && tierLadder?.poolChecked && tierLadder?.available
      && Number.isFinite(tierLadder.minRoll)
      && tierLadder.minRoll === tierLadder.maxRoll
      && rawMin === tierLadder.minRoll,
    );
    const shouldRelax = rawMin != null && ratio !== 1 && matched.domain !== 'skill' && !isFixedRoll;
    const min = matched.upperBound
      ? null
      : (shouldRelax ? (rawMin < 0 ? Math.floor(rawMin / ratio) : Math.floor(rawMin * ratio)) : rawMin);
    const max = matched.upperBound && rawMin != null
      ? (shouldRelax ? (rawMin < 0 ? Math.ceil(rawMin * ratio) : Math.ceil(rawMin / ratio)) : rawMin)
      : null;
    return { ...baseRow, min, max, group, tierLadder };
  };

  const stats = [];
  let rowSeq = 1;
  for (const [idx, affix] of orderedAffixes.entries()) {
    const rawLines = Array.isArray(affix?.lines) && affix.lines.length
      ? affix.lines
      : (affix?.text ? [affix.text] : []);
    const linked = resolveLinkedAffix(db, affix, rawLines, rules);
    if (linked) {
      const hybridGroupId = linked.length > 1 ? `hyb_${idx + 1}` : null;
      for (const row of linked) {
        stats.push(buildDraftRow(row.affix, row.match, `mod_${rowSeq++}`, { isHybridPart: Boolean(hybridGroupId), hybridGroupId }));
      }
      continue;
    }
    const fullMatch = matchAffixToTradeStats(db, affix, category, rules);

    if (rawLines.length > 1 && fullMatch.matchStatus === 'unmatched') {
      // Hybrid multi-line affix: split cleanly per line so each line retains its own exact value and Trade2 stat ID!
      const hybridGroupId = `hyb_${idx + 1}`;
      for (let k = 0; k < rawLines.length; k++) {
        const lineEn = rawLines[k];
        const perLineValues = extractNumbers([lineEn]);
        const subAffix = {
          ...affix,
          text: lineEn,
          lines: [lineEn],
          values: perLineValues,
          linesByLang: affix.linesByLang
            ? {
                tw: [affix.linesByLang.tw?.[k] || lineEn],
                cn: [affix.linesByLang.cn?.[k] || affix.linesByLang.tw?.[k] || lineEn],
                en: [affix.linesByLang.en?.[k] || lineEn],
              }
            : null,
        };
        const subMatch = matchAffixToTradeStats(db, subAffix, category, rules);
        stats.push(buildDraftRow(subAffix, subMatch, `mod_${rowSeq++}`, { isHybridPart: true, hybridGroupId }));
      }
    } else {
      stats.push(buildDraftRow(affix, fullMatch, `mod_${rowSeq++}`));
    }
  }

  return {
    schemaVersion: TRADE_FILTER_SCHEMA_VERSION,
    mappingVersion: db.mappingVersion,
    source: {
      side,
      slotKey: slotKey || item?.slotKey || item?.primarySlot || null,
      itemId: item?.id ?? null,
      slug,
      rarity: item?.rarity ?? null,
      itemLevel: item?.affixData?.itemLevel ?? item?.itemLevel ?? null,
      corrupted: Boolean(item?.corrupted),
      names: item?.names ?? { en: item?.title || item?.name || '', tw: item?.title || item?.name || '', cn: item?.title || item?.name || '' },
      bases: migrated?.bases ?? item?.bases ?? { en: baseName || '', tw: baseName || '', cn: baseName || '' },
    },
    realm: realmCfg.id,
    league: resolvedLeague,
    category,
    poolSlugs,
    maxAffixPerSide: getMaxAffixPerSide(category, rules),
    isUnique,
    uniqueName,
    baseName,
    limitBaseType,
    minIlvl: null,
    corrupted: 'any',
    priceMax: null,
    currency: '',
    statusOption: 'securable',
    statGroupType: 'and',
    countMin: null,
    countMax: null,
    weightMin: null,
    weightMax: null,
    sort: 'price_asc',
    stats,
  };
}

export function buildTradeDraftFromGem(gem, {
  side = 'current',
  realm = 'intl',
  league = null,
  ctx = {},
} = {}) {
  if (
    !gem || typeof gem !== 'object'
    || gem.tradeable === false
    || gem.fromItem
    || gem.fromNode
    || /SkillGem(?:Ascendancy|PlayerDefault|Innate)/i.test(gem.gemId ?? '')
    || (!gem.gemId && Boolean(gem.skillId))
  ) {
    throw new Error('装备或升华授予的自带技能不可在市集交易，无法生成宝石筛选草稿。');
  }
  const db = loadTradeMapping(ctx);
  const rules = loadTradeRules(ctx);
  const catalog = loadGemCatalog(ctx);
  const realmAdapter = getRealmAdapter(rules, realm, db.realms?.[realm]) || getRealmAdapter(rules, rules.defaultRealm, db.realms?.intl);
  const realmCfg = realmAdapter.config;
  const knownLeagues = liveLeagueCache.realms[realmCfg.id]?.length ? liveLeagueCache.realms[realmCfg.id] : realmCfg.leagues;
  const resolvedLeague = league || pickDefaultLeague(knownLeagues, 'Standard');

  const rawCandidates = [gem?.names?.en, gem?.nameSpec, gem?.name]
    .map(s => String(s ?? '').trim())
    .filter(Boolean);
  const rawEn = rawCandidates[0] || '';
  const byIdHit = gem?.gemId ? catalog.byGemId.get(gem.gemId) : null;
  const byNameHit = rawCandidates
    .map(c => catalog.byName.get(c.toLowerCase()) || catalog.byName.get(foldAccentKey(c)))
    .find(Boolean) || null;
  const hit = byIdHit || byNameHit || null;
  if (isAscendancySkill(gem, hit)) throw new Error('升华授予的自带技能不可在市集交易，无法生成宝石筛选草稿。');
  // Preserve official Trade2/PoE2DB canonical spelling (e.g. accented "Oisín's Oath") and never overwrite a valid tradeable name with an ASCII engine alias.
  const gemName = (byNameHit && (!byIdHit || foldAccentKey(byNameHit.name) === foldAccentKey(byIdHit.name)))
    ? byNameHit.name
    : (hit?.name || rawEn || null);
  const isSupport = Boolean(gem?.support) || hit?.tradeCategory === 'gem.supportgem';
  const category = hit?.tradeCategory || (isSupport ? 'gem.supportgem' : 'gem.activegem');
  const levelNum = Number(gem?.level);
  const qualityNum = Number(gem?.quality);
  const gemLevelMin = (!isSupport && Number.isFinite(levelNum) && levelNum > 1) ? Math.floor(levelNum) : null;
  const gemQualityMin = (Number.isFinite(qualityNum) && qualityNum > 0) ? Math.floor(qualityNum) : null;
  const names = {
    en: gemName || '',
    tw: gem?.names?.tw || hit?.names?.tw || gemName || '',
    cn: gem?.names?.cn || hit?.names?.cn || gem?.nameZh || gemName || '',
  };

  return {
    schemaVersion: TRADE_FILTER_SCHEMA_VERSION,
    mappingVersion: db.mappingVersion,
    source: {
      side,
      slotKey: isSupport ? 'support-gem' : 'active-gem',
      itemId: gem?.gemId || gemName || null,
      slug: hit?.slug || null,
      rarity: 'GEM',
      itemLevel: null,
      corrupted: Boolean(gem?.corrupted),
      names,
      bases: {},
    },
    realm: realmCfg.id,
    league: resolvedLeague,
    category,
    poolSlugs: [],
    maxAffixPerSide: 0,
    isUnique: false,
    uniqueName: null,
    isGem: true,
    gemName,
    gemLevelMin,
    gemLevelMax: null,
    gemQualityMin,
    gemQualityMax: null,
    gemSocketsMin: null,
    baseName: null,
    limitBaseType: false,
    minIlvl: null,
    corrupted: 'any',
    priceMax: null,
    currency: '',
    statusOption: 'securable',
    statGroupType: 'and',
    countMin: null,
    countMax: null,
    weightMin: null,
    weightMax: null,
    sort: 'price_asc',
    stats: [],
  };
}

export function buildTradeDraftFromPassive(node, {
  mode = 'auto',
  side = 'current',
  realm = 'intl',
  league = null,
  ctx = {},
} = {}) {
  const db = loadTradeMapping(ctx);
  const rules = loadTradeRules(ctx);
  const realmAdapter = getRealmAdapter(rules, realm, db.realms?.[realm]) || getRealmAdapter(rules, rules.defaultRealm, db.realms?.intl);
  const realmCfg = realmAdapter.config;
  const knownLeagues = liveLeagueCache.realms[realmCfg.id]?.length ? liveLeagueCache.realms[realmCfg.id] : realmCfg.leagues;
  const resolvedLeague = league || pickDefaultLeague(knownLeagues, 'Standard');

  const nodeId = Number(node?.id);
  const hasValidNodeId = Number.isSafeInteger(nodeId) && nodeId > 0;
  if (node?.overrideRenamed === true || node?.isRenamedOverride === true) {
    throw new Error('该天赋已被宝珠改写，无法按原天赋在市集检索。');
  }
  const verifiedLinks = getVerifiedFourDomainLinks({ baseRoot: ctx.baseRoot, dataDir: ctx.dataDir,
    treeVersion: node?.treeVersion || node?.version || '0_5' });
  const verified = hasValidNodeId ? (verifiedLinks?.passives?.[String(nodeId)] ?? null) : null;
  if (verified?.name) {
    const candidateEn = node?.rawName || node?.names?.en
      || (typeof node?.name === 'string' && node.name.trim() && !/[\u4e00-\u9fff]/.test(node.name) ? node.name : null);
    if (candidateEn && foldAccentKey(candidateEn) !== foldAccentKey(verified.name)) {
      throw new Error('该天赋名称与官方原节点不一致（可能已被宝珠改写），已阻止按原节点生成市集搜索。');
    }
    if (!candidateEn && typeof node?.name === 'string' && node.name.trim()) {
      const zhName = node.name.trim();
      const knownTexts = (verified.tradeOptionIds ?? [])
        .map(id => db.byId.get(id)?.texts)
        .filter(Boolean)
        .flatMap(t => [t.tw, t.cn].filter(Boolean));
      if (knownTexts.length && !knownTexts.some(text => text.includes(zhName))) {
        throw new Error('该天赋名称与官方原节点不一致（可能已被宝珠改写），已阻止按原节点生成市集搜索。');
      }
    }
  }
  const belongsToThisNode = (id) => {
    if (typeof id !== 'string') return false;
    const direct = id.match(/^(?:enchant|explicit|fractured|crafted)\.stat_(?:2954116742|2422708892)\|(\d+)$/);
    if (direct) {
      if (!hasValidNodeId) return false;
      if (direct[1] === String(nodeId)) return true;
      // Only a reviewed old-tree migration may point at a different current Trade2 node.
      const migration = verifiedLinks?.reviewedPassives?.[nodeId];
      const optionName = db.byId.get(id)?.texts.en?.replace(/^Allocates\s+/i, '');
      return Boolean(migration && migration.name === verified?.name && migration.tradeOptionIds.includes(id)
        && optionName && foldAccentKey(optionName) === foldAccentKey(verified.name));
    }
    if (id.startsWith('explicit.stat_3831171903|')) {
      const targetName = verified?.name || node?.name;
      const entry = db.byId.get(id);
      return Boolean(targetName && entry && foldAccentKey(entry.texts.en) === foldAccentKey(targetName));
    }
    return false;
  };
  const verifiedIds = Array.isArray(verified?.tradeOptionIds) ? verified.tradeOptionIds.filter(belongsToThisNode) : [];
  if (!verifiedIds.length) {
    throw new Error('该天赋节点当前没有已核验的官方市集涂油/珠宝检索项，请先更新或重建关联词库。');
  }
  const optionIds = verifiedIds;

  const enchantAnoint = optionIds.find(id => id.startsWith('enchant.stat_2954116742|'));
  const explicitAnoint = optionIds.find(id => id.startsWith('explicit.stat_2954116742|'));
  const fracturedAnoint = optionIds.find(id => id.startsWith('fractured.stat_2954116742|'));
  const craftedAnoint = optionIds.find(id => id.startsWith('crafted.stat_2954116742|'));
  const fromNothingId = optionIds.find(id => id.startsWith('explicit.stat_2422708892|'));
  const keystoneGrantId = optionIds.find(id => id.startsWith('explicit.stat_3831171903|'));

  let resolvedMode = mode;
  if (resolvedMode === 'auto') {
    if (fromNothingId) resolvedMode = 'from_nothing';
    else if (enchantAnoint) resolvedMode = 'anoint';
    else if (explicitAnoint) resolvedMode = 'megalomaniac';
    else if (keystoneGrantId) resolvedMode = 'keystone_item';
    else if (fracturedAnoint) resolvedMode = 'fractured';
    else if (craftedAnoint) resolvedMode = 'crafted';
  }

  let statId = null;
  let category = 'accessory.amulet';
  let isUnique = false;
  let uniqueName = null;
  let baseName = null;
  if (resolvedMode === 'anoint' && enchantAnoint) {
    statId = enchantAnoint;
    category = 'accessory.amulet';
  } else if (resolvedMode === 'megalomaniac' && explicitAnoint) {
    statId = explicitAnoint;
    category = 'jewel';
    isUnique = true;
    uniqueName = 'Megalomaniac';
    baseName = 'Diamond';
  } else if (resolvedMode === 'from_nothing' && fromNothingId) {
    statId = fromNothingId;
    category = 'jewel';
    isUnique = true;
    uniqueName = 'From Nothing';
    baseName = 'Diamond';
  } else if (resolvedMode === 'keystone_item' && keystoneGrantId) {
    statId = keystoneGrantId;
    category = '';
  } else if (resolvedMode === 'fractured' && fracturedAnoint) {
    statId = fracturedAnoint;
    category = '';
  } else if (resolvedMode === 'crafted' && craftedAnoint) {
    statId = craftedAnoint;
    category = '';
  }

  if (!statId) {
    throw new Error('该天赋节点没有对应的官方市集涂油/珠宝检索项。');
  }
  const entry = db.byId.get(statId);
  if (!entry) {
    throw new Error(`市集词库中未找到天赋选项词条：${statId}`);
  }

  const nodeName = node?.name || verified?.name || entry.texts.en;
  const names = {
    en: isUnique ? uniqueName : `${nodeName} (${resolvedMode === 'anoint' ? 'Anoint Amulet' : 'Passive'})`,
    tw: isUnique ? (resolvedMode === 'from_nothing' ? '無中生有' : '妄想症')
      : ({ anoint: '塗油項鍊', fractured: '破裂天賦', crafted: '工藝天賦', keystone_item: '核心天賦' })[resolvedMode] + ' · ' + (node?.names?.tw || nodeName),
    cn: isUnique ? (resolvedMode === 'from_nothing' ? '无中生有' : '妄想症')
      : ({ anoint: '涂油项链', fractured: '破裂天赋', crafted: '工艺天赋', keystone_item: '核心天赋' })[resolvedMode] + ' · ' + (node?.names?.cn || nodeName),
  };

  return {
    schemaVersion: TRADE_FILTER_SCHEMA_VERSION,
    mappingVersion: db.mappingVersion,
    source: {
      side,
      slotKey: `passive-${resolvedMode}`,
      treeVersion: verifiedLinks.sources.treeVersion,
      itemId: Number.isFinite(nodeId) ? `node:${nodeId}` : statId,
      slug: node?.poe2dbSlug || verified?.poe2dbSlug || null,
      rarity: isUnique ? 'UNIQUE' : 'RARE',
      itemLevel: null,
      corrupted: false,
      names,
      bases: baseName ? { en: baseName, tw: baseName, cn: baseName } : {},
    },
    realm: realmCfg.id,
    league: resolvedLeague,
    category,
    poolSlugs: [],
    maxAffixPerSide: isUnique ? 0 : 3,
    isUnique,
    uniqueName,
    isGem: false,
    gemName: null,
    baseName,
    limitBaseType: false,
    minIlvl: null,
    corrupted: 'any',
    priceMax: null,
    currency: '',
    statusOption: 'securable',
    statGroupType: 'and',
    countMin: null,
    countMax: null,
    weightMin: null,
    weightMax: null,
    sort: 'price_asc',
    stats: [{
      rowId: `passive_${nodeId || 'opt'}_${resolvedMode}`,
      enabled: true,
      matchStatus: 'matched',
      matchMethod: 'passive-option-id',
      statId: entry.id,
      domain: entry.domain,
      group: entry.domain === 'enchant' ? 'enchant' : 'unique',
      groupRole: 'main',
      isFixedOption: !entry.texts.en.includes('#'),
      textByLang: entry.texts,
      officialTextByLang: entry.texts,
      min: null,
      max: null,
      weight: null,
      originalValue: null,
      candidates: [],
      ambiguityConfirmed: true,
    }],
  };
}

const GRANTED_SKILL_TERMS = new Set([
  '自带技能', '自带技能等级', '附带技能', '附带技能等级', '装备自带技能', '装备自带技能等级',
  '装备附带技能', '装备附带技能等级', '赋予技能', '赋予技能等级', 'granted', 'skills',
]);
const STAT_CATEGORIES = [
  { id: 'added_damage', labels: { cn: '点伤', tw: '點傷', en: 'Added damage' }, pattern: /\b(?:adds? .+? damage|added .+? damage)\b/i },
  { id: 'speed', labels: { cn: '速度', tw: '速度', en: 'Speed' }, pattern: /\b(?:speed|action time|cooldown recovery|reload time)\b/i },
  { id: 'level', labels: { cn: '技能等级', tw: '技能等級', en: 'Skill levels' }, pattern: /\b(?:level of .*(?:skills?|gems?)|(?:skills?|gems?) (?:have |has )?.*level)\b/i },
  { id: 'granted_skill', labels: { cn: '装备自带技能', tw: '裝備自帶技能', en: 'Granted skills' } },
  { id: 'damage', labels: { cn: '伤害', tw: '傷害', en: 'Damage' }, pattern: /\b(?:damage|penetrat|exposure|impale)\w*\b/i },
  { id: 'defence', labels: { cn: '防御', tw: '防禦', en: 'Defence' }, pattern: /\b(?:armour|armor|evasion|energy shield|ward|block|defen[cs]e|damage (?:taken|reduction)|avoid|suppress|stun threshold)\w*\b/i },
  { id: 'resistance', labels: { cn: '抗性', tw: '抗性', en: 'Resistances' }, pattern: /\bresistan\w*\b/i },
  { id: 'resources', labels: { cn: '生命／魔力／回复', tw: '生命／魔力／回復', en: 'Life / mana / recovery' }, pattern: /\b(?:life|mana|spirit|regenerat|recover|recoup|leech)\w*\b/i },
  { id: 'attributes', labels: { cn: '属性', tw: '屬性', en: 'Attributes' }, pattern: /\b(?:strength|dexterity|intelligence|attributes?|requirements?)\b/i },
  { id: 'critical', labels: { cn: '暴击／命中', tw: '暴擊／命中', en: 'Critical / accuracy' }, pattern: /\b(?:critical|accuracy|hit chance)\b/i },
  { id: 'minion', labels: { cn: '召唤', tw: '召喚', en: 'Minions' }, pattern: /\b(?:minions?|companions?|skeletons?|spectres?)\b/i },
  { id: 'other', labels: { cn: '其他', tw: '其他', en: 'Other' } },
  { id: 'hybrid', labels: { cn: '复合词缀', tw: '複合詞綴', en: 'Hybrid affixes' } },
];

export function statCategoryIds(text) {
  if (/^Grants Skill: Level # /i.test(text)) return ['granted_skill'];
  const ids = STAT_CATEGORIES.filter(category => category.pattern?.test(text)).map(category => category.id);
  return ids.length ? ids : ['other'];
}

export function statCategoryFacets(rows, extra = []) {
  const categories = [...extra, ...STAT_CATEGORIES].map(({ id, labels }) => ({ id, labels, count: 0, availableCount: 0 }));
  const byId = new Map(categories.map(c => [c.id, c]));
  for (const row of rows) for (const id of row.categoryIds) {
    const category = byId.get(id);
    if (category) {
      category.count++;
      if (row.status === 'available' || row.available) category.availableCount++;
    }
  }
  return categories;
}

export function searchTradeStats(ctx, {
  query = '',
  domain = '',
  limit = 30,
  offset = 0,
  statCategory = '',
  affixType = '',
  availableOnly = false,
  includeAffixes = false,
  category = null,
  baseName = null,
  limitBaseType = false,
  lockPoolSlug = false,
  slug = null,
  isUnique = false,
  uniqueName = null,
} = {}) {
  const db = loadTradeMapping(ctx);
  const raw = String(query ?? '').trim().toLowerCase();
  const cap = Math.min(Math.max(Number(limit) || 30, 1), 80);
  const start = Math.max(0, Math.floor(Number(offset) || 0));
  const target = { category, baseName, limitBaseType, lockPoolSlug, slug, isUnique, uniqueName };
  const modCtx = { rootDir: ctx.baseRoot, dataDir: ctx.dataDir, installRoot: ctx.installRoot };
  const checkSlot = isUnique ? Boolean(uniqueName) : resolveSlugsForTradeTarget(modCtx, target).length > 0;
  // Select the side before ranking tiers. A shared Trade2 ID can have two
  // different ladders, e.g. ring rarity rolls 16–19 on a prefix and 15–18 on a suffix.
  const requestedAffixType = statCategory !== 'granted_skill' && ['prefix', 'suffix'].includes(affixType) ? affixType : '';
  const ladderFor = (entry, side = requestedAffixType) => checkSlot ? buildRowTierLadder({
    statId: entry.id, domain: entry.domain, officialTextByLang: entry.texts,
    ...(side ? { matchMethod: 'affix-side', affixType: side } : {}),
  }, target, ctx) : null;
  // Cache compact pool assessments so typing and paging reuse the same target evaluation.
  db.searchSlots ??= new Map();
  const targetKey = JSON.stringify([target, requestedAffixType]);
  if (!db.searchSlots.has(targetKey)) {
    if (db.searchSlots.size >= 8) db.searchSlots.delete(db.searchSlots.keys().next().value);
    db.searchSlots.set(targetKey, new Map());
  }
  const slotCache = db.searchSlots.get(targetKey);
  const unique = isUnique && uniqueName ? loadUniquesIndex(ctx).byNameLower.get(String(uniqueName).toLowerCase()) : null;
  const slotFor = entry => {
    if (slotCache.has(entry.id)) return slotCache.get(entry.id);
    const ladder = ladderFor(entry);
    const info = ladder ? {
      poolChecked: Boolean(ladder.poolChecked || ladder.isUniqueRoll),
      available: Boolean(ladder.available && !ladder.foreignUnique),
      affixType: ladder.affixType ?? null,
      maxRoll: ladder.maxRoll ?? null,
      combinedMaxRoll: ladder.combinedMaxRoll ?? null,
      tierCount: ladder.tierCount ?? 0,
      exclusiveOwners: ladder.exclusiveOwners ?? [],
      foreignUnique: Boolean(ladder.foreignUnique),
    } : null;
    slotCache.set(entry.id, info);
    return info;
  };
  const tokens = raw.split(/\s+/).filter(Boolean);
  const foldedTokens = tokens.map(foldSearchText);
  const scored = [];
  for (const entry of db.searchable) {
    if (domain && entry.domain !== domain) continue;
    const effect = entry.effect;
    if (!tokens.every((token, i) => entry.searchBlob.includes(token)
      || (entry.domain === 'skill' && foldedTokens[i] && (GRANTED_SKILL_TERMS.has(foldedTokens[i])
        || (entry.foldedSearchBlob ??= foldSearchText(entry.searchBlob)).includes(foldedTokens[i])))
      || effect?.searchNames.some(name => name.includes(foldedTokens[i])))) continue;

    let score = !raw && entry.popular ? 120 : 0;
    if (raw && entry.aliases.some(a => a.toLowerCase() === raw)) score += 120;
    else if (raw && entry.aliases.some(a => a.toLowerCase().includes(raw))) score += 70;
    if (raw && Object.values(entry.displayTexts).some(text => text.toLowerCase() === raw)) score += 100;
    else if (raw && Object.values(entry.displayTexts).some(text => text.toLowerCase().includes(raw))) score += 45;
    if (entry.domain === 'explicit') score += 20;
    else if (entry.domain === 'pseudo') score += 15;
    else if (entry.domain === 'implicit' || entry.domain === 'fractured' || entry.domain === 'desecrated') score += 10;
    if (!entry.options) score += 5;
    score -= Math.min(35, Math.floor(entry.texts.en.length / 4));
    const slotInfo = slotFor(entry);
    const categoryIds = statCategoryIds(effect
      ? [entry.texts.en, effect.description?.en, ...(effect.rewards ?? []).map(reward => reward.en)].join(' ')
      : entry.texts.en);
    if (effect && unique?.name === effect.owner.en) {
      score += 500;
      categoryIds.push(effect.group.id);
    }
    scored.push({ entry, score, slotInfo, available: Boolean(slotInfo?.poolChecked && slotInfo.available),
      categoryIds });
  }
  if (includeAffixes) {
    for (const affix of findTradeAffixes(ctx, { ...target, query: raw, domain, allowEmpty: true })) {
      scored.push({ affix, score: 150, available: checkSlot,
        categoryIds: [...new Set(['hybrid', ...statCategoryIds(affix.texts.en)])] });
    }
  }

  const typeFiltered = requestedAffixType
    ? scored.filter(item => (item.affix?.affixType ?? item.slotInfo?.affixType) === requestedAffixType)
    : scored;
  const categories = statCategoryFacets(typeFiltered, unique?.effectGroups);
  if (requestedAffixType) {
    const grants = scored.filter(row => row.entry?.domain === 'skill');
    const facet = categories.find(c => c.id === 'granted_skill');
    facet.count = grants.length;
    facet.availableCount = grants.filter(row => row.available).length;
  }
  const availableTotal = typeFiltered.filter(item => item.available).length;
  const filtered = typeFiltered.filter(item => (!statCategory || item.categoryIds.includes(statCategory))
    && (!availableOnly || item.available));
  filtered.sort((a, b) => Number(b.available) - Number(a.available) || b.score - a.score
    || (a.entry?.id || a.affix.key).localeCompare(b.entry?.id || b.affix.key));
  const options = filtered.slice(start, start + cap).map(({ entry, affix, slotInfo, categoryIds }) => {
    if (affix) {
      const item = enrichTradeAffix(affix, target, ctx);
      return { ...item, slotInfo: { ...item.slotInfo, poolChecked: checkSlot }, categoryIds };
    }
    const tierLadder = ladderFor(entry);
    // Keep one paginated entry per official ID. Only materialize both choices
    // for shared stats on the current page, never for the full catalogue.
    let sideLadders;
    if (!requestedAffixType && tierLadder?.available && ['prefix', 'suffix'].includes(tierLadder.affixType)) {
      const other = ladderFor(entry, tierLadder.affixType === 'prefix' ? 'suffix' : 'prefix');
      if (other.available) sideLadders = {
        [tierLadder.affixType]: ladderFor(entry, tierLadder.affixType), [other.affixType]: other,
      };
    }
    return { id: entry.id, domain: entry.domain, isLocal: entry.isLocal, texts: entry.displayTexts,
      aliases: entry.aliases, tierLadder, slotInfo, categoryIds,
      ...(sideLadders ? { sideLadders } : {}),
      ...(requestedAffixType ? { affixType: requestedAffixType, matchMethod: 'affix-side' } : {}) };
  });
  return {
    mappingVersion: db.mappingVersion,
    total: filtered.length,
    allCount: typeFiltered.length,
    availableTotal,
    poolScoped: checkSlot,
    categories,
    offset: start,
    nextOffset: start + options.length < filtered.length ? start + options.length : null,
    options,
    items: options.filter(item => item.kind !== 'affix'),
    ...(includeAffixes ? { affixes: options.filter(item => item.kind === 'affix') } : {}),
  };
}

function loadHybridAffixCatalog(ctx, db) {
  if (db.hybridAffixes) return db.hybridAffixes;
  db.hybridAffixes = [];
  db.hybridSeriesByKey = new Map();
  const series = new Map();
  if (!db.affixModsSha256) return db.hybridAffixes;
  const { mods } = readTradeAffixInputs(ctx);
  if (mods?.sha256 !== db.affixModsSha256) return db.hybridAffixes;
  for (const [slug, pools] of Object.entries(mods.payload.classes)) {
    for (const [pool, records] of Object.entries(pools)) {
      if (!Array.isArray(records)) continue;
      for (const record of records) {
        const key = affixLinkKey(pool, record);
        const link = db.affixLinks[key];
        if (!link || link.parts.length < 2) continue;
        const affixType = { 1: 'prefix', 2: 'suffix' }[record.g ?? record.gen_type_id];
        if (!affixType) continue;
        const parts = link.parts.map(part => db.byId.get(part.id));
        if (parts.some(part => !part)) continue;
        const texts = Object.fromEntries(['en', 'tw', 'cn'].map(lang => [lang, parts.map(part => part.texts[lang]).join(' / ')]));
        const families = record.f ?? record.families ?? [];
        const blob = [record.n, record.cnName, record.twName, record.en, record.tw, record.cn,
          ...families, ...Object.values(texts), ...parts.flatMap(part => part.aliases),
          '複合詞綴 复合词缀 hybrid'].join(' ').toLowerCase();
        // A single Trade2 stat can occur in many unrelated compound modifiers.
        // Keep all tiers of the complete combination together. The target slot
        // is intersected with this set at lookup time, including after edits.
        const signature = JSON.stringify([pool, affixType, families, link.parts.map(p => p.id)]);
        if (!series.has(signature)) series.set(signature, new Set());
        const keys = series.get(signature);
        keys.add(key);
        db.hybridSeriesByKey.set(key, keys);
        db.hybridAffixes.push({ slug, pool, key, link, affixType, families, parts, texts, blob, signature });
      }
    }
  }
  return db.hybridAffixes;
}

function findTradeAffixes(ctx, {
  query = '', domain = '', category = null, baseName = null, allowEmpty = false,
  limitBaseType = false, lockPoolSlug = false, slug = null, isUnique = false,
} = {}) {
  const tokens = String(query).trim().toLowerCase().split(/[+＋/\s]+/).filter(Boolean);
  if ((!tokens.length && !allowEmpty) || isUnique || String(category ?? '').startsWith('gem')) return [];
  const db = loadTradeMapping(ctx);
  const rules = loadTradeRules(ctx);
  const modCtx = { rootDir: ctx.baseRoot, dataDir: ctx.dataDir, installRoot: ctx.installRoot };
  const target = { category, baseName, limitBaseType, lockPoolSlug, slug };
  const slugs = resolveSlugsForTradeTarget(modCtx, target);
  if ((category || baseName || slug) && !slugs.length) return [];
  const pools = new Set(rules.affixRules.explicitPoolOrder ?? ['normal']);
  const searchSlugs = slugs.length ? slugs : [...new Set(Object.values(rules.categoryToSlugs).flat())];
  const allowedSlugs = new Set(searchSlugs);
  const matches = new Map();
  for (const affix of loadHybridAffixCatalog(ctx, db)) {
    if (!allowedSlugs.has(affix.slug) || !pools.has(affix.pool) || (domain && affix.link.domain !== domain)) continue;
    if (!tokens.every(token => affix.blob.includes(token))) continue;
    if (!matches.has(affix.signature)) matches.set(affix.signature, affix);
  }
  return [...matches.values()];
}

function enrichTradeAffix({ key, link, affixType, parts, texts }, target, ctx) {
  return {
    kind: 'affix',
    id: key,
    modId: link.modIds?.[0] ?? null,
    affixLinkKey: key,
    affixType,
    domain: link.domain,
    texts,
    slotInfo: { poolChecked: true, available: true, affixType },
    parts: parts.map(part => ({
      id: part.id,
      domain: part.domain,
      texts: part.texts,
      tierLadder: buildRowTierLadder({ statId: part.id, domain: part.domain, affixType, affixLinkKey: key, isHybridPart: true,
        officialTextByLang: part.texts, matchMethod: 'affix-id' }, target, ctx),
    })),
  };
}

export function searchTradeAffixes(ctx, options = {}) {
  const cap = Math.min(Math.max(Number(options.limit) || 6, 1), 20);
  return findTradeAffixes(ctx, options).slice(0, cap).map(affix => enrichTradeAffix(affix, options, ctx));
}

function optionalTradeNumber(value) {
  if (value == null || (typeof value === 'string' && !value.trim())) return null;
  return typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
}

function buildCopyChecklist(spec, groupedRender, realmCfg, rules, lang = 'cn') {
  const L = {
    tw: {
      realm: '目標服', league: '賽季', unique: '傳奇暗金', gem: '技能寶石', gemLvl: '寶石等級', gemQual: '寶石品質', gemSockets: '寶石孔數', base: '底材', cat: '類別',
      ilvl: '物品等級', corr: '腐化狀態', corrYes: '已腐化', corrNo: '未腐化', price: '價格上限', anyCurrency: '不限通貨（等價物換算）', currencyOnly: '限定通貨',
      sort: '排序方式',
      sortLabels: { price_asc: '價格由低到高', price_desc: '價格由高到低', weight_desc: '按加權總分由高到低' },
      and: '詞條條件（全部滿足 AND）：',
      mandatoryAnd: '必選詞條組（AND）：',
      if: '條件詞條組（IF · 存在該詞條時須達標）：',
      count: (min, max) => max != null ? `詞條條件（滿足 ${min}–${max} 條 COUNT）：` : (min === 1 ? '詞條條件（任選至少 1 條 OR / COUNT）：' : `詞條條件（至少滿足 ${min} 條 COUNT）：`),
      weight: (v2, min, max) => {
        const b = [min != null ? `≥ ${min}` : null, max != null ? `≤ ${max}` : null].filter(Boolean).join(', ');
        return `詞條條件（${v2 ? '加權求和 V2' : '加權求和'}${b ? ` · 總分 ${b}` : ''}）：`;
      },
      not: '排除詞條組（NOT · 不含以下任一條）：',
      min: '最小', max: '最大', weightLbl: '權重',
    },
    cn: {
      realm: '目标服', league: '赛季', unique: '传奇暗金', gem: '技能宝石', gemLvl: '宝石等级', gemQual: '宝石品质', gemSockets: '宝石孔数', base: '底材', cat: '类别',
      ilvl: '物品等级', corr: '腐化状态', corrYes: '已腐化', corrNo: '未腐化', price: '价格上限', anyCurrency: '不限通货（等价物换算）', currencyOnly: '限定通货',
      sort: '排序方式',
      sortLabels: { price_asc: '价格从低到高', price_desc: '价格从高到低', weight_desc: '按加权总分从高到低' },
      and: '词条条件（全部满足 AND）：',
      mandatoryAnd: '必选词条组（AND）：',
      if: '条件词条组（IF · 存在该词条时须达标）：',
      count: (min, max) => max != null ? `词条条件（满足 ${min}–${max} 条 COUNT）：` : (min === 1 ? '词条条件（任选至少 1 条 OR / COUNT）：' : `词条条件（至少满足 ${min} 条 COUNT）：`),
      weight: (v2, min, max) => {
        const b = [min != null ? `≥ ${min}` : null, max != null ? `≤ ${max}` : null].filter(Boolean).join(', ');
        return `词条条件（${v2 ? '加权求和 V2' : '加权求和'}${b ? ` · 总分 ${b}` : ''}）：`;
      },
      not: '排除词条组（NOT · 不含以下任一条）：',
      min: '最小', max: '最大', weightLbl: '权重',
    },
    en: {
      realm: 'Realm', league: 'League', unique: 'Unique', gem: 'Skill Gem', gemLvl: 'Gem Level', gemQual: 'Quality', gemSockets: 'Gem Sockets', base: 'Base', cat: 'Category',
      ilvl: 'Item Level', corr: 'Corrupted', corrYes: 'Yes', corrNo: 'No', price: 'Max Price', anyCurrency: 'Any Currency (Equivalent)', currencyOnly: 'Currency',
      sort: 'Sort',
      sortLabels: { price_asc: 'Price: Low to High', price_desc: 'Price: High to Low', weight_desc: 'Weighted Sum: High to Low' },
      and: 'Stat Filters (Match All AND):',
      mandatoryAnd: 'Mandatory Stats (AND):',
      if: 'Conditional Stats (IF · if present, must match bounds):',
      count: (min, max) => max != null ? `Stat Filters (Count ${min}–${max}):` : (min === 1 ? 'Stat Filters (Any 1+ OR / COUNT):' : `Stat Filters (Count >= ${min}):`),
      weight: (v2, min, max) => {
        const b = [min != null ? `>= ${min}` : null, max != null ? `<= ${max}` : null].filter(Boolean).join(', ');
        return `Stat Filters (${v2 ? 'Weighted Sum V2' : 'Weighted Sum'}${b ? ` · Sum ${b}` : ''}):`;
      },
      not: 'Excluded Stats (NOT):',
      min: 'min', max: 'max', weightLbl: 'w',
    },
  }[lang] || {
    realm: '目标服', league: '赛季', unique: '传奇暗金', gem: '技能宝石', gemLvl: '宝石等级', gemQual: '宝石品质', gemSockets: '宝石孔数', base: '底材', cat: '类别',
    ilvl: '物品等级', corr: '腐化状态', corrYes: '已腐化', corrNo: '未腐化', price: '价格上限', anyCurrency: '不限通货（等价物换算）', currencyOnly: '限定通货',
    sort: '排序方式',
    sortLabels: { price_asc: '价格从低到高', price_desc: '价格从高到低', weight_desc: '按加权总分从高到低' },
    and: '词条条件（全部满足 AND）：',
    mandatoryAnd: '必选词条组（AND）：',
    count: (min, max) => max != null ? `词条条件（满足 ${min}–${max} 条 COUNT）：` : `词条条件（至少满足 ${min} 条 COUNT）：`,
    weight: (v2, min, max) => {
      const b = [min != null ? `≥ ${min}` : null, max != null ? `≤ ${max}` : null].filter(Boolean).join(', ');
      return `词条条件（${v2 ? '加权求和 V2' : '加权求和'}${b ? ` · 总分 ${b}` : ''}）：`;
    },
    not: '排除词条组（NOT · 不含以下任一条）：',
    min: '最小', max: '最大', weightLbl: '权重',
  };

  const lines = [
    `${L.realm}：${realmCfg.label?.[lang] || realmCfg.id} · ${L.league}：${spec.league}`,
  ];
  const isGem = Boolean(spec.isGem || String(spec.category || '').startsWith('gem'));
  if (isGem) {
    const catObj = rules.categoryById.get(spec.category);
    if (spec.gemName) {
      const loc = spec.source?.names?.[lang];
      lines.push(`${L.gem}：${loc && loc !== spec.gemName ? `${loc} (${spec.gemName})` : spec.gemName}`);
    }
    if (catObj) lines.push(`${L.cat}：${catObj.labels[lang] || catObj.labels.en} (${catObj.id})`);
    const lvlBounds = [spec.gemLevelMin != null ? `>= ${spec.gemLevelMin}` : null, spec.gemLevelMax != null ? `<= ${spec.gemLevelMax}` : null].filter(Boolean);
    if (lvlBounds.length) lines.push(`${L.gemLvl}：${lvlBounds.join(', ')}`);
    const qBounds = [spec.gemQualityMin != null ? `>= ${spec.gemQualityMin}%` : null, spec.gemQualityMax != null ? `<= ${spec.gemQualityMax}%` : null].filter(Boolean);
    if (qBounds.length) lines.push(`${L.gemQual}：${qBounds.join(', ')}`);
    if (spec.gemSocketsMin != null) lines.push(`${L.gemSockets}：>= ${spec.gemSocketsMin}`);
  } else if (spec.isUnique && spec.uniqueName) {
    lines.push(`${L.unique}：${spec.uniqueName}${spec.baseName ? ` (${spec.baseName})` : ''}`);
  } else {
    const catObj = rules.categoryById.get(spec.category);
    if (spec.limitBaseType && spec.baseName) lines.push(`${L.base}：${spec.baseName}`);
    else if (catObj) {
      const catLine = `${L.cat}：${catObj.labels[lang] || catObj.labels.en} (${tradeCategoryOption(catObj.id)})`;
      if (spec.lockPoolSlug && spec.slug) {
        const note = lang === 'en'
          ? ` [Official searches full category; local tier pool: ${spec.slug}]`
          : lang === 'tw'
            ? `（官方搜全類別；僅本地按 ${spec.slug} 詞池校驗 T 級）`
            : `（官方搜全类别；仅本地按 ${spec.slug} 词池校验 T 级）`;
        lines.push(catLine + note);
      } else {
        lines.push(catLine);
      }
    }
  }
  if (!isGem && spec.rarity) {
    const label = { en: 'Rarity', cn: '品阶', tw: '品階' }[lang];
    lines.push(`${label} ${RARITY_LABELS[lang]?.[spec.rarity] || spec.rarity}`);
  }
  for (const [key, bounds] of Object.entries(spec.equipmentFilters ?? {})) {
    const label = (EQUIPMENT_FILTER_LABELS[lang] || EQUIPMENT_FILTER_LABELS.cn)[key];
    const values = [bounds.min != null ? `>= ${bounds.min}` : null, bounds.max != null ? `<= ${bounds.max}` : null].filter(Boolean);
    if (values.length) lines.push(`${label} ${values.join(', ')}`);
  }
  if (!isGem && spec.minIlvl != null && spec.minIlvl !== '') lines.push(`${L.ilvl}：>= ${spec.minIlvl}`);
  if (spec.corrupted === 'true') lines.push(`${L.corr}：${L.corrYes}`);
  else if (spec.corrupted === 'false') lines.push(`${L.corr}：${L.corrNo}`);
  if (spec.priceMax != null && spec.priceMax !== '') {
    const cur = spec.currency ? rules.currencies.find(c => c.id === spec.currency) : null;
    lines.push(`${L.price}：<= ${spec.priceMax} ${cur ? (cur.labels?.[lang] || spec.currency) : L.anyCurrency}`);
  } else if (spec.currency) {
    const cur = rules.currencies.find(c => c.id === spec.currency);
    if (cur) lines.push(`${L.currencyOnly}：${cur.labels?.[lang] || spec.currency}`);
  }
  if (spec.sort && spec.sort !== 'price_asc') {
    lines.push(`${L.sort}：${L.sortLabels[spec.sort] || spec.sort}`);
  }
  for (const grp of groupedRender) {
    if (!grp.stats.length) continue;
    if (grp.type === 'weight' || grp.type === 'weight2') {
      lines.push(L.weight(grp.type === 'weight2', grp.min, grp.max));
    } else if (grp.type === 'count') {
      lines.push(L.count(grp.min ?? 1, grp.max));
    } else if (grp.type === 'if') {
      lines.push(L.if);
    } else if (grp.type === 'not') {
      lines.push(L.not);
    } else {
      lines.push(grp.isSecondary ? L.mandatoryAnd : L.and);
    }
    for (const s of grp.stats) {
      const bounds = [];
      if (s.weight != null) bounds.push(`${L.weightLbl} ×${s.weight}`);
      if (s.min != null) bounds.push(`${L.min} ${s.min}`);
      if (s.max != null) bounds.push(`${L.max} ${s.max}`);
      const label = s.texts?.[lang] || s.texts?.en || s.id;
      lines.push(`  - [${rules.domainLabels[s.domain]?.[lang] || s.domain}] ${label}${bounds.length ? ` (${bounds.join(', ')})` : ''}`);
    }
  }
  return lines.join('\n');
}

// Trade2 exposes one total, even when two independently chosen affixes
// contribute to it. Preserve the original rows for side capacity and tier checks.
function combineRequiredSides(stats, target, ctx, { groupError = null, lang = 'cn' } = {}) {
  const blockedKeys = new Set();
  const byId = new Map();
  for (const stat of stats) {
    if (stat.effectiveGroup !== 'and' || stat.domain !== 'explicit') continue;
    if (!byId.has(stat.id)) byId.set(stat.id, []);
    byId.get(stat.id).push(stat);
  }
  const sideLabel = (group) => ({
    prefix: { cn: '前缀', tw: '前綴', en: 'Prefix' },
    suffix: { cn: '后缀', tw: '後綴', en: 'Suffix' },
  }[group]?.[lang] || group);
  const formatBound = (row) => {
    const parts = [];
    if (Number.isFinite(row.min)) parts.push(`>= ${row.min}`);
    if (Number.isFinite(row.max)) parts.push(`<= ${row.max}`);
    return parts.join(' & ');
  };
  const formatPool = (min, max) => (min === max ? String(min) : `${min}–${max}`);

  for (const rows of byId.values()) {
    if (rows.length !== 2 || !rows.every(r => r.sideLadder)) continue;
    const [first, second] = rows[1].hybridGroupId ? [rows[1], rows[0]] : rows;
    if (first.group === second.group) {
      // Trade2 tests a single aggregate per official stat. Ordinary duplicate
      // constraints still intersect. Only distinct verified sources add up.
      if (!first.sideLadder.hybridSeries || !first.hybridGroupId || first.hybridGroupId === second.hybridGroupId) continue;
      const db = loadTradeMapping(ctx);
      const series = db.hybridSeriesByKey?.get(first.affixLinkKey);
      if (!series) continue;
      if (second.hybridGroupId) {
        const other = db.hybridSeriesByKey.get(second.affixLinkKey);
        const candidates = db.hybridAffixes.filter(a => first.sideLadder.slugs.includes(a.slug));
        if (!candidates.some(a => series.has(a.key) && candidates.some(b => b.slug === a.slug
          && other?.has(b.key) && !a.families.some(f => b.families.includes(f))))) continue;
      } else if (!second.sideLadder.stackableHybridKeys?.some(key => series.has(key))) continue;
    } else {
      const total = buildRowTierLadder({ statId: first.id, domain: first.domain }, target, ctx);
      if (!total.hasBothSides && !total.additionalAffixMax) continue;
    }

    const intersect = (row) => {
      const poolMin = row.sideLadder.minRoll;
      const poolMax = row.sideLadder.maxRoll;
      const userMin = Number.isFinite(row.min) ? row.min : -Infinity;
      const userMax = Number.isFinite(row.max) ? row.max : Infinity;
      if (Number.isFinite(poolMin) && Number.isFinite(poolMax)) {
        const effMin = Math.max(userMin, poolMin);
        const effMax = Math.min(userMax, poolMax);
        return { min: effMin, max: effMax, poolMin, poolMax, empty: effMin > effMax };
      }
      return {
        min: Number.isFinite(row.min) ? row.min : poolMin,
        max: Number.isFinite(row.max) ? row.max : poolMax,
        poolMin,
        poolMax,
        empty: Number.isFinite(row.min) && Number.isFinite(row.max) && row.min > row.max,
      };
    };

    const effFirst = intersect(first);
    const effSecond = intersect(second);
    if (effFirst.empty || effSecond.empty) {
      blockedKeys.add(`${first.id}\0${first.option ?? ''}`);
      if (groupError) {
        const label = first.texts?.[lang] || first.texts?.en || first.id;
        for (const [row, eff] of [[first, effFirst], [second, effSecond]]) {
          if (!eff.empty) continue;
          const side = sideLabel(row.group);
          const reqStr = formatBound(row);
          const reason = Number.isFinite(eff.poolMin) && Number.isFinite(eff.poolMax)
            ? {
                cn: `${side}条件无法满足：当前底材可达范围为 ${formatPool(eff.poolMin, eff.poolMax)}，要求 ${reqStr}。`,
                tw: `${side}條件無法滿足：目前底材可達範圍為 ${formatPool(eff.poolMin, eff.poolMax)}，要求 ${reqStr}。`,
                en: `${side} bound is unattainable: reachable pool range is ${formatPool(eff.poolMin, eff.poolMax)}, requested ${reqStr}.`,
              }[lang]
            : {
                cn: `${side}条件数值冲突：要求 ${reqStr}。`,
                tw: `${side}條件數值衝突：要求 ${reqStr}。`,
                en: `${side} bounds conflict: requested ${reqStr}.`,
              }[lang];
          groupError(label, reason);
        }
      }
      continue;
    }

    const value = {};
    if (first.min != null || second.min != null) {
      if (Number.isFinite(effFirst.min) && Number.isFinite(effSecond.min)) {
        value.min = Number((effFirst.min + effSecond.min).toFixed(4));
      }
    }
    if (first.max != null || second.max != null) {
      if (Number.isFinite(effFirst.max) && Number.isFinite(effSecond.max)) {
        value.max = Number((effFirst.max + effSecond.max).toFixed(4));
      }
    }
    first.min = value.min ?? null;
    first.max = value.max ?? null;
    first.filterObj = { id: first.id, ...(Object.keys(value).length ? { value } : {}) };
    stats.splice(stats.indexOf(second), 1);
  }
  return blockedKeys;
}

function checkRequiredStatConflicts(stats, groupError, lang, skipKeys = null) {
  const byKey = new Map();
  for (const stat of stats) {
    if (stat.effectiveGroup !== 'and') continue;
    const key = `${stat.id}\0${stat.option ?? ''}`;
    if (skipKeys?.has(key)) continue;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(stat);
  }
  for (const rows of byKey.values()) {
    const mins = rows.map(r => (Number.isFinite(r.min) ? r.min : -Infinity));
    const maxs = rows.map(r => (Number.isFinite(r.max) ? r.max : Infinity));
    const maxMin = Math.max(...mins);
    const minMax = Math.min(...maxs);
    if (Number.isFinite(maxMin) && Number.isFinite(minMax) && maxMin > minMax) {
      const label = rows[0].texts?.[lang] || rows[0].texts?.en || rows[0].id;
      groupError(label, {
        cn: `必选条件数值冲突：要求 >= ${maxMin} 且 <= ${minMax}，无法同时满足。`,
        tw: `必選條件數值衝突：要求 >= ${maxMin} 且 <= ${minMax}，無法同時滿足。`,
        en: `Conflicting required bounds: >= ${maxMin} and <= ${minMax} cannot both be satisfied.`,
      }[lang]);
    }
  }
}

export function compileTradeLink(spec, ctx = {}) {
  const migrated = spec?.isUnique && migratedUnique(ctx, spec.uniqueName, spec.baseName);
  if (migrated) spec = { ...spec, uniqueName: migrated.name, baseName: migrated.baseName, category: migrated.category };
  const db = loadTradeMapping(ctx);
  const rules = loadTradeRules(ctx);
  const realmId = String(spec?.realm || rules.defaultRealm || 'intl').toLowerCase();
  const realmAdapter = getRealmAdapter(rules, realmId, db.realms?.[realmId]);
  if (!realmAdapter) {
    throw new Error(`不支持的目标服务区：${realmId}`);
  }
  const realmCfg = realmAdapter.config;

  const knownLeagues = liveLeagueCache.realms[realmId]?.length ? liveLeagueCache.realms[realmId] : realmCfg.leagues;
  const league = String(spec?.league || pickDefaultLeague(knownLeagues, 'Standard')).trim();
  const warnings = [];
  if (knownLeagues?.length && !knownLeagues.some(l => l.id === league)) {
    warnings.push(`所选赛季「${league}」不在当前映射核验列表中，官方市集可能无法识别，请确认赛季名。`);
  }

  const rawStats = spec?.stats;
  const appliedStats = [];
  const unresolvedFilters = [];
  const evaluatedRows = [];
  const lang = ['tw', 'cn', 'en'].includes(spec?.lang) ? spec.lang : 'cn';
  const target = {
    isUnique: Boolean(spec?.isUnique || spec?.rarity === 'unique'),
    uniqueName: spec?.uniqueName || null,
    category: spec?.category || null,
    baseName: spec?.baseName || null,
    limitBaseType: Boolean(spec?.limitBaseType),
    lockPoolSlug: Boolean(spec?.lockPoolSlug),
    slug: spec?.slug || spec?.source?.slug || null,
  };
  const enabledPrefixKeys = new Set();
  const enabledSuffixKeys = new Set();

  const VALID_GROUP_TYPES = new Set(['and', 'if', 'count', 'weight', 'weight2', 'not']);
  const VALID_SORTS = new Set(['price_asc', 'price_desc', 'weight_desc']);
  const requestedGroupType = VALID_GROUP_TYPES.has(spec?.statGroupType) ? spec.statGroupType : 'and';
  const groupError = (text, reason) => unresolvedFilters.push({ rowId: null, text, reason, blocking: true });
  if (spec?.statGroupType != null && !VALID_GROUP_TYPES.has(spec.statGroupType)) {
    groupError('词条匹配方式', `不支持的词条组：${spec.statGroupType}。`);
  }
  if (spec?.sort != null && !VALID_SORTS.has(spec.sort)) {
    groupError('排序方式', `不支持的排序方式：${spec.sort}。`);
  }
  if (spec?.category != null && spec.category !== '' && !rules.categoryById.has(spec.category)) {
    groupError('装备类别', `不支持的装备类别：${spec.category}。`);
  }
  if (spec?.isUnique === true && !String(spec?.uniqueName ?? '').trim()) {
    groupError('暗金装备', '暗金检索模式下缺少 uniqueName。');
  }
  const rarity = spec?.isUnique ? 'unique' : (spec?.rarity ?? '');
  if (spec?.rarity != null && (typeof spec.rarity !== 'string' || (spec.rarity && !Object.hasOwn(RARITY_LABELS.en, spec.rarity)))) {
    groupError('装备品阶', `不支持的装备品阶 ${spec.rarity}。`);
  }
  if (spec?.isUnique && spec?.rarity && spec.rarity !== 'unique') {
    groupError('装备品阶', '指定传奇名称时，装备品阶必须为传奇。');
  }
  const hasGemCategory = typeof spec?.category === 'string' && spec.category.startsWith('gem') && rules.categoryById.has(spec.category);
  if (spec?.isGem === true && !String(spec?.gemName ?? '').trim() && !hasGemCategory) {
    groupError('技能宝石', '宝石检索模式下缺少宝石类别或 gemName。');
  }
  if (rawStats !== undefined && !Array.isArray(rawStats)) {
    groupError('词条列表', 'stats 必须是词条对象数组。');
  }
  const enabledStats = [];
  const selectedUnique = target.isUnique && target.uniqueName
    ? loadUniquesIndex(ctx).byNameLower.get(String(target.uniqueName).toLowerCase()) : null;
  const effectChoices = new Map();
  if (Array.isArray(rawStats)) {
    for (let i = 0; i < rawStats.length; i++) {
      const s = rawStats[i];
      if (!s || typeof s !== 'object' || Array.isArray(s)) {
        unresolvedFilters.push({ rowId: null, text: `词条 #${i + 1}`, reason: '词条项必须是对象。', blocking: true });
        continue;
      }
      if (s.enabled !== false) enabledStats.push(s);
    }
  }

  const hybridStats = new Set(enabledStats.filter(r => r.hybridGroupId).map(r => r.statId));
  for (const row of enabledStats) {
    const minVal = optionalTradeNumber(row.min);
    const maxVal = optionalTradeNumber(row.max);
    const entry = db.byId.get(row.statId);
    if (entry?.domain === 'skill' && [minVal, maxVal].some(v => v !== null && (!Number.isSafeInteger(v) || v < 1))) {
      unresolvedFilters.push({ rowId: row.rowId, text: entry.texts[lang], blocking: true,
        reason: { cn: '装备自带技能等级必须为正整数。', tw: '裝備自帶技能等級必須為正整數。', en: 'Granted skill levels must be positive integers.' }[lang] });
      continue;
    }
    if (row.groupRole != null && !['main', 'and', 'if', 'not'].includes(row.groupRole)) {
      unresolvedFilters.push({ rowId: row.rowId, text: row.textByLang?.cn || row.textByLang?.en || row.statId, reason: '不支持的词条角色，请设为跟随主组、必选、条件(IF)或排除。' });
      continue;
    }
    const rowRole = row.groupRole === 'and' || row.groupRole === 'if' || row.groupRole === 'not' ? row.groupRole : 'main';
    const effectiveRowGroup = rowRole === 'main' ? requestedGroupType : rowRole;
    const isWeightedRow = effectiveRowGroup === 'weight' || effectiveRowGroup === 'weight2';
    const weightVal = isWeightedRow ? (optionalTradeNumber(row.weight) ?? 1) : null;

    if (minVal !== null && !Number.isFinite(minVal)) {
      unresolvedFilters.push({ rowId: row.rowId, text: row.textByLang?.cn || row.textByLang?.en || row.statId, reason: '最小值不是有效数字。' });
      continue;
    }
    if (maxVal !== null && !Number.isFinite(maxVal)) {
      unresolvedFilters.push({ rowId: row.rowId, text: row.textByLang?.cn || row.textByLang?.en || row.statId, reason: '最大值不是有效数字。' });
      continue;
    }
    if (minVal !== null && maxVal !== null && minVal > maxVal) {
      unresolvedFilters.push({ rowId: row.rowId, text: row.textByLang?.cn || row.textByLang?.en || row.statId,
        blocking: entry?.domain === 'skill', reason: `最小值 (${minVal}) 大于最大值 (${maxVal})。` });
      continue;
    }
    if (isWeightedRow && (weightVal === null || !Number.isFinite(weightVal))) {
      unresolvedFilters.push({ rowId: row.rowId, text: row.textByLang?.cn || row.textByLang?.en || row.statId, reason: '加权权重不是有效数字。' });
      continue;
    }

    if (!row.statId || row.matchStatus === 'unmatched') {
      unresolvedFilters.push({
        rowId: row.rowId,
        text: row.textByLang?.cn || row.textByLang?.tw || row.textByLang?.en || '未识别词条',
        reason: row.reason || '该词条未映射到官方 Trade2 stat ID。',
      });
      continue;
    }

    if (selectedUnique && db.uniqueEffects.unverified.has(row.statId)) {
      groupError(row.statId, {
        cn: '市集选项与效果目录不一致，请更新数据后重新选择。',
        tw: '市集選項與效果目錄不一致，請更新資料後重新選擇。',
        en: 'The market option differs from the local effect directory. Update the data and select it again.',
      }[lang]);
      continue;
    }
    if (!entry) {
      unresolvedFilters.push({
        rowId: row.rowId,
        statId: row.statId,
        text: row.textByLang?.cn || row.textByLang?.en || row.statId,
        reason: `映射版本 ${db.mappingVersion} 中找不到词条 ID：${row.statId}（可能已随版本变更）。`,
      });
      continue;
    }

    if (row.matchStatus === 'ambiguous' && !row.ambiguityConfirmed) {
      unresolvedFilters.push({
        rowId: row.rowId,
        statId: row.statId,
        text: row.textByLang?.cn || row.textByLang?.en || entry.texts.en,
        reason: row.reason || '该词条存在多个官方同名候选，请先确认具体词条项。',
      });
      continue;
    }

    // Recheck option ownership and capacity against today's mapping, including
    // saved drafts whose ladder belongs to a different unique or older version.
    if (entry.effect && selectedUnique && ['and', 'count'].includes(effectiveRowGroup)) {
      const { owner, group } = entry.effect;
      if (owner.en !== selectedUnique.name) {
        groupError(entry.displayTexts[lang], {
          cn: `仅适用于「${owner.cn}」。`, tw: `僅適用於「${owner.tw}」。`, en: `Only available on ${owner.en}.`,
        }[lang]);
        continue;
      }
      if (!effectChoices.has(group.id)) effectChoices.set(group.id, { group, and: new Set(), count: new Set() });
      const picked = effectChoices.get(group.id)[effectiveRowGroup];
      if (picked.has(entry.id)) {
        warnings.push({
          cn: `「${entry.displayTexts.cn}」按效果种类检索，已合并重复条件。`,
          tw: `「${entry.displayTexts.tw}」按效果種類檢索，已合併重複條件。`,
          en: `Trade filters by effect type. Merged duplicate filters for ${entry.displayTexts.en}.`,
        }[lang]);
        continue;
      }
      picked.add(entry.id);
    }
    const sideBound = (['affix-id', 'affix-side'].includes(row.matchMethod)
      || (!row.matchMethod && hybridStats.has(row.statId))) && ['prefix', 'suffix'].includes(row.affixType);
    const ladder = entry.domain !== 'skill' && !entry.effect && !sideBound && !row.hybridGroupId
      && row.matchMethod !== 'affix-total' && row.tierLadder ? row.tierLadder
      : buildRowTierLadder({ ...row, domain: entry.domain, officialTextByLang: entry.texts,
          includeStackableKeys: hybridStats.has(row.statId) && !row.hybridGroupId }, target, ctx);
    const resolvedGroup = classifyTradeRowGroup({ ...row, domain: entry.domain }, ladder, target.isUnique);
    if (!target.isUnique && effectiveRowGroup === 'and' && ['explicit', 'fractured', 'desecrated', 'crafted'].includes(entry.domain)) {
      const slotUnitKey = row.hybridGroupId || row.rowId || entry.id;
      if (ladder.additionalAffixMax && minVal > ladder.maxRoll + (ladder.hybridMax || 0)) {
        enabledPrefixKeys.add(slotUnitKey);
        enabledSuffixKeys.add(slotUnitKey);
      } else if (resolvedGroup === 'prefix') enabledPrefixKeys.add(slotUnitKey);
      else if (resolvedGroup === 'suffix') enabledSuffixKeys.add(slotUnitKey);
    }
    const rowLabel = row.textByLang?.[lang] || entry.texts?.[lang] || entry.texts.en;
    if (effectiveRowGroup !== 'not' && effectiveRowGroup !== 'if') evaluatedRows.push({ row, entry, ladder, minVal, maxVal, rowLabel });

    const isFixedOption = Boolean(entry.id.includes('|') && !entry.texts.en.includes('#'));
    const valueObj = {};
    if (isWeightedRow) valueObj.weight = weightVal;
    if (!isFixedOption && minVal !== null) valueObj.min = minVal;
    if (!isFixedOption && maxVal !== null) valueObj.max = maxVal;
    if (row.option != null && row.option !== '' && Array.isArray(entry.opt) && entry.opt.length) {
      valueObj.option = row.option;
    }
    const filterObj = { id: entry.id };
    if (Object.keys(valueObj).length) filterObj.value = valueObj;

    appliedStats.push({
      id: entry.id,
      affixLinkKey: row.affixLinkKey,
      sideLadder: sideBound && ladder.available && ladder.affixType === row.affixType ? ladder : null,
      hybridGroupId: row.hybridGroupId || null,
      domain: entry.domain,
      group: resolvedGroup,
      groupRole: rowRole,
      effectiveGroup: effectiveRowGroup,
      isFixedOption,
      texts: entry.displayTexts,
      min: isFixedOption ? null : minVal,
      max: isFixedOption ? null : maxVal,
      weight: isWeightedRow ? weightVal : null,
      option: valueObj.option ?? null,
      filterObj,
    });
  }

  const blockedSideKeys = !target.isUnique ? combineRequiredSides(appliedStats, target, ctx, { groupError, lang }) : null;
  checkRequiredStatConflicts(appliedStats, groupError, lang, blockedSideKeys);
  const enabledPrefixCount = enabledPrefixKeys.size;
  let excessCountOptions = 0;
  for (const { group, and, count } of effectChoices.values()) {
    if (and.size > group.max) {
      groupError(group.labels[lang], {
        cn: `最多同时具备 ${group.max} 种，已必选 ${and.size} 种。若任选其一，请改用 COUNT 并设最少 1 条。`,
        tw: `最多同時具備 ${group.max} 種，已必選 ${and.size} 種。若任選其一，請改用 COUNT 並設最少 1 條。`,
        en: `At most ${group.max} can occur together. You require ${and.size}. For alternatives, use COUNT with a minimum of 1.`,
      }[lang]);
    }
    const extraChoices = [...count].filter(id => !and.has(id)).length;
    excessCountOptions += Math.max(0, extraChoices - Math.max(0, group.max - and.size));
  }
  const enabledSuffixCount = enabledSuffixKeys.size;

  const mainStats = appliedStats.filter(s => s.groupRole === 'main' || (requestedGroupType === 'and' && s.groupRole === 'and') || (requestedGroupType === 'if' && s.groupRole === 'if') || (requestedGroupType === 'not' && s.groupRole === 'not'));
  const secondaryAndStats = requestedGroupType === 'and' ? [] : appliedStats.filter(s => s.groupRole === 'and');
  const secondaryIfStats = requestedGroupType === 'if' ? [] : appliedStats.filter(s => s.groupRole === 'if');
  const secondaryNotStats = requestedGroupType === 'not' ? [] : appliedStats.filter(s => s.groupRole === 'not');

  let effectiveCountMin = null;
  let effectiveCountMax = null;
  let effectiveWeightMin = null;
  let effectiveWeightMax = null;

  const statsPayload = [];
  const groupedRender = [];

  if (requestedGroupType === 'count') {
    const rawMin = optionalTradeNumber(spec?.countMin);
    const rawMax = optionalTradeNumber(spec?.countMax);
    const min = rawMin ?? (rawMax === null ? 1 : 0);
    const validBound = value => Number.isSafeInteger(value) && value >= 0;
    if (!validBound(min) || (rawMax !== null && !validBound(rawMax))) {
      groupError('COUNT 条数', '最少和最多条数必须为非负整数。');
    } else if (rawMax !== null && rawMax < min) {
      groupError('COUNT 上限', `最多 ${rawMax} 条小于最少 ${min} 条。`);
    } else if (min > mainStats.length && (rawMin !== null || mainStats.length > 0 || enabledStats.some(row => (row.groupRole ?? 'main') === 'main'))) {
      groupError('COUNT 下限', `要求至少 ${min} 条，当前只有 ${mainStats.length} 条可用的计数词条。`);
    } else if (min > mainStats.length - excessCountOptions && excessCountOptions > 0) {
      const maxPossible = mainStats.length - excessCountOptions;
      groupError('COUNT', {
        cn: `受暗金效果档位限制，最多同时满足 ${maxPossible} 条，无法满足至少 ${min} 条。`,
        tw: `受暗金效果階級限制，最多同時滿足 ${maxPossible} 條，無法滿足至少 ${min} 條。`,
        en: `The selected unique can match at most ${maxPossible} of these filters. The minimum is ${min}.`,
      }[lang]);
    } else if (mainStats.length === 0) {
      warnings.push(
        lang === 'en'
          ? 'COUNT mode has 0 active valid stat filters; no empty COUNT group emitted.'
          : lang === 'tw'
            ? 'COUNT 模式下目前沒有已勾選的有效詞條，已自動省略空 COUNT 條件。'
            : 'COUNT 模式下当前没有已勾选的有效词条，已自动省略空 COUNT 条件。',
      );
    } else {
      effectiveCountMin = min;
      effectiveCountMax = rawMax;
      const cVal = { min: effectiveCountMin };
      if (effectiveCountMax != null) cVal.max = effectiveCountMax;
      statsPayload.push({ type: 'count', value: cVal, filters: mainStats.map(s => s.filterObj) });
      groupedRender.push({ type: 'count', min: effectiveCountMin, max: effectiveCountMax, stats: mainStats });
    }
  } else if (requestedGroupType === 'weight' || requestedGroupType === 'weight2') {
    const min = optionalTradeNumber(spec?.weightMin);
    const max = optionalTradeNumber(spec?.weightMax);
    if ((min !== null && !Number.isFinite(min)) || (max !== null && !Number.isFinite(max))) {
      groupError('加权总分', '总分上下限必须为有效数字。');
    } else if (min !== null && max !== null && min > max) {
      groupError('加权总分区间', `总分下限 (${min}) 大于上限 (${max})。`);
    } else if (mainStats.length === 0 && (min !== null || max !== null)) {
      groupError('加权总分', '已设置总分范围，但当前没有可用的加权词条。');
    } else if (mainStats.length === 0) {
      warnings.push(
        lang === 'en'
          ? 'Weighted Sum mode has 0 active weighted stats; no empty weight group emitted.'
          : lang === 'tw'
            ? '加權求和模式下目前沒有已勾選的加權詞條，已自動省略空加權條件。'
            : '加权求和模式下当前没有已勾选的加权词条，已自动省略空加权条件。',
      );
    } else {
      effectiveWeightMin = min;
      effectiveWeightMax = max;
      const wVal = {};
      if (effectiveWeightMin !== null) wVal.min = effectiveWeightMin;
      if (effectiveWeightMax !== null) wVal.max = effectiveWeightMax;
      const wGrp = { type: requestedGroupType, filters: mainStats.map(s => s.filterObj) };
      if (Object.keys(wVal).length) wGrp.value = wVal;
      // Keep weighted group at index 0 so official sort {"statgroup.0": "desc"} always works!
      statsPayload.push(wGrp);
      groupedRender.push({ type: requestedGroupType, min: effectiveWeightMin, max: effectiveWeightMax, stats: mainStats });
    }
  } else if (requestedGroupType === 'if') {
    if (mainStats.length === 0) {
      warnings.push(
        lang === 'en'
          ? 'IF mode has 0 active stat filters; no empty IF group emitted.'
          : lang === 'tw'
            ? '條件 (IF) 模式下目前沒有已勾選的有效詞條，已自動省略空 IF 條件。'
            : '条件 (IF) 模式下当前没有已勾选的有效词条，已自动省略空 IF 条件。',
      );
    } else {
      statsPayload.push({ type: 'if', filters: mainStats.map(s => s.filterObj) });
      groupedRender.push({ type: 'if', isSecondary: false, stats: mainStats });
    }
  } else if (requestedGroupType === 'not') {
    if (mainStats.length === 0) {
      warnings.push(
        lang === 'en'
          ? 'NOT mode has 0 active stat filters; no empty NOT group emitted.'
          : lang === 'tw'
            ? '排除 (NOT) 模式下目前沒有已勾選的有效詞條，已自動省略空排除條件。'
            : '排除 (NOT) 模式下当前没有已勾选的有效词条，已自动省略空排除条件。',
      );
    } else {
      statsPayload.push({ type: 'not', filters: mainStats.map(s => s.filterObj) });
      groupedRender.push({ type: 'not', stats: mainStats });
    }
  } else {
    if (mainStats.length > 0) {
      statsPayload.push({ type: 'and', filters: mainStats.map(s => s.filterObj) });
      groupedRender.push({ type: 'and', isSecondary: false, stats: mainStats });
    }
  }

  if (secondaryAndStats.length > 0) {
    statsPayload.push({ type: 'and', filters: secondaryAndStats.map(s => s.filterObj) });
    groupedRender.push({ type: 'and', isSecondary: true, stats: secondaryAndStats });
  }
  if (secondaryIfStats.length > 0) {
    statsPayload.push({ type: 'if', filters: secondaryIfStats.map(s => s.filterObj) });
    groupedRender.push({ type: 'if', isSecondary: true, stats: secondaryIfStats });
  }
  if (secondaryNotStats.length > 0) {
    statsPayload.push({ type: 'not', filters: secondaryNotStats.map(s => s.filterObj) });
    groupedRender.push({ type: 'not', isSecondary: true, stats: secondaryNotStats });
  }
  if (statsPayload.length === 0) {
    statsPayload.push({ type: 'and', filters: [] });
  }
  const effectiveGroupType = statsPayload[0].type;

  const hasWeightedAt0 = statsPayload[0]?.type === 'weight' || statsPayload[0]?.type === 'weight2';
  const requestedSort = ['price_asc', 'price_desc', 'weight_desc'].includes(spec?.sort) ? spec.sort : 'price_asc';
  let effectiveSort = requestedSort;
  let sortObj = { price: 'asc' };
  if (requestedSort === 'weight_desc') {
    if (hasWeightedAt0) {
      sortObj = { 'statgroup.0': 'desc' };
    } else {
      effectiveSort = 'price_asc';
      sortObj = { price: 'asc' };
      warnings.push(
        lang === 'en'
          ? 'Weighted sort requires an active Weighted Sum group; fell back to Price: Low to High.'
          : lang === 'tw'
            ? '「按加權分由高到低」僅在存在有效加權詞條組時生效，已自動回退為「價格由低到高」。'
            : '「按加权分从高到低」仅在存在有效加权词条组时生效，已自动回退为「价格从低到高」。',
      );
    }
  } else if (requestedSort === 'price_desc') {
    sortObj = { price: 'desc' };
  }

  if (!target.isUnique && target.lockPoolSlug && !target.limitBaseType && target.slug) {
    const catObj = rules.categoryById.get(target.category);
    const catLabel = catObj?.labels?.[lang] || target.category || '';
    warnings.push(
      lang === 'en'
        ? `Local tier pool is narrowed to "${target.slug}", but the official Trade2 query still searches the full "${catLabel}" category. Pick a specific base type to restrict official search.`
        : lang === 'tw'
          ? `目前僅在本地按「${target.slug}」詞池校驗 T 級，官方市集仍按「${catLabel}」全類別搜尋；如需限制官方搜尋底材，請在底材清單中點選具體底材。`
          : `当前仅在本地按「${target.slug}」词池校验 T 级，官方市集仍按「${catLabel}」全类别搜索；如需限制官方搜索底材，请在底材清单中点选具体底材。`,
    );
  }

  const maxAffixPerSide = getMaxAffixPerSide(spec?.category, rules);
  const feasibilityIssues = runFeasibilityPipeline({
    rules,
    spec,
    target,
    lang,
    groupType: effectiveGroupType,
    maxAffixPerSide,
    enabledPrefixCount,
    enabledSuffixCount,
    evaluatedRows,
    resolveTierForMinValue,
  });

  const isGemMode = Boolean(spec?.isGem || String(spec?.category || '').startsWith('gem'));
  if (isGemMode && spec?.rarity) groupError('装备品阶', '技能宝石不适用装备品阶筛选。');
  const gemLevelMin = isGemMode ? optionalTradeNumber(spec?.gemLevelMin) : null;
  const gemLevelMax = isGemMode ? optionalTradeNumber(spec?.gemLevelMax) : null;
  const gemQualityMin = isGemMode ? optionalTradeNumber(spec?.gemQualityMin) : null;
  const gemQualityMax = isGemMode ? optionalTradeNumber(spec?.gemQualityMax) : null;
  const gemSocketsMin = isGemMode ? optionalTradeNumber(spec?.gemSocketsMin) : null;

  const equipmentFilters = {};
  const rawEquipment = spec?.equipmentFilters;
  if (rawEquipment != null && (typeof rawEquipment !== 'object' || Array.isArray(rawEquipment))) {
    groupError('装备属性筛选', '装备属性筛选必须包含属性名称和数值上下限。');
  } else {
    for (const [key, bounds] of Object.entries(rawEquipment ?? {})) {
      const label = EQUIPMENT_FILTER_LABELS[lang][key];
      if (!Object.hasOwn(EQUIPMENT_FILTER_LABELS.cn, key)) {
        groupError('装备属性筛选', `不支持的装备属性筛选项 ${key}。`);
        continue;
      }
      if (bounds == null) continue;
      if (typeof bounds !== 'object' || Array.isArray(bounds)) {
        groupError(label, `${label}筛选必须包含数值上下限。`);
        continue;
      }
      const min = optionalTradeNumber(bounds.min);
      const max = optionalTradeNumber(bounds.max);
      if ((min !== null && (!Number.isFinite(min) || min < 0)) || (max !== null && (!Number.isFinite(max) || max < 0))) {
        groupError(label, `${label}上下限必须为非负有限数值。`);
      } else if (socketKeys.includes(key) && [min, max].some(v => v !== null && !Number.isSafeInteger(v))) {
        groupError(label, label + '必须为非负整数。');
      } else if (min !== null && max !== null && min > max) {
        groupError(label, `${label}下限 (${min}) 大于上限 (${max})。`);
      } else if (min !== null || max !== null) {
        equipmentFilters[key] = { ...(min !== null ? { min } : {}), ...(max !== null ? { max } : {}) };
      }
    }
  }
  const selectedKeys = Object.keys(equipmentFilters);
  const allowed = isGemMode ? [] : equipmentKeysFor(String(spec?.category || ''));
  if (mixedEquipmentTypes(selectedKeys)) {
    groupError('装备属性筛选', '武器伤害与防具防御值不能同时使用。');
  }
  for (const key of selectedKeys) {
    if (!allowed.includes(key)) groupError('装备属性筛选', EQUIPMENT_FILTER_LABELS[lang][key] + '不适用于当前类别。');
  }

  if (isGemMode) {
    const validInt = v => Number.isSafeInteger(v) && v >= 0;
    if ((gemLevelMin !== null && !validInt(gemLevelMin)) || (gemLevelMax !== null && !validInt(gemLevelMax))) {
      groupError('宝石等级', '宝石等级上下限必须为非负整数。');
    } else if (gemLevelMin !== null && gemLevelMax !== null && gemLevelMin > gemLevelMax) {
      groupError('宝石等级区间', `宝石等级下限 (${gemLevelMin}) 大于上限 (${gemLevelMax})。`);
    }
    if ((gemQualityMin !== null && !validInt(gemQualityMin)) || (gemQualityMax !== null && !validInt(gemQualityMax))) {
      groupError('宝石品质', '宝石品质上下限必须为非负整数。');
    } else if (gemQualityMin !== null && gemQualityMax !== null && gemQualityMin > gemQualityMax) {
      groupError('宝石品质区间', `宝石品质下限 (${gemQualityMin}) 大于上限 (${gemQualityMax})。`);
    }
    if (gemSocketsMin !== null && (!validInt(gemSocketsMin) || gemSocketsMin > 5)) {
      groupError('宝石孔数', '宝石孔数下限必须为 0–5 的整数。');
    }
    if (spec?.gemName && ['gem.activegem', 'gem.supportgem', 'gem.metagem'].includes(spec?.category)) {
      const catalog = loadGemCatalog(ctx);
      const gemHit = catalog.byName.get(String(spec.gemName).trim().toLowerCase())
        || catalog.byName.get(foldAccentKey(spec.gemName))
        || null;
      if (isAscendancySkill(gemHit)) {
        groupError('技能宝石分类', `「${spec.gemName}」由升华天赋授予，无法作为宝石交易。`);
      } else if (gemHit?.tradeCategory && gemHit.tradeCategory !== spec.category) {
        groupError('技能宝石分类', `宝石「${spec.gemName}」属于 ${gemHit.tradeCategory}，与当前所选分类 ${spec.category} 不一致，请清空宝石名称或切换回对应子类。`);
      }
    }
  }

  const hasBlockingErrors = unresolvedFilters.some(filter => filter.blocking);
  const requiresConfirmation = hasBlockingErrors || (unresolvedFilters.length > 0 && !spec?.allowDropUnresolved);

  const filtersBlock = {};
  const setFilter = (group, key, val) => {
    filtersBlock[group] ??= { filters: {} };
    filtersBlock[group].filters[key] = val;
  };

  for (const [key, bounds] of Object.entries(equipmentFilters)) {
    setFilter('equipment_filters', key, bounds);
  }

  if (isGemMode) {
    if (spec?.category && rules.categoryById.has(spec.category)) {
      setFilter('type_filters', 'category', { option: spec.category });
    } else {
      setFilter('type_filters', 'category', { option: 'gem' });
    }
    if (gemLevelMin !== null || gemLevelMax !== null) {
      const obj = {};
      if (gemLevelMin !== null) obj.min = gemLevelMin;
      if (gemLevelMax !== null) obj.max = gemLevelMax;
      setFilter('misc_filters', 'gem_level', obj);
    }
    if (gemQualityMin !== null || gemQualityMax !== null) {
      const obj = {};
      if (gemQualityMin !== null) obj.min = gemQualityMin;
      if (gemQualityMax !== null) obj.max = gemQualityMax;
      setFilter('misc_filters', 'quality', obj);
    }
    if (gemSocketsMin !== null && gemSocketsMin > 0) {
      setFilter('misc_filters', 'gem_sockets', { min: gemSocketsMin });
    }
  } else if (spec?.isUnique && spec?.uniqueName) {
    setFilter('type_filters', 'rarity', { option: 'unique' });
  } else if (spec?.category && rules.categoryById.has(spec.category)) {
    setFilter('type_filters', 'category', { option: tradeCategoryOption(spec.category) });
  }
  if (!isGemMode && rarity) setFilter('type_filters', 'rarity', { option: rarity });

  const minIlvl = !isGemMode && spec?.minIlvl !== null && spec?.minIlvl !== undefined && spec?.minIlvl !== '' ? Number(spec.minIlvl) : null;
  if (Number.isFinite(minIlvl) && minIlvl > 0) {
    setFilter('type_filters', 'ilvl', { min: Math.floor(minIlvl) });
  }

  if (spec?.corrupted === 'true' || spec?.corrupted === true) {
    setFilter('misc_filters', 'corrupted', { option: 'true' });
  } else if (spec?.corrupted === 'false' || spec?.corrupted === false) {
    setFilter('misc_filters', 'corrupted', { option: 'false' });
  }

  const priceMax = spec?.priceMax !== null && spec?.priceMax !== undefined && spec?.priceMax !== '' ? Number(spec.priceMax) : null;
  const rawCurrency = String(spec?.currency ?? '').trim().toLowerCase();
  const resolvedCurrency = (rawCurrency && rawCurrency !== 'any' && rules.currencies.some(c => c.id === rawCurrency))
    ? rawCurrency
    : null;
  if (Number.isFinite(priceMax) && priceMax > 0) {
    const priceObj = { max: priceMax };
    if (resolvedCurrency) priceObj.option = resolvedCurrency;
    setFilter('trade_filters', 'price', priceObj);
  } else if (resolvedCurrency) {
    setFilter('trade_filters', 'price', { option: resolvedCurrency });
  }

  const innerQuery = {
    status: { option: spec?.statusOption === 'available' ? 'available' : (realmCfg.defaultStatusOption || 'securable') },
    stats: statsPayload,
  };

  if (isGemMode) {
    if (spec?.gemName && String(spec.gemName).trim()) {
      innerQuery.type = String(spec.gemName).trim();
    }
  } else if (spec?.isUnique && spec?.uniqueName) {
    innerQuery.name = String(spec.uniqueName).trim();
    if (spec?.baseName) innerQuery.type = String(spec.baseName).trim();
  } else if (spec?.limitBaseType && spec?.baseName) {
    innerQuery.type = String(spec.baseName).trim();
  }

  if (Object.keys(filtersBlock).length) {
    innerQuery.filters = filtersBlock;
  }

  const queryPayload = {
    query: innerQuery,
    sort: sortObj,
  };

  const { portalUrl, prefillUrl, tradeUrl } = realmAdapter.buildUrls(league, hasBlockingErrors ? null : queryPayload);
  const prefillVerified = realmAdapter.prefillVerified;

  if (!prefillVerified) {
    warnings.push(`${realmCfg.label?.cn || realmCfg.id} 尚未完成官方页面预填实测，已提供官方市集入口与可复制筛选清单。`);
  }

  const copyChecklist = buildCopyChecklist(
    {
      ...spec,
      rarity,
      isGem: isGemMode,
      gemLevelMin,
      gemLevelMax,
      gemQualityMin,
      gemQualityMax,
      gemSocketsMin,
      equipmentFilters,
      currency: resolvedCurrency || '',
      league,
      slug: target.slug,
      statGroupType: effectiveGroupType,
      countMin: effectiveCountMin,
      countMax: effectiveCountMax,
      weightMin: effectiveWeightMin,
      weightMax: effectiveWeightMax,
      sort: effectiveSort,
    },
    groupedRender,
    realmCfg,
    rules,
    lang,
  );

  return {
    schemaVersion: TRADE_FILTER_SCHEMA_VERSION,
    rulesVersion: rules.rulesVersion,
    mappingVersion: db.mappingVersion,
    mappingFingerprint: db.fingerprint,
    gamePatch: db.gamePatch,
    realm: realmId,
    league,
    prefillVerified,
    ready: !requiresConfirmation,
    requiresConfirmation,
    tradeUrl: hasBlockingErrors ? null : tradeUrl,
    prefillUrl: hasBlockingErrors ? null : prefillUrl,
    portalUrl,
    queryPayload: hasBlockingErrors ? null : queryPayload,
    appliedSummary: {
      isUnique: Boolean(!isGemMode && spec?.isUnique && spec?.uniqueName),
      uniqueName: !isGemMode ? (spec?.uniqueName || null) : null,
      isGem: isGemMode,
      gemName: isGemMode ? (spec?.gemName || null) : null,
      gemLevelMin,
      gemLevelMax,
      gemQualityMin,
      gemQualityMax,
      gemSocketsMin,
      equipmentFilters,
      baseType: innerQuery.type || null,
      category: spec?.category || null,
      rarity: !isGemMode ? (rarity || null) : null,
      localPoolSlug: target.lockPoolSlug ? target.slug : null,
      minIlvl: Number.isFinite(minIlvl) ? Math.floor(minIlvl) : null,
      corrupted: spec?.corrupted ?? 'any',
      priceMax: Number.isFinite(priceMax) ? priceMax : null,
      currency: resolvedCurrency,
      statGroupType: effectiveGroupType,
      countMin: effectiveCountMin,
      countMax: effectiveCountMax,
      weightMin: effectiveWeightMin,
      weightMax: effectiveWeightMax,
      sort: effectiveSort,
      statGroupCount: statsPayload.length,
      prefixCount: enabledPrefixCount,
      suffixCount: enabledSuffixCount,
      maxAffixPerSide,
      stats: appliedStats.map(({ id, hybridGroupId, domain, group, groupRole, effectiveGroup, isFixedOption, texts, min, max, weight, option }) => ({
        id, domain, group, groupRole, effectiveGroup,
        ...(hybridGroupId ? { hybridGroupId } : {}),
        ...(isFixedOption ? { isFixedOption: true } : {}),
        texts, min, max, weight,
        ...(option != null ? { option } : {}),
      })),
    },
    unresolvedFilters,
    feasibilityIssues,
    warnings,
    copyChecklist,
  };
}

/**
 * Open batch API: accepts a list of items (either raw build/snapshot items or pre-edited
 * poe2-trade-filter/1.0 specs) and returns structured drafts + official Trade2 URLs for all of them.
 */
export function compileTradeBatch(batchSpec, ctx = {}) {
  const db = loadTradeMapping(ctx);
  const realm = String(batchSpec?.realm || 'intl').toLowerCase();
  const league = batchSpec?.league || null;
  const currency = batchSpec?.currency ?? '';
  const relaxPct = batchSpec?.relaxPct ?? 100;
  const allowDropUnresolved = Boolean(batchSpec?.allowDropUnresolved);
  const lang = batchSpec?.lang || 'cn';
  const items = Array.isArray(batchSpec?.items) ? batchSpec.items : [];

  const results = items.map((entry, index) => {
    const fallbackId = entry?.id || entry?.item?.id || `batch_${index + 1}`;
    const fallbackSlot = entry?.slotKey || entry?.item?.slotKey || null;
    const fallbackLabel = entry?.label || entry?.uniqueName || entry?.baseName || entry?.item?.title || entry?.item?.baseName || entry?.category || `装备 #${index + 1}`;
    try {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        throw new Error('批量条目必须是对象。');
      }
      const unwrapped = entry?.spec && typeof entry.spec === 'object' ? { ...entry.spec, label: entry.label ?? entry.spec.label, id: entry.id ?? entry.spec.id, slotKey: entry.slotKey ?? entry.spec.slotKey } : entry;
      if (unwrapped?.schemaVersion && unwrapped.schemaVersion !== TRADE_FILTER_SCHEMA_VERSION) {
        throw new Error(`不支持的筛选协议版本：${unwrapped.schemaVersion}`);
      }
      const isFilterSpec = Boolean(
        unwrapped?.schemaVersion === TRADE_FILTER_SCHEMA_VERSION
        || unwrapped?.stats !== undefined
        || (entry?.spec && typeof entry.spec === 'object'),
      );
      if (isFilterSpec) {
        const hasEffectiveTarget = Boolean(
          (typeof unwrapped.category === 'string' && unwrapped.category.trim())
          || (typeof unwrapped.rarity === 'string' && unwrapped.rarity.trim())
          || (unwrapped.isUnique === true && typeof unwrapped.uniqueName === 'string' && unwrapped.uniqueName.trim())
          || (unwrapped.isGem === true && typeof unwrapped.gemName === 'string' && unwrapped.gemName.trim())
          || (unwrapped.limitBaseType === true && typeof unwrapped.baseName === 'string' && unwrapped.baseName.trim())
          || (unwrapped.equipmentFilters && Object.keys(unwrapped.equipmentFilters).length)
          || (Array.isArray(unwrapped.stats) && unwrapped.stats.some(row => !row || typeof row !== 'object' || Array.isArray(row) || row.enabled !== false))
          || (unwrapped.stats !== undefined && !Array.isArray(unwrapped.stats)),
        );
        if (!hasEffectiveTarget) {
          throw new Error('批量筛选条目缺少生效的检索目标（category / 启用暗金 / 启用宝石 / 限定底材 / 已勾选词条至少需有一项生效）。');
        }
      } else {
        const rawItem = unwrapped?.item ?? unwrapped;
        const looksLikeItem = Boolean(
          rawItem && typeof rawItem === 'object' && !Array.isArray(rawItem) && (
            rawItem.raw || rawItem.type || rawItem.baseName || rawItem.title || rawItem.name
            || rawItem.affixData || rawItem.affixes || rawItem.implicitMods || rawItem.explicitMods
          ),
        );
        if (!looksLikeItem) {
          throw new Error('批量条目缺少有效的筛选条件或装备数据。');
        }
      }
      const draft = isFilterSpec
        ? { realm, league, currency, ...unwrapped, lang: unwrapped.lang || lang }
        : buildTradeDraftFromItem(unwrapped?.item ?? unwrapped, {
            side: unwrapped?.side || 'current',
            slotKey: unwrapped?.slotKey || unwrapped?.item?.slotKey || null,
            realm: unwrapped?.realm || realm,
            league: unwrapped?.league || league,
            relaxPct: unwrapped?.relaxPct ?? relaxPct,
            ctx,
          });

      if (entry?.priceMax != null && draft.priceMax == null) draft.priceMax = entry.priceMax;
      if (entry?.currency) draft.currency = entry.currency;
      if (allowDropUnresolved) draft.allowDropUnresolved = true;

      const linkResult = compileTradeLink({ ...draft, lang }, ctx);
      const sum = linkResult.appliedSummary;
      const hasEffectiveCompiledTarget = Boolean(
        sum && (
          (Array.isArray(sum.stats) && sum.stats.length > 0)
          || sum.category
          || sum.rarity
          || sum.isUnique
          || sum.isGem
          || sum.baseType
          || Object.keys(sum.equipmentFilters ?? {}).length
        ),
      );
      if (linkResult.ready && !hasEffectiveCompiledTarget) {
        throw new Error('所有词条均无法解析且未指定装备或宝石目标，已阻止生成无条件搜索链接。');
      }
      return {
        index,
        ok: true,
        error: null,
        id: entry?.id || draft.source?.itemId || fallbackId,
        slotKey: entry?.slotKey || draft.source?.slotKey || fallbackSlot,
        label: entry?.label || draft.uniqueName || draft.baseName || draft.category || fallbackLabel,
        draft,
        linkResult,
      };
    } catch (error) {
      const msg = error?.message || '该条目筛选编译失败。';
      return {
        index,
        ok: false,
        error: msg,
        id: fallbackId,
        slotKey: fallbackSlot,
        label: fallbackLabel,
        draft: null,
        linkResult: {
          ready: false,
          error: msg,
          unresolvedFilters: [],
          feasibilityIssues: [],
          warnings: [msg],
        },
      };
    }
  });

  const readyCount = results.filter(r => r.ok && r.linkResult?.ready).length;
  const failedCount = results.filter(r => !r.ok).length;
  const firstOkLeague = results.find(r => r.ok && r.linkResult?.league)?.linkResult?.league;
  return {
    schemaVersion: TRADE_BATCH_SCHEMA_VERSION,
    mappingVersion: db.mappingVersion,
    gamePatch: db.gamePatch,
    generatedAt: new Date().toISOString(),
    realm,
    league: firstOkLeague || league || 'Standard',
    summary: {
      total: results.length,
      readyCount,
      failedCount,
      needsAttentionCount: results.length - readyCount,
    },
    items: results,
  };
}

/**
 * Provides verified Trade2 affix links, gem catalog, and version stamps for hydrating
 * poe2-build-snapshot/1.0 / poe2-analysis-bundle/1.0 without coupling analysis-snapshot.mjs to trade-search.mjs.
 */
export function getSnapshotHydrationContext(ctx = {}) {
  const db = loadTradeMapping(ctx);
  const rules = loadTradeRules(ctx);
  const gemCatalog = loadGemCatalog(ctx);
  const passiveLinksByTreeVersion = {};
  for (const version of PASSIVE_TREE_VERSIONS) {
    const passiveLinksByNodeId = new Map();
    const links = getVerifiedFourDomainLinks({ baseRoot: ctx.baseRoot, dataDir: ctx.dataDir, treeVersion: version });
    for (const [idStr, meta] of Object.entries(links?.passives ?? {})) {
      const id = Number(idStr);
      if (!Number.isFinite(id)) continue;
      const slug = meta?.poe2dbSlug || null;
      passiveLinksByNodeId.set(id, {
        name: meta?.name ?? null,
        poe2dbId: slug,
        poe2dbSlug: slug,
        dbUrls: slug ? buildPoE2DBUrls(slug) : null,
        tradeOptionIds: Array.isArray(meta?.tradeOptionIds) && meta.tradeOptionIds.length ? meta.tradeOptionIds : null,
      });
    }
    passiveLinksByTreeVersion[version] = passiveLinksByNodeId;
  }
  return {
    affixLinks: db.affixLinks ?? null,
    gemsById: gemCatalog.byGemId ?? null,
    gemsByName: gemCatalog.byName ?? null,
    passiveLinksByNodeId: passiveLinksByTreeVersion['0_5']?.size ? passiveLinksByTreeVersion['0_5'] : null,
    passiveLinksByTreeVersion,
    dataVersions: {
      rulesVersion: rules.rulesVersion ?? null,
      mappingVersion: db.mappingVersion ?? null,
      mappingFingerprint: db.fingerprint ?? null,
      affixLinksCreatedAt: db.affixLinksCreatedAt ?? null,
    },
  };
}
