import { randomUUID } from 'node:crypto';
import {
  enrichItemAffixes,
  enumerateClassAffixes,
  fillLocalizedTemplate,
  listSocketableEntries,
  translateClipboardSpecialLine,
  translateTradeStatReverse,
} from './mod-affixes.mjs';
import { listTradeUniques, queryTradeBases } from './trade-search.mjs';
import { craftCatalog } from './craft-catalog.mjs';
import { foldSearchText } from './search-fold.mjs';

export const GAME_ITEM_PARSER_VERSION = 7;

// Import-only non-unique jewel bases backed by poe2db-mods pools.
// Kept separate from craftable bases-index.json.gz so crafting rules stay unchanged.
const IMPORTABLE_JEWEL_BASES = [
  { name: 'Time-Lost Ruby', names: { en: 'Time-Lost Ruby', tw: '時迭紅寶石', cn: '失落的红玉' }, slug: 'Time-Lost_Ruby', category: 'jewel', implicitLines: [], implicitAffixes: [] },
  { name: 'Time-Lost Emerald', names: { en: 'Time-Lost Emerald', tw: '時迭綠寶石', cn: '失落的翡翠' }, slug: 'Time-Lost_Emerald', category: 'jewel', implicitLines: [], implicitAffixes: [] },
  { name: 'Time-Lost Sapphire', names: { en: 'Time-Lost Sapphire', tw: '時迭藍寶石', cn: '失落的蓝玉' }, slug: 'Time-Lost_Sapphire', category: 'jewel', implicitLines: [], implicitAffixes: [] },
  { name: 'Time-Lost Diamond', names: { en: 'Time-Lost Diamond', tw: '時迭鑽石', cn: '失落的宝钻' }, slug: 'Time-Lost_Diamond', category: 'jewel', implicitLines: [], implicitAffixes: [] },
  { name: 'Diamond', names: { en: 'Diamond', tw: '鑽石', cn: '宝钻' }, slug: 'Diamond', category: 'jewel', implicitLines: [], implicitAffixes: [] },
];
const separators = /^\s*-{5,}\s*$/;
const rarityAliases = new Map([
  ['normal', 'NORMAL'], ['普通', 'NORMAL'],
  ['magic', 'MAGIC'], ['魔法', 'MAGIC'],
  ['rare', 'RARE'], ['稀有', 'RARE'],
  ['unique', 'UNIQUE'], ['传奇', 'UNIQUE'], ['傳奇', 'UNIQUE'],
]);
const statusAliases = new Map([
  ['corrupted', 'Corrupted'], ['twice corrupted', 'Twice Corrupted'], ['已腐化', 'Corrupted'],
  ['mirrored', 'Mirrored'], ['已复制', 'Mirrored'], ['已複製', 'Mirrored'],
  ['split', 'Split'], ['unidentified', 'Unidentified'], ['sanctified', 'Sanctified'],
  ['fractured item', 'Fractured Item'], ['破裂之物', 'Fractured Item'], ['破裂物品', 'Fractured Item'],
]);
const propertyLabels = [
  [/^(?:Quality|品質|品质)\s*:\s*/i, 'Quality:'],
  [/^(?:Item Level|物品等級|物品等级)\s*:\s*/i, 'Item Level:'],
  [/^(?:Armour|Armor|護甲|护甲)\s*:\s*/i, 'Armour:'],
  [/^(?:Evasion|閃避|闪避)\s*:\s*/i, 'Evasion:'],
  [/^(?:Energy Shield|能量護盾|能量护盾)\s*:\s*/i, 'Energy Shield:'],
  [/^(?:Runic Ward|符文護衛|符文护卫)\s*:\s*/i, 'Runic Ward:'],
  [/^(?:Spirit|精魂)\s*:\s*/i, 'Spirit:'],
  [/^(?:Sockets|插槽)\s*:\s*/i, 'Sockets:'],
  [/^(?:Rune|符文)\s*:\s*/i, 'Rune:'],
  [/^(?:Physical Damage|物理傷害|物理伤害)\s*:\s*/i, 'Physical Damage:'],
  [/^(?:Critical Strike Chance|暴擊率|暴击率)\s*:\s*/i, 'Critical Strike Chance:'],
  [/^(?:Attacks per Second|每秒攻擊次數|每秒攻击次数)\s*:\s*/i, 'Attacks per Second:'],
  [/^(?:Block Chance|格擋率|格挡率)\s*:\s*/i, 'Block Chance:'],
  [/^(?:Radius|範圍|范围)\s*:\s*/i, 'Radius:'],
  [/^(?:Limited to|上限)\s*:\s*/i, 'Limited to:'],
  [/^(?:Charm Slots|護符欄位|护符栏位)\s*:\s*/i, 'Charm Slots:'],
  [/^(?:Requirements?|需求)\s*:\s*/i, 'Requirements:'],
  [/^Requires\s+(?=Level\b)/i, 'Requirements:'],
  [/^(?:Granted Skill|Grants Skill|賦予技能|赋予技能|授予技能)\s*:\s*/i, 'Granted Skill:'],
];
const supportedPools = [
  'normal', 'essence', 'perfect_essence', 'desecrated', 'corrupted', 'corruption_upgrade',
  'breach_minion', 'breach_caster', 'breach_otherworldly', 'liquid', 'destruction',
  'chronomancy', 'marksman', 'decay', 'soul', 'berserking', 'rotmother', 'bloodmarked',
];
const searchKey = value => foldSearchText(String(value ?? '')).replace(/\s+/g, ' ').trim();
const stripAdvancedTags = value => String(value ?? '')
  .replace(/\{[^}]+\}/g, '')
  .replace(/\s+\((?:Tier|T)\s*:?\s*\d+\)$/i, '')
  .replace(/\s+/g, ' ')
  .trim();

function gameItemError(status, message) {
  return Object.assign(new Error(message), { status });
}

function propertyLine(line) {
  for (const [pattern, label] of propertyLabels) {
    if (pattern.test(line)) return line.replace(pattern, label + ' ');
  }
  return line;
}

function captureRarity(lines) {
  const header = lines.find(line => /^(?:Rarity|稀有度|物品稀有度)\s*:/i.test(line));
  if (!header) return null;
  const value = header.replace(/^[^:]+:\s*/, '').trim().toLowerCase();
  return rarityAliases.get(searchKey(value)) ?? null;
}

// Parse one measured component at a time. The optional tooltip range belongs
// to the number before it, even in "+26(20-30)" and "-23(-25--15)".
const numeric = /[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/.source;
const interval = '\\(\\s*(' + numeric + ')\\s*[-–—]\\s*(' + numeric + ')\\s*\\)';
const hasRoll = new RegExp(interval);
const actualToken = new RegExp('(' + numeric + ')(?:\\s*' + interval + ')?', 'g');
const templateToken = new RegExp('([+-]?)' + interval + '|(' + numeric + ')|[+-]?#', 'g');
const number = token => Number(token.replaceAll(',', ''));
const keyForLine = line => line.replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
const sorted = (a, b) => [Math.min(a, b), Math.max(a, b)];

function measuredLine(line) {
  const parts = [];
  const key = keyForLine(line).replace(actualToken, (_, roll, lo, hi) => {
    parts.push({ value: number(roll), bounds: lo == null ? null : sorted(number(lo), number(hi)) });
    return '#';
  });
  return { key, parts };
}

function matchTemplateLine(template, measured) {
  if (!template) return null;
  const slots = [];
  const key = keyForLine(template).replace(templateToken, (_, sign, lo, hi, fixed) => {
    const scale = sign === '-' ? -1 : 1;
    if (lo != null) {
      slots.push({ isRoll: true, range: sorted(scale * number(lo), scale * number(hi)) });
    } else if (fixed != null) {
      slots.push({ isRoll: false, range: [number(fixed), number(fixed)] });
    } else {
      slots.push({ isRoll: true, range: null });
    }
    return '#';
  });
  if (measured.key !== key || slots.length !== measured.parts.length) return null;
  const rolls = [];
  const all = [];
  for (const [i, { value, bounds }] of measured.parts.entries()) {
    const { isRoll, range } = slots[i];
    if (!Number.isFinite(value) || (range && (value < range[0] || value > range[1]))) return null;
    if (bounds && (value < bounds[0] || value > bounds[1]
      || (range && (bounds[0] !== range[0] || bounds[1] !== range[1])))) return null;
    all.push(value);
    if (isRoll) rolls.push(value);
  }
  return { all, rolls };
}

function fillEnglishTemplate(enLine, matched) {
  const rollSlots = [...String(enLine ?? '').matchAll(new RegExp(interval, 'g'))];
  if (rollSlots.length > 0 && matched.rolls.length === rollSlots.length) {
    let i = 0;
    return String(enLine).replace(new RegExp(interval, 'g'), () => {
      const v = matched.rolls[i++];
      return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(2)));
    });
  }
  if (rollSlots.length === 0 && !/#/.test(enLine)) {
    return String(enLine).trim();
  }
  const filled = fillLocalizedTemplate(enLine, hasRoll.test(enLine) ? matched.all : []);
  return filled?.length === 1 ? filled[0] : null;
}

function translateModLine(line, rows) {
  const clean = stripAdvancedTags(line);
  const measured = measuredLine(clean);
  const candidates = new Set();
  for (const row of rows) {
    const enLines = (row.template ?? row.templates?.en ?? '').split(/\r?\n/);
    const twLines = (row.twTemplate ?? row.templates?.tw ?? '').split(/\r?\n/);
    const cnLines = (row.cnTemplate ?? row.templates?.cn ?? '').split(/\r?\n/);
    for (let index = 0; index < enLines.length; index++) {
      for (const template of [enLines[index], twLines[index], cnLines[index]]) {
        const matched = matchTemplateLine(template, measured);
        if (!matched) continue;
        const english = fillEnglishTemplate(enLines[index], matched);
        if (english) candidates.add(english);
        break;
      }
    }
  }
  return candidates.size === 1 ? [...candidates][0] : clean;
}

function advancedTagLine(line) {
  const match = String(line).match(/^\{\s*(.*?)\s*\}$/);
  if (!match) return null;
  const label = match[1].split(/["“—]/, 1)[0].toLowerCase();
  const tags = [];
  const push = value => { if (!tags.includes(value)) tags.push(value); };
  if (/\bfractured\b|破裂/u.test(label)) push('fractured');
  if (/\bdesecrated\b|褻瀆|亵渎/u.test(label)) push('desecrated');
  if (/\bcrafted\b|工藝|工艺/u.test(label)) push('crafted');
  if (/\bcorrupted\b|污染/u.test(label)) push('corrupted');
  if (/\brune\b|符文/u.test(label)) push('rune');
  if (/\benchant(?:ed)?\b|附魔/u.test(label)) push('enchant');
  if (/\bimplicit\b|固定(?:詞綴|词缀|詞條|词条)|固有|隱性|隐性|基底/u.test(label)) push('implicit');
  if (/\bprefix\b|前綴|前缀/u.test(label)) push('prefix');
  if (/\bsuffix\b|後綴|后缀/u.test(label)) push('suffix');
  return tags;
}

function taggedLine(tags, line) {
  return `${tags.map(tag => `{${tag}}`).join('')}${line}`;
}

function collectAdvancedMods(lines) {
  const mods = [];
  let activeTags = [];
  for (const line of lines) {
    if (separators.test(line) || statusAliases.has(searchKey(line))) {
      activeTags = [];
      continue;
    }
    const parsedTags = advancedTagLine(line);
    if (parsedTags) {
      activeTags = parsedTags;
      continue;
    }
    const marker = line.match(/\s+\((rune|implicit|fractured|crafted|desecrated|enchant)\)$/i);
    if (marker) {
      const tag = marker[1].toLowerCase();
      mods.push({ line: line.slice(0, marker.index), tags: [...new Set([...activeTags, tag])] });
      activeTags = [];
      continue;
    }
    mods.push({ line, tags: activeTags });
  }
  return mods;
}

function exactBaseFromHeader(headerNames, bases) {
  const normalized = headerNames.map(line => searchKey(line));
  for (let i = normalized.length - 1; i >= 0; i--) {
    const key = normalized[i];
    const hit = bases.filter(base => [base.name, base.names?.en, base.names?.tw, base.names?.cn]
      .some(name => searchKey(name) === key));
    if (hit.length === 1) return { base: hit[0], index: i };
    if (hit.length > 1) {
      const canonical = hit.filter(base => searchKey(base.name) === key);
      if (canonical.length === 1) return { base: canonical[0], index: i };
    }
  }
  return null;
}

function exactUniqueRecord(ctx, headerNames, matchedBaseName = null) {
  const uniques = listTradeUniques(ctx);
  if (!headerNames.length || !uniques.length) return null;
  const keys = headerNames.map(searchKey);
  const baseKey = matchedBaseName ? searchKey(matchedBaseName) : null;
  for (let i = 0; i < keys.length; i++) {
    const titleKey = keys[i];
    const nextKey = keys[i + 1] ?? null;
    const candidates = uniques.filter(u => {
      const nameMatch = [u.name, u.names?.en, u.names?.tw, u.names?.cn].some(n => searchKey(n) === titleKey);
      if (!nameMatch) return false;
      if (baseKey) return searchKey(u.baseName) === baseKey;
      if (nextKey) {
        return [u.baseName, u.bases?.en, u.bases?.tw, u.bases?.cn].some(b => searchKey(b) === nextKey);
      }
      return true;
    });
    if (candidates.length === 1) {
      return { record: candidates[0], titleIndex: i, baseIndex: nextKey ? i + 1 : i };
    }
  }
  return null;
}

function synthesizeBaseFromUnique(uniqueRecord) {
  const slug = uniqueRecord.baseName === 'Diamond' ? 'Diamond'
    : uniqueRecord.baseName === 'Time-Lost Diamond' ? 'Time-Lost_Diamond'
      : uniqueRecord.baseName === 'Ruby' ? 'Ruby'
        : uniqueRecord.baseName === 'Emerald' ? 'Emerald'
          : uniqueRecord.baseName === 'Sapphire' ? 'Sapphire'
            : null;
  return {
    name: uniqueRecord.baseName,
    names: uniqueRecord.bases ?? { en: uniqueRecord.baseName, tw: uniqueRecord.baseName, cn: uniqueRecord.baseName },
    slug,
    category: uniqueRecord.category,
    implicitLines: [],
    implicitAffixes: [],
  };
}

function normRuneLine(value) {
  return String(value ?? '')
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/\s*%\s*/g, '%')
    .trim()
    .toLowerCase();
}

const RUNE_SINGLE_NUM_RE = /[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g;
const RUNE_META_LINE_RE = /^(?:display additional socketable mods|local maximum mods allowed)/i;
const RUNE_BONDED_PREFIX_RE = /^(?:Bonded|羈絆|羁绊)[:：]\s*/i;

function splitRuneRecordLines(row) {
  const enRaw = String(row.en ?? '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const twRaw = String(row.tw ?? '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const cnRaw = String(row.cn ?? '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const out = [];
  for (let i = 0; i < enRaw.length; i++) {
    if (RUNE_META_LINE_RE.test(enRaw[i])) continue;
    out.push({ en: enRaw[i], tw: twRaw[i] ?? null, cn: cnRaw[i] ?? null });
  }
  return out;
}

function replaceSingleNum(tpl, val) {
  if (!tpl) return null;
  const f = Number.isInteger(val) ? String(val) : String(Number(val.toFixed(2)));
  return tpl.replace(RUNE_SINGLE_NUM_RE, whole => (
    whole.startsWith('+') && !f.startsWith('-') && !f.startsWith('+') ? '+' + f : f
  ));
}

function findSingleLineRatio(clean, forms) {
  const inputNums = [...clean.matchAll(RUNE_SINGLE_NUM_RE)];
  if (inputNums.length !== 1) return null;
  const val = number(inputNums[0][0]);
  if (!Number.isFinite(val) || val === 0) return null;
  const inputSkel = normRuneLine(clean.replace(RUNE_SINGLE_NUM_RE, '#'));
  for (const form of forms) {
    if (!form) continue;
    const formNums = [...form.matchAll(RUNE_SINGLE_NUM_RE)];
    if (formNums.length !== 1) continue;
    const unit = number(formNums[0][0]);
    if (!Number.isFinite(unit) || unit === 0) continue;
    if (normRuneLine(form.replace(RUNE_SINGLE_NUM_RE, '#')) !== inputSkel) continue;
    return { val, unit, inputSkel };
  }
  return null;
}

// Bounded multiset subset-sum over all rune tiers sharing the same stat skeleton.
// Stops as soon as 2 distinct multisets are found to detect mixed-tier ambiguity.
function findRuneCombinations(targetVal, items, maxSlots) {
  if (!Number.isFinite(targetVal) || targetVal === 0 || maxSlots < 1) return [];
  const sign = Math.sign(targetVal);
  const absTarget = Math.abs(targetVal);
  const usable = items.filter(it => Math.sign(it.unit) === sign && Math.abs(it.unit) > 0 && Math.abs(it.unit) <= absTarget + 1e-6)
    .sort((a, b) => Math.abs(b.unit) - Math.abs(a.unit));
  const solutions = [];
  const current = [];

  function dfs(startIdx, remaining, slotsLeft) {
    if (solutions.length >= 2) return;
    if (Math.abs(remaining) < 1e-6) {
      if (current.length >= 1) solutions.push([...current]);
      return;
    }
    if (slotsLeft === 0 || remaining < -1e-6) return;
    for (let i = startIdx; i < usable.length; i++) {
      const unitAbs = Math.abs(usable[i].unit);
      if (unitAbs > remaining + 1e-6) continue;
      // Prune if even max possible remaining slots using this largest remaining unit can't reach target.
      if (unitAbs * slotsLeft < remaining - 1e-6) break;
      current.push(usable[i]);
      dfs(i, remaining - unitAbs, slotsLeft - 1);
      current.pop();
      if (solutions.length >= 2) return;
    }
  }
  dfs(0, absTarget, maxSlots);
  return solutions;
}

// Whole-item socketable solver:
// 1. Solves non-bonded rune lines FIRST (multi-line runes as ONE rune per multiplier k,
//    then bounded multiset subset-sum across all tiers for single-line stats).
// 2. Solves bonded lines SECOND: bonded effects belonging to an already-resolved rune
//    attach to that rune and consume 0 additional sockets.
// 3. Only emits Rune: headers when ALL rune lines resolve cleanly without ambiguity or overflow.
function resolveItemRuneEntries(runeEntries, socketPools, socketCount) {
  if (!runeEntries.length) {
    return {
      lines: [],
      resolvedRunes: [],
      allResolved: true,
      inferenceByKey: new Map(),
    };
  }
  const hasKnownSockets = socketCount > 0;
  const totalSlotsCap = hasKnownSockets ? socketCount : 6;
  const normalized = runeEntries.map((entry, idx) => {
    const isBonded = RUNE_BONDED_PREFIX_RE.test(entry.line) || entry.tags.includes('bonded');
    const clean = stripAdvancedTags(entry.line).replace(RUNE_BONDED_PREFIX_RE, '').trim();
    return { idx, entry, isBonded, clean, norm: normRuneLine(clean) };
  });

  const consumed = new Set();
  const lineOutput = new Array(runeEntries.length);
  const inferenceByKey = new Map();
  const pushInference = (isBonded, enLine, origin) => {
    const key = `${isBonded ? 'b' : 'r'}:${normRuneLine(enLine)}`;
    const list = inferenceByKey.get(key) ?? [];
    list.push(origin);
    inferenceByKey.set(key, list);
  };
  const resolvedGroups = []; // { count, runeNames: string[], isBonded, indices: number[], unambiguous: true }
  const resolvedNormalRuneNames = new Set();

  // Pass 1: Match complete multi-line runes (lines.length >= 2) with consistent multiplier k.
  // Solve non-bonded definitions before bonded definitions so bonded lines can attach to known runes.
  const multiRecords = [];
  for (const [isBonded, rows] of [[false, socketPools.socketable], [true, socketPools.bonded]]) {
    for (const row of rows) {
      const lines = splitRuneRecordLines(row);
      if (lines.length < 2) continue;
      multiRecords.push({ isBonded, row, lines });
    }
  }
  multiRecords.sort((a, b) => (Number(a.isBonded) - Number(b.isBonded)) || (b.lines.length - a.lines.length));

  for (const def of multiRecords) {
    const pool = normalized.filter(it => !consumed.has(it.idx) && it.isBonded === def.isBonded);
    if (pool.length < def.lines.length) continue;
    const picked = [];
    const usedLocal = new Set();
    let ok = true;
    let commonK = null;

    for (const defLine of def.lines) {
      const forms = [defLine.en, defLine.tw, defLine.cn].filter(Boolean);
      const exactHit = pool.find(it => !usedLocal.has(it.idx) && forms.some(f => normRuneLine(f) === it.norm));
      if (exactHit) {
        if (commonK !== null && commonK !== 1) { ok = false; break; }
        commonK = 1;
        picked.push({ item: exactHit, en: defLine.en });
        usedLocal.add(exactHit.idx);
        continue;
      }
      let ratioMatch = null;
      for (const it of pool) {
        if (usedLocal.has(it.idx)) continue;
        const r = findSingleLineRatio(it.clean, forms);
        if (!r) continue;
        const ratio = r.val / r.unit;
        const k = Math.round(ratio);
        if (k >= 1 && k <= totalSlotsCap && Math.abs(ratio - k) < 1e-6) {
          ratioMatch = { item: it, k, en: replaceSingleNum(defLine.en, r.val) ?? defLine.en };
          break;
        }
      }
      if (!ratioMatch || (commonK !== null && commonK !== ratioMatch.k)) {
        ok = false;
        break;
      }
      commonK = ratioMatch.k;
      picked.push({ item: ratioMatch.item, en: ratioMatch.en });
      usedLocal.add(ratioMatch.item.idx);
    }

    if (!ok || commonK === null || picked.length !== def.lines.length) continue;
    const attachedToExisting = def.isBonded && resolvedNormalRuneNames.has(def.row.names.en);
    const usedSlotsSoFar = resolvedGroups.reduce((s, g) => s + g.count, 0);
    if (!attachedToExisting && hasKnownSockets && usedSlotsSoFar + commonK > socketCount) continue;

    for (const p of picked) {
      consumed.add(p.item.idx);
      const tags = [...new Set([...p.item.entry.tags, 'rune', ...(def.isBonded ? ['bonded'] : [])])];
      lineOutput[p.item.idx] = { tags, enLine: p.en };
      pushInference(def.isBonded, p.en, {
        kind: def.isBonded ? 'bonded' : 'rune',
        evidence: 'inferred',
        names: def.row.names,
        slug: def.row.slug,
      });
    }
    if (!attachedToExisting) {
      const names = [];
      for (let i = 0; i < commonK; i++) names.push(def.row.names.en);
      resolvedGroups.push({
        count: commonK,
        runeNames: names,
        isBonded: def.isBonded,
        indices: picked.map(p => p.item.idx),
        unambiguous: true,
      });
      if (!def.isBonded) resolvedNormalRuneNames.add(def.row.names.en);
    }
  }

  // Build single-line candidate index grouped by skeleton for both normal and bonded pools.
  const buildSingleIndex = rows => {
    const bySkel = new Map();
    const byExact = new Map();
    for (const row of rows) {
      const lines = splitRuneRecordLines(row);
      if (lines.length !== 1) continue;
      const line = lines[0];
      const forms = [line.en, line.tw, line.cn].filter(Boolean);
      for (const form of forms) {
        const key = normRuneLine(form);
        const list = byExact.get(key) ?? [];
        if (!list.some(x => x.row.names?.en === row.names?.en && x.en === line.en)) {
          list.push({ row, en: line.en });
        }
        byExact.set(key, list);

        const nums = [...form.matchAll(RUNE_SINGLE_NUM_RE)];
        if (nums.length === 1) {
          const unit = number(nums[0][0]);
          if (Number.isFinite(unit) && unit !== 0) {
            const skel = normRuneLine(form.replace(RUNE_SINGLE_NUM_RE, '#'));
            const sList = bySkel.get(skel) ?? [];
            if (!sList.some(x => x.row.names?.en === row.names?.en && x.unit === unit && x.en === line.en)) {
              sList.push({ row, unit, en: line.en });
            }
            bySkel.set(skel, sList);
          }
        }
      }
    }
    return { bySkel, byExact };
  };
  const singleIdxNormal = buildSingleIndex(socketPools.socketable);
  const singleIdxBonded = buildSingleIndex(socketPools.bonded);

  // Pass 2A: Non-bonded remaining single-line entries (sets the true socket budget).
  // Pass 2B: Bonded remaining single-line entries (attaches free to already-resolved runes).
  const remainingNormal = normalized.filter(it => !consumed.has(it.idx) && !it.isBonded);
  const remainingBonded = normalized.filter(it => !consumed.has(it.idx) && it.isBonded);
  const usedSlotsPass1 = resolvedGroups.reduce((s, g) => s + g.count, 0);
  const maxSlotsPerNormal = hasKnownSockets
    ? Math.max(1, socketCount - usedSlotsPass1 - Math.max(0, remainingNormal.length - 1))
    : 3;

  let allResolved = true;
  const solveSingle = (item, maxSlots) => {
    const index = item.isBonded ? singleIdxBonded : singleIdxNormal;
    const tags = [...new Set([...item.entry.tags, 'rune', ...(item.isBonded ? ['bonded'] : [])])];
    const nums = [...item.clean.matchAll(RUNE_SINGLE_NUM_RE)];

    if (nums.length === 1) {
      const val = number(nums[0][0]);
      const skel = normRuneLine(item.clean.replace(RUNE_SINGLE_NUM_RE, '#'));
      const poolItems = index.bySkel.get(skel) ?? [];
      if (poolItems.length) {
        const combos = findRuneCombinations(val, poolItems, maxSlots);
        if (combos.length > 0) {
          const enSet = new Set(combos.flatMap(combo => combo.map(c => replaceSingleNum(c.en, val) ?? c.en)));
          const enLine = enSet.size === 1 ? [...enSet][0] : item.clean;
          const uniqueCandidates = new Map();
          for (const combo of combos) {
            for (const c of combo) {
              uniqueCandidates.set(c.row.names?.en, { names: c.row.names, slug: c.row.slug });
            }
          }
          lineOutput[item.idx] = { tags, enLine };
          if (combos.length === 1) {
            const combo = combos[0];
            const attachedAll = item.isBonded && combo.every(c => resolvedNormalRuneNames.has(c.row.names.en));
            if (!attachedAll) {
              resolvedGroups.push({
                count: combo.length,
                runeNames: combo.map(c => c.row.names.en),
                isBonded: item.isBonded,
                indices: [item.idx],
                unambiguous: true,
              });
              if (!item.isBonded) {
                for (const c of combo) resolvedNormalRuneNames.add(c.row.names.en);
              }
            }
            if (uniqueCandidates.size === 1) {
              const only = [...uniqueCandidates.values()][0];
              pushInference(item.isBonded, enLine, {
                kind: item.isBonded ? 'bonded' : 'rune',
                evidence: 'inferred',
                names: only.names,
                slug: only.slug,
              });
            }
          } else {
            // If bonded and every candidate rune is already accounted for, still don't fabricate headers.
            allResolved = false;
            const cands = [...uniqueCandidates.values()];
            pushInference(item.isBonded, enLine, cands.length === 1
              ? { kind: item.isBonded ? 'bonded' : 'rune', evidence: 'inferred', names: cands[0].names, slug: cands[0].slug }
              : { kind: item.isBonded ? 'bonded' : 'rune', evidence: 'inferred', candidates: cands.map(c => c.names) });
          }
          return;
        }
      }
    }

    // Fallback to exact single-line match (non-numeric or multi-number stats).
    const exactHits = index.byExact.get(item.norm) ?? [];
    if (exactHits.length === 1) {
      const only = exactHits[0];
      lineOutput[item.idx] = { tags, enLine: only.en };
      const attached = item.isBonded && resolvedNormalRuneNames.has(only.row.names.en);
      if (!attached) {
        resolvedGroups.push({
          count: 1,
          runeNames: [only.row.names.en],
          isBonded: item.isBonded,
          indices: [item.idx],
          unambiguous: true,
        });
        if (!item.isBonded) resolvedNormalRuneNames.add(only.row.names.en);
      }
      pushInference(item.isBonded, only.en, {
        kind: item.isBonded ? 'bonded' : 'rune',
        evidence: 'inferred',
        names: only.row.names,
        slug: only.row.slug,
      });
    } else if (exactHits.length > 1) {
      allResolved = false;
      const enSet = new Set(exactHits.map(h => h.en));
      const enLine = enSet.size === 1 ? [...enSet][0] : item.clean;
      lineOutput[item.idx] = { tags, enLine };
      const cands = [...new Map(exactHits.map(h => [h.row.names?.en, h.row.names])).values()];
      pushInference(item.isBonded, enLine, {
        kind: item.isBonded ? 'bonded' : 'rune',
        evidence: 'inferred',
        candidates: cands,
      });
    } else {
      allResolved = false;
      lineOutput[item.idx] = { tags, enLine: item.clean };
    }
  };

  for (const item of remainingNormal) solveSingle(item, maxSlotsPerNormal);
  const usedSlotsAfterNormal = resolvedGroups.reduce((s, g) => s + g.count, 0);
  const maxSlotsPerBonded = hasKnownSockets
    ? Math.max(1, socketCount - usedSlotsAfterNormal + resolvedNormalRuneNames.size)
    : 3;
  for (const item of remainingBonded) solveSingle(item, maxSlotsPerBonded);

  const totalResolvedCount = resolvedGroups.reduce((s, g) => s + g.count, 0);
  if (hasKnownSockets && totalResolvedCount > socketCount) {
    allResolved = false;
  }

  const resolvedRunes = allResolved ? resolvedGroups.flatMap(g => g.runeNames) : [];
  return {
    lines: lineOutput,
    resolvedRunes,
    allResolved,
    inferenceByKey,
  };
}

export function parseGameItemClipboard(rawText, ctx = {}) {
  if (typeof rawText !== 'string') throw gameItemError(400, '剪贴板内容不是文本。');
  const text = rawText.replace(/\u0000/g, '').replace(/\r\n?/g, '\n').trim();
  if (text.length < 12 || text.length > 64_000) throw gameItemError(422, '复制内容长度不符合装备文本格式。');
  const lines = text.split('\n').map(line => line.trim()).filter(Boolean);
  if (!lines.some(line => separators.test(line))) throw gameItemError(422, '没有找到游戏装备分隔线，请将鼠标移到装备上后使用游戏复制键。');
  const rarity = captureRarity(lines);
  if (!rarity) throw gameItemError(422, '没有识别到装备稀有度。');
  const sections = [];
  let section = [];
  for (const line of lines) {
    if (separators.test(line)) {
      sections.push(section);
      section = [];
    } else section.push(line);
  }
  sections.push(section);
  const header = sections[0] ?? [];
  const rarityIndex = header.findIndex(line => /^(?:Rarity|稀有度|物品稀有度)\s*:/i.test(line));
  const headerNames = header.slice(rarityIndex + 1).filter(line => !line.includes(':') && !statusAliases.has(searchKey(line)));
  const bases = queryTradeBases(ctx, {}).items;
  let matchedBase = exactBaseFromHeader(headerNames, bases);
  if (!matchedBase) {
    matchedBase = exactBaseFromHeader(headerNames, IMPORTABLE_JEWEL_BASES);
  }
  let uniqueMatch = rarity === 'UNIQUE'
    ? exactUniqueRecord(ctx, headerNames, matchedBase?.base?.name ?? null)
    : null;
  if (!matchedBase && rarity === 'UNIQUE' && uniqueMatch) {
    matchedBase = {
      base: synthesizeBaseFromUnique(uniqueMatch.record),
      index: uniqueMatch.baseIndex,
    };
  }
  if (!matchedBase) throw gameItemError(422, '复制文本中没有匹配到已收录底材。原文已保留在剪贴板，可检查游戏语言或底材名称。');
  const { base, index: baseHeaderIndex } = matchedBase;
  const uniqueRecord = uniqueMatch?.record ?? null;
  const titleText = headerNames.slice(0, baseHeaderIndex).at(-1) ?? uniqueRecord?.name ?? base.name;
  const title = uniqueRecord?.name ?? titleText;

  const normalizedLines = lines.map(propertyLine);
  const levelLine = normalizedLines.find(line => /^Item Level:\s*\d+/i.test(line));
  const itemLevel = Number(levelLine?.match(/\d+/)?.[0]) || null;
  const properties = normalizedLines.filter(line => propertyLabels.some(([pattern]) => pattern.test(line))
    && !/^Item Level:/i.test(line));
  const itemLevelIndex = normalizedLines.findIndex(line => /^Item Level:/i.test(line));
  const postLevelLines = (itemLevelIndex >= 0 ? normalizedLines.slice(itemLevelIndex + 1) : [])
    .filter(line => !propertyLabels.some(([pattern]) => pattern.test(line)))
    .filter(line => !/^(?:Rarity|Unique ID|Base Type Id|Version|Selected Version|Selected Variant|Selected Base Variant)\s*:/i.test(line));
  const statuses = postLevelLines.filter(line => statusAliases.has(searchKey(line))).map(line => statusAliases.get(searchKey(line)));
  const modEntries = collectAdvancedMods(postLevelLines);
  const l10nCtx = { rootDir: ctx.baseRoot, dataDir: ctx.dataDir ?? ctx.baseRoot, installRoot: ctx.installRoot };
  const socketPools = base.slug ? listSocketableEntries(l10nCtx, base.slug) : { socketable: [], bonded: [] };
  const sockets = properties.find(line => /^Sockets:/i.test(line)) ?? null;
  const socketCount = sockets ? (sockets.replace(/^Sockets:\s*/i, '').match(/\bS\b/gi) ?? []).length : 0;
  const existingRuneProps = properties.filter(line => /^Rune:/i.test(line)).map(line => line.replace(/^Rune:\s*/i, '').trim()).filter(Boolean);

  const runeEntries = modEntries.filter(entry => entry.tags.includes('rune'));
  const runeSolution = resolveItemRuneEntries(runeEntries, socketPools, socketCount);
  const runeIndexMap = new Map(runeEntries.map((entry, i) => [entry, i]));

  const unusedImplicitRows = [...(base.implicitAffixes ?? [])];
  const localizedImplicit = [];
  const explicitLines = [];
  const isUnique = rarity === 'UNIQUE';

  for (const entry of modEntries) {
    const { tags, line } = entry;
    if (tags.includes('rune')) {
      const rIdx = runeIndexMap.get(entry);
      const solved = runeSolution.lines[rIdx];
      localizedImplicit.push(taggedLine(solved.tags, solved.enLine));
      continue;
    }
    if (tags.includes('enchant')) {
      const clean = stripAdvancedTags(line);
      const special = translateClipboardSpecialLine(l10nCtx, clean, 'enchant');
      localizedImplicit.push(taggedLine(tags, special?.en ?? clean));
      continue;
    }
    // A suffix can have precisely the same text and roll as the base implicit.
    // Only infer a missing header for otherwise untagged copy text.
    const measured = measuredLine(line);
    const index = tags.length && !tags.includes('implicit') ? -1
      : unusedImplicitRows.findIndex(row => Object.values(row.templates).some(t => matchTemplateLine(t, measured)));
    if (index >= 0) {
      const [row] = unusedImplicitRows.splice(index, 1);
      localizedImplicit.push(taggedLine(tags, translateModLine(line, [row])));
    } else if (tags.includes('implicit')) {
      const translated = isUnique
        ? (translateTradeStatReverse(l10nCtx, stripAdvancedTags(line), ['implicit', 'skill', 'enchant'], { uniqueRecord }) ?? stripAdvancedTags(line))
        : stripAdvancedTags(line);
      localizedImplicit.push(taggedLine(tags, translated));
    } else {
      explicitLines.push(entry);
    }
  }

  const grantedSkillProperties = properties.filter(line => /^Granted Skill:/i.test(line));
  const unresolvedGrantedSkillProps = [];
  for (const prop of grantedSkillProperties) {
    const matchedSkill = translateClipboardSpecialLine(l10nCtx, prop, 'skill', base.implicitLines ?? (base.imp ? [base.imp] : []));
    if (matchedSkill?.en) {
      localizedImplicit.push(taggedLine(['implicit'], matchedSkill.en));
    } else {
      unresolvedGrantedSkillProps.push(prop);
    }
  }

  let localizedExplicit;
  if (isUnique) {
    localizedExplicit = explicitLines.map(({ tags, line }) => {
      const clean = stripAdvancedTags(line);
      const translated = translateTradeStatReverse(l10nCtx, clean, ['explicit', 'desecrated'], { uniqueRecord }) ?? clean;
      return taggedLine(tags, translated);
    });
  } else {
    const translatedRows = explicitLines.length && base.slug
      ? enumerateClassAffixes(l10nCtx, { slug: base.slug, pools: supportedPools, itemLevel, includeSynthetic: true }).affixes
      : [];
    localizedExplicit = explicitLines.map(({ tags, line }) => taggedLine(tags, translateModLine(line, translatedRows)));
  }

  const qualityLine = properties.find(line => /^Quality:/i.test(line));
  const quality = Number(qualityLine?.match(/[+-]?(\d+(?:\.\d+)?)/)?.[1]) || 0;

  // Strict invariant: NEVER emit partial Rune: headers, otherwise item-effects.mjs
  // treats the socket list as complete and silently drops unmatched {rune} lines!
  const emitRuneHeaders = existingRuneProps.length
    ? existingRuneProps.map(name => `Rune: ${name}`)
    : (runeSolution.allResolved ? runeSolution.resolvedRunes.map(name => `Rune: ${name}`) : []);
  const displayRunes = emitRuneHeaders.map(line => line.replace(/^Rune:\s*/i, ''));

  const rawProperties = [
    ...properties.filter(line => !/^Rune:/i.test(line) && !/^Granted Skill:/i.test(line)),
    ...unresolvedGrantedSkillProps,
    ...emitRuneHeaders,
  ];
  const item = {
    id: `game-${randomUUID()}`,
    title,
    name: title,
    names: uniqueRecord?.names ?? { en: titleText },
    bases: base.names,
    rarity,
    baseName: base.name,
    slug: base.slug,
    category: base.category,
    type: base.category === 'jewel' || /^(?:Ruby|Sapphire|Emerald|Diamond|Time-Lost_Diamond)$/.test(base.slug ?? '') ? 'Jewel'
      : base.slug === 'Rings' ? 'Ring' : base.slug === 'Amulets' ? 'Amulet' : base.slug === 'Belts' ? 'Belt'
        : base.slug === 'Quivers' ? 'Quiver' : base.slug === 'Foci' ? 'Focus' : base.slug === 'Wands' ? 'Wand'
          : base.slug === 'Sceptres' ? 'Sceptre' : base.slug === 'Staves' ? 'Staff' : base.slug === 'Bows' ? 'Bow'
            : base.slug === 'Crossbows' ? 'Crossbow' : base.slug === 'Quarterstaves' ? 'Quarterstaff'
              : base.slug === 'Talismans' ? 'Talisman' : base.slug === 'Helmets' ? 'Helmet'
                : base.slug === 'Gloves' ? 'Gloves' : base.slug === 'Boots' ? 'Boots'
                  : base.slug === 'Shields' ? 'Shield' : base.slug === 'Body_Armours' ? 'Body Armour' : base.category,
    itemLevel,
    quality,
    properties: rawProperties,
    sockets,
    runes: displayRunes,
    corrupted: statuses.includes('Corrupted') || statuses.includes('Twice Corrupted'),
    mirrored: statuses.includes('Mirrored'),
    unidentified: statuses.includes('Unidentified'),
    sanctified: statuses.includes('Sanctified'),
    fractured: statuses.includes('Fractured Item') || modEntries.some(entry => entry.tags.includes('fractured')),
    raw: [
      `Rarity: ${rarity}`,
      title,
      base.name,
      ...rawProperties,
      ...(itemLevel ? [`Item Level: ${itemLevel}`] : []),
      `Implicits: ${localizedImplicit.length}`,
      ...localizedImplicit,
      ...localizedExplicit,
      ...statuses.filter(status => status !== 'Fractured Item'),
    ].join('\n'),
  };
  const enriched = enrichItemAffixes({
    rootDir: ctx.baseRoot,
    dataDir: ctx.dataDir ?? ctx.baseRoot,
    installRoot: ctx.installRoot,
    engineDir: ctx.engineDir,
    bonded: false,
  }, item);
  // Restore inferred rune origin details by normalized line identity (not positional index),
  // so dropped inactive bonded lines can never shift a later rune's source attribution.
  const implicitsOut = enriched.affixData?.groups?.implicits ?? [];
  for (const imp of implicitsOut) {
    if (imp.origin?.evidence !== 'unresolved') continue;
    const key = `${imp.tagKeys?.includes('bonded') ? 'b' : 'r'}:${normRuneLine(imp.text)}`;
    const list = runeSolution.inferenceByKey.get(key);
    if (list?.length) {
      imp.origin = list.shift();
    }
  }
  const resolved = { ...item, ...enriched };
  if (unresolvedGrantedSkillProps.length) {
    resolved.properties = [...new Set([...(enriched.properties ?? []), ...unresolvedGrantedSkillProps])];
  }
  resolved.runes = displayRunes;
  resolved.craftable = Boolean(base.slug && craftCatalog(l10nCtx, { slug: base.slug, baseName: base.name })?.base);
  const unknownSide = [...(resolved.affixData?.groups?.prefixes ?? []), ...(resolved.affixData?.groups?.suffixes ?? [])]
    .filter(mod => !mod.families?.length || !['prefix', 'suffix'].includes(mod.affixType));
  const warnings = [];
  if (!itemLevel) warnings.push('复制文本没有物品等级，制作可用性与市集物等条件需要手动确认。');
  if (unknownSide.length) warnings.push(`${unknownSide.length} 条词缀的前后缀或词族未能确定，制作器会保留待核状态。`);
  if (item.fractured && ![...(resolved.affixData?.groups?.prefixes ?? []), ...(resolved.affixData?.groups?.suffixes ?? [])].some(mod => mod.sourceFlags?.includes('fractured'))) {
    warnings.push('装备标记为破裂，但复制文本未能定位具体破裂词缀。');
  }
  return {
    parserVersion: GAME_ITEM_PARSER_VERSION,
    item: resolved,
    base: { name: base.name, names: base.names, slug: base.slug, category: base.category },
    warnings,
    rawText: text,
    parsedAt: new Date().toISOString(),
  };
}
