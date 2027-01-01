import { randomBytes } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createServer } from 'node:http';
import { execFile, spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { access, mkdir, mkdtemp, readFile, realpath, rename, rmdir, stat, unlink, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { inspectPobHints, locatePob, windowsPobHints } from './pob-discovery.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { getIcon } from './art.mjs';
import { cleanDesktopDownloads, inspectDesktop } from './desktop-update.mjs';
import { createCraftWorkspace } from './craft-planner.mjs';
import { readCraftPriceSnapshot, refreshCraftPriceSnapshot } from './craft-prices.mjs';
import { CRAFT_OPERATIONS } from './craft-rules.mjs';
import { activeAssetsDir } from './assets-store.mjs';
import { dispatchWithAdapter, getAdapter, probeAllAdapters } from './agents/registry.mjs';
import { buildAnalysisBundle, hydrateSnapshotTradeIds, normalizeBuildSnapshot } from './analysis-snapshot.mjs';
import { createAnalysisWorkspace, getAnalysisWorkspace, listAnalysisWorkspaces, saveWorkspaceResult, updateWorkspaceManifest } from './analysis-workspace.mjs';
import { bindHistorySource, deleteHistoryEntry, fingerprintEquippedItems, getHistorySnapshot, listHistory, markHistoryActive, recordBuild, refreshHistoryBuild, updateHistoryEntry } from './build-history.mjs';
import { clearAffixCache, enrichItemAffixes, getL10nStatus, updateL10nSlug } from './mod-affixes.mjs';
import { hasBondedModifiers } from './item-effects.mjs';
import { buildWeaponSetModifierLedgers, resolveCoreStatsWeaponSet } from './modifier-ledger.mjs';
import { detectSystemProxy, smartFetch } from './net-fetch.mjs';
import { getSkillSources } from './skill-sources.mjs';
import { getStatSources } from './stat-sources.mjs';
import { getTree, reloadTreeData, treeAtlases } from './tree.mjs';
import { encyclopediaEntry, searchEncyclopedia } from './encyclopedia.mjs';
import { buildTradeDraftFromGem, buildTradeDraftFromItem, buildTradeDraftFromPassive, compileTradeBatch, compileTradeLink, evaluateTradeStats, getSnapshotHydrationContext, getTradeMeta, getTradeRulesSnapshot, getTradeUniqueTemplate, pickDefaultLeague, queryTradeBases, refreshLiveLeaguesIfStale, reloadTradeMapping, searchTradeGems, searchTradeStats, searchTradeUniques } from './trade-search.mjs';
import { deleteTradeWishlistEntries, importTradeWishlistBatch, listTradeWishlist, refreshTradeWishlistAll, updateTradeWishlistEntry, upsertTradeWishlistItem } from './trade-wishlist.mjs';
import { buildUpgradeCatalog, buildUpgradeProblem, listPlannerMetrics, validateUpgradePlan, UpgradeProblemInputError } from './upgrade-planner.mjs';
import { buildRealPositionCatalog, summarizePositionPotentials } from './upgrade-catalog-builder.mjs';
import { revalidatePlanThresholds } from './upgrade-solver.mjs';
import { solveUpgradesInWorker, solveWithRealCatalogInWorker } from './upgrade-solver-worker.mjs';
import { buildTradeBatchForPlan, buildTradeDraftForPlanPosition } from './upgrade-trade-bridge.mjs';
import { checkAllUpdates, getLocalPackageVersions, getTradeDataStatus, getUpdateJob, listUpdateJobs, startUpdateJob } from './updater.mjs';
import { checkPobVersions, readPobVersions } from './pob-versions.mjs';
import { createPobUpdater } from './pob-updater.mjs';
import { isPoeNinjaUrl, poeNinjaCharacter } from './dist/poe-ninja-character.js';
import { fetchPoeNinjaCharacterCode } from './poe-ninja.mjs';
import { assessCampaignRewards, campaignConfigHints, validCampaignCheck } from './dist/campaign-rewards.js';
import { cmpSemver } from './semver.mjs';
import { createGameItemHistory } from './game-item-history.mjs';
import { diagnoseGate, simulateEquipment } from './equipment-simulation.mjs';
import { gameItemMappingVersion, parseGameItemClipboard } from './game-item-import.mjs';
import { createCreditsStore } from './credits.mjs';
import { createTradeMarket } from './trade-market.mjs';
import { createOverlayQuotes } from './trade-overlay.mjs';
import { tradeListingLabels } from './trade-search.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const dataRoot = process.env.POE2_WEB_DATA_DIR?.trim() ? resolve(process.env.POE2_WEB_DATA_DIR.trim()) : root;
const baseRoot = process.env.POE2_BASE_ROOT?.trim() ? resolve(process.env.POE2_BASE_ROOT.trim()) : root;
const overlayRoot = join(dataRoot, '.app-update');
const overlayEntry = join(overlayRoot, 'server.mjs');
const runningFromOverlay = resolve(root) === resolve(overlayRoot);

function readVerFrom(dir) {
  try {
    const p = join(dir, 'app-manifest.json');
    if (!existsSync(p)) return null;
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

let delegatedToOverlay = false;
if (!runningFromOverlay && process.env.POE2_SKIP_APP_OVERLAY !== '1' && existsSync(overlayEntry)) {
  const overlayMan = readVerFrom(overlayRoot);
  const bundledMan = readVerFrom(root);
  const overlayComparison = cmpSemver(overlayMan?.version, bundledMan?.version);
  const overlayIsEligible = !bundledMan?.version || !overlayMan?.version
    || (Number.isFinite(overlayComparison) && overlayComparison >= 0);
  if (overlayIsEligible) {
    process.env.POE2_BASE_ROOT = baseRoot;
    try {
      await import(pathToFileURL(overlayEntry).href);
      delegatedToOverlay = true;
    } catch (err) {
      console.error('[app-overlay] 加载热更新本体失败，已回退到内置版本:', err?.message || err);
    }
  }
}

const isDesktopHost = Boolean(
  process.env.POE2_DESKTOP_HOST === '1'
  || (process.env.POE2_WEB_DATA_DIR?.trim() && process.env.POE2_SHUTDOWN_TOKEN?.trim()),
);
const bundledPobDir = join(baseRoot, '..', 'offline-pob2');
const defaultRuntime = process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'pob4agents2') : join(homedir(), '.pob4agents2');
const launcherSettingsFile = join(dataRoot, 'launcher.json');
let discovery;
function discoverInstallations(refresh = false) {
  if (!discovery || refresh) {
    discovery = windowsPobHints().then(hints => inspectPobHints({ baseRoot, defaultRuntime, hints }))
      .catch(() => ({ standalone: [], tools: [] }));
  }
  return discovery;
}

function readLauncherSettingsSync() {
  try {
    if (!existsSync(launcherSettingsFile)) return {};
    const parsed = JSON.parse(readFileSync(launcherSettingsFile, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function saveLauncherPobDir(dirOrNull) {
  const current = readLauncherSettingsSync();
  const next = { ...current, pob4agents2Dir: dirOrNull || null };
  await mkdir(dataRoot, { recursive: true });
  const pending = launcherSettingsFile + '.tmp';
  await writeFile(pending, JSON.stringify(next, null, 2) + '\n', 'utf8');
  await rename(pending, launcherSettingsFile);
}

let configuredRoot = '';
let exe = '';
let exeDir = '';
let installRoot = '';
let runtimeHint;

function refreshPobPaths(overrideDir) {
  const persisted = readLauncherSettingsSync()?.pob4agents2Dir;
  configuredRoot = overrideDir !== undefined
    ? String(overrideDir ?? '').trim()
    : (process.env.POB4AGENTS2_DIR?.trim() || String(persisted ?? '').trim());
  ({ exe, exeDir, installRoot, runtimeHint } = locatePob({ baseRoot, defaultRuntime, configuredRoot }));
}

refreshPobPaths();

const port = Number(process.env.POB_GUIDE_PORT || 4387);
const origin = 'http://127.0.0.1:' + port;
const stateFile = join(dataRoot, '.server-state-' + port + '.json');
const shutdownToken = process.env.POE2_SHUTDOWN_TOKEN?.trim() || randomBytes(16).toString('hex');
const nativeCaptureEnabled = isDesktopHost && process.env.POE2_NATIVE_CAPTURE === '1';
const itemHotkeyEnabled = nativeCaptureEnabled && process.env.POE2_ITEM_HOTKEY === 'Ctrl+Alt+F9';
const itemHotkeyFile = join(dataRoot, '.game-item-hotkey');
const validItemKey = /^(?:off|(?:Ctrl\+)?(?:Alt\+)?F(?:[1-9]|10|11)|(?:Ctrl\+(?:Alt\+)?|Alt\+)[A-BD-Z0-9])$/;
async function itemCaptureStatus() {
  if (!itemHotkeyEnabled) return { nativeCapture: nativeCaptureEnabled };
  const value = await readFile(itemHotkeyFile, 'utf8').catch(error => error.code === 'ENOENT' ? 'Ctrl+Alt+F9' : 'off');
  return { nativeCapture: true, hotkey: validItemKey.test(value) ? value : 'off' };
}
const desktopHost = isDesktopHost && !delegatedToOverlay ? inspectDesktop(baseRoot) : Promise.resolve(null);
desktopHost.then(desktop => {
  if (desktop?.mode === 'installed') {
    setTimeout(() => cleanDesktopDownloads(dataRoot, desktop.version).catch(() => {}), 15_000).unref();
  }
});
const gameItemHistory = createGameItemHistory({
  filePath: join(dataRoot, '.game-item-history.json'),
  mappingVersion: () => gameItemMappingVersion({ baseRoot, dataDir: dataRoot }),
  reparse: (text, source) => parseGameItemClipboard(text, { baseRoot, dataDir: dataRoot, installRoot, engineDir: enginePaths(null).engineDir, manual: source === 'manual' }),
});
const quoteMarket = createTradeMarket();
const overlayQuotes = createOverlayQuotes();
const creditsStore = createCreditsStore({
  baseRoot: root,
  dataDir: dataRoot,
  fetchRemote: smartFetch,
});
const serverStamp = ['server.mjs', 'dist/trade-equipment.js', 'pob-rolls.mjs', 'semver.mjs', 'build-history.mjs', 'mod-affixes.mjs', 'item-effects.mjs', 'modifier-ledger.mjs', 'upgrade-planner.mjs', 'upgrade-catalog-builder.mjs', 'upgrade-solver.mjs', 'upgrade-solver-worker.mjs', 'upgrade-trade-bridge.mjs', 'l10n.mjs', 'l10n-store.mjs', 'art.mjs', 'net-fetch.mjs', 'update-sources.mjs', 'updater.mjs', 'pob-versions.mjs', 'pob-updater.mjs', 'trade-rules.mjs', 'trade-affix-links.mjs', 'trade-wishlist.mjs', 'trade-search.mjs', 'stat-sources.mjs', 'skill-sources.mjs', 'tree.mjs', 'encyclopedia.mjs', 'search-fold.mjs', 'analysis-snapshot.mjs', 'analysis-workspace.mjs', 'craft-planner.mjs', 'craft-prices.mjs', 'craft-simulation.mjs', 'craft-catalog.mjs', 'craft-rules.mjs', 'craft-item.mjs', 'craft-probability.mjs', 'craft-effects.mjs', 'craft-scope.mjs', 'scripts/craft-relations.json', 'scripts/craft-price-currency-map.json', 'craft-groups.mjs', 'craft-intent.mjs', 'scripts/craft-evidence.json', 'scripts/craft-normal-groups.json.gz']
  .concat('pob-discovery.mjs', 'trade-market.mjs', 'dist/trade-market.js', 'dist/trade-listings.zip', 'craft-validation.mjs', 'craft-execution.mjs', 'encyclopedia-effects.mjs', 'unique-effects.mjs', 'unique-l10n.mjs', 'dist/craft-motion.css',
    'scripts/encyclopedia-effects.json.gz', 'scripts/unique-passive-options.json', 'dist/campaign-rewards.js',
    'game-item-import.mjs', 'game-item-history.mjs', 'dist/game-item-history.js', 'desktop-update.mjs',
    'equipment-simulation.mjs', 'dist/equipment-context.js', 'dist/equipment-card-model.js', 'dist/equipment-compare.js', 'dist/equipment-workbench.js', 'dist/equipment-diff-panel.js', 'dist/pob-details.js',
    'credits.mjs', 'dist/credits-panel.js', 'term-help.mjs', 'dist/term-popover.js', 'trade-overlay.mjs')
  .map(name => { try { return Math.floor(statSync(join(root, name)).mtimeMs); } catch { return 0; } })
  .join('-');
const run = promisify(execFile);
const viewSlot = 'guide';
const referenceSlot = 'guide-reference';
const analysisCurrentSlot = 'guide-analysis-current';
const analysisReferenceSlot = 'guide-analysis-ref';
const supportedHosts = new Set(['poe.ninja', 'www.poe.ninja', 'pobb.in', 'poe2db.tw', 'maxroll.gg', 'solvedexile.com', 'www.wegame.com.cn', 'wegame.com.cn']);

const staticFiles = new Map([
  ['/', ['dist', 'index.html', 'text/html; charset=utf-8']],
  ['/theme.css', ['dist', 'theme.css', 'text/css; charset=utf-8']],
  ['/theme.js', ['dist', 'theme.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['dist', 'styles.css', 'text/css; charset=utf-8']],
  ['/craft-motion.css', ['dist', 'craft-motion.css', 'text/css; charset=utf-8']],
  ['/app.js', ['dist', 'app.js', 'text/javascript; charset=utf-8']],
  ['/update-indicator.js', ['dist', 'update-indicator.js', 'text/javascript; charset=utf-8']],
  ['/campaign-rewards.js', ['dist', 'campaign-rewards.js', 'text/javascript; charset=utf-8']],
  ['/campaign-rewards-panel.js', ['dist', 'campaign-rewards-panel.js', 'text/javascript; charset=utf-8']],
  ['/poe-ninja-character.js', ['dist', 'poe-ninja-character.js', 'text/javascript; charset=utf-8']],
  ['/skill-compare.js', ['dist', 'skill-compare.js', 'text/javascript; charset=utf-8']],
  ['/passive-data.js', ['dist', 'passive-data.js', 'text/javascript; charset=utf-8']],
  ['/passive-search.js', ['dist', 'passive-search.js', 'text/javascript; charset=utf-8']],
  ['/passive-search-data.js', ['dist', 'passive-search-data.js', 'text/javascript; charset=utf-8']],
  ['/encyclopedia.js', ['dist', 'encyclopedia.js', 'text/javascript; charset=utf-8']],
  ['/search-fold.mjs', ['.', 'search-fold.mjs', 'text/javascript; charset=utf-8']],
  ['/passive-tree.js', ['dist', 'passive-tree.js', 'text/javascript; charset=utf-8']],
  ['/jewel-compare.js', ['dist', 'jewel-compare.js', 'text/javascript; charset=utf-8']],
  ['/affix-origin.js', ['dist', 'affix-origin.js', 'text/javascript; charset=utf-8']],
  ['/trade-modal.js', ['dist', 'trade-modal.js', 'text/javascript; charset=utf-8']],
  ['/trade-market.js', ['dist', 'trade-market.js', 'text/javascript; charset=utf-8']],
  ['/trade-listings.zip', ['dist', 'trade-listings.zip', 'application/zip']],
  ['/trade-wishlist.js', ['dist', 'trade-wishlist.js', 'text/javascript; charset=utf-8']],
  ['/trade-equipment.js', ['dist', 'trade-equipment.js', 'text/javascript; charset=utf-8']],
  ['/trade-stat-groups.js', ['dist', 'trade-stat-groups.js', 'text/javascript; charset=utf-8']],
  ['/modifier-projection.js', ['dist', 'modifier-projection.js', 'text/javascript; charset=utf-8']],
  ['/modifier-panel.js', ['dist', 'modifier-panel.js', 'text/javascript; charset=utf-8']],
  ['/upgrade-planner-ui.js', ['dist', 'upgrade-planner-ui.js', 'text/javascript; charset=utf-8']],
  ['/craft-planner-ui.js', ['dist', 'craft-planner-ui.js', 'text/javascript; charset=utf-8']],
  ['/game-item-card.js', ['dist', 'game-item-card.js', 'text/javascript; charset=utf-8']],
  ['/game-item-history.js', ['dist', 'game-item-history.js', 'text/javascript; charset=utf-8']],
  ['/equipment-context.js', ['dist', 'equipment-context.js', 'text/javascript; charset=utf-8']],
  ['/equipment-card-model.js', ['dist', 'equipment-card-model.js', 'text/javascript; charset=utf-8']],
  ['/pob-details.js', ['dist', 'pob-details.js', 'text/javascript; charset=utf-8']],
  ['/equipment-compare.js', ['dist', 'equipment-compare.js', 'text/javascript; charset=utf-8']],
  ['/equipment-diff-panel.js', ['dist', 'equipment-diff-panel.js', 'text/javascript; charset=utf-8']],
  ['/equipment-workbench.js', ['dist', 'equipment-workbench.js', 'text/javascript; charset=utf-8']],
  ['/game-item-overlay.html', ['dist', 'game-item-overlay.html', 'text/html; charset=utf-8']],
  ['/game-item-overlay.js', ['dist', 'game-item-overlay.js', 'text/javascript; charset=utf-8']],
  ['/game-item-overlay.css', ['dist', 'game-item-overlay.css', 'text/css; charset=utf-8']],
  ['/credits-panel.js', ['dist', 'credits-panel.js', 'text/javascript; charset=utf-8']],
  ['/term-popover.js', ['dist', 'term-popover.js', 'text/javascript; charset=utf-8']],
  ...treeAtlases.map(path => [path, ['assets', path.slice(1), 'image/webp']]),
]);
let queued = Promise.resolve();

function serial(operation) {
  const task = queued.then(operation);
  queued = task.catch(() => {});
  return task;
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function buildRequestedUpgradeProblem(input, catalog) {
  try {
    return buildUpgradeProblem(input, catalog);
  } catch (error) {
    if (error instanceof UpgradeProblemInputError) throw new HttpError(400, error.message);
    throw error;
  }
}

const pobUpdateScope = new AsyncLocalStorage();
const pendingCli = new Set();

function cli(args, options) {
  const update = pobUpdater.getJob();
  if (update?.status === 'running' && update.phase !== 'queued' && !pobUpdateScope.getStore()) {
    return Promise.reject(new HttpError(409, 'PoB2 正在更新，请等待完成后重试。'));
  }
  const task = executeCli(args, options);
  pendingCli.add(task);
  task.then(() => pendingCli.delete(task), () => pendingCli.delete(task));
  return task;
}

const pobUpdater = createPobUpdater({
  exclusive: operation => serial(async () => {
    pobUpdater.getJob().phase = 'waiting';
    await Promise.allSettled([...pendingCli]);
    return pobUpdateScope.run(true, operation);
  }),
  context: async installDir => {
    if (!existsSync(exe)) {
      if (!installDir) throw new HttpError(422, '首次安装请先选择 pob4agents2 和 PoB2 的安装位置。');
      await mkdir(join(installDir, 'runtime'), { recursive: true });
      refreshPobPaths(installDir);
    }
    const offline = !existsSync(exe) && existsSync(join(bundledPobDir, 'bin', 'pob2.exe'));
    return { ...await tradeDataContext(), exeDir, bundledDir: offline ? bundledPobDir : null };
  },
  activateTool: async ctx => {
    await saveLauncherPobDir(ctx.installRoot);
    refreshPobPaths(ctx.installRoot);
  },
  cli,
  invalidate: () => {
    refreshPobPaths();
    clearAffixCache();
    reloadTreeData();
    reloadTradeMapping();
    builtSlotCache.clear();
  },
});

async function executeCli(args, { online = false, text = false, timeout = 45000 } = {}) {
  const env = { ...process.env };
  const proxy = online && ['update', 'bootstrap'].includes(args[0]) && detectSystemProxy();
  if (runtimeHint) env.POB2_RUNTIME_DIR = runtimeHint;
  if (online) {
    delete env.POB2_OFFLINE;
    if (!env.POB2_GITHUB_MIRROR) {
      const configuredMirror = process.env.POE2_POB2_GITHUB_MIRROR_URL?.trim();
      if (configuredMirror || !proxy) env.POB2_GITHUB_MIRROR = configuredMirror || 'https://gh-proxy.com';
    }
  }
  else env.POB2_OFFLINE = '1';
  // Long-lived PoB workers inherit this directory. Keep it outside the replaceable overlay.
  const options = { env, cwd: baseRoot, windowsHide: true, timeout, maxBuffer: 4_000_000 };
  const command = text ? [...args] : [...args, '--json'];
  if (proxy && !args.includes('--proxy')) command.push('--proxy', proxy);
  let output;
  try {
    output = (await run(exe, command, options)).stdout;
  } catch (error) {
    if (error.code === 'ENOENT') throw new HttpError(503, '找不到 pob2.exe，请在「环境配置」点击「一键安装」，或选择已有的 pob4agents2 目录。');
    if (!text && error.stdout) output = error.stdout;
    else throw new HttpError(422, error.killed ? 'PoB2 操作超时，请重试。' : 'PoB2 命令执行失败。');
  }
  if (text) return output.trim();
  let value;
  try {
    value = JSON.parse(output.replace(/^\uFEFF/, '').trim());
  } catch {
    throw new HttpError(502, 'PoB2 返回了无法识别的数据。');
  }
  if (value.ok === false) {
    const message = [value.message ?? value.error, value.remediation].filter(part => typeof part === 'string').join(' ');
    throw new HttpError(422, message || 'PoB2 无法完成这次操作。');
  }
  return value;
}

function enginePaths(info) {
  const runtime = info?.runtimeDir || runtimeHint || defaultRuntime;
  return { runtime, engineDir: info?.engineDir || join(runtime, 'engine') };
}

async function tradeDataContext() {
  const info = await cli(['status', '--no-start']).catch(() => null);
  const { runtime, engineDir } = enginePaths(info);
  return { rootDir: root, baseRoot, dataDir: dataRoot, installRoot, engineDir, runtime };
}

function powershellString(value) {
  return "'" + value.replaceAll("'", "''") + "'";
}

async function status() {
  const base = { service: 'pob2-guide', engine: false, slots: [], serverStamp,
    appVersion: readVerFrom(root)?.version, runningOverlay: runningFromOverlay,
    desktop: await desktopHost, nativeCapture: nativeCaptureEnabled };
  try {
    await access(exe);
  } catch {
    const { tools, standalone } = await discoverInstallations();
    const setupMessage = tools.length ? '已找到本机的 pob4agents2，请在「环境配置」确认使用已有安装。'
      : standalone.length ? '已找到独立版 PoB2，请在「环境配置」补齐 pob4agents2 和计算引擎。'
      : '尚未检测到 pob4agents2，请在「环境配置」点击「选择目录并安装」，或选择已有的安装目录。';
    return { ...base, installed: false, setupMessage, configuredDir: configuredRoot || null };
  }
  const [version, info] = await Promise.all([
    cli(['--version'], { text: true }).catch(() => null),
    cli(['status', '--no-start']).catch(() => null),
  ]);
  if (!version) {
    return { ...base, installed: true, setupMessage: '找到了 pob2.exe，但它无法运行。请检查这份安装：' + exe };
  }
  const { runtime, engineDir } = enginePaths(info);
  const treeExists = await access(join(engineDir, 'PoE2', 'TreeData')).then(() => true, () => false);
  const engine = info?.engineAvailable ?? treeExists;
  const setupMessage = engine ? undefined
    : '已找到 pob2.exe，请在「环境配置」点击「一键更新」，自动补齐 PoB2 引擎。';
  const slots = Object.entries(info?.slots ?? {}).filter(([, slot]) => slot.hasLoadedBuild)
    .map(([id, slot]) => ({ id, level: slot.buildInfo?.level, name: slot.buildInfo?.ascendClassNameZh ?? slot.buildInfo?.className }));
  const history = await listHistory(runtime).catch(() => ({ activeCurrentId: null, activeReferenceId: null, entries: [] }));
  const packages = getLocalPackageVersions({ rootDir: root, baseRoot, dataDir: dataRoot, installRoot });
  return {
    ...base, installed: true, engine, version, setupMessage, history, appVersion: packages.app.version,
    exe, configuredDir: configuredRoot || null, runtimeDir: runtime,
    slots: slots.filter(slot => slot.id !== referenceSlot && slot.id !== analysisCurrentSlot && slot.id !== analysisReferenceSlot),
    reference: slots.find(slot => slot.id === referenceSlot),
  };
}

async function setupOverview(refresh = false) {
  if (refresh && !configuredRoot && !existsSync(exe) && pobUpdater.getJob()?.status !== 'running') refreshPobPaths('');
  const [{ tools, standalone }, st, agents] = await Promise.all([discoverInstallations(refresh), status(), probeAllAdapters()]);
  const l10n = getL10nStatus(baseRoot, installRoot, dataRoot);
  const packages = getLocalPackageVersions({ rootDir: root, baseRoot, dataDir: dataRoot, installRoot });
  const runtime = st.runtimeDir || runtimeHint || defaultRuntime;
  const versions = await readPobVersions(enginePaths(st).engineDir, cli);
  const bootstrapCommand = st.installed && !st.engine
    ? `$env:POB2_RUNTIME_DIR = ${powershellString(runtime)}\n& ${powershellString(exe)} bootstrap`
    : null;
  return {
    hostMode: isDesktopHost ? 'desktop' : 'standalone',
    origin,
    port,
    dataDir: dataRoot,
    proxy: detectSystemProxy(),
    packages,
    updateJobs: listUpdateJobs(),
    pob: {
      installed: Boolean(st.installed),
      engine: Boolean(st.engine),
      version: st.version ?? null,
      toolVersion: versions.tool,
      engineVersion: versions.engine,
      standalone,
      detectedTools: tools.filter(tool => !st.installed || resolve(tool.dir).toLowerCase() !== resolve(installRoot).toLowerCase()),
      exe: st.installed ? exe : null,
      configuredDir: configuredRoot || null,
      offlineInstall: existsSync(join(bundledPobDir, 'bin', 'pob2.exe')),
      runtimeDir: runtime,
      installDir: configuredRoot || (st.installed ? installRoot : defaultRuntime),
      setupMessage: st.setupMessage ?? null,
      bootstrapCommand,
      guideUrl: 'https://github.com/Path-of-Agents/pob4agents#2-初始化本地-pob-引擎与语言',
    },
    l10n,
    history: {
      count: st.history?.entries?.length ?? 0,
      activeCurrentId: st.history?.activeCurrentId ?? null,
      activeReferenceId: st.history?.activeReferenceId ?? null,
    },
    agents: agents.adapters,
    status: st,
  };
}

async function pickWindowsFolder(initialDir, install = false) {
  if (process.platform !== 'win32') {
    throw new HttpError(400, '当前系统不支持原生目录选择对话框，请直接输入路径。');
  }
  const safeInit = initialDir && existsSync(initialDir) ? initialDir : '';
  const psScript = [
    '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)',
    'Add-Type -AssemblyName System.Windows.Forms',
    'Add-Type -AssemblyName System.Drawing',
    "Add-Type -TypeDefinition @'",
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class FolderDialogForeground {',
    '  private static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);',
    '  private const uint SWP_NOSIZE = 0x0001;',
    '  private const uint SWP_NOMOVE = 0x0002;',
    '  private const uint SWP_SHOWWINDOW = 0x0040;',
    '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
    '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);',
    '  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();',
    '  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);',
    '  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);',
    '  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);',
    '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);',
    '  [DllImport("user32.dll")] public static extern IntPtr GetLastActivePopup(IntPtr hWnd);',
    '  [DllImport("user32.dll")] private static extern IntPtr GetWindow(IntPtr hWnd, uint command);',
    '  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);',
    '  public static IntPtr DialogFor(IntPtr owner) {',
    '    IntPtr popup = GetLastActivePopup(owner);',
    '    if (popup == owner || popup == IntPtr.Zero) popup = GetWindow(owner, 6); // GW_ENABLEDPOPUP',
    '    uint pid;',
    '    return popup != owner && IsWindowVisible(popup) && GetWindowThreadProcessId(popup, out pid) == GetCurrentThreadId() ? popup : IntPtr.Zero;',
    '  }',
    '  public static void ForceForeground(IntPtr hWnd) {',
    '    if (hWnd == IntPtr.Zero) return;',
    '    IntPtr fg = GetForegroundWindow();',
    '    uint pid = 0;',
    '    uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out pid) : 0;',
    '    uint curThread = GetCurrentThreadId();',
    '    bool attached = false;',
    '    try {',
    '      if (fgThread != 0 && fgThread != curThread) {',
    '        attached = AttachThreadInput(curThread, fgThread, true);',
    '      }',
    '      SetWindowPos(hWnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);',
    '      BringWindowToTop(hWnd);',
    '      SetForegroundWindow(hWnd);',
    '    } finally {',
    '      if (attached) AttachThreadInput(curThread, fgThread, false);',
    '    }',
    '  }',
    '}',
    "'@",
    '$area = [System.Windows.Forms.Screen]::FromPoint([System.Windows.Forms.Cursor]::Position).WorkingArea',
    '$owner = New-Object System.Windows.Forms.Form',
    '$owner.TopMost = $true',
    '$owner.Opacity = 0',
    '$owner.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None',
    '$owner.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual',
    '$owner.Location = New-Object System.Drawing.Point(($area.Left + [int]($area.Width / 2)), ($area.Top + [int]($area.Height / 2)))',
    '$owner.Size = New-Object System.Drawing.Size(1, 1)',
    '$owner.ShowInTaskbar = $false',
    '$dlg = New-Object System.Windows.Forms.FolderBrowserDialog',
    install
      ? '$dlg.Description = "选择安装位置。工具与引擎将安装到所选位置下的 pob4agents2 文件夹。"'
      : '$dlg.Description = "请选择 pob4agents2 安装目录（含 bin\\pob2.exe 或 pob2.exe）"',
    '$dlg.ShowNewFolderButton = $false',
    safeInit ? `$dlg.SelectedPath = ${powershellString(safeInit)}` : '',
    '$timer = New-Object System.Windows.Forms.Timer',
    '$timer.Interval = 50',
    '$ticks = 0',
    '$timer.Add_Tick({',
    '  $script:ticks++',
    '  $popup = [FolderDialogForeground]::DialogFor($owner.Handle)',
    '  if ($popup -ne [IntPtr]::Zero) {',
    '    [FolderDialogForeground]::ForceForeground($popup)',
    '    $timer.Stop()',
    '  } elseif ($script:ticks -ge 30) {',
    '    $timer.Stop()',
    '  }',
    '})',
    'try {',
    '  $owner.Show()',
    '  $owner.Activate()',
    '  [FolderDialogForeground]::ForceForeground($owner.Handle)',
    '  $timer.Start()',
    '  $res = $dlg.ShowDialog($owner)',
    '  if ($res -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dlg.SelectedPath) }',
    '} finally {',
    '  $timer.Stop()',
    '  $timer.Dispose()',
    '  $dlg.Dispose()',
    '  $owner.Close()',
    '  $owner.Dispose()',
    '}',
  ].filter(Boolean).join('\n');
  const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-STA', '-EncodedCommand', encoded], {
    windowsHide: true,
    timeout: 120_000,
    maxBuffer: 65536,
  });
  const selected = stdout.trim();
  return { cancelled: !selected, path: selected || null };
}

async function build(slot) {
  const target = ['--target', slot];
  const [summary, armour, skills, tree, daemon, config] = await Promise.all([
    cli(['summary', ...target, '--fields', 'build,coreStats,defence,weaponSetState,gamePatch,pob2Version,warnings']),
    cli(['items', ...target, '--include-raw', '--full']),
    cli(['skills', ...target, '--full']),
    cli(['tree', 'inspect', ...target, '--full']).catch(() => null),
    cli(['status', '--no-start']).catch(() => null),
    cli(['config', ...target, '--full', '--fields', 'inputs']).catch(() => null),
  ]);
  const { runtime, engineDir } = enginePaths(daemon);
  const graph = tree && await getTree(engineDir, tree.versionStamp?.treeVersion ?? summary.build.treeVersion, tree, {
    installRoot,
    baseRoot,
    dataDir: dataRoot,
  }).catch(() => ({}));
  const activeTree = tree ? { ...tree, ...graph } : null;
  const affixContext = { rootDir: baseRoot, dataDir: dataRoot, installRoot, engineDir, bonded: hasBondedModifiers(activeTree) };
  const items = armour.items.map(item => {
    const { raw, ...metadata } = item;
    return { ...metadata, ...enrichItemAffixes(affixContext, item) };
  });
  const slots = armour.slots.filter(item => !item.parent);
  const slotGate = await diagnoseGate(cli, slot, daemon?.slots?.[slot]?.redTextGate);
  const [statSources, enrichedSkills] = await Promise.all([
    getStatSources(runtime, slot, armour, summary.coreStats ?? {}, { enrichedItems: items, rootDir: baseRoot, dataDir: dataRoot, engineDir, installRoot }).catch(() => null),
    getSkillSources(runtime, slot, skills, cli, { rootDir: baseRoot, dataDir: dataRoot, engineDir, installRoot }).catch(() => skills),
  ]);
  // Inspecting the tree and collecting panel breakdowns can advance the engine revision.
  const settled = await cli(['status', '--no-start', '--fields', 'slots']).catch(() => null);
  const payload = {
    slot, summary, equipment: { slots, items }, skills: enrichedSkills, tree: activeTree,
    slotGate, slotRevision: settled?.slots?.[slot]?.rev, statSources,
    campaignHints: campaignConfigHints(summary.build.treeVersion, config?.inputs),
    campaignRewards: assessCampaignRewards(summary.build.treeVersion, config?.inputs, activeTree),
  };
  const side = slot === referenceSlot || slot === analysisReferenceSlot ? 'reference' : 'current';
  if (slotGate.required) payload.equipmentFingerprint = fingerprintEquippedItems(payload);
  const modifierLedgers = buildWeaponSetModifierLedgers(payload, { side });
  const activeSet = resolveCoreStatsWeaponSet(payload) === 2 ? 2 : 1;
  payload.modifierLedger = modifierLedgers[activeSet];
  payload.modifierLedgers = modifierLedgers;
  builtSlotCache.set(slot, payload);
  return payload;
}

async function readRequest(request) {
  if (Number(request.headers['content-length']) > 2_000_000) {
    request.resume();
    throw new HttpError(413, '配装文件超过 2 MB。');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 2_000_000) {
      request.resume();
      throw new HttpError(413, '配装文件超过 2 MB。');
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, '输入格式无效。');
  }
}

async function resolveRuntimeDir() {
  const info = await cli(['status', '--no-start']).catch(() => null);
  return enginePaths(info).runtime;
}

async function loadBuildSnapshot(content, extension, slot) {
  const folder = await mkdtemp(join(tmpdir(), 'pob2-guide-'));
  const file = join(folder, 'build.' + extension);
  try {
    await writeFile(file, content, 'utf8');
    await cli(['load', '--file', file, '--target', slot]);
  } finally {
    await unlink(file).catch(() => {});
    await rmdir(folder).catch(() => {});
  }
}

async function loadOnlineSnapshot(sourceUrl, slot, character) {
  if (character) {
    const code = await fetchPoeNinjaCharacterCode(character);
    await loadBuildSnapshot(code, 'txt', slot);
    return { snapshotContent: code, snapshotExt: 'txt' };
  }
  await cli(['load', sourceUrl, '--target', slot], { online: true });
  const exported = await cli(['export', '--format', 'xml', '--target', slot], { text: true }).catch(() => null);
  const snapshotContent = exported && /<PathOfBuilding2(?:[>\s])/i.test(exported) ? exported : null;
  return { snapshotContent, snapshotExt: 'xml' };
}

async function load(source, slot, { role = 'current', label, fileName } = {}) {
  if (typeof source !== 'string' || !source.trim()) throw new HttpError(400, '请粘贴分享码、角色链接或选择配装文件。');
  const input = source.replace(/^\uFEFF/, '').trim();
  let snapshotContent = null;
  let snapshotExt = 'txt';
  if (/^https?:/i.test(input)) {
    let url;
    try {
      url = new URL(input);
    } catch {
      throw new HttpError(400, '这条配装链接格式有误。');
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !supportedHosts.has(url.hostname)) {
      throw new HttpError(400, '请输入支持的 HTTPS 配装链接，例如 poe.ninja 角色页、pobb.in 或 WeGame。');
    }
    const character = !url.search && !url.hash ? poeNinjaCharacter(url.href) : null;
    ({ snapshotContent, snapshotExt } = await loadOnlineSnapshot(url.href, slot, character));
  } else {
    if (!/^eN[A-Za-z0-9_\-+=/\s]+$/.test(input) && !/^\s*(?:<\?xml[^>]*>\s*)?<PathOfBuilding2(?:[>\s])/i.test(input)) {
      throw new HttpError(400, '请输入 PoB2 分享码或 PoB2 XML 内容。');
    }
    snapshotContent = input;
    snapshotExt = input.startsWith('<') ? 'xml' : 'txt';
    await loadBuildSnapshot(input, snapshotExt, slot);
  }
  const built = await build(slot);
  const runtime = await resolveRuntimeDir();
  const saved = await recordBuild(runtime, {
    role,
    customLabel: label,
    fileName,
    rawSource: input,
    snapshotContent,
    snapshotExt,
    buildData: built,
  }).catch(() => null);
  return saved ? { ...built, historyId: saved.id, history: saved.history } : built;
}

async function loadFromHistory(id, role) {
  if (!id || !/^[a-z0-9_-]{3,48}$/i.test(id)) throw new HttpError(400, '历史配装标识无效。');
  const slot = role === 'reference' ? referenceSlot : viewSlot;
  const runtime = await resolveRuntimeDir();
  const item = await getHistorySnapshot(runtime, id);
  if (!item) throw new HttpError(404, '找不到这条历史配装记录。');
  if (item.snapshotPath) {
    await cli(['load', '--file', item.snapshotPath, '--target', slot]);
  } else if (item.entry.sourceUrl) {
    const character = poeNinjaCharacter(item.entry.sourceUrl);
    if (character) await loadOnlineSnapshot(item.entry.sourceUrl, slot, character);
    else await cli(['load', item.entry.sourceUrl, '--target', slot], { online: true });
  } else {
    throw new HttpError(422, '这条历史记录缺少本地快照，请重新导入。');
  }
  const built = await build(slot);
  const history = await markHistoryActive(runtime, id, role);
  return { ...built, historyId: id, history };
}

const ACTIVE_DATA_REFRESH_INTERVAL = 10 * 60_000;
let activeDataRefreshPromise = null;
let activeDataRefreshAllowsNinja = false;
let activeDataRefreshAttemptAt = 0;
let activeDataRefreshResult = null;

async function refreshActiveData({ force = false, after = null, allowNinjaRefresh = false, roles = null } = {}) {
  if (activeDataRefreshPromise) {
    if (!allowNinjaRefresh || activeDataRefreshAllowsNinja) return activeDataRefreshPromise;
    await activeDataRefreshPromise.catch(() => {});
    return refreshActiveData({ force, after, allowNinjaRefresh, roles });
  }
  if (!force && Date.now() - activeDataRefreshAttemptAt < ACTIVE_DATA_REFRESH_INTERVAL) {
    if (activeDataRefreshResult?.refreshedAt && Date.parse(activeDataRefreshResult.refreshedAt) > Date.parse(after || '')) {
      return activeDataRefreshResult;
    }
    return { ran: false, refreshedAt: activeDataRefreshResult?.refreshedAt ?? null };
  }

  activeDataRefreshAttemptAt = Date.now();
  activeDataRefreshAllowsNinja = allowNinjaRefresh;
  activeDataRefreshPromise = serial(async () => {
    const runtime = await resolveRuntimeDir();
    const history = await listHistory(runtime);
    const active = [
      ['current', history.activeCurrentId, viewSlot],
      ['reference', history.activeReferenceId, referenceSlot],
    ].filter(([role, id]) => id && (!Array.isArray(roles) || roles.includes(role)));
    const items = [];
    const errors = [];
    let skipped = 0;
    let needsManualRefreshCount = 0;

    for (const [role, id, slot] of active) {
      const entry = history.entries.find(row => row.id === id);
      if (!entry?.sourceUrl) {
        skipped++;
        continue;
      }
      const character = poeNinjaCharacter(entry.sourceUrl);
      if (!character && isPoeNinjaUrl(entry.sourceUrl)) {
        needsManualRefreshCount++;
        continue;
      }
      try {
        const source = await getHistorySnapshot(runtime, id);
        if (!source?.entry?.sourceUrl) {
          skipped++;
          continue;
        }
        const { snapshotContent, snapshotExt } = await loadOnlineSnapshot(source.entry.sourceUrl, slot, character);
        if (!snapshotContent) throw new Error('PoB2 已载入角色，但没有导出可保存的新配装快照。');
        const previousEquipmentFingerprint = source.entry.equipmentFingerprint
          ?? fingerprintEquippedItems(builtSlotCache.get(slot));
        const buildData = await build(slot);
        const saved = await refreshHistoryBuild(runtime, id, {
          snapshotContent,
          snapshotExt,
          buildData,
          previousEquipmentFingerprint,
        });
        if (!saved) throw new Error('角色历史记录已不存在。');
        buildData.historyId = id;
        buildData.history = saved.history;
        items.push({ role, build: buildData, equipmentChanged: saved.equipmentChanged });
      } catch (error) {
        errors.push({ role, label: entry.label, message: error?.message || '更新角色装备失败。' });
      }
    }

    let wishlist = null;
    try {
      const currentWishlist = await listTradeWishlist({ baseRoot, dataDir: dataRoot, installRoot });
      if (currentWishlist.count) {
        const refreshed = await refreshTradeWishlistAll({ baseRoot, dataDir: dataRoot, installRoot }, { lang: 'cn' });
        wishlist = refreshed.wishlist;
      }
    } catch (error) {
      errors.push({ role: 'wishlist', message: error?.message || '更新预购清单失败。' });
    }

    return {
      ran: true,
      refreshedAt: new Date().toISOString(),
      refreshedCount: items.length,
      skippedCount: skipped,
      needsManualRefreshCount,
      errors,
      items,
      wishlist,
    };
  }).then(result => {
    activeDataRefreshResult = result;
    return result;
  }).finally(() => {
    activeDataRefreshPromise = null;
    activeDataRefreshAllowsNinja = false;
  });
  return activeDataRefreshPromise;
}

async function fetchSnapshotExtras(slot) {
  const target = ['--target', slot];
  const [config, notes, audit] = await Promise.all([
    cli(['config', ...target]).catch(() => null),
    cli(['notes', ...target]).catch(() => null),
    cli(['audit', ...target, '--fields', 'unsupportedMods,dirtyConfig']).catch(() => null),
  ]);
  return { config, notes, audit };
}

async function resolveSnapshotSide({ historyId, slot, fallbackHistoryId, fallbackLoadedSlot, analysisSlot, role, runtime, l10nPatch, lang }) {
  const chosenHistoryId = historyId || (!slot ? fallbackHistoryId : null);
  if (chosenHistoryId) {
    if (!/^[a-z0-9_-]{3,48}$/i.test(chosenHistoryId)) throw new HttpError(400, '历史配装标识无效。');
    const item = await getHistorySnapshot(runtime, chosenHistoryId);
    if (!item) throw new HttpError(404, `找不到历史配装记录：${chosenHistoryId}`);
    if (item.snapshotPath) {
      await cli(['load', '--file', item.snapshotPath, '--target', analysisSlot]);
    } else if (item.entry.sourceUrl) {
      await cli(['load', item.entry.sourceUrl, '--target', analysisSlot], { online: true });
    } else {
      throw new HttpError(422, `历史记录 ${chosenHistoryId} 缺少本地快照。`);
    }
    const [built, extras] = await Promise.all([build(analysisSlot), fetchSnapshotExtras(analysisSlot)]);
    return {
      snapshot: normalizeBuildSnapshot({ ...built, ...extras }, {
        role,
        historyId: item.entry.id,
        label: item.entry.label,
        l10nPatch,
        lang,
      }),
      rawSource: item.snapshotPath ? { role, sourcePath: item.snapshotPath } : null,
    };
  }
  const targetSlot = slot || fallbackLoadedSlot;
  if (!targetSlot) return { snapshot: null, rawSource: null };
  if (!/^[a-z0-9._-]{1,48}$/i.test(targetSlot)) throw new HttpError(400, '配装槽无效。');
  const [built, extras] = await Promise.all([build(targetSlot), fetchSnapshotExtras(targetSlot)]);
  return {
    snapshot: normalizeBuildSnapshot({ ...built, ...extras }, { role, l10nPatch, lang }),
    rawSource: null,
  };
}

async function resolveAnalysisBundle(input = {}) {
  const info = await cli(['status', '--no-start']).catch(() => null);
  const runtime = enginePaths(info).runtime;
  const history = await listHistory(runtime).catch(() => ({ activeCurrentId: null, activeReferenceId: null, entries: [] }));
  const l10nPatch = getL10nStatus(baseRoot, installRoot, dataRoot)?.patch ?? null;
  const loadedSlots = new Set(Object.entries(info?.slots ?? {}).filter(([, s]) => s.hasLoadedBuild).map(([id]) => id));
  const lang = ['all', 'cn', 'tw', 'en'].includes(input?.lang) ? input.lang : 'all';

  const currentResolved = await resolveSnapshotSide({
    historyId: input?.currentHistoryId,
    slot: input?.currentSlot,
    fallbackHistoryId: history.activeCurrentId,
    fallbackLoadedSlot: loadedSlots.has(viewSlot) ? viewSlot : null,
    analysisSlot: analysisCurrentSlot,
    role: 'current',
    runtime,
    l10nPatch,
    lang,
  });
  if (!currentResolved.snapshot) {
    throw new HttpError(404, '当前没有可用于分析的配装，请先导入或指定 currentHistoryId / currentSlot。');
  }

  let referenceResolved = { snapshot: null, rawSource: null };
  const wantReference = Boolean(input?.referenceHistoryId || input?.referenceSlot || input?.includeActiveReference);
  if (wantReference) {
    referenceResolved = await resolveSnapshotSide({
      historyId: input?.referenceHistoryId,
      slot: input?.referenceSlot,
      fallbackHistoryId: input?.includeActiveReference ? history.activeReferenceId : null,
      fallbackLoadedSlot: input?.includeActiveReference && loadedSlots.has(referenceSlot) ? referenceSlot : null,
      analysisSlot: analysisReferenceSlot,
      role: 'reference',
      runtime,
      l10nPatch,
      lang,
    });
  }

  const bundle = buildAnalysisBundle({
    current: currentResolved.snapshot,
    reference: referenceResolved.snapshot,
    goal: input?.goal,
  });
  try {
    hydrateSnapshotTradeIds(bundle, getSnapshotHydrationContext({ baseRoot, dataDir: dataRoot, installRoot }));
  } catch { /* hydration is additive; keep base snapshot usable even if trade mapping is absent */ }
  const rawSources = [currentResolved.rawSource, referenceResolved.rawSource].filter(Boolean);
  return { bundle, rawSources };
}

function send(response, status, type, body) {
  response.writeHead(status, {
    'Content-Type': type, 'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; img-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    'Cache-Control': type.startsWith('image/') ? 'private, max-age=86400' : 'no-store',
  });
  response.end(body);
}

const sendJson = (response, status, value) => send(response, status, 'application/json; charset=utf-8', JSON.stringify(value));
const shouldOpen = process.argv.includes('--open');
const openPage = () => execFile('rundll32.exe', ['url.dll,FileProtocolHandler', origin], { windowsHide: true });

const activeUpgradeJobs = new Map();
const upgradeSolutionCache = new Map();
const builtSlotCache = new Map();

function putUpgradeCache(key, entry) {
  if (!key) return;
  if (upgradeSolutionCache.has(key)) upgradeSolutionCache.delete(key);
  upgradeSolutionCache.set(key, entry);
  while (upgradeSolutionCache.size > 16) {
    const oldest = upgradeSolutionCache.keys().next().value;
    upgradeSolutionCache.delete(oldest);
  }
}

async function resolveProblemInputWithServerBuilds(rawInput = {}) {
  const input = { ...(rawInput || {}) };
  if (input.sourceMode !== 'build') return input;
  if (input.build && !input.buildLedger) {
    return input;
  }
  if (input.buildLedger) return input;
  const targetSlot = input.currentSlot || viewSlot;
  let builtCur = builtSlotCache.get(targetSlot) ?? null;
  if (!builtCur && input.currentHistoryId) {
    builtCur = await serial(() => loadFromHistory(input.currentHistoryId, 'current'));
  } else if (!builtCur) {
    builtCur = await serial(() => build(targetSlot));
  }
  input.build = builtCur;
  if (input.wantReference && !input.referenceBuild && !input.referenceLedger) {
    const refTarget = input.referenceSlot || referenceSlot;
    let builtRef = builtSlotCache.get(refTarget) ?? null;
    if (!builtRef && input.referenceHistoryId) {
      try { builtRef = await serial(() => loadFromHistory(input.referenceHistoryId, 'reference')); } catch { /* ignore */ }
    } else if (!builtRef) {
      try { builtRef = await serial(() => build(refTarget)); } catch { /* ignore */ }
    }
    if (builtRef) input.referenceBuild = builtRef;
  }
  return input;
}

const craftWorkspace = createCraftWorkspace({ storageDir: join(dataRoot, '.craft-plans') });
async function refreshScheduledCraftPrices() {
  const leagues = await refreshLiveLeaguesIfStale(false).catch(() => ({}));
  const league = pickDefaultLeague(leagues?.intl, 'Early Access');
  const snapshot = await refreshCraftPriceSnapshot({ dataDir: dataRoot, league });
  if (snapshot.lastCheck?.status === 'error' && !Object.keys(snapshot.prices ?? {}).length) {
    console.warn('[craft-prices]', snapshot.lastCheck.message);
  }
  return snapshot;
}

const server = createServer(async (request, response) => {
  try {
    if (request.headers.host !== new URL(origin).host ||
      (request.headers.origin && request.headers.origin !== origin) ||
      request.headers['sec-fetch-site'] === 'cross-site') {
      throw new HttpError(403, '请从本机配装查看器访问。');
    }
    const url = new URL(request.url, origin);
    if (request.method === 'GET' && staticFiles.has(url.pathname)) {
      const [baseDir, file, type] = staticFiles.get(url.pathname);
      if (baseDir === 'assets') {
        const assetsDir = activeAssetsDir(dataRoot);
        const cachedAsset = join(assetsDir, file);
        const treeMatch = file.match(/^tree\/([^/]+)\//);
        const cachedTreePairReady = !treeMatch
          || existsSync(join(assetsDir, 'tree', treeMatch[1], 'data.json.gz'));
        const targetPath = (existsSync(cachedAsset) && cachedTreePairReady)
          ? cachedAsset
          : join(baseRoot, 'assets', file);
        return send(response, 200, type, await readFile(targetPath));
      }
      return send(response, 200, type, await readFile(join(root, baseDir, file)));
    }
    if (request.method === 'GET' && url.pathname === '/api/status') {
      return sendJson(response, 200, await status());
    }
    if (request.method === 'GET' && url.pathname === '/api/game-items/status') {
      return sendJson(response, 200, await itemCaptureStatus());
    }
    if (request.method === 'POST' && url.pathname === '/api/game-items/hotkey') {
      if (!itemHotkeyEnabled) throw new HttpError(409, '需要支持快捷键的新版桌面端。');
      const { hotkey } = await readRequest(request);
      if (typeof hotkey !== 'string' || !validItemKey.test(hotkey)) throw new HttpError(400, '不支持此快捷键。');
      const tmp = itemHotkeyFile + '.' + randomBytes(6).toString('hex') + '.tmp';
      await writeFile(tmp, hotkey, { flag: 'wx' });
      await rename(tmp, itemHotkeyFile);
      return sendJson(response, 200, { nativeCapture: true, hotkey });
    }
    if (request.method === 'GET' && url.pathname === '/api/game-items/history') {
      return sendJson(response, 200, { items: await gameItemHistory.list() });
    }
    if (request.method === 'DELETE' && url.pathname === '/api/game-items/history') {
      return sendJson(response, 200, await gameItemHistory.clear());
    }
    const gameItemHistoryGetMatch = url.pathname.match(/^\/api\/game-items\/history\/([^/]+)$/);
    if (request.method === 'GET' && gameItemHistoryGetMatch) {
      const id = decodeURIComponent(gameItemHistoryGetMatch[1]);
      if (!id || id.length > 160) throw new HttpError(400, '装备历史编号无效。');
      const record = await gameItemHistory.get(id);
      if (!record) throw new HttpError(404, '未找到对应的装备记录。');
      if (request.headers['x-item-overlay'] === '1') {
        return sendJson(response, 200, { ...record, overlayListings: nativeCaptureEnabled &&
          record.source === 'game-clipboard' && overlayQuotes.available });
      }
      return sendJson(response, 200, record);
    }
    const gameItemHistoryMatch = url.pathname.match(/^\/api\/game-items\/history\/([^/]+)$/);
    if (request.method === 'DELETE' && gameItemHistoryMatch) {
      const id = decodeURIComponent(gameItemHistoryMatch[1]);
      if (!id || id.length > 160) throw new HttpError(400, '装备历史编号无效。');
      return sendJson(response, 200, await gameItemHistory.remove(id));
    }
    if (request.method === 'POST' && url.pathname === '/api/game-items/simulate') {
      const input = await readRequest(request);
      if (!/^[a-z0-9._-]{1,48}$/i.test(input?.slot ?? '') || typeof input.recordId !== 'string' || !input.recordId) {
        throw new HttpError(400, '需要当前配装和游戏装备记录。');
      }
      return sendJson(response, 200, await serial(async () => {
        const current = builtSlotCache.get(input.slot);
        if (!current || [referenceSlot, analysisCurrentSlot, analysisReferenceSlot].includes(input.slot)) {
          throw new HttpError(409, '请先加载当前角色。');
        }
        const record = await gameItemHistory.get(input.recordId);
        if (!record) throw new HttpError(404, '装备记录已失效。');
        return simulateEquipment({ cli, build: current, record, input });
      }));
    }
    if (request.method === 'POST' && url.pathname === '/api/equipment/simulate-card') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '装备卡试算请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request);
      if (!/^[a-z0-9._-]{1,48}$/i.test(input?.slot ?? '') || typeof input.position !== 'string' || typeof input.skill !== 'string' || !Number.isInteger(input.revision)) {
        throw new HttpError(400, '缺少试算所需的配装、栏位、技能或版本号。');
      }
      return sendJson(response, 200, await serial(async () => {
        const current = builtSlotCache.get(input.slot);
        if (!current || [referenceSlot, analysisCurrentSlot, analysisReferenceSlot].includes(input.slot)) {
          throw new HttpError(409, '请先加载当前角色。');
        }
        let record;
        if (typeof input.itemText === 'string' && input.itemText.trim()) {
          const itemText = input.itemText.trim();
          if (itemText.length > 16384 || !/^Rarity:/m.test(itemText)) {
            throw new HttpError(400, '自定义装备文本格式无效。');
          }
          const category = typeof input.category === 'string' ? input.category : '';
          record = {
            id: 'custom-card',
            source: 'custom-card',
            item: {
              raw: itemText,
              category,
              type: category === 'jewel' ? 'Jewel' : '',
              baseName: typeof input.baseName === 'string' ? input.baseName : '',
              rarity: typeof input.rarity === 'string' ? input.rarity.toUpperCase() : 'RARE',
            },
          };
        } else if (typeof input.recordId === 'string' && input.recordId) {
          record = await gameItemHistory.get(input.recordId);
          if (!record) throw new HttpError(404, '装备记录已失效。');
        } else {
          throw new HttpError(400, '需要提供装备记录编号或自定义装备文本。');
        }
        return simulateEquipment({ cli, build: current, record, input });
      }));
    }
    if (request.method === 'POST' && url.pathname === '/api/game-items/import') {
      const input = await readRequest(request);
      if (typeof input?.text !== 'string') throw new HttpError(400, '请提供游戏复制的装备文本。');
      const parsed = parseGameItemClipboard(input.text, { baseRoot, dataDir: dataRoot, installRoot, engineDir: enginePaths(null).engineDir, manual: true });
      const record = await gameItemHistory.add({ ...parsed, source: 'manual' });
      return sendJson(response, 201, record);
    }
    if (request.method === 'POST' && url.pathname === '/api/game-items/capture') {
      if (!nativeCaptureEnabled || request.headers['x-server-token'] !== shutdownToken) {
        throw new HttpError(403, '桌面剪贴板捕获未获授权。');
      }
      const input = await readRequest(request);
      if (typeof input?.text !== 'string') throw new HttpError(400, '请提供游戏复制的装备文本。');
      const parsed = parseGameItemClipboard(input.text, { baseRoot, dataDir: dataRoot, installRoot, engineDir: enginePaths(null).engineDir });
      const record = await gameItemHistory.add({ ...parsed, source: 'game-clipboard' });
      return sendJson(response, 201, record);
    }
    if (request.method === 'GET' && url.pathname === '/api/encyclopedia') {
      const ctx = { baseRoot, dataDir: dataRoot, installRoot, engineDir: enginePaths(null).engineDir };
      return sendJson(response, 200, await searchEncyclopedia(ctx, Object.fromEntries(url.searchParams)));
    }
    if (request.method === 'GET' && url.pathname === '/api/encyclopedia/entry') {
      const ctx = { baseRoot, dataDir: dataRoot, installRoot, engineDir: enginePaths(null).engineDir, gemFetcher: smartFetch };
      return sendJson(response, 200, await encyclopediaEntry(ctx, url.searchParams.get('id'), {
        version: url.searchParams.get('version') || '1_0',
        slug: url.searchParams.get('slug') || '',
        ilvl: url.searchParams.get('ilvl') || '',
        primary: url.searchParams.get('primary') || '',
        pool: url.searchParams.get('pool') || '',
        cli,
      }));
    }
    if (request.method === 'GET' && url.pathname === '/api/build') {
      const slot = url.searchParams.get('slot') ?? '';
      if (!/^[a-z0-9._-]{1,48}$/i.test(slot)) throw new HttpError(400, '配装槽无效。');
      return sendJson(response, 200, await serial(() => build(slot)));
    }
    if (request.method === 'GET' && url.pathname === '/api/setup') {
      return sendJson(response, 200, await setupOverview(url.searchParams.get('refresh') === '1'));
    }
    if (request.method === 'GET' && url.pathname === '/api/credits') {
      return sendJson(response, 200, await creditsStore.getCredits({ refresh: url.searchParams.get('refresh') === '1' }));
    }
    if (request.method === 'GET' && url.pathname === '/api/credits/avatar') {
      const avatar = await creditsStore.getAvatar({
        qq: url.searchParams.get('qq') ?? '',
        url: url.searchParams.get('url') ?? '',
      });
      if (!avatar) return send(response, 404, 'text/plain; charset=utf-8', 'Avatar not available');
      return send(response, 200, avatar.contentType, avatar.bytes);
    }
    if (request.method === 'POST' && url.pathname === '/api/setup/pick-folder') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '目录选择请求必须来自本机页面。');
      }
      const input = await readRequest(request).catch(() => ({}));
      return sendJson(response, 200, await pickWindowsFolder(input?.initialDir || configuredRoot || '', input?.install === true));
    }
    if (request.method === 'POST' && url.pathname === '/api/setup/pob-dir') {
      if (pobUpdater.getJob()?.status === 'running') throw new HttpError(409, '请等待 PoB2 更新完成后再切换目录。');
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '配置保存请求必须来自本机页面。');
      }
      const input = await readRequest(request);
      const rawDir = typeof input?.dir === 'string' ? input.dir.trim() : '';
      return sendJson(response, 200, await serial(async () => {
        if (pobUpdater.getJob()?.status === 'running') throw new HttpError(409, '请等待 PoB2 更新完成后再切换目录。');
        if (rawDir) {
          const resolvedDir = resolve(rawDir);
          const hasExe = existsSync(join(resolvedDir, 'bin', 'pob2.exe')) || existsSync(join(resolvedDir, 'pob2.exe'));
          if (!hasExe) {
            throw new HttpError(422, `目录中找不到 bin\\pob2.exe 或 pob2.exe：${resolvedDir}`);
          }
          await saveLauncherPobDir(resolvedDir);
          refreshPobPaths(resolvedDir);
        } else {
          await saveLauncherPobDir(null);
          refreshPobPaths('');
        }
        clearAffixCache();
        builtSlotCache.clear();
        return setupOverview(!rawDir);
      }));
    }
    if (request.method === 'GET' && url.pathname === '/api/icon') {
      const bytes = await getIcon(join(dataRoot, '.art-cache'), url.searchParams.get('name') ?? '', baseRoot, dataRoot);
      if (!bytes) {
        response.writeHead(204, { 'Cache-Control': 'private, max-age=60' });
        return response.end();
      }
      return send(response, 200, 'image/webp', bytes);
    }
    if (request.method === 'GET' && url.pathname === '/api/l10n/status') {
      return sendJson(response, 200, getL10nStatus(baseRoot, installRoot, dataRoot));
    }
    if (request.method === 'POST' && url.pathname === '/api/l10n/update') {
      if (['running', 'reloading'].includes(getUpdateJob('desktop')?.status)) throw new HttpError(409, '桌面程序更新中，请稍后重试。');
      if (pobUpdater.getJob()?.status === 'running') throw new HttpError(409, '请等待 PoB2 更新完成后再更新词库。');
      if (request.headers.origin && request.headers.origin !== origin) {
        throw new HttpError(403, '更新请求必须来自本机页面。');
      }
      if (!request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '更新请求必须使用 JSON 格式。');
      }
      const input = await readRequest(request);
      const mode = input?.mode ?? 'bundle';
      try {
        if (mode === 'slug') {
          const updated = await updateL10nSlug(baseRoot, installRoot, input?.slug, dataRoot);
          reloadTradeMapping();
          return sendJson(response, 200, updated);
        }
        const job = startUpdateJob('l10n', await tradeDataContext());
        while (!['done', 'error'].includes(job.status)) await delay(200);
        if (job.status === 'error') throw new Error(job.error);
        return sendJson(response, 200, job.result);
      } catch (error) {
        throw new HttpError(502, error?.message || '词库更新失败，请检查网络连接。');
      }
    }
    if (request.method === 'GET' && url.pathname === '/api/updates/check') {
      return sendJson(response, 200, await checkAllUpdates({ rootDir: root, baseRoot, dataDir: dataRoot, installRoot, desktop: await desktopHost }));
    }
    if (request.method === 'GET' && url.pathname === '/api/updates/progress') {
      const target = url.searchParams.get('target')?.trim();
      if (target === 'desktop') {
        return sendJson(response, 200, { job: getUpdateJob(target), desktop: await desktopHost,
          nativeCapture: nativeCaptureEnabled, appVersion: readVerFrom(root)?.version });
      }
      if (target) {
        return sendJson(response, 200, { job: getUpdateJob(target) });
      }
      return sendJson(response, 200, { jobs: listUpdateJobs() });
    }
    if (request.method === 'POST' && url.pathname === '/api/updates/start') {
      if (pobUpdater.getJob()?.status === 'running') throw new HttpError(409, '请等待 PoB2 更新完成后再更新其他组件。');
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '更新任务请求必须来自本机页面。');
      }
      const input = await readRequest(request);
      const target = String(input?.target ?? '').trim().toLowerCase();
      const l10nMode = input?.mode ?? 'release';
      if (!['app', 'desktop', 'l10n', 'assets'].includes(target)) {
        throw new HttpError(400, '更新目标必须是 app、desktop、l10n 或 assets。');
      }
      const desktop = await desktopHost;
      if (target === 'desktop' && (request.headers.origin !== origin || desktop?.mode !== 'installed')) {
        throw new HttpError(403, '桌面更新仅支持从本机已核实的 Windows 安装版发起。');
      }
      if (Object.values(listUpdateJobs()).some(job => job.target !== target
        && (job.target === 'desktop' || target === 'desktop') && ['running', 'applying', 'reloading'].includes(job.status))) {
        throw new HttpError(409, '桌面程序与其他组件不能同时更新，请等待当前任务结束。');
      }
      if (target === 'l10n' && !['release', 'local', 'upstream'].includes(l10nMode)) {
        throw new HttpError(400, '词库更新方式必须为 release、local 或 upstream。');
      }
      const job = startUpdateJob(
        target,
        target === 'l10n' ? await tradeDataContext() : { rootDir: root, baseRoot, dataDir: dataRoot, installRoot, desktop },
        { l10nMode, onAppUpdated: ({ overlayDir, version }) => triggerAppReload(overlayDir, version) },
      );
      return sendJson(response, 202, { job });
    }
    if (request.method === 'POST' && url.pathname === '/api/import') {
      if (request.headers.origin !== origin || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '导入请求必须来自本机页面。');
      }
      const input = await readRequest(request);
      const role = input?.role ?? 'current';
      if (role !== 'current' && role !== 'reference') throw new HttpError(400, '配装用途无效。');
      return sendJson(response, 200, await serial(() => load(
        input?.source,
        role === 'reference' ? referenceSlot : viewSlot,
        { role, label: input?.label, fileName: input?.fileName },
      )));
    }
    if (request.method === 'GET' && url.pathname === '/api/history') {
      const runtime = await resolveRuntimeDir();
      return sendJson(response, 200, await listHistory(runtime));
    }
    if (request.method === 'POST' && url.pathname === '/api/history/load') {
      if (request.headers.origin !== origin || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '切换请求必须来自本机页面。');
      }
      const input = await readRequest(request);
      const role = input?.role ?? 'current';
      if (role !== 'current' && role !== 'reference') throw new HttpError(400, '配装用途无效。');
      return sendJson(response, 200, await serial(() => loadFromHistory(input?.id, role)));
    }
    if (request.method === 'POST' && url.pathname === '/api/history/source') {
      if (request.headers.origin !== origin || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '来源绑定请求必须来自本机页面。');
      }
      const input = await readRequest(request);
      const role = input?.role ?? 'current';
      if (role !== 'current' && role !== 'reference') throw new HttpError(400, '配装用途无效。');
      const character = poeNinjaCharacter(input?.sourceUrl);
      if (!character) throw new HttpError(400, '请粘贴忍者网个人角色详情页或公开构筑详情页的完整链接。');
      const sourceUrl = character.profileUrl;
      return sendJson(response, 200, await serial(async () => {
        const runtime = await resolveRuntimeDir();
        const history = await listHistory(runtime);
        const id = role === 'reference' ? history.activeReferenceId : history.activeCurrentId;
        const slot = role === 'reference' ? referenceSlot : viewSlot;
        let buildData = builtSlotCache.get(slot);
        if (!buildData) {
          try {
            buildData = await build(slot);
          } catch {
            throw new HttpError(422, '当前没有已载入的角色配装，无法绑定忍者网刷新来源。');
          }
        }

        if (id) {
          const saved = await bindHistorySource(runtime, id, sourceUrl, buildData);
          if (!saved) throw new HttpError(404, '当前配装历史记录已不存在。');
          return { role, sourceUrl, historyId: saved.entry.id, history: saved.history };
        }

        const exported = await cli(['export', '--format', 'xml', '--target', slot], { text: true }).catch(() => null);
        if (!exported || !/<PathOfBuilding2(?:[>\s])/i.test(exported)) {
          throw new HttpError(422, '当前配装无法导出为本地快照，来源尚未保存。');
        }
        const saved = await recordBuild(runtime, {
          role,
          rawSource: sourceUrl,
          snapshotContent: exported,
          snapshotExt: 'xml',
          buildData,
        });
        return { role, sourceUrl, historyId: saved.id, history: saved.history };
      }));
    }
    if (request.method === 'POST' && url.pathname === '/api/history/update') {
      if (request.headers.origin !== origin || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '修改请求必须来自本机页面。');
      }
      const input = await readRequest(request);
      if (!input?.id || !/^[a-z0-9_-]{3,48}$/i.test(input.id)) throw new HttpError(400, '历史配装标识无效。');
      const campaignReward = input.campaignReward;
      if (campaignReward !== undefined && !validCampaignCheck(campaignReward?.id, campaignReward?.state)) {
        throw new HttpError(400, '剧情奖励或核对状态无效。');
      }
      const runtime = await resolveRuntimeDir();
      const updated = await serial(() => updateHistoryEntry(runtime, input.id, { label: input.label, category: input.category, campaignReward }));
      if (!updated) throw new HttpError(404, '找不到这条历史配装记录。');
      return sendJson(response, 200, updated);
    }
    if (request.method === 'POST' && url.pathname === '/api/history/delete') {
      if (request.headers.origin !== origin || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '删除请求必须来自本机页面。');
      }
      const input = await readRequest(request);
      if (!input?.id || !/^[a-z0-9_-]{3,48}$/i.test(input.id)) throw new HttpError(400, '历史配装标识无效。');
      const runtime = await resolveRuntimeDir();
      const updated = await serial(() => deleteHistoryEntry(runtime, input.id));
      if (!updated) throw new HttpError(404, '找不到这条历史配装记录。');
      return sendJson(response, 200, updated);
    }
    if (request.method === 'POST' && url.pathname === '/api/data/refresh') {
      if (request.headers.origin !== origin || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '后台数据刷新请求必须来自本机页面。');
      }
      const input = await readRequest(request).catch(() => ({}));
      return sendJson(response, 200, await refreshActiveData({
        force: input?.force === true,
        after: input?.after,
        allowNinjaRefresh: input?.allowNinjaRefresh === true,
        roles: Array.isArray(input?.roles) ? input.roles.filter(role => role === 'current' || role === 'reference') : null,
      }));
    }
    if (request.method === 'GET' && url.pathname === '/api/trade/meta') {
      const refreshLeagues = url.searchParams.get('refreshLeagues') === '1';
      if (!refreshLeagues) await refreshLiveLeaguesIfStale(false).catch(() => {});
      return sendJson(response, 200, await getTradeMeta({ baseRoot, dataDir: dataRoot, installRoot }, { refreshLeagues }));
    }
    if (request.method === 'GET' && url.pathname === '/api/pob/versions') {
      const ctx = await tradeDataContext();
      return sendJson(response, 200, await checkPobVersions(ctx.engineDir, cli, { remote: url.searchParams.get('remote') === '1' }));
    }
    if (request.method === 'GET' && url.pathname === '/api/pob/update') {
      return sendJson(response, 200, { job: pobUpdater.getJob() });
    }
    if (request.method === 'POST' && url.pathname === '/api/pob/update') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, 'PoB2 更新请求必须来自本机页面。');
      }
      if (Object.values(listUpdateJobs()).some(job => ['running', 'applying', 'reloading'].includes(job.status))) {
        throw new HttpError(409, '请等待其他组件更新完成后再更新 PoB2。');
      }
      const running = pobUpdater.getJob();
      if (running?.status === 'running') return sendJson(response, 202, { job: running });
      let installDir;
      if (!existsSync(exe)) {
        const input = await readRequest(request);
        const path = typeof input?.installParent === 'string' && isAbsolute(input.installParent)
          ? await realpath(input.installParent).catch(() => null) : null;
        if (!path || !(await stat(path).catch(() => null))?.isDirectory()) {
          throw new HttpError(422, '首次安装请先选择存在的安装目录。');
        }
        installDir = basename(path).toLowerCase() === 'pob4agents2' ? path : join(path, 'pob4agents2');
      }
      return sendJson(response, 202, { job: pobUpdater.start(installDir) });
    }
    if (request.method === 'GET' && url.pathname === '/api/trade/data/status') {
      const remote = url.searchParams.get('remote') === '1';
      const ctx = await tradeDataContext();
      const [data, versions] = await Promise.all([
        getTradeDataStatus(ctx, { remote }),
        checkPobVersions(ctx.engineDir, cli, { remote }),
      ]);
      return sendJson(response, 200, { ...data, pob2: versions });
    }
    if (request.method === 'GET' && url.pathname === '/api/trade/rules') {
      return sendJson(response, 200, getTradeRulesSnapshot({ baseRoot, dataDir: dataRoot }));
    }
    if (request.method === 'POST' && url.pathname === '/api/trade/reload') {
      if (request.headers.origin && request.headers.origin !== origin) {
        throw new HttpError(403, '热重载请求必须来自本机页面。');
      }
      clearAffixCache();
      reloadTradeMapping();
      return sendJson(response, 200, {
        ok: true,
        meta: await getTradeMeta({ baseRoot, dataDir: dataRoot, installRoot }, { refreshLeagues: false }),
      });
    }
    if (request.method === 'GET' && url.pathname === '/api/trade/stats/search') {
      const query = url.searchParams.get('q') ?? '';
      const domain = url.searchParams.get('domain') ?? '';
      const limit = Number(url.searchParams.get('limit') || 30);
      const category = url.searchParams.get('category') || null;
      const baseName = url.searchParams.get('baseName') || null;
      const limitBaseType = url.searchParams.get('limitBaseType') === '1' || url.searchParams.get('limitBaseType') === 'true';
      const slug = url.searchParams.get('slug') || null;
      const isUnique = url.searchParams.get('isUnique') === '1' || url.searchParams.get('isUnique') === 'true';
      const ctx = { baseRoot, dataDir: dataRoot, installRoot };
      const search = { query, domain, limit, category, baseName, limitBaseType, slug, isUnique,
        offset: Number(url.searchParams.get('offset') || 0),
        statCategory: url.searchParams.get('statCategory') || '',
        affixType: url.searchParams.get('affixType') || '',
        availableOnly: url.searchParams.get('availableOnly') === '1',
        includeAffixes: url.searchParams.get('includeAffixes') === '1',
        lockPoolSlug: url.searchParams.get('lockPoolSlug') === '1',
        uniqueName: url.searchParams.get('uniqueName') || null,
      };
      const result = searchTradeStats(ctx, search);
      return sendJson(response, 200, result);
    }
    if (request.method === 'GET' && url.pathname === '/api/trade/bases') {
      const category = url.searchParams.get('category') || null;
      const subType = url.searchParams.get('subType') || null;
      const query = url.searchParams.get('q') ?? '';
      return sendJson(response, 200, queryTradeBases({ baseRoot, dataDir: dataRoot }, { category, subType, query }));
    }
    if (request.method === 'GET' && url.pathname === '/api/trade/gems/search') {
      const query = url.searchParams.get('q') ?? '';
      const category = url.searchParams.get('category') ?? '';
      const limit = Number(url.searchParams.get('limit') || 30);
      return sendJson(response, 200, searchTradeGems({ baseRoot, dataDir: dataRoot }, { query, category, limit }));
    }
    if (request.method === 'GET' && url.pathname === '/api/trade/uniques/search') {
      const query = url.searchParams.get('q') ?? '';
      const category = url.searchParams.get('category') || null;
      const limit = Number(url.searchParams.get('limit') || 20);
      return sendJson(response, 200, searchTradeUniques({ baseRoot, dataDir: dataRoot }, { query, category, limit }));
    }
    if (request.method === 'GET' && url.pathname === '/api/trade/uniques/detail') {
      const name = url.searchParams.get('name') ?? '';
      const detail = getTradeUniqueTemplate({ baseRoot, dataDir: dataRoot, installRoot }, { name });
      if (!detail) throw new HttpError(404, `暗金索引中找不到：${name}`);
      return sendJson(response, 200, detail);
    }
    if (request.method === 'POST' && url.pathname === '/api/trade/evaluate') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '词条部位评估请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request);
      return sendJson(response, 200, evaluateTradeStats(input, { baseRoot, dataDir: dataRoot, installRoot }));
    }
    if (request.method === 'POST' && url.pathname === '/api/trade/draft-passive') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '天赋市集草稿请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request);
      if (!input?.node || typeof input.node !== 'object') throw new HttpError(400, '缺少天赋节点数据 node。');
      if (!input.league) await refreshLiveLeaguesIfStale(false);
      try {
        const draft = buildTradeDraftFromPassive(input.node, {
          mode: input.mode || 'auto',
          side: input.side || 'current',
          realm: input.realm || 'intl',
          league: input.league || null,
          ctx: { baseRoot, dataDir: dataRoot, installRoot },
        });
        return sendJson(response, 200, draft);
      } catch (error) {
        if (/^该天赋|^市集词库中未找到天赋/.test(error.message)) throw new HttpError(422, error.message);
        throw error;
      }
    }
    if (request.method === 'POST' && url.pathname === '/api/trade/draft-gem') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '技能宝石市集草稿请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request);
      if (!input?.gem || typeof input.gem !== 'object') throw new HttpError(400, '缺少技能宝石数据 gem。');
      if (!input.league) await refreshLiveLeaguesIfStale(false);
      const draft = buildTradeDraftFromGem(input.gem, {
        side: input.side || 'current',
        realm: input.realm || 'intl',
        league: input.league || null,
        ctx: { baseRoot, dataDir: dataRoot, installRoot },
      });
      return sendJson(response, 200, draft);
    }
    if (request.method === 'POST' && url.pathname === '/api/trade/draft') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '市集草稿请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request);
      if (!input?.item || typeof input.item !== 'object') throw new HttpError(400, '缺少装备数据 item。');
      if (!input.league) await refreshLiveLeaguesIfStale(false);
      const draft = buildTradeDraftFromItem(input.item, {
        side: input.side || 'current',
        slotKey: input.slotKey || null,
        realm: input.realm || 'intl',
        league: input.league || null,
        relaxPct: input.relaxPct ?? 100,
        ctx: { baseRoot, dataDir: dataRoot, installRoot },
      });
      return sendJson(response, 200, draft);
    }
    if (request.method === 'GET' && url.pathname === '/api/trade/overlay-stream') {
      if (!nativeCaptureEnabled) return send(response, 204, 'text/plain', '');
      return overlayQuotes.connect(response, url.searchParams.get('realm'), url.searchParams.get('league'));
    }
    if (request.method === 'POST' && url.pathname === '/api/trade/overlay-quote') {
      if (!nativeCaptureEnabled || request.headers.origin !== origin || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '仅支持本机桌面悬浮窗查价。');
      }
      const { recordId } = await readRequest(request);
      const quote = await overlayQuotes.lookup(recordId, async (id, league) => {
        const record = await gameItemHistory.get(id);
        if (record?.source !== 'game-clipboard' || !record.item?.baseName || record.item.tradeable === false) return null;
        const ctx = { baseRoot, dataDir: dataRoot, installRoot };
        if (!league) await refreshLiveLeaguesIfStale(false).catch(() => {});
        const draft = buildTradeDraftFromItem(record.item, { realm: 'intl', league, ctx });
        return compileTradeLink(draft, ctx);
      }, response);
      return sendJson(response, 200, quote);
    }
    if (request.method === 'POST' && url.pathname === '/api/trade/overlay-prices') {
      if (!nativeCaptureEnabled || request.headers.origin !== origin || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '仅支持本机查看器返回挂牌。');
      }
      return sendJson(response, 200, { accepted: overlayQuotes.complete(await readRequest(request)) });
    }
    if (request.method === 'POST' && url.pathname === '/api/trade/listing-labels') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '挂牌词条翻译请求必须为本机 JSON 请求。');
      }
      return sendJson(response, 200, tradeListingLabels({ baseRoot, dataDir: dataRoot, installRoot,
        engineDir: enginePaths(null).engineDir }, await readRequest(request)));
    }
    if (request.method === 'POST' && url.pathname === '/api/trade/market') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '市集行情请求必须为本机 JSON 请求。');
      }
      return sendJson(response, 200, await quoteMarket(await readRequest(request), { baseRoot, dataDir: dataRoot, installRoot }));
    }
    if (request.method === 'POST' && url.pathname === '/api/trade/link') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '市集链接请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request);
      if (!input?.league) await refreshLiveLeaguesIfStale(false);
      return sendJson(response, 200, compileTradeLink(input, { baseRoot, dataDir: dataRoot, installRoot }));
    }
    if (request.method === 'POST' && url.pathname === '/api/trade/batch') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '批量市集请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request);
      if (!Array.isArray(input?.items)) throw new HttpError(400, '批量请求必须提供 items 数组。');
      if (!input.league) await refreshLiveLeaguesIfStale(false);
      return sendJson(response, 200, compileTradeBatch(input, { baseRoot, dataDir: dataRoot, installRoot }));
    }
    if (request.method === 'GET' && url.pathname === '/api/trade/wishlist') {
      const lang = url.searchParams.get('lang') || 'cn';
      return sendJson(response, 200, await listTradeWishlist({ baseRoot, dataDir: dataRoot, installRoot }, { lang }));
    }
    if (request.method === 'POST' && url.pathname === '/api/trade/wishlist') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '预购清单保存请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request);
      return sendJson(response, 200, await upsertTradeWishlistItem({ baseRoot, dataDir: dataRoot, installRoot }, input));
    }
    if (request.method === 'POST' && url.pathname === '/api/trade/wishlist/batch') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '预购清单批量导入请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request);
      if (!Array.isArray(input?.items)) throw new HttpError(400, '批量导入必须提供 items 数组。');
      return sendJson(response, 200, await importTradeWishlistBatch({ baseRoot, dataDir: dataRoot, installRoot }, input));
    }
    if (request.method === 'POST' && url.pathname === '/api/trade/wishlist/update') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '预购清单更新请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request);
      const updated = await updateTradeWishlistEntry({ baseRoot, dataDir: dataRoot, installRoot }, input);
      if (!updated) throw new HttpError(404, '找不到该预购清单条目。');
      return sendJson(response, 200, updated);
    }
    if (request.method === 'POST' && url.pathname === '/api/trade/wishlist/delete') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '预购清单删除请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request);
      return sendJson(response, 200, await deleteTradeWishlistEntries({ baseRoot, dataDir: dataRoot, installRoot }, input));
    }
    if (request.method === 'POST' && url.pathname === '/api/trade/wishlist/refresh') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '预购清单刷新请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request).catch(() => ({}));
      return sendJson(response, 200, await refreshTradeWishlistAll({ baseRoot, dataDir: dataRoot, installRoot }, input));
    }
    if (request.method === 'GET' && url.pathname === '/api/agent/adapters') {
      return sendJson(response, 200, await probeAllAdapters());
    }
    if (request.method === 'POST' && url.pathname === '/api/analysis/snapshot') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '分析快照请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request);
      const { bundle } = await serial(() => resolveAnalysisBundle(input));
      return sendJson(response, 200, bundle);
    }
    if (request.method === 'GET' && url.pathname === '/api/analysis/workspaces') {
      return sendJson(response, 200, { workspaces: await listAnalysisWorkspaces(dataRoot) });
    }
    if (request.method === 'POST' && url.pathname === '/api/analysis/workspaces') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '创建分析工区请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request);
      const adapterId = String(input?.adapter ?? 'workspace').trim().toLowerCase() || 'workspace';
      if (!getAdapter(adapterId)) throw new HttpError(400, `未知的智能体适配器：${adapterId}`);
      const { bundle, rawSources } = await serial(() => resolveAnalysisBundle(input));
      const { manifest, taskCtx } = await createAnalysisWorkspace(dataRoot, {
        origin,
        bundle,
        rawSources,
        adapterId,
      });
      const dispatch = await dispatchWithAdapter(adapterId, taskCtx, {
        dryRun: input?.dryRun !== false,
        transport: input?.transport,
        model: input?.model,
      });
      const updatedManifest = await updateWorkspaceManifest(dataRoot, manifest.taskId, {
        status: dispatch.status === 'planned' ? 'prepared' : 'dispatched',
        adapter: {
          id: adapterId,
          transport: dispatch.transport,
          dispatchStatus: dispatch.status,
          session: dispatch.session ?? null,
        },
      });
      return sendJson(response, 200, { manifest: updatedManifest ?? manifest, dispatch });
    }
    const workspaceResultMatch = url.pathname.match(/^\/api\/analysis\/workspaces\/(ana_[a-z0-9_]{6,48})\/result$/i);
    if (request.method === 'POST' && workspaceResultMatch) {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '结果回写请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request);
      const saved = await saveWorkspaceResult(dataRoot, workspaceResultMatch[1], input);
      if (!saved.ok) return sendJson(response, saved.status, { error: '分析结果校验失败。', details: saved.errors });
      return sendJson(response, 200, { manifest: saved.manifest, result: saved.result });
    }
    const workspaceGetMatch = url.pathname.match(/^\/api\/analysis\/workspaces\/(ana_[a-z0-9_]{6,48})$/i);
    if (request.method === 'GET' && workspaceGetMatch) {
      const includeSnapshot = url.searchParams.get('include') === 'snapshot';
      const data = await getAnalysisWorkspace(dataRoot, workspaceGetMatch[1], { includeSnapshot });
      if (!data) throw new HttpError(404, '找不到该分析工区。');
      return sendJson(response, 200, data);
    }
    if (request.method === 'GET' && url.pathname === '/api/crafting/prices') {
      return sendJson(response, 200, await readCraftPriceSnapshot({ dataDir: dataRoot }));
    }
    if (request.method === 'POST' && url.pathname === '/api/crafting/prices/refresh') {
      if ((request.headers.origin && request.headers.origin !== origin)
        || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '通货成交价刷新请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request).catch(() => ({}));
      const leagues = await refreshLiveLeaguesIfStale(false).catch(() => ({}));
      const league = String(input?.league || pickDefaultLeague(leagues?.intl, 'Early Access'));
      const snapshot = await refreshCraftPriceSnapshot({ dataDir: dataRoot, league, force: true });
      return sendJson(response, 200, snapshot);
    }
    if (request.method === 'POST' && url.pathname.startsWith('/api/crafting/')) {
      if (!request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '制作规划需要本机 JSON 请求。');
      }
      const input = await readRequest(request);
      const operation = url.pathname.slice('/api/crafting/'.length);
      if (!CRAFT_OPERATIONS.includes(operation)) throw new HttpError(404, '未知制作操作。');
      const output = craftWorkspace(operation, input, { rootDir: baseRoot, dataDir: dataRoot, installRoot });
      return sendJson(response, 200, output);
    }
    if (request.method === 'GET' && url.pathname === '/api/upgrade/metrics') {
      const query = url.searchParams.get('q') ?? '';
      const limit = Number(url.searchParams.get('limit') || 60);
      return sendJson(response, 200, { items: listPlannerMetrics({}, { query, limit }) });
    }
    if (request.method === 'POST' && url.pathname === '/api/upgrade/inspect') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '目标规划检视请求必须为本机 JSON 请求。');
      }
      const raw = await readRequest(request);
      const resolvedInput = await resolveProblemInputWithServerBuilds(raw?.problemInput ?? raw);
      const problem = buildRequestedUpgradeProblem(resolvedInput);
      let positionPotentials = [];
      if (raw?.includePositionPotentials !== false) {
        const tradeCtx = await tradeDataContext();
        positionPotentials = summarizePositionPotentials(problem, { rootDir: tradeCtx.baseRoot, dataDir: tradeCtx.dataDir, installRoot: tradeCtx.installRoot });
      }
      const metrics = listPlannerMetrics({
        curLedger: resolvedInput.build?.modifierLedgers?.[problem.context.weaponSet] ?? resolvedInput.build?.modifierLedger ?? resolvedInput.buildLedger ?? null,
        refLedger: resolvedInput.referenceBuild?.modifierLedgers?.[resolvedInput.referenceWeaponSet ?? problem.context.weaponSet] ?? resolvedInput.referenceBuild?.modifierLedger ?? resolvedInput.referenceLedger ?? null,
      }, { limit: 120 });
      return sendJson(response, 200, { problem, positionPotentials, metrics });
    }
    if (request.method === 'POST' && url.pathname === '/api/upgrade/solve') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '目标规划求解请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request);
      const requestId = String(input?.requestId || `upg_job_${Date.now().toString(36)}`);
      if (activeUpgradeJobs.has(requestId)) {
        activeUpgradeJobs.get(requestId).abort();
      }
      const ac = new AbortController();
      activeUpgradeJobs.set(requestId, ac);
      try {
        const resolvedInput = await resolveProblemInputWithServerBuilds(input?.problemInput ?? {});
        const tradeCtx = await tradeDataContext();
        let problem;
        let catalog;
        let truncation = null;
        let poolCoverage = null;
        let workerRes;

        if (input?.customCatalog && typeof input.customCatalog === 'object') {
          catalog = buildUpgradeCatalog(input.customCatalog);
          truncation = { anyTruncated: Boolean(input?.catalogTruncated || input.customCatalog.truncated), byPosition: {} };
          problem = buildRequestedUpgradeProblem(resolvedInput, catalog);
          workerRes = await solveUpgradesInWorker(problem, catalog, {
            ...(input?.searchLimits ?? {}),
            tradeContext: tradeCtx,
            catalogTruncated: Boolean(input?.catalogTruncated || input?.searchLimits?.catalogTruncated || truncation?.anyTruncated),
            signal: ac.signal,
          });
        } else {
          buildRequestedUpgradeProblem(resolvedInput);
          const out = await solveWithRealCatalogInWorker(
            resolvedInput,
            {
              rootDir: tradeCtx.baseRoot,
              dataDir: tradeCtx.dataDir,
              installRoot: tradeCtx.installRoot,
              ...(input?.catalogOptions ?? {}),
            },
            {
              ...(input?.searchLimits ?? {}),
              catalogTruncated: input?.catalogTruncated ?? input?.searchLimits?.catalogTruncated,
              signal: ac.signal,
            },
          );
          problem = out.problem;
          catalog = out.catalog;
          truncation = out.truncation;
          poolCoverage = out.poolCoverage;
          workerRes = out;
        }
        const solution = workerRes.result;
        const realm = input?.realm || 'intl';
        const league = input?.league || null;
        if (!league) await refreshLiveLeaguesIfStale(false).catch(() => {});
        const lang = input?.lang || 'cn';
        const tradeBatchesByPlan = {};
        if (catalog) {
          for (const p of solution?.plans ?? []) {
            tradeBatchesByPlan[p.planId] = buildTradeBatchForPlan(problem, catalog, p, {
              ctx: tradeCtx,
              realm,
              league,
              lang,
            });
          }
        }
        const cacheKey = `${problem.problemId}:${problem.revision}:${catalog?.catalogRevision || 'none'}`;
        if (catalog) putUpgradeCache(cacheKey, { problem, catalog, solution });
        return sendJson(response, 200, {
          requestId,
          cacheKey,
          cancelled: Boolean(workerRes.cancelled),
          timedOut: Boolean(workerRes.timedOut),
          problem,
          catalogMeta: { catalogRevision: catalog?.catalogRevision ?? null, truncation, poolCoverage },
          solution,
          tradeBatchesByPlan,
        });
      } finally {
        if (activeUpgradeJobs.get(requestId) === ac) activeUpgradeJobs.delete(requestId);
      }
    }
    if (request.method === 'POST' && url.pathname === '/api/upgrade/cancel') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '取消求解请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request).catch(() => ({}));
      const requestId = String(input?.requestId ?? '').trim();
      let cancelled = false;
      if (requestId && activeUpgradeJobs.has(requestId)) {
        activeUpgradeJobs.get(requestId).abort();
        cancelled = true;
      }
      return sendJson(response, 200, { ok: true, requestId: requestId || null, cancelled });
    }
    if (request.method === 'POST' && url.pathname === '/api/upgrade/revalidate') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '复验请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request);
      const cached = input?.cacheKey ? upgradeSolutionCache.get(String(input.cacheKey)) : null;
      const problem = input?.problem ?? cached?.problem;
      const catalog = input?.catalog ?? cached?.catalog;
      if (!problem || !catalog) throw new HttpError(404, '找不到该规划任务的目录缓存，请重新运行规划计算。');
      const basePlan = cached?.solution?.plans?.find(p => p.planId === input?.planId) ?? null;
      const replacements = input?.replacements ?? basePlan?.replacements;
      if (!Array.isArray(replacements)) throw new HttpError(400, '缺少 replacements 列表。');
      const thresholdOverridesByPos = input?.thresholdOverridesByPos ?? {};
      const requiredAffixIndexesByPos = input?.requiredAffixIndexesByPos ?? basePlan?.difficulty?.requiredAffixIndexesByPos ?? {};
      const reval = revalidatePlanThresholds(problem, catalog, replacements, thresholdOverridesByPos, requiredAffixIndexesByPos);
      const tradeCtx = await tradeDataContext();
      const updatedPlan = {
        planId: input?.planId || basePlan?.planId || 'revalidated',
        replacements,
        difficulty: reval.difficulty,
        validated: reval.validated,
      };
      const tradeBatch = buildTradeBatchForPlan(problem, catalog, updatedPlan, {
        ctx: tradeCtx,
        realm: input?.realm || 'intl',
        league: input?.league || null,
        lang: input?.lang || 'cn',
        thresholdOverrides: null,
      });
      return sendJson(response, 200, {
        planId: updatedPlan.planId,
        validated: reval.validated,
        difficulty: reval.difficulty,
        tradeBatch,
      });
    }
    if (request.method === 'POST' && url.pathname === '/api/upgrade/trade-draft') {
      if ((request.headers.origin && request.headers.origin !== origin) || !request.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(403, '市集草稿构建请求必须为本机 JSON 请求。');
      }
      const input = await readRequest(request);
      const cached = input?.cacheKey ? upgradeSolutionCache.get(String(input.cacheKey)) : null;
      const problem = input?.problem ?? cached?.problem;
      const catalog = input?.catalog ?? cached?.catalog;
      const plan = input?.plan ?? cached?.solution?.plans?.find(p => p.planId === input?.planId);
      if (!problem || !catalog || !plan) throw new HttpError(404, '找不到对应的方案缓存，请重新规划。');
      const tradeCtx = await tradeDataContext();
      if (!input?.league) await refreshLiveLeaguesIfStale(false).catch(() => {});
      return sendJson(response, 200, buildTradeDraftForPlanPosition(problem, catalog, plan, input?.positionId, {
        ctx: tradeCtx,
        realm: input?.realm || 'intl',
        league: input?.league || null,
        lang: input?.lang || 'cn',
        allowBroad: Boolean(input?.allowBroad),
        thresholdOverrides: input?.thresholdOverrides ?? null,
      }));
    }
    if (request.method === 'POST' && url.pathname === '/api/shutdown') {
      if (request.headers['x-server-token'] !== shutdownToken) throw new HttpError(403, '禁止操作。');
      sendJson(response, 200, { ok: true });
      overlayQuotes.close();
      setTimeout(() => server.close(() => process.exit(0)), 30);
      return;
    }
    throw new HttpError(404, '找不到该页面。');
  } catch (error) {
    if (!response.headersSent) sendJson(response, error.status ?? 500, { error: error.status ? error.message : '本地服务处理失败。' });
    if (!error.status) console.error(error.message);
  }
});
const PLANNED_RELOAD_EXIT_CODE = 75;
let reloadingApp = false;
function triggerAppReload(overlayDir, version = null) {
  if (reloadingApp) return;
  reloadingApp = true;
  if (isDesktopHost) {
    console.log('RELOAD ' + JSON.stringify({ reason: 'app-update', version, preferredPort: port }));
  }
  const finishExit = () => {
    if (!isDesktopHost) {
      const nextEntry = join(overlayDir, 'server.mjs');
      try {
        const nextEnv = {
          ...process.env,
          POB_GUIDE_PORT: String(port),
          POE2_WEB_DATA_DIR: dataRoot,
          POE2_BASE_ROOT: baseRoot,
        };
        delete nextEnv.POE2_SKIP_APP_OVERLAY;
        const child = spawn(process.execPath, [nextEntry], {
          cwd: baseRoot,
          env: nextEnv,
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
        });
        child.unref();
      } catch (err) {
        console.error('[app-reload] 拉起新版本失败:', err?.message || err);
      }
      process.exit(0);
    }
    process.exit(PLANNED_RELOAD_EXIT_CODE);
  };
  server.close(finishExit);
  server.closeAllConnections?.();
  setTimeout(finishExit, 1200).unref();
}

let retriedReplace = false;
if (!delegatedToOverlay) {
  server.on('error', async error => {
    if (error.code === 'EADDRINUSE' && shouldOpen) {
      const existing = await fetch(origin + '/api/status', { signal: AbortSignal.timeout(3000) })
        .then(response => response.json()).catch(() => null);
      if (existing?.service === 'pob2-guide') {
        if (existing.serverStamp === serverStamp) {
          console.log('Local: ' + origin);
          openPage();
          return;
        }
        if (!retriedReplace) {
          retriedReplace = true;
          try {
            const prev = JSON.parse(await readFile(stateFile, 'utf8'));
            if (prev?.token) {
              await fetch(origin + '/api/shutdown', {
                method: 'POST',
                headers: { 'X-Server-Token': prev.token },
                signal: AbortSignal.timeout(2000),
              }).catch(() => {});
              await new Promise(resolve => setTimeout(resolve, 300));
              server.listen(port, '127.0.0.1');
              return;
            }
          } catch { /* fall through */ }
          console.error('检测到旧版后端仍在 ' + origin + ' 运行，请先关闭旧的黑色启动窗口再重新双击 start.cmd。');
          process.exitCode = 1;
          return;
        }
      }
    }
    console.error(error.code === 'EADDRINUSE' ? '端口已使用，请检查 ' + origin : error.message);
    process.exitCode = 1;
  }).listen(port, '127.0.0.1', async () => {
    try {
      await mkdir(dataRoot, { recursive: true });
      await writeFile(stateFile, JSON.stringify({ pid: process.pid, port, serverStamp, token: shutdownToken }), 'utf8');
    } catch { /* ignore state write error */ }
    refreshLiveLeaguesIfStale(false).catch(() => {});
    setTimeout(() => refreshActiveData().catch(error => console.error('[background-refresh]', error.message)), 5000).unref();
    setInterval(() => {
      refreshActiveData().catch(error => console.error('[background-refresh]', error.message));
    }, ACTIVE_DATA_REFRESH_INTERVAL);
    setTimeout(() => refreshScheduledCraftPrices().catch(error => console.error('[craft-prices]', error.message)), 12000).unref();
    const craftPriceRefreshTimer = setInterval(() => {
      refreshScheduledCraftPrices().catch(error => console.error('[craft-prices]', error.message));
    }, 15 * 60_000);
    craftPriceRefreshTimer.unref();
    console.log('Local: ' + origin);
    console.log('READY ' + JSON.stringify({ origin, port, pid: process.pid, serverStamp }));
    if (shouldOpen) openPage();
  });
}
