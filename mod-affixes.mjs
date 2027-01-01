import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { getArtIndexStats } from './art.mjs';
import { clearGemPackCache, foldToSimplified, translateItemNames, translateRuneName, translateStatFallback } from './l10n.mjs';
import { affinityClientLines, reviewedUniqueTemplates, reverseLegacyLine, translateAffinityLine, translateUniqueSentences } from './unique-l10n.mjs';
import { attachTermHelpToGroups } from './term-help.mjs';
import { fetchSingleSlug, mergePreviousSlugRecords, poe2dbAffixPage } from './scripts/sync-poe2db.mjs';
import { l10nFileCandidates, MODS_FILE, readL10nOverrides, REVIEWED_MAPPINGS_FILE, TRADE_MAPPING_FILE, withL10nWrite } from './l10n-store.mjs';
import { affixLinkKey, applyReviewedTranslations, decodeReviewedMappings, getVerifiedFourDomainLinks, plainTradeText, tradeRolls, tradeSkeleton } from './trade-affix-links.mjs';
import { loadTradeRules, stripBaseNamePrefix } from './trade-rules.mjs';
import { resolveItemEffects, sourceNames, sourceSlug } from './item-effects.mjs';
import { clearRollCache, resolvePoBRoll } from './pob-rolls.mjs';

const poe2dbOrigins = {
  tw: 'https://poe2db.tw/tw/',
  cn: 'https://poe2db.tw/cn/',
  en: 'https://poe2db.tw/us/',
};
export function itemSockets(properties) {
  const parts = properties.filter(line => /^Sockets:/i.test(line))
    .map(line => line.slice(line.indexOf(':') + 1).trim()).filter(Boolean);
  return parts.length ? 'Sockets: ' + parts.join(' ') : null;
}

const propertyPattern = /^(?:Quality:|Item Level:|LevelReq:|Armou?r:|Evasion:|Energy Shield:|Runic Ward:|Spirit:|Sockets:|Rune:|Requirements?:|Physical Damage:|Critical Strike Chance:|Attacks per Second:|Block Chance:|Radius:|Limited to:|Charm Slots:)/i;
const metaSkipPattern = /^(?:Unique ID:|Rarity:|Item Level:|Quality:|LevelReq:|Sockets:|Rune:|Implicits:|ExplicitMods:|Locked:|Variant:|Selected Variant:|Armou?r:|Evasion:|Energy Shield:|Runic Ward:|Spirit:|Radius:|Limited to:|Charm Slots:|Physical Damage:|Critical Strike Chance:|Attacks per Second:|Block Chance:|Requirements?:)/i;
const statusLines = new Set(['corrupted', 'twice corrupted', 'mirrored', 'split', 'unidentified', 'sanctified', '已腐化', '已复制', '已複製']);
const jewelSlugPattern = /^(?:Time-Lost_)?(?:Ruby|Emerald|Sapphire|Diamond)$/;
const rollPattern = /\([+-]?\d+(?:\.\d+)?-[+-]?\d+(?:\.\d+)?\)/;
const templateKey = text => normalizeText(text).replace(/\+\(/g, '(').toLowerCase();

export const tagI18n = {
  implicit: { tw: '基底', cn: '基底', en: 'Implicit' },
  rune: { tw: '符文', cn: '符文', en: 'Rune' },
  bonded: { tw: '羈絆', cn: '羁绊', en: 'Bonded' },
  alloy: { tw: '合金', cn: '合金', en: 'Alloy' },
  enchant: { tw: '附魔', cn: '附魔', en: 'Enchant' },
  anoint: { tw: '塗油', cn: '涂灌', en: 'Anoint' },
  fractured: { tw: '破裂', cn: '破裂', en: 'Fractured' },
  bloodmarked: { tw: '染血', cn: '染血', en: 'Bloodmarked' },
  desecrated: { tw: '褻瀆', cn: '亵渎', en: 'Desecrated' },
  crafted: { tw: '工藝', cn: '工艺', en: 'Crafted' },
  corrupted: { tw: '腐化', cn: '腐化', en: 'Corrupted' },
  corruption_upgrade: { tw: '腐化強化', cn: '腐化强化', en: 'Corrupted+' },
  custom: { tw: '自訂', cn: '自定义', en: 'Custom' },
  inferred_side: { tw: '前後綴推定', cn: '前后缀推定', en: 'Inferred side' },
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
    'liquid', 'destruction', 'chronomancy', 'marksman', 'decay', 'soul', 'berserking', 'rotmother', 'bloodmarked',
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
const basesIndexCache = new Map();
const baseImplicitDictCache = new Map();
const uniqueDisplayCache = new Map();
const tradeReverseCache = new Map();

const IMPLICIT_TOKEN_RE = /([+-]?)\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)|([+-]?)(\d+(?:\.\d+)?)/g;
const IMPLICIT_PLACEHOLDER_RE = /([+-]?)\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)|([+-]?)#|([+-]?)(\d+(?:\.\d+)?)/g;
const implicitSkeleton = text => String(text || '').trim().replace(IMPLICIT_PLACEHOLDER_RE, '#').replace(/\s+/g, ' ').toLowerCase();

function loadBaseImplicitDict({ rootDir, dataDir = rootDir, installRoot = null } = {}) {
  const key = `${rootDir ?? ''}|${dataDir ?? ''}`;
  if (baseImplicitDictCache.has(key)) return baseImplicitDictCache.get(key);
  const dict = new Map();
  const pushEntry = (en, tw, cn) => {
    if (!en || (!tw && !cn)) return;
    const skel = implicitSkeleton(en);
    if (!skel) return;
    let list = dict.get(skel);
    if (!list) {
      list = [];
      dict.set(skel, list);
    }
    if (!list.some(item => item.tw === (tw ?? null) && item.cn === (cn ?? null))) {
      list.push({ tw: tw ?? null, cn: cn ?? null });
    }
  };

  const db = loadDatabase(rootDir, installRoot, dataDir);
  for (const pools of Object.values(db.rawClasses ?? {})) {
    for (const rows of Object.values(pools ?? {})) {
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        pushEntry(row?.en, row?.tw, row?.cn);
      }
    }
  }

  for (const [candidate] of l10nFileCandidates(rootDir, dataDir, 'trade2-mapping.json.gz')) {
    if (!existsSync(candidate)) continue;
    try {
      const mapping = JSON.parse(gunzipSync(readFileSync(candidate)).toString('utf8'));
      const stats = Object.values(mapping?.stats ?? {}).sort((a, b) => (a?.d === 'implicit' ? 0 : 1) - (b?.d === 'implicit' ? 0 : 1));
      for (const entry of stats) {
        pushEntry(entry?.en, entry?.tw, entry?.cn);
      }
      break;
    } catch { /* ignore invalid mapping */ }
  }

  baseImplicitDictCache.set(key, dict);
  return dict;
}

function adaptLocalizedImplicitTemplate(locTpl, enTokens) {
  if (!locTpl) return null;
  const matches = [...String(locTpl).matchAll(IMPLICIT_PLACEHOLDER_RE)];
  if (matches.length !== enTokens.length) return null;
  let index = 0;
  return String(locTpl).replace(IMPLICIT_PLACEHOLDER_RE, (whole, pSign, _a, _b, hSign, nSign) => {
    const tok = enTokens[index++];
    const locSign = pSign || hSign || nSign || '';
    return (locSign || tok.sign) + tok.body;
  });
}

function localizeBaseImplicitTemplate(enTemplate, ctx) {
  if (!enTemplate || !ctx || (!ctx.rootDir && !ctx.dataDir)) return { en: enTemplate };
  const exact = loadDatabase(ctx.rootDir, ctx.installRoot, ctx.dataDir)?.reviewed?.baseImplicitTranslations?.[enTemplate];
  if (exact?.tw && exact?.cn) return { en: enTemplate, tw: exact.tw, cn: exact.cn };
  const dict = loadBaseImplicitDict(ctx);
  const candidates = dict.get(implicitSkeleton(enTemplate)) ?? [];
  const enTokens = [...String(enTemplate).matchAll(IMPLICIT_TOKEN_RE)].map(m => (
    m[2] != null
      ? { sign: m[1] || '', body: `(${m[2]}-${m[3]})` }
      : { sign: m[4] || '', body: m[5] }
  ));
  let tw = null;
  let cn = null;
  for (const cand of candidates) {
    if (!tw && cand.tw) tw = adaptLocalizedImplicitTemplate(cand.tw, enTokens);
    if (!cn && cand.cn) cn = adaptLocalizedImplicitTemplate(cand.cn, enTokens);
    if (tw && cn) break;
  }
  if (!cn && tw) cn = foldToSimplified(tw, ctx.installRoot);
  return {
    en: enTemplate,
    ...(tw ? { tw } : {}),
    ...(cn ? { cn } : {}),
  };
}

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

function stripTags(line, engineDir) {
  const tags = [];
  let rest = line.trim();
  while (rest.startsWith('{')) {
    const end = rest.indexOf('}');
    if (end < 0) break;
    const rawTag = rest.slice(1, end).trim();
    const key = rawTag.split(':')[0].toLowerCase();
    if (!['range', 'corruptedrange', 'tags', 'variant', 'version', 'base', 'group'].includes(key)) tags.push(key);
    rest = rest.slice(end + 1).trim();
  }
  const template = readableStat(normalizeText(rest));
  return { tags, template, text: resolvePoBRoll(template, line.slice(0, line.length - rest.length), engineDir) };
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
    .replace(/\([+-]?\d+(?:\.\d+)?-[+-]?\d+(?:\.\d+)?\)/g, '#')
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

export function computeRollPct(values, ranges) {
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

export function fillLocalizedTemplate(templateText, values) {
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

// Keep the raw ModsView record for affixLinkKey. Only normalise display
// markup and this untranslated Abyss jewel stat in the matching templates.
function readableStat(text, lang = 'en') {
  if (!text) return text;
  return text.replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2')
    .replace(/^minion area of effect \+% \[3,6\]$/gm, {
      en: 'Minions have (3-6)% increased Area of Effect',
      tw: '召喚物增加(3-6)%範圍效果',
      cn: '召唤生物的效果区域提高 (3-6)%',
    }[lang]);
}

function normalizePoolRecord(raw, poolName) {
  const en = readableStat(raw.en ?? raw.stat_text ?? '');
  const g = raw.g ?? raw.gen_type_id ?? 0;
  const level = Number(raw.l ?? raw.level) || 1;
  const weight = Number(raw.w ?? raw.drop_chance) || 0;
  const families = Array.isArray(raw.f) ? raw.f : (Array.isArray(raw.families) ? raw.families : []);
  const syntheticModId = Boolean(!raw.mod_id && !raw.id && !raw.h);
  const modId = raw.mod_id ?? raw.id ?? (families[0] ? `${families[0]}_${level}` : `${poolName}_${level}`);
  return {
    en,
    tw: readableStat(raw.tw, 'tw') ?? null,
    cn: readableStat(raw.cn, 'cn') ?? null,
    modId,
    syntheticModId,
    name: raw.n ?? raw.name ?? '',
    level,
    weight,
    families,
    genTypeId: g,
  };
}

function compileClassPools(poolsObj, reviewed) {
  const pools = new Map();
  const hybrids = new Map();
  let maxLines = 1;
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
        syntheticModId: mod.syntheticModId,
        affixLinkKey: affixLinkKey(poolName, raw),
        name: mod.name,
        sourceNames: (poolName === 'normal' || poolName === 'bloodmarked') ? null : sourceNames(raw),
        sourceSlug: (poolName === 'normal' || poolName === 'bloodmarked') ? null : sourceSlug(raw),
        level: mod.level,
        weight: mod.weight,
        pool: poolName,
        family,
        families: mod.families.length ? [...mod.families] : [family],
        affixType,
        enTemplate: mod.en,
        twTemplate: mod.tw,
        cnTemplate: mod.cn,
        idNum: modTrailingNum(mod.modId),
        ...compiled,
      });
    }

    const bySkeleton = new Map();
    const byHybridLine = new Map();
    const byAffixKey = new Map();
    const allEntries = [];
    for (const list of grouped.values()) {
      list.sort((a, b) => b.level - a.level || b.maxSum - a.maxSum || b.idNum - a.idNum);
      const tierCount = list.length;
      const tierRanges = list.map(e => e.ranges);
      for (const [index, entry] of list.entries()) {
        entry.tier = index + 1;
        entry.tierCount = tierCount;
        entry.tierRanges = tierRanges;
        entry.topTier = list[0];
        entry.bottomTier = list[list.length - 1];
        allEntries.push(entry);
        if (entry.affixLinkKey) byAffixKey.set(entry.affixLinkKey, entry);
        if (!bySkeleton.has(entry.skeletonKey)) bySkeleton.set(entry.skeletonKey, []);
        bySkeleton.get(entry.skeletonKey).push(entry);
        const parts = reviewed?.affixes?.[entry.affixLinkKey]?.link?.parts;
        if (parts?.length === 1 && parts[0].sourceText && !parts[0].negate) {
          let index = 0;
          const legacyText = parts[0].sourceText.replace(/#/g, () => {
            const range = parts[0].ranges[index++];
            return range ? (range[0] === range[1] ? String(range[0]) : `(${range[0]}-${range[1]})`) : '#';
          });
          const legacy = compileTemplate(legacyText);
          if (legacy && legacy.skeletonKey !== entry.skeletonKey && index === parts[0].ranges.length) {
            const aliases = bySkeleton.get(legacy.skeletonKey) ?? [];
            aliases.push({ ...entry, ...legacy, enTemplate: legacyText });
            bySkeleton.set(legacy.skeletonKey, aliases);
          }
        }
        if (entry.lineCount > 1 && Array.isArray(entry.lineParts)) {
          maxLines = Math.max(maxLines, entry.lineCount);
          if (entry.lines.some(line => rollPattern.test(line))) {
            const first = templateKey(entry.lines[0]);
            if (!hybrids.has(first)) hybrids.set(first, []);
            hybrids.get(first).push(entry);
          }
          for (const part of entry.lineParts) {
            if (!part.skeleton) continue;
            if (!byHybridLine.has(part.skeleton)) byHybridLine.set(part.skeleton, []);
            byHybridLine.get(part.skeleton).push({ entry, ranges: part.ranges });
          }
        }
      }
    }
    pools.set(poolName, { bySkeleton, byHybridLine, byAffixKey, allEntries });
  }
  // PoB serializes the effective modifier, while the currency card may list
  // all possible attributes or defences. Add only the resolved branch as an
  // import alias, retaining the original definition for the evidence key.
  for (const name of ['essence', 'perfect_essence']) {
    const pool = pools.get(name);
    for (const entry of pool?.allEntries ?? []) {
      const branch = resolveEssenceBranch(entry, pools.get('normal')?.allEntries ?? []);
      if (!branch) continue;
      entry.effective = branch;
      const compiled = compileTemplate(branch.en);
      if (!compiled || compiled.skeletonKey === entry.skeletonKey) continue;
      const aliases = pool.bySkeleton.get(compiled.skeletonKey) ?? [];
      aliases.push({ ...entry, ...compiled, enTemplate: branch.en, cnTemplate: branch.cn, twTemplate: branch.tw });
      pool.bySkeleton.set(compiled.skeletonKey, aliases);
    }
  }
  return { pools, hybrids, maxLines };
}

function resolveEssenceBranch(entry, normal) {
  if (entry.sourceSlug?.endsWith('Essence_of_the_Infinite')) {
    const attr = entry.family.replace(/^Percentage/, '');
    const zh = { Strength: '力量', Dexterity: '敏捷', Intelligence: '智慧' }[attr];
    if (zh && entry.enTemplate.includes('Strength, Dexterity or Intelligence')) return {
      en: entry.enTemplate.replace('Strength, Dexterity or Intelligence', attr),
      cn: entry.cnTemplate?.replace('力量、敏捷或智慧', zh),
      tw: entry.twTemplate?.replace('力量、敏捷或智慧', zh),
    };
  }
  if (entry.sourceSlug?.endsWith('Essence_of_Enhancement') && entry.family === 'DefencesPercent') {
    const candidates = normal.filter(row => row.weight > 0 && row.family === entry.family
      && row.affixType === entry.affixType && row.level === entry.level
      && JSON.stringify(row.ranges) === JSON.stringify(entry.ranges));
    if (candidates.length === 1) {
      const row = candidates[0];
      return { en: row.enTemplate, cn: row.cnTemplate, tw: row.twTemplate, key: row.affixLinkKey };
    }
  }
  return null;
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

  const legacyBuiltinPath = rootDir ? join(rootDir, 'data', 'poe2db-mods.json.gz') : null;
  const primaryCandidates = [
    ...l10nFileCandidates(rootDir, dataDir, MODS_FILE),
    ...(legacyBuiltinPath ? [[legacyBuiltinPath, 'builtin']] : []),
  ];
  const fallbackCandidates = installRoot ? [
    join(installRoot, 'bin', 'assets', 'ssot', 'data', 'modsview_weights.json.gz'),
    join(installRoot, 'assets', 'ssot', 'data', 'modsview_weights.json.gz'),
  ] : [];

  let payload = null;
  let source = 'none';
  for (const [candidate, tag] of primaryCandidates) {
    if (!payload && candidate && existsSync(candidate)) {
      try {
        payload = JSON.parse(gunzipSync(readFileSync(candidate)).toString('utf8'));
        source = tag;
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

  const overrides = readL10nOverrides(dataDir, payload?.updatedAt)?.classes ?? {};

  const reviewedPath = l10nFileCandidates(rootDir, dataDir, REVIEWED_MAPPINGS_FILE).find(([path]) => existsSync(path))?.[0];
  const reviewed = reviewedPath ? decodeReviewedMappings(readFileSync(reviewedPath)) : null;
  const rawClasses = applyReviewedTranslations({ classes: { ...(payload?.classes ?? {}), ...overrides } }, reviewed).classes;
  const baseToSlug = loadBaseToSlug(installRoot);
  for (const base of loadBasesIndexMap({ rootDir, dataDir })) {
    if (rawClasses[base.slug] && (!baseToSlug[base.n] || ['armour.shield', 'armour.buckler'].includes(base.cat))) {
      baseToSlug[base.n] = base.slug;
    }
  }
  const db = {
    patch: payload?.patch ?? null,
    updatedAt: payload?.updatedAt ?? null,
    source,
    overrideSlugs: Object.keys(overrides),
    baseToSlug,
    rawClasses,
    reviewed,
    compiledClasses: new Map(),
  };
  dbCache.set(key, db);
  return db;
}

export function clearAffixCache() {
  clearRollCache();
  dbCache.clear();
  basesIndexCache.clear();
  baseImplicitDictCache.clear();
  uniqueDisplayCache.clear();
  tradeReverseCache.clear();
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

export async function updateL10nSlug(rootDir, installRoot, slug, dataDir = rootDir) {
  if (!slug || !/^[A-Za-z0-9_-]{2,48}$/.test(slug)) {
    throw new Error('装备大类标识无效。');
  }
  return withL10nWrite(async () => {
    const { pools } = await fetchSingleSlug(slug);
    if (!Object.keys(pools).length) throw new Error(`流放编年史未返回 ${slug} 的词缀数据。`);
    const cacheDir = join(dataDir, '.l10n-cache');
    const db = loadDatabase(rootDir, installRoot, dataDir);
    const existing = readL10nOverrides(dataDir, db.updatedAt);
    const nextPools = mergePreviousSlugRecords(pools, db.rawClasses[slug]);
    const overrides = { updatedAt: new Date().toISOString(), classes: { ...existing?.classes, [slug]: nextPools } };
    await mkdir(cacheDir, { recursive: true });
    await writeFile(join(cacheDir, 'overrides.json'), JSON.stringify(overrides), 'utf8');
    clearAffixCache();
    return getL10nStatus(rootDir, installRoot, dataDir);
  });
}

const bloodmarked = JSON.parse(readFileSync(new URL('./scripts/bloodmarked-imports.json', import.meta.url)));

function getCompiledClass(db, slug) {
  if (!db || !slug || !db.rawClasses[slug]) return null;
  if (!db.compiledClasses.has(slug)) {
    const pools = db.rawClasses[slug];
    // These are import identities, with no ordinary crafting weight. Only use
    // a PoB mapping verified for every indexed base in this class and patch.
    const extra = db.patch === bloodmarked.patch && bloodmarked.records.filter(r => r.classes.includes(slug));
    db.compiledClasses.set(slug, compileClassPools(extra?.length && !pools.bloodmarked
      ? { ...pools, bloodmarked: extra } : pools, db.reviewed));
  }
  return db.compiledClasses.get(slug);
}

// Keep the source pools separate from the market/upgrade candidate filter.
export function craftPoolSource({ rootDir, dataDir = rootDir, installRoot }, slug) {
  const db = loadDatabase(rootDir, installRoot, dataDir);
  if (!Object.hasOwn(db.rawClasses, slug)) return null;
  return { patch: db.patch, updatedAt: db.updatedAt, compiled: getCompiledClass(db, slug) };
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

function parseRawItem(item, engineDir) {
  const rawLines = String(item.raw ?? '').trim() ? String(item.raw).split(/\r?\n/).map(line => line.trim())
    : [...(Array.isArray(item.properties) ? item.properties.filter(line => typeof line === 'string') : []),
      'Implicits: ' + (item.implicitCount ?? item.affixData?.groups?.implicits?.length ?? 0),
      ...(Array.isArray(item.mods) ? item.mods : []).map(mod => typeof mod === 'string' ? mod : mod?.raw ?? mod?.line ?? mod?.text ?? '')];
  const properties = [];
  const runes = [];
  let itemLevel = Number(item.itemLevel) || null;
  let sanctified = false;
  let implicitCount = 0;
  let implicitIndex = -1;
  const variants = new Map();
  const groups = new Map();
  const versions = rawLines.filter(line => /^Version:/i.test(line));
  let version = versions.findIndex(line => /^Version:\s*Current$/i.test(line)) + 1 || versions.length;
  let baseVariant;

  for (const [index, line] of rawLines.entries()) {
    if (!line || line.startsWith('<')) continue;
    const ilvlMatch = line.match(/^Item Level:\s*(\d+)/i);
    if (ilvlMatch) itemLevel = Number(ilvlMatch[1]);
    const runeMatch = line.match(/^Rune:\s*(.+)$/i);
    if (runeMatch) runes.push(normalizeText(runeMatch[1]));
    const group = line.match(/^Selected Variant Group:\s*(\d+)\s*=\s*(\d+)/i);
    if (group) groups.set(Number(group[1]), Number(group[2]));
    const selectedVersion = line.match(/^Selected Version:\s*(\d+)/i);
    if (selectedVersion) version = Number(selectedVersion[1]);
    const selectedBase = line.match(/^Selected Base Variant:\s*(\d+)/i);
    if (selectedBase) baseVariant = Number(selectedBase[1]);
    const selected = line.match(/^Selected (Alt )?Variant(\d*| Two| Three| Four| Five):\s*(\d+)/i);
    if (selected) variants.set((selected[1] ? 'alt' : '') + selected[2], Number(selected[3]));
    const impMatch = line.match(/^Implicits:\s*(\d+)/i);
    if (impMatch && implicitIndex < 0) {
      implicitCount = Number(impMatch[1]);
      implicitIndex = index;
      continue;
    }
    if (implicitIndex < 0 && propertyPattern.test(line)) {
      if (!/^Rune:\s*(?:None|Empty)$/i.test(line)) properties.push(line);
    }
  }

  const implicitEntries = [];
  const explicitEntries = [];
  // Count implicit lines before filtering, otherwise a removed effect can
  // turn the first explicit affix into an implicit.
  const selectedVariant = line => {
    const idsOf = tag => line.match(new RegExp('\\{' + tag + ':([\\d, ]+)\\}', 'i'))?.[1].split(',').map(Number);
    const allowedVersions = idsOf('version');
    if (allowedVersions && version && !allowedVersions.includes(version)) return false;
    const allowedBases = idsOf('base');
    if (allowedBases && baseVariant != null && !allowedBases.includes(baseVariant)) return false;
    const groupIds = idsOf('group');
    if (groupIds && groups.size) {
      const choices = idsOf('variant');
      return groupIds.some(id => choices?.includes(groups.get(id)));
    }
    for (const [, alt, index, ids] of line.matchAll(/\{(alt)?variant(\d*):([\d, ]+)\}/gi)) {
      if (!alt && !index && variants.size) {
        if (![...variants.values()].some(value => ids.split(',').map(Number).includes(value))) return false;
        continue;
      }
      const selected = variants.get((alt ? 'alt' : '') + index);
      if (selected != null && !ids.split(',').map(Number).includes(selected)) return false;
    }
    return true;
  };

  if (implicitIndex >= 0) {
    let remainingImplicits = implicitCount;
    for (let i = implicitIndex + 1; i < rawLines.length; i++) {
      const rawLine = rawLines[i];
      if (!rawLine || rawLine.startsWith('<')) continue;
      if (statusLines.has(rawLine.toLowerCase())) {
        if (rawLine.toLowerCase() === 'sanctified') sanctified = true;
        continue;
      }
      const entry = { ...stripTags(rawLine, engineDir), raw: rawLine };
      const { text } = entry;
      if (!text) continue;
      if (remainingImplicits > 0) {
        remainingImplicits--;
        if (selectedVariant(rawLine)) implicitEntries.push(entry);
      } else if (!selectedVariant(rawLine)) {
        continue;
      } else if (explicitEntries.length && /^without being connected to your tree\b/i.test(text)) {
        explicitEntries[explicitEntries.length - 1].text += ' ' + text;
        explicitEntries[explicitEntries.length - 1].raw += ' ' + rawLine;
      } else {
        explicitEntries.push(entry);
      }
    }
  } else {
    const firstMod = rawLines.findIndex(line => /^ExplicitMods:/i.test(line));
    for (let i = firstMod < 0 ? 2 : firstMod + 1; i < rawLines.length; i++) {
      const rawLine = rawLines[i];
      if (!rawLine || rawLine.startsWith('<') || metaSkipPattern.test(rawLine)
        || /^(?:Version:|Selected (?:Version|(?:Base |Alt )?Variant)\b|Base Type Id:|Has Alt Variant|Allow Duplicate Variants:)/i.test(rawLine)) continue;
      if (rawLine === item.baseName || rawLine === item.title || !selectedVariant(rawLine)) continue;
      if (statusLines.has(rawLine.toLowerCase())) {
        if (rawLine.toLowerCase() === 'sanctified') sanctified = true;
        continue;
      }
      const entry = stripTags(rawLine, engineDir);
      if (entry.text) explicitEntries.push({ raw: rawLine, ...entry });
    }
  }

  return { properties, implicitEntries, explicitEntries, runes, itemLevel, sanctified };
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

function findModMatch(compiledClass, texts, rawTags, itemLevel, templates = texts) {
  if (!compiledClass) return null;
  const taggedPool = rawTags.find(tag => tag === 'essence' || tag === 'perfect_essence');
  const marked = rawTags.find(tag => ['bloodmarked', 'breach_minion', 'breach_caster', 'breach_otherworldly', 'liquid', 'corruption_upgrade', 'destruction', 'chronomancy', 'marksman', 'decay', 'soul', 'berserking', 'rotmother'].includes(tag));
  const side = rawTags.find(tag => tag === 'prefix' || tag === 'suffix');
  const order = taggedPool === 'essence' ? ['essence', 'perfect_essence'] : taggedPool ? [taggedPool]
    : marked ? [marked]
    : rawTags.includes('desecrated') ? poolPriority.desecrated
    : rawTags.includes('corrupted') ? poolPriority.corrupted
    : poolPriority.default;
  const key = texts.map(lineSkeleton).join('\n');
  const hasTemplate = templates.some(line => rollPattern.test(line));
  const unresolved = texts.some(line => rollPattern.test(line));

  for (const mode of [...(hasTemplate ? ['template'] : []), ...(unresolved ? [] : taggedPool ? ['value'] : ['value', 'outside'])]) {
    for (const poolName of order) {
      if (poolName === 'bloodmarked' && mode === 'outside') continue;
      const pool = compiledClass.pools.get(poolName);
      if (!pool) continue;
      const candidates = pool.bySkeleton.get(key);
      if (!candidates?.length) continue;
      // PoE2DB also puts alloys in perfect_essence. An explicit essence
      // marker must never resolve to an alloy just because its range fits.
      const eligible = candidates.filter(entry => (!taggedPool || poolName !== 'perfect_essence' || !entry.sourceSlug?.endsWith('_Alloy'))
        && (!side || side === entry.affixType)
        && (mode !== 'template' || entry.lines.every((line, i) => {
          if (templateKey(line) === templateKey(templates[i])) return true;
          if (!unresolved || rollPattern.test(templates[i])) return false;
          const values = texts[i].match(entry.lineRegexes[i])?.slice(1).map(Number);
          return values && valuesInRange(values, entry.lineParts[i].ranges);
        })));
      if (!eligible.length) continue;
      const hit = unresolved ? { entry: eligible[0], values: [], outOfRange: null }
        : pickBestCandidate(eligible, texts, itemLevel, mode === 'outside');
      if (!hit) continue;
      // Both Abyss mark positions have the same PoB text. Text alone
      // cannot tell us which slot the next desecration must replace.
      if (hit.entry.sourceSlug === 'Essence_of_the_Abyss') {
        hit.ambiguousPosition = eligible.some(row => row.sourceSlug === hit.entry.sourceSlug
          && row.affixType !== hit.entry.affixType && matchEntryValues(row, texts));
      }
      if (!hit.outOfRange && hit.entry.sourceNames) {
        // Several currencies can give the same roll. A tier match alone
        // cannot identify which currency the player actually used.
        hit.ambiguousSource = eligible.some(entry => {
          if (entry.sourceNames?.en === hit.entry.sourceNames.en) return false;
          const values = matchEntryValues(entry, texts);
          return values && valuesInRange(values, entry.ranges);
        });
      }
      return hit;
    }
  }
  return null;
}

// PoB sorts by stat order, so a hybrid's two components can be separated
// by another prefix. Only join across a gap when the exact template and
// source flags identify one possible group, never from close numeric rolls.
function matchExplicit(compiled, list, itemLevel) {
  const first = list[0];
  const flags = first.tags.join('|');
  const match = entries => findModMatch(compiled, entries.map(e => e.text), first.tags, itemLevel, entries.map(e => e.template));
  if (first.evidence?.raw) {
    // One advanced header owns all of its effects, including untranslated lines.
    const entries = list.filter(e => e.evidence === first.evidence);
    return { indices: entries.map((_, i) => i), match: match(entries) };
  }
  if (first.evidence) list = list.filter(e => !e.evidence?.raw && e.evidence?.boundary === first.evidence.boundary);
  const options = new Map();
  for (const row of compiled?.hybrids.get(templateKey(first.template)) ?? []) {
    const indices = [0];
    for (const line of row.lines.slice(1)) {
      const hits = list.flatMap((candidate, i) => i > indices.at(-1) && candidate.tags.join('|') === flags &&
        templateKey(candidate.template) === templateKey(line) ? [i] : []);
      if (hits.length !== 1) break;
      indices.push(hits[0]);
    }
    if (indices.length !== row.lineCount) continue;
    const entries = indices.map(i => list[i]);
    const hit = match(entries);
    if (hit?.entry.affixLinkKey === row.affixLinkKey && hit?.entry.pool === row.pool && !hit.outOfRange) {
      options.set(indices.join(','), { indices, match: hit });
    }
  }
  if (options.size === 1) return options.values().next().value;
  for (let count = Math.min(list.length, compiled?.maxLines ?? 1); count > 1; count--) {
    const entries = list.slice(0, count);
    if (!entries.every(e => e.tags.join('|') === flags)) continue;
    const hit = match(entries);
    if (!hit || hit.outOfRange) continue;
    if (!entries.some(e => rollPattern.test(e.text)) && entries.some(e => rollPattern.test(e.template)) &&
      !hit.entry.lines.every((line, i) => templateKey(line) === templateKey(entries[i].template))) continue;
    return { indices: entries.map((_, i) => i), match: hit };
  }
  return { indices: [0], match: match([first]) };
}

// Some imports contain just two values with identical wording. Resolve these
// together, after grouping hybrids, so the same family isn't assigned twice.
function resolveSharedPositions(compiled, matched, itemLevel) {
  const pool = compiled?.pools.get('normal');
  if (!pool) return;
  const groups = new Map();
  for (const row of matched) {
    if (row.slice.length !== 1 || row.match?.entry.pool !== 'normal' || row.match.outOfRange) continue;
    const line = row.slice[0];
    const key = lineSkeleton(line.text);
    const entries = pool.bySkeleton.get(key) ?? [];
    const families = new Map(entries.map(e => [e.family, e.affixType]));
    if (families.size !== 2 || ![...families.values()].includes('prefix') || ![...families.values()].includes('suffix')) continue;
    const options = {};
    for (const side of ['prefix', 'suffix']) {
      if (line.tags.includes(side === 'prefix' ? 'suffix' : 'prefix')) continue;
      const eligible = entries.filter(e => e.affixType === side && (!itemLevel || e.level <= itemLevel)
        && (!rollPattern.test(line.template) || templateKey(e.lines[0]) === templateKey(line.template)));
      options[side] = pickBestCandidate(eligible, [line.text], itemLevel);
    }
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ row, options });
  }
  for (const group of groups.values()) {
    const [a, b] = group;
    if (group.length === 1 && a.options.prefix && a.options.suffix) a.row.match.inferredSide = true;
    if (group.length !== 2) continue;
    const choices = [[a, b], [b, a]].filter(([p, s]) => p.options.prefix && s.options.suffix);
    if (!choices.length) continue;
    const [prefix, suffix] = choices[0];
    prefix.row.match = { ...prefix.options.prefix, inferredSide: choices.length > 1 };
    suffix.row.match = { ...suffix.options.suffix, inferredSide: choices.length > 1 };
  }
}

function craftOrigin(rawTags, match) {
  const tagged = rawTags.find(key => ['desecrated', 'essence', 'perfect_essence', 'corrupted', 'crafted'].includes(key));
  const entry = match?.entry;
  const pool = entry?.pool;
  const special = pool && pool !== 'normal' && !match.outOfRange;
  const alloy = special && /\bAlloy$/i.test(entry.sourceNames?.en);
  const kind = alloy ? 'alloy' : pool;
  const compatible = !tagged || tagged === kind || (tagged === 'crafted' && alloy)
    || (tagged === 'essence' && kind === 'perfect_essence');
  if (special && compatible && tagI18n[kind]) {
    const names = !match.ambiguousSource && entry.sourceNames?.en ? entry.sourceNames : null;
    return { kind, evidence: tagged === kind ? 'pob' : 'inferred', ...(names ? { names, slug: entry.sourceSlug } : {}) };
  }
  return tagged ? { kind: tagged, evidence: 'pob' } : null;
}

function buildTagKeys(rawTags, texts, match, isImplicit, origin) {
  const keys = [];
  const push = key => { if (key && tagI18n[key] && !keys.includes(key)) keys.push(key); };
  if (rawTags.includes('rune')) push(rawTags.includes('bonded') ? 'bonded' : 'rune');
  if (rawTags.includes('enchant') && !rawTags.includes('rune')) {
    push(/^Allocates\s+/i.test(texts[0]) ? 'anoint' : 'enchant');
  }
  if (rawTags.includes('fractured')) push('fractured');
  if (!rawTags.includes('rune')) push(origin?.kind);
  if (rawTags.includes('custom')) push('custom');
  if (match?.inferredSide) push('inferred_side');
  if (isImplicit && !keys.length) push('implicit');
  if (match?.outOfRange === 'above') push('above_t1');
  if (match?.outOfRange === 'below') push('below_min');
  return keys;
}

function loadUniqueDisplayTemplates({ rootDir, dataDir }) {
  const key = JSON.stringify([rootDir, dataDir]);
  if (uniqueDisplayCache.has(key)) return uniqueDisplayCache.get(key);
  const templates = new Map();
  for (const [path] of l10nFileCandidates(rootDir, dataDir, TRADE_MAPPING_FILE)) {
    if (!existsSync(path)) continue;
    try {
      const { stats } = JSON.parse(gunzipSync(readFileSync(path)));
      if (!Array.isArray(stats) || !stats.length) continue;
      const add = row => {
        const key = row.d + ':' + tradeSkeleton(row.en);
        if (!templates.has(key)) templates.set(key, []);
        templates.get(key).push(row);
      };
      for (const row of stats) {
        if (typeof row?.en !== 'string' || row.opt || !['explicit', 'implicit', 'desecrated', 'enchant', 'augment', 'skill'].includes(row.d)) continue;
        add(row);
        // Each line in these two Trade2 descriptions is a standalone clause
        // in PoB, with the seed and owner bound together on the first line.
        if (row.d !== 'explicit' || !/^(?:Remembrancing # songworthy deeds by the line of |Glorifying the defilement of # souls in tribute to )/.test(row.en)) continue;
        const en = row.en.split('\n');
        const tw = row.tw?.split('\n');
        const cn = row.cn?.split('\n');
        if (en.length !== tw?.length || en.length !== cn?.length) continue;
        const jewel = en.length === 2 && en[1] === 'Passives in radius are Conquered by the Kalguur' ? 'Heroic Tragedy'
          : en.length === 3 && en[1] === 'Passives in radius are Conquered by the Abyssals'
            && en[2] === 'Desecration makes this item unstable' ? 'Undying Hate' : null;
        if (jewel) en.forEach((text, i) => add({ d: row.d, jewel, en: text, tw: tw[i], cn: cn[i] }));
      }
      break;
    } catch { /* try the next data generation */ }
  }
  uniqueDisplayCache.set(key, templates);
  return templates;
}

function fixedDisplayNumbers(text) {
  return [...plainTradeText(text).matchAll(/(?<![A-Za-z0-9_])[+-]?\d+(?:\.\d+)?(?![A-Za-z0-9_])/g)]
    .map(match => Number(match[0])).sort((a, b) => a - b).join(',');
}

// Bind complete Trade2 sentences after source filtering. Keep each original
// row available for the ledger and refuse partial or ambiguous translations.
function translateGroupedLines(records, ctx, domain) {
  const templates = loadUniqueDisplayTemplates(ctx);
  for (let i = 0; i < records.length; i++) {
    const first = records[i];
    if (domain === 'augment' ? first.affixType !== 'rune' : first.tagKeys.length) continue;
    for (let size = Math.min(4, records.length - i); size >= 2; size--) {
      const group = records.slice(i, i + size);
      if (group.some(row => row.tagKeys.join() !== first.tagKeys.join() || row.unresolvedRoll ||
        row.origin?.slug !== first.origin?.slug)) continue;
      const en = group.map(row => row.text).join('\n');
      const rows = templates.get(domain + ':' + tradeSkeleton(en)) ?? [];
      const matched = rows.filter(row => row.en.split('\n').length === size && tradeRolls(row.en, en));
      if (matched.length !== 1) continue;
      const [row] = matched;
      const values = tradeRolls(row.en, en);
      if (values.some(([a, b]) => a !== b || a < 0)) continue;
      for (const lang of ['tw', 'cn']) {
        const template = row[lang];
        if (!template || fixedDisplayNumbers(row.en) !== fixedDisplayNumbers(template)
          || (template.match(/#/g) ?? []).length !== values.length) continue;
        let pos = 0;
        const translated = template.replace(/#/g, () => values[pos++][0]).split('\n').map(normalizeText);
        if (translated.length !== size || !translated.every(line => /\p{Script=Han}/u.test(line))) continue;
        if (values.length > 1 && !group.every((r, j) => fixedDisplayNumbers(r.text) === fixedDisplayNumbers(translated[j]))) continue;
        if (group.every(r => /\p{Script=Han}/u.test(r.linesByLang[lang][0]))) continue;
        group.forEach((r, j) => { r.linesByLang[lang] = [translated[j]]; });
      }
      i += size - 1;
      break;
    }
  }
}

const socketSentences = [
  ['Gain Maximum Energy Shield equal to 50% of total\nStrength Requirements of Equipped Armour Items',
    '獲得等同於所裝備護甲物品\n總力量需求 50% 的最大能量護盾', '获得的能量护盾上限等同于\n所装备护甲物品力量需求总和的 50%'],
  ['Gain 1% of Damage as Extra Damage of a random Element per\nRune Socketed in Equipped Items',
    '獲得等同於傷害 1% 的額外隨機元素傷害\n裝備上每鑲嵌一個符文便套用一次', '获得等同于伤害 1% 的额外随机元素伤害\n装备上每镶嵌一个符文便生效一次'],
  ["On Hitting an enemy, gains maximum added Lightning damage equal to\nthe enemy's Power for 20 seconds, up to a total of 120",
    '擊中敵人時，獲得等同於敵人強度的\n最大附加閃電傷害，持續 20 秒，最高總計 120', '击中敌人时，获得等同于敌人威力值的\n附加闪电伤害上限，持续 20 秒，最多总共获得 120'],
  ['12% chance when collecting an Elemental Infusion to gain an\nadditional Elemental Infusion of the same type',
    '拾取元素灌注時有 12% 機率\n額外獲得一個相同類型的元素灌注', '收集元素灌注时有 12% 的几率\n额外获得一个同类型的元素灌注'],
  ['+1 to maximum Mana per 3 Item Armour on Equipped Helmet', '裝備的頭盔每有 3 點物品護甲值，+1 最大魔力', '装备的头盔每有 3 点物品护甲，魔力上限 +1'],
  ['Every five Rage also grants you 1% increased Movement Speed', '每五點盛怒也使你的移動速度增加 1%', '每五点怒火也使你的移动速度提高 1%'],
  ['companions gain onslaught when you parry [1]', '招架時夥伴獲得猛攻', '招架时伙伴获得猛攻'],
].map(([en, tw, cn]) => ({ en: en.split('\n'), tw: tw.split('\n'), cn: cn.split('\n') }));

function translateSocketLines(records, ctx, pools) {
  const runes = records.filter(r => r.affixType === 'rune');
  if (!runes.length) return;
  for (const r of runes) {
    const pool = r.origin?.kind === 'bonded' ? 'bonded' : 'socketable';
    for (const lang of ['tw', 'cn']) {
      if (/\p{Script=Han}/u.test(r.linesByLang[lang][0])) continue;
      const candidates = new Set();
      for (const row of pools?.[pool] ?? []) {
        if (!row[lang] || (r.origin?.slug && sourceSlug(row) !== r.origin.slug)) continue;
        const en = row.en.split('\n');
        const local = row[lang].split('\n');
        const index = en.indexOf(r.text);
        const line = en.length === local.length && index >= 0 ? local[index] : normalizeText(row.en) === r.text ? normalizeText(row[lang]) : null;
        if (line && /\p{Script=Han}/u.test(line) && fixedDisplayNumbers(line) === fixedDisplayNumbers(r.text)) candidates.add(line);
      }
      const prefix = pool === 'bonded' ? 'Bonded: ' : '';
      const translated = candidates.size === 1 ? [...candidates][0]
        : translateUniqueTradeLine(prefix + r.text, lang, ctx, 'augment')?.replace(/^(?:命定|羈絆|羁绊)[:：]\s*/, '');
      if (translated) r.linesByLang[lang] = [readableStat(translated, lang)];
    }
  }
  translateGroupedLines(records, ctx, 'augment');
  for (const [index, first] of records.entries()) {
    if (first.affixType !== 'rune') continue;
    for (const rule of socketSentences) {
      if (!rule.en.every((line, i) => records[index + i]?.text === line
        && records[index + i].affixType === 'rune' && records[index + i].origin?.kind === first.origin?.kind
        && records[index + i].origin?.slug === first.origin?.slug)) continue;
      for (const lang of ['tw', 'cn']) rule.en.forEach((_, i) => {
        records[index + i].linesByLang[lang] = [rule[lang][i]];
      });
    }
  }
}

function translateUniqueTradeLine(line, lang, ctx, domain) {
  if (domain === 'implicit' || domain === 'explicit') {
    const localized = localizeUniqueRoll(line, lang);
    if (localized) return localized;
  }
  const key = domain + ':' + tradeSkeleton(line);
  const candidates = loadUniqueDisplayTemplates(ctx).get(key) ?? [];
  const translations = new Set();
  for (const row of candidates) {
    if (row.jewel && row.jewel !== ctx.uniqueJewel) continue;
    if (ctx.uniqueJewel && /\(Local\)/i.test(row.en)) continue;
    const rolls = tradeRolls(row.en, line);
    if (!rolls) continue;
    // Use only unambiguous numeric bindings. Multiple placeholders can be
    // reordered in localized text, and fixed numbers can express conditions.
    const localized = row[lang];
    if (rolls.length > 1 || !/\p{Script=Han}/u.test(localized ?? '')
      || (localized.match(/#/g)?.length ?? 0) !== rolls.length
      || fixedDisplayNumbers(row.en) !== fixedDisplayNumbers(localized)) return null;
    let rendered = localized;
    if (rolls.length) {
      const [[lo, hi]] = rolls;
      const enSign = row.en.match(/([+-])#/)?.[1];
      const localizedSign = localized.match(/([+-])#/)?.[1];
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || (enSign === '+' && lo < 0) || (enSign === '-' && hi > 0)
        || (localizedSign === '+' && lo < 0) || (localizedSign === '-' && hi > 0)) return null;
      const range = line.match(/\([+-]?\d+(?:\.\d+)?-[+-]?\d+(?:\.\d+)?\)/)?.[0];
      if (range && (!ctx.uniqueJewel || /\(\d/.test(row.en))) return null;
      if (lo !== hi && !range) return null;
      rendered = localized.replace('#', range ?? String(localizedSign ? Math.abs(lo) : lo));
    }
    translations.add(rendered);
  }
  return translations.size === 1 ? translations.values().next().value : null;
}

function resolveLocalizedLines(texts, match, engineDir, installRoot, uniqueDisplay, tradeCtx = null, rawTags = []) {
  const en = texts;
  const localize = (line, lang) => {
    const pobText = translateStatFallback(engineDir, installRoot, line, lang, uniqueDisplay?.ctx);
    const skillCtx = uniqueDisplay?.ctx ?? tradeCtx;
    if (skillCtx && /^Grants Skill:/i.test(line) && /[a-z]{3}/i.test(pobText)) {
      return translateUniqueTradeLine(line, lang, skillCtx, 'skill') ?? pobText;
    }
    if (skillCtx && (/^Allocates\s+/i.test(line) || rawTags?.includes('enchant')) && /[a-z]{3}/i.test(pobText)) {
      return translateUniqueTradeLine(line, lang, skillCtx, 'enchant') ?? pobText;
    }
    if (!uniqueDisplay || /\p{Script=Han}/u.test(pobText)) return pobText;
    return translateUniqueTradeLine(line, lang, uniqueDisplay.ctx, uniqueDisplay.domain) ?? pobText;
  };
  const localizedTemplate = template => {
    if (!template) return null;
    const ranges = match.entry.ranges;
    if (!match.values.length && texts.some(line => rollPattern.test(line))) {
      const lines = template.split(/\r?\n/);
      if (lines.length === texts.length) return lines.map((line, i) => {
        const observed = texts[i].match(match.entry.lineRegexes[i]);
        return observed ? fillLocalizedTemplate(line, observed.slice(1).map(Number))?.[0] ?? line : line;
      });
    }
    const slots = [...template.matchAll(/\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)/g)];
    if (slots.length && match.values.length === ranges.length) {
      // "eight seconds" becomes "8 秒" before the benefit in Chinese.
      // Only replace rolling slots when their intervals match.
      const rolls = ranges.flatMap(([lo, hi], i) => lo !== hi ? [{ lo, hi, value: match.values[i] }] : []);
      if (slots.length === rolls.length && slots.every(([, a, b], i) =>
        Math.min(+a, +b) === rolls[i].lo && Math.max(+a, +b) === rolls[i].hi)) {
        let i = 0;
        return template.replace(new RegExp(rollPattern, 'g'), () => formatNumber(rolls[i++].value))
          .split(/\r?\n/).map(normalizeText).filter(Boolean);
      }
    }
    return fillLocalizedTemplate(template, match.values);
  };
  let tw = localizedTemplate(match?.entry?.twTemplate);
  let cn = localizedTemplate(match?.entry?.cnTemplate);
  if (!tw) tw = texts.map(line => localize(line, 'tw'));
  if (!cn) {
    cn = texts.map((line, index) => {
      const direct = localize(line, 'cn');
      if (direct !== line) return direct;
      if (tw[index] && tw[index] !== line) return foldToSimplified(tw[index], installRoot);
      return line;
    });
  }
  return { tw, cn, en };
}

// The unique item index can contain a fragment of a pre-patch jewel effect.
// Localize that fragment for display only, without manufacturing a Trade2 ID.
export function jewelTemplateLabels({ baseRoot, dataDir, installRoot }, title, line, domain) {
  const localized = resolveLocalizedLines([line], null, null, installRoot, {
    domain, ctx: { rootDir: baseRoot, dataDir, uniqueJewel: title },
  });
  return { tw: localized.tw[0], cn: localized.cn[0] };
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

function formatModRecord({ texts, rawTags, match, isJewel, isImplicit, slug, modDbUrls, fallbackUrls, engineDir, installRoot, uniqueDisplay, tradeCtx = null, origin = craftOrigin(rawTags, match) }) {
  const entry = match?.entry;
  const tagKeys = buildTagKeys(rawTags, texts, match, isImplicit, origin);
  const tagsByLang = {
    tw: tagKeys.map(k => tagI18n[k].tw),
    cn: tagKeys.map(k => tagI18n[k].cn),
    en: tagKeys.map(k => tagI18n[k].en),
  };
  const linesByLang = resolveLocalizedLines(texts, match, engineDir, installRoot, uniqueDisplay, tradeCtx, rawTags);
  const unresolvedRoll = texts.some(line => rollPattern.test(line));
  const values = unresolvedRoll ? [] : Array.isArray(match?.values) && match.values.length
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
    : (match?.ambiguousPosition ? 'other' : entry?.affixType ?? rawTags.find(tag => tag === 'prefix' || tag === 'suffix') ?? 'other');
  const namedSource = ['rune', 'bonded', 'essence', 'perfect_essence', 'alloy'].includes(origin?.kind);
  const sourceUrls = namedSource && dbUrlsFor(origin.slug || origin.names?.en);
  const dbUrls = sourceUrls || modDbUrls || (slug ? dbUrlsFor(poe2dbAffixPage(slug), 'ModifiersCalc') : fallbackUrls);

  return {
    text: texts.join(' / '),
    lines: texts,
    linesByLang,
    values,
    ...(unresolvedRoll ? { unresolvedRoll: true } : {}),
    affixType,
    pool: entry?.pool ?? null,
    families: entry?.families?.slice() ?? [],
    ranges: entry?.ranges?.map(pair => [...pair]) ?? [],
    templates: entry ? { en: entry.enTemplate, cn: entry.cnTemplate, tw: entry.twTemplate } : null,
    sourceFlags: rawTags.filter(key => ['fractured', 'crafted', 'desecrated', 'mutated', 'custom'].includes(key)),
    ...(origin ? { origin } : {}),
    tagKeys,
    tags: tagsByLang.tw,
    tagsByLang,
    tier,
    tierCount,
    ...(showTier ? { tierRanges: entry.tierRanges } : {}),
    tierNote,
    rangeText,
    rollPct,
    ilvlReq: entry?.level ?? null,
    modId: entry?.modId ?? null,
    affixLinkKey: entry?.affixLinkKey ?? null,
    dbUrl: dbUrls?.tw ?? null,
    dbUrls,
    isJewel,
  };
}

export function matchBaseImplicit(base, record) {
  const hits = [];
  for (const entry of base?.implicitAffixes ?? []) {
    const compiled = compileTemplate(entry.template);
    if (!compiled) continue;
    const lines = record.lines?.length ? record.lines : record.text ? [record.text] : [];
    const values = lines.length ? matchEntryValues(compiled, lines) : record.values;
    if (values?.length && !valuesInRange(values, compiled.ranges)) continue;
    if (record.ranges?.length && JSON.stringify(record.ranges) !== JSON.stringify(compiled.ranges)) continue;
    if ((lines.length && !values) || (!lines.length && !values?.length && !record.ranges?.length)) continue;
    const templates = entry.templates?.en ? entry.templates : { en: entry.template };
    hits.push({ modId: entry.modId, templates, ranges: compiled.ranges, values: values ?? [] });
  }
  return hits.length === 1 ? hits[0] : null;
}

export function listSocketableEntries({ rootDir, dataDir = rootDir, installRoot } = {}, slug) {
  const db = loadDatabase(rootDir, installRoot, dataDir);
  const pools = slug ? db?.rawClasses?.[slug] : null;
  if (!pools) return { socketable: [], bonded: [] };
  const mapRows = rows => (Array.isArray(rows) ? rows : []).map(row => ({
    en: readableStat(row.en ?? row.stat_text ?? ''),
    tw: readableStat(row.tw, 'tw') ?? null,
    cn: readableStat(row.cn, 'cn') ?? null,
    names: sourceNames(row),
    slug: sourceSlug(row),
  })).filter(row => row.en);
  return {
    socketable: mapRows(pools.socketable),
    bonded: mapRows(pools.bonded),
  };
}

function stripQualifiers(text) {
  return String(text ?? '')
    .replace(/\s*\((?:local|部分|区域|區域|全局|global)\)\s*/gi, ' ')
    .replace(/[’‘]/g, "'")
    .replace(/：/g, ':')
    .replace(/\s+/g, ' ')
    .trim();
}

const REV_NUMERIC = /[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/.source;
const REV_INTERVAL = `\\(\\s*(${REV_NUMERIC})\\s*[-–—]\\s*(${REV_NUMERIC})\\s*\\)`;
const REV_ACTUAL_RE = new RegExp(`(${REV_NUMERIC})(?:\\s*${REV_INTERVAL})?`, 'g');
const REV_TPL_RE = new RegExp(`([+-]?)${REV_INTERVAL}|([+-]?)#|(${REV_NUMERIC})`, 'g');
const revNum = token => Number(String(token).replaceAll(',', ''));

function revNormalizeKey(raw, isCjk = /\p{Script=Han}/u.test(raw)) {
  let s = stripQualifiers(raw).toLowerCase()
    .replace(/^(?:granted skill|grants skill|賦予技能|赋予技能|授予技能|获得技能|獲得技能)\s*:\s*/, 'grants skill: ');
  if (isCjk) {
    s = s.replace(/\s*([#%+\-:,.()])\s*/g, '$1')
      .replace(/(\p{Script=Han})\s+(?=\p{Script=Han})/gu, '$1')
      .replace(/(\p{Script=Han})\s+(?=[#a-z0-9])/gu, '$1')
      .replace(/([#a-z0-9])\s+(?=\p{Script=Han})/gu, '$1');
  }
  return s.replace(/\s+/g, ' ').trim();
}

function revMeasureLine(raw) {
  const clean = stripQualifiers(raw);
  const isCjk = /\p{Script=Han}/u.test(clean);
  const parts = [];
  const skel = clean.replace(REV_ACTUAL_RE, (_, roll, lo, hi) => {
    parts.push({
      raw: roll,
      value: revNum(roll),
      bounds: lo == null ? null : [Math.min(revNum(lo), revNum(hi)), Math.max(revNum(lo), revNum(hi))],
    });
    return '#';
  });
  return { clean, isCjk, skel: revNormalizeKey(skel, isCjk), parts };
}

function revMatchTemplate(tpl, measured, { allowFixedAsVar = false } = {}) {
  if (!tpl) return null;
  const cleanTpl = stripQualifiers(tpl);
  const isCjk = /\p{Script=Han}/u.test(cleanTpl);
  if (isCjk !== measured.isCjk) return null;
  const slots = [];
  const skel = cleanTpl.replace(REV_TPL_RE, (_, rSign, lo, hi, hSign, fixed) => {
    if (lo != null) {
      const scale = rSign === '-' ? -1 : 1;
      const a = scale * revNum(lo);
      const b = scale * revNum(hi);
      slots.push({ kind: 'var', range: [Math.min(a, b), Math.max(a, b)], sign: rSign || '' });
    } else if (hSign !== undefined) {
      slots.push({ kind: 'var', range: null, sign: hSign || '' });
    } else if (fixed != null) {
      slots.push({ kind: 'fixed', value: revNum(fixed), sign: '' });
    }
    return '#';
  });
  if (revNormalizeKey(skel, isCjk) !== measured.skel || slots.length !== measured.parts.length) return null;
  const varValues = [];
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const part = measured.parts[i];
    if (!Number.isFinite(part.value)) return null;
    if (slot.kind === 'fixed') {
      if (Math.abs(part.value - slot.value) > 1e-6) return null;
      if (allowFixedAsVar) varValues.push(part.value);
    } else {
      if (slot.range && (part.value < slot.range[0] - 1e-6 || part.value > slot.range[1] + 1e-6)) return null;
      if (part.bounds && (part.value < part.bounds[0] - 1e-6 || part.value > part.bounds[1] + 1e-6)) return null;
      varValues.push(part.value);
    }
  }
  return { varValues, allValues: measured.parts.map(p => p.value), slots };
}

function revFillEnglish(enTpl, values) {
  const cleanEn = stripQualifiers(enTpl);
  if (!values.length) return /#/.test(cleanEn) ? null : cleanEn;
  let result = null;
  const hashRe = /([+-]?)#/g;
  const hashMatches = [...cleanEn.matchAll(hashRe)];
  if (hashMatches.length === values.length && hashMatches.length > 0) {
    let i = 0;
    result = cleanEn.replace(hashRe, (whole, sign) => {
      const v = values[i++];
      if (!Number.isFinite(v)) return whole;
      const f = formatNumber(v);
      if (sign === '+') return f.startsWith('-') ? f : '+' + f;
      if (sign === '-') return f.startsWith('-') ? f : '-' + f;
      return f;
    });
  } else {
    const rangeRe = /([+-]?)\(([+-]?\d+(?:\.\d+)?)\s*[-–—]\s*([+-]?\d+(?:\.\d+)?)\)/g;
    const rangeMatches = [...cleanEn.matchAll(rangeRe)];
    if (rangeMatches.length === values.length && rangeMatches.length > 0) {
      let i = 0;
      result = cleanEn.replace(rangeRe, (whole, sign) => {
        const v = values[i++];
        if (!Number.isFinite(v)) return whole;
        const f = formatNumber(v);
        if (sign === '+') return f.startsWith('-') ? f : '+' + f;
        if (sign === '-') return f.startsWith('-') ? f : '-' + f;
        return f;
      });
    }
  }
  return result && !/#/.test(result) ? result : null;
}

// Use the same signed range checks in both directions. Do not translate
// a fragment of a sentence or a roll outside the reviewed interval.
let reviewedByText;
function localizeUniqueRoll(line, lang, rows = null) {
  const measured = revMeasureLine(line);
  if (!rows) {
    if (!reviewedByText) {
      reviewedByText = new Map();
      for (const row of reviewedUniqueTemplates()) {
        const key = revNormalizeKey(row.en.replace(REV_TPL_RE, '#'));
        if (!reviewedByText.has(key)) reviewedByText.set(key, []);
        reviewedByText.get(key).push(row);
      }
    }
    rows = reviewedByText.get(measured.skel) ?? [];
  }
  const hits = new Set();
  for (const row of rows) {
    if (!row[lang]) continue;
    const hit = revMatchTemplate(row.en, measured);
    if (!hit) continue;
    const text = revFillEnglish(row[lang], hit.varValues);
    if (text) hits.add(text);
  }
  return hits.size === 1 ? [...hits][0] : null;
}

function loadTradeReverseIndex({ rootDir, dataDir = rootDir }) {
  const key = JSON.stringify([rootDir, dataDir]);
  if (tradeReverseCache.has(key)) return tradeReverseCache.get(key);
  const byId = new Map();
  const bySkel = new Map();
  const pushForm = (domain, form, entry) => {
    if (!form) return;
    const clean = stripQualifiers(form);
    const isCjk = /\p{Script=Han}/u.test(clean);
    const skel = revNormalizeKey(clean.replace(REV_TPL_RE, '#'), isCjk);
    if (!skel) return;
    const mapKey = `${domain}:${isCjk ? 'c' : 'e'}:${skel}`;
    let list = bySkel.get(mapKey);
    if (!list) { list = []; bySkel.set(mapKey, list); }
    list.push({ form: clean, entry });
  };
  for (const [path] of l10nFileCandidates(rootDir, dataDir, TRADE_MAPPING_FILE)) {
    if (!existsSync(path)) continue;
    try {
      const { stats } = JSON.parse(gunzipSync(readFileSync(path)));
      if (!Array.isArray(stats) || !stats.length) continue;
      for (const row of stats) {
        if (typeof row?.en !== 'string' || row.opt || !['explicit', 'implicit', 'desecrated', 'enchant', 'augment', 'skill', 'sanctum'].includes(row.d)) continue;
        byId.set(row.id, row);
        pushForm(row.d, row.en, row);
        if (row.tw) pushForm(row.d, row.tw, row);
        if (row.cn) pushForm(row.d, row.cn, row);
        // The TW client omits the per-enemy qualifier on Winter's Bite.
        if (row.id === 'explicit.stat_4029077262' && row.en === 'Freezes targets with Opening Blows, no more than once per enemy') {
          pushForm(row.d, '起手打擊目標時造成冰凍', row);
        }
        const client = row.d === 'explicit' && affinityClientLines(row.en);
        if (client) {
          for (const lang of ['tw', 'cn']) {
            pushForm(row.d, client[lang], row);
            pushForm(row.d, translateAffinityLine(row.en, lang), row);
          }
        }
        if (row.d === 'explicit' && /^(?:Remembrancing # songworthy deeds by the line of |Glorifying the defilement of # souls in tribute to )/.test(row.en)) {
          const enLines = row.en.split('\n');
          const twLines = row.tw?.split('\n');
          const cnLines = row.cn?.split('\n');
          if (enLines.length === twLines?.length && enLines.length === cnLines?.length) {
            enLines.forEach((line, i) => {
              const synthetic = { id: row.id, d: row.d, en: line, tw: twLines[i], cn: cnLines[i] };
              pushForm(row.d, line, synthetic);
              pushForm(row.d, twLines[i], synthetic);
              pushForm(row.d, cnLines[i], synthetic);
            });
          }
        }
      }
      break;
    } catch { /* try next data generation */ }
  }
  const index = { byId, bySkel };
  tradeReverseCache.set(key, index);
  return index;
}

export function translateTradeStatReverse({ rootDir, dataDir = rootDir } = {}, line, domains = ['explicit'], { uniqueRecord = null, requireMatch = false } = {}) {
  const measured = revMeasureLine(line);
  if (!measured.clean) return null;
  // Preserve already-English lines verbatim (stripping only Ctrl+Alt+C tooltip roll bounds),
  // preventing sign flips on negative ranges or placeholder corruption on fixed constants.
  if (!measured.isCjk && !requireMatch) {
    const stripped = measured.clean.replace(REV_ACTUAL_RE, '$1');
    return /#/.test(stripped) ? null : stripped;
  }
  // Support localized Mageblood legacy display aliases (e.g. 红玉之遗 / 黄金之遗) as well as raw Trade2 aliases.
  const legacyEn = reverseLegacyLine(measured.clean);
  if (legacyEn) return legacyEn;
  const { byId, bySkel } = loadTradeReverseIndex({ rootDir, dataDir });

  // Tier 1: match directly against the unique item's own implicit/explicit mod catalog.
  if (uniqueRecord) {
    const isImp = domains.includes('implicit') && !domains.includes('explicit');
    const ownMods = isImp ? (uniqueRecord.imp ?? []) : [...(uniqueRecord.exp ?? []), ...(uniqueRecord.imp ?? [])];
    const ownHits = new Set();
    for (const m of ownMods) {
      const tradeEntry = m.statId ? byId.get(m.statId) : null;
      const forms = [m.en, m.tw, m.cn, ...(m.localeAliases ?? []), tradeEntry?.en, tradeEntry?.tw, tradeEntry?.cn].filter(Boolean);
      for (const form of forms) {
        const hit = revMatchTemplate(form, measured);
        if (!hit) continue;
        const enTarget = tradeEntry?.en ?? m.en;
        const enText = revFillEnglish(enTarget, hit.varValues)
          ?? revFillEnglish(enTarget, hit.allValues)
          ?? (m.fixed && m.en && !m.en.includes('#') ? stripQualifiers(m.en) : null);
        if (enText) { ownHits.add(enText); break; }
      }
    }
    if (ownHits.size === 1) return [...ownHits][0];
  }

  // Tier 2: reverse lookup across the official Trade2 stat mapping for the given domains.
  const preferredIds = new Set();
  if (uniqueRecord) {
    for (const m of [...(uniqueRecord.imp ?? []), ...(uniqueRecord.exp ?? [])]) {
      if (m.statId) preferredIds.add(m.statId);
      for (const cid of m.candidateIds ?? []) preferredIds.add(cid);
    }
  }
  const allCandidates = new Map();
  for (const domain of domains) {
    const mapKey = `${domain}:${measured.isCjk ? 'c' : 'e'}:${measured.skel}`;
    const bucket = bySkel.get(mapKey);
    if (!bucket) continue;
    for (const { form, entry } of bucket) {
      const hit = revMatchTemplate(form, measured);
      if (!hit) continue;
      const enText = revFillEnglish(entry.en, hit.varValues) ?? revFillEnglish(entry.en, hit.allValues);
      if (!enText) continue;
      const prev = allCandidates.get(enText);
      const isPref = preferredIds.has(entry.id);
      if (!prev || (isPref && !prev.isPref)) {
        allCandidates.set(enText, { enText, isPref, domain });
      }
    }
  }
  if (allCandidates.size === 1) return [...allCandidates.keys()][0];
  if (allCandidates.size > 1 && preferredIds.size) {
    const prefs = [...allCandidates.values()].filter(c => c.isPref);
    if (prefs.length === 1) return prefs[0].enText;
  }
  // If multiple domains matched, prefer the highest-priority domain in order.
  for (const domain of domains) {
    const domHits = [...allCandidates.values()].filter(c => c.domain === domain);
    if (domHits.length === 1) return domHits[0].enText;
  }
  return null;
}

export function translateClipboardSpecialLine({ rootDir, dataDir = rootDir } = {}, line, domain, preferredEnList = []) {
  const clean = normalizeText(line);
  if (!clean || !['skill', 'enchant'].includes(domain)) return null;
  const templates = loadUniqueDisplayTemplates({ rootDir, dataDir });
  const inputSkel = tradeSkeleton(clean);
  const numTokens = [...plainTradeText(clean).matchAll(/(?<![A-Za-z0-9_])[+-]?\d+(?:\.\d+)?(?![A-Za-z0-9_])/g)].map(m => Number(m[0]));
  const skelFor = text => {
    let norm = normalizeText(String(text ?? '').replace(/：/g, ':')).replace(/\s*:\s*/g, ': ');
    if (domain === 'skill') {
      norm = norm.replace(/^(?:Granted Skill|Grants Skill|賦予技能|赋予技能|授予技能)\s*:\s*/i, '');
    }
    return norm.replace(/(?<![A-Za-z0-9_])[+-]?\d+(?:\.\d+)?(?![A-Za-z0-9_])/g, '#').toLowerCase();
  };
  const normInput = skelFor(clean);
  const matches = [];
  for (const [key, rows] of templates.entries()) {
    if (!key.startsWith(domain + ':')) continue;
    for (const row of rows) {
      if (!row?.en) continue;
      const forms = [row.en, row.tw, row.cn].filter(Boolean);
      const hit = forms.some(form => {
        if (skelFor(form) === normInput) return true;
        if (tradeSkeleton(form) === inputSkel && domain === 'enchant') return true;
        return false;
      });
      if (!hit) continue;
      const hashCount = (row.en.match(/#/g) ?? []).length;
      if (hashCount > 0 && numTokens.length !== hashCount) continue;
      let idx = 0;
      const fill = tpl => tpl ? normalizeText(tpl.replace(/#/g, () => String(numTokens[idx++] ?? '#'))) : null;
      idx = 0;
      const en = hashCount ? fill(row.en) : row.en;
      idx = 0;
      const tw = row.tw ? (hashCount ? fill(row.tw) : row.tw) : null;
      idx = 0;
      const cn = row.cn ? (hashCount ? fill(row.cn) : row.cn) : null;
      matches.push({ en, tw, cn, id: row.id });
    }
  }
  const uniqueByEn = [...new Map(matches.map(m => [m.en, m])).values()];
  if (!uniqueByEn.length) return null;
  if (uniqueByEn.length === 1) return uniqueByEn[0];
  if (preferredEnList?.length) {
    const pref = uniqueByEn.filter(m => preferredEnList.some(p => {
      const skillName = m.en.replace(/^Grants Skill:\s*Level\s+\d+\s+/i, '').trim().toLowerCase();
      return skillName && String(p).toLowerCase().includes(skillName);
    }));
    if (pref.length === 1) return pref[0];
  }
  return null;
}

export function enrichItemAffixes({ rootDir, dataDir = rootDir, installRoot, engineDir, bonded = false, clipboard }, item) {
  const tradeCtx = { rootDir, dataDir };
  const effect = ({ raw, evidence }) => ({ raw, evidence, ...stripTags(raw, engineDir) });
  const raw = clipboard ? {
    properties: item.properties, runes: item.runes, itemLevel: item.itemLevel, sanctified: item.sanctified,
    implicitEntries: clipboard.implicits.map(effect), explicitEntries: clipboard.explicits.map(effect),
  } : parseRawItem(item, engineDir);
  const db = loadDatabase(rootDir, installRoot, dataDir);
  const slug = resolveSlug(db, item, raw.properties);
  const parsed = resolveItemEffects(raw, { db, slug, type: item.type, installRoot, bonded });
  const isJewel = item.type === 'Jewel' || jewelSlugPattern.test(slug ?? '');
  const isUnique = item.rarity === 'UNIQUE';
  const uniqueName = isUnique ? (item.title || item.name) : null;
  const uniqueDisplayFor = (domain, tags) => {
    if (!isUnique || !tags.every(tag => tag === 'implicit' || tag === 'corrupted' || tag === 'prefix' || tag === 'suffix'
      || (isJewel && ['desecrated', 'enchant', 'version', 'group'].includes(tag)))) return null;
    const displayDomain = tags.includes('desecrated') ? 'desecrated' : tags.includes('enchant') ? 'enchant' : domain;
    return { domain: displayDomain, ctx: { rootDir, dataDir, uniqueJewel: isJewel ? uniqueName : null } };
  };
  const compiledClass = !isUnique ? getCompiledClass(db, slug) : null;
  const baseDbUrls = dbUrlsFor(item.baseName);
  const dbUrls = isUnique
    ? (dbUrlsFor(uniqueName) ?? baseDbUrls)
    : (slug ? dbUrlsFor(poe2dbAffixPage(slug), 'ModifiersCalc') : baseDbUrls);
  const { names, bases, poe2dbId } = translateItemNames(engineDir, installRoot, item, rootDir, dataDir);

  const groups = { implicits: [], prefixes: [], suffixes: [], others: [] };
  const base = parsed.implicitEntries.length && !isUnique
    ? loadBasesIndexMap({ rootDir, dataDir }).find(b => b.n === item.baseName && b.slug === slug) : null;
  const baseMods = base && parseBaseImplicits(base.n, base.imp, { rootDir, dataDir, installRoot });

  for (const imp of parsed.implicitEntries) {
    const impMatch = !isUnique && imp.tags.includes('corrupted')
      ? findModMatch(compiledClass, [imp.text], imp.tags, parsed.itemLevel, [imp.template])
      : null;
    const record = formatModRecord({
      texts: [imp.text],
      rawTags: imp.tags,
      match: impMatch,
      uniqueDisplay: uniqueDisplayFor('implicit', imp.tags),
      tradeCtx,
      isJewel,
      isImplicit: true,
      slug: isUnique ? null : slug,
      origin: imp.origin,
      modDbUrls: isUnique ? dbUrls : null,
      fallbackUrls: dbUrls,
      engineDir,
      installRoot,
    });
    if (baseMods && record.affixType === 'implicit') {
      const matched = matchBaseImplicit(baseMods, record);
      if (matched) {
        Object.assign(record, matched, { pool: 'base_implicit',
          rangeText: formatRangeText(matched.ranges), rollPct: computeRollPct(matched.values, matched.ranges) });
        for (const lang of ['tw', 'cn']) {
          const lines = fillLocalizedTemplate(matched.templates[lang], rollPattern.test(matched.templates.en) ? matched.values : []);
          if (lines) record.linesByLang[lang] = lines;
        }
      }
    }
    if (imp.evidence) record.clipboard = imp.evidence;
    groups.implicits.push(record);
  }
  translateSocketLines(groups.implicits, { rootDir, dataDir }, db.rawClasses[slug]);

  if (isUnique) {
    for (const exp of parsed.explicitEntries) {
      const record = formatModRecord({
        texts: [exp.text],
        rawTags: exp.tags,
        match: null,
        uniqueDisplay: uniqueDisplayFor('explicit', exp.tags),
        tradeCtx,
        isJewel,
        isImplicit: false,
        slug: null,
        modDbUrls: dbUrls,
        fallbackUrls: dbUrls,
        engineDir,
        installRoot,
      });
      if (exp.evidence) record.clipboard = { ...exp.evidence };
      groups.others.push(record);
    }
    translateUniqueSentences(groups.implicits, true);
    translateUniqueSentences(groups.others);
    translateGroupedLines(groups.others, { rootDir, dataDir }, 'explicit');
    if (clipboard?.uniqueRecord) {
      for (const [records, mods] of [[groups.implicits, clipboard.uniqueRecord.imp], [groups.others, clipboard.uniqueRecord.exp]]) {
        const supplemental = mods.filter(m => m.localeSource);
        for (const row of records) {
          if (!supplemental.length || row.tagKeys.some(tag => tag !== 'implicit')) continue;
          for (const lang of ['tw', 'cn']) {
            const text = localizeUniqueRoll(row.text, lang, supplemental);
            if (text) row.linesByLang[lang] = [text];
          }
        }
      }
    }
  } else {
    const list = [...parsed.explicitEntries];
    const matched = [];
    while (list.length) {
      const { indices, match } = matchExplicit(compiledClass, list, parsed.itemLevel);
      const slice = indices.map(i => list[i]);
      for (const i of indices.reverse()) list.splice(i, 1);
      matched.push({ slice, match });
    }
    resolveSharedPositions(compiledClass, matched, parsed.itemLevel);
    for (const { slice, match } of matched) {
      const record = formatModRecord({
        texts: slice.map(entry => entry.text),
        rawTags: [...new Set(slice.flatMap(entry => entry.tags))],
        match,
        tradeCtx,
        isJewel,
        isImplicit: false,
        slug,
        modDbUrls: null,
        fallbackUrls: dbUrls,
        engineDir,
        installRoot,
      });
      if (slice[0].evidence) {
        const evidence = slice[0].evidence;
        record.clipboard = { ...evidence,
          end: slice.at(-1).evidence.end,
          lines: evidence.raw ? evidence.lines : slice.flatMap(e => e.evidence.lines),
          mapping: !match ? 'unmapped' : match.ambiguousPosition || match.inferredSide ? 'ambiguous' : 'matched',
        };
      }
      if (record.affixType === 'prefix') groups.prefixes.push(record);
      else if (record.affixType === 'suffix') groups.suffixes.push(record);
      else groups.others.push(record);
    }
  }

  const runeNames = {};
  for (const runeEn of parsed.runes) {
    if (!runeEn || /^(?:None|Empty)$/i.test(runeEn) || runeNames[runeEn]) continue;
    const translated = translateRuneName(engineDir, installRoot, runeEn, rootDir, dataDir);
    if (translated) runeNames[runeEn] = translated;
  }

  attachTermHelpToGroups(groups, { rootDir, engineDir, installRoot, dataDir });

  return {
    properties: parsed.properties,
    mods: [...parsed.implicitEntries, ...parsed.explicitEntries].map(entry => entry.raw),
    names,
    bases,
    ...(Object.keys(runeNames).length ? { runeNames } : {}),
    poe2dbId,
    affixData: {
      slug,
      isJewel,
      isUnique,
      dbUrl: dbUrls?.tw ?? null,
      dbUrls,
      baseDbUrls,
      itemLevel: parsed.itemLevel,
      sockets: itemSockets(parsed.properties),
      runes: parsed.runes,
      sanctified: parsed.sanctified,
      corrupted: Boolean(item.corrupted || /^(?:Twice )?Corrupted\s*$|^已腐化\s*$/im.test(item.raw ?? '')),
      mirrored: Boolean(item.mirrored || /^(?:Mirrored|已复制|已複製)\s*$/im.test(item.raw ?? '')),
      fractured: Boolean(item.fractured || /^Fractured Item\s*$/im.test(item.raw ?? '')),
      unidentified: Boolean(item.unidentified || /^Unidentified\s*$/im.test(item.raw ?? '')),
      patch: db.patch,
      prefixCount: groups.prefixes.length,
      suffixCount: groups.suffixes.length,
      groups,
    },
  };
}

function resolveSingleBaseSlug(db, { slug, baseName }, rules) {
  if (slug && db.rawClasses[slug]) return slug;
  const cleanBase = stripBaseNamePrefix(normalizeText(baseName), rules);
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
  const rules = loadTradeRules({ rootDir, dataDir });
  const exactSlug = resolveSingleBaseSlug(db, { slug, baseName }, rules);
  if ((limitBaseType || lockPoolSlug) && exactSlug) return [exactSlug];
  const catSlugs = category ? rules.categoryToSlugs[category] : null;
  if (catSlugs?.length) {
    const valid = catSlugs.filter(s => Boolean(db.rawClasses[s]));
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
  affixType: requestedAffixType = null,
  revealedNormal = false,
  hybridKeys = null,
  includeStackableKeys = false,
  linkedParts = [],
  knownAffixes = {},
} = {}) {
  const rules = loadTradeRules({ rootDir, dataDir });
  // Non-explicit-affix domains (configured in l10n/trade-rules.json) are not gated by explicit roll pools
  if (rules.nonExplicitRollDomainsSet.has(domain)) {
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

  const explicitPools = rules.affixRules.explicitPoolOrder?.length
    ? rules.affixRules.explicitPoolOrder
    : poolPriority.default.filter(p => p !== 'corrupted' && p !== 'corruption_upgrade');
  // An abyssal prefix and a regular suffix may have identical wording, but
  // their official filters belong to separate domains.
  const poolOrder = domain === 'desecrated' ? (revealedNormal ? ['normal'] : ['desecrated'])
    : explicitPools.filter(p => p !== 'desecrated');

  let chosenPool = null;
  let collected = [];
  const getHits = (pool, hybrid) => {
    if (hybridKeys) {
      if (!hybrid) return [];
      return linkedParts.flatMap(({ key, ranges }) => {
        if (!hybridKeys.has(key)) return [];
        const entry = pool.byAffixKey.get(key);
        if (!entry || (requestedAffixType && entry.affixType !== requestedAffixType)) return [];
        return [{ ...entry, ranges, isHybridOnly: true }];
      });
    }
    const hits = hybrid
      ? (pool.byHybridLine.get(skel) ?? []).map(hit => ({ ...hit.entry, ranges: hit.ranges, isHybridOnly: true }))
      : (pool.bySkeleton.get(skel) ?? []);
    const fallback = hits.filter(hit => knownAffixes[hit.affixLinkKey]?.domain !== domain);
    const verified = linkedParts.flatMap(({ key, count, ranges }) => {
      const entry = pool.byAffixKey.get(key);
      if (!entry || (entry.lineCount > count) !== hybrid) return [];
      return [{ ...entry, ranges, isHybridOnly: hybrid }];
    });
    return [...verified, ...fallback].filter(entry => !requestedAffixType || entry.affixType === requestedAffixType);
  };
  for (const poolName of poolOrder) {
    const hits = [];
    for (const s of slugs) {
      const compiled = getCompiledClass(db, s);
      const pool = compiled?.pools?.get(poolName);
      if (!pool) continue;
      hits.push(...getHits(pool, false));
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
        if (pool) hybridHits.push(...getHits(pool, true));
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
      hasBothSides: false,
      tierCount: 0,
      tiers: [],
    };
  }

  // A shared official stat can occur on both a prefix and a suffix.
  const typeCounts = new Map();
  const maxByType = new Map();
  for (const e of collected) {
    if (e.affixType === 'prefix' || e.affixType === 'suffix') {
      typeCounts.set(e.affixType, (typeCounts.get(e.affixType) ?? 0) + 1);
      const { max } = summarizeRanges(e.ranges);
      if (Number.isFinite(max)) maxByType.set(e.affixType, Math.max(maxByType.get(e.affixType) ?? -Infinity, max));
    }
  }
  let affixType = null;
  if (typeCounts.size) {
    affixType = [...typeCounts.entries()].sort((a, b) =>
      (maxByType.get(b[0]) ?? -Infinity) - (maxByType.get(a[0]) ?? -Infinity) || b[1] - a[1],
    )[0][0];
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
    // A component may repeat across tiers. Rank and deduplicate by the whole modifier.
    const key = hybridKeys ? entry.affixLinkKey : `${min ?? 'x'}|${max ?? 'x'}`;
    const prev = tierBySpan.get(key);
    if (!prev || entry.level < prev.ilvlReq) {
      tierBySpan.set(key, {
        min,
        max,
        sourceTier: entry.tier,
        ilvlReq: entry.level ?? 1,
        pool: chosenPool,
        rangeText: formatRangeText(entry.ranges),
        ...(rm ? { rollRanges: entry.ranges.map(pair => [...pair]) } : {}),
        modId: entry.modId ?? null,
      });
    }
  }

  const sortedTiers = [...tierBySpan.values()].sort((a, b) => {
    if (hybridKeys) return a.sourceTier - b.sourceTier || b.ilvlReq - a.ilvlReq;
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
    ...(t.rollRanges ? { rollRanges: t.rollRanges } : {}),
    modId: t.modId,
  }));

  const numericMins = tiers.map(t => t.min).filter(Number.isFinite);
  const numericMaxs = tiers.map(t => t.max).filter(Number.isFinite);
  const minRoll = numericMins.length ? Math.min(...numericMins) : null;
  const maxRoll = numericMaxs.length ? Math.max(...numericMaxs) : null;

  const isHybridOnly = filtered.every(e => Boolean(e.isHybridOnly));
  // Check if any multi-line hybrid mod in the same pool(s) also contributes this exact line (e.g. Spell Damage + Mana on Wands, ES% + Life on Helmets)
  let hybridMax = 0;
  const stackableKeys = new Set();
  if (!isHybridOnly) {
    for (const s of slugs) {
      const compiled = getCompiledClass(db, s);
      const pool = compiled?.pools?.get(chosenPool);
      if (!pool) continue;
      const singles = getHits(pool, false).filter(e => e.affixType === affixType);
      for (const h of getHits(pool, true)) {
        const { max } = summarizeRanges(h.ranges);
        if (!Number.isFinite(max)) continue;
        if (h.affixType === affixType) {
          // Only stack independent families that coexist on the same base.
          for (const single of singles) {
            if (single.families.some(f => h.families.includes(f))) continue;
            const singleMax = summarizeRanges(single.ranges).max;
            if (!Number.isFinite(singleMax) || !Number.isFinite(maxRoll)) continue;
            hybridMax = Math.max(hybridMax, singleMax + max - maxRoll);
            if (includeStackableKeys) stackableKeys.add(h.affixLinkKey);
          }
        }
        // Stun threshold and accuracy can also come from a hybrid on the
        // opposite side. Only count independently verified contributions.
        else if (['prefix', 'suffix'].includes(h.affixType) && knownAffixes[h.affixLinkKey]?.domain === domain
          && getHits(pool, false).some(e => e.affixType === affixType && knownAffixes[e.affixLinkKey]?.domain === domain
            && !e.families.some(f => h.families.includes(f)))) {
          maxByType.set(h.affixType, Math.max(maxByType.get(h.affixType) ?? -Infinity, max));
        }
      }
    }
  }
  const hasBothSides = maxByType.has('prefix') && maxByType.has('suffix');
  const additionalAffixMax = [...maxByType.entries()]
    .filter(([type]) => type !== affixType)
    .reduce((sum, [, max]) => sum + Math.max(0, max), 0);
  const combinedMaxRoll = Number.isFinite(maxRoll)
    ? Number((maxRoll + hybridMax + additionalAffixMax).toFixed(1))
    : maxRoll;

  return {
    poolChecked: true,
    available: true,
    slugs,
    affixType,
    pool: chosenPool,
    isHybridOnly,
    ...(hybridKeys ? { hybridSeries: true } : {}),
    ...(stackableKeys.size ? { stackableHybridKeys: [...stackableKeys] } : {}),
    isRangeMod,
    minRoll,
    maxRoll,
    hybridMax: hybridMax > 0 ? hybridMax : null,
    additionalAffixMax: additionalAffixMax > 0 ? additionalAffixMax : null,
    hasBothSides,
    combinedMaxRoll,
    tierCount: tiers.length,
    tiers,
  };
}

export function enumerateClassAffixes({ rootDir, dataDir = rootDir, installRoot }, {
  slug,
  pools = ['normal'],
  itemLevel = null,
  includeSynthetic = false,
  includeTradeLinks = true,
} = {}) {
  const db = loadDatabase(rootDir, installRoot, dataDir);
  if (!db || !slug || !db.rawClasses?.[slug]) {
    return {
      slug: slug || null,
      poolCoverage: {
        patch: db?.patch ?? null,
        source: db?.source ?? 'none',
        poolsChecked: [],
        totalAffixes: 0,
      },
      affixes: [],
    };
  }

  const compiled = getCompiledClass(db, slug);
  const verifiedLinks = includeTradeLinks ? getVerifiedFourDomainLinks({ baseRoot: rootDir, dataDir }) : null;
  const maxIlvl = (itemLevel !== null && itemLevel !== undefined && Number.isFinite(Number(itemLevel)))
    ? Number(itemLevel)
    : null;
  const poolsChecked = [];
  const affixes = [];

  const linksMap = verifiedLinks?.links ?? verifiedLinks?.affixes ?? null;
  for (const poolName of pools) {
    const pool = compiled?.pools?.get(poolName);
    if (!pool) continue;
    poolsChecked.push(poolName);
    for (const entry of pool.allEntries) {
      if (!includeSynthetic && entry.syntheticModId) continue;
      if (maxIlvl !== null && entry.level > maxIlvl) continue;
      const verified = entry.affixLinkKey ? (linksMap?.[entry.affixLinkKey] ?? null) : null;
      const tradeParts = Array.isArray(verified?.parts) ? verified.parts : null;
      const tradeStatIds = tradeParts ? [...new Set(tradeParts.map(p => p.id).filter(Boolean))] : null;
      affixes.push({
        slug,
        pool: entry.pool,
        domain: 'explicit',
        affixType: entry.affixType,
        modId: entry.modId,
        syntheticModId: entry.syntheticModId,
        affixLinkKey: entry.affixLinkKey,
        family: entry.family,
        families: entry.families,
        ilvlReq: entry.level,
        tier: entry.tier,
        tierCount: entry.tierCount,
        weight: entry.weight,
        name: entry.name,
        template: entry.enTemplate,
        twTemplate: entry.twTemplate,
        cnTemplate: entry.cnTemplate,
        lines: entry.lines,
        rollRanges: entry.ranges,
        lineParts: entry.lineParts,
        tradeParts,
        tradeStatIds,
      });
    }
  }

  return {
    slug,
    poolCoverage: {
      patch: db.patch,
      source: db.source,
      poolsChecked,
      totalAffixes: affixes.length,
    },
    affixes,
  };
}

function loadBasesIndexMap({ rootDir, dataDir = rootDir } = {}) {
  const key = `${rootDir ?? ''}|${dataDir ?? ''}`;
  if (basesIndexCache.has(key)) return basesIndexCache.get(key);
  const candidates = l10nFileCandidates(rootDir, dataDir, 'bases-index.json.gz').map(([path]) => path);
  let bases = [];
  for (const p of candidates) {
    if (!p || !existsSync(p)) continue;
    try {
      const parsed = JSON.parse(gunzipSync(readFileSync(p)).toString('utf8'));
      if (Array.isArray(parsed?.bases) && parsed.bases.length) {
        bases = parsed.bases;
        break;
      }
    } catch { /* try next candidate */ }
  }
  basesIndexCache.set(key, bases);
  return bases;
}

const SPECIAL_IMPLICIT_RE = /(?:\{variant:|Grants Skill:|additional Skill Slot|Modifier allowed|as though it was|Trigger |Gain .* on Kill|Socketed)/i;

export function parseBaseImplicits(baseName, impRaw, ctx = null) {
  if (!impRaw || typeof impRaw !== 'string') {
    return { implicitLines: [], implicitAffixes: [], hasSpecialImplicit: false };
  }
  // PoB wraps this single sentence at "on / Hit". The game displays one roll.
  const segments = impRaw.replace(/(Ambushing Hits with this Weapon inflict Corrupted Blood on) \/ (Hit equal to )/, '$1 $2')
    .split(/\s+\/\s+|\r?\n/).map(normalizeText).filter(Boolean);
  const implicitLines = [];
  const implicitAffixes = [];
  let hasSpecialImplicit = false;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (SPECIAL_IMPLICIT_RE.test(seg)) {
      hasSpecialImplicit = true;
      implicitLines.push(seg);
      continue;
    }
    const cleanSeg = stripTags(seg).text;
    if (!cleanSeg) continue;
    implicitLines.push(cleanSeg);
    const compiled = compileTemplate(cleanSeg);
    if (compiled) {
      const templates = localizeBaseImplicitTemplate(cleanSeg, ctx);
      implicitAffixes.push({
        affixType: 'implicit',
        pool: 'base_implicit',
        modId: `implicit:${baseName}:${i}`,
        families: [`BaseImplicit:${baseName}:${i}`],
        ilvlReq: 1,
        tier: 1,
        template: cleanSeg,
        templates,
        lines: compiled.lines,
        rollRanges: compiled.ranges,
      });
    }
  }

  return { implicitLines, implicitAffixes, hasSpecialImplicit };
}

export function listBasesForSlug({ rootDir, dataDir = rootDir, installRoot = null }, { slug, maxReqLevel = null } = {}) {
  const allBases = loadBasesIndexMap({ rootDir, dataDir });
  const maxLvl = (maxReqLevel !== null && maxReqLevel !== undefined && Number.isFinite(Number(maxReqLevel)))
    ? Number(maxReqLevel)
    : null;
  const out = [];
  for (const b of allBases) {
    if (slug && b.slug !== slug) continue;
    const reqLevel = Number(b.lvl) || 0;
    if (maxLvl !== null && reqLevel > maxLvl) continue;
    const parsed = parseBaseImplicits(b.n, b.imp, { rootDir, dataDir, installRoot });
    out.push({
      baseName: b.n,
      names: { en: b.n, tw: b.tw || b.n, cn: b.cn || b.tw || b.n },
      cat: b.cat,
      sub: b.sub || 'default',
      slug: b.slug,
      reqLevel,
      implicitRaw: b.imp ?? null,
      implicitLines: parsed.implicitLines,
      implicitAffixes: parsed.implicitAffixes,
      hasSpecialImplicit: parsed.hasSpecialImplicit,
    });
  }
  return out;
}
