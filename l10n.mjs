import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dictCache = new Map();
let hanFoldMap;

function cleanMarkup(text) {
  return String(text ?? '')
    .replace(/\[[^|\]]+\|([^\]]+)\]/g, '$1')
    .replace(/\[([^\]]+)\]/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeKey(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function statSkeleton(text) {
  return String(text ?? '')
    .replace(/\{\d+\}/g, '#')
    .replace(/[+-]?\d+(?:\.\d+)?/g, '#')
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
    if (/\{\d+\}/.test(k) && /\{\d+\}/.test(cleaned)) {
      const skel = statSkeleton(k);
      if (skel && !bySkeleton.has(skel)) bySkeleton.set(skel, cleaned);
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

  const dict = {
    items: buildLookupMap(loadJsonEntries(join(dir, 'items.json'))),
    uniques: buildLookupMap(loadJsonEntries(join(dir, 'uniques.json'))),
    gems: buildLookupMap(loadJsonEntries(join(dir, 'gems.json'))),
    passives: buildLookupMap(loadJsonEntries(join(dir, 'passives.json'))),
    stats: buildStatIndex(loadJsonEntries(join(dir, 'stats.json'))),
  };
  dictCache.set(dir, dict);
  return dict;
}

function lookupName(dict, mapName, raw) {
  if (!dict || !raw) return null;
  const map = dict[mapName];
  return map.get(raw) ?? map.get(normalizeKey(raw)) ?? null;
}

export function translateItemNames(engineDir, installRoot, item) {
  const twDict = loadLocaleDict(engineDir, 'tw');
  const cnDict = loadLocaleDict(engineDir, 'cn');

  const enBase = item.baseName || '';
  const strippedBase = enBase.replace(/^(?:Runeforged|Exceptional|Superior)\s+/i, '');
  const isRuneforged = /^Runeforged\s+/i.test(enBase);

  let twBase = lookupName(twDict, 'items', enBase);
  if (!twBase && isRuneforged) {
    const inner = lookupName(twDict, 'items', strippedBase);
    if (inner) twBase = '符文鑄造' + inner;
  }
  let cnBase = lookupName(cnDict, 'items', enBase) || item.baseNameZh || null;
  if (!cnBase && isRuneforged) {
    const inner = lookupName(cnDict, 'items', strippedBase);
    if (inner) cnBase = '符文' + inner;
  }
  if (!cnBase && twBase) cnBase = foldToSimplified(twBase, installRoot);
  if (!twBase && cnBase) twBase = cnBase;

  const enTitle = item.title || item.name || enBase;
  let twTitle = enTitle;
  let cnTitle = item.titleZh || enTitle;

  if (item.rarity === 'UNIQUE') {
    const twU = lookupName(twDict, 'uniques', enTitle);
    const cnU = lookupName(cnDict, 'uniques', enTitle) || (item.titleZh && item.titleZh !== enTitle ? item.titleZh : null);
    twTitle = twU || cnU || enTitle;
    cnTitle = cnU || (twU ? foldToSimplified(twU, installRoot) : enTitle);
  } else if (item.rarity === 'NORMAL') {
    twTitle = twBase || enTitle;
    cnTitle = cnBase || enTitle;
  }

  return {
    names: { en: enTitle, tw: twTitle || enTitle, cn: cnTitle || enTitle },
    bases: { en: enBase, tw: twBase || enBase, cn: cnBase || enBase },
  };
}

function translateFromStatsDict(dict, text) {
  if (!dict || !text) return null;
  const lower = normalizeKey(text);
  const direct = dict.stats.exact.get(lower);
  if (direct) return direct;

  const numbers = [...text.matchAll(/([+-]?)(\d+(?:\.\d+)?)/g)].map(m => ({ sign: m[1], raw: m[2] }));
  if (!numbers.length) return null;
  const skel = statSkeleton(text);
  const template = dict.stats.bySkeleton.get(skel);
  if (!template) return null;
  let used = false;
  const rendered = template.replace(/([+-]?)\{(\d+)\}/g, (whole, tplSign, idx) => {
    const entry = numbers[Number(idx)];
    if (!entry) return whole;
    used = true;
    const sign = tplSign || entry.sign;
    return sign + entry.raw;
  });
  return used && !/\{\d+\}/.test(rendered) ? rendered : null;
}

export function translateStatFallback(engineDir, installRoot, line, lang) {
  if (!line || lang === 'en') return line;
  const dict = loadLocaleDict(engineDir, lang);
  const twDict = lang === 'cn' ? loadLocaleDict(engineDir, 'tw') : dict;

  const bonded = line.match(/^Bonded:\s*(.+)$/i);
  if (bonded) {
    const inner = translateStatFallback(engineDir, installRoot, bonded[1], lang);
    return (lang === 'tw' ? '羈絆：' : '羁绊：') + inner;
  }

  const alloc = line.match(/^Allocates\s+(.+)$/i);
  if (alloc) {
    const notable = alloc[1].trim();
    let zh = lookupName(dict, 'passives', notable);
    if (!zh && lang === 'cn') {
      const tw = lookupName(twDict, 'passives', notable);
      if (tw) zh = foldToSimplified(tw, installRoot);
    }
    return '配置 ' + (zh || notable);
  }

  const grant = line.match(/^Grants Skill:\s*Level\s+(\d+)\s+(.+)$/i);
  if (grant) {
    const skillName = grant[2].trim();
    const cleanedSkill = skillName.replace(/\s+Minion$/i, '');
    let zh = lookupName(dict, 'gems', skillName) || lookupName(dict, 'gems', cleanedSkill);
    if (!zh && lang === 'cn') {
      const tw = lookupName(twDict, 'gems', skillName) || lookupName(twDict, 'gems', cleanedSkill);
      if (tw) zh = foldToSimplified(tw, installRoot);
    }
    return (lang === 'tw' ? `賦予技能：等級 ${grant[1]} ` : `授予技能：等级 ${grant[1]} `) + (zh || skillName);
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

  const direct = translateFromStatsDict(dict, line);
  if (direct) return direct;
  if (lang === 'cn' && twDict) {
    const twHit = translateFromStatsDict(twDict, line);
    if (twHit) return foldToSimplified(twHit, installRoot);
  }
  return line;
}
