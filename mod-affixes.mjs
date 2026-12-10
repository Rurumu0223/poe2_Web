import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { getArtIndexStats } from './art.mjs';
import { clearGemPackCache, foldToSimplified, translateItemNames, translateStatFallback } from './l10n.mjs';
import { fetchSingleSlug, syncL10nToDir } from './scripts/sync-poe2db.mjs';

const poe2dbOrigins = {
  tw: 'https://poe2db.tw/tw/',
  cn: 'https://poe2db.tw/cn/',
  en: 'https://poe2db.tw/us/',
};
const defaultL10nBaseUrl = 'https://github.com/Rurumu0223/poe2_Web/releases/download/l10n-latest/';
const propertyPattern = /^(?:Quality:|Item Level:|LevelReq:|Armou?r:|Evasion:|Energy Shield:|Runic Ward:|Spirit:|Sockets:|Rune:|Requirements?:|Physical Damage:|Critical Strike Chance:|Attacks per Second:|Block Chance:|Radius:|Limited to:|Charm Slots:)/i;
const metaSkipPattern = /^(?:Unique ID:|Rarity:|Item Level:|Quality:|LevelReq:|Sockets:|Rune:|Implicits:|ExplicitMods:|Locked:|Variant:|Selected Variant:|Armou?r:|Evasion:|Energy Shield:|Runic Ward:|Spirit:|Radius:|Limited to:|Charm Slots:|Physical Damage:|Critical Strike Chance:|Attacks per Second:|Block Chance:|Requirements?:)/i;
const statusLines = new Set(['corrupted', 'mirrored', 'split', 'unidentified', 'sanctified', '已腐化', '已复制', '已複製']);
const jewelSlugPattern = /^(?:Time-Lost_)?(?:Ruby|Emerald|Sapphire|Diamond)$/;

const tagI18n = {
  implicit: { tw: '基底', cn: '基底', en: 'Implicit' },
  rune: { tw: '符文', cn: '符文', en: 'Rune' },
  bonded: { tw: '羈絆', cn: '羁绊', en: 'Bonded' },
  enchant: { tw: '附魔', cn: '附魔', en: 'Enchant' },
  anoint: { tw: '塗油', cn: '涂灌', en: 'Anoint' },
  fractured: { tw: '破裂', cn: '破裂', en: 'Fractured' },
  desecrated: { tw: '褻瀆', cn: '亵渎', en: 'Desecrated' },
  crafted: { tw: '工藝', cn: '工艺', en: 'Crafted' },
  corrupted: { tw: '腐化', cn: '腐化', en: 'Corrupted' },
  corruption_upgrade: { tw: '腐化強化', cn: '腐化强化', en: 'Corrupted+' },
  custom: { tw: '自訂', cn: '自定义', en: 'Custom' },
  essence: { tw: '精髓', cn: '精华', en: 'Essence' },
  perfect_essence: { tw: '完美精髓', cn: '完美精华', en: 'Perfect Essence' },
  breach_minion: { tw: '起源·召喚', cn: '起源·召唤', en: 'Genesis Minion' },
  breach_caster: { tw: '起源·施法', cn: '起源·施法', en: 'Genesis Caster' },
  breach_otherworldly: { tw: '異界', cn: '异界', en: 'Otherworldly' },
  liquid: { tw: '精煉', cn: '精炼', en: 'Liquid' },
  destruction: { tw: '毀滅', cn: '毁灭', en: 'Destruction' },
  chronomancy: { tw: '時空', cn: '时空', en: 'Chronomancy' },
  marksman: { tw: '神射', cn: '神射', en: 'Marksman' },
  decay: { tw: '腐朽', cn: '腐朽', en: 'Decay' },
  soul: { tw: '靈魂', cn: '灵魂', en: 'Soul' },
  berserking: { tw: '狂戰', cn: '狂战', en: 'Berserking' },
  rotmother: { tw: '腐母', cn: '腐母', en: 'Rotmother' },
  socketable: { tw: '鑲嵌', cn: '镶嵌', en: 'Socketable' },
  above_t1: { tw: '超T1', cn: '超T1', en: '>T1' },
  below_min: { tw: '低於常規', cn: '低于常规', en: '<Min' },
};

const poolPriority = {
  desecrated: ['desecrated', 'normal', 'essence', 'perfect_essence', 'breach_minion', 'breach_caster', 'breach_otherworldly', 'liquid', 'destruction'],
  corrupted: ['corrupted', 'corruption_upgrade', 'normal'],
  default: [
    'normal', 'essence', 'perfect_essence', 'desecrated',
    'breach_minion', 'breach_caster', 'breach_otherworldly',
    'liquid', 'destruction', 'chronomancy', 'marksman', 'decay', 'soul', 'berserking', 'rotmother',
    'corrupted', 'corruption_upgrade',
  ],
};

const typeFallbacks = {
  Ring: 'Rings', Amulet: 'Amulets', Belt: 'Belts', Quiver: 'Quivers', Focus: 'Foci',
  Wand: 'Wands', Sceptre: 'Sceptres', Staff: 'Staves', Bow: 'Bows', Crossbow: 'Crossbows',
  Quarterstaff: 'Quarterstaves', Spear: 'Spears', Talisman: 'Talismans', Buckler: 'Bucklers',
  Charm: 'Charms', Claw: 'Claws', Dagger: 'Daggers', Flail: 'Flails', Trap: 'Traps',
  'One Handed Mace': 'One_Hand_Maces', 'Two Handed Mace': 'Two_Hand_Maces',
  'One Handed Sword': 'One_Hand_Swords', 'Two Handed Sword': 'Two_Hand_Swords',
  'One Handed Axe': 'One_Hand_Axes', 'Two Handed Axe': 'Two_Hand_Axes',
};

const dbCache = new Map();

function dbUrlsFor(name, hash = '') {
  if (!name) return null;
  const slug = encodeURIComponent(name.trim().replace(/\s+/g, '_'));
  const suffix = hash ? '#' + hash : '';
  return {
    tw: poe2dbOrigins.tw + slug + suffix,
    cn: poe2dbOrigins.cn + slug + suffix,
    en: poe2dbOrigins.en + slug + suffix,
  };
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeText(text) {
  return String(text ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(line) {
  const tags = [];
  let rest = line.trim();
  while (rest.startsWith('{')) {
    const end = rest.indexOf('}');
    if (end < 0) break;
    const rawTag = rest.slice(1, end).trim();
    const key = rawTag.split(':')[0].toLowerCase();
    if (!['range', 'tags', 'variant'].includes(key)) tags.push(key);
    rest = rest.slice(end + 1).trim();
  }
  return { tags, text: normalizeText(rest) };
}

function compileTemplate(rawStatText) {
  const rawLines = String(rawStatText ?? '')
    .split(/\r?\n/)
    .map(normalizeText)
    .filter(line => line && !/^local\s+jewel\s+effect\b/i.test(line));
  if (!rawLines.length) return null;

  const ranges = [];
  const lineRegexes = [];
  const skeletons = [];
  const lineParts = [];
  const tokenPattern = /\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)|([+-]?\d+(?:\.\d+)?)/g;

  for (const line of rawLines) {
    let pattern = '';
    let skeleton = '';
    let last = 0;
    const lineRanges = [];
    for (const match of line.matchAll(tokenPattern)) {
      const literal = line.slice(last, match.index);
      pattern += escapeRegex(literal).replace(/\\\+/g, '\\+?').replace(/\\ /g, '\\s+');
      skeleton += literal;
      if (match[1] !== undefined && match[2] !== undefined) {
        const a = Number(match[1]);
        const b = Number(match[2]);
        const pair = [Math.min(a, b), Math.max(a, b)];
        ranges.push(pair);
        lineRanges.push(pair);
        pattern += '([+-]?\\d+(?:\\.\\d+)?)';
        skeleton += '#';
      } else {
        const value = Number(match[3]);
        const pair = [value, value];
        ranges.push(pair);
        lineRanges.push(pair);
        pattern += '([+-]?\\d+(?:\\.\\d+)?)';
        skeleton += '#';
      }
      last = match.index + match[0].length;
    }
    const tail = line.slice(last);
    pattern += escapeRegex(tail).replace(/\\\+/g, '\\+?').replace(/\\ /g, '\\s+');
    skeleton += tail;
    const normSkel = skeleton.toLowerCase().replace(/\+#/g, '#').replace(/\s+/g, ' ').trim();
    lineRegexes.push(new RegExp('^' + pattern + '$', 'i'));
    skeletons.push(normSkel);
    lineParts.push({ skeleton: normSkel, ranges: lineRanges });
  }

  const maxSum = ranges.reduce((sum, [, max]) => sum + Math.abs(max), 0);
  return {
    lineCount: rawLines.length,
    lines: rawLines,
    lineRegexes,
    lineParts,
    skeletonKey: skeletons.join('\n'),
    ranges,
    maxSum,
  };
}

function lineSkeleton(text) {
  return normalizeText(text)
    .replace(/[+-]?\d+(?:\.\d+)?/g, '#')
    .toLowerCase()
    .replace(/\+#/g, '#')
    .replace(/\s+/g, ' ')
    .trim();
}

function modTrailingNum(modId) {
  const match = String(modId ?? '').match(/(\d+)$/);
  return match ? Number(match[1]) : 0;
}

function formatNumber(n) {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

function formatRangeText(ranges) {
  if (!ranges?.length) return null;
  return ranges.map(([min, max]) => min === max ? formatNumber(min) : `${formatNumber(min)}–${formatNumber(max)}`).join(' / ');
}

function computeRollPct(values, ranges) {
  if (!values?.length || !ranges?.length || values.length !== ranges.length) return null;
  const spanEntries = ranges
    .map(([min, max], index) => ({ min, max, value: values[index] }))
    .filter(item => item.max > item.min);
  if (!spanEntries.length) return null;
  const sum = spanEntries.reduce((acc, { min, max, value }) => {
    const clamped = Math.max(min, Math.min(max, value));
    return acc + (clamped - min) / (max - min);
  }, 0);
  return Math.round((sum / spanEntries.length) * 100);
}

function fillLocalizedTemplate(templateText, values) {
  if (!templateText) return null;
  const lines = String(templateText).split(/\r?\n/).map(normalizeText).filter(Boolean);
  if (!lines.length) return null;
  const tokenPattern = /\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)|([+-]?\d+(?:\.\d+)?)/g;
  const tokens = [...templateText.matchAll(tokenPattern)];
  if (!values?.length) return lines;
  if (tokens.length !== values.length) return null;
  let index = 0;
  return lines.map(line => line.replace(tokenPattern, (whole, rangeMin) => {
    const val = values[index++];
    if (val === undefined) return whole;
    const formatted = formatNumber(val);
    if (rangeMin === undefined && whole.startsWith('+') && !formatted.startsWith('-') && !formatted.startsWith('+')) {
      return '+' + formatted;
    }
    return formatted;
  }));
}

function normalizePoolRecord(raw, poolName) {
  const en = raw.en ?? raw.stat_text ?? '';
  const g = raw.g ?? raw.gen_type_id ?? 0;
  const level = Number(raw.l ?? raw.level) || 1;
  const weight = Number(raw.w ?? raw.drop_chance) || 0;
  const families = Array.isArray(raw.f) ? raw.f : (Array.isArray(raw.families) ? raw.families : []);
  const modId = raw.mod_id ?? raw.id ?? (families[0] ? `${families[0]}_${level}` : `${poolName}_${level}`);
  return {
    en,
    tw: raw.tw ?? null,
    cn: raw.cn ?? null,
    modId,
    name: raw.n ?? raw.name ?? '',
    level,
    weight,
    families,
    genTypeId: g,
  };
}

function compileClassPools(poolsObj) {
  const pools = new Map();
  for (const [poolName, rawMods] of Object.entries(poolsObj ?? {})) {
    if (!Array.isArray(rawMods) || !rawMods.length) continue;
    const grouped = new Map();
    for (const raw of rawMods) {
      const mod = normalizePoolRecord(raw, poolName);
      const compiled = compileTemplate(mod.en);
      if (!compiled) continue;
      const family = mod.families[0] || mod.modId;
      const affixType = mod.genTypeId === 1 ? 'prefix'
        : mod.genTypeId === 2 ? 'suffix'
        : mod.genTypeId === 5 ? 'corrupted'
        : mod.genTypeId === 3 ? 'corruption_upgrade'
        : 'other';
      const groupKey = `${affixType}:${family}:${compiled.skeletonKey}`;
      if (!grouped.has(groupKey)) grouped.set(groupKey, []);
      grouped.get(groupKey).push({
        modId: mod.modId,
        name: mod.name,
        level: mod.level,
        weight: mod.weight,
        pool: poolName,
        family,
        affixType,
        twTemplate: mod.tw,
        cnTemplate: mod.cn,
        idNum: modTrailingNum(mod.modId),
        ...compiled,
      });
    }

    const bySkeleton = new Map();
    const byHybridLine = new Map();
    for (const list of grouped.values()) {
      list.sort((a, b) => b.level - a.level || b.maxSum - a.maxSum || b.idNum - a.idNum);
      const tierCount = list.length;
      for (const [index, entry] of list.entries()) {
        entry.tier = index + 1;
        entry.tierCount = tierCount;
        entry.topTier = list[0];
        entry.bottomTier = list[list.length - 1];
        if (!bySkeleton.has(entry.skeletonKey)) bySkeleton.set(entry.skeletonKey, []);
        bySkeleton.get(entry.skeletonKey).push(entry);
        if (entry.lineCount > 1 && Array.isArray(entry.lineParts)) {
          for (const part of entry.lineParts) {
            if (!part.skeleton) continue;
            if (!byHybridLine.has(part.skeleton)) byHybridLine.set(part.skeleton, []);
            byHybridLine.get(part.skeleton).push({ entry, ranges: part.ranges });
          }
        }
      }
    }
    pools.set(poolName, { bySkeleton, byHybridLine });
  }
  return { pools };
}

function loadBaseToSlug(installRoot) {
  const candidates = installRoot ? [
    join(installRoot, 'bin', 'assets', 'ssot', 'data', 'poe2_craft_l10n.json.gz'),
    join(installRoot, 'assets', 'ssot', 'data', 'poe2_craft_l10n.json.gz'),
  ] : [];
  const file = candidates.find(existsSync);
  if (!file) return {};
  try {
    return JSON.parse(gunzipSync(readFileSync(file)).toString('utf8')).base_to_slug ?? {};
  } catch {
    return {};
  }
}

function loadDatabase(rootDir, installRoot, dataDir = rootDir) {
  const key = `${rootDir ?? ''}|${dataDir ?? ''}|${installRoot ?? ''}`;
  if (dbCache.has(key)) return dbCache.get(key);

  const cacheDir = dataDir ? join(dataDir, '.l10n-cache') : null;
  const builtinPath = rootDir ? join(rootDir, 'l10n', 'poe2db-mods.json.gz') : null;
  const legacyBuiltinPath = rootDir ? join(rootDir, 'data', 'poe2db-mods.json.gz') : null;
  const cachedPath = cacheDir ? join(cacheDir, 'poe2db-mods.json.gz') : null;
  const overridesPath = cacheDir ? join(cacheDir, 'overrides.json') : null;
  const fallbackCandidates = installRoot ? [
    join(installRoot, 'bin', 'assets', 'ssot', 'data', 'modsview_weights.json.gz'),
    join(installRoot, 'assets', 'ssot', 'data', 'modsview_weights.json.gz'),
  ] : [];

  let payload = null;
  let source = 'none';
  if (cachedPath && existsSync(cachedPath)) {
    try {
      payload = JSON.parse(gunzipSync(readFileSync(cachedPath)).toString('utf8'));
      source = 'cache';
    } catch { /* fall through */ }
  }
  for (const candidate of [builtinPath, legacyBuiltinPath]) {
    if (!payload && candidate && existsSync(candidate)) {
      try {
        payload = JSON.parse(gunzipSync(readFileSync(candidate)).toString('utf8'));
        source = 'builtin';
      } catch { /* fall through */ }
    }
  }
  if (!payload) {
    const fb = fallbackCandidates.find(existsSync);
    if (fb) {
      try {
        const legacy = JSON.parse(gunzipSync(readFileSync(fb)).toString('utf8'));
        const classes = {};
        for (const [slug, cls] of Object.entries(legacy.classes ?? {})) {
          classes[slug] = cls.pools ?? {};
        }
        payload = { patch: legacy.patch, updatedAt: legacy.generated_at, classes };
        source = 'pob2-fallback';
      } catch { /* ignore */ }
    }
  }

  let overrides = {};
  if (overridesPath && existsSync(overridesPath)) {
    try {
      overrides = JSON.parse(readFileSync(overridesPath, 'utf8')).classes ?? {};
    } catch { /* ignore */ }
  }

  const rawClasses = { ...(payload?.classes ?? {}), ...overrides };
  const db = {
    patch: payload?.patch ?? null,
    updatedAt: payload?.updatedAt ?? null,
    source,
    overrideSlugs: Object.keys(overrides),
    baseToSlug: loadBaseToSlug(installRoot),
    rawClasses,
    compiledClasses: new Map(),
  };
  dbCache.set(key, db);
  return db;
}

export function clearAffixCache() {
  dbCache.clear();
  clearGemPackCache();
}

export function getL10nStatus(rootDir, installRoot, dataDir = rootDir) {
  const db = loadDatabase(rootDir, installRoot, dataDir);
  const art = getArtIndexStats(rootDir, dataDir);
  return {
    patch: db.patch,
    updatedAt: db.updatedAt,
    source: db.source,
    slugCount: Object.keys(db.rawClasses).length,
    overrideSlugs: db.overrideSlugs,
    ...art,
  };
}

export async function updateL10nBundle(rootDir, installRoot, baseUrl = process.env.POE2_L10N_URL || defaultL10nBaseUrl, dataDir = rootDir) {
  const cacheDir = join(dataDir, '.l10n-cache');
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
  let remoteWorked = false;

  try {
    const manifestRes = await fetch(normalizedBase + 'l10n-manifest.json', { signal: AbortSignal.timeout(8000) });
    if (manifestRes.ok) {
      const manifest = await manifestRes.json();
      const fileName = manifest?.file || 'poe2db-mods.json.gz';
      if (manifest?.kind === 'l10n' || manifest?.sha256) {
        const res = await fetch(normalizedBase + fileName, { signal: AbortSignal.timeout(25000) });
        if (!res.ok) throw new Error(`无法下载汉化词缀包（HTTP ${res.status}）。`);
        const modsGz = Buffer.from(await res.arrayBuffer());
        if (manifest.sha256) {
          const actual = createHash('sha256').update(modsGz).digest('hex');
          if (actual !== manifest.sha256) throw new Error('汉化词缀包校验失败，已中止更新。');
        }
        JSON.parse(gunzipSync(modsGz).toString('utf8'));
        await mkdir(cacheDir, { recursive: true });
        await Promise.all([
          writeFile(join(cacheDir, 'poe2db-mods.json.gz'), modsGz),
          writeFile(join(cacheDir, 'l10n-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8'),
        ]);
        remoteWorked = true;
      }
    }
  } catch {
    // Fall back to direct poe2db.tw l10n sync when remote Release is private or unreachable.
  }

  if (!remoteWorked) {
    const db = loadDatabase(rootDir, installRoot, dataDir);
    const slugs = Object.keys(db.rawClasses);
    await syncL10nToDir(cacheDir, { slugs, log: false });
  }

  clearAffixCache();
  return { ...getL10nStatus(rootDir, installRoot, dataDir), updateMethod: remoteWorked ? 'l10n-release' : 'live-poe2db' };
}

export async function updateL10nSlug(rootDir, installRoot, slug, dataDir = rootDir) {
  if (!slug || !/^[A-Za-z0-9_-]{2,48}$/.test(slug)) {
    throw new Error('装备大类标识无效。');
  }
  const { pools } = await fetchSingleSlug(slug);
  if (!Object.keys(pools).length) {
    throw new Error(`流放编年史未返回 ${slug} 的词缀数据。`);
  }
  const cacheDir = join(dataDir, '.l10n-cache');
  const overridesPath = join(cacheDir, 'overrides.json');
  let existing = { updatedAt: null, classes: {} };
  if (existsSync(overridesPath)) {
    try {
      existing = JSON.parse(readFileSync(overridesPath, 'utf8'));
    } catch { /* reset */ }
  }
  existing.updatedAt = new Date().toISOString();
  existing.classes = { ...(existing.classes ?? {}), [slug]: pools };
  await mkdir(cacheDir, { recursive: true });
  await writeFile(overridesPath, JSON.stringify(existing), 'utf8');
  clearAffixCache();
  return getL10nStatus(rootDir, installRoot, dataDir);
}

function getCompiledClass(db, slug) {
  if (!db || !slug || !db.rawClasses[slug]) return null;
  if (!db.compiledClasses.has(slug)) {
    db.compiledClasses.set(slug, compileClassPools(db.rawClasses[slug]));
  }
  return db.compiledClasses.get(slug);
}

function resolveSlug(db, item, properties) {
  const base = normalizeText(item.baseName);
  if (db && base) {
    if (db.baseToSlug[base]) return db.baseToSlug[base];
    const stripped = base.replace(/^(?:Runeforged|Exceptional|Superior)\s+/i, '');
    if (db.baseToSlug[stripped]) return db.baseToSlug[stripped];
    const direct = base.replace(/\s+/g, '_');
    if (db.rawClasses[direct]) return direct;
  }
  if (item.type === 'Flask') {
    if (/mana/i.test(base)) return 'Mana_Flasks';
    if (/life/i.test(base)) return 'Life_Flasks';
  }
  const armourTypes = {
    'Body Armour': 'Body_Armours', Helmet: 'Helmets', Gloves: 'Gloves', Boots: 'Boots', Shield: 'Shields',
  };
  if (armourTypes[item.type]) {
    const propText = properties.join('\n');
    const attrs = [];
    if (/^Armou?r:/im.test(propText)) attrs.push('str');
    if (/^Evasion:/im.test(propText)) attrs.push('dex');
    if (/^Energy Shield:/im.test(propText)) attrs.push('int');
    if (attrs.length) {
      const candidate = `${armourTypes[item.type]}_${attrs.join('_')}`;
      if (!db || db.rawClasses[candidate]) return candidate;
    }
  }
  return typeFallbacks[item.type] ?? null;
}

function parseRawItem(item) {
  const rawLines = String(item.raw ?? '').split(/\r?\n/).map(line => line.trim());
  const properties = [];
  const runes = [];
  let itemLevel = Number(item.itemLevel) || null;
  let sanctified = false;
  let implicitCount = 0;
  let implicitIndex = -1;

  for (const [index, line] of rawLines.entries()) {
    if (!line || line.startsWith('<')) continue;
    const ilvlMatch = line.match(/^Item Level:\s*(\d+)/i);
    if (ilvlMatch) itemLevel = Number(ilvlMatch[1]);
    const runeMatch = line.match(/^Rune:\s*(.+)$/i);
    if (runeMatch) runes.push(normalizeText(runeMatch[1]));
    const impMatch = line.match(/^Implicits:\s*(\d+)/i);
    if (impMatch && implicitIndex < 0) {
      implicitCount = Number(impMatch[1]);
      implicitIndex = index;
      continue;
    }
    if (implicitIndex < 0 && propertyPattern.test(line)) {
      properties.push(line);
    }
  }

  const implicitEntries = [];
  const explicitEntries = [];
  const allMods = [];

  if (implicitIndex >= 0) {
    let remainingImplicits = implicitCount;
    for (let i = implicitIndex + 1; i < rawLines.length; i++) {
      const rawLine = rawLines[i];
      if (!rawLine || rawLine.startsWith('<')) continue;
      if (statusLines.has(rawLine.toLowerCase())) {
        if (rawLine.toLowerCase() === 'sanctified') sanctified = true;
        continue;
      }
      const { tags, text } = stripTags(rawLine);
      if (!text) continue;
      if (remainingImplicits > 0) {
        remainingImplicits--;
        implicitEntries.push({ raw: rawLine, tags, text });
        allMods.push(rawLine);
      } else if (explicitEntries.length && /^without being connected to your tree\b/i.test(text)) {
        explicitEntries[explicitEntries.length - 1].text += ' ' + text;
        explicitEntries[explicitEntries.length - 1].raw += ' ' + rawLine;
        allMods[allMods.length - 1] += ' ' + rawLine;
      } else {
        explicitEntries.push({ raw: rawLine, tags, text });
        allMods.push(rawLine);
      }
    }
  } else {
    const firstMod = rawLines.findIndex(line => /^ExplicitMods:/i.test(line));
    for (let i = firstMod < 0 ? 2 : firstMod + 1; i < rawLines.length; i++) {
      const rawLine = rawLines[i];
      if (!rawLine || rawLine.startsWith('<') || metaSkipPattern.test(rawLine)) continue;
      if (rawLine === item.baseName || rawLine === item.title) continue;
      if (statusLines.has(rawLine.toLowerCase())) {
        if (rawLine.toLowerCase() === 'sanctified') sanctified = true;
        continue;
      }
      const { tags, text } = stripTags(rawLine);
      if (!text) continue;
      explicitEntries.push({ raw: rawLine, tags, text });
      allMods.push(rawLine);
    }
  }

  return { properties, mods: allMods, implicitEntries, explicitEntries, runes, itemLevel, sanctified };
}

function matchEntryValues(entry, texts) {
  if (entry.lineCount !== texts.length) return null;
  const values = [];
  for (let i = 0; i < texts.length; i++) {
    const match = texts[i].match(entry.lineRegexes[i]);
    if (!match) return null;
    for (let j = 1; j < match.length; j++) values.push(Number(match[j]));
  }
  return values;
}

function valuesInRange(values, ranges) {
  if (values.length !== ranges.length) return false;
  return values.every((value, i) => value >= ranges[i][0] - 1e-6 && value <= ranges[i][1] + 1e-6);
}

function pickBestCandidate(candidates, texts, itemLevel, allowOutOfRange = false) {
  const exact = [];
  const outOfRange = [];
  for (const entry of candidates) {
    const values = matchEntryValues(entry, texts);
    if (!values) continue;
    if (valuesInRange(values, entry.ranges)) {
      exact.push({ entry, values, outOfRange: null });
    } else if (allowOutOfRange && entry.ranges.length) {
      const aboveTop = values.every((v, i) => v >= entry.topTier.ranges[i][1]) &&
        values.some((v, i) => v > entry.topTier.ranges[i][1]);
      const belowBottom = values.every((v, i) => v <= entry.bottomTier.ranges[i][0]) &&
        values.some((v, i) => v < entry.bottomTier.ranges[i][0]);
      if (aboveTop) outOfRange.push({ entry: entry.topTier, values, outOfRange: 'above' });
      else if (belowBottom) outOfRange.push({ entry: entry.bottomTier, values, outOfRange: 'below' });
    }
  }
  if (exact.length) {
    exact.sort((a, b) => {
      const aLegal = itemLevel ? (a.entry.level <= itemLevel ? 0 : 1) : 0;
      const bLegal = itemLevel ? (b.entry.level <= itemLevel ? 0 : 1) : 0;
      return aLegal - bLegal || a.entry.tier - b.entry.tier;
    });
    return exact[0];
  }
  if (allowOutOfRange && outOfRange.length) {
    outOfRange.sort((a, b) => a.entry.tier - b.entry.tier);
    return outOfRange[0];
  }
  return null;
}

function findModMatch(compiledClass, texts, rawTags, itemLevel) {
  if (!compiledClass) return null;
  const order = rawTags.includes('desecrated') ? poolPriority.desecrated
    : rawTags.includes('corrupted') ? poolPriority.corrupted
    : poolPriority.default;
  const key = texts.map(lineSkeleton).join('\n');

  for (const allowOut of [false, true]) {
    for (const poolName of order) {
      const pool = compiledClass.pools.get(poolName);
      if (!pool) continue;
      const candidates = pool.bySkeleton.get(key);
      if (!candidates?.length) continue;
      const hit = pickBestCandidate(candidates, texts, itemLevel, allowOut);
      if (hit) return hit;
    }
  }
  return null;
}

function buildTagKeys(rawTags, texts, match, isImplicit) {
  const keys = [];
  const push = key => { if (key && tagI18n[key] && !keys.includes(key)) keys.push(key); };
  if (rawTags.includes('rune')) push('rune');
  if (rawTags.includes('rune') && /^Bonded:/i.test(texts[0])) push('bonded');
  if (rawTags.includes('enchant') && !rawTags.includes('rune')) {
    push(/^Allocates\s+/i.test(texts[0]) ? 'anoint' : 'enchant');
  }
  if (rawTags.includes('fractured')) push('fractured');
  if (rawTags.includes('desecrated')) push('desecrated');
  if (rawTags.includes('crafted')) push('crafted');
  if (rawTags.includes('corrupted')) push('corrupted');
  if (rawTags.includes('custom')) push('custom');
  if (isImplicit && !keys.length) push('implicit');
  if (match?.entry?.pool && match.entry.pool !== 'normal') push(match.entry.pool);
  if (match?.outOfRange === 'above') push('above_t1');
  if (match?.outOfRange === 'below') push('below_min');
  return keys;
}

function resolveLocalizedLines(texts, match, engineDir, installRoot) {
  const en = texts;
  let tw = match?.entry?.twTemplate ? fillLocalizedTemplate(match.entry.twTemplate, match.values) : null;
  let cn = match?.entry?.cnTemplate ? fillLocalizedTemplate(match.entry.cnTemplate, match.values) : null;
  if (!tw) tw = texts.map(line => translateStatFallback(engineDir, installRoot, line, 'tw'));
  if (!cn) {
    cn = texts.map((line, index) => {
      const direct = translateStatFallback(engineDir, installRoot, line, 'cn');
      if (direct !== line) return direct;
      if (tw[index] && tw[index] !== line) return foldToSimplified(tw[index], installRoot);
      return line;
    });
  }
  return { tw, cn, en };
}

function extractLineNumbers(lines) {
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

function formatModRecord({ texts, rawTags, match, isJewel, isImplicit, slug, modDbUrls, fallbackUrls, engineDir, installRoot }) {
  const entry = match?.entry;
  const tagKeys = buildTagKeys(rawTags, texts, match, isImplicit);
  const tagsByLang = {
    tw: tagKeys.map(k => tagI18n[k].tw),
    cn: tagKeys.map(k => tagI18n[k].cn),
    en: tagKeys.map(k => tagI18n[k].en),
  };
  const linesByLang = resolveLocalizedLines(texts, match, engineDir, installRoot);
  const values = Array.isArray(match?.values) && match.values.length
    ? match.values.map(Number).filter(Number.isFinite)
    : extractLineNumbers(texts);

  const showTier = Boolean(entry && entry.tierCount > 1 && entry.pool !== 'corrupted' && entry.pool !== 'corruption_upgrade');
  const tier = showTier ? entry.tier : null;
  const tierCount = showTier ? entry.tierCount : null;
  const tierNote = showTier && match?.outOfRange === 'above' ? 'T1+' : null;
  const rangeText = entry ? formatRangeText(entry.ranges) : null;
  const rollPct = entry && !match?.outOfRange ? computeRollPct(match.values, entry.ranges) : null;
  const affixType = isImplicit
    ? (rawTags.includes('rune') ? 'rune' : rawTags.includes('enchant') ? 'enchant' : rawTags.includes('corrupted') ? 'corrupted' : 'implicit')
    : (entry?.affixType ?? 'other');
  const dbUrls = modDbUrls || (slug ? dbUrlsFor(slug, 'ModifiersCalc') : fallbackUrls);

  return {
    text: texts.join(' / '),
    lines: texts,
    linesByLang,
    values,
    affixType,
    pool: entry?.pool ?? null,
    tagKeys,
    tags: tagsByLang.tw,
    tagsByLang,
    tier,
    tierCount,
    tierNote,
    rangeText,
    rollPct,
    ilvlReq: entry?.level ?? null,
    modId: entry?.modId ?? null,
    dbUrl: dbUrls?.tw ?? null,
    dbUrls,
    isJewel,
  };
}

export function enrichItemAffixes({ rootDir, dataDir = rootDir, installRoot, engineDir }, item) {
  const parsed = parseRawItem(item);
  const db = loadDatabase(rootDir, installRoot, dataDir);
  const slug = resolveSlug(db, item, parsed.properties);
  const isJewel = item.type === 'Jewel' || jewelSlugPattern.test(slug ?? '');
  const isUnique = item.rarity === 'UNIQUE';
  const compiledClass = !isUnique ? getCompiledClass(db, slug) : null;
  const uniqueName = isUnique ? (item.title || item.name) : null;
  const baseDbUrls = dbUrlsFor(item.baseName);
  const dbUrls = isUnique
    ? (dbUrlsFor(uniqueName) ?? baseDbUrls)
    : (slug ? dbUrlsFor(slug, 'ModifiersCalc') : baseDbUrls);
  const { names, bases } = translateItemNames(engineDir, installRoot, item);

  const groups = { implicits: [], prefixes: [], suffixes: [], others: [] };
  const primaryRune = parsed.runes[0] ?? null;

  for (const imp of parsed.implicitEntries) {
    const impMatch = !isUnique && imp.tags.includes('corrupted')
      ? findModMatch(compiledClass, [imp.text], ['corrupted'], parsed.itemLevel)
      : null;
    const runeUrls = imp.tags.includes('rune') && primaryRune ? dbUrlsFor(primaryRune) : null;
    groups.implicits.push(formatModRecord({
      texts: [imp.text],
      rawTags: imp.tags,
      match: impMatch,
      isJewel,
      isImplicit: true,
      slug: isUnique ? null : slug,
      modDbUrls: runeUrls || (isUnique ? dbUrls : null),
      fallbackUrls: dbUrls,
      engineDir,
      installRoot,
    }));
  }

  if (isUnique) {
    for (const exp of parsed.explicitEntries) {
      groups.others.push(formatModRecord({
        texts: [exp.text],
        rawTags: exp.tags,
        match: null,
        isJewel,
        isImplicit: false,
        slug: null,
        modDbUrls: dbUrls,
        fallbackUrls: dbUrls,
        engineDir,
        installRoot,
      }));
    }
  } else {
    const list = parsed.explicitEntries;
    let i = 0;
    while (i < list.length) {
      let consumed = 1;
      let match = null;
      if (i + 1 < list.length) {
        const pairTags = [...new Set([...list[i].tags, ...list[i + 1].tags])];
        const pairMatch = findModMatch(compiledClass, [list[i].text, list[i + 1].text], pairTags, parsed.itemLevel);
        if (pairMatch && !pairMatch.outOfRange) {
          match = pairMatch;
          consumed = 2;
        }
      }
      if (!match) {
        match = findModMatch(compiledClass, [list[i].text], list[i].tags, parsed.itemLevel);
      }
      const slice = list.slice(i, i + consumed);
      const record = formatModRecord({
        texts: slice.map(entry => entry.text),
        rawTags: [...new Set(slice.flatMap(entry => entry.tags))],
        match,
        isJewel,
        isImplicit: false,
        slug,
        modDbUrls: null,
        fallbackUrls: dbUrls,
        engineDir,
        installRoot,
      });
      if (record.affixType === 'prefix') groups.prefixes.push(record);
      else if (record.affixType === 'suffix') groups.suffixes.push(record);
      else groups.others.push(record);
      i += consumed;
    }
  }

  return {
    properties: parsed.properties,
    mods: parsed.mods,
    names,
    bases,
    affixData: {
      slug,
      isJewel,
      isUnique,
      dbUrl: dbUrls?.tw ?? null,
      dbUrls,
      baseDbUrls,
      itemLevel: parsed.itemLevel,
      sanctified: parsed.sanctified,
      patch: db.patch,
      prefixCount: groups.prefixes.length,
      suffixCount: groups.suffixes.length,
      groups,
    },
  };
}

const categoryToSlugs = {
  'armour.helmet': ['Helmets_str', 'Helmets_dex', 'Helmets_int', 'Helmets_str_dex', 'Helmets_str_int', 'Helmets_dex_int'],
  'armour.chest': ['Body_Armours_str', 'Body_Armours_dex', 'Body_Armours_int', 'Body_Armours_str_dex', 'Body_Armours_str_int', 'Body_Armours_dex_int', 'Body_Armours_str_dex_int'],
  'armour.gloves': ['Gloves_str', 'Gloves_dex', 'Gloves_int', 'Gloves_str_dex', 'Gloves_str_int', 'Gloves_dex_int'],
  'armour.boots': ['Boots_str', 'Boots_dex', 'Boots_int', 'Boots_str_dex', 'Boots_str_int', 'Boots_dex_int'],
  'armour.shield': ['Shields_str', 'Shields_str_dex', 'Shields_str_int'],
  'armour.focus': ['Foci'],
  'armour.buckler': ['Bucklers'],
  'armour.quiver': ['Quivers'],
  'accessory.amulet': ['Amulets'],
  'accessory.ring': ['Rings'],
  'accessory.belt': ['Belts'],
  'weapon.wand': ['Wands'],
  'weapon.staff': ['Staves'],
  'weapon.warstaff': ['Quarterstaves'],
  'weapon.sceptre': ['Sceptres'],
  'weapon.bow': ['Bows'],
  'weapon.crossbow': ['Crossbows'],
  'weapon.spear': ['Spears'],
  'weapon.onemace': ['One_Hand_Maces'],
  'weapon.twomace': ['Two_Hand_Maces'],
  'weapon.onesword': ['One_Hand_Swords'],
  'weapon.twosword': ['Two_Hand_Swords'],
  'weapon.oneaxe': ['One_Hand_Axes'],
  'weapon.twoaxe': ['Two_Hand_Axes'],
  'weapon.dagger': ['Daggers'],
  'weapon.claw': ['Claws'],
  'weapon.flail': ['Flails'],
  'weapon.talisman': ['Talismans'],
  jewel: ['Ruby', 'Emerald', 'Sapphire', 'Diamond', 'Time-Lost_Ruby', 'Time-Lost_Emerald', 'Time-Lost_Sapphire', 'Time-Lost_Diamond'],
  flask: ['Life_Flasks', 'Mana_Flasks'],
  charm: ['Charms'],
};

function resolveSingleBaseSlug(db, { slug, baseName }) {
  if (slug && db.rawClasses[slug]) return slug;
  const cleanBase = normalizeText(baseName).replace(/^(?:Runeforged|Exceptional|Superior)\s+/i, '');
  if (cleanBase && db.baseToSlug[cleanBase] && db.rawClasses[db.baseToSlug[cleanBase]]) {
    return db.baseToSlug[cleanBase];
  }
  const direct = cleanBase.replace(/\s+/g, '_');
  if (direct && db.rawClasses[direct]) return direct;
  return null;
}

export function resolveSlugsForTradeTarget({ rootDir, dataDir = rootDir, installRoot }, { slug, baseName, limitBaseType = false, lockPoolSlug = false, category = null } = {}) {
  const db = loadDatabase(rootDir, installRoot, dataDir);
  if (!db) return [];
  const exactSlug = resolveSingleBaseSlug(db, { slug, baseName });
  if ((limitBaseType || lockPoolSlug) && exactSlug) return [exactSlug];
  if (category && categoryToSlugs[category]) {
    const valid = categoryToSlugs[category].filter(s => Boolean(db.rawClasses[s]));
    if (valid.length) return valid;
  }
  if (exactSlug) return [exactSlug];
  return [];
}

function summarizeRanges(ranges) {
  if (!Array.isArray(ranges) || !ranges.length) return { min: null, max: null, isRangeMod: false };
  if (ranges.length === 1) {
    return { min: ranges[0][0], max: ranges[0][1], isRangeMod: false };
  }
  if (ranges.length === 2) {
    return {
      min: Number(((ranges[0][0] + ranges[1][0]) / 2).toFixed(1)),
      max: Number(((ranges[0][1] + ranges[1][1]) / 2).toFixed(1)),
      isRangeMod: true,
    };
  }
  return { min: ranges[0][0], max: ranges[0][1], isRangeMod: false };
}

export function lookupStatTierLadder({ rootDir, dataDir = rootDir, installRoot }, {
  slug = null,
  baseName = null,
  limitBaseType = false,
  lockPoolSlug = false,
  category = null,
  enText = '',
  domain = 'explicit',
} = {}) {
  // Non-explicit-affix domains (implicits, runes/augments, enchants, pseudo totals, granted skills) are not gated by explicit roll pools
  if (['implicit', 'rune', 'augment', 'enchant', 'pseudo', 'skill', 'sanctum'].includes(domain)) {
    return { poolChecked: false, available: true, slugs: [], affixType: null, pool: null, minRoll: null, maxRoll: null, tierCount: 0, tiers: [] };
  }
  const db = loadDatabase(rootDir, installRoot, dataDir);
  const slugs = resolveSlugsForTradeTarget({ rootDir, dataDir, installRoot }, { slug, baseName, limitBaseType, lockPoolSlug, category });
  if (!db || !slugs.length || !enText) {
    return { poolChecked: false, available: true, slugs, affixType: null, pool: null, minRoll: null, maxRoll: null, tierCount: 0, tiers: [] };
  }

  const cleanedEn = String(enText).replace(/\s*\(Local\)/gi, '').trim();
  const skel = lineSkeleton(cleanedEn);
  if (!skel) {
    return { poolChecked: false, available: true, slugs, affixType: null, pool: null, minRoll: null, maxRoll: null, tierCount: 0, tiers: [] };
  }

  const explicitPools = poolPriority.default.filter(p => p !== 'corrupted' && p !== 'corruption_upgrade');
  const poolOrder = domain === 'desecrated'
    ? ['desecrated', ...explicitPools.filter(p => p !== 'desecrated')]
    : explicitPools;

  let chosenPool = null;
  let collected = [];
  for (const poolName of poolOrder) {
    const hits = [];
    for (const s of slugs) {
      const compiled = getCompiledClass(db, s);
      const pool = compiled?.pools?.get(poolName);
      if (!pool) continue;
      const list = pool.bySkeleton.get(skel);
      if (list?.length) hits.push(...list);
    }
    if (hits.length) {
      chosenPool = poolName;
      collected = hits;
      break;
    }
  }

  if (!collected.length) {
    // Fallback: check if this line only exists as part of a multi-line hybrid mod on this slot
    for (const poolName of poolOrder) {
      const hybridHits = [];
      for (const s of slugs) {
        const compiled = getCompiledClass(db, s);
        const pool = compiled?.pools?.get(poolName);
        const hList = pool?.byHybridLine?.get(skel);
        if (!hList?.length) continue;
        for (const h of hList) {
          hybridHits.push({
            ...h.entry,
            ranges: h.ranges,
            isHybridOnly: true,
          });
        }
      }
      if (hybridHits.length) {
        chosenPool = poolName;
        collected = hybridHits;
        break;
      }
    }
  }

  if (!collected.length) {
    return {
      poolChecked: true,
      available: false,
      slugs,
      affixType: null,
      pool: null,
      minRoll: null,
      maxRoll: null,
      hybridMax: null,
      combinedMaxRoll: null,
      tierCount: 0,
      tiers: [],
    };
  }

  // Pick dominant affixType (prefix vs suffix)
  const typeCounts = new Map();
  for (const e of collected) {
    if (e.affixType === 'prefix' || e.affixType === 'suffix') {
      typeCounts.set(e.affixType, (typeCounts.get(e.affixType) ?? 0) + 1);
    }
  }
  let affixType = null;
  if (typeCounts.size) {
    affixType = [...typeCounts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  } else {
    affixType = collected[0].affixType ?? null;
  }

  // Filter to dominant affixType when present so prefix/suffix ladders don't collide
  const filtered = affixType ? collected.filter(e => e.affixType === affixType) : collected;

  // Deduplicate tiers by (min, max) keeping lowest ilvlReq for that range
  const tierBySpan = new Map();
  let isRangeMod = false;
  for (const entry of filtered) {
    const { min, max, isRangeMod: rm } = summarizeRanges(entry.ranges);
    if (rm) isRangeMod = true;
    const key = `${min ?? 'x'}|${max ?? 'x'}`;
    const prev = tierBySpan.get(key);
    if (!prev || entry.level < prev.ilvlReq) {
      tierBySpan.set(key, {
        min,
        max,
        ilvlReq: entry.level ?? 1,
        pool: chosenPool,
        rangeText: formatRangeText(entry.ranges),
        modId: entry.modId ?? null,
      });
    }
  }

  const sortedTiers = [...tierBySpan.values()].sort((a, b) => {
    const maxDiff = (b.max ?? -Infinity) - (a.max ?? -Infinity);
    if (maxDiff !== 0) return maxDiff;
    const minDiff = (b.min ?? -Infinity) - (a.min ?? -Infinity);
    if (minDiff !== 0) return minDiff;
    return (b.ilvlReq ?? 0) - (a.ilvlReq ?? 0);
  });

  const tiers = sortedTiers.map((t, i) => ({
    tier: i + 1,
    min: t.min,
    max: t.max,
    ilvlReq: t.ilvlReq,
    pool: t.pool,
    rangeText: t.rangeText,
    modId: t.modId,
  }));

  const numericMins = tiers.map(t => t.min).filter(Number.isFinite);
  const numericMaxs = tiers.map(t => t.max).filter(Number.isFinite);
  const minRoll = numericMins.length ? Math.min(...numericMins) : null;
  const maxRoll = numericMaxs.length ? Math.max(...numericMaxs) : null;

  const isHybridOnly = collected.every(e => Boolean(e.isHybridOnly));
  // Check if any multi-line hybrid mod in the same pool(s) also contributes this exact line (e.g. Spell Damage + Mana on Wands, ES% + Life on Helmets)
  let hybridMax = 0;
  if (!isHybridOnly) {
    for (const s of slugs) {
      const compiled = getCompiledClass(db, s);
      const pool = compiled?.pools?.get(chosenPool);
      const hList = pool?.byHybridLine?.get(skel);
      if (!hList?.length) continue;
      for (const h of hList) {
        const { max } = summarizeRanges(h.ranges);
        if (Number.isFinite(max) && max > hybridMax) hybridMax = max;
      }
    }
  }
  const combinedMaxRoll = Number.isFinite(maxRoll) && hybridMax > 0
    ? Number((maxRoll + hybridMax).toFixed(1))
    : maxRoll;

  return {
    poolChecked: true,
    available: true,
    slugs,
    affixType,
    pool: chosenPool,
    isRangeMod,
    minRoll,
    maxRoll,
    hybridMax: hybridMax > 0 ? hybridMax : null,
    combinedMaxRoll,
    tierCount: tiers.length,
    tiers,
  };
}
