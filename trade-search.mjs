import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { smartFetch } from './net-fetch.mjs';
import { lookupStatTierLadder, resolveSlugsForTradeTarget } from './mod-affixes.mjs';

export const TRADE_FILTER_SCHEMA_VERSION = 'poe2-trade-filter/1.0';
export const TRADE_BATCH_SCHEMA_VERSION = 'poe2-trade-batch/1.0';

export const CURRENCIES = [
  { id: 'exalted', labels: { tw: '崇高石', cn: '崇高石', en: 'Exalted Orb' } },
  { id: 'divine', labels: { tw: '神聖石', cn: '神圣石', en: 'Divine Orb' } },
  { id: 'chaos', labels: { tw: '混沌石', cn: '混沌石', en: 'Chaos Orb' } },
  { id: 'alch', labels: { tw: '點金石', cn: '点金石', en: 'Orb of Alchemy' } },
  { id: 'regal', labels: { tw: '富豪石', cn: '富豪石', en: 'Regal Orb' } },
  { id: 'annul', labels: { tw: '剝離石', cn: '剥离石', en: 'Orb of Annulment' } },
];

export const CATEGORIES = [
  { id: 'armour.helmet', labels: { tw: '頭盔', cn: '头盔', en: 'Helmet' }, localGroup: 'armour' },
  { id: 'armour.chest', labels: { tw: '胸甲', cn: '胸甲', en: 'Body Armour' }, localGroup: 'armour' },
  { id: 'armour.gloves', labels: { tw: '手套', cn: '手套', en: 'Gloves' }, localGroup: 'armour' },
  { id: 'armour.boots', labels: { tw: '鞋子', cn: '鞋子', en: 'Boots' }, localGroup: 'armour' },
  { id: 'armour.shield', labels: { tw: '盾牌', cn: '盾牌', en: 'Shield' }, localGroup: 'armour' },
  { id: 'armour.focus', labels: { tw: '法器', cn: '法器', en: 'Focus' }, localGroup: 'armour' },
  { id: 'armour.buckler', labels: { tw: '輕盾', cn: '轻盾', en: 'Buckler' }, localGroup: 'armour' },
  { id: 'armour.quiver', labels: { tw: '箭袋', cn: '箭袋', en: 'Quiver' }, localGroup: 'global' },
  { id: 'accessory.amulet', labels: { tw: '項鍊', cn: '项链', en: 'Amulet' }, localGroup: 'global' },
  { id: 'accessory.ring', labels: { tw: '戒指', cn: '戒指', en: 'Ring' }, localGroup: 'global' },
  { id: 'accessory.belt', labels: { tw: '腰帶', cn: '腰带', en: 'Belt' }, localGroup: 'global' },
  { id: 'weapon.wand', labels: { tw: '法杖', cn: '法杖', en: 'Wand' }, localGroup: 'weapon' },
  { id: 'weapon.staff', labels: { tw: '長杖', cn: '长杖', en: 'Staff' }, localGroup: 'weapon' },
  { id: 'weapon.warstaff', labels: { tw: '細杖', cn: '细杖', en: 'Quarterstaff' }, localGroup: 'weapon' },
  { id: 'weapon.sceptre', labels: { tw: '權杖', cn: '权杖', en: 'Sceptre' }, localGroup: 'weapon' },
  { id: 'weapon.bow', labels: { tw: '弓', cn: '弓', en: 'Bow' }, localGroup: 'weapon' },
  { id: 'weapon.crossbow', labels: { tw: '十字弓', cn: '十字弓', en: 'Crossbow' }, localGroup: 'weapon' },
  { id: 'weapon.spear', labels: { tw: '長矛', cn: '长矛', en: 'Spear' }, localGroup: 'weapon' },
  { id: 'weapon.onemace', labels: { tw: '單手錘', cn: '单手锤', en: 'One Hand Mace' }, localGroup: 'weapon' },
  { id: 'weapon.twomace', labels: { tw: '雙手錘', cn: '双手锤', en: 'Two Hand Mace' }, localGroup: 'weapon' },
  { id: 'weapon.onesword', labels: { tw: '單手劍', cn: '单手剑', en: 'One Hand Sword' }, localGroup: 'weapon' },
  { id: 'weapon.twosword', labels: { tw: '雙手劍', cn: '双手剑', en: 'Two Hand Sword' }, localGroup: 'weapon' },
  { id: 'weapon.oneaxe', labels: { tw: '單手斧', cn: '单手斧', en: 'One Hand Axe' }, localGroup: 'weapon' },
  { id: 'weapon.twoaxe', labels: { tw: '雙手斧', cn: '双手斧', en: 'Two Hand Axe' }, localGroup: 'weapon' },
  { id: 'weapon.dagger', labels: { tw: '匕首', cn: '匕首', en: 'Dagger' }, localGroup: 'weapon' },
  { id: 'weapon.claw', labels: { tw: '爪', cn: '爪', en: 'Claw' }, localGroup: 'weapon' },
  { id: 'weapon.flail', labels: { tw: '連枷', cn: '连枷', en: 'Flail' }, localGroup: 'weapon' },
  { id: 'weapon.talisman', labels: { tw: '護符武器', cn: '魔符', en: 'Talisman' }, localGroup: 'weapon' },
  { id: 'jewel', labels: { tw: '珠寶', cn: '珠宝', en: 'Jewel' }, localGroup: 'global' },
  { id: 'flask', labels: { tw: '藥劑', cn: '药剂', en: 'Flask' }, localGroup: 'global' },
  { id: 'charm', labels: { tw: '護符', cn: '护符', en: 'Charm' }, localGroup: 'global' },
];

const categoryById = new Map(CATEGORIES.map(c => [c.id, c]));

const DOMAIN_LABELS = {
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
};

const mappingCache = new Map();
const uniquesIndexCache = new Map();
const basesIndexCache = new Map();
let liveLeagueCache = { fetchedAt: 0, realms: {} };

const BASE_SUBTYPE_META = {
  int: { order: 1, labels: { tw: '能量護盾 (INT)', cn: '能量护盾 (INT)', en: 'Energy Shield' } },
  dex: { order: 2, labels: { tw: '閃避 (DEX)', cn: '闪避 (DEX)', en: 'Evasion' } },
  str: { order: 3, labels: { tw: '護甲 (STR)', cn: '护甲 (STR)', en: 'Armour' } },
  dex_int: { order: 4, labels: { tw: '閃避 + 護盾', cn: '闪避 + 护盾', en: 'Evasion / ES' } },
  str_int: { order: 5, labels: { tw: '護甲 + 護盾', cn: '护甲 + 护盾', en: 'Armour / ES' } },
  str_dex: { order: 6, labels: { tw: '護甲 + 閃避', cn: '护甲 + 闪避', en: 'Armour / Evasion' } },
  str_dex_int: { order: 7, labels: { tw: '全防禦 (三屬性)', cn: '全防御 (三属性)', en: 'Armour / EV / ES' } },
  life: { order: 8, labels: { tw: '生命藥劑', cn: '生命药剂', en: 'Life Flask' } },
  mana: { order: 9, labels: { tw: '魔力藥劑', cn: '魔力药剂', en: 'Mana Flask' } },
  default: { order: 10, labels: { tw: '通用基底', cn: '通用基底', en: 'Standard' } },
};

export function reloadTradeMapping() {
  mappingCache.clear();
  uniquesIndexCache.clear();
  basesIndexCache.clear();
  liveLeagueCache = { fetchedAt: 0, realms: {} };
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
  const raw = String(query ?? '').trim().toLowerCase();
  const inCat = category ? idx.bases.filter(b => b.category === category) : idx.bases;

  const subMap = new Map();
  for (const b of inCat) {
    const prev = subMap.get(b.subType);
    if (!prev) {
      const meta = BASE_SUBTYPE_META[b.subType] || BASE_SUBTYPE_META.default;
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
  const liveLeagues = refreshLeagues ? await refreshLiveLeaguesIfStale(true) : liveLeagueCache.realms;
  const realms = Object.fromEntries(
    Object.entries(db.realms).map(([id, cfg]) => [
      id,
      {
        ...cfg,
        leagues: liveLeagues[id]?.length ? liveLeagues[id] : cfg.leagues,
        defaultLeague: (liveLeagues[id]?.[0] ?? cfg.leagues?.[0])?.id ?? 'Standard',
      },
    ]),
  );
  return {
    schemaVersion: TRADE_FILTER_SCHEMA_VERSION,
    mappingVersion: db.mappingVersion,
    gamePatch: db.gamePatch,
    updatedAt: db.updatedAt,
    mappingSource: db.source,
    statCount: db.statCount,
    defaultRealm: 'intl',
    realms,
    categories: CATEGORIES,
    currencies: CURRENCIES,
    domainLabels: DOMAIN_LABELS,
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

function preferredDomainsForAffix(affix) {
  const tags = new Set(affix?.tagKeys ?? []);
  const type = affix?.affixType ?? '';
  if (tags.has('fractured')) return ['fractured', 'explicit'];
  if (tags.has('desecrated')) return ['desecrated', 'explicit'];
  if (tags.has('rune') || type === 'rune') return ['rune', 'enchant', 'implicit'];
  if (tags.has('enchant') || tags.has('anoint') || type === 'enchant') return ['enchant', 'implicit'];
  if (type === 'implicit' || tags.has('implicit') || tags.has('corrupted')) return ['implicit', 'explicit'];
  return ['explicit', 'desecrated', 'fractured', 'implicit'];
}

function matchAffixToTradeStats(db, affix, categoryId) {
  const lines = Array.isArray(affix?.lines) && affix.lines.length
    ? affix.lines
    : (affix?.text ? [affix.text] : []);
  const actualValues = Array.isArray(affix?.values) && affix.values.length
    ? affix.values
    : extractNumbers(lines);

  const joined = lines.join(' ');
  const candidatesToTry = [normalizeSkeleton(joined)];
  if (lines.length > 1) {
    for (const line of lines) candidatesToTry.push(normalizeSkeleton(line));
  }

  const domains = preferredDomainsForAffix(affix);
  const localGroup = categoryById.get(categoryId)?.localGroup ?? 'global';
  const expectLocal = localGroup === 'armour' || localGroup === 'weapon';

  // Special case: armour local defence stats vs weapon local attack stats
  const isArmourLocalText = /\b(?:armour|evasion|energy shield|block chance|spirit)\b/i.test(joined);
  const isWeaponLocalText = /\b(?:physical damage|attack speed|critical hit chance|accuracy rating|fire damage|cold damage|lightning damage)\b/i.test(joined)
    && !/\b(?:to attacks|with spells|spell)\b/i.test(joined);
  const preferLocalForThisMod = (localGroup === 'armour' && isArmourLocalText)
    || (localGroup === 'weapon' && isWeaponLocalText);

  let matchedEntries = [];
  for (const skel of candidatesToTry) {
    if (!skel) continue;
    const rawHits = db.bySkeleton.get(skel);
    if (rawHits?.length) {
      matchedEntries = rawHits;
      break;
    }
  }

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

function suggestInitialMin(actualValues) {
  if (!Array.isArray(actualValues) || !actualValues.length) return null;
  if (actualValues.length === 1) return actualValues[0];
  if (actualValues.length === 2) {
    return Math.round(((actualValues[0] + actualValues[1]) / 2) * 10) / 10;
  }
  return null;
}

function getMaxAffixPerSide(category) {
  return category === 'jewel' ? 2 : 3;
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

  return {
    poolSlugs,
    maxAffixPerSide: getMaxAffixPerSide(category),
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
  const realmCfg = db.realms[realm] ?? db.realms.intl;
  const resolvedLeague = league || (liveLeagueCache.realms[realmCfg.id]?.[0] ?? realmCfg.leagues?.[0])?.id || 'Standard';
  const category = inferTradeCategory(item);
  const isUnique = item?.rarity === 'UNIQUE' || Boolean(item?.affixData?.isUnique);
  const uniqueName = isUnique ? (item?.title || item?.name || null) : null;
  const rawBaseName = item?.baseName || null;
  const baseName = rawBaseName ? rawBaseName.replace(/^(?:Superior|Exceptional|Runeforged)\s+/i, '').trim() : null;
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

  const stats = orderedAffixes.map((affix, idx) => {
    const matched = matchAffixToTradeStats(db, affix, category);
    const rawMin = suggestInitialMin(matched.actualValues);
    const min = rawMin != null && ratio !== 1 ? Math.floor(rawMin * ratio) : rawMin;
    const isRune = (affix.tagKeys ?? []).includes('rune') || affix.affixType === 'rune';
    const enabled = !isUnique && matched.matchStatus === 'matched' && !isRune;
    const displayByLang = affix.linesByLang
      ? {
          tw: (affix.linesByLang.tw ?? []).join(' / '),
          cn: (affix.linesByLang.cn ?? []).join(' / '),
          en: (affix.linesByLang.en ?? []).join(' / '),
        }
      : {
          tw: matched.officialTexts?.tw || affix.text || '',
          cn: matched.officialTexts?.cn || affix.text || '',
          en: matched.officialTexts?.en || affix.text || '',
        };

    const baseRow = {
      rowId: `mod_${idx + 1}`,
      enabled,
      group: affix._group,
      affixType: affix.affixType ?? affix._group,
      originUnique: isUnique ? uniqueName : null,
      defaultOnUnique: isUnique,
      tagKeys: Array.isArray(affix.tagKeys) ? affix.tagKeys : [],
      tier: affix.tier ?? null,
      tierCount: affix.tierCount ?? null,
      tierLabel: affix.tierNote || affix.tierLabel || (affix.tier ? `T${affix.tier}` : null),
      rangeText: affix.rangeText ?? null,
      modId: affix.modId ?? null,
      statId: matched.statId,
      domain: matched.domain,
      matchStatus: matched.matchStatus,
      reason: matched.reason,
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
  });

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
    maxAffixPerSide: getMaxAffixPerSide(category),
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

function buildCopyChecklist(spec, appliedStats, realmCfg, lang = 'cn') {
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
    const catObj = categoryById.get(spec.category);
    if (spec.limitBaseType && spec.baseName) lines.push(`${L.base}：${spec.baseName}`);
    else if (catObj) lines.push(`${L.cat}：${catObj.labels[lang] || catObj.labels.en} (${catObj.id})`);
  }
  if (spec.minIlvl != null && spec.minIlvl !== '') lines.push(`${L.ilvl}：>= ${spec.minIlvl}`);
  if (spec.corrupted === 'true') lines.push(`${L.corr}：${L.corrYes}`);
  else if (spec.corrupted === 'false') lines.push(`${L.corr}：${L.corrNo}`);
  if (spec.priceMax != null && spec.priceMax !== '') {
    const cur = CURRENCIES.find(c => c.id === spec.currency);
    lines.push(`${L.price}：<= ${spec.priceMax} ${cur?.labels?.[lang] || spec.currency}`);
  }
  if (appliedStats.length) {
    lines.push(spec.statGroupType === 'count' ? L.count(spec.countMin || 1) : L.and);
    for (const s of appliedStats) {
      const bounds = [];
      if (s.min != null) bounds.push(`${L.min} ${s.min}`);
      if (s.max != null) bounds.push(`${L.max} ${s.max}`);
      const label = s.texts?.[lang] || s.texts?.en || s.id;
      lines.push(`  - [${DOMAIN_LABELS[s.domain]?.[lang] || s.domain}] ${label}${bounds.length ? ` (${bounds.join(', ')})` : ''}`);
    }
  }
  return lines.join('\n');
}

export function compileTradeLink(spec, ctx = {}) {
  const db = loadTradeMapping(ctx);
  const realmId = String(spec?.realm || 'intl').toLowerCase();
  const realmCfg = db.realms[realmId];
  if (!realmCfg) {
    throw new Error(`不支持的目标服务区：${realmId}`);
  }

  const knownLeagues = liveLeagueCache.realms[realmId]?.length ? liveLeagueCache.realms[realmId] : realmCfg.leagues;
  const league = String(spec?.league || knownLeagues?.[0]?.id || 'Standard').trim();
  const warnings = [];
  if (knownLeagues?.length && !knownLeagues.some(l => l.id === league)) {
    warnings.push(`所选赛季「${league}」不在当前映射核验列表中，官方市集可能无法识别，请确认赛季名。`);
  }

  const enabledStats = (Array.isArray(spec?.stats) ? spec.stats : []).filter(s => s && s.enabled !== false);
  const appliedStats = [];
  const unresolvedFilters = [];
  const feasibilityIssues = [];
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
  let enabledPrefixCount = 0;
  let enabledSuffixCount = 0;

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
      if (resolvedGroup === 'prefix') enabledPrefixCount++;
      else if (resolvedGroup === 'suffix') enabledSuffixCount++;
    }
    const rowLabel = row.textByLang?.[lang] || entry.texts?.[lang] || entry.texts.en;
    if (ladder?.foreignUnique) {
      const ownerStr = (ladder.foreignOwners ?? []).slice(0, 3).map(o => o[lang] || o.en).join(' / ');
      feasibilityIssues.push({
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
      if (!ladder.available) {
        feasibilityIssues.push({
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
      } else if (minVal !== null) {
        const evalRes = resolveTierForMinValue(minVal, ladder);
        if (evalRes?.status === 'exceeds_max') {
          feasibilityIssues.push({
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

  const groupType = spec?.statGroupType === 'count' ? 'count' : 'and';
  const maxAffixPerSide = getMaxAffixPerSide(spec?.category);
  if (!target.isUnique && groupType === 'and') {
    if (enabledPrefixCount > maxAffixPerSide) {
      feasibilityIssues.unshift({
        code: 'prefix_overflow',
        severity: 'error',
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
      feasibilityIssues.unshift({
        code: 'suffix_overflow',
        severity: 'error',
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

  const requiresConfirmation = unresolvedFilters.length > 0 && !spec?.allowDropUnresolved;

  const filtersBlock = {};
  const setFilter = (group, key, val) => {
    filtersBlock[group] ??= { filters: {} };
    filtersBlock[group].filters[key] = val;
  };

  if (spec?.isUnique && spec?.uniqueName) {
    setFilter('type_filters', 'rarity', { option: 'unique' });
  } else if (spec?.category && categoryById.has(spec.category)) {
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
    const currency = CURRENCIES.some(c => c.id === spec?.currency) ? spec.currency : 'divine';
    setFilter('trade_filters', 'price', { option: currency, max: priceMax });
  }

  const statGroup = {
    type: groupType,
    filters: appliedStats.map(s => s.filterObj),
  };
  if (groupType === 'count') {
    const countMin = Math.max(1, Math.min(appliedStats.length || 1, Number(spec?.countMin) || 1));
    statGroup.value = { min: countMin };
  }

  const innerQuery = {
    status: { option: spec?.statusOption === 'available' ? 'available' : 'securable' },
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

  const encodedLeague = encodeURIComponent(league);
  const portalUrl = `${realmCfg.webBaseUrl}/${encodedLeague}`;
  const prefillUrl = `${portalUrl}?q=${encodeURIComponent(JSON.stringify(queryPayload))}`;
  const prefillVerified = Boolean(realmCfg.prefillVerified);

  if (!prefillVerified) {
    warnings.push(`${realmCfg.label.cn} 尚未完成官方页面预填实测，已提供官方市集入口与可复制筛选清单。`);
  }

  const copyChecklist = buildCopyChecklist({ ...spec, league }, appliedStats, realmCfg, lang);

  return {
    schemaVersion: TRADE_FILTER_SCHEMA_VERSION,
    mappingVersion: db.mappingVersion,
    gamePatch: db.gamePatch,
    realm: realmId,
    league,
    prefillVerified,
    ready: !requiresConfirmation,
    requiresConfirmation,
    tradeUrl: prefillVerified ? prefillUrl : portalUrl,
    prefillUrl,
    portalUrl,
    queryPayload,
    appliedSummary: {
      isUnique: Boolean(spec?.isUnique && spec?.uniqueName),
      uniqueName: spec?.uniqueName || null,
      baseType: innerQuery.type || null,
      category: spec?.category || null,
      minIlvl: Number.isFinite(minIlvl) ? Math.floor(minIlvl) : null,
      corrupted: spec?.corrupted ?? 'any',
      priceMax: Number.isFinite(priceMax) ? priceMax : null,
      currency: Number.isFinite(priceMax) ? (spec?.currency || 'divine') : null,
      statGroupType: groupType,
      countMin: statGroup.value?.min ?? null,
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
    const isFilterSpec = entry?.schemaVersion === TRADE_FILTER_SCHEMA_VERSION || Array.isArray(entry?.stats);
    const draft = isFilterSpec
      ? { realm, league, currency, ...entry, lang: entry.lang || lang }
      : buildTradeDraftFromItem(entry?.item ?? entry, {
          side: entry?.side || 'current',
          slotKey: entry?.slotKey || entry?.item?.slotKey || null,
          realm,
          league,
          relaxPct: entry?.relaxPct ?? relaxPct,
          ctx,
        });

    if (entry?.priceMax != null && draft.priceMax == null) draft.priceMax = entry.priceMax;
    if (entry?.currency) draft.currency = entry.currency;
    if (allowDropUnresolved) draft.allowDropUnresolved = true;

    const linkResult = compileTradeLink({ ...draft, lang }, ctx);
    return {
      index,
      id: entry?.id || draft.source?.itemId || `batch_${index + 1}`,
      slotKey: entry?.slotKey || draft.source?.slotKey || null,
      label: entry?.label || draft.uniqueName || draft.baseName || draft.category || `装备 #${index + 1}`,
      draft,
      linkResult,
    };
  });

  const readyCount = results.filter(r => r.linkResult.ready).length;
  return {
    schemaVersion: TRADE_BATCH_SCHEMA_VERSION,
    mappingVersion: db.mappingVersion,
    gamePatch: db.gamePatch,
    generatedAt: new Date().toISOString(),
    realm,
    league: results[0]?.linkResult?.league || league || 'Standard',
    summary: {
      total: results.length,
      readyCount,
      needsAttentionCount: results.length - readyCount,
    },
    items: results,
  };
}
