import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { activeL10nDir, l10nFileCandidates, MODS_FILE } from './l10n-store.mjs';
import { affinityClientLines, translateAffinityLine, translateJewelLine, translateLegacyLine } from './unique-l10n.mjs';

const dictCache = new Map();
const sbiCache = new Map();
const gemPackCache = new Map();
const passivePackCache = new Map();
const itemPackCache = new Map();
const runePackCache = new Map();
let hanFoldMap;

function foldAccentKey(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const poe2dbOrigins = {
  tw: 'https://poe2db.tw/tw/',
  cn: 'https://poe2db.tw/cn/',
  en: 'https://poe2db.tw/us/',
};

function cleanMarkup(text) {
  return String(text ?? '')
    .replace(/\^x[\da-f]{6}|\^\d/gi, '')
    .replace(/\[[^|\]]+\|([^\]]+)\]/g, '$1')
    .replace(/\[([^\]]+)\]/g, '$1')
    .replace(/<[\w-]+>\{([^{}]*)\}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeKey(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

// PoB may export a roll as a range, e.g. +(1-3) or (1-1.5). It binds
// to one parameter, even if a later constant in the sentence is numeric.
const statNumber = /[+-]?(?:\([+-]?\d+(?:\.\d+)?-[+-]?\d+(?:\.\d+)?\)|\d+(?:\.\d+)?)/g;
const statParameter = new RegExp(String.raw`[+-]?\{(\d+)(?::\+?d)?\}|` + statNumber.source, 'g');

function statSkeleton(text) {
  return String(text ?? '')
    .replace(statParameter, '#')
    .toLowerCase()
    .replace(/\+#/g, '#')
    .replace(/\s+/g, ' ')
    .trim();
}

function loadJsonEntries(filePath) {
  if (!existsSync(filePath)) return {};
  try {
    const data = JSON.parse(readFileSync(filePath, 'utf8'));
    return data?.entries ?? data ?? {};
  } catch {
    return {};
  }
}

function loadHanFold(installRoot) {
  if (hanFoldMap !== undefined) return hanFoldMap;
  const candidates = installRoot ? [
    join(installRoot, 'bin', 'assets', 'ssot', 'data', 'han_fold.json'),
    join(installRoot, 'assets', 'ssot', 'data', 'han_fold.json'),
  ] : [];
  const found = candidates.find(existsSync);
  if (!found) {
    hanFoldMap = null;
    return null;
  }
  try {
    const raw = JSON.parse(readFileSync(found, 'utf8'));
    hanFoldMap = raw?.entries ?? raw;
  } catch {
    hanFoldMap = null;
  }
  return hanFoldMap;
}

export function foldToSimplified(text, installRoot) {
  if (!text) return text;
  const map = loadHanFold(installRoot);
  if (!map) return text;
  let out = '';
  for (const ch of text) out += map[ch] ?? ch;
  return out;
}

function buildLookupMap(entries) {
  const exact = new Map();
  for (const [k, v] of Object.entries(entries)) {
    if (!k || !v) continue;
    const cleaned = cleanMarkup(v);
    if (!cleaned) continue;
    if (!exact.has(k)) exact.set(k, cleaned);
    const lower = normalizeKey(k);
    if (!exact.has(lower)) exact.set(lower, cleaned);
  }
  return exact;
}

function buildStatIndex(entries) {
  const exact = new Map();
  const bySkeleton = new Map();
  for (const [k, v] of Object.entries(entries)) {
    if (!k || !v) continue;
    const cleaned = cleanMarkup(v);
    if (!cleaned) continue;
    const lower = normalizeKey(k);
    if (!exact.has(lower)) exact.set(lower, cleaned);
    if (/\{\d+(?::\+?d)?\}/.test(k) && /\{\d+(?::\+?d)?\}/.test(cleaned)) {
      const skel = statSkeleton(k);
      if (!skel) continue;
      if (!bySkeleton.has(skel)) bySkeleton.set(skel, []);
      bySkeleton.get(skel).push({ source: k, template: cleaned });
    }
  }
  return { exact, bySkeleton };
}

function loadLocaleDict(engineDir, lang) {
  if (!engineDir) return null;
  const subdir = lang === 'tw' ? 'zh-rTW' : lang === 'cn' ? 'zh-rCN' : null;
  if (!subdir) return null;
  const dir = join(engineDir, 'Data', 'poe2', subdir);
  if (!existsSync(dir)) return null;
  if (dictCache.has(dir)) return dictCache.get(dir);

  const passivesRaw = loadJsonEntries(join(dir, 'passives.json'));
  const statsRaw = loadJsonEntries(join(dir, 'stats.json'));
  const dict = {
    items: buildLookupMap(loadJsonEntries(join(dir, 'items.json'))),
    uniques: buildLookupMap(loadJsonEntries(join(dir, 'uniques.json'))),
    gems: buildLookupMap(loadJsonEntries(join(dir, 'gems.json'))),
    passives: buildLookupMap(passivesRaw),
    passiveStats: buildStatIndex(passivesRaw),
    stats: buildStatIndex(statsRaw),
  };
  dictCache.set(dir, dict);
  return dict;
}

function loadStatsById(engineDir) {
  if (!engineDir) return null;
  const file = join(engineDir, 'Data', 'poe2', 'zh-rTW', 'stats_by_id.json');
  if (!existsSync(file)) return null;
  if (sbiCache.has(file)) return sbiCache.get(file);

  const byId = new Map();
  try {
    const entries = loadJsonEntries(file);
    for (const [rawKey, rawVal] of Object.entries(entries)) {
      if (!rawKey || !rawVal) continue;
      const [id, cond = '#', srcFile = ''] = rawKey.split('|');
      const text = cleanMarkup(rawVal);
      if (!id || !text) continue;
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id).push({ cond, srcFile, text });
    }
  } catch { /* ignore */ }
  sbiCache.set(file, byId);
  return byId;
}

export function clearGemPackCache() {
  dictCache.clear();
  sbiCache.clear();
  gemPackCache.clear();
  passivePackCache.clear();
  itemPackCache.clear();
  runePackCache.clear();
}

function loadPoE2DBGemPack(rootDir, dataDir = rootDir) {
  const cacheKey = `${rootDir ?? ''}|${dataDir ?? ''}`;
  if (!rootDir && !dataDir) return null;
  if (gemPackCache.has(cacheKey)) return gemPackCache.get(cacheKey);
  const candidates = l10nFileCandidates(rootDir, dataDir, MODS_FILE).map(([path]) => path);
  const map = new Map();
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    try {
      const payload = JSON.parse(gunzipSync(readFileSync(file)).toString('utf8'));
      const gems = payload?.gems;
      if (gems && typeof gems === 'object' && Object.keys(gems).length) {
        for (const [en, entry] of Object.entries(gems)) {
          const rec = { en, ...entry };
          map.set(en.toLowerCase(), rec);
          const folded = foldAccentKey(en);
          if (folded && !map.has(folded)) map.set(folded, rec);
        }
        break;
      }
    } catch { /* fall through */ }
  }
  gemPackCache.set(cacheKey, map);
  return map;
}

export function loadPoE2DBPassivePack(rootDir, dataDir = rootDir) {
  const cacheKey = `${rootDir ?? ''}|${dataDir ?? ''}`;
  if (!rootDir && !dataDir) return null;
  if (passivePackCache.has(cacheKey)) return passivePackCache.get(cacheKey);
  const candidates = l10nFileCandidates(rootDir, dataDir, MODS_FILE).map(([path]) => path);
  const map = new Map();
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    try {
      const payload = JSON.parse(gunzipSync(readFileSync(file)).toString('utf8'));
      const passives = payload?.passives;
      if (passives && typeof passives === 'object' && Object.keys(passives).length) {
        for (const [en, entry] of Object.entries(passives)) {
          const rec = { en, ...entry };
          map.set(en.toLowerCase(), rec);
          const folded = foldAccentKey(en);
          if (folded && !map.has(folded)) map.set(folded, rec);
        }
        break;
      }
    } catch { /* fall through */ }
  }
  passivePackCache.set(cacheKey, map);
  return map;
}

export function buildPoE2DBUrls(slug) {
  if (!slug) return null;
  const encoded = encodeURIComponent(slug);
  return {
    tw: poe2dbOrigins.tw + encoded,
    cn: poe2dbOrigins.cn + encoded,
    en: poe2dbOrigins.en + encoded,
  };
}

function lookupName(dict, mapName, raw) {
  if (!dict || !raw) return null;
  const map = dict[mapName];
  return map.get(raw) ?? map.get(normalizeKey(raw)) ?? null;
}

export function lookupPoE2DBItemNames(rootDir, dataDir = rootDir, { uniqueName, baseName } = {}) {
  const key = `${rootDir ?? ''}|${dataDir ?? ''}`;
  if (!itemPackCache.has(key)) {
    const uniques = new Map();
    const bases = new Map();
    for (const [path] of l10nFileCandidates(rootDir, dataDir, MODS_FILE)) {
      try {
        const payload = JSON.parse(gunzipSync(readFileSync(path)));
        for (const [id, record] of Object.entries(payload.items ?? {})) {
          if (!record.en?.name || !record.en?.base) continue;
          const uniqueKey = normalizeKey(record.en.name);
          const sameName = uniques.get(uniqueKey);
          uniques.set(uniqueKey, !uniques.has(uniqueKey) || sameName?.id === id ? { id, ...record } : null);
          const baseKey = normalizeKey(record.en.base);
          const base = bases.get(baseKey) ?? { en: record.en.base };
          for (const lang of ['tw', 'cn']) if (record[lang]?.base) {
            if (base[lang] === undefined) base[lang] = record[lang].base;
            else if (base[lang] !== record[lang].base) base[lang] = null;
          }
          bases.set(baseKey, base);
        }
        if (payload.reviewedBaseNames?.patch === payload.patch) {
          for (const [en, labels] of Object.entries(payload.reviewedBaseNames?.names ?? {})) {
            bases.set(normalizeKey(en), { en, ...labels });
          }
        }
        break;
      } catch { /* Older or unavailable packs fall back to PoB2 dictionaries. */ }
    }
    itemPackCache.set(key, { uniques, bases });
  }
  const { uniques, bases } = itemPackCache.get(key);
  const item = uniqueName ? uniques.get(normalizeKey(uniqueName)) : null;
  return {
    id: item?.id ?? null,
    names: item && { tw: item.tw?.name, cn: item.cn?.name },
    bases: baseName ? bases.get(normalizeKey(baseName)) : null,
  };
}

function stripHtmlText(html) {
  return String(html ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

function loadPoE2DBRunePack(rootDir, dataDir = rootDir) {
  const key = `${rootDir ?? ''}|${dataDir ?? ''}`;
  if (!rootDir && !dataDir) return null;
  if (runePackCache.has(key)) return runePackCache.get(key);
  const map = new Map();
  for (const [path] of l10nFileCandidates(rootDir, dataDir, MODS_FILE)) {
    if (!existsSync(path)) continue;
    try {
      const payload = JSON.parse(gunzipSync(readFileSync(path)).toString('utf8'));
      for (const sec of Object.values(payload?.classes ?? {})) {
        for (const bucket of ['socketable', 'bonded']) {
          for (const row of (sec?.[bucket] ?? [])) {
            const en = stripHtmlText(row?.n);
            if (!en) continue;
            const norm = normalizeKey(en);
            if (map.has(norm)) continue;
            const tw = stripHtmlText(row?.twName);
            const cn = stripHtmlText(row?.cnName);
            if (tw || cn) {
              map.set(norm, { en, tw: tw || en, cn: cn || tw || en });
            }
          }
        }
      }
      break;
    } catch { /* ignore */ }
  }
  runePackCache.set(key, map);
  return map;
}

export function translateRuneName(engineDir, installRoot, rawRune, rootDir = null, dataDir = rootDir) {
  const en = cleanMarkup(rawRune);
  if (!en) return null;
  const runePack = loadPoE2DBRunePack(rootDir, dataDir);
  const hit = runePack?.get(normalizeKey(en));
  if (hit) {
    return {
      en,
      tw: hit.tw || en,
      cn: hit.cn || (hit.tw ? foldToSimplified(hit.tw, installRoot) : en),
    };
  }
  const twDict = loadLocaleDict(engineDir, 'tw');
  const cnDict = loadLocaleDict(engineDir, 'cn');
  let tw = lookupName(twDict, 'items', en);
  let cn = lookupName(cnDict, 'items', en);
  if (!cn && tw) cn = foldToSimplified(tw, installRoot);
  if (!tw && cn) tw = cn;
  return { en, tw: tw || en, cn: cn || en };
}

export function translateItemNames(engineDir, installRoot, item, rootDir, dataDir = rootDir) {
  const twDict = loadLocaleDict(engineDir, 'tw');
  const cnDict = loadLocaleDict(engineDir, 'cn');

  const enBase = item.baseName || '';
  const enTitle = item.title || item.name || enBase;
  const chronicle = lookupPoE2DBItemNames(rootDir, dataDir, { uniqueName: item.rarity === 'UNIQUE' ? enTitle : null, baseName: enBase });
  const strippedBase = enBase.replace(/^(?:Runeforged|Exceptional|Superior)\s+/i, '');
  const isRuneforged = /^Runeforged\s+/i.test(enBase);

  let twBase = chronicle.bases?.tw || lookupName(twDict, 'items', enBase);
  if (!twBase && isRuneforged) {
    const inner = lookupName(twDict, 'items', strippedBase);
    if (inner) twBase = '符文鑄造' + inner;
  }
  let cnBase = chronicle.bases?.cn || lookupName(cnDict, 'items', enBase) || item.baseNameZh || null;
  if (!cnBase && isRuneforged) {
    const inner = lookupName(cnDict, 'items', strippedBase);
    if (inner) cnBase = '符文' + inner;
  }
  if (!cnBase && twBase) cnBase = foldToSimplified(twBase, installRoot);
  if (!twBase && cnBase) twBase = cnBase;

  let twTitle = enTitle;
  let cnTitle = item.titleZh || enTitle;

  if (item.rarity === 'UNIQUE') {
    const twU = chronicle.names?.tw || lookupName(twDict, 'uniques', enTitle);
    const cnU = chronicle.names?.cn || lookupName(cnDict, 'uniques', enTitle) || (item.titleZh && item.titleZh !== enTitle ? item.titleZh : null);
    twTitle = twU || cnU || enTitle;
    cnTitle = cnU || (twU ? foldToSimplified(twU, installRoot) : enTitle);
  } else if (item.rarity === 'NORMAL') {
    twTitle = twBase || enTitle;
    cnTitle = cnBase || enTitle;
  }

  return {
    poe2dbId: chronicle.id,
    names: { en: enTitle, tw: twTitle || enTitle, cn: cnTitle || enTitle },
    bases: { en: enBase, tw: twBase || enBase, cn: cnBase || enBase },
  };
}

function translateFromIndex(index, text) {
  if (!index || !text) return null;
  const lower = normalizeKey(text);
  const direct = index.exact.get(lower);
  if (direct) return direct;

  const candidates = index.bySkeleton.get(statSkeleton(text));
  if (!candidates) return null;
  // PoB parameter numbers are identities, not positions in the English text.
  // For example the duration {1} may precede the maximum {0}.
  const numbers = text.match(statNumber) ?? [];
  for (const { source, template } of candidates) {
    const tokens = [...source.matchAll(statParameter)];
    if (tokens.length !== numbers.length) continue;
    const bindings = new Map();
    const compatible = tokens.every(([literal, id], i) => {
      const value = numbers[i];
      if (id == null) return literal === value || Number(literal) === Number(value);
      if (bindings.has(id) && bindings.get(id) !== value) return false;
      bindings.set(id, value);
      return true;
    });
    if (!compatible) continue;
    const rendered = template.replace(/([+-]?)\{(\d+)(?::(\+?d))?\}/g, (whole, sign, id, format) => {
      const value = bindings.get(id);
      if (value == null) return whole;
      if (value.startsWith('-')) return value;
      if (sign || format === '+d') return (sign || '+') + value.replace(/^\+/, '');
      return value;
    });
    if (!/\{\d+[^}]*\}/.test(rendered)) return rendered;
  }
  return null;
}

export function translateJewelOption(line, lang, { rootDir, dataDir, uniqueJewel } = {}) {
  if (!rootDir || lang === 'en') return null;
  const tw = lang === 'tw';
  const skill = line.match(/^(\+(?:#|\d+|\(\d+-\d+\))) to Level of all (.+) Skills$/);
  if (skill) {
    const gem = loadPoE2DBGemPack(rootDir, dataDir)?.get(foldAccentKey(skill[2]));
    const name = gem?.[lang] || (skill[2] === 'Cloak of Darkness' && tw ? '黑暗斗篷' : null);
    if (!/\p{Script=Han}/u.test(name ?? '')) return null;
    return tw ? `全部${name}技能${skill[1]}等級` : `所有${name}技能等级 ${skill[1]}`;
  }
  const alloc = /^Allocates (.+)$/.exec(line);
  const radius = /^Passives in Radius of (.+?) can be Allocated(?: without being connected to your tree)?$/i.exec(line);
  if (!alloc && !radius && uniqueJewel !== 'Flesh Crucible') return null;
  const passive = loadPoE2DBPassivePack(rootDir, dataDir)?.get(foldAccentKey(alloc?.[1] ?? radius?.[1] ?? line));
  const name = passive?.[lang] || (lang === 'cn' && passive?.en === 'Blademaster' ? '刀剑宗师' : null);
  if (!/\p{Script=Han}/u.test(name ?? '')) return null;
  if (alloc) return '配置' + name;
  if (radius) return tw
    ? `無需與你的天賦樹相連即可配置「${name}」範圍內的天賦`
    : `无需与你的天赋树相连即可配置「${name}」范围内的天赋`;
  return passive.k === 'keystone' ? name : null;
}

function translateSingleLine(engineDir, installRoot, rawLine, lang, itemContext) {
  const line = cleanMarkup(rawLine);
  if (!line || lang === 'en') return line;
  const uniqueOption = translateLegacyLine(line, lang) ?? affinityClientLines(line)?.[lang] ?? translateAffinityLine(line, lang)
    ?? (itemContext?.uniqueJewel && (translateJewelLine(itemContext.uniqueJewel, line, lang)
      ?? translateJewelOption(line, lang, itemContext)));
  if (uniqueOption) return uniqueOption;
  const augmentSockets = line.match(/^Has (\d+) Augment Sockets?$/);
  if (augmentSockets) return lang === 'tw'
    ? `具有 ${augmentSockets[1]} 個增幅插槽` : `具有 ${augmentSockets[1]} 个增幅器插槽`;
  const dict = loadLocaleDict(engineDir, lang);
  const twDict = lang === 'cn' ? loadLocaleDict(engineDir, 'tw') : dict;

  const bonded = line.match(/^Bonded:\s*(.+)$/i);
  if (bonded) {
    const inner = translateSingleLine(engineDir, installRoot, bonded[1], lang, itemContext);
    return (lang === 'tw' ? '羈絆：' : '羁绊：') + inner;
  }

  const alloc = line.match(/^Allocates\s+(.+)$/i);
  if (alloc) {
    const stat = translateFromIndex(dict?.stats, line);
    if (stat) return stat;
    const notable = alloc[1].trim();
    let zh = lookupName(dict, 'passives', notable);
    if (!zh && lang === 'cn') {
      const tw = lookupName(twDict, 'passives', notable);
      if (tw) zh = foldToSimplified(tw, installRoot);
    }
    if (itemContext?.uniqueJewel && !/\p{Script=Han}/u.test(zh ?? '')) return line;
    return '配置 ' + (zh || notable);
  }

  const grant = line.match(/^Grants Skill:\s*(?:Level\s+(\d+)\s+)?(.+)$/i);
  if (grant) {
    const level = grant[1];
    const skillName = grant[2].trim();
    const cleanedSkill = skillName.replace(/\s+Minion$/i, '');
    let zh = lookupName(dict, 'gems', skillName) || lookupName(dict, 'gems', cleanedSkill);
    if ((!zh || zh === skillName) && itemContext?.rootDir) {
      const pack = loadPoE2DBGemPack(itemContext.rootDir, itemContext.dataDir);
      const hit = pack?.get(foldAccentKey(skillName)) || pack?.get(foldAccentKey(cleanedSkill));
      if (hit?.[lang]) zh = hit[lang];
    }
    if (!zh && lang === 'cn') {
      const tw = lookupName(twDict, 'gems', skillName) || lookupName(twDict, 'gems', cleanedSkill);
      if (tw) zh = foldToSimplified(tw, installRoot);
    }
    if (level) return (lang === 'tw' ? `賦予技能：等級 ${level} ` : `授予技能：等级 ${level} `) + (zh || skillName);
    return (lang === 'tw' ? '賦予技能：' : '授予技能：') + (zh || skillName);
  }

  const fromNothing = line.match(/^Passives in Radius of (.+?) can be Allocated(?:\s+without being connected to your tree)?$/i);
  if (fromNothing) {
    const ks = fromNothing[1].trim();
    let zh = lookupName(dict, 'passives', ks);
    if (!zh && lang === 'cn') {
      const tw = lookupName(twDict, 'passives', ks);
      if (tw) zh = foldToSimplified(tw, installRoot);
    }
    return lang === 'tw'
      ? `無需與你的天賦樹相連即可配置「${zh || ks}」範圍內的天賦`
      : `无需与你的天赋树相连即可配置「${zh || ks}」范围内的天赋`;
  }

  const direct = translateFromIndex(dict?.stats, line) || translateFromIndex(dict?.passiveStats, line);
  if (direct) return direct;
  if (lang === 'cn' && twDict) {
    const twHit = translateFromIndex(twDict.stats, line) || translateFromIndex(twDict.passiveStats, line);
    if (twHit) return foldToSimplified(twHit, installRoot);
  }
  return line;
}

export function translateStatFallback(engineDir, installRoot, line, lang, itemContext) {
  if (!line || lang === 'en') return cleanMarkup(line);
  if (line.includes('\n')) {
    return line.split(/\r?\n/).map(part => translateSingleLine(engineDir, installRoot, part, lang, itemContext)).filter(Boolean).join('\n');
  }
  return translateSingleLine(engineDir, installRoot, line, lang, itemContext);
}

export function translatePassiveNode(engineDir, installRoot, enName, enStats, { rootDir = null, dataDir = rootDir, verifiedSlug = null } = {}) {
  const twDict = loadLocaleDict(engineDir, 'tw');
  const cnDict = loadLocaleDict(engineDir, 'cn');
  const cleanName = cleanMarkup(enName);
  const passivePack = (rootDir || dataDir) ? loadPoE2DBPassivePack(rootDir, dataDir) : null;
  const dbHit = cleanName ? (passivePack?.get(cleanName.toLowerCase()) || passivePack?.get(foldAccentKey(cleanName))) : null;

  let twName = dbHit?.tw || lookupName(twDict, 'passives', cleanName);
  let cnName = dbHit?.cn || lookupName(cnDict, 'passives', cleanName);
  if (!cnName && twName) cnName = foldToSimplified(twName, installRoot);
  if (!twName && cnName) twName = cnName;

  const cleanStats = (enStats ?? []).flatMap(s => String(s ?? '').split(/\r?\n/)).map(cleanMarkup).filter(Boolean);
  const twStats = cleanStats.map(s => translateSingleLine(engineDir, installRoot, s, 'tw'));
  const cnStats = cleanStats.map((s, idx) => {
    const hit = translateSingleLine(engineDir, installRoot, s, 'cn');
    if (hit !== s) return hit;
    if (twStats[idx] && twStats[idx] !== s) return foldToSimplified(twStats[idx], installRoot);
    return s;
  });

  const poe2dbSlug = verifiedSlug || dbHit?.s || null;
  const dbUrls = poe2dbSlug ? buildPoE2DBUrls(poe2dbSlug) : null;

  return {
    names: { tw: twName || cleanName, cn: cnName || cleanName, en: cleanName },
    statsByLang: { tw: twStats, cn: cnStats, en: cleanStats },
    poe2dbSlug,
    dbUrls,
  };
}

export function translateGemName(rootDir, engineDir, installRoot, rawName, fallbackZh, tier, dataDir = rootDir, { verifiedSlug = null } = {}) {
  const en = cleanMarkup(rawName);
  if (!en) return { names: { tw: fallbackZh || '', cn: fallbackZh || '', en: '' }, slug: null, dbUrls: null };
  const pack = loadPoE2DBGemPack(rootDir, dataDir);
  const twDict = loadLocaleDict(engineDir, 'tw');
  const cnDict = loadLocaleDict(engineDir, 'cn');

  const withTier = tier && !/\s(?:I|II|III|IV|V)$/.test(en) ? `${en} ${tier}` : en;
  const hit = pack?.get(withTier.toLowerCase())
    || pack?.get(foldAccentKey(withTier))
    || pack?.get(en.toLowerCase())
    || pack?.get(foldAccentKey(en))
    || pack?.get((en + ' I').toLowerCase())
    || pack?.get(foldAccentKey(en + ' I'));

  let tw = hit?.tw || lookupName(twDict, 'gems', withTier) || lookupName(twDict, 'gems', en);
  let cn = hit?.cn || lookupName(cnDict, 'gems', withTier) || lookupName(cnDict, 'gems', en) || (fallbackZh && fallbackZh !== en ? cleanMarkup(fallbackZh) : null);
  if (!cn && tw) cn = foldToSimplified(tw, installRoot);
  if (!tw && cn) tw = cn;
  if (tier && tw && !/\s(?:I|II|III|IV|V)$/.test(tw) && !hit?.tw) tw = `${tw} ${tier}`;
  if (tier && cn && !/\s(?:I|II|III|IV|V)$/.test(cn) && !hit?.cn) cn = `${cn} ${tier}`;

  const slug = verifiedSlug || hit?.s || withTier.replace(/\s+/g, '_');
  const dbUrls = buildPoE2DBUrls(slug);
  return {
    names: { tw: tw || withTier, cn: cn || withTier, en: withTier },
    slug,
    dbUrls,
  };
}

const supportStatManual = {
  'support_varied_troops_damage_+%_final_per_different_persistent_ominion': {
    tw: '每種不同的持續性召喚物使被輔助的號令技能造成 {0}% 更多傷害',
    cn: '每种不同的持续性召唤生物使被辅助的指令技能造成 {0}% 更多伤害',
    en: 'Supported Command Skills deal {0}% more Damage per different Persistent Minion',
  },
  'support_varied_troops_damage_+%_final_per_different_persistent_minion': {
    tw: '每種不同的持續性召喚物使被輔助的號令技能造成 {0}% 更多傷害',
    cn: '每种不同的持续性召唤生物使被辅助的指令技能造成 {0}% 更多伤害',
    en: 'Supported Command Skills deal {0}% more Damage per different Persistent Minion',
  },
  'support_ground_effect_area_of_effect_+%_final_per_second': {
    tw: '被輔助技能產生的地面效果每秒增加 {0}% 更多影響範圍',
    cn: '被辅助技能产生的地面效果每秒提高 {0}% 更多影响范围',
    en: 'Ground Effects from Supported Skills have {0}% more Area of Effect per second',
  },
  'support_ground_effect_area_of_effect_+%_final_per_second_max': {
    tw: '被輔助技能產生的地面效果最多增加 {0}% 更多影響範圍',
    cn: '被辅助技能产生的地面效果最多提高 {0}% 更多影响范围',
    en: 'Ground Effects from Supported Skills have up to {0}% more Area of Effect',
  },
  chilling_ice_freezing_area_base_radius: {
    tw: '冰凍範圍基礎半徑為 {0} 公尺',
    cn: '冰冻区域基础半径为 {0} 米',
    en: 'Freezing Area base radius is {0}m',
    scale: 0.1,
  },
  chilling_ice_create_chilled_ground_on_freeze_base_duration_ms: {
    tw: '冰凍時製造冰緩地面，基礎持續 {0} 秒',
    cn: '冰冻时生成冰缓地面，基础持续 {0} 秒',
    en: 'Creates Chilled Ground on Freeze for {0}s',
    scale: 0.001,
  },
};

function pickSbiCandidate(list, numVal) {
  if (!list?.length) return null;
  const isNeg = Number.isFinite(numVal) && numVal < 0;
  const isPos = Number.isFinite(numVal) && numVal > 0;
  const scored = list.map(item => {
    let score = 0;
    const isSupportText = /被輔助|輔助/.test(item.text);
    if (isSupportText) score += 20;
    if (item.cond === '1' && isPos) score += 30;
    else if (item.cond === '1000' && numVal >= 1000) score += 35;
    else if (item.cond === '#' && isNeg) score += 25;
    else if (item.cond === '#' && !isNeg) score += 5;
    else if (item.cond === '-1' && isNeg) score += 30;
    else if (/^\d+$/.test(item.cond) && Number(item.cond) === numVal) score += 40;
    return { item, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.item ?? null;
}

function stripNumberForLabel(sentence) {
  return String(sentence ?? '')
    .replace(/[+-]?\d+(?:\.\d+)?(?:\s*(?:%|秒|公尺|米|毫秒))?/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[：:·\s]+|[：:·\s]+$/g, '')
    .trim();
}

export function translateSupportStat(engineDir, installRoot, rawLine) {
  const match = String(rawLine ?? '').match(/^(.*?):\s*(.+)$/);
  const key = (match?.[1] ?? rawLine).trim();
  const rawVal = (match?.[2] ?? '').trim();
  const numeric = /^[+-]?\d+(?:\.\d+)?$/.test(rawVal) ? Number(rawVal) : undefined;
  const statId = key.replace(/\s+/g, '_');

  const manual = supportStatManual[statId] || supportStatManual[statId.replace(/ominion/g, 'minion')];
  if (manual) {
    const scaled = numeric !== undefined && manual.scale ? Number((numeric * manual.scale).toFixed(2)) : numeric;
    const valStr = scaled !== undefined ? String(Math.abs(scaled)) : rawVal;
    const tw = manual.tw.replace(/\{0\}/g, valStr);
    const cn = manual.cn.replace(/\{0\}/g, valStr);
    const en = manual.en.replace(/\{0\}/g, valStr);
    const unit = /%/.test(key) ? '%' : (manual.scale === 0.001 ? ' 秒' : manual.scale === 0.1 ? ' 米' : '');
    return {
      key,
      numeric: scaled ?? numeric,
      unit,
      displayValue: scaled !== undefined ? `${scaled}${unit}` : rawVal,
      textByLang: { tw, cn, en },
      labelByLang: { tw: stripNumberForLabel(tw) || tw, cn: stripNumberForLabel(cn) || cn, en: stripNumberForLabel(en) || en },
    };
  }

  const sbi = loadStatsById(engineDir);
  const candidates = sbi?.get(statId) || sbi?.get(statId.replace(/ominion/g, 'minion'));
  const picked = pickSbiCandidate(candidates, numeric);
  if (picked) {
    const isMs = /_ms\b|_duration\b/i.test(statId) && /秒/.test(picked.text) && Number.isFinite(numeric) && Math.abs(numeric) >= 100;
    const isRadius = /radius/i.test(statId) && /(?:公尺|米)/.test(picked.text) && Number.isFinite(numeric) && Math.abs(numeric) >= 10;
    const scaled = isMs ? Number((numeric / 1000).toFixed(2)) : isRadius ? Number((numeric / 10).toFixed(2)) : numeric;
    const displayNum = scaled !== undefined ? String(Math.abs(scaled)) : rawVal;
    const tw = picked.text.replace(/\{0\}/g, displayNum);
    const cn = foldToSimplified(tw, installRoot)
      .replace(/召喚物|召唤物/g, '召唤生物')
      .replace(/冷卻時間恢復率|冷却时间恢复率/g, '冷却回复速度')
      .replace(/號令|号令/g, '指令');
    const unit = /%/.test(picked.text) || /%/.test(key) ? '%' : isMs ? ' 秒' : isRadius ? ' 米' : '';
    const displayValue = scaled !== undefined ? `${scaled}${unit}` : rawVal;
    return {
      key,
      numeric: scaled ?? numeric,
      unit,
      displayValue,
      textByLang: { tw, cn, en: `${key}: ${rawVal}` },
      labelByLang: { tw: stripNumberForLabel(tw) || tw, cn: stripNumberForLabel(cn) || cn, en: key },
    };
  }

  return null;
}
