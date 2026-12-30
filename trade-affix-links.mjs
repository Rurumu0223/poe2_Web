import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { l10nFileCandidates, MODS_FILE, REVIEWED_MAPPINGS_FILE, TRADE_LINKS_FILE, TRADE_MAPPING_FILE } from './l10n-store.mjs';
import { activeAssetsDir } from './assets-store.mjs';

const MODULE_ROOT = dirname(fileURLToPath(import.meta.url));
const LINK_SCHEMA = 1;
export const PASSIVE_TREE_VERSIONS = Object.freeze(['0_5', '1_0']);
const modFilePattern = /^Mod(?:Item|Flask|Charm|Jewel|Map|Veiled|Corrupted|ItemExclusive|IncursionLimb)\.lua$/;
const sourceDomain = { normal: 'explicit', corrupted: 'implicit', corruption_upgrade: 'implicit', desecrated: 'desecrated' };
const numberPattern = /#|\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)|(?<![A-Za-z0-9_])([+-]?\d+(?:\.\d+)?)(?![A-Za-z0-9_])/g;

export const hashData = bytes => createHash('sha256').update(bytes).digest('hex');

export function plainTradeText(text) {
  return String(text ?? '').replace(/\[([^|\]]+)\|([^\]]+)\]/g, '$2').replace(/\[([^\]]+)\]/g, '$1')
    .replace(/\r?\n/g, ' ').replace(/[—–]/g, '-').replace(/\(Local\)/gi, '');
}

export function tradeSkeleton(text) {
  return plainTradeText(text).replace(numberPattern, '#').replace(/\+#/g, '#')
    .replace(/#/g, ' # ').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function tradeRolls(officialText, actualText) {
  const official = [...plainTradeText(officialText).matchAll(numberPattern)];
  const actual = [...plainTradeText(actualText).matchAll(numberPattern)];
  if (actual.length !== official.length) return null;
  const rolls = [];
  for (const [i, token] of official.entries()) {
    const value = actual[i];
    if (token[0] !== '#') {
      if (token[0] === value[0] || (token[3] != null && value[3] != null && Number(token[3]) === Number(value[3]))) continue;
      return null;
    }
    if (value[0] === '#') return null;
    const a = Number(value[1] ?? value[3]);
    const b = Number(value[2] ?? value[3]);
    rolls.push([Math.min(a, b), Math.max(a, b)]);
  }
  return rolls;
}

// Reviewed adapters keep historical input wording separate from the current official filter.
export function tradePartRolls(part, officialText, actualText) {
  if (part.negate) {
    // The signed Trade2 form and PoB's positive reduction use opposite
    // bound directions. Only accept this explicitly reviewed one-slot form.
    if (part.officialText !== officialText || !/^(?:Notable Passive Skills in Radius also grant )?#% increased /i.test(officialText)
      || part.sourceText !== officialText.replace(/increased/i, 'reduced')
      || tradeSkeleton(part.sourceText) !== tradeSkeleton(actualText)) return null;
    const rolls = tradeRolls(part.sourceText, actualText);
    if (rolls?.length !== 1 || rolls[0][0] < 0) return null;
    return [[-rolls[0][1], -rolls[0][0]]];
  }
  const template = part.sourceText && tradeSkeleton(part.sourceText) === tradeSkeleton(actualText) ? part.sourceText : officialText;
  if (tradeSkeleton(template) !== tradeSkeleton(actualText)) return null;
  return tradeRolls(template, actualText);
}

const normalizeDefinition = text => plainTradeText(text).replace(/\s+/g, ' ').trim().toLowerCase();
const affixSignature = (type, level, family, text) => JSON.stringify([Number(type), Number(level), family, normalizeDefinition(text)]);

export function affixLinkKey(pool, raw) {
  const family = raw.f?.[0] ?? raw.families?.[0];
  if (!family || !sourceDomain[pool]) return null;
  const signature = affixSignature(raw.g ?? raw.gen_type_id, raw.l ?? raw.level ?? 1, family, raw.en ?? raw.stat_text);
  return hashData(JSON.stringify([pool, raw.h ?? null, signature])).slice(0, 32);
}

async function readEngineFiles(engineDir) {
  const dir = engineDir && join(engineDir, 'PoE2', 'Data');
  if (!dir) throw new Error('请先配置已初始化的 PoB2 引擎。');
  const names = (await readdir(dir)).filter(name => modFilePattern.test(name)).sort();
  if (!names.includes('ModItem.lua')) throw new Error('PoB2 引擎缺少 ModItem.lua。');
  const catalogs = (await Promise.all(['Uniques', 'Bases'].map(async subdir => {
    const children = await readdir(join(dir, subdir)).catch(() => []);
    return children.filter(name => name.endsWith('.lua')).map(name => join(dir, subdir, name));
  }))).flat();
  const gemsFile = join(dir, 'Gems.lua');
  const extraEngineFiles = existsSync(gemsFile) ? [gemsFile] : [];
  const localeFiles = ['zh-rTW', 'zh-rCN'].flatMap(lang => ['items.json', 'uniques.json']
    .map(file => join(engineDir, 'Data', 'poe2', lang, file))).filter(existsSync);
  const paths = [...names.map(name => join(dir, name)), ...[...extraEngineFiles, ...catalogs, ...localeFiles].sort()];
  const buffers = await Promise.all(paths.map(path => readFile(path)));
  const files = names.map((name, i) => [name, buffers[i]]);
  const sha256 = hashData(JSON.stringify(buffers.map(hashData)));
  const changedAt = Math.max(...paths.map(path => statSync(path).mtimeMs));
  return { files, sha256, changedAt };
}

export async function inspectTradeEngine(engineDir) {
  try {
    const { sha256, changedAt } = await readEngineFiles(engineDir);
    return { sha256, updatedAt: new Date(changedAt).toISOString() };
  } catch { return null; }
}

function parseEngineAffixes(files) {
  const index = new Map();
  for (const [name, bytes] of files) {
    for (const row of bytes.toString('utf8').split(/\r?\n/)) {
      const header = row.match(/^\s*\["((?:[^"\\]|\\.)+)"\]\s*=\s*\{.*?affix = "(?:[^"\\]|\\.)*",\s*(.*?)statOrder\s*=/);
      if (!header || !row.includes('tradeHashes')) continue;
      const family = row.match(/\bgroup\s*=\s*"([^"]+)"/)?.[1];
      const level = row.match(/\blevel\s*=\s*(\d+)/)?.[1];
      const type = row.match(/\btype\s*=\s*"([^"]+)"/)?.[1];
      const gen = { Prefix: 1, Suffix: 2, Corrupted: 5 }[type];
      if (!gen || !level || !family) continue;
      const readLines = text => [...text.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(match => match[1].replace(/\\n/g, '\n'));
      const lines = readLines(header[2]).flatMap(line => line.split('\n'));
      const hashText = row.match(/\btradeHashes\s*=\s*(.*)/)?.[1] ?? '';
      const hashes = new Map([...hashText.matchAll(/\[(\d+)\]\s*=\s*\{([^{}]*)\}/g)]
        .map(match => [match[1], readLines(match[2]).join(' ')]));
      if (!lines.length || !hashes.size) continue;
      const key = affixSignature(gen, level, family, lines.join(' '));
      const bucket = index.get(key) ?? [];
      bucket.push({ id: header[1], file: name, hashes });
      index.set(key, bucket);
    }
  }
  return index;
}

function mapAffixParts(record, candidate, domain, marketByHash) {
  const lines = record.en.split(/\r?\n/);
  const parts = [];
  for (let at = 0; at < lines.length;) {
    let matched = null;
    for (let end = lines.length; end > at; end--) {
      const text = lines.slice(at, end).join(' ');
      const matches = [...candidate.hashes].flatMap(([hash, description]) => {
        if (normalizeDefinition(description) !== normalizeDefinition(text)) return [];
        return (marketByHash.get(hash) ?? []).filter(stat => stat.d === domain && !stat.opt?.length
          && tradeSkeleton(stat.en) === tradeSkeleton(text) && tradeRolls(stat.en, text) !== null);
      });
      if (matches.length > 1) return null;
      if (matches.length === 1) {
        matched = { id: matches[0].id, start: at, count: end - at, ranges: tradeRolls(matches[0].en, text) };
        break;
      }
    }
    if (!matched) return null;
    parts.push(matched);
    at += matched.count;
  }
  return parts;
}

function aliasText(text) {
  return String(text ?? '').replace(numberPattern, '').replace(/[+%]/g, '').replace(/\s+/g, ' ').trim();
}

function foldAccentKey(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function parseEngineGems(engineDir) {
  const gemsPath = engineDir && join(engineDir, 'PoE2', 'Data', 'Gems.lua');
  if (!gemsPath || !existsSync(gemsPath)) return [];
  const raw = readFileSync(gemsPath, 'utf8');
  const out = [];
  const blockRe = /\["([^"]+)"\]\s*=\s*\{([\s\S]*?)\n\t\},/g;
  let match;
  while ((match = blockRe.exec(raw))) {
    const gemId = match[1];
    const body = match[2];
    const name = body.match(/\bname\s*=\s*"([^"]+)"/)?.[1] ?? null;
    if (!name) continue;
    const baseTypeName = body.match(/\bbaseTypeName\s*=\s*"([^"]+)"/)?.[1] ?? null;
    const gameId = body.match(/\bgameId\s*=\s*"([^"]+)"/)?.[1] ?? null;
    const variantId = body.match(/\bvariantId\s*=\s*"([^"]+)"/)?.[1] ?? null;
    const grantedEffectId = body.match(/\bgrantedEffectId\s*=\s*"([^"]+)"/)?.[1] ?? null;
    const isMeta = /\bmeta\s*=\s*true\b/.test(body);
    const isSupport = /\bsupport\s*=\s*true\b/.test(body);
    const tradeCategory = isMeta ? 'gem.metagem' : isSupport ? 'gem.supportgem' : 'gem.activegem';
    out.push({ gemId, name, baseTypeName, gameId, variantId, grantedEffectId, tradeCategory });
  }
  return out;
}

// PoB gem IDs may omit "Ascendancy" even when the game's item ID retains it.
export function isAscendancySkill(gem, link) {
  return Boolean(gem?.fromNode || [gem?.gemId, gem?.gameId, link?.gameId]
    .some(id => /(?:^|\/)SkillGemAscendancy/i.test(id ?? '')));
}

export function buildGemLinks({ engineDir, engineGems = parseEngineGems(engineDir), mods, market, reviewed }) {
  if (!engineGems.length) return { gems: {}, coverage: { total: 0, linkedPoE2DB: 0, linkedTradeOption: 0 } };
  // Fill a reviewed tree-granted skill only while the installed catalog lacks
  // its identity. A newer engine stays authoritative for either identifier.
  for (const [gemId, row] of Object.entries(reviewed?.gems ?? {})) {
    if (!row.nodeGrant || mods?.gems?.[row.sourceName]?.s !== row.sourceSlug
      || engineGems.some(g => g.gemId === gemId || g.gameId === row.nodeGrant.gameId)) continue;
    engineGems = [...engineGems, { gemId, name: row.sourceName, gameId: row.nodeGrant.gameId,
      variantId: row.nodeGrant.variantId, tradeCategory: 'gem.activegem' }];
  }

  const dbByKey = new Map();
  for (const [enName, meta] of Object.entries(mods?.gems ?? {})) {
    const key = foldAccentKey(enName);
    if (key && !dbByKey.has(key)) dbByKey.set(key, { enName, slug: meta?.s || null });
  }

  // Prism of Belief & skill-level option stats: explicit.stat_448592698|<idx> ("+# to Level of all <Skill> Skills")
  const skillOptionByKey = new Map();
  for (const stat of market?.stats ?? []) {
    if (!stat?.id || !stat?.en) continue;
    const m = stat.en.match(/^\+# to Level of all (.+) Skills$/);
    if (m && stat.id.startsWith('explicit.stat_448592698|')) {
      const key = foldAccentKey(m[1]);
      if (!skillOptionByKey.has(key)) skillOptionByKey.set(key, []);
      const arr = skillOptionByKey.get(key);
      if (!arr.includes(stat.id)) arr.push(stat.id);
    }
  }

  const gems = {};
  let linkedPoE2DB = 0;
  let linkedTradeOption = 0;
  for (const g of engineGems) {
    const decision = reviewed?.gems?.[g.gemId] ?? reviewed?.gems?.[g.gameId];
    const rename = decision?.sourceName === g.name ? decision : null;
    const stripTier = s => String(s ?? '').replace(/\s+(?:I|II|III|IV|V)$/, '').trim();
    const candidates = [
      rename?.name,
      g.name,
      g.baseTypeName,
      `${g.name} I`,
      stripTier(g.name),
      stripTier(g.baseTypeName),
    ].filter(Boolean);

    let dbHit = null;
    for (const c of candidates) {
      dbHit = dbByKey.get(foldAccentKey(c));
      if (dbHit) break;
    }
    let optIds = null;
    for (const c of [rename?.name, g.name, g.baseTypeName, stripTier(g.name)]) {
      if (!c) continue;
      const hit = skillOptionByKey.get(foldAccentKey(c));
      if (hit?.length) {
        optIds = [...hit].sort();
        break;
      }
    }
    if (dbHit?.slug) linkedPoE2DB++;
    if (optIds?.length) linkedTradeOption++;

    // Prefer PoE2DB/Official Trade2 canonical spelling (e.g. "Oisín's Oath", "Mórrigan's Insight") when accent-equivalent to Gems.lua.
    const canonicalName = rename?.name ?? ((dbHit?.enName && foldAccentKey(dbHit.enName) === foldAccentKey(g.name))
      ? dbHit.enName
      : g.name);
    const entry = {
      name: canonicalName,
      tradeCategory: g.tradeCategory,
    };
    if (g.gameId) entry.gameId = g.gameId;
    if (rename) entry.engineName = g.name;
    if (g.variantId) entry.variantId = g.variantId;
    if (dbHit?.slug) entry.poe2dbSlug = dbHit.slug;
    if (optIds?.length) entry.tradeOptionIds = optIds;
    gems[g.gemId] = entry;
  }

  return {
    gems,
    coverage: { total: engineGems.length, linkedPoE2DB, linkedTradeOption },
  };
}

export function inspectTreeData({ baseRoot = MODULE_ROOT, dataDir = baseRoot, version = '0_5' } = {}) {
  const candidates = [
    dataDir && join(activeAssetsDir(dataDir), 'tree', version, 'data.json.gz'),
    baseRoot && join(baseRoot, 'assets', 'tree', version, 'data.json.gz'),
    join(MODULE_ROOT, 'assets', 'tree', version, 'data.json.gz'),
  ].filter(Boolean);
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    try {
      const bytes = readFileSync(file);
      return { path: file, bytes, sha256: hashData(bytes) };
    } catch { /* try next */ }
  }
  return null;
}

export function inspectPassiveTrees(ctx) {
  return Object.fromEntries(PASSIVE_TREE_VERSIONS.map(version => [version, inspectTreeData({ ...ctx, version })]));
}

// Keep the original 0_5 fields readable by older clients. Never merge node IDs across trees.
export function passiveTreeIndexes(payload) {
  const trees = { ...payload?.passiveTrees };
  if (payload?.passives || payload?.sources?.tree) {
    trees[payload.sources?.treeVersion ?? '0_5'] = {
      treeSha256: payload.sources?.tree?.sha256,
      passives: payload.passives ?? {},
      coverage: payload.coverage?.passives,
    };
  }
  return trees;
}

function loadTreeNodesForLinks({ baseRoot = MODULE_ROOT, dataDir = baseRoot, treeBytes, treeVersion } = {}) {
  const info = treeBytes ? { bytes: treeBytes, sha256: hashData(treeBytes) } : inspectTreeData({ baseRoot, dataDir, version: treeVersion });
  if (!info) return { nodes: [], sha256: null };
  try {
    const parsed = JSON.parse(gunzipSync(info.bytes).toString('utf8'));
    const rawNodes = parsed?.data?.nodes;
    if (rawNodes && typeof rawNodes === 'object') {
      return {
        nodes: Object.values(rawNodes).filter(n => n && Number.isFinite(Number(n.skill))),
        sha256: info.sha256,
      };
    }
  } catch { /* fall through */ }
  return { nodes: [], sha256: null };
}

export function buildPassiveLinks({ baseRoot = MODULE_ROOT, dataDir = baseRoot, treeBytes, treeVersion = '0_5', mods, market, reviewed }) {
  const { nodes: treeNodes, sha256: treeSha256 } = loadTreeNodesForLinks({ baseRoot, dataDir, treeBytes, treeVersion });
  if (!treeNodes.length) return { passives: {}, treeSha256: null, coverage: { total: 0, linkedPoE2DB: 0, linkedTradeOption: 0 } };

  const dbByKey = new Map();
  for (const [enName, meta] of Object.entries(mods?.passives ?? {})) {
    const key = foldAccentKey(enName);
    if (key && !dbByKey.has(key)) dbByKey.set(key, { enName, slug: meta?.s || null, kind: meta?.k || null });
  }

  // Trade2 passive-anchored option stats:
  // - enchant.stat_2954116742|<nodeId>   (Anointed Amulet: Allocates <Notable>)
  // - explicit.stat_2954116742|<nodeId>  (Megalomaniac: Allocates <Notable>)
  // - fractured.stat_2954116742|<nodeId> (Fractured Allocates)
  // - explicit.stat_2422708892|<nodeId>  (From Nothing: Passives in Radius of <Keystone>)
  // - explicit.stat_3831171903|<idx>     (Keystone granted by item, matched by exact Keystone name)
  const optsByNodeId = new Map();
  const keystoneStatByName = new Map();
  const pushOpt = (nodeIdStr, statId, statPassiveName) => {
    if (!optsByNodeId.has(nodeIdStr)) optsByNodeId.set(nodeIdStr, []);
    optsByNodeId.get(nodeIdStr).push({ id: statId, passiveName: statPassiveName });
  };
  for (const stat of market?.stats ?? []) {
    if (!stat?.id) continue;
    const allocMatch = stat.id.match(/^(?:enchant|explicit|fractured|crafted)\.stat_2954116742\|(\d+)$/);
    if (allocMatch) {
      const passiveName = String(stat.en ?? '').match(/^Allocates\s+(.+)$/i)?.[1]?.trim() ?? null;
      if (passiveName) pushOpt(allocMatch[1], stat.id, passiveName);
      continue;
    }
    const radiusMatch = stat.id.match(/^explicit\.stat_2422708892\|(\d+)$/);
    if (radiusMatch) {
      const passiveName = String(stat.en ?? '').match(/^Passives in Radius of\s+(.+?)\s+can be Allocated/i)?.[1]?.trim() ?? null;
      if (passiveName) pushOpt(radiusMatch[1], stat.id, passiveName);
      continue;
    }
    if (stat.id.startsWith('explicit.stat_3831171903|') && stat.en) {
      const k = foldAccentKey(stat.en);
      if (k) {
        if (!keystoneStatByName.has(k)) keystoneStatByName.set(k, new Set());
        keystoneStatByName.get(k).add(stat.id);
      }
    }
  }

  const passives = {};
  let totalNotableOrKeystone = 0;
  let linkedPoE2DB = 0;
  let linkedTradeOption = 0;

  for (const node of treeNodes) {
    const id = Number(node.skill);
    const idStr = String(id);
    const kind = node.isKeystone
      ? 'keystone'
      : node.ascendancyId && node.isNotable
        ? 'ascendancy'
        : node.isNotable
          ? 'notable'
          : null;
    const nodeNameKey = node.name ? foldAccentKey(node.name) : '';
    const dbHit = nodeNameKey ? dbByKey.get(nodeNameKey) : null;
    const optSet = new Set();
    for (const candidate of optsByNodeId.get(idStr) ?? []) {
      if (nodeNameKey && candidate.passiveName && foldAccentKey(candidate.passiveName) === nodeNameKey) {
        optSet.add(candidate.id);
      }
    }
    if (node.isKeystone && nodeNameKey) {
      for (const sid of keystoneStatByName.get(nodeNameKey) ?? []) optSet.add(sid);
    }
    const decision = treeVersion === '0_5' ? reviewed?.passives?.[idStr] : null;
    if (decision && decision.name === node.name && JSON.stringify(decision.stats) === JSON.stringify(node.stats ?? [])) {
      for (const sid of decision.tradeOptionIds) {
        const stat = market.stats.find(row => row.id === sid);
        if (stat && foldAccentKey(stat.en.replace(/^Allocates\s+/i, '')) === nodeNameKey) optSet.add(sid);
      }
    }
    const tradeOptionIds = [...optSet].sort();

    if (!kind && !dbHit?.slug && !tradeOptionIds.length) continue;
    if (kind) totalNotableOrKeystone++;
    if (dbHit?.slug) linkedPoE2DB++;
    if (tradeOptionIds.length) linkedTradeOption++;

    const entry = {
      id,
      name: node.name ?? null,
      kind: kind ?? dbHit?.kind ?? 'passive',
    };
    if (dbHit?.slug) entry.poe2dbSlug = dbHit.slug;
    if (Array.isArray(node.recipe) && node.recipe.length) entry.anointRecipe = node.recipe;
    if (tradeOptionIds.length) entry.tradeOptionIds = tradeOptionIds;
    passives[idStr] = entry;
  }

  return {
    passives,
    treeSha256,
    coverage: { total: totalNotableOrKeystone, linkedPoE2DB, linkedTradeOption },
  };
}

export function decodeReviewedMappings(bytes) {
  if (!bytes) return null;
  const data = JSON.parse(bytes);
  if (data?.schema !== 1 || !Number.isSafeInteger(data.revision) || data.revision < 1
    || !Number.isFinite(Date.parse(data.reviewedAt)) || !data.affixes || typeof data.affixes !== 'object' || Array.isArray(data.affixes)) {
    throw new Error('已核验对应关系的格式或修订号无效。');
  }
  for (const [key, entry] of Object.entries(data.affixes)) {
    if (!/^[0-9a-f]{32}$/.test(key) || !entry?.source?.en || !sourceDomain[entry.pool]
      || affixLinkKey(entry.pool, entry.source) !== key || !entry.reason?.trim()
      || !Array.isArray(entry.evidence) || !entry.evidence.length || entry.evidence.some(value => typeof value !== 'string' || !value.trim())
      || (entry.link !== null && (!Array.isArray(entry.link?.modIds) || !entry.link.modIds.length || !entry.link.parts?.length))
      || entry.link?.parts?.some(part => part.sourceText != null && (typeof part.sourceText !== 'string' || !part.sourceText.trim() || typeof part.officialText !== 'string' || !part.officialText.trim()))
      || Object.entries(entry.translations ?? {}).some(([name, value]) => !['cn', 'tw', 'cnName', 'twName'].includes(name) || typeof value !== 'string' || !value.trim())) {
      throw new Error(`已核验对应关系 ${key} 缺少来源、证据或有效映射。`);
    }
  }
  for (const kind of ['gems', 'passives', 'uniques']) {
    if (data[kind] != null && (typeof data[kind] !== 'object' || Array.isArray(data[kind]))) throw new Error(`已核验 ${kind} 格式无效。`);
    for (const [id, entry] of Object.entries(data[kind] ?? {})) {
      if (!entry?.reason?.trim() || !entry.evidence?.length || entry.evidence.some(value => typeof value !== 'string' || !value.trim())) throw new Error(`已核验 ${kind}/${id} 缺少证据。`);
      if (kind === 'gems' && (!id.startsWith('Metadata/Items/Gems/') || !entry.sourceName || !entry.name)) throw new Error(`宝石身份 ${id} 无效。`);
      if (kind === 'gems' && entry.nodeGrant && (!isAscendancySkill(null, entry.nodeGrant)
        || !entry.nodeGrant.variantId || !entry.sourceSlug)) throw new Error(`升华技能身份 ${id} 无效。`);
      if (kind === 'passives' && (!/^\d+$/.test(id) || !entry.name || !Array.isArray(entry.stats) || !Array.isArray(entry.tradeOptionIds))) throw new Error(`天赋身份 ${id} 无效。`);
      if (kind === 'uniques' && (!/^[0-9a-f]{64}$/.test(entry.sourceHash) || !Array.isArray(entry.imp) || !Array.isArray(entry.exp)
        || [...entry.imp, ...entry.exp].some(mod => !mod.en || (mod.statId != null && typeof mod.statId !== 'string')))) throw new Error(`暗金身份 ${id} 无效。`);
    }
  }
  if (data.templateTranslations != null) {
    if (typeof data.templateTranslations !== 'object' || Array.isArray(data.templateTranslations)) throw new Error('已复核词条模板译文格式无效。');
    for (const [source, entry] of Object.entries(data.templateTranslations)) {
      const sourceRolls = tradeRolls(tradeSkeleton(source), source);
      if (!source.trim() || !entry?.reason?.trim() || !Array.isArray(entry.evidence) || !entry.evidence.length
        || !sourceRolls || !Object.keys(entry.translations ?? {}).length
        || entry.evidence.some(value => typeof value !== 'string' || !value.trim())
        || Object.entries(entry.translations ?? {}).some(([lang, value]) => !['cn', 'tw'].includes(lang)
          || typeof value !== 'string' || !value.trim())) {
        throw new Error(`已复核词条模板译文 ${source} 格式或证据无效。`);
      }
      for (const lang of ['cn', 'tw']) if (entry.translations?.[lang]
        && JSON.stringify(sourceRolls) !== JSON.stringify(tradeRolls(tradeSkeleton(source), entry.translations[lang]))) {
        throw new Error(`已复核词条模板译文 ${source} 的数值不匹配。`);
      }
    }
  }
  const catalog = data.itemCatalog;
  if (catalog != null) {
    const valid = text => typeof text === 'string' && text.trim().length > 0;
    const seen = new Set();
    if (!valid(catalog.patch) || !valid(catalog.source) || !catalog.baseNames || !catalog.uniques
      || Array.isArray(catalog.baseNames) || Array.isArray(catalog.uniques)) throw new Error('已复核物品目录缺少版本或来源。');
    for (const [name, labels] of Object.entries(catalog.baseNames)) {
      if (!valid(name) || !valid(labels?.tw) || !valid(labels?.cn)) throw new Error('已复核底材译名无效。');
    }
    for (const [slug, entry] of Object.entries(catalog.uniques)) {
      if (!valid(slug) || !valid(entry?.name) || seen.has(entry.name) || !valid(entry.base) || !valid(entry.cat)
        || (entry.previousBase != null && !valid(entry.previousBase))
        || ['tw', 'cn'].some(lang => !valid(entry[lang]?.name) || !valid(entry[lang]?.base))) {
        throw new Error('已复核物品目录身份无效或重名 ' + slug);
      }
      seen.add(entry.name);
    }
  }
  return data;
}

export function reviewedItemCatalog(mods, reviewed) {
  const catalog = reviewed?.itemCatalog;
  if (!catalog || catalog.patch !== mods?.patch) return null;
  const uniques = Object.entries(catalog.uniques).filter(([slug, entry]) => {
    const source = mods.items?.[slug]?.en;
    return source?.name === entry.name && source.base === entry.base;
  });
  return { baseNames: catalog.baseNames, uniques: Object.fromEntries(uniques) };
}

export function applyReviewedTranslations(mods, reviewed) {
  if (!reviewed) return mods;
  const catalog = reviewedItemCatalog(mods, reviewed);
  const items = { ...mods.items };
  const gems = { ...mods.gems };
  const templateTranslations = reviewed.templateTranslations ?? {};
  for (const [key, entry] of Object.entries(reviewed.gems ?? {})) {
    const sourceName = entry?.sourceName;
    const source = gems[sourceName];
    if (key.startsWith('Metadata/Items/Gems/') && source && source.s === entry.sourceSlug
        && entry?.translations && typeof entry.translations === 'object') {
      gems[sourceName] = { ...source };
      for (const lang of ['cn', 'tw']) {
        if (!source[lang] && entry.translations[lang]) gems[sourceName][lang] = entry.translations[lang];
      }
    }
  }
  for (const [slug, { tw, cn }] of Object.entries(catalog?.uniques ?? {})) {
    items[slug] = { ...items[slug], tw, cn };
  }
  return { ...mods, gems, ...(catalog ? { items, reviewedBaseNames: { patch: mods.patch, names: catalog.baseNames } } : {}),
    classes: Object.fromEntries(Object.entries(mods.classes).map(([slug, pools]) => [slug,
    Object.fromEntries(Object.entries(pools).map(([pool, records]) => [pool, records.map(record => {
      const translations = reviewed.affixes[affixLinkKey(pool, record)]?.translations;
      const template = templateTranslations[record.en]?.translations;
      const fallback = template ? Object.fromEntries(['cn', 'tw'].filter(lang => !record[lang] && template[lang])
        .map(lang => [lang, template[lang]])) : null;
      return fallback || translations ? { ...record, ...fallback, ...translations } : record;
    })])),
  ])) };
}

const reviewedIdentityCache = new WeakMap();
export function reviewedSourceChanged(reviewed, pool, record) {
  if (!reviewed || !record.h) return false;
  const key = affixLinkKey(pool, record);
  let identities = reviewedIdentityCache.get(reviewed);
  if (!identities) {
    identities = new Map();
    for (const [reviewedKey, entry] of Object.entries(reviewed.affixes)) identities.set(JSON.stringify([entry.pool, entry.source.h]), reviewedKey);
    reviewedIdentityCache.set(reviewed, identities);
  }
  const previous = identities.get(JSON.stringify([pool, record.h]));
  return previous != null && !reviewed.affixes[key];
}

export async function buildTradeAffixLinks({ modsBytes, marketBytes, reviewedBytes, engineDir, baseRoot = MODULE_ROOT, dataDir = baseRoot, treeBytesByVersion }) {
  const mods = JSON.parse(gunzipSync(modsBytes));
  const market = JSON.parse(gunzipSync(marketBytes));
  const reviewed = decodeReviewedMappings(reviewedBytes);
  const engine = await readEngineFiles(engineDir);
  const engineAffixes = parseEngineAffixes(engine.files);
  if (!engineAffixes.size) throw new Error('PoB2 数据没有可识别的交易哈希，请检查引擎版本。');
  const marketByHash = new Map();
  for (const stat of market.stats ?? []) {
    const hash = stat.id?.match(/\.stat_(\d+)(?:\|.+)?$/)?.[1];
    if (!hash) continue;
    const bucket = marketByHash.get(hash) ?? [];
    bucket.push(stat);
    marketByHash.set(hash, bucket);
  }
  if (!marketByHash.size || !Object.keys(mods.classes ?? {}).length) throw new Error('市集词条或编年史词库数据为空。');

  const links = {};
  const aliases = new Map();
  const coverage = { total: 0, linked: 0, ambiguous: 0, missing: 0, localizedById: 0 };
  for (const pools of Object.values(mods.classes)) for (const [pool, rows] of Object.entries(pools)) {
    const domain = sourceDomain[pool];
    if (!domain || !Array.isArray(rows)) continue;
    const legacyCounts = new Map();
    const legacyKey = row => JSON.stringify([row.g, row.l, row.f]);
    for (const row of rows) legacyCounts.set(legacyKey(row), (legacyCounts.get(legacyKey(row)) ?? 0) + 1);
    for (const record of rows) {
      if (!record.en || !record.f?.[0]) continue;
      coverage.total++;
      const key = affixLinkKey(pool, record);
      if (reviewedSourceChanged(reviewed, pool, record)) { coverage.missing++; continue; }
      const signature = affixSignature(record.g, record.l, record.f[0], record.en);
      const candidates = engineAffixes.get(signature) ?? [];
      const matched = candidates.map(candidate => ({ candidate, parts: mapAffixParts(record, candidate, domain, marketByHash) })).filter(row => row.parts);
      const decision = reviewed?.affixes[key];
      if (decision?.link === null || (!decision && !matched.length)) { coverage.missing++; continue; }
      if (!decision && new Set(matched.map(row => JSON.stringify(row.parts))).size !== 1) { coverage.ambiguous++; continue; }
      const parts = decision ? decision.link.parts : matched[0].parts;
      links[key] = decision ? decision.link : { domain, modIds: [...new Set(matched.map(row => row.candidate.id))].sort(), parts };
      coverage.linked++;
      if (record.localeMatch?.tw === 'id' || record.localeMatch?.cn === 'id') coverage.localizedById++;

      for (const lang of ['tw', 'cn']) {
        const trusted = record.localeMatch?.[lang] || (!record.localeMatch && !record.h && legacyCounts.get(legacyKey(record)) === 1);
        if (!trusted) continue;
        const split = String(record[lang] ?? '').split('\n');
        for (const part of parts) {
          const name = record[`${lang}Name`];
          const text = parts.length === 1 ? record[lang]
            : (split.length === record.en.split('\n').length ? split.slice(part.start, part.start + part.count).join(' ') : null);
          const set = aliases.get(part.id) ?? new Set();
          for (const value of [name, aliasText(text)]) if (value) set.add(value);
          if (set.size) aliases.set(part.id, set);
        }
      }
    }
  }
  if (!coverage.linked) throw new Error('当前三份数据没有可核验的关联，保留上一版映射。');

  const gemResult = buildGemLinks({ engineDir, mods, market, reviewed });
  const passiveTrees = {};
  for (const treeVersion of PASSIVE_TREE_VERSIONS) {
    const treeBytes = treeBytesByVersion?.[treeVersion];
    if (treeBytesByVersion && !treeBytes) throw new Error(`缺少天赋树 ${treeVersion} 数据。`);
    const result = buildPassiveLinks({ baseRoot, dataDir, treeVersion, treeBytes, mods, market, reviewed });
    if (!result.treeSha256) throw new Error(`天赋树 ${treeVersion} 为空或损坏。`);
    passiveTrees[treeVersion] = result;
  }
  const { '0_5': passiveResult, ...additionalTrees } = passiveTrees;
  coverage.gems = gemResult.coverage;
  coverage.passives = passiveResult.coverage;

  const payload = {
    schema: LINK_SCHEMA, createdAt: new Date().toISOString(), coverage, links,
    ...(Object.keys(gemResult.gems).length ? { gems: gemResult.gems } : {}),
    ...(Object.keys(passiveResult.passives).length ? { passives: passiveResult.passives } : {}),
    passiveTrees: additionalTrees,
    sources: {
      engine: { sha256: engine.sha256 },
      mods: { sha256: hashData(modsBytes), patch: mods.patch ?? null, updatedAt: mods.updatedAt ?? null },
      market: { sha256: hashData(marketBytes), version: market.mappingVersion ?? null, updatedAt: market.updatedAt ?? null, source: market.source ?? null },
      ...(reviewed ? { reviewed: { sha256: hashData(reviewedBytes), revision: reviewed.revision } } : {}),
      ...(passiveResult.treeSha256 ? { tree: { sha256: passiveResult.treeSha256 } } : {}),
    },
    aliases: Object.fromEntries([...aliases].map(([id, values]) => [id, [...values].sort()])),
  };
  return { payload, bytes: gzipSync(JSON.stringify(payload)) };
}

function readData(baseRoot, dataDir, name) {
  for (const [path, source] of l10nFileCandidates(baseRoot, dataDir, name)) {
    if (!existsSync(path)) continue;
    try {
      const bytes = readFileSync(path);
      const payload = name === REVIEWED_MAPPINGS_FILE ? decodeReviewedMappings(bytes) : JSON.parse(gunzipSync(bytes));
      if (name === MODS_FILE && !Object.keys(payload.classes ?? {}).length) continue;
      if (name === TRADE_MAPPING_FILE && !Array.isArray(payload.stats)) continue;
      if (name === TRADE_LINKS_FILE && !validateTradeAffixLinks(payload)) continue;
      return { bytes, payload, source, sha256: hashData(bytes) };
    } catch { /* Use the next valid package. */ }
  }
  return null;
}

export function validateTradeAffixLinks(payload) {
  const baseValid = payload?.schema === LINK_SCHEMA && typeof payload.coverage?.linked === 'number'
    && ['engine', 'mods', 'market'].every(source => /^[0-9a-f]{64}$/.test(payload.sources?.[source]?.sha256))
    && payload.links && Object.entries(payload.links).every(([key, link]) => /^[0-9a-f]{32}$/.test(key)
      && typeof link.domain === 'string' && Array.isArray(link.parts) && link.parts.length
      && link.parts.every(part => typeof part.id === 'string' && Number.isSafeInteger(part.start) && part.start >= 0
        && Number.isSafeInteger(part.count) && part.count > 0 && Array.isArray(part.ranges)
        && part.ranges.every(range => Array.isArray(range) && range.length === 2 && range.every(Number.isFinite))))
    && payload.aliases && Object.values(payload.aliases).every(value => Array.isArray(value) && value.every(alias => typeof alias === 'string'));
  if (!baseValid) return false;
  if (payload.sources.treeVersion != null && !PASSIVE_TREE_VERSIONS.includes(payload.sources.treeVersion)) return false;
  if (payload.sources?.reviewed != null && (!/^[0-9a-f]{64}$/.test(payload.sources.reviewed.sha256)
    || !Number.isSafeInteger(payload.sources.reviewed.revision) || payload.sources.reviewed.revision < 1)) return false;
  if (payload.sources?.tree != null) {
    if (!/^[0-9a-f]{64}$/.test(payload.sources.tree?.sha256)) return false;
  }
  if (payload.gems != null) {
    if (typeof payload.gems !== 'object' || Array.isArray(payload.gems)) return false;
    for (const entry of Object.values(payload.gems)) {
      if (!entry || typeof entry !== 'object' || typeof entry.name !== 'string' || typeof entry.tradeCategory !== 'string') return false;
      if (entry.poe2dbSlug != null && typeof entry.poe2dbSlug !== 'string') return false;
      if (entry.tradeOptionIds != null && (!Array.isArray(entry.tradeOptionIds) || !entry.tradeOptionIds.every(v => typeof v === 'string'))) return false;
    }
  }
  if (payload.passiveTrees != null && (typeof payload.passiveTrees !== 'object' || Array.isArray(payload.passiveTrees))) return false;
  for (const [version, index] of Object.entries(payload.passiveTrees ?? {})) {
    if (!PASSIVE_TREE_VERSIONS.includes(version) || version === (payload.sources.treeVersion ?? '0_5')
      || !/^[0-9a-f]{64}$/.test(index?.treeSha256) || !index.passives) return false;
  }
  for (const { passives } of Object.values(passiveTreeIndexes(payload))) {
    if (typeof passives !== 'object' || Array.isArray(passives)) return false;
    for (const [idStr, entry] of Object.entries(passives)) {
      if (!/^\d+$/.test(idStr) || !entry || typeof entry !== 'object' || !Number.isSafeInteger(entry.id)) return false;
      if (entry.poe2dbSlug != null && typeof entry.poe2dbSlug !== 'string') return false;
      if (entry.tradeOptionIds != null && (!Array.isArray(entry.tradeOptionIds) || !entry.tradeOptionIds.every(v => typeof v === 'string'))) return false;
    }
  }
  return true;
}

function applyTreeCompatibility(payload, { baseRoot, dataDir, treeVersion }) {
  const version = treeVersion ?? '0_5';
  const index = PASSIVE_TREE_VERSIONS.includes(version) && passiveTreeIndexes(payload)[version];
  const compatible = Boolean(index?.treeSha256 && inspectTreeData({ baseRoot, dataDir, version })?.sha256 === index.treeSha256);
  const { passiveTrees, ...selected } = payload;
  return {
    ...selected, passivesCompatible: compatible, passives: compatible ? index.passives : {},
    sources: { ...payload.sources, treeVersion: version, tree: index?.treeSha256 ? { sha256: index.treeSha256 } : null },
    coverage: { ...payload.coverage, passives: compatible ? index.coverage : null },
  };
}

export function getVerifiedFourDomainLinks({ baseRoot = MODULE_ROOT, dataDir = baseRoot, treeVersion = null } = {}) {
  const verified = readData(baseRoot, dataDir, TRADE_LINKS_FILE);
  if (!verified?.payload) return null;
  const reviewed = verified.payload.sources.reviewed && readData(baseRoot, dataDir, REVIEWED_MAPPINGS_FILE);
  if (verified.payload.sources.reviewed && reviewed?.sha256 !== verified.payload.sources.reviewed.sha256) return null;
  const mods = readData(baseRoot, dataDir, MODS_FILE);
  if (!mods || mods.sha256 !== verified.payload.sources?.mods?.sha256) return null;
  const market = readData(baseRoot, dataDir, TRADE_MAPPING_FILE);
  if (!market || market.sha256 !== verified.payload.sources?.market?.sha256) return null;
  const result = applyTreeCompatibility(verified.payload, { baseRoot, dataDir, treeVersion });
  if (result.passivesCompatible && result.sources.treeVersion === '0_5') result.reviewedPassives = reviewed?.payload?.passives;
  return result;
}

export function readTradeAffixInputs({ baseRoot, dataDir = baseRoot } = {}) {
  const trees = inspectPassiveTrees({ baseRoot, dataDir });
  return {
    mods: readData(baseRoot, dataDir, MODS_FILE),
    market: readData(baseRoot, dataDir, TRADE_MAPPING_FILE),
    links: readData(baseRoot, dataDir, TRADE_LINKS_FILE),
    reviewed: readData(baseRoot, dataDir, REVIEWED_MAPPINGS_FILE),
    tree: trees['0_5'], trees,
  };
}

export function getVerifiedTradeAffixLinks(ctx, marketSha256) {
  const baseRoot = ctx.baseRoot;
  const dataDir = ctx.dataDir ?? ctx.baseRoot;
  const verified = readData(baseRoot, dataDir, TRADE_LINKS_FILE);
  if (!verified || verified.payload.sources.market.sha256 !== marketSha256) return null;
  if (verified.payload.sources.reviewed && readData(baseRoot, dataDir, REVIEWED_MAPPINGS_FILE)?.sha256 !== verified.payload.sources.reviewed.sha256) return null;
  const mods = readData(baseRoot, dataDir, MODS_FILE);
  if (!mods || mods.sha256 !== verified.payload.sources.mods.sha256) return null;
  return applyTreeCompatibility(verified.payload, { baseRoot, dataDir, treeVersion: ctx.treeVersion });
}
