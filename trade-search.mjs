import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { smartFetch } from './net-fetch.mjs';
import { lookupStatTierLadder, resolveSlugsForTradeTarget } from './mod-affixes.mjs';
import {
  getMaxAffixPerSideFromRules,
  getRealmAdapter,
  loadTradeRules,
  registerFeasibilityRule,
  reloadTradeRules,
  runFeasibilityPipeline,
  stripBaseNamePrefix,
} from './trade-rules.mjs';

export { registerFeasibilityRule };

export const TRADE_FILTER_SCHEMA_VERSION = 'poe2-trade-filter/1.0';
export const TRADE_BATCH_SCHEMA_VERSION = 'poe2-trade-batch/1.0';

const mappingCache = new Map();
const uniquesIndexCache = new Map();
const basesIndexCache = new Map();
let liveLeagueCache = { fetchedAt: 0, realms: {} };

export function reloadTradeMapping() {
  mappingCache.clear();
  uniquesIndexCache.clear();
  basesIndexCache.clear();
  liveLeagueCache = { fetchedAt: 0, realms: {} };
  reloadTradeRules();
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

  const candidates = [
    dataDir ? join(dataDir, '.l10n-cache', 'bases-index.json.gz') : null,
    baseRoot ? join(baseRoot, 'l10n', 'bases-index.json.gz') : null,
  ].filter(Boolean);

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
    categoryCounts[b.cat] = (categoryCounts[b.cat] || 0) + 1;
    return {
      name: b.n,
      names: { en: b.n, tw: b.tw || b.n, cn: b.cn || b.tw || b.n },
      category: b.cat,
      subType: b.sub || 'default',
      slug: b.slug || null,
      lvl: b.lvl ?? 0,
      ar: b.ar ?? null,
      ev: b.ev ?? null,
      es: b.es ?? null,
      blk: b.blk ?? null,
      sp: b.sp ?? null,
      dmg: b.dmg ?? null,
      aps: b.aps ?? null,
      crit: b.crit ?? null,
      imp: b.imp ?? null,
      searchBlob: [b.n, b.tw, b.cn, b.imp].filter(Boolean).join(' ').toLowerCase(),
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
    filtered = filtered.filter(b => tokens.every(tok => b.searchBlob.includes(tok)));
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

function loadUniquesIndex({ baseRoot, dataDir = baseRoot } = {}) {
  const key = `${baseRoot ?? ''}|${dataDir ?? ''}`;
  if (uniquesIndexCache.has(key)) return uniquesIndexCache.get(key);

  const candidates = [
    dataDir ? join(dataDir, '.l10n-cache', 'uniques-index.json.gz') : null,
    baseRoot ? join(baseRoot, 'l10n', 'uniques-index.json.gz') : null,
  ].filter(Boolean);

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

  const byNameLower = new Map();
  const uniques = payload.uniques.map(u => {
    const rec = {
      name: u.n,
      names: { en: u.n, tw: u.tw || u.n, cn: u.cn || u.tw || u.n },
      baseName: u.b,
      bases: { en: u.b, tw: u.btw || u.b, cn: u.bcn || u.btw || u.b },
      category: u.cat || null,
      imp: Array.isArray(u.imp) ? u.imp : [],
      exp: Array.isArray(u.exp) ? u.exp : [],
      searchBlob: [u.n, u.tw, u.cn, u.b, u.btw, u.bcn].filter(Boolean).join(' ').toLowerCase(),
    };
    byNameLower.set(u.n.toLowerCase(), rec);
    if (u.tw) byNameLower.set(u.tw.toLowerCase(), rec);
    if (u.cn) byNameLower.set(u.cn.toLowerCase(), rec);
    return rec;
  });

  const exclByStatId = new Map(Object.entries(payload.exclByStatId ?? {}));
  const exclBySkel = new Map(Object.entries(payload.exclBySkel ?? {}));

  const compiled = {
    indexVersion: payload.indexVersion || '1.0.0',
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
    const byId = allMods.find(m => m.statId === statId);
    if (byId) return byId;
  }
  if (skel) {
    const bySkel = allMods.find(m => normalizeSkeleton(m.en) === skel);
    if (bySkel) return bySkel;
  }
  return null;
}

function normalizeSkeleton(text) {
  return String(text ?? '')
    .replace(/\[([^|\]]+)\|([^\]]+)\]/g, '$2')
    .replace(/\[([^\]]+)\]/g, '$1')
    .replace(/\r?\n/g, ' ')
    .replace(/[—–]/g, '-')
    .replace(/\(Local\)/gi, '')
    .replace(/(?<![A-Za-z0-9_])[+-]?\d+(?:\.\d+)?(?![A-Za-z0-9_])/g, '#')
    .replace(/\+#/g, '#')
    .replace(/#/g, ' # ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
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

function validateMappingPayload(payload) {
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

  const candidates = [
    dataDir ? [join(dataDir, '.l10n-cache', 'trade2-mapping.json.gz'), 'cache'] : null,
    baseRoot ? [join(baseRoot, 'l10n', 'trade2-mapping.json.gz'), 'builtin'] : null,
  ].filter(Boolean);

  let payload = null;
  let source = 'none';
  for (const [filePath, tag] of candidates) {
    if (!existsSync(filePath)) continue;
    try {
      const parsed = JSON.parse(gunzipSync(readFileSync(filePath)).toString('utf8'));
      if (validateMappingPayload(parsed)) {
        payload = parsed;
        source = tag;
        break;
      }
    } catch { /* fall through to next valid mapping */ }
  }

  if (!payload) {
    payload = buildFallbackFromPob2Meta(installRoot);
    if (payload) source = 'pob2-fallback';
  }
  if (!payload) {
    throw new Error('无法加载 Trade2 市集词条映射包（l10n/trade2-mapping.json.gz）。');
  }

  const byId = new Map();
  const bySkeleton = new Map();
  const searchable = [];

  for (const raw of payload.stats) {
    const isLocal = /\(Local\)/i.test(raw.en);
    const skel = normalizeSkeleton(raw.en);
    const texts = {
      en: raw.en,
      tw: raw.tw || raw.en,
      cn: raw.cn || raw.tw || raw.en,
    };
    const aliases = Array.isArray(raw.a) ? raw.a : [];
    const entry = {
      id: raw.id,
      domain: raw.d || 'explicit',
      isLocal,
      skeleton: skel,
      texts,
      aliases,
      options: Array.isArray(raw.opt) ? raw.opt : null,
      searchBlob: [raw.id, texts.en, texts.tw, texts.cn, ...aliases].join(' ').toLowerCase(),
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
    mappingVersion: payload.mappingVersion || '1.0.0',
    gamePatch: payload.gamePatch || '1.0.0',
    updatedAt: payload.updatedAt || null,
    originSource: payload.source || null,
    statCount: searchable.length,
    realms: payload.realms,
    byId,
    bySkeleton,
    searchable,
  };
  mappingCache.set(key, compiled);
  return compiled;
}

export async function refreshLiveLeaguesIfStale(force = false) {
  const now = Date.now();
  if (!force && now - liveLeagueCache.fetchedAt < 10 * 60_000 && Object.keys(liveLeagueCache.realms).length) {
    return liveLeagueCache.realms;
  }
  const results = {};
  await Promise.all([
    ['intl', 'https://www.pathofexile.com/api/trade2/data/leagues'],
    ['tw', 'https://pathofexile.tw/api/trade2/data/leagues'],
  ].map(async ([realm, url]) => {
    try {
      const res = await smartFetch(url, { timeoutMs: 5000, retries: 0 });
      if (!res?.ok) return;
      const parsed = JSON.parse(res.body.toString('utf8'));
      const leagues = (parsed?.result ?? [])
        .filter(l => l?.id && (!l.realm || l.realm === 'poe2'))
        .map(l => ({ id: l.id, text: l.text || l.id }));
      if (leagues.length) results[realm] = leagues;
    } catch { /* keep bundled leagues */ }
  }));
  if (Object.keys(results).length) {
    liveLeagueCache = { fetchedAt: now, realms: { ...liveLeagueCache.realms, ...results } };
  }
  return liveLeagueCache.realms;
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
      defaultLeague: (leagues?.[0])?.id ?? 'Standard',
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
    baseCount: bIdx.baseCount ?? 0,
    dataBundle: {
      tradeRules: { version: rules.rulesVersion, source: rules.source },
      tradeMapping: { version: db.mappingVersion, source: db.source, count: db.statCount },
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
  if (/\bcharm\b/.test(combined)) return 'charm';
  if (/\bflask\b/.test(combined)) return 'flask';
  if (/\bhelmet/.test(combined)) return 'armour.helmet';
  if (/body\s*armour|body_armour|\bchest\b/.test(combined)) return 'armour.chest';
  if (/\bglove/.test(combined)) return 'armour.gloves';
  if (/\bboot/.test(combined)) return 'armour.boots';
  if (/\bbuckler/.test(combined)) return 'armour.buckler';
  if (/\bfocus|foci\b/.test(combined)) return 'armour.focus';
  if (/\bshield/.test(combined)) return 'armour.shield';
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

function matchAffixToTradeStats(db, affix, categoryId, rules) {
  const lines = Array.isArray(affix?.lines) && affix.lines.length
    ? affix.lines
    : (affix?.text ? [affix.text] : []);
  const actualValues = Array.isArray(affix?.values) && affix.values.length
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

  const matchedEntries = fullSkel ? (db.bySkeleton.get(fullSkel) ?? []) : [];

  if (!matchedEntries.length) {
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

  if (domainHits.length === 1) {
    const hit = domainHits[0];
    return {
      matchStatus: 'matched',
      statId: hit.id,
      domain: hit.domain,
      officialTexts: hit.texts,
      actualValues,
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

function resolveTierForMinValue(val, ladder) {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  if (!ladder?.poolChecked) return null;
  if (!ladder.available) return { status: 'unavailable' };
  const combinedCap = ladder.combinedMaxRoll ?? ladder.maxRoll;
  if (combinedCap !== null && combinedCap !== undefined && val > combinedCap) {
    return { status: 'exceeds_max', maxRoll: ladder.maxRoll, combinedMaxRoll: combinedCap };
  }
  if (ladder.maxRoll !== null && ladder.maxRoll !== undefined && val > ladder.maxRoll) {
    return {
      status: 'hybrid_stack',
      tier: 1,
      tierCount: ladder.tierCount,
      maxRoll: ladder.maxRoll,
      combinedMaxRoll: combinedCap,
      ilvlReq: ladder.tiers?.[0]?.ilvlReq ?? 1,
    };
  }
  const tiers = Array.isArray(ladder.tiers) ? ladder.tiers : [];
  if (!tiers.length) return { status: 'ok', tier: null };
  let matched = tiers[0];
  for (let i = tiers.length - 1; i >= 0; i--) {
    const t = tiers[i];
    if (t.max !== null && t.max !== undefined && t.max >= val) {
      matched = t;
      break;
    }
  }
  return {
    status: 'tier',
    tier: matched.tier,
    tierCount: ladder.tierCount,
    min: matched.min,
    max: matched.max,
    rangeText: matched.rangeText,
    ilvlReq: matched.ilvlReq,
    pool: matched.pool,
  };
}

function buildRowTierLadder(row, target, ctx = {}) {
  const uIdx = loadUniquesIndex(ctx);
  const exclusiveOwners = resolveExclusiveOwners(uIdx, row);
  const originUnique = row?.originUnique || null;

  if (target?.isUnique) {
    const uRec = target.uniqueName ? uIdx.byNameLower.get(String(target.uniqueName).toLowerCase()) : null;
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
    const isForeignByExcl = exclusiveOwners.length > 0 && !exclusiveOwners.some(o => o.en.toLowerCase() === targetEnLower);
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

  const enText = row?.officialTextByLang?.en || row?.textByLang?.en || '';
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
  const isUnique = Boolean(spec?.isUnique);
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
    const enabled = (autoDisableForeign && tierLadder.foreignUnique) ? false : row.enabled;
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
      })),
    };
  }

  const tokens = raw.split(/\s+/).filter(Boolean);
  const scored = [];
  for (const u of uIdx.uniques) {
    if (!tokens.every(tok => u.searchBlob.includes(tok))) continue;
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
    const entry = m.statId ? db.byId.get(m.statId) : null;
    const textByLang = {
      en: m.en,
      tw: entry?.texts?.tw || m.tw || m.en,
      cn: entry?.texts?.cn || m.cn || m.tw || m.en,
    };
    const baseRow = {
      rowId: `uniq_${isImp ? 'imp' : 'exp'}_${idx + 1}_${rec.name.replace(/[^a-z0-9]/gi, '').slice(0, 8)}`,
      enabled: false,
      group: isImp ? 'implicit' : 'unique',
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
      matchStatus: entry ? 'matched' : 'unmatched',
      reason: entry ? null : '此暗金默认词条暂未对应单一官方 Trade2 数值词条（按暗金名搜索时会自动包含）。',
      candidates: entry ? [{ id: entry.id, domain: entry.domain, texts: entry.texts, isLocal: entry.isLocal }] : [],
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
    names: rec.names,
    baseName: rec.baseName,
    bases: rec.bases,
    category: rec.category,
    stats,
  };
}

export function buildTradeDraftFromItem(item, {
  side = 'current',
  slotKey = null,
  realm = 'intl',
  league = null,
  relaxPct = 100,
  ctx = {},
} = {}) {
  const db = loadTradeMapping(ctx);
  const rules = loadTradeRules(ctx);
  const realmAdapter = getRealmAdapter(rules, realm, db.realms?.[realm]) || getRealmAdapter(rules, rules.defaultRealm, db.realms?.intl);
  const realmCfg = realmAdapter.config;
  const resolvedLeague = league || (liveLeagueCache.realms[realmCfg.id]?.[0] ?? realmCfg.leagues?.[0])?.id || 'Standard';
  const category = inferTradeCategory(item);
  const isUnique = item?.rarity === 'UNIQUE' || Boolean(item?.affixData?.isUnique);
  const uniqueName = isUnique ? (item?.title || item?.name || null) : null;
  const rawBaseName = item?.baseName || null;
  const baseName = rawBaseName ? stripBaseNamePrefix(rawBaseName, rules) : null;
  const slug = item?.affixData?.slug ?? item?.slug ?? null;
  const limitBaseType = isUnique || Boolean(baseName);
  const groups = item?.affixData?.groups ?? item?.affixes ?? {};

  const orderedAffixes = [
    ...(groups.implicits ?? []).map(a => ({ ...a, _group: 'implicit' })),
    ...(groups.prefixes ?? []).map(a => ({ ...a, _group: 'prefix' })),
    ...(groups.suffixes ?? []).map(a => ({ ...a, _group: 'suffix' })),
    ...(groups.others ?? []).map(a => ({ ...a, _group: isUnique ? 'unique' : 'other' })),
  ];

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
    const multiNonRange = matched.actualValues.length > 1 && !isDamageRangeLine(lineText);
    const rawMin = suggestInitialMin(matched.actualValues, lineText);
    const min = rawMin != null && ratio !== 1 ? Math.floor(rawMin * ratio) : rawMin;
    const isRune = (affix.tagKeys ?? []).includes('rune') || affix.affixType === 'rune';
    // When a single line has multiple non-range numbers and Trade2 numeric semantics cannot be inferred, prompt user explicitly instead of guessing
    let matchStatus = matched.matchStatus;
    let reason = matched.reason;
    if (matchStatus === 'matched' && multiNonRange) {
      reason = '该词条包含多个数值，官方市集单一数值筛选语义需由玩家确认后手动填写下限。';
    }
    const enabled = !isUnique && matchStatus === 'matched' && !isRune && !multiNonRange;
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
      originUnique: isUnique ? uniqueName : null,
      defaultOnUnique: isUnique,
      tagKeys: Array.isArray(affix.tagKeys) ? affix.tagKeys : [],
      tier: affix.tier ?? null,
      tierCount: affix.tierCount ?? null,
      tierLabel: affix.tierNote || affix.tierLabel || (affix.tier ? `T${affix.tier}` : null),
      rangeText: isHybridPart ? null : (affix.rangeText ?? null),
      modId: affix.modId ?? null,
      statId: matched.statId,
      domain: matched.domain,
      matchStatus,
      reason,
      candidates: matched.candidates,
      actualValues: matched.actualValues,
      min,
      max: null,
      textByLang: displayByLang,
      officialTextByLang: matched.officialTexts ?? null,
    };
    const tierLadder = buildRowTierLadder(baseRow, target, ctx);
    const group = classifyTradeRowGroup(baseRow, tierLadder, isUnique);
    return { ...baseRow, group, tierLadder };
  };

  const stats = [];
  let rowSeq = 1;
  for (const [idx, affix] of orderedAffixes.entries()) {
    const rawLines = Array.isArray(affix?.lines) && affix.lines.length
      ? affix.lines
      : (affix?.text ? [affix.text] : []);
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
      bases: item?.bases ?? { en: baseName || '', tw: baseName || '', cn: baseName || '' },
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
    currency: 'divine',
    statusOption: 'securable',
    statGroupType: 'and',
    countMin: null,
    stats,
  };
}

export function searchTradeStats(ctx, {
  query = '',
  domain = '',
  limit = 30,
  category = null,
  baseName = null,
  limitBaseType = false,
  slug = null,
  isUnique = false,
} = {}) {
  const db = loadTradeMapping(ctx);
  const uIdx = loadUniquesIndex(ctx);
  const raw = String(query ?? '').trim().toLowerCase();
  const cap = Math.min(Math.max(Number(limit) || 30, 1), 80);
  const checkSlot = Boolean(!isUnique && (category || baseName || slug));
  const enrichItem = entry => {
    const exclusiveOwners = resolveExclusiveOwners(uIdx, { statId: entry.id, officialTextByLang: entry.texts });
    const ladder = checkSlot
      ? lookupStatTierLadder(
          { rootDir: ctx.baseRoot, dataDir: ctx.dataDir, installRoot: ctx.installRoot },
          { slug, baseName, limitBaseType: Boolean(limitBaseType), category, enText: entry.texts.en, domain: entry.domain },
        )
      : null;
    const finalLadder = ladder
      ? {
          ...ladder,
          exclusiveOwners,
          foreignUnique: Boolean(exclusiveOwners.length && (!ladder.poolChecked || !ladder.available)),
          foreignOwners: (exclusiveOwners.length && (!ladder.poolChecked || !ladder.available)) ? exclusiveOwners : [],
        }
      : (exclusiveOwners.length
          ? { poolChecked: false, available: true, exclusiveOwners, foreignUnique: false, foreignOwners: [] }
          : null);
    return {
      id: entry.id,
      domain: entry.domain,
      isLocal: entry.isLocal,
      texts: entry.texts,
      aliases: entry.aliases,
      tierLadder: finalLadder,
      slotInfo: finalLadder
        ? {
            poolChecked: Boolean(finalLadder.poolChecked || finalLadder.foreignUnique),
            available: finalLadder.foreignUnique ? false : Boolean(finalLadder.available),
            affixType: finalLadder.affixType ?? null,
            maxRoll: finalLadder.maxRoll ?? null,
            combinedMaxRoll: finalLadder.combinedMaxRoll ?? null,
            tierCount: finalLadder.tierCount ?? 0,
            exclusiveOwners,
            foreignUnique: Boolean(finalLadder.foreignUnique),
          }
        : null,
    };
  };

  if (!raw) {
    const popular = db.searchable.filter(e => e.aliases.length > 0 && (!domain || e.domain === domain));
    const enriched = popular.slice(0, Math.min(popular.length, cap * 2)).map(enrichItem);
    if (checkSlot) {
      enriched.sort((a, b) => Number(Boolean(b.slotInfo?.available)) - Number(Boolean(a.slotInfo?.available)));
    }
    return {
      mappingVersion: db.mappingVersion,
      total: popular.length,
      items: enriched.slice(0, cap),
    };
  }

  const tokens = raw.split(/\s+/).filter(Boolean);
  const scored = [];
  for (const entry of db.searchable) {
    if (domain && entry.domain !== domain) continue;
    let ok = true;
    for (const tok of tokens) {
      if (!entry.searchBlob.includes(tok)) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;

    let score = 0;
    if (entry.aliases.some(a => a.toLowerCase() === raw)) score += 120;
    else if (entry.aliases.some(a => a.toLowerCase().includes(raw))) score += 70;
    if (entry.texts.en.toLowerCase() === raw || entry.texts.tw.toLowerCase() === raw || entry.texts.cn.toLowerCase() === raw) score += 100;
    else if (entry.texts.en.toLowerCase().includes(raw) || entry.texts.tw.toLowerCase().includes(raw) || entry.texts.cn.toLowerCase().includes(raw)) score += 45;
    if (entry.domain === 'explicit') score += 20;
    else if (entry.domain === 'pseudo') score += 15;
    else if (entry.domain === 'implicit' || entry.domain === 'fractured' || entry.domain === 'desecrated') score += 10;
    if (!entry.options) score += 5;
    score -= Math.min(35, Math.floor(entry.texts.en.length / 4));
    scored.push({ entry, score });
  }

  scored.sort((a, b) => b.score - a.score);
  const preSlice = scored.slice(0, Math.min(scored.length, Math.max(cap * 2, 40)));
  const enriched = preSlice.map(({ entry, score }) => {
    const item = enrichItem(entry);
    let finalScore = score;
    if (item.slotInfo?.poolChecked) {
      finalScore += item.slotInfo.available ? 18 : -12;
    }
    return { item, finalScore };
  });
  enriched.sort((a, b) => b.finalScore - a.finalScore);

  return {
    mappingVersion: db.mappingVersion,
    total: scored.length,
    items: enriched.slice(0, cap).map(x => x.item),
  };
}

function buildCopyChecklist(spec, appliedStats, realmCfg, rules, lang = 'cn') {
  const L = {
    tw: { realm: '目標服', league: '賽季', unique: '傳奇暗金', base: '底材', cat: '類別', ilvl: '物品等級', corr: '腐化狀態', corrYes: '已腐化', corrNo: '未腐化', price: '價格上限', and: '詞條條件（全部滿足）：', count: n => `詞條條件（至少滿足 ${n} 條）：`, min: '最小', max: '最大' },
    cn: { realm: '目标服', league: '赛季', unique: '传奇暗金', base: '底材', cat: '类别', ilvl: '物品等级', corr: '腐化状态', corrYes: '已腐化', corrNo: '未腐化', price: '价格上限', and: '词条条件（全部满足）：', count: n => `词条条件（至少满足 ${n} 条）：`, min: '最小', max: '最大' },
    en: { realm: 'Realm', league: 'League', unique: 'Unique', base: 'Base', cat: 'Category', ilvl: 'Item Level', corr: 'Corrupted', corrYes: 'Yes', corrNo: 'No', price: 'Max Price', and: 'Stat Filters (Match All):', count: n => `Stat Filters (Count >= ${n}):`, min: 'min', max: 'max' },
  }[lang] || { realm: '目标服', league: '赛季', unique: '传奇暗金', base: '底材', cat: '类别', ilvl: '物品等级', corr: '腐化状态', corrYes: '已腐化', corrNo: '未腐化', price: '价格上限', and: '词条条件（全部满足）：', count: n => `词条条件（至少满足 ${n} 条）：`, min: '最小', max: '最大' };

  const lines = [
    `${L.realm}：${realmCfg.label?.[lang] || realmCfg.id} · ${L.league}：${spec.league}`,
  ];
  if (spec.isUnique && spec.uniqueName) {
    lines.push(`${L.unique}：${spec.uniqueName}${spec.baseName ? ` (${spec.baseName})` : ''}`);
  } else {
    const catObj = rules.categoryById.get(spec.category);
    if (spec.limitBaseType && spec.baseName) lines.push(`${L.base}：${spec.baseName}`);
    else if (catObj) {
      const catLine = `${L.cat}：${catObj.labels[lang] || catObj.labels.en} (${catObj.id})`;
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
  if (spec.minIlvl != null && spec.minIlvl !== '') lines.push(`${L.ilvl}：>= ${spec.minIlvl}`);
  if (spec.corrupted === 'true') lines.push(`${L.corr}：${L.corrYes}`);
  else if (spec.corrupted === 'false') lines.push(`${L.corr}：${L.corrNo}`);
  if (spec.priceMax != null && spec.priceMax !== '') {
    const cur = rules.currencies.find(c => c.id === spec.currency);
    lines.push(`${L.price}：<= ${spec.priceMax} ${cur?.labels?.[lang] || spec.currency}`);
  }
  if (appliedStats.length) {
    lines.push(spec.statGroupType === 'count' ? L.count(spec.countMin || 1) : L.and);
    for (const s of appliedStats) {
      const bounds = [];
      if (s.min != null) bounds.push(`${L.min} ${s.min}`);
      if (s.max != null) bounds.push(`${L.max} ${s.max}`);
      const label = s.texts?.[lang] || s.texts?.en || s.id;
      lines.push(`  - [${rules.domainLabels[s.domain]?.[lang] || s.domain}] ${label}${bounds.length ? ` (${bounds.join(', ')})` : ''}`);
    }
  }
  return lines.join('\n');
}

export function compileTradeLink(spec, ctx = {}) {
  const db = loadTradeMapping(ctx);
  const rules = loadTradeRules(ctx);
  const realmId = String(spec?.realm || rules.defaultRealm || 'intl').toLowerCase();
  const realmAdapter = getRealmAdapter(rules, realmId, db.realms?.[realmId]);
  if (!realmAdapter) {
    throw new Error(`不支持的目标服务区：${realmId}`);
  }
  const realmCfg = realmAdapter.config;

  const knownLeagues = liveLeagueCache.realms[realmId]?.length ? liveLeagueCache.realms[realmId] : realmCfg.leagues;
  const league = String(spec?.league || knownLeagues?.[0]?.id || 'Standard').trim();
  const warnings = [];
  if (knownLeagues?.length && !knownLeagues.some(l => l.id === league)) {
    warnings.push(`所选赛季「${league}」不在当前映射核验列表中，官方市集可能无法识别，请确认赛季名。`);
  }

  const enabledStats = (Array.isArray(spec?.stats) ? spec.stats : []).filter(s => s && s.enabled !== false);
  const appliedStats = [];
  const unresolvedFilters = [];
  const evaluatedRows = [];
  const lang = ['tw', 'cn', 'en'].includes(spec?.lang) ? spec.lang : 'cn';
  const target = {
    isUnique: Boolean(spec?.isUnique),
    uniqueName: spec?.uniqueName || null,
    category: spec?.category || null,
    baseName: spec?.baseName || null,
    limitBaseType: Boolean(spec?.limitBaseType),
    lockPoolSlug: Boolean(spec?.lockPoolSlug),
    slug: spec?.slug || spec?.source?.slug || null,
  };
  const enabledPrefixKeys = new Set();
  const enabledSuffixKeys = new Set();

  for (const row of enabledStats) {
    const minVal = row.min !== null && row.min !== undefined && row.min !== '' ? Number(row.min) : null;
    const maxVal = row.max !== null && row.max !== undefined && row.max !== '' ? Number(row.max) : null;
    if (minVal !== null && !Number.isFinite(minVal)) {
      unresolvedFilters.push({ rowId: row.rowId, text: row.textByLang?.cn || row.textByLang?.en || row.statId, reason: '最小值不是有效数字。' });
      continue;
    }
    if (maxVal !== null && !Number.isFinite(maxVal)) {
      unresolvedFilters.push({ rowId: row.rowId, text: row.textByLang?.cn || row.textByLang?.en || row.statId, reason: '最大值不是有效数字。' });
      continue;
    }
    if (minVal !== null && maxVal !== null && minVal > maxVal) {
      unresolvedFilters.push({ rowId: row.rowId, text: row.textByLang?.cn || row.textByLang?.en || row.statId, reason: `最小值 (${minVal}) 大于最大值 (${maxVal})。` });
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

    const entry = db.byId.get(row.statId);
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

    const ladder = row.tierLadder ?? buildRowTierLadder({ ...row, domain: entry.domain, officialTextByLang: entry.texts }, target, ctx);
    const resolvedGroup = classifyTradeRowGroup({ ...row, domain: entry.domain }, ladder, target.isUnique);
    if (!target.isUnique && ['explicit', 'fractured', 'desecrated', 'crafted'].includes(entry.domain)) {
      const slotUnitKey = row.hybridGroupId || row.rowId || entry.id;
      if (resolvedGroup === 'prefix') enabledPrefixKeys.add(slotUnitKey);
      else if (resolvedGroup === 'suffix') enabledSuffixKeys.add(slotUnitKey);
    }
    const rowLabel = row.textByLang?.[lang] || entry.texts?.[lang] || entry.texts.en;
    evaluatedRows.push({ row, entry, ladder, minVal, maxVal, rowLabel });

    const valueObj = {};
    if (minVal !== null) valueObj.min = minVal;
    if (maxVal !== null) valueObj.max = maxVal;
    const filterObj = { id: entry.id };
    if (Object.keys(valueObj).length) filterObj.value = valueObj;

    appliedStats.push({
      id: entry.id,
      domain: entry.domain,
      group: resolvedGroup,
      texts: entry.texts,
      min: minVal,
      max: maxVal,
      filterObj,
    });
  }

  const enabledPrefixCount = enabledPrefixKeys.size;
  const enabledSuffixCount = enabledSuffixKeys.size;

  const requestedGroupType = spec?.statGroupType === 'count' ? 'count' : 'and';
  const requestedCountMin = Math.max(1, Math.floor(Number(spec?.countMin) || 1));
  let effectiveGroupType = requestedGroupType;
  let effectiveCountMin = null;

  if (requestedGroupType === 'count') {
    if (appliedStats.length === 0) {
      effectiveGroupType = 'and';
      effectiveCountMin = null;
      warnings.push(
        lang === 'en'
          ? 'COUNT mode has 0 active valid stat filters; switched to base/category-only search (no empty COUNT group emitted).'
          : lang === 'tw'
            ? 'COUNT 模式下目前沒有已勾選的有效詞條，已自動改為僅按底材 / 類別搜尋（不會送出空 COUNT 條件）。'
            : 'COUNT 模式下当前没有已勾选的有效词条，已自动改为仅按底材 / 类别搜索（不会送出空 COUNT 条件）。',
      );
    } else if (requestedCountMin > appliedStats.length) {
      effectiveCountMin = appliedStats.length;
      warnings.push(
        lang === 'en'
          ? `COUNT min (${requestedCountMin}) exceeds active valid stats (${appliedStats.length}); adjusted to COUNT >= ${effectiveCountMin} in both preview and official query.`
          : lang === 'tw'
            ? `COUNT 要求至少滿足 ${requestedCountMin} 條，但目前僅有 ${appliedStats.length} 條有效詞條，已同步調整為至少滿足 ${effectiveCountMin} 條（預覽與實際查詢一致）。`
            : `COUNT 要求至少满足 ${requestedCountMin} 条，但当前仅有 ${appliedStats.length} 条有效词条，已同步调整为至少满足 ${effectiveCountMin} 条（预览与实际查询一致）。`,
      );
    } else {
      effectiveCountMin = requestedCountMin;
    }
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

  const requiresConfirmation = unresolvedFilters.length > 0 && !spec?.allowDropUnresolved;

  const filtersBlock = {};
  const setFilter = (group, key, val) => {
    filtersBlock[group] ??= { filters: {} };
    filtersBlock[group].filters[key] = val;
  };

  if (spec?.isUnique && spec?.uniqueName) {
    setFilter('type_filters', 'rarity', { option: 'unique' });
  } else if (spec?.category && rules.categoryById.has(spec.category)) {
    setFilter('type_filters', 'category', { option: spec.category });
  }

  const minIlvl = spec?.minIlvl !== null && spec?.minIlvl !== undefined && spec?.minIlvl !== '' ? Number(spec.minIlvl) : null;
  if (Number.isFinite(minIlvl) && minIlvl > 0) {
    setFilter('type_filters', 'ilvl', { min: Math.floor(minIlvl) });
  }

  if (spec?.corrupted === 'true' || spec?.corrupted === true) {
    setFilter('misc_filters', 'corrupted', { option: 'true' });
  } else if (spec?.corrupted === 'false' || spec?.corrupted === false) {
    setFilter('misc_filters', 'corrupted', { option: 'false' });
  }

  const priceMax = spec?.priceMax !== null && spec?.priceMax !== undefined && spec?.priceMax !== '' ? Number(spec.priceMax) : null;
  if (Number.isFinite(priceMax) && priceMax > 0) {
    const currency = rules.currencies.some(c => c.id === spec?.currency) ? spec.currency : (rules.currencies[0]?.id || 'divine');
    setFilter('trade_filters', 'price', { option: currency, max: priceMax });
  }

  const statGroup = {
    type: effectiveGroupType,
    filters: appliedStats.map(s => s.filterObj),
  };
  if (effectiveGroupType === 'count' && effectiveCountMin != null) {
    statGroup.value = { min: effectiveCountMin };
  }

  const innerQuery = {
    status: { option: spec?.statusOption === 'available' ? 'available' : (realmCfg.defaultStatusOption || 'securable') },
    stats: [statGroup],
  };

  if (spec?.isUnique && spec?.uniqueName) {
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
    sort: { price: 'asc' },
  };

  const { portalUrl, prefillUrl, tradeUrl } = realmAdapter.buildUrls(league, queryPayload);
  const prefillVerified = realmAdapter.prefillVerified;

  if (!prefillVerified) {
    warnings.push(`${realmCfg.label?.cn || realmCfg.id} 尚未完成官方页面预填实测，已提供官方市集入口与可复制筛选清单。`);
  }

  const copyChecklist = buildCopyChecklist(
    { ...spec, league, slug: target.slug, statGroupType: effectiveGroupType, countMin: effectiveCountMin },
    appliedStats,
    realmCfg,
    rules,
    lang,
  );

  return {
    schemaVersion: TRADE_FILTER_SCHEMA_VERSION,
    rulesVersion: rules.rulesVersion,
    mappingVersion: db.mappingVersion,
    gamePatch: db.gamePatch,
    realm: realmId,
    league,
    prefillVerified,
    ready: !requiresConfirmation,
    requiresConfirmation,
    tradeUrl,
    prefillUrl,
    portalUrl,
    queryPayload,
    appliedSummary: {
      isUnique: Boolean(spec?.isUnique && spec?.uniqueName),
      uniqueName: spec?.uniqueName || null,
      baseType: innerQuery.type || null,
      category: spec?.category || null,
      localPoolSlug: target.lockPoolSlug ? target.slug : null,
      minIlvl: Number.isFinite(minIlvl) ? Math.floor(minIlvl) : null,
      corrupted: spec?.corrupted ?? 'any',
      priceMax: Number.isFinite(priceMax) ? priceMax : null,
      currency: Number.isFinite(priceMax) ? (spec?.currency || 'divine') : null,
      statGroupType: effectiveGroupType,
      countMin: effectiveCountMin,
      prefixCount: enabledPrefixCount,
      suffixCount: enabledSuffixCount,
      maxAffixPerSide,
      stats: appliedStats.map(({ id, domain, group, texts, min, max }) => ({ id, domain, group, texts, min, max })),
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
  const currency = batchSpec?.currency || 'divine';
  const relaxPct = batchSpec?.relaxPct ?? 100;
  const allowDropUnresolved = Boolean(batchSpec?.allowDropUnresolved);
  const lang = batchSpec?.lang || 'cn';
  const items = Array.isArray(batchSpec?.items) ? batchSpec.items : [];

  const results = items.map((entry, index) => {
    const fallbackId = entry?.id || entry?.item?.id || `batch_${index + 1}`;
    const fallbackSlot = entry?.slotKey || entry?.item?.slotKey || null;
    const fallbackLabel = entry?.label || entry?.uniqueName || entry?.baseName || entry?.item?.title || entry?.item?.baseName || entry?.category || `装备 #${index + 1}`;
    try {
      const unwrapped = entry?.spec && typeof entry.spec === 'object' ? { ...entry.spec, label: entry.label ?? entry.spec.label, id: entry.id ?? entry.spec.id, slotKey: entry.slotKey ?? entry.spec.slotKey } : entry;
      const isFilterSpec = unwrapped?.schemaVersion === TRADE_FILTER_SCHEMA_VERSION || Array.isArray(unwrapped?.stats);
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
