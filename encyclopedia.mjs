import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { activeAssetsDir } from './assets-store.mjs';
import { l10nFileCandidates, MODS_FILE, TRADE_LINKS_FILE } from './l10n-store.mjs';
import { translateGemName, translatePassiveNode, translateSupportStat } from './l10n.mjs';
import { getPassiveCatalog } from './tree.mjs';
import { parseEngineGems } from './trade-affix-links.mjs';
import { foldSearchText } from './search-fold.mjs';

let cached;

function dataFile(ctx, file) {
  return l10nFileCandidates(ctx.baseRoot, ctx.dataDir, file).map(([path]) => path).find(existsSync);
}

function readGzip(file) {
  return file ? JSON.parse(gunzipSync(readFileSync(file))) : {};
}

function fileStamp(file) {
  if (!file) return null;
  try { const stat = statSync(file); return [file, stat.mtimeMs, stat.size]; }
  catch { return [file, null]; }
}

async function buildCatalog(ctx, version, modsFile, linksFile) {
  const passive = await getPassiveCatalog(version, ctx);
  const mods = readGzip(modsFile);
  const links = readGzip(linksFile);
  const classes = passive.classes.map(entry => ({ ...entry,
    names: translatePassiveNode(ctx.engineDir, ctx.installRoot, entry.name, [], { rootDir: ctx.baseRoot, dataDir: ctx.dataDir }).names,
    ascendancies: entry.ascendancies.map(asc => ({ ...asc,
      names: translatePassiveNode(ctx.engineDir, ctx.installRoot, asc.name, [], { rootDir: ctx.baseRoot, dataDir: ctx.dataDir }).names })),
  }));
  const entries = passive.nodes.map((node, index) => ({
    id: `passive:${node.id}:${index}`, nodeId: node.id, type: 'passive', names: node.names,
    statsByLang: node.statsByLang, dbUrls: node.dbUrls,
    classes: node.classes, ascendancy: node.ascendancy ? node.ascendancyName : null,
    kind: node.ascendancy ? '升华天赋' : node.isKeystone ? '核心天赋' : node.isNotable ? '显著天赋' : '小天赋',
    requirements: node.unlockConstraint?.nodes ?? [],
  }));
  const gems = new Map(Object.entries(links.gems ?? {}).map(([id, gem]) => [gem.name, { ...gem, id }]));
  for (const gem of parseEngineGems(ctx.engineDir)) {
    if (!/\[DNT|UNUSED/i.test(gem.name)) gems.set(gem.name, { ...gems.get(gem.name), ...gem, id: gem.gemId });
  }
  for (const gem of gems.values()) {
    const translated = translateGemName(ctx.baseRoot, ctx.engineDir, ctx.installRoot, gem.name, null, null, ctx.dataDir,
      { verifiedSlug: gem.poe2dbSlug || mods.gems?.[gem.name]?.s });
    entries.push({ id: `gem:${gem.id}`, gemId: gem.id, variantId: gem.variantId,
      type: gem.tradeCategory === 'gem.supportgem' ? 'support' : 'skill', names: translated.names,
      dbUrls: translated.dbUrls, kind: gem.tradeCategory === 'gem.supportgem' ? '辅助宝石' : '技能宝石' });
  }
  for (const entry of entries) entry.searchNames = Object.values(entry.names).map(foldSearchText);
  return { version, patch: mods.patch, updatedAt: mods.updatedAt, classes, entries,
    byId: new Map(entries.map(entry => [entry.id, entry])) };
}

async function catalog(ctx, version) {
  const modsFile = dataFile(ctx, MODS_FILE);
  const linksFile = dataFile(ctx, TRADE_LINKS_FILE);
  const gemsFile = join(ctx.engineDir ?? '', 'PoE2', 'Data', 'Gems.lua');
  const localeFiles = ['zh-rCN', 'zh-rTW'].flatMap(lang => ['passives.json', 'stats.json', 'gems.json', 'stats_by_id.json']
    .map(file => fileStamp(join(ctx.engineDir ?? '', 'Data', 'poe2', lang, file))));
  const key = JSON.stringify([ctx.baseRoot, ctx.dataDir, ctx.engineDir, ctx.installRoot, version,
    fileStamp(modsFile), fileStamp(linksFile), fileStamp(gemsFile), localeFiles,
    fileStamp(join(ctx.baseRoot, 'assets', 'tree', version, 'data.json.gz')),
    ctx.dataDir && fileStamp(join(activeAssetsDir(ctx.dataDir), 'tree', version, 'data.json.gz'))]);
  if (cached?.key !== key) {
    const promise = buildCatalog(ctx, version, modsFile, linksFile);
    cached = { key, promise };
    promise.catch(() => { if (cached?.promise === promise) cached = null; });
  }
  return cached.promise;
}

function summary(entry) {
  const { searchNames, ...publicEntry } = entry;
  return publicEntry;
}

export async function searchEncyclopedia(ctx, { query = '', type = 'passive', classId = '', ascendancy = '', version = '1_0', offset = 0, limit = 50 } = {}) {
  if (!['passive', 'skill', 'support'].includes(type)) throw new Error('查询类型无效。');
  const data = await catalog(ctx, version);
  const terms = foldSearchText(query).split(' ').filter(Boolean);
  const filtered = data.entries.filter(entry => entry.type === type
    && (type !== 'passive' || classId === '' || entry.classes.includes(Number(classId)))
    && (type !== 'passive' || !ascendancy || !entry.ascendancy || entry.ascendancy === ascendancy)
    && terms.every(term => entry.searchNames.some(name => name.includes(term))));
  const exact = foldSearchText(query);
  filtered.sort((a, b) => Number(b.searchNames.includes(exact)) - Number(a.searchNames.includes(exact))
    || a.names.en.localeCompare(b.names.en) || a.id.localeCompare(b.id));
  const start = Math.max(0, Math.trunc(Number(offset)) || 0);
  const size = Math.min(100, Math.max(1, Math.trunc(Number(limit)) || 50));
  return { version, patch: data.patch, updatedAt: data.updatedAt, classes: data.classes,
    count: filtered.length, offset: start, limit: size, items: filtered.slice(start, start + size).map(summary) };
}

export async function encyclopediaEntry(ctx, id, { version = '1_0', cli } = {}) {
  const data = await catalog(ctx, version);
  const entry = data.byId.get(id);
  if (!entry) throw new Error('此条目已更新，请重新搜索。');
  if (entry.type === 'passive') return summary(entry);
  const result = await cli(['data', 'gem', entry.names.en, '--limit', '100', '--fields', 'items']);
  const gem = result.items?.find(item => item.gemId === entry.gemId)
    ?? result.items?.find(item => item.variantId && item.variantId === entry.variantId)
    ?? result.items?.find(item => item.name === entry.names.en);
  if (!gem) return { ...summary(entry), detailMessage: '当前工具尚未提供此宝石详情，可打开编年史查看。' };
  return { ...summary(entry), description: gem.description,
    statsByLang: Object.fromEntries(['cn', 'tw', 'en'].map(lang => [lang, (gem.stats ?? []).flatMap(line =>
      String(lang === 'en' ? line : translateSupportStat(ctx.engineDir, ctx.installRoot, line)?.textByLang?.[lang] || line)
        .split(/\\n|\r?\n/).filter(Boolean))])),
    maxLevel: gem.naturalMaxLevel, manaCost: gem.manaCost, castTime: gem.castTime,
    qualityStats: gem.qualityStats ?? [] };
}
