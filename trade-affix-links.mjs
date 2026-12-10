import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { l10nFileCandidates, MODS_FILE, TRADE_LINKS_FILE, TRADE_MAPPING_FILE } from './l10n-store.mjs';

const LINK_SCHEMA = 1;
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
  const localeFiles = ['zh-rTW', 'zh-rCN'].flatMap(lang => ['items.json', 'uniques.json']
    .map(file => join(engineDir, 'Data', 'poe2', lang, file))).filter(existsSync);
  const paths = [...names.map(name => join(dir, name)), ...[...catalogs, ...localeFiles].sort()];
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

export async function buildTradeAffixLinks({ modsBytes, marketBytes, engineDir }) {
  const mods = JSON.parse(gunzipSync(modsBytes));
  const market = JSON.parse(gunzipSync(marketBytes));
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
      const signature = affixSignature(record.g, record.l, record.f[0], record.en);
      const candidates = engineAffixes.get(signature) ?? [];
      const matched = candidates.map(candidate => ({ candidate, parts: mapAffixParts(record, candidate, domain, marketByHash) })).filter(row => row.parts);
      if (!matched.length) { coverage.missing++; continue; }
      if (new Set(matched.map(row => JSON.stringify(row.parts))).size !== 1) { coverage.ambiguous++; continue; }
      const parts = matched[0].parts;
      links[key] = { domain, modIds: [...new Set(matched.map(row => row.candidate.id))].sort(), parts };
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
  const payload = {
    schema: LINK_SCHEMA, createdAt: new Date().toISOString(), coverage, links,
    sources: {
      engine: { sha256: engine.sha256 },
      mods: { sha256: hashData(modsBytes), patch: mods.patch ?? null, updatedAt: mods.updatedAt ?? null },
      market: { sha256: hashData(marketBytes), version: market.mappingVersion ?? null, updatedAt: market.updatedAt ?? null, source: market.source ?? null },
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
      const payload = JSON.parse(gunzipSync(bytes));
      if (name === MODS_FILE && !Object.keys(payload.classes ?? {}).length) continue;
      if (name === TRADE_MAPPING_FILE && !Array.isArray(payload.stats)) continue;
      if (name === TRADE_LINKS_FILE && !validateTradeAffixLinks(payload)) continue;
      return { bytes, payload, source, sha256: hashData(bytes) };
    } catch { /* Use the next valid package. */ }
  }
  return null;
}

export function validateTradeAffixLinks(payload) {
  return payload?.schema === LINK_SCHEMA && typeof payload.coverage?.linked === 'number'
    && ['engine', 'mods', 'market'].every(source => /^[0-9a-f]{64}$/.test(payload.sources?.[source]?.sha256))
    && payload.links && Object.entries(payload.links).every(([key, link]) => /^[0-9a-f]{32}$/.test(key)
      && typeof link.domain === 'string' && Array.isArray(link.parts) && link.parts.length
      && link.parts.every(part => typeof part.id === 'string' && Number.isSafeInteger(part.start) && part.start >= 0
        && Number.isSafeInteger(part.count) && part.count > 0 && Array.isArray(part.ranges)
        && part.ranges.every(range => Array.isArray(range) && range.length === 2 && range.every(Number.isFinite))))
    && payload.aliases && Object.values(payload.aliases).every(value => Array.isArray(value) && value.every(alias => typeof alias === 'string'));
}

export function readTradeAffixInputs({ baseRoot, dataDir = baseRoot } = {}) {
  return {
    mods: readData(baseRoot, dataDir, MODS_FILE),
    market: readData(baseRoot, dataDir, TRADE_MAPPING_FILE),
    links: readData(baseRoot, dataDir, TRADE_LINKS_FILE),
  };
}

export function getVerifiedTradeAffixLinks(ctx, marketSha256) {
  const verified = readData(ctx.baseRoot, ctx.dataDir ?? ctx.baseRoot, TRADE_LINKS_FILE);
  if (!verified || verified.payload.sources.market.sha256 !== marketSha256) return null;
  const mods = readData(ctx.baseRoot, ctx.dataDir ?? ctx.baseRoot, MODS_FILE);
  return mods?.sha256 === verified.payload.sources.mods.sha256 ? verified.payload : null;
}
