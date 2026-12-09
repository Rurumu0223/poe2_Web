import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const poe2dbOrigin = 'https://poe2db.tw/cn/';
const propertyPattern = /^(?:Quality:|Item Level:|LevelReq:|Armou?r:|Evasion:|Energy Shield:|Runic Ward:|Spirit:|Sockets:|Rune:|Requirements?:|Physical Damage:|Critical Strike Chance:|Attacks per Second:|Block Chance:|Radius:|Limited to:|Charm Slots:)/i;
const metaSkipPattern = /^(?:Unique ID:|Rarity:|Item Level:|Quality:|LevelReq:|Sockets:|Rune:|Implicits:|ExplicitMods:|Locked:|Variant:|Selected Variant:|Armou?r:|Evasion:|Energy Shield:|Runic Ward:|Spirit:|Radius:|Limited to:|Charm Slots:|Physical Damage:|Critical Strike Chance:|Attacks per Second:|Block Chance:|Requirements?:)/i;
const statusLines = new Set(['corrupted', 'mirrored', 'split', 'unidentified', 'sanctified', '已腐化', '已复制']);
const jewelSlugPattern = /^(?:Time-Lost_)?(?:Ruby|Emerald|Sapphire|Diamond)$/;
const poolLabels = {
  essence: '精华',
  perfect_essence: '完美精华',
  desecrated: '亵渎',
  corrupted: '腐化',
  corruption_upgrade: '腐化强化',
  liquid: '精炼',
  destruction: '毁灭',
  socketable: '符文',
  bonded: '羁绊',
};
const poolPriority = {
  desecrated: ['desecrated', 'normal', 'essence', 'perfect_essence', 'liquid', 'destruction'],
  corrupted: ['corrupted', 'corruption_upgrade', 'normal'],
  default: ['normal', 'essence', 'perfect_essence', 'desecrated', 'liquid', 'destruction', 'corrupted', 'corruption_upgrade'],
};
const typeFallbacks = {
  Ring: 'Rings',
  Amulet: 'Amulets',
  Belt: 'Belts',
  Quiver: 'Quivers',
  Focus: 'Foci',
  Wand: 'Wands',
  Sceptre: 'Sceptres',
  Staff: 'Staves',
  Bow: 'Bows',
  Crossbow: 'Crossbows',
  Quarterstaff: 'Quarterstaves',
  Spear: 'Spears',
  Talisman: 'Talismans',
  Buckler: 'Bucklers',
  Charm: 'Charms',
  Claw: 'Claws',
  Dagger: 'Daggers',
  Flail: 'Flails',
  Trap: 'Traps',
  'One Handed Mace': 'One_Hand_Maces',
  'Two Handed Mace': 'Two_Hand_Maces',
  'One Handed Sword': 'One_Hand_Swords',
  'Two Handed Sword': 'Two_Hand_Swords',
  'One Handed Axe': 'One_Hand_Axes',
  'Two Handed Axe': 'Two_Hand_Axes',
};

const cache = new Map();

function dbPage(name, hash = '') {
  if (!name) return null;
  const slug = encodeURIComponent(name.trim().replace(/\s+/g, '_'));
  return poe2dbOrigin + slug + (hash ? '#' + hash : '');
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
  const tokenPattern = /\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)|([+-]?\d+(?:\.\d+)?)/g;

  for (const line of rawLines) {
    let pattern = '';
    let skeleton = '';
    let last = 0;
    for (const match of line.matchAll(tokenPattern)) {
      const literal = line.slice(last, match.index);
      pattern += escapeRegex(literal).replace(/\\\+/g, '\\+?').replace(/\\ /g, '\\s+');
      skeleton += literal;
      if (match[1] !== undefined && match[2] !== undefined) {
        const a = Number(match[1]);
        const b = Number(match[2]);
        ranges.push([Math.min(a, b), Math.max(a, b)]);
        pattern += '([+-]?\\d+(?:\\.\\d+)?)';
        skeleton += '#';
      } else {
        const value = Number(match[3]);
        ranges.push([value, value]);
        pattern += '([+-]?\\d+(?:\\.\\d+)?)';
        skeleton += '#';
      }
      last = match.index + match[0].length;
    }
    const tail = line.slice(last);
    pattern += escapeRegex(tail).replace(/\\\+/g, '\\+?').replace(/\\ /g, '\\s+');
    skeleton += tail;
    lineRegexes.push(new RegExp('^' + pattern + '$', 'i'));
    skeletons.push(skeleton.toLowerCase().replace(/\+#/g, '#').replace(/\s+/g, ' ').trim());
  }

  const maxSum = ranges.reduce((sum, [, max]) => sum + Math.abs(max), 0);
  return {
    lineCount: rawLines.length,
    lines: rawLines,
    lineRegexes,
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
  const parts = [];
  for (const [min, max] of ranges) {
    parts.push(min === max ? formatNumber(min) : `${formatNumber(min)}–${formatNumber(max)}`);
  }
  return parts.join(' / ');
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

function compileClassPools(classData) {
  const pools = new Map();
  for (const [poolName, rawMods] of Object.entries(classData?.pools ?? {})) {
    if (!Array.isArray(rawMods) || !rawMods.length) continue;
    const grouped = new Map();
    for (const mod of rawMods) {
      const compiled = compileTemplate(mod.stat_text);
      if (!compiled) continue;
      const family = (Array.isArray(mod.families) && mod.families[0]) || mod.mod_id;
      const affixType = mod.gen_type_id === 1 ? 'prefix'
        : mod.gen_type_id === 2 ? 'suffix'
        : mod.gen_type_id === 5 ? 'corrupted'
        : mod.gen_type_id === 3 ? 'corruption_upgrade'
        : 'other';
      const groupKey = `${affixType}:${family}:${compiled.skeletonKey}`;
      if (!grouped.has(groupKey)) grouped.set(groupKey, []);
      grouped.get(groupKey).push({
        modId: mod.mod_id,
        name: mod.name ?? '',
        level: Number(mod.level) || 1,
        weight: Number(mod.drop_chance) || 0,
        pool: poolName,
        family,
        affixType,
        tags: mod.tags ?? [],
        idNum: modTrailingNum(mod.mod_id),
        ...compiled,
      });
    }

    const bySkeleton = new Map();
    const multiLine = [];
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
        if (entry.lineCount > 1) multiLine.push(entry);
      }
    }
    pools.set(poolName, { bySkeleton, multiLine });
  }
  return { pools, measured: Boolean(classData?.has_measured_normal_weights) };
}

function loadDatabase(installRoot) {
  if (!installRoot) return null;
  const candidates = [
    join(installRoot, 'bin', 'assets', 'ssot', 'data'),
    join(installRoot, 'assets', 'ssot', 'data'),
  ];
  const dataDir = candidates.find(dir => existsSync(join(dir, 'modsview_weights.json.gz')));
  if (!dataDir) return null;
  if (cache.has(dataDir)) return cache.get(dataDir);

  try {
    const weights = JSON.parse(gunzipSync(readFileSync(join(dataDir, 'modsview_weights.json.gz'))).toString('utf8'));
    const l10nPath = join(dataDir, 'poe2_craft_l10n.json.gz');
    const l10n = existsSync(l10nPath)
      ? JSON.parse(gunzipSync(readFileSync(l10nPath)).toString('utf8'))
      : { base_to_slug: {} };
    const db = {
      patch: weights.patch ?? null,
      baseToSlug: l10n.base_to_slug ?? {},
      rawClasses: weights.classes ?? {},
      compiledClasses: new Map(),
    };
    cache.set(dataDir, db);
    return db;
  } catch {
    return null;
  }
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
    'Body Armour': 'Body_Armours',
    Helmet: 'Helmets',
    Gloves: 'Gloves',
    Boots: 'Boots',
    Shield: 'Shields',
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
      } else {
        if (explicitEntries.length && /^without being connected to your tree\b/i.test(text)) {
          explicitEntries[explicitEntries.length - 1].text += ' ' + text;
          explicitEntries[explicitEntries.length - 1].raw += ' ' + rawLine;
          allMods[allMods.length - 1] += ' ' + rawLine;
        } else {
          explicitEntries.push({ raw: rawLine, tags, text });
          allMods.push(rawLine);
        }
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
    for (let j = 1; j < match.length; j++) {
      values.push(Number(match[j]));
    }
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
      if (aboveTop) {
        outOfRange.push({ entry: entry.topTier, values, outOfRange: 'above' });
      } else if (belowBottom) {
        outOfRange.push({ entry: entry.bottomTier, values, outOfRange: 'below' });
      }
    }
  }

  if (exact.length) {
    exact.sort((a, b) => {
      const aLegal = itemLevel ? (a.entry.level <= itemLevel ? 0 : 1) : 0;
      const bLegal = itemLevel ? (b.entry.level <= itemLevel ? 0 : 1) : 0;
      if (aLegal !== bLegal) return aLegal - bLegal;
      return a.entry.tier - b.entry.tier;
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

  for (const poolName of order) {
    const pool = compiledClass.pools.get(poolName);
    if (!pool) continue;
    const candidates = pool.bySkeleton.get(key);
    if (!candidates?.length) continue;
    const hit = pickBestCandidate(candidates, texts, itemLevel, false);
    if (hit) return hit;
  }

  for (const poolName of order) {
    const pool = compiledClass.pools.get(poolName);
    if (!pool) continue;
    const candidates = pool.bySkeleton.get(key);
    if (!candidates?.length) continue;
    const hit = pickBestCandidate(candidates, texts, itemLevel, true);
    if (hit) return hit;
  }
  return null;
}

function buildModTags(rawTags, match, isImplicit) {
  const result = [];
  const push = label => { if (label && !result.includes(label)) result.push(label); };
  if (rawTags.includes('rune')) push('符文');
  if (rawTags.includes('enchant') && !rawTags.includes('rune')) push('附魔');
  if (rawTags.includes('fractured')) push('破裂');
  if (rawTags.includes('desecrated')) push('亵渎');
  if (rawTags.includes('crafted')) push('工艺');
  if (rawTags.includes('corrupted')) push('腐化');
  if (rawTags.includes('custom')) push('自定义');
  if (isImplicit && !result.length) push('基底');
  if (match?.entry?.pool && match.entry.pool !== 'normal') {
    push(poolLabels[match.entry.pool]);
  }
  if (match?.outOfRange === 'above') push('超T1');
  if (match?.outOfRange === 'below') push('低于常规');
  return result;
}

function formatModRecord({ texts, rawTags, match, isJewel, isImplicit, slug, modDbUrl, fallbackUrl }) {
  const entry = match?.entry;
  const tags = buildModTags(rawTags, match, isImplicit);
  if (rawTags.includes('rune') && /^Bonded:/i.test(texts[0])) {
    if (!tags.includes('羁绊')) tags.push('羁绊');
  }
  if (rawTags.includes('enchant') && /^Allocates\s+/i.test(texts[0])) {
    const idx = tags.indexOf('附魔');
    if (idx >= 0) tags[idx] = '涂灌';
    else tags.unshift('涂灌');
  }

  const showTier = Boolean(entry && entry.tierCount > 1 && entry.pool !== 'corrupted' && entry.pool !== 'corruption_upgrade');
  const tier = showTier ? entry.tier : null;
  const tierCount = showTier ? entry.tierCount : null;
  const tierNote = showTier && match?.outOfRange === 'above' ? 'T1+' : null;
  const rangeText = entry ? formatRangeText(entry.ranges) : null;
  const rollPct = entry && !match?.outOfRange ? computeRollPct(match.values, entry.ranges) : null;
  const affixType = isImplicit
    ? (rawTags.includes('rune') ? 'rune' : rawTags.includes('enchant') ? 'enchant' : rawTags.includes('corrupted') ? 'corrupted' : 'implicit')
    : (entry?.affixType ?? 'other');
  const dbUrl = modDbUrl || (slug ? dbPage(slug, 'ModifiersCalc') : fallbackUrl);
  const labelParts = ['在流放编年史查看'];
  if (slug) labelParts.push(slug);
  if (tier) labelParts.push(tierNote ?? ('T' + tier));
  if (entry?.level > 1) labelParts.push('需求物等 ' + entry.level);
  if (entry?.modId) labelParts.push(entry.modId);

  return {
    text: texts.join(' / '),
    lines: texts,
    affixType,
    pool: entry?.pool ?? null,
    tags,
    tier,
    tierCount,
    tierNote,
    rangeText,
    rollPct,
    ilvlReq: entry?.level ?? null,
    modId: entry?.modId ?? null,
    dbUrl,
    dbLabel: labelParts.join(' · '),
    isJewel,
  };
}

export function enrichItemAffixes(installRoot, item) {
  const parsed = parseRawItem(item);
  const db = loadDatabase(installRoot);
  const slug = resolveSlug(db, item, parsed.properties);
  const isJewel = item.type === 'Jewel' || jewelSlugPattern.test(slug ?? '');
  const isUnique = item.rarity === 'UNIQUE';
  const compiledClass = !isUnique ? getCompiledClass(db, slug) : null;
  const uniqueName = isUnique ? (item.title || item.name) : null;
  const baseDbUrl = dbPage(item.baseName);
  const dbUrl = isUnique
    ? dbPage(uniqueName) ?? baseDbUrl
    : (slug ? dbPage(slug, 'ModifiersCalc') : baseDbUrl);

  const groups = { implicits: [], prefixes: [], suffixes: [], others: [] };
  const primaryRune = parsed.runes[0] ?? null;

  for (const imp of parsed.implicitEntries) {
    const impMatch = !isUnique && imp.tags.includes('corrupted')
      ? findModMatch(compiledClass, [imp.text], ['corrupted'], parsed.itemLevel)
      : null;
    const runeUrl = imp.tags.includes('rune') && primaryRune ? dbPage(primaryRune) : null;
    groups.implicits.push(formatModRecord({
      texts: [imp.text],
      rawTags: imp.tags,
      match: impMatch,
      isJewel,
      isImplicit: true,
      slug: isUnique ? null : slug,
      modDbUrl: runeUrl || (isUnique ? dbUrl : null),
      fallbackUrl: dbUrl,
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
        modDbUrl: dbUrl,
        fallbackUrl: dbUrl,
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
        modDbUrl: null,
        fallbackUrl: dbUrl,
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
    affixData: {
      slug,
      isJewel,
      isUnique,
      dbUrl,
      baseDbUrl,
      itemLevel: parsed.itemLevel,
      sanctified: parsed.sanctified,
      patch: db?.patch ?? null,
      prefixCount: groups.prefixes.length,
      suffixCount: groups.suffixes.length,
      groups,
    },
  };
}
