import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { decodeReviewedMappings, hashData, reviewedItemCatalog, tradeRolls } from '../trade-affix-links.mjs';
import { loadTradeRules } from '../trade-rules.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const pobRoot = process.env.POB2_INSTALL_ROOT || resolve(rootDir, '..', 'pob4agents2');
const tradeMappingPath = join(rootDir, 'l10n', 'trade2-mapping.json.gz');
const poe2dbModsPath = join(rootDir, 'l10n', 'poe2db-mods.json.gz');
const outPath = join(rootDir, 'l10n', 'uniques-index.json.gz');

const FILE_TO_CATEGORY = {
  'amulet.lua': 'accessory.amulet',
  'ring.lua': 'accessory.ring',
  'belt.lua': 'accessory.belt',
  'helmet.lua': 'armour.helmet',
  'body.lua': 'armour.chest',
  'gloves.lua': 'armour.gloves',
  'boots.lua': 'armour.boots',
  'shield.lua': 'armour.shield',
  'focus.lua': 'armour.focus',
  'buckler.lua': 'armour.buckler',
  'quiver.lua': 'armour.quiver',
  'wand.lua': 'weapon.wand',
  'staff.lua': 'weapon.staff',
  'quarterstaff.lua': 'weapon.warstaff',
  'sceptre.lua': 'weapon.sceptre',
  'bow.lua': 'weapon.bow',
  'crossbow.lua': 'weapon.crossbow',
  'spear.lua': 'weapon.spear',
  'dagger.lua': 'weapon.dagger',
  'claw.lua': 'weapon.claw',
  'flail.lua': 'weapon.flail',
  'talisman.lua': 'weapon.talisman',
  'mace.lua': 'weapon.onemace',
  'sword.lua': 'weapon.onesword',
  'axe.lua': 'weapon.oneaxe',
  'jewel.lua': 'jewel',
  'flask.lua': 'flask',
  'charm.lua': 'charm',
};

function normalizeSkeleton(text) {
  return String(text ?? '')
    .replace(/\[([^|\]]+)\|([^\]]+)\]/g, '$2')
    .replace(/\[([^\]]+)\]/g, '$1')
    .replace(/\r?\n/g, ' ')
    .replace(/[—–]/g, '-')
    .replace(/\(Local\)/gi, '')
    .replace(/\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)/g, '#')
    .replace(/(?<![A-Za-z0-9_])[+-]?\d+(?:\.\d+)?(?![A-Za-z0-9_])/g, '#')
    .replace(/\+#/g, '#')
    .replace(/#/g, ' # ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function formatNum(n) {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

function extractModRanges(line, officialText) {
  const ranges = [];
  const tokenPattern = /\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)|(?<![A-Za-z0-9_])([+-]?\d+(?:\.\d+)?)(?![A-Za-z0-9_])/g;
  const officialRolls = officialText ? tradeRolls(officialText, line) : null;
  const inverse = /\breduced\b/i.test(line) && /\bincreased\b/i.test(officialText ?? '')
    || /\bless\b/i.test(line) && /\bmore\b/i.test(officialText ?? '');
  if (officialRolls) ranges.push(...officialRolls.map(([lo, hi]) => inverse ? [-hi, -lo] : [lo, hi]));
  for (const m of officialRolls ? [] : line.matchAll(tokenPattern)) {
    if (m[1] !== undefined && m[2] !== undefined) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      ranges.push([Math.min(a, b), Math.max(a, b)]);
    } else if (m[3] !== undefined) {
      const v = Number(m[3]);
      ranges.push([v, v]);
    }
  }
  if (!ranges.length) return { min: null, max: null, fixed: true, rangeText: null, isRangeMod: false };
  const rangeText = ranges.map(([lo, hi]) => (lo === hi ? formatNum(lo) : `${formatNum(lo)}–${formatNum(hi)}`)).join(' / ');
  const fixed = ranges.every(([lo, hi]) => lo === hi);
  if (ranges.length === 1) {
    return { min: ranges[0][0], max: ranges[0][1], fixed, rangeText, isRangeMod: false };
  }
  if (ranges.length === 2) {
    return {
      min: Number(((ranges[0][0] + ranges[1][0]) / 2).toFixed(1)),
      max: Number(((ranges[0][1] + ranges[1][1]) / 2).toFixed(1)),
      fixed,
      rangeText,
      isRangeMod: true,
    };
  }
  return { min: ranges[0][0], max: ranges[0][1], fixed, rangeText, isRangeMod: false };
}

function stripModTags(rawLine) {
  const tags = [];
  let text = rawLine.trim();
  let variantIds = null;
  let versionIds = null;
  while (text.startsWith('{')) {
    const end = text.indexOf('}');
    if (end < 0) break;
    const tag = text.slice(1, end).trim();
    text = text.slice(end + 1).trim();
    if (tag.toLowerCase().startsWith('variant:')) {
      variantIds = tag.slice(8).split(',').map(v => Number(v.trim())).filter(Number.isFinite);
    } else if (tag.toLowerCase().startsWith('version:')) {
      versionIds = tag.slice(8).split(',').map(v => Number(v.trim())).filter(Number.isFinite);
    } else {
      tags.push(tag.toLowerCase());
    }
  }
  return { text, tags, variantIds, versionIds };
}

function loadJsonEntries(filePath) {
  if (!existsSync(filePath)) return {};
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    return parsed?.entries ?? parsed ?? {};
  } catch {
    return {};
  }
}

function buildNormalSkeletonSet(db) {
  const set = new Set();
  if (!db) return set;
  const explicitPools = new Set([
    'normal', 'essence', 'perfect_essence', 'desecrated',
    'breach_minion', 'breach_caster', 'breach_otherworldly',
    'liquid', 'destruction', 'chronomancy', 'marksman', 'decay', 'soul', 'berserking', 'rotmother',
  ]);
  for (const cls of Object.values(db.classes ?? {})) {
    for (const [poolName, list] of Object.entries(cls ?? {})) {
      if (!explicitPools.has(poolName) || !Array.isArray(list)) continue;
      for (const m of list) {
        const en = String(m.en ?? '');
        for (const line of en.split(/\r?\n/)) {
          const skel = normalizeSkeleton(line);
          if (skel) set.add(skel);
        }
      }
    }
  }
  return set;
}

function buildTradeLookup(marketBytes) {
  const payload = JSON.parse(gunzipSync(marketBytes).toString('utf8'));
  const bySkel = new Map();
  for (const raw of payload.stats ?? []) {
    const skel = normalizeSkeleton(raw.en);
    if (!skel) continue;
    if (!bySkel.has(skel)) bySkel.set(skel, []);
    bySkel.get(skel).push(raw);
  }
  return { bySkel, gamePatch: payload.gamePatch || '1.0.0' };
}

function matchTradeStat(bySkel, text, isImplicit, category, rules) {
  const skel = normalizeSkeleton(text);
  let hits = bySkel.get(skel);
  if (!hits?.length && /\breduced\b/i.test(skel)) {
    hits = bySkel.get(skel.replace(/\breduced\b/i, 'increased'));
  } else if (!hits?.length && /\bless\b/i.test(skel)) {
    hits = bySkel.get(skel.replace(/\bless\b/i, 'more'));
  }
  if (!hits?.length) return null;
  hits = hits.filter(hit => tradeRolls(hit.en, text) !== null);
  if (!hits.length) return null;
  const preferredDomains = isImplicit ? ['implicit', 'enchant', 'explicit'] : ['explicit', 'implicit'];
  let pool = [];
  for (const d of preferredDomains) {
    const filtered = hits.filter(h => (h.d || 'explicit') === d);
    if (filtered.length) {
      pool = filtered;
      break;
    }
  }
  if (!pool.length) pool = hits;
  const nonOpt = pool.filter(h => !Array.isArray(h.opt));
  if (nonOpt.length) pool = nonOpt;
  const group = rules.categoryById.get(category)?.localGroup;
  const local = (group === 'armour' && rules.armourLocalRegex.test(text))
    || (group === 'weapon' && rules.weaponLocalRegex.test(text) && !rules.weaponExcludeRegex.test(text));
  const scoped = pool.filter(h => /\(Local\)/i.test(h.en) === local);
  const candidates = scoped.length ? scoped : pool;
  if (candidates.length !== 1) return null;
  const [picked] = candidates;
  return {
    id: picked.id,
    d: picked.d || 'explicit',
    en: picked.en,
    tw: picked.tw || picked.en,
    cn: picked.cn || picked.tw || picked.en,
  };
}

function inferTwoHandCategory(file, baseName) {
  if (file === 'mace.lua') {
    if (/Greatclub|Maul|Greathammer|Hammer|Crumbling|Forge|Cultist Greathammer|Oak Greathammer|Giant Maul|Temple Maul|Sacred Maul|Totemic Greatclub|Fanatic Greathammer|Anvil/i.test(baseName)) {
      return 'weapon.twomace';
    }
    return 'weapon.onemace';
  }
  if (file === 'sword.lua') {
    if (/Greatsword|Claymore|Broad|Bastard/i.test(baseName)) return 'weapon.twosword';
    return 'weapon.onesword';
  }
  if (file === 'axe.lua') {
    if (/Greataxe|Broadaxe|Poleaxe|Labrys/i.test(baseName)) return 'weapon.twoaxe';
    return 'weapon.oneaxe';
  }
  return FILE_TO_CATEGORY[file] || null;
}

const META_SKIP = /^(?:League:|Base Type Id:|Source:|Requires |Limited to:|Sockets:|Radius:|Armour:|Evasion:|Energy Shield:|Block Chance:|Physical Damage:|Critical Strike Chance:|Attacks per Second:|Quality:|Charm Slots:|Item Level:|Has Alt Variant|Selected Variant:|Selected Alt Variant:|LevelReq:|Shaper Item|Elder Item|Fractured Item|Corrupted|Mirrored|Split|Sanctified)/i;

function parseUniqueBlock(blockText, fileName, { catalogByName, twUniques, cnUniques, twItems, cnItems, bySkel, normalSkels, rules }) {
  const rawLines = blockText.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (rawLines.length < 2) return null;
  const name = rawLines[0];
  if (!name || name.startsWith('--')) return null;

  // PoB2 0.27 separates historical versions from selectable variants. Older
  // definitions still use Variant for both, even in the same engine directory.
  const versions = rawLines.filter(l => /^Version:/i.test(l));
  const current = versions.findIndex(l => /^Version:\s*Current$/i.test(l)) + 1;
  const selectedVariants = new Set();
  let selectedVersion;
  let variantCount = 0;
  let implicitsCount = 0;
  let implicitsIdx = -1;
  for (let i = 1; i < rawLines.length; i++) {
    const l = rawLines[i];
    if (/^Variant:/i.test(l)) variantCount++;
    const version = l.match(/^Selected Version:\s*(\d+)$/i);
    if (version) selectedVersion = Number(version[1]);
    const variant = l.match(/^Selected (?:Alt )?Variant(?: Two| Three| Group)?:\s*(?:\d+=)?(\d+)$/i);
    if (variant) selectedVariants.add(Number(variant[1]));
    const impM = l.match(/^Implicits:\s*(\d+)/i);
    if (impM && implicitsIdx < 0) {
      implicitsCount = Number(impM[1]);
      implicitsIdx = i;
    }
  }
  const version = current || selectedVersion || versions.length;
  if (!versions.length) {
    selectedVariants.clear();
    if (variantCount) selectedVariants.add(variantCount);
  } else if (variantCount && !selectedVariants.size) selectedVariants.add(1);
  const matchesVariant = ids => !ids || !selectedVariants.size || ids.some(id => selectedVariants.has(id));
  const isHeader = text => META_SKIP.test(text) || /^(?:Variant:|Version:|Selected (?:Version|(?:Alt )?Variant)\b|Allow Duplicate Variants:)/i.test(text);
  // Variant metadata can precede the base, and multiple bases can be tagged by variant.
  const reviewedBase = catalogByName.get(name)?.base;
  let baseName, baseIndex;
  for (let i = 1; i < rawLines.length; i++) {
    const { text, variantIds, versionIds } = stripModTags(rawLines[i]);
    if (isHeader(text) || (versionIds && !versionIds.includes(version))) continue;
    // A current variant can omit the unchanged base (e.g. Voll's Protector).
    if (!matchesVariant(variantIds) && text !== reviewedBase) continue;
    baseName = text;
    baseIndex = i;
    break;
  }
  if (!baseName) return null;
  const category = catalogByName.get(name)?.cat ?? inferTwoHandCategory(fileName, baseName);
  const startIdx = Math.max(implicitsIdx, baseIndex) + 1;

  const implicits = [];
  const explicits = [];
  let remImp = implicitsCount;

  for (let i = startIdx; i < rawLines.length; i++) {
    const { text, tags, variantIds, versionIds } = stripModTags(rawLines[i]);
    if (!text || isHeader(text)) continue;

    // Versioned blocks count the raw implicit lines, including retired rolls.
    // Legacy blocks keep their existing per-variant counting convention.
    const isImp = remImp > 0;
    if (isImp && versions.length) remImp--;
    if ((versionIds && !versionIds.includes(version)) || !matchesVariant(variantIds)) continue;
    if (isImp && !versions.length) remImp--;

    const skel = normalizeSkeleton(text);
    const matched = matchTradeStat(bySkel, text, isImp, category, rules);
    const rangeInfo = extractModRanges(text, matched?.en);
    const isExclusive = !isImp && Boolean(skel) && !normalSkels.has(skel);

    const modRec = {
      en: text,
      tw: matched?.tw || null,
      cn: matched?.cn || null,
      statId: matched?.id || null,
      d: matched?.d || (isImp ? 'implicit' : 'explicit'),
      min: rangeInfo.min,
      max: rangeInfo.max,
      fixed: rangeInfo.fixed || undefined,
      range: rangeInfo.rangeText,
      isRange: rangeInfo.isRangeMod || undefined,
      excl: isExclusive || undefined,
      skel,
      tags: tags.length ? tags : undefined,
    };
    if (isImp) implicits.push(modRec);
    else explicits.push(modRec);
  }

  return {
    name,
    tw: twUniques[name] || name,
    cn: cnUniques[name] || twUniques[name] || name,
    base: baseName,
    baseTw: twItems[baseName] || baseName,
    baseCn: cnItems[baseName] || twItems[baseName] || baseName,
    cat: category,
    imp: implicits,
    exp: explicits,
  };
}

export function buildUniquesIndex({ engineDir, modsBytes, marketBytes, reviewedBytes }) {
  const uniquesDir = join(engineDir, 'PoE2', 'Data', 'Uniques');
  const localePath = (locale, file) => join(engineDir, 'Data', 'poe2', locale, file);
  if (!existsSync(uniquesDir)) {
    throw new Error(`找不到 PoB2 暗金数据目录：${uniquesDir}`);
  }
  const twUniques = loadJsonEntries(localePath('zh-rTW', 'uniques.json'));
  const cnUniques = loadJsonEntries(localePath('zh-rCN', 'uniques.json'));
  const twItems = loadJsonEntries(localePath('zh-rTW', 'items.json'));
  const cnItems = loadJsonEntries(localePath('zh-rCN', 'items.json'));
  const mods = modsBytes && JSON.parse(gunzipSync(modsBytes));
  const normalSkels = buildNormalSkeletonSet(mods);
  const { bySkel, gamePatch } = buildTradeLookup(marketBytes);

  const reviewed = decodeReviewedMappings(reviewedBytes);
  const catalog = reviewedItemCatalog(mods, reviewed);
  const catalogByName = new Map(Object.values(catalog?.uniques ?? {}).map(entry => [entry.name, entry]));
  const uniquesByName = new Map();
  const rules = loadTradeRules({ rootDir });
  const files = readdirSync(uniquesDir).filter(f => f.endsWith('.lua')).sort();
  for (const file of files) {
    const content = readFileSync(join(uniquesDir, file), 'utf8');
    for (const match of content.matchAll(/\[\[\r?\n([\s\S]*?)\]\]/g)) {
      const parsed = parseUniqueBlock(match[1], file, { catalogByName, twUniques, cnUniques, twItems, cnItems, bySkel, normalSkels, rules });
      if (!parsed) continue;
      // Keep latest/richer definition if duplicated name across variants
      if (!uniquesByName.has(parsed.name) || parsed.exp.length > uniquesByName.get(parsed.name).exp.length) {
        uniquesByName.set(parsed.name, parsed);
      }
    }
  }

  if (!uniquesByName.size) throw new Error('PoB2 暗金数据为空。');
  // A catalog match proves the name and base only. Never copy the old base's implicits.
  for (const entry of catalogByName.values()) {
    const current = uniquesByName.get(entry.name);
    if (current && current.base !== entry.base && current.base !== entry.previousBase) {
      throw new Error('PoB2 暗金底材已变化，需重新核验 ' + entry.name + ' / ' + current.base);
    }
    const changed = current && current.base !== entry.base;
    uniquesByName.set(entry.name, {
      name: entry.name, base: entry.base, cat: entry.cat, previousBase: entry.previousBase,
      tw: entry.tw.name, cn: entry.cn.name, baseTw: entry.tw.base, baseCn: entry.cn.base,
      imp: changed ? [] : current?.imp ?? [],
      exp: current?.exp ?? [],
    });
  }
  const uniques = [...uniquesByName.values()].sort((a, b) => a.name.localeCompare(b.name));
  const stats = new Map(JSON.parse(gunzipSync(marketBytes)).stats.map(stat => [stat.id, stat]));
  for (const u of uniques) {
    const decision = reviewed?.uniques?.[u.name];
    if (!decision || decision.sourceHash !== hashData(JSON.stringify([u.base, u.imp.map(mod => mod.en), u.exp.map(mod => mod.en)]))) continue;
    u.reviewedSourceHash = decision.sourceHash;
    for (const kind of ['imp', 'exp']) u[kind] = decision[kind].map(source => {
      const stat = stats.get(source.statId);
      const skel = normalizeSkeleton(source.en);
      const ranges = stat ? tradeRolls(stat.en, source.en) : null;
      const canonical = text => normalizeSkeleton(text).replace(/\breduced\b/g, 'increased').replace(/\bless\b/g, 'more');
      if (source.statId && (!stat || !ranges || canonical(stat.en) !== canonical(source.en)
        || source.officialText && source.officialText !== stat.en)) throw new Error(`已核验暗金 ${u.name} 的官方定义已变化。`);
      return { en: source.en, tw: source.tw ?? stat?.tw ?? null, cn: source.cn ?? stat?.cn ?? stat?.tw ?? null,
        statId: source.statId ?? null, d: stat?.d ?? (kind === 'imp' ? 'implicit' : 'explicit'),
        ...extractModRanges(source.en, stat?.en), skel, excl: kind === 'exp' && !normalSkels.has(skel) || undefined,
        ...(source.reason ? { reason: source.reason } : {}) };
    }).map(({ rangeText, isRangeMod, ...mod }) => ({ ...mod, range: rangeText, isRange: isRangeMod || undefined }));
  }
  const exclByStatId = new Map();
  const exclBySkel = new Map();
  let matchedMods = 0;
  let totalMods = 0;
  let exclusiveMods = 0;

  for (const u of uniques) {
    for (const m of [...u.imp, ...u.exp]) {
      totalMods++;
      if (m.statId) matchedMods++;
      if (m.excl) {
        exclusiveMods++;
        if (m.statId) {
          if (!exclByStatId.has(m.statId)) exclByStatId.set(m.statId, new Set());
          exclByStatId.get(m.statId).add(u.name);
        }
        if (m.skel) {
          if (!exclBySkel.has(m.skel)) exclBySkel.set(m.skel, new Set());
          exclBySkel.get(m.skel).add(u.name);
        }
      }
    }
  }

  const payload = {
    schema: 1,
    indexVersion: '1.0.0',
    gamePatch,
    generatedAt: new Date().toISOString(),
    source: 'pob4agents2 PoE2/Data/Uniques + trade2-mapping',
    uniqueCount: uniques.length,
    uniques: uniques.map(u => ({
      n: u.name,
      tw: u.tw,
      cn: u.cn,
      b: u.base,
      ...(u.previousBase ? { previousBase: u.previousBase } : {}),
      btw: u.baseTw,
      bcn: u.baseCn,
      cat: u.cat,
      ...(u.reviewedSourceHash ? { reviewedSourceHash: u.reviewedSourceHash } : {}),
      imp: u.imp.map(({ skel, ...rest }) => rest),
      exp: u.exp.map(({ skel, ...rest }) => rest),
    })),
    exclByStatId: Object.fromEntries([...exclByStatId.entries()].map(([k, s]) => [k, [...s]])),
    exclBySkel: Object.fromEntries([...exclBySkel.entries()].map(([k, s]) => [k, [...s]])),
  };

  const gz = gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 9 });
  return { bytes: gz, summary: {
    uniqueCount: uniques.length,
    totalMods,
    matchedMods,
    matchRate: `${((matchedMods / totalMods) * 100).toFixed(1)}%`,
    exclusiveMods,
    exclusiveStatIds: exclByStatId.size,
    exclusiveSkeletons: exclBySkel.size,
    gzKB: Number((gz.length / 1024).toFixed(1)),
  } };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const engineDir = process.env.POB2_ENGINE_DIR || join(pobRoot, 'runtime', 'engine');
  const { bytes, summary } = buildUniquesIndex({ engineDir, marketBytes: readFileSync(tradeMappingPath),
    modsBytes: existsSync(poe2dbModsPath) ? readFileSync(poe2dbModsPath) : null,
    reviewedBytes: existsSync(join(rootDir, 'l10n', 'reviewed-mappings.json')) ? readFileSync(join(rootDir, 'l10n', 'reviewed-mappings.json')) : null });
  writeFileSync(outPath, bytes);
  console.log('Generated:', outPath, summary);
}
