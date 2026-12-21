import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { auditL10nFiles, assertDataAudit, decodeDataFile } from '../data-audit.mjs';
import { affixLinkKey, applyReviewedTranslations, buildTradeAffixLinks, decodeReviewedMappings, hashData, inspectTradeEngine, passiveTreeIndexes, PASSIVE_TREE_VERSIONS } from '../trade-affix-links.mjs';
import { L10N_FILES, MODS_FILE, REVIEWED_MAPPINGS_FILE, TRADE_MAPPING_FILE, TRADE_LINKS_FILE } from '../l10n-store.mjs';
import { buildUniquesIndex } from './build-uniques-index.mjs';
import { buildBasesIndex } from './build-bases-index.mjs';
import { buildTradeDraftFromItem, compileTradeLink, evaluateTradeStats, reloadTradeMapping } from '../trade-search.mjs';
import { uniqueEffectCatalog } from '../unique-effects.mjs';
import { clearAffixCache } from '../mod-affixes.mjs';
import { validateAssetsPackage } from '../updater.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

function sameDerivedData(left, right) {
  const content = bytes => {
    const { createdAt, generatedAt, ...payload } = JSON.parse(gunzipSync(bytes));
    return JSON.stringify(payload);
  };
  return left && content(left) === content(right);
}

export async function readAuditFiles(directory) {
  const files = new Map();
  for (const name of L10N_FILES) if (existsSync(join(directory, name))) files.set(name, await readFile(join(directory, name)));
  return files;
}

// Exercise the same import -> affix-ID lookup -> official query pipeline as the UI, in an isolated generation.
export async function auditTradeRoundTrips(files, treeBytes) {
  const isolated = await mkdtemp(join(tmpdir(), 'poe2-data-audit-'));
  try {
    await mkdir(join(isolated, 'l10n'));
    for (const [file, bytes] of files) await writeFile(join(isolated, 'l10n', file), bytes);
    const trees = Buffer.isBuffer(treeBytes) ? { '0_5': treeBytes } : treeBytes;
    for (const version of PASSIVE_TREE_VERSIONS) {
      if (!trees?.[version]) continue;
      await mkdir(join(isolated, 'assets', 'tree', version), { recursive: true });
      await writeFile(join(isolated, 'assets', 'tree', version, 'data.json.gz'), trees[version]);
    }
    const ctx = { baseRoot: isolated, dataDir: isolated };
    const links = decodeDataFile(TRADE_LINKS_FILE, files.get(TRADE_LINKS_FILE));
    const mods = decodeDataFile(MODS_FILE, files.get(MODS_FILE));
    const market = decodeDataFile(TRADE_MAPPING_FILE, files.get(TRADE_MAPPING_FILE));
    const byId = new Map(market.stats.map(stat => [stat.id, stat]));
    const errors = [];
    let queries = 0;
    const effects = uniqueEffectCatalog(market.stats);
    for (const id of effects.unverified) {
      errors.push({ code: 'unique-option', location: id, message: '暗金选项新增、缺失或定义变动，请复核效果目录及官方 ID' });
    }
    for (const [id, effect] of effects.verified) {
      const spec = { realm: 'intl', league: 'Standard', isUnique: true, uniqueName: effect.owner.en, stats: [{ statId: id }] };
      const [row] = evaluateTradeStats(spec, ctx).stats;
      const compiled = compileTradeLink(spec, ctx);
      const [filter] = compiled.queryPayload?.query?.stats?.[0]?.filters ?? [];
      if (row.tierLadder?.uniqueEffect?.group.id !== effect.group.id || !compiled.ready || filter?.id !== id || filter.value) {
        errors.push({ code: 'unique-roundtrip', location: id, message: '暗金选项的所属物品、分组或官方检索条件不一致' });
      }
      queries++;
    }
    for (const id of new Set([...Object.values(links.links).flatMap(link => link.parts.map(part => part.id)),
      ...Object.values(links.gems ?? {}).flatMap(entry => entry.tradeOptionIds ?? []),
      ...Object.values(passiveTreeIndexes(links)).flatMap(tree => Object.values(tree.passives).flatMap(entry => entry.tradeOptionIds ?? []))])) {
      const stat = byId.get(id);
      if (!stat) continue; // Detailed ID error is emitted by the structural audit.
      const fixed = id.includes('|') && !stat.en.includes('#');
      const compiled = compileTradeLink({ realm: 'intl', league: 'Standard', stats: [{ statId: id, enabled: true, min: fixed ? null : 1 }] }, ctx);
      const filters = compiled.queryPayload?.query?.stats?.flatMap(group => group.filters) ?? [];
      if (!compiled.ready || filters.length !== 1 || filters[0].id !== id || (fixed && filters[0].value?.min != null)) {
        errors.push({ code: 'query-roundtrip', location: id, message: '官方检索编译未保留词条 ID 或固定选项' });
      }
      queries++;
    }
    let imports = 0;
    const tested = new Set();
    for (const [slug, pools] of Object.entries(mods.classes)) for (const [pool, rows] of Object.entries(pools)) for (const record of rows) {
      const key = affixLinkKey(pool, record);
      const link = links.links[key];
      if (!link || tested.has(key)) continue;
      tested.add(key);
      const lines = record.en.replace(/\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)/g, '$1').split(/\r?\n/);
      const affix = { affixLinkKey: key, affixType: link.domain === 'implicit' ? 'implicit' : record.g === 1 ? 'prefix' : 'suffix',
        tagKeys: pool === 'desecrated' ? ['desecrated'] : [], lines };
      const group = link.domain === 'implicit' ? 'implicits' : record.g === 1 ? 'prefixes' : 'suffixes';
      const draft = buildTradeDraftFromItem({ rarity: 'RARE', slug, affixes: { [group]: [affix] } }, { ctx, league: 'Standard' });
      if (draft.stats.length !== link.parts.length || draft.stats.some((row, index) => row.statId !== link.parts[index]?.id || row.matchMethod !== 'affix-id')) {
        errors.push({ code: 'import-roundtrip', location: `${slug}/${key}`, message: '导入物品后未保持已验证的词缀 ID 关联' });
      }
        for (const [i, part] of link.parts.entries()) {
          if (!part.negate) continue;
          const actual = draft.stats[i];
          if (actual?.min !== null || actual?.max !== part.ranges[0][1]) {
            errors.push({ code: 'import-signed', location: slug + '/' + key, message: '降低词条未转换为官方提高词条的负值上限' });
          }
        }
      imports++;
    }
    return { queries, imports, errors };
  } finally {
    reloadTradeMapping();
    clearAffixCache();
    await rm(isolated, { recursive: true, force: true });
  }
}

export async function auditDataDirectory(directory, { prepare = false, engineDir, treeDirectory = join(root, 'assets'), roundTrips = true, reportPath } = {}) {
  const assetsManifest = JSON.parse(await readFile(join(treeDirectory, 'assets-manifest.json')));
  await validateAssetsPackage(treeDirectory, assetsManifest);
  const files = await readAuditFiles(directory);
  const previousFiles = new Map(files);
  const reviewed = decodeReviewedMappings(files.get(REVIEWED_MAPPINGS_FILE));
  if (prepare && reviewed) {
    const mods = decodeDataFile(MODS_FILE, files.get(MODS_FILE));
    const translated = applyReviewedTranslations(mods, reviewed);
    if (JSON.stringify(mods) !== JSON.stringify(translated)) files.set(MODS_FILE, gzipSync(JSON.stringify(translated)));
  }
  const treeBytesByVersion = {};
  for (const version of PASSIVE_TREE_VERSIONS) {
    treeBytesByVersion[version] = await readFile(join(treeDirectory, 'tree', version, 'data.json.gz'));
  }
  let expected;
  if (engineDir) {
    const before = await inspectTradeEngine(engineDir);
    if (!before) throw new Error('指定的 PoB2 引擎不可用，无法验证发布关联。');
    // Tree and localization bytes must come from the package being checked.
    expected = await buildTradeAffixLinks({ modsBytes: files.get(MODS_FILE), marketBytes: files.get(TRADE_MAPPING_FILE), reviewedBytes: files.get(REVIEWED_MAPPINGS_FILE), engineDir, treeBytesByVersion });
    if (prepare) {
      const derived = new Map([
        [TRADE_LINKS_FILE, expected.bytes],
        ['uniques-index.json.gz', buildUniquesIndex({ engineDir, modsBytes: files.get(MODS_FILE), marketBytes: files.get(TRADE_MAPPING_FILE), reviewedBytes: files.get(REVIEWED_MAPPINGS_FILE) }).bytes],
        ['bases-index.json.gz', buildBasesIndex({ engineDir, modsBytes: files.get(MODS_FILE) }).bytes],
      ]);
      for (const [name, bytes] of derived) if (!sameDerivedData(files.get(name), bytes)) files.set(name, bytes);
    }
    if ((await inspectTradeEngine(engineDir))?.sha256 !== before.sha256) throw new Error('验收期间引擎数据发生变化，请稍后重试。');
  } else if (prepare) throw new Error('准备发布数据需要可用的 PoB2 引擎。');
  const report = auditL10nFiles(files, { treeBytesByVersion, previousFiles });
  if (expected && !prepare) {
    const actual = decodeDataFile(TRADE_LINKS_FILE, files.get(TRADE_LINKS_FILE));
    for (const key of ['links', 'aliases', 'gems', 'passives', 'passiveTrees', 'sources', 'coverage']) {
      if (JSON.stringify(actual[key]) !== JSON.stringify(expected.payload[key])) report.errors.push({ code: 'engine-rebuild', location: key, message: '发布关联与当前引擎重建结果不一致' });
    }
  }
  report.ok = report.errors.length === 0;
  if (report.ok && roundTrips) {
    report.roundTrips = await auditTradeRoundTrips(files, treeBytesByVersion);
    report.errors.push(...report.roundTrips.errors);
  }
  report.ok = report.errors.length === 0;
  if (reportPath) await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
  assertDataAudit(report);
  if (prepare) {
    const manifest = decodeDataFile('l10n-manifest.json', files.get('l10n-manifest.json'));
    const unchanged = [...files].filter(([name]) => name !== 'l10n-manifest.json').every(([name, bytes]) => {
      const metadata = name === MODS_FILE ? manifest : manifest.companions?.[name];
      return metadata?.sha256 === hashData(bytes);
    });
    delete manifest.signature;
    if (reviewed) manifest.dataRevision = reviewed.revision;
    manifest.size = files.get(MODS_FILE).length;
    manifest.sha256 = hashData(files.get(MODS_FILE));
    manifest.companions = {};
    for (const [name, bytes] of files) {
      if ([MODS_FILE, 'l10n-manifest.json'].includes(name)) continue;
      manifest.companions[name] = { size: bytes.length, sha256: hashData(bytes) };
      if (name === 'trade-rules.json') manifest.companions[name].version = decodeDataFile(name, bytes).rulesVersion;
    }
    manifest.audit = { schema: report.schema, checkedAt: unchanged && manifest.audit?.schema === report.schema ? manifest.audit.checkedAt : report.checkedAt, checked: report.checked, coverage: report.coverage,
      warnings: report.warnings.length, roundTrips: { queries: report.roundTrips?.queries, imports: report.roundTrips?.imports } };
    files.set('l10n-manifest.json', Buffer.from(JSON.stringify(manifest, null, 2) + '\n'));
    // Only replace derived files after the entire candidate has passed validation.
    for (const name of [MODS_FILE, TRADE_LINKS_FILE, 'uniques-index.json.gz', 'bases-index.json.gz', 'l10n-manifest.json']) {
      if (!previousFiles.get(name)?.equals(files.get(name))) await writeFile(join(directory, name), files.get(name));
    }
  }
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = name => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1]; };
  const prepare = process.argv.includes('--prepare');
  const directory = resolve(arg('--directory') || join(root, 'l10n'));
  const engineDir = prepare || process.argv.includes('--verify-engine')
    ? process.env.POB2_ENGINE_DIR || join(process.env.POB2_INSTALL_ROOT || resolve(root, '..', 'pob4agents2'), 'runtime', 'engine') : null;
  try {
    const report = await auditDataDirectory(directory, { prepare, engineDir, treeDirectory: arg('--assets') || join(root, 'assets'), reportPath: arg('--report') });
    console.log(`数据匹配验收通过，关联 ${report.coverage.linked}/${report.coverage.total}，检索回归 ${report.roundTrips.queries}，导入回归 ${report.roundTrips.imports}，提示 ${report.warnings.length} 项。`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
