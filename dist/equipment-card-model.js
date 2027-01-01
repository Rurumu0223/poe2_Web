// Pure editable equipment card model and PoB2 item text synthesizer.
// Shared across browser UI, server routes, and Node tests.
import { affixTagLabel } from './affix-origin.js';

const RARITIES = new Set(['NORMAL', 'MAGIC', 'RARE', 'UNIQUE']);
const NUMERIC_TOKEN_RE = /([+-]?\d+(?:\.\d+)?)/g;

const ITEM_TYPE_TO_CATEGORY = new Map([
  ['Helmet', 'armour.helmet'],
  ['Body Armour', 'armour.chest'],
  ['Gloves', 'armour.gloves'],
  ['Boots', 'armour.boots'],
  ['Amulet', 'accessory.amulet'],
  ['Ring', 'accessory.ring'],
  ['Belt', 'accessory.belt'],
  ['Shield', 'armour.shield'],
  ['Buckler', 'armour.buckler'],
  ['Focus', 'armour.focus'],
  ['Quiver', 'armour.quiver'],
  ['Jewel', 'jewel'],
  ['Wand', 'weapon.wand'],
  ['Staff', 'weapon.staff'],
  ['Quarterstaff', 'weapon.warstaff'],
  ['Sceptre', 'weapon.sceptre'],
  ['Bow', 'weapon.bow'],
  ['Crossbow', 'weapon.crossbow'],
  ['Spear', 'weapon.spear'],
  ['One Hand Mace', 'weapon.onemace'],
  ['Two Hand Mace', 'weapon.twomace'],
  ['One Hand Sword', 'weapon.onesword'],
  ['Two Hand Sword', 'weapon.twosword'],
  ['One Hand Axe', 'weapon.oneaxe'],
  ['Two Hand Axe', 'weapon.twoaxe'],
  ['Dagger', 'weapon.dagger'],
  ['Claw', 'weapon.claw'],
  ['Flail', 'weapon.flail'],
  ['Talisman', 'weapon.talisman'],
  ['Flask', 'flask'],
  ['Charm', 'charm'],
]);

const SLOT_BASE_CATEGORY = new Map([
  ['Helmet', 'armour.helmet'],
  ['Body Armour', 'armour.chest'],
  ['Gloves', 'armour.gloves'],
  ['Boots', 'armour.boots'],
  ['Amulet', 'accessory.amulet'],
  ['Ring 1', 'accessory.ring'],
  ['Ring 2', 'accessory.ring'],
  ['Ring 3', 'accessory.ring'],
  ['Belt', 'accessory.belt'],
]);

const ONE_HAND_WEAPONS = new Set([
  'weapon.sceptre',
  'weapon.oneaxe',
  'weapon.onesword',
  'weapon.onemace',
  'weapon.flail',
  'weapon.dagger',
  'weapon.claw',
  'weapon.wand',
]);

const OFFHAND_CATEGORIES = new Set([
  'armour.shield',
  'armour.buckler',
  'armour.focus',
  'armour.quiver',
]);

let nextModId = 1;
function makeModId(prefix = 'm') {
  return `${prefix}_${nextModId++}`;
}

export function cleanModLine(text = '') {
  return String(text ?? '')
    .replace(/\^x[\da-f]{6}|\^\d/gi, '')
    .replace(/^(?:\{[^{}]+\}\s*)+/, '')
    .replace(/[^\S\n]+/g, ' ')
    .trim();
}

export function countPlaceholders(templateEn = '') {
  const matches = String(templateEn ?? '').match(/#/g);
  return matches ? matches.length : 0;
}

export function extractTemplateAndValues(rawEnLine = '') {
  const cleaned = cleanModLine(rawEnLine);
  if (!cleaned) return { templateEn: '', values: [] };
  const values = [];
  const templateEn = cleaned.replace(NUMERIC_TOKEN_RE, match => {
    const num = Number(match);
    if (!Number.isFinite(num)) return match;
    if (match.startsWith('+')) {
      values.push(match.slice(1));
      return '+#';
    }
    values.push(match);
    return '#';
  });
  return { templateEn, values };
}

export function renderModLineEn(mod) {
  if (!mod) return { ok: false, missingCount: 1, line: '' };
  const baseTemplate = String(mod.templateEn ?? '').replace(/\s*\(Local\)\s*$/i, '').trim();
  if (!baseTemplate) return { ok: false, missingCount: 1, line: '' };
  if (mod.optionText && countPlaceholders(baseTemplate) === 1) {
    return { ok: true, line: baseTemplate.replace('#', String(mod.optionText).trim()) };
  }
  const expected = countPlaceholders(baseTemplate);
  if (expected === 0) return { ok: true, line: baseTemplate };
  const vals = Array.isArray(mod.values) ? mod.values : [];
  let missingCount = 0;
  let index = 0;
  const line = baseTemplate.replace(/\+?#/g, token => {
    const hasPlus = token.startsWith('+');
    const raw = index < vals.length ? vals[index] : '';
    index += 1;
    const str = raw == null ? '' : String(raw).trim();
    const num = Number(str);
    if (!str || !Number.isFinite(num)) {
      missingCount += 1;
      return token;
    }
    if (hasPlus) return str.startsWith('-') || str.startsWith('+') ? str : `+${str}`;
    return str;
  });
  if (missingCount > 0) return { ok: false, missingCount, line };
  return { ok: true, line };
}

export function renderModLineLocalized(mod) {
  const tpl = String(mod?.templateLoc || mod?.templateEn || '').trim();
  if (!tpl) return '';
  if (mod?.optionText && countPlaceholders(tpl) === 1) {
    return tpl.replace('#', String(mod.optionText).trim());
  }
  const vals = Array.isArray(mod?.values) ? mod.values : [];
  let index = 0;
  return tpl.replace(/\+?#/g, token => {
    const hasPlus = token.startsWith('+');
    const raw = index < vals.length ? vals[index] : '';
    index += 1;
    const str = raw == null ? '' : String(raw).trim();
    if (!str) return token;
    if (hasPlus) return str.startsWith('-') || str.startsWith('+') ? str : `+${str}`;
    return str;
  });
}

function normalizeRarity(raw, fallback = 'RARE') {
  const up = String(raw ?? '').trim().toUpperCase();
  if (RARITIES.has(up)) return up;
  return fallback;
}

function parsePropertyValue(properties, labelRe) {
  for (const raw of properties ?? []) {
    const line = String(raw ?? '');
    const m = line.match(labelRe);
    if (m) return m[1].trim();
  }
  return '';
}

function formatSocketList(rawSockets) {
  if (!rawSockets) return '';
  if (Array.isArray(rawSockets)) {
    return rawSockets
      .map(s => (typeof s === 'string' ? s.trim() : String(s?.attr || s?.color || 'S').trim()))
      .filter(Boolean)
      .join(' ');
  }
  return String(rawSockets).replace(/^Sockets:\s*/i, '').trim();
}

function extractCardMetaFromItem(item) {
  const props = Array.isArray(item?.properties) ? item.properties : [];
  let itemLevel = Number.isFinite(item?.itemLevel) ? Number(item.itemLevel) : null;
  if (itemLevel === null) {
    const ilvlRaw = parsePropertyValue(props, /^Item\s*Level:\s*(\d+)/i);
    if (ilvlRaw) itemLevel = Number(ilvlRaw);
  }
  let quality = Number.isFinite(item?.quality) ? Number(item.quality) : null;
  if (quality === null) {
    const qRaw = parsePropertyValue(props, /^Quality:\s*\+?(\d+)/i);
    if (qRaw) quality = Number(qRaw);
  }
  const socketLine = parsePropertyValue(props, /^Sockets:\s*(.+)$/i) || formatSocketList(item?.sockets);
  const runes = [];
  for (const line of props) {
    const m = String(line ?? '').match(/^Rune:\s*(.+)$/i);
    if (m && m[1].trim()) runes.push(m[1].trim());
  }
  return {
    itemLevel,
    quality,
    sockets: socketLine || '',
    runes,
    corrupted: Boolean(item?.corrupted),
  };
}

function modFromAffixRow(row, bucket, lang = 'tw') {
  const enLines = Array.isArray(row?.linesByLang?.en) && row.linesByLang.en.length
    ? row.linesByLang.en
    : Array.isArray(row?.lines) && row.lines.length
      ? row.lines
      : row?.text ? [row.text] : [];
  const locLines = Array.isArray(row?.linesByLang?.[lang]) && row.linesByLang[lang].length
    ? row.linesByLang[lang]
    : Array.isArray(row?.linesByLang?.tw) && row.linesByLang.tw.length
      ? row.linesByLang.tw
      : Array.isArray(row?.linesByLang?.cn) && row.linesByLang.cn.length
        ? row.linesByLang.cn
        : enLines;
  const enJoined = enLines.map(cleanModLine).filter(Boolean).join('\n');
  const locJoined = locLines.map(cleanModLine).filter(Boolean).join('\n');
  const { templateEn, values } = extractTemplateAndValues(enJoined);
  const { templateEn: templateLoc } = extractTemplateAndValues(locJoined || enJoined);
  const flags = Array.isArray(row?.sourceFlags) ? [...row.sourceFlags] : [];
  const tagKeys = Array.isArray(row?.tagKeys) ? row.tagKeys : [];
  for (const f of ['fractured', 'desecrated', 'crafted', 'enchant', 'rune']) {
    if (tagKeys.includes(f) && !flags.includes(f)) flags.push(f);
  }
  const tier = row?.clipboard?.tier ?? row?.tier ?? null;
  const rawTags = Array.isArray(row?.tagsByLang?.[lang]) && row.tagsByLang[lang].length
    ? row.tagsByLang[lang]
    : Array.isArray(row?.tags) ? row.tags : [];
  const tagChips = [];
  for (let i = 0; i < Math.max(rawTags.length, tagKeys.length); i++) {
    const key = tagKeys[i] ?? '';
    const rawTag = rawTags[i] ?? '';
    const label = affixTagLabel(rawTag, key, row?.origin, lang);
    if (label) tagChips.push({ key, label });
  }
  const isHybrid = enLines.length > 1 || Boolean(row?.isHybrid);
  return {
    id: makeModId(bucket[0]),
    enabled: true,
    bucket,
    templateEn,
    templateLoc: templateLoc || templateEn,
    values,
    tier: Number.isFinite(tier) ? Number(tier) : (row?.tierNote || null),
    rangeText: row?.rangeText || '',
    partialRollTiers: Boolean(tier && !row?.tierRanges?.length),
    rollTiers: row?.tierRanges?.map((ranges, i) => ({ tier: i + 1, ranges }))
      ?? (row?.ranges?.length ? [{ tier, ranges: row.ranges }] : []),
    sourceFlags: flags,
    tagChips,
    isHybrid,
    statId: row?.tradeStatId || row?.statId || null,
    optionText: null,
  };
}

// Compare the editor's current English lines in the same bucket, including duplicate rolls.
export function changedEquippedRows(item, card) {
  const changed = new Set();
  const signature = mod => JSON.stringify([renderModLineEn(mod).line, [...(mod.sourceFlags || [])].sort()]);
  for (const [bucket, rows] of Object.entries(item?.affixData?.groups ?? {})) {
    const pending = (card?.[bucket] ?? []).filter(m => m.enabled !== false).map(signature);
    for (const row of rows) {
      const index = pending.indexOf(signature(modFromAffixRow(row, bucket, 'en')));
      if (index < 0) changed.add(row);
      else pending.splice(index, 1);
    }
  }
  return changed;
}

function modFromPlainLine(line, bucket = 'others') {
  const cleaned = cleanModLine(line);
  if (!cleaned || /^(?:corrupted|mirrored|已腐化|已复制)$/i.test(cleaned)) return null;
  const flags = [];
  if (/\{fractured\}/i.test(line)) flags.push('fractured');
  if (/\{desecrated\}/i.test(line)) flags.push('desecrated');
  if (/\{crafted\}/i.test(line)) flags.push('crafted');
  const { templateEn, values } = extractTemplateAndValues(cleaned);
  return {
    id: makeModId(bucket[0]),
    enabled: true,
    bucket,
    templateEn,
    templateLoc: templateEn,
    values,
    tier: null,
    rangeText: '',
    sourceFlags: flags,
    statId: null,
    optionText: null,
  };
}

export function inferCategoryFromSlotOrItem(slotName = '', item = null) {
  if (item?.category && typeof item.category === 'string') return item.category;
  if (item?.type && ITEM_TYPE_TO_CATEGORY.has(item.type)) return ITEM_TYPE_TO_CATEGORY.get(item.type);
  if (/^Jewel\s+\d+$/i.test(slotName)) return 'jewel';
  const cleanSlot = String(slotName ?? '').replace(/ Swap$| Set \d+$/, '');
  if (SLOT_BASE_CATEGORY.has(cleanSlot)) return SLOT_BASE_CATEGORY.get(cleanSlot);
  return '';
}

export function isCandidateCompatibleWithSlot(candidateCategory, slotName, equippedItem = null, build = null) {
  const cat = String(candidateCategory ?? '').toLowerCase();
  const cleanSlot = String(slotName ?? '').replace(/ Swap$| Set \d+$/, '');
  if (!cleanSlot) return true;
  if (/^Jewel\s+\d+$/i.test(cleanSlot)) return cat === 'jewel';
  if (SLOT_BASE_CATEGORY.has(cleanSlot)) {
    return cat === SLOT_BASE_CATEGORY.get(cleanSlot);
  }
  if (cleanSlot === 'Weapon 1') {
    if (!cat) return false;
    return cat.startsWith('weapon.');
  }
  if (cleanSlot === 'Weapon 2') {
    if (!cat) return false;
    if (OFFHAND_CATEGORIES.has(cat)) {
      if (cat === 'armour.quiver' && build) {
        const w1Slot = String(slotName).replace('Weapon 2', 'Weapon 1');
        const w1Id = build.equipment?.slots?.find(s => s.name === w1Slot)?.selItemId;
        const w1 = build.equipment?.items?.find(i => Number(i.id) === Number(w1Id));
        if (w1 && w1.type && w1.type !== 'Bow') return false;
      }
      return true;
    }
    if (ONE_HAND_WEAPONS.has(cat)) return true;
    if (equippedItem && cat === inferCategoryFromSlotOrItem(slotName, equippedItem)) return true;
    return false;
  }
  return Boolean(cat && cat === inferCategoryFromSlotOrItem(slotName, equippedItem));
}

export function cardFromEquippedItem(item, slotKey = '', lang = 'tw') {
  const groups = item?.affixData?.groups;
  const implicits = [];
  const prefixes = [];
  const suffixes = [];
  const others = [];
  if (groups) {
    for (const row of groups.implicits ?? []) {
      const m = modFromAffixRow(row, 'implicits', lang);
      if (m.templateEn) implicits.push(m);
    }
    for (const row of groups.prefixes ?? []) {
      const m = modFromAffixRow(row, 'prefixes', lang);
      if (m.templateEn) prefixes.push(m);
    }
    for (const row of groups.suffixes ?? []) {
      const m = modFromAffixRow(row, 'suffixes', lang);
      if (m.templateEn) suffixes.push(m);
    }
    for (const row of groups.others ?? []) {
      const m = modFromAffixRow(row, 'others', lang);
      if (m.templateEn) others.push(m);
    }
  } else {
    for (const line of item?.mods ?? []) {
      const m = modFromPlainLine(line, 'others');
      if (m?.templateEn) others.push(m);
    }
  }
  const meta = extractCardMetaFromItem(item);
  const rarity = normalizeRarity(item?.rarity, 'RARE');
  const baseName = String(item?.bases?.en || item?.baseName || '').trim();
  const baseLocalized = String(item?.bases?.[lang] || item?.baseNameZh || baseName).trim();
  const title = String(item?.names?.en || item?.title || (rarity === 'UNIQUE' ? baseName : 'Custom Item')).trim();
  const titleLocalized = String(item?.names?.[lang] || item?.titleZh || title).trim();
  return {
    sourceKind: 'equipped',
    sourceId: item?.id != null ? String(item.id) : null,
    slotKey,
    originalRaw: '',
    dirty: true,
    category: inferCategoryFromSlotOrItem(slotKey, item),
    affixSlug: item?.affixData?.slug || '',
    rarity,
    title,
    titleLocalized,
    baseName,
    baseLocalized,
    ...meta,
    implicits,
    prefixes,
    suffixes,
    others,
  };
}

export function cardFromHistoryRecord(record, lang = 'tw') {
  const item = record?.item ?? {};
  const draft = cardFromEquippedItem(item, '', lang);
  return {
    ...draft,
    sourceKind: 'history',
    importBlock: item.unidentified || item.tradeable === false ||
      record.warnings?.some(w => /冲突|不同的物品等级|尚未匹配|尚未收录/.test(w)) ||
      Object.values(item.affixData?.groups ?? {}).flat().some(m => m.clipboard?.mapping === 'unmapped')
      ? '装备未鉴定或识别不完整，请核对原文，或重新创建自定义卡。' : '',
    sourceId: record?.id ?? null,
    originalRaw: typeof item.raw === 'string' ? item.raw : '',
    dirty: !item.raw,
    category: inferCategoryFromSlotOrItem('', item),
  };
}

function wishlistBucket(stat) {
  const domain = String(stat?.domain ?? '').toLowerCase();
  if (domain === 'implicit' || domain === 'enchant' || domain === 'rune' || domain === 'crafted') {
    return 'implicits';
  }
  const group = String(stat?.group ?? '').toLowerCase();
  if (group === 'prefix') return 'prefixes';
  if (group === 'suffix') return 'suffixes';
  return 'others';
}

// Strictly follows user decision A3: copy ONLY explicitly provided values.
// Never invent midpoints, never auto-fill 20% quality or missing numeric inputs.
export function cardFromWishlistItem(wlItem, lang = 'tw') {
  const spec = wlItem?.spec ?? {};
  const rarity = spec.isUnique
    ? 'UNIQUE'
    : normalizeRarity(spec.rarity, 'RARE');
  const baseName = String(spec.baseName || '').trim();
  const baseLocalized = String(spec.source?.bases?.[lang] || spec.source?.bases?.tw || spec.source?.bases?.cn || baseName).trim();
  const title = spec.isUnique
    ? String(spec.uniqueName || wlItem?.label || baseName).trim()
    : String(wlItem?.label || 'Custom Item').trim();
  const titleLocalized = spec.isUnique
    ? String(spec.source?.names?.[lang] || wlItem?.label || title).trim()
    : title;

  const implicits = [];
  const prefixes = [];
  const suffixes = [];
  const others = [];
  const buckets = { implicits, prefixes, suffixes, others };

  const compiledStats = Array.isArray(wlItem?.compiled?.appliedSummary?.stats)
    ? wlItem.compiled.appliedSummary.stats
    : [];
  const compiledById = new Map();
  for (const cs of compiledStats) {
    if (cs?.id && !compiledById.has(cs.id)) compiledById.set(cs.id, cs);
  }
  const specStats = Array.isArray(spec.stats) ? spec.stats : [];
  const mergedStats = specStats.length
    ? specStats.map(raw => {
        const key = raw?.statId || raw?.id;
        const comp = key ? compiledById.get(key) : null;
        if (!comp) return raw;
        return {
          ...comp,
          ...raw,
          id: key,
          texts: raw.texts || comp.texts,
          text: String(raw.text || comp.text || comp.texts?.en || '').replace(/\s*\(Local\)\s*$/i, ''),
          domain: raw.domain || comp.domain,
          group: raw.group || comp.group,
          groupRole: raw.groupRole || comp.groupRole,
          effectiveGroup: raw.effectiveGroup || comp.effectiveGroup,
          min: raw.min !== undefined ? raw.min : comp.min,
          max: raw.max !== undefined ? raw.max : comp.max,
          optionText: raw.optionText || (typeof comp.option === 'string' ? comp.option : null),
          isFixedOption: raw.isFixedOption ?? comp.isFixedOption,
        };
      })
    : compiledStats.map(cs => ({
        ...cs,
        text: String(cs.text || cs.texts?.en || '').replace(/\s*\(Local\)\s*$/i, ''),
      }));

  for (const s of mergedStats) {
    if (!s || s.enabled === false) continue;
    if (s.groupRole === 'not' || s.effectiveGroup === 'not') continue;
    const templateEn = cleanModLine(s.text || s.texts?.en || '');
    if (!templateEn) continue;
    const templateLoc = cleanModLine(s.texts?.[lang] || s.texts?.tw || s.texts?.cn || templateEn);
    const k = countPlaceholders(templateEn);
    let values = [];
    let optionText = null;
    if (k === 0) {
      values = [];
    } else if (k === 1) {
      if (s.optionText) {
        optionText = String(s.optionText).trim();
        values = [];
      } else if (s.min != null && s.min !== '' && Number.isFinite(Number(s.min))) {
        values = [String(s.min)];
      } else if (s.max != null && s.max !== '' && Number.isFinite(Number(s.max))) {
        values = [String(s.max)];
      } else {
        values = [''];
      }
    } else {
      const first = s.min != null && s.min !== '' && Number.isFinite(Number(s.min)) ? String(s.min) : '';
      const second = s.max != null && s.max !== '' && Number.isFinite(Number(s.max)) ? String(s.max) : '';
      values = [first, second];
      for (let i = 2; i < k; i++) values.push('');
    }
    const bucket = wishlistBucket(s);
    buckets[bucket].push({
      id: makeModId(bucket[0]),
      enabled: true,
      bucket,
      templateEn,
      templateLoc,
      values,
      tier: s.selectedTier ?? s.sourceTier ?? null,
      rangeText: s.rangeText || '',
      rollTiers: equipmentRollTiers(s),
      sourceFlags: [],
      statId: s.id || null,
      optionText,
    });
  }

  const ilvl = spec.ilvlMin != null && spec.ilvlMin !== '' && Number.isFinite(Number(spec.ilvlMin))
    ? Number(spec.ilvlMin)
    : null;

  return {
    sourceKind: 'wishlist',
    sourceId: wlItem?.id ?? null,
    originalRaw: '',
    dirty: true,
    category: String(spec.category || ''),
    rarity,
    title,
    titleLocalized,
    baseName,
    baseLocalized,
    itemLevel: ilvl,
    quality: null,
    sockets: '',
    runes: [],
    corrupted: spec.corrupted === true || spec.corrupted === 'true',
    implicits,
    prefixes,
    suffixes,
    others,
  };
}

// Unlike a Trade2 lower bound, an equipment card contains actual rolls.
// Match each endpoint and each hybrid component against the same tier.
export function equipmentRollTiers(hit) {
  const parts = hit.parts?.length ? hit.parts : [hit];
  const ladders = parts.map(part => part.tierLadder?.tiers ?? part.tiers ?? []);
  return (ladders[0] ?? []).flatMap(first => {
    const tiers = ladders.map(list => list.find(t => t.tier === first.tier));
    if (tiers.some(t => !t)) return [];
    const ranges = tiers.flatMap(t => t.rollRanges ?? t.values?.map(v => [v.min, v.max])
      ?? (Number.isFinite(t.min) && Number.isFinite(t.max) ? [[t.min, t.max]] : []));
    return ranges.length ? [{ tier: first.tier, ranges }] : [];
  });
}

function rangeLabel(ranges) {
  return ranges.map(([lo, hi]) => lo === hi ? String(lo) : lo + '–' + hi).join(' / ');
}

export function resolveEquipmentRoll(mod) {
  const values = mod.values ?? [];
  const tiers = (mod.rollTiers ?? []).filter(t => t.ranges.length === values.length
    && t.ranges.every(pair => Array.isArray(pair) && pair.length === 2 && pair.every(Number.isFinite)));
  if (!tiers.length) {
    // Older saved cards may have just the displayed span, without a pool.
    const ranges = String(mod.rangeText || '').split(' / ').map(text => {
      const match = text.match(/^([+-]?\d+(?:\.\d+)?)(?:[–-]([+-]?\d+(?:\.\d+)?))?$/);
      return match ? [Number(match[1]), Number(match[2] ?? match[1])] : null;
    });
    if (ranges.length !== values.length || ranges.some(r => !r)) {
      return { status: 'unknown', tier: mod.tier, rangeText: mod.rangeText };
    }
    tiers.push({ tier: mod.tier, ranges });
  }
  if (values.some(v => v == null || String(v).trim() === '' || !Number.isFinite(Number(v)))) {
    return { status: 'blank', tier: null, rangeText: '' };
  }
  const matches = tiers.filter(t => t.ranges.every(([lo, hi], i) => lo <= Number(values[i]) && Number(values[i]) <= hi));
  if (matches.length) {
    const tier = matches.length === 1 ? matches[0].tier : matches.map(t => 'T' + t.tier).join(' / ');
    return { status: 'matched', tier, rangeText: matches.map(t => rangeLabel(t.ranges)).join(' · ') };
  }
  const bounds = values.map((_, i) => [Math.min(...tiers.map(t => t.ranges[i][0])), Math.max(...tiers.map(t => t.ranges[i][1]))]);
  const above = bounds.some(([, hi], i) => Number(values[i]) > hi);
  const below = bounds.some(([lo], i) => Number(values[i]) < lo);
  const status = mod.partialRollTiers ? 'outside' : above && !below ? 'above' : below && !above ? 'below' : 'outside';
  return { status, tier: null, rangeText: rangeLabel(bounds) };
}

export function createModFromSearchHit(hit, bucket, lang = 'tw', presetValues = null) {
  const texts = hit?.texts || hit?.officialTextByLang || hit?.textByLang;
  const templateEn = cleanModLine(hit?.parts?.length ? hit.parts.map(part => part.texts?.en).join('\n') : texts?.en || hit?.text || '');
  const templateLoc = cleanModLine(texts?.[lang] || texts?.tw || texts?.cn || templateEn);
  const k = countPlaceholders(templateEn);
  const values = [];
  if (Array.isArray(presetValues) && presetValues.length) {
    for (let i = 0; i < k; i++) {
      values.push(presetValues[i] != null && presetValues[i] !== '' ? String(presetValues[i]) : '');
    }
  } else {
    for (let i = 0; i < k; i++) values.push('');
  }
  const targetBucket = bucket || wishlistBucket(hit);
  const isHybrid = Boolean((hit?.parts?.length ?? 0) > 1 || hit?.isHybrid || templateEn.includes('\n'));
  const tagChips = [];
  const domain = String(hit?.domain ?? '').toLowerCase();
  if (domain === 'desecrated') tagChips.push({ key: 'desecrated', label: lang === 'en' ? 'Desecrated' : lang === 'tw' ? '褻瀆' : '亵渎' });
  else if (domain === 'fractured') tagChips.push({ key: 'fractured', label: lang === 'en' ? 'Fractured' : '破裂' });
  else if (domain === 'crafted') tagChips.push({ key: 'crafted', label: lang === 'en' ? 'Crafted' : lang === 'tw' ? '工藝' : '工艺' });
  else if (domain === 'implicit') tagChips.push({ key: 'implicit', label: lang === 'en' ? 'Implicit' : '基底' });
  return {
    id: makeModId(targetBucket[0]),
    enabled: true,
    bucket: targetBucket,
    templateEn,
    templateLoc,
    values,
    tier: hit?.selectedTier ?? null,
    rangeText: hit?.rangeText || '',
    rollTiers: equipmentRollTiers(hit),
    sourceFlags: ['desecrated', 'fractured', 'crafted'].includes(domain) ? [domain] : [],
    tagChips,
    isHybrid,
    statId: hit?.id || null,
    optionText: null,
  };
}

function replaceRangesWithPlaceholders(text = '') {
  const ranges = [];
  const template = String(text ?? '')
    .replace(/\^x[\da-f]{6}|\^\d/gi, '')
    .replace(/([+-]?)\(\s*(-?\d+(?:\.\d+)?)\s*[-–]\s*(-?\d+(?:\.\d+)?)\s*\)/g, (_, sign, min, max) => {
      ranges.push([Number(min), Number(max)]);
      return sign === '+' ? '+#' : '#';
    })
    .trim();
  return { template, ranges };
}

export function resolveAffixSlugForCard(card, gearSlugs = []) {
  const explicit = String(card?.affixSlug ?? '').trim();
  if (explicit) return explicit;
  const cat = String(card?.category ?? '').trim();
  if (!cat || !Array.isArray(gearSlugs) || !gearSlugs.length) return '';
  const matching = gearSlugs.filter(s => s?.cat === cat && s?.slug);
  return matching.length === 1 ? String(matching[0].slug) : '';
}

export function validateCurrencyScopeForCard(scope, resolvedSlug) {
  const slug = String(resolvedSlug ?? '').trim();
  const mode = String(scope?.mode ?? '').trim();
  if (mode === 'directed' || mode === 'pool') {
    if (!slug) return { ok: false, reason: 'unresolved_base' };
    const applicableSlugs = Array.isArray(scope?.applicableSlugs) ? scope.applicableSlugs : [];
    if (applicableSlugs.length && !applicableSlugs.includes(slug)) {
      return { ok: false, reason: 'inapplicable_slot', applicableSlugs };
    }
    const selectedSlug = String(scope?.selectedSlug ?? '').trim();
    if (selectedSlug && selectedSlug !== slug) {
      return { ok: false, reason: 'slug_mismatch', selectedSlug, applicableSlugs };
    }
    return { ok: true, mode, selectedSlug: selectedSlug || slug };
  }
  return { ok: true, mode: mode || 'state_only' };
}

export function createModFromCurrencyResult(result, currencyMeta = {}, lang = 'tw') {
  const rawEn = String(result?.templates?.en ?? '').trim();
  const rawLoc = String(result?.templates?.[lang] ?? result?.templates?.tw ?? result?.templates?.cn ?? rawEn).trim();
  const parsedEn = replaceRangesWithPlaceholders(rawEn);
  const parsedLoc = replaceRangesWithPlaceholders(rawLoc);
  const templateEn = parsedEn.template || rawEn;
  const templateLoc = parsedLoc.template || templateEn;

  const expected = countPlaceholders(templateEn);
  let effectiveRanges = [];
  if (expected > 0) {
    if (parsedEn.ranges.length === expected) {
      effectiveRanges = parsedEn.ranges;
    } else if (Array.isArray(result?.ranges) && result.ranges.length === expected) {
      effectiveRanges = result.ranges;
    } else if (Array.isArray(result?.ranges)) {
      const variablePairs = result.ranges.filter(
        pair => Array.isArray(pair) && pair.length >= 2 && Number(pair[0]) !== Number(pair[1]),
      );
      effectiveRanges = variablePairs.length === expected
        ? variablePairs
        : (parsedEn.ranges.length ? parsedEn.ranges : result.ranges);
    } else {
      effectiveRanges = parsedEn.ranges;
    }
  }
  let values = [];
  if (expected > 0) {
    if (effectiveRanges.length) {
      for (let i = 0; i < expected; i++) {
        const pair = effectiveRanges[i];
        if (Array.isArray(pair) && pair.length >= 2 && Number.isFinite(Number(pair[1]))) {
          values.push(String(pair[1]));
        } else if (Array.isArray(pair) && Number.isFinite(Number(pair[0]))) {
          values.push(String(pair[0]));
        } else {
          values.push('');
        }
      }
    } else {
      const extracted = extractTemplateAndValues(templateEn);
      values = extracted.values.slice(0, expected);
      while (values.length < expected) values.push('');
    }
  }
  const rangeText = effectiveRanges
    .filter(pair => Array.isArray(pair) && pair.length >= 2)
    .map(([min, max]) => (min === max ? `${min}` : `${min}–${max}`))
    .join(' / ');

  const affixType = String(result?.affixType ?? '').toLowerCase();
  const targetBucket = affixType === 'prefix' ? 'prefixes' : affixType === 'suffix' ? 'suffixes' : 'others';
  const isHybrid = templateEn.includes('\n') || (Array.isArray(result?.families) && result.families.length > 1);
  const rawPool = String(result?.pool ?? currencyMeta?.pool ?? currencyMeta?.subKind ?? '').toLowerCase();
  const curSub = String(currencyMeta?.subKind ?? '').toLowerCase();
  const isDesecratedOrigin = rawPool === 'desecrated' || rawPool === 'bone' || rawPool === 'reveal' || curSub === 'bone' || curSub === 'reveal';
  const pool = isDesecratedOrigin ? 'desecrated' : rawPool;
  const sourceFlags = [];
  if (result?.fractured) sourceFlags.push('fractured');
  if (isDesecratedOrigin) sourceFlags.push('desecrated');
  if (result?.crafted || pool === 'alloy' || pool === 'crafted') sourceFlags.push('crafted');

  let tagChips = [];
  if (isDesecratedOrigin || pool !== 'normal' || result?.fractured || result?.crafted) {
    const tagKey = isDesecratedOrigin ? 'desecrated'
      : pool === 'alloy' ? 'alloy'
        : (pool === 'essence' || pool === 'perfect_essence') ? 'essence'
          : result?.fractured ? 'fractured'
            : 'crafted';
    const fallbackLabel = isDesecratedOrigin
      ? (lang === 'en' ? 'Desecrated' : lang === 'tw' ? '褻瀆' : '亵渎')
      : tagKey;
    const curLabel = currencyMeta?.label
      || (lang === 'en' ? (currencyMeta?.names?.en || fallbackLabel) : (currencyMeta?.names?.[lang] || currencyMeta?.names?.tw || currencyMeta?.names?.cn || fallbackLabel));
    if (curLabel) tagChips = [{ key: tagKey, label: curLabel }];
  }

  const isPending = Boolean(result?.status === 'pending' || result?.pending);
  const pendingReason = typeof result?.pending === 'string' && result.pending.trim()
    ? result.pending.trim()
    : (isPending ? '该词条尚缺少 PoB2 核实结果' : '');

  return {
    id: makeModId(targetBucket[0]),
    enabled: true,
    bucket: targetBucket,
    templateEn,
    templateLoc,
    values,
    tier: result?.tier ?? null,
    rangeText,
    rollTiers: effectiveRanges.length ? [{ tier: result?.tier, ranges: effectiveRanges }] : [],
    sourceFlags,
    tagChips,
    isHybrid,
    pending: isPending,
    pendingReason,
    statId: result?.id || null,
    optionText: null,
  };
}

function formatModTagPrefix(mod) {
  const flags = Array.isArray(mod?.sourceFlags) ? mod.sourceFlags : [];
  let prefix = '';
  if (flags.includes('fractured')) prefix += '{fractured}';
  if (flags.includes('desecrated')) prefix += '{desecrated}';
  if (flags.includes('crafted')) prefix += '{crafted}';
  return prefix;
}

export function validateAndSynthesizePobItem(card) {
  if (!card) return { ok: false, errors: ['尚未载入装备卡。'], missingBase: true, missingModIds: [], pendingModIds: [] };
  if (!card.dirty && card.originalRaw && /^Rarity:/m.test(card.originalRaw)) {
    return { ok: true, itemText: card.originalRaw, warnings: [], missingBase: false, missingModIds: [], pendingModIds: [] };
  }

  const errors = [];
  const missingModIds = [];
  const pendingModIds = [];
  const pendingReasons = [];
  const baseName = String(card.baseName ?? '').trim();
  const missingBase = !baseName;
  if (missingBase) errors.push('请先选择装备底材。');

  const rarity = normalizeRarity(card.rarity, 'RARE');
  const implicitLines = [];
  const explicitLines = [];

  for (const mod of card.implicits ?? []) {
    if (!mod || mod.enabled === false) continue;
    if (mod.pending) {
      pendingModIds.push(mod.id);
      if (mod.pendingReason) pendingReasons.push(mod.pendingReason);
    }
    const res = renderModLineEn(mod);
    if (!res.ok) missingModIds.push(mod.id);
    else implicitLines.push(...res.line.split('\n').map(line => formatModTagPrefix(mod) + line));
  }
  for (const bucket of ['prefixes', 'suffixes', 'others']) {
    for (const mod of card[bucket] ?? []) {
      if (!mod || mod.enabled === false) continue;
      if (mod.pending) {
        pendingModIds.push(mod.id);
        if (mod.pendingReason) pendingReasons.push(mod.pendingReason);
      }
      const res = renderModLineEn(mod);
      if (!res.ok) missingModIds.push(mod.id);
      else explicitLines.push(...res.line.split('\n').map(line => formatModTagPrefix(mod) + line));
    }
  }

  if (rarity === 'UNIQUE' && !explicitLines.length && !missingModIds.length && !pendingModIds.length) errors.push('请先选择暗金装备并补全专属词条。');
  if (missingModIds.length > 0) {
    errors.push(`还有 ${missingModIds.length} 条词缀未填写数值。`);
  }
  if (pendingModIds.length > 0) {
    errors.push(pendingModIds.length === 1 && pendingReasons[0]
      ? `存在待核词条（${pendingReasons[0]}），请先取消勾选或移除后再试算。`
      : `还有 ${pendingModIds.length} 条待核词条尚未完成 PoB2 核实，请先取消勾选或移除后再试算。`);
  }

  if (errors.length > 0) {
    return { ok: false, errors, missingBase, missingModIds, pendingModIds };
  }

  const lines = [`Rarity: ${rarity}`];
  if (rarity === 'UNIQUE' || rarity === 'RARE') {
    const title = String(card.title ?? '').trim() || (rarity === 'RARE' ? 'Custom Item' : baseName);
    lines.push(title);
  }
  lines.push(baseName);
  if (card.itemLevel != null && card.itemLevel !== '' && Number.isFinite(Number(card.itemLevel))) {
    lines.push(`Item Level: ${Math.trunc(Number(card.itemLevel))}`);
  }
  if (card.quality != null && card.quality !== '' && Number.isFinite(Number(card.quality))) {
    lines.push(`Quality: ${Math.trunc(Number(card.quality))}`);
  }
  if (card.sockets && String(card.sockets).trim()) {
    lines.push(`Sockets: ${String(card.sockets).replace(/^Sockets:\s*/i, '').trim()}`);
  }
  for (const rune of card.runes ?? []) {
    const r = String(rune ?? '').trim();
    if (r) lines.push(`Rune: ${r}`);
  }
  lines.push(`Implicits: ${implicitLines.length}`);
  lines.push(...implicitLines);
  lines.push(...explicitLines);
  if (card.corrupted) lines.push('Corrupted');

  return {
    ok: true,
    itemText: lines.join('\n'),
    warnings: [],
    missingBase: false,
    missingModIds: [],
    pendingModIds: [],
  };
}
