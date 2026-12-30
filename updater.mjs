import { createHash, randomBytes } from 'node:crypto';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import { reloadArtIndex } from './art.mjs';
import { clearGemPackCache } from './l10n.mjs';
import { clearAffixCache, getL10nStatus } from './mod-affixes.mjs';
import { smartFetch } from './net-fetch.mjs';
import { probePoe2dbPatch, probePoe2dbSamples, syncL10nToDir } from './scripts/sync-poe2db.mjs';
import { buildTrade2Mapping, probeTrade2Stats } from './scripts/sync-trade2-mapping.mjs';
import { buildUniquesIndex } from './scripts/build-uniques-index.mjs';
import { buildBasesIndex } from './scripts/build-bases-index.mjs';
import { activeL10nDir, activateL10nFiles, compareL10nPatches, l10nFileCandidates, L10N_FILES, MODS_FILE, readL10nOverrides, REVIEWED_MAPPINGS_FILE, TRADE_LINKS_FILE, TRADE_MAPPING_FILE, withL10nWrite } from './l10n-store.mjs';
import { applyReviewedTranslations, buildTradeAffixLinks, decodeReviewedMappings, inspectTradeEngine, inspectPassiveTrees, passiveTreeIndexes, readTradeAffixInputs, validateTradeAffixLinks } from './trade-affix-links.mjs';
import { reloadTradeMapping, validateMappingPayload } from './trade-search.mjs';
import { validateRulesPayload } from './trade-rules.mjs';
import { reloadTreeData } from './tree.mjs';
import { activeAssetsDir, activateAssetsPackage } from './assets-store.mjs';
import { verifyReleaseManifest } from './release-signatures.mjs';
import { auditL10nFiles, assertDataAudit } from './data-audit.mjs';
import { fetchWithGithubFallback, githubMirrorBaseUrl } from './update-sources.mjs';
import { cmpSemver } from './semver.mjs';
import { desktopUpdateInfo, installDesktop } from './desktop-update.mjs';

const run = promisify(execFile);
const activeJobs = new Map();
const L10N_COMPANION_FILES = L10N_FILES.filter(file => file !== MODS_FILE && file !== 'l10n-manifest.json');

function sha256Buffer(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function inspectLocalCompanions(baseRoot, dataDir) {
  const result = {};
  for (const fileName of L10N_COMPANION_FILES) {
    const chosen = l10nFileCandidates(baseRoot, dataDir, fileName).find(([p]) => existsSync(p)) || null;
    if (!chosen) continue;
    try {
      const buf = readFileSync(chosen[0]);
      const entry = { sha256: sha256Buffer(buf), size: buf.length, source: chosen[1] };
      if (fileName === 'trade-rules.json') {
        const parsed = JSON.parse(buf.toString('utf8'));
        if (parsed?.rulesVersion) entry.version = parsed.rulesVersion;
      }
      result[fileName] = entry;
    } catch { /* ignore unreadable companion */ }
  }
  return result;
}

function updateRepo() {
  return process.env.POE2_UPDATE_REPO?.trim() || 'Rurumu0223/poe2_Web';
}

function githubHeaders() {
  const headers = { Accept: 'application/vnd.github+json' };
  const token = process.env.POE2_GITHUB_TOKEN?.trim() || process.env.GITHUB_TOKEN?.trim();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function normVer(v) {
  return String(v ?? '').trim().replace(/^v/i, '');
}

function readJsonSafe(filePath) {
  if (!filePath || !existsSync(filePath)) return null;
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

let cachedGitCommit;
function readLocalGitCommit(baseRoot) {
  if (cachedGitCommit !== undefined) return cachedGitCommit;
  cachedGitCommit = null;
  try {
    if (existsSync(join(baseRoot, '.git'))) {
      cachedGitCommit = execFileSync('git', ['-C', baseRoot, 'rev-parse', '--short', 'HEAD'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 1500,
      }).trim() || null;
    }
  } catch {
    cachedGitCommit = null;
  }
  return cachedGitCommit;
}

export function getLocalPackageVersions({ rootDir, baseRoot = rootDir, dataDir = rootDir, installRoot }) {
  const overlayManifest = readJsonSafe(join(dataDir, '.app-update', 'app-manifest.json'));
  const rootManifest = readJsonSafe(join(rootDir, 'app-manifest.json'));
  const baseManifest = readJsonSafe(join(baseRoot, 'app-manifest.json'));
  const runningOverlay = resolve(rootDir) === resolve(join(dataDir, '.app-update'));
  const appManifest = (runningOverlay ? overlayManifest : rootManifest) || overlayManifest || rootManifest || baseManifest || {};
  const appCommit = appManifest.commit || readLocalGitCommit(baseRoot);

  const l10nCacheManifest = readJsonSafe(join(activeL10nDir(dataDir), 'l10n-manifest.json'));
  const l10nBuiltinManifest = readJsonSafe(join(baseRoot, 'l10n', 'l10n-manifest.json'));
  const l10nStatus = getL10nStatus(baseRoot, installRoot, dataDir);
  const l10nManifest = (l10nStatus.source === 'cache' ? l10nCacheManifest : l10nBuiltinManifest) || l10nCacheManifest || l10nBuiltinManifest || {};
  const l10nCompanions = inspectLocalCompanions(baseRoot, dataDir);

  const assetsCacheManifest = readJsonSafe(join(activeAssetsDir(dataDir), 'assets-manifest.json'));
  const assetsBuiltinManifest = readJsonSafe(join(baseRoot, 'assets', 'assets-manifest.json'));
  const assetsUsingCache = l10nStatus.artSource === 'cache';
  const assetsManifest = (assetsUsingCache ? assetsCacheManifest : assetsBuiltinManifest) || assetsBuiltinManifest || {};

  return {
    app: {
      version: appManifest.version || '0.2.0',
      commit: appCommit || null,
      updatedAt: appManifest.updatedAt || null,
      source: runningOverlay ? 'overlay' : (overlayManifest ? 'overlay-pending' : 'builtin'),
    },
    l10n: {
      version: l10nStatus.patch || l10nManifest.patch || '1.0.0',
      dataRevision: l10nManifest.dataRevision || 0,
      sha256: l10nManifest.sha256 || null,
      rulesVersion: l10nCompanions['trade-rules.json']?.version || null,
      companions: l10nCompanions,
      slugCount: l10nStatus.slugCount ?? l10nManifest.slugCount ?? 0,
      updatedAt: l10nStatus.updatedAt || l10nManifest.updatedAt || null,
      source: l10nStatus.source || 'builtin',
    },
    assets: {
      version: assetsManifest.patch || '1.0.0',
      artCount: assetsManifest.artCount ?? l10nStatus.artCount ?? 0,
      treeVersion: assetsManifest.treeVersion || null,
      artIndex: assetsManifest.artIndex || null,
      tree: assetsManifest.tree || [],
      updatedAt: assetsManifest.updatedAt || null,
      source: assetsUsingCache ? 'cache' : 'builtin',
    },
  };
}

async function fetchJsonRemote(url, { timeoutMs = 8000, headers = {}, fallback = true } = {}) {
  const options = { timeoutMs, retries: 0, headers };
  const res = fallback
    ? await fetchWithGithubFallback(smartFetch, url, options)
    : await smartFetch(url, options);
  if (!res?.ok) return { ok: false, status: res?.status ?? 0, data: null };
  try {
    return { ok: true, status: res.status, data: JSON.parse(res.body.toString('utf8')), source: res.source };
  } catch {
    return { ok: false, status: res.status, data: null };
  }
}

function normalizeBaseUrl(baseUrl) {
  return baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
}

function releaseManifestError(manifest, kind, publicKey) {
  if (!verifyReleaseManifest(manifest, publicKey)) return '发布清单签名无效或缺失，已阻止安装。';
  if (manifest.kind !== kind || !/^[a-f0-9]{64}$/i.test(manifest.sha256 || '')) return '发布清单缺少有效的包类型或 SHA-256，已阻止安装。';
  if (kind === 'l10n' && Object.values(manifest.companions || {}).some(meta => !/^[a-f0-9]{64}$/i.test(meta?.sha256 || ''))) {
    return '发布清单的伴生文件校验值不完整，已阻止安装。';
  }
  return null;
}

function blockedRelease(target, local, releaseUrl, message) {
  return { target, label: { app: '程序本体', l10n: '汉化词库包', assets: '静态资源包' }[target],
    localVersion: local.version, localSource: local.source, remoteVersion: null,
    state: 'error', canAutoUpdate: false, downloadUrl: null, releaseUrl, securityError: message, message };
}

async function probeRemoteApp(localApp, publicKey) {
  const repo = updateRepo();
  const customBase = process.env.POE2_APP_UPDATE_URL?.trim() || null;
  const releaseUrl = 'https://github.com/' + repo + '/releases';
  const base = normalizeBaseUrl(customBase || `https://github.com/${repo}/releases/latest/download/`);
  const result = await fetchJsonRemote(base + 'app-manifest.json', { headers: customBase ? {} : githubHeaders() });
  if (result?.ok) {
    const manifest = result.data;
    const error = releaseManifestError(manifest, 'app', publicKey);
    if (error) return blockedRelease('app', localApp, releaseUrl, error);
    const remoteVer = normVer(manifest.version);
    if (!remoteVer) return blockedRelease('app', localApp, releaseUrl, '发布清单缺少有效的程序版本，已阻止安装。');
    const versionComparison = cmpSemver(localApp.version, remoteVer);
    const localNewer = versionComparison > 0;
    const sameVer = remoteVer === normVer(localApp.version)
      && (!manifest.commit || !localApp.commit || manifest.commit === localApp.commit);
    return {
      target: 'app', label: '程序本体', localVersion: localApp.version,
      localCommit: localApp.commit, localSource: localApp.source,
      remoteVersion: remoteVer, remoteCommit: manifest.commit || null,
      remoteSource: customBase ? 'custom-mirror' : result.source === 'domestic-mirror' ? 'domestic-mirror' : 'github-release',
      state: sameVer || localNewer ? 'clear' : 'outdated',
      localNewer,
      canAutoUpdate: !localNewer && Boolean(manifest.file || manifest.downloadUrl),
      downloadUrl: manifest.downloadUrl || (manifest.file ? new URL(manifest.file, base).href : null),
      sha256: manifest.sha256, manifest, signatureVerified: true, releaseUrl,
      message: localNewer ? '本机程序版本较新，已保留本机版本。'
        : sameVer ? '与远端签名版本一致' : '发现新版 v' + remoteVer,
    };
  }
  return {
    target: 'app', label: '程序本体', localVersion: localApp.version,
    localCommit: localApp.commit, localSource: localApp.source, remoteVersion: null,
    remoteSource: 'unavailable', state: 'unknown', canAutoUpdate: false,
    downloadUrl: null, releaseUrl, message: '未获取到远端程序发布清单，请稍后重新检测。',
  };
}

async function probeRemoteL10n(localL10n, publicKey, localAppVersion) {
  const repo = updateRepo();
  const configuredBase = process.env.POE2_L10N_URL?.trim() || null;
  const base = normalizeBaseUrl(configuredBase || `https://github.com/${repo}/releases/download/l10n-latest/`);
  const releaseUrl = `https://github.com/${repo}/releases/tag/l10n-latest`;

  const headers = configuredBase ? {} : githubHeaders();
  const res = await fetchJsonRemote(base + 'l10n-manifest.json', { headers });
  const remoteSource = configuredBase ? 'custom-mirror' : res.source === 'domestic-mirror' ? 'domestic-mirror' : 'github-release';

  if (res.ok) {
    const error = releaseManifestError(res.data, 'l10n', publicKey);
    if (error) return blockedRelease('l10n', localL10n, releaseUrl, error);
    const remoteVer = normVer(res.data.patch || '1.0.0');
    const localVer = normVer(localL10n.version);
    const samePatch = remoteVer === localVer;
    const sameHash = !res.data.sha256 || !localL10n.sha256 || res.data.sha256 === localL10n.sha256;
    const fileName = res.data.file || 'poe2db-mods.json.gz';
    const remoteBase = base;

    const changedCompanions = [];
    const remoteCompanions = res.data.companions && typeof res.data.companions === 'object' ? res.data.companions : null;
    if (remoteCompanions) {
      for (const [compName, compMeta] of Object.entries(remoteCompanions)) {
        const localComp = localL10n.companions?.[compName];
        const remoteCompSha = compMeta?.sha256 || null;
        const remoteCompVer = compMeta?.version || null;
        if ((remoteCompSha && localComp?.sha256 && remoteCompSha !== localComp.sha256)
          || (remoteCompSha && !localComp)
          || (remoteCompVer && localComp?.version && normVer(remoteCompVer) !== normVer(localComp.version))) {
          changedCompanions.push(compName);
        }
      }
    }

    const remoteRulesVersion = remoteCompanions?.['trade-rules.json']?.version || null;

    const remoteRevision = res.data.dataRevision || 0;
    const localRevision = localL10n.dataRevision || 0;
    const requiresAppVersion = normVer(res.data.requiresAppVersion) || null;
    const appComparison = requiresAppVersion ? compareL10nPatches(localAppVersion, requiresAppVersion) : 0;
    const blockedByApp = appComparison == null || appComparison < 0;
    const isClear = samePatch && sameHash && changedCompanions.length === 0 && remoteRevision === localRevision;
    const patchComparison = compareL10nPatches(localL10n.version, res.data.patch);
    const localNewer = patchComparison > 0 || (samePatch && (remoteRevision || localRevision
      ? localRevision > remoteRevision
      : !sameHash && Date.parse(localL10n.updatedAt) > Date.parse(res.data.updatedAt)));
    const message = localNewer
      ? '本机编年史词库较新，已保留本机版本。'
      : isClear
      ? '与远端汉化词库完全一致'
      : (!samePatch || !sameHash)
        ? `远端词库已更新（v${remoteVer}${changedCompanions.length ? `，含 ${changedCompanions.join('、')}` : ''}）`
        : `远端市集规则/索引已更新（${changedCompanions.join('、')}${remoteRulesVersion ? ` · 规则 v${remoteRulesVersion}` : ''}）`;

    return {
      target: 'l10n',
      label: '汉化词库包',
      localVersion: localL10n.version,
      localRulesVersion: localL10n.rulesVersion || null,
      localSha: localL10n.sha256 ? localL10n.sha256.slice(0, 8) : null,
      localSource: localL10n.source,
      remoteVersion: remoteVer,
      remoteDataRevision: remoteRevision,
      localDataRevision: localRevision,
      remoteRulesVersion,
      remoteSha: res.data.sha256 ? res.data.sha256.slice(0, 8) : null,
      remoteSource,
      changedCompanions,
      state: blockedByApp ? 'blocked' : isClear || localNewer ? 'clear' : 'outdated',
      localNewer,
      requiresAppVersion,
      blockedByApp,
      canAutoUpdate: !blockedByApp,
      downloadUrl: remoteBase + fileName,
      sha256: res.data.sha256 || null,
      manifest: res.data,
      signatureVerified: true,
      releaseUrl,
      message: blockedByApp
        ? `该词库需要程序本体 v${requiresAppVersion} 或更新版本，请先更新程序本体。`
        : message,
    };
  }

  return {
    target: 'l10n',
    label: '汉化词库包',
    localVersion: localL10n.version,
    localSha: localL10n.sha256 ? localL10n.sha256.slice(0, 8) : null,
    localSource: localL10n.source,
    remoteVersion: null,
    remoteSha: null,
    remoteSource: 'unavailable',
    state: 'unknown',
    canAutoUpdate: false,
    downloadUrl: null,
    releaseUrl,
    message: '未获取到远端签名词库清单，请稍后重新检测。也可通过“同步上游”直接获取编年史数据。',
  };
}

async function probeRemoteAssets(localAssets, publicKey, localAppVersion) {
  const repo = updateRepo();
  const configuredBase = process.env.POE2_ASSETS_URL?.trim() || null;
  const base = normalizeBaseUrl(configuredBase || `https://github.com/${repo}/releases/download/assets-latest/`);
  const releaseUrl = `https://github.com/${repo}/releases/tag/assets-latest`;

  const res = await fetchJsonRemote(base + 'assets-manifest.json', { headers: configuredBase ? {} : githubHeaders() });
  const remoteSource = configuredBase ? 'custom-mirror' : res.source === 'domestic-mirror' ? 'domestic-mirror' : 'github-release';

  if (res.ok) {
    const error = releaseManifestError(res.data, 'assets', publicKey);
    if (error) return blockedRelease('assets', localAssets, releaseUrl, error);
    const remoteVer = normVer(res.data.patch);
    const requiresAppVersion = normVer(res.data.requiresAppVersion) || null;
    const appComparison = requiresAppVersion ? compareL10nPatches(localAppVersion, requiresAppVersion) : 0;
    const blockedByApp = appComparison == null || appComparison < 0;
    const localVer = normVer(localAssets.version);
    const remoteFiles = [res.data.artIndex, ...(res.data.tree || [])].filter(Boolean);
    const localFiles = [localAssets.artIndex, ...localAssets.tree].filter(Boolean);
    const changedFiles = remoteFiles.filter(file => !localFiles.some(local =>
      local.file === file.file && local.sha256 === file.sha256 && local.size === file.size));
    if (remoteFiles.length) {
      changedFiles.push(...localFiles.filter(local => !remoteFiles.some(remote => remote.file === local.file)));
    }
    const sameFiles = remoteFiles.length
      ? changedFiles.length === 0
      : !res.data.updatedAt || res.data.updatedAt === localAssets.updatedAt;
    const sameVer = remoteVer === localVer
      && (!res.data.artCount || localAssets.artCount === res.data.artCount)
      && (!res.data.treeVersion || localAssets.treeVersion === res.data.treeVersion)
      && sameFiles;
    const zipFile = res.data.file || `poe2_Web-assets-${remoteVer}.zip`;
    return {
      target: 'assets',
      label: '静态资源包',
      localVersion: localAssets.version,
      localDetail: `${localAssets.artCount} 条图标索引`,
      localSource: localAssets.source,
      remoteVersion: remoteVer,
      remoteDetail: res.data.artCount ? `${res.data.artCount} 条图标索引` : null,
      remoteSource,
      changedFiles: changedFiles.map(file => file.file),
      state: blockedByApp ? 'blocked' : sameVer ? 'clear' : 'outdated',
      requiresAppVersion,
      blockedByApp,
      canAutoUpdate: !blockedByApp,
      downloadUrl: base + zipFile,
      manifest: res.data,
      signatureVerified: true,
      releaseUrl,
      message: blockedByApp
        ? `该资源包需要程序本体 v${requiresAppVersion} 或更新版本，请先更新程序本体。`
        : sameVer ? '与远端静态资源包一致' : `远端资源包已更新（v${remoteVer}）`,
    };
  }

  return {
    target: 'assets',
    label: '静态资源包',
    localVersion: localAssets.version,
    localDetail: `${localAssets.artCount} 条图标索引`,
    localSource: localAssets.source,
    remoteVersion: null,
    remoteSource: 'unavailable',
    state: 'unknown',
    canAutoUpdate: false,
    downloadUrl: null,
    releaseUrl,
    message: '未获取到远端签名资源清单，请稍后重新检测。',
  };
}

export async function checkAllUpdates(ctx) {
  const local = getLocalPackageVersions(ctx);
  const [app, l10n, assets] = await Promise.all([
    probeRemoteApp(local.app, ctx.releasePublicKey),
    probeRemoteL10n(local.l10n, ctx.releasePublicKey, local.app.version),
    probeRemoteAssets(local.assets, ctx.releasePublicKey, local.app.version),
  ]);
  return {
    checkedAt: new Date().toISOString(),
    repo: updateRepo(),
    updateSource: githubMirrorBaseUrl(),
    packages: { app, l10n, assets, ...(ctx.desktop ? { desktop: desktopUpdateInfo(ctx.desktop, app) } : {}) },
  };
}

export async function getTradeDataStatus(ctx, { remote = false } = {}) {
  const inputs = readTradeAffixInputs(ctx);
  const versions = getLocalPackageVersions(ctx);
  const [engine, upstreamPatch, samples, release, marketRemote] = await Promise.all([
    inspectTradeEngine(ctx.engineDir),
    remote ? probePoe2dbPatch({ timeoutMs: 7000, retries: 0 }).catch(() => null) : null,
    remote ? probePoe2dbSamples(inputs.mods?.payload.classes) : [],
    remote ? probeRemoteL10n(versions.l10n, ctx.releasePublicKey, versions.app.version) : null,
    remote ? probeTrade2Stats(inputs.market?.payload.stats).catch(() => null) : null,
  ]);
  const sources = inputs.links?.payload.sources;
  const indexes = passiveTreeIndexes(inputs.links?.payload);
  const trees = Object.fromEntries(Object.entries(inputs.trees).map(([version, tree]) => [version, {
    sha256: tree?.sha256 ?? null, usedByLinks: Boolean(tree && indexes[version]?.treeSha256 === tree.sha256),
    coverage: indexes[version]?.coverage ?? null,
  }]));
  const treeMatches = Object.values(trees).every(tree => tree.usedByLinks);
  const reviewedMatches = !sources?.reviewed || sources.reviewed.sha256 === inputs.reviewed?.sha256;
  const compatible = Boolean(sources && sources.mods?.sha256 === inputs.mods?.sha256 && sources.market?.sha256 === inputs.market?.sha256 && treeMatches && reviewedMatches);
  return {
    engine: engine && { ...engine, usedByLinks: engine.sha256 === sources?.engine?.sha256 },
    tree: inputs.tree && { sha256: inputs.tree.sha256, usedByLinks: treeMatches }, trees,
    poe2db: inputs.mods && { source: inputs.mods.source, patch: inputs.mods.payload.patch, updatedAt: inputs.mods.payload.updatedAt, upstreamPatch, samples,
      retainedClasses: Object.keys(inputs.mods.payload.syncStatus?.retained ?? {}) },
    market: inputs.market && { source: inputs.market.payload.source, version: inputs.market.payload.mappingVersion, updatedAt: inputs.market.payload.updatedAt, count: inputs.market.payload.stats.length, remote: marketRemote },
    release: release && { state: release.state, version: release.remoteVersion, changedCompanions: release.changedCompanions ?? [], message: release.message },
    links: inputs.links && { compatible, source: inputs.links.source, createdAt: inputs.links.payload.createdAt, coverage: inputs.links.payload.coverage },
    reviewed: inputs.reviewed && { revision: inputs.reviewed.payload.revision, reviewedAt: inputs.reviewed.payload.reviewedAt, count: Object.keys(inputs.reviewed.payload.affixes).length },
  };
}

function decodeL10nFile(file, bytes) {
  const json = JSON.parse(file.endsWith('.gz') ? gunzipSync(bytes) : bytes);
  const valid = file === MODS_FILE ? Object.keys(json.classes ?? {}).length > 0
    : file === TRADE_MAPPING_FILE ? validateMappingPayload(json)
    : file === TRADE_LINKS_FILE ? validateTradeAffixLinks(json)
    : file === REVIEWED_MAPPINGS_FILE ? Boolean(decodeReviewedMappings(bytes))
    : file === 'uniques-index.json.gz' ? Array.isArray(json.uniques)
    : file === 'bases-index.json.gz' ? Array.isArray(json.bases)
    : file === 'trade-rules.json' ? validateRulesPayload(json)
    : json && typeof json === 'object';
  if (!valid) throw new Error(`${file} 的数据格式无效。`);
  return json;
}

async function readCurrentL10n(ctx) {
  const files = new Map();
  for (const file of L10N_FILES) for (const [path] of l10nFileCandidates(ctx.baseRoot, ctx.dataDir, file)) {
    try {
      const bytes = await readFile(path);
      decodeL10nFile(file, bytes);
      files.set(file, bytes);
      break;
    } catch { /* The built-in package remains available. */ }
  }
  return files;
}

async function downloadL10nRelease(probe, files, job) {
  const base = probe.downloadUrl.replace(/\/[^/]+$/, '/');
  const headers = ['custom-mirror', 'mirror'].includes(probe.remoteSource) ? {} : githubHeaders();
  const expected = probe.manifest?.companions ?? {};
  const known = [MODS_FILE, ...L10N_COMPANION_FILES];
  job.phase = 'download';
  job.percent = 8;
  job.message = '正在下载词库与市集数据并校验完整性…';
  const downloads = await Promise.all(known.map(async file => {
    const required = file === MODS_FILE || Object.hasOwn(expected, file);
    if (!required) return null;
    const metadata = file === MODS_FILE ? { sha256: probe.sha256 } : expected[file];
    const url = file === MODS_FILE ? probe.downloadUrl : base + file;
    try {
      const response = await fetchWithGithubFallback(smartFetch, url, { timeoutMs: 45000, retries: 0, headers });
      if (!response?.ok || !response.body?.length) throw new Error('下载失败');
      if (metadata?.sha256 && sha256Buffer(response.body) !== metadata.sha256) throw new Error('SHA-256 校验失败');
      decodeL10nFile(file, response.body);
      return [file, response.body];
    } catch (error) {
      if (required) throw new Error(`${file} ${error.message}，已保留原词库。`);
      return null;
    }
  }));
  for (const downloaded of downloads) if (downloaded) files.set(...downloaded);
  if (!Object.hasOwn(expected, REVIEWED_MAPPINGS_FILE)) files.delete(REVIEWED_MAPPINGS_FILE);
  return downloads.some(entry => entry?.[0] === TRADE_LINKS_FILE);
}

async function refreshUpstreamL10n(ctx, files, job) {
  const previous = decodeL10nFile(MODS_FILE, files.get(MODS_FILE));
  const temp = await mkdtemp(join(tmpdir(), 'poe2-l10n-'));
  try {
    const synced = await syncL10nToDir(temp, {
      slugs: Object.keys(previous.classes), previousClasses: previous.classes, previousSyncStatus: previous.syncStatus,
      previousGems: previous.gems, previousItems: previous.items, previousPassives: previous.passives, requireComplete: true,
      onProgress: progress => {
        job.phase = 'sync';
        job.percent = Math.min(78, Math.round(progress.percent * 0.8));
        job.message = progress.message;
      },
    });
    files.set(MODS_FILE, await readFile(join(temp, MODS_FILE)));
    const retainedNote = synced.retained.length ? `以下部位未取得新数据，保留旧词池：${synced.retained.join('、')}。` : '';
    job.percent = 80;
    job.message = '正在同步官方市集词条元数据…';
    try {
      const previous = files.has(TRADE_MAPPING_FILE) ? decodeL10nFile(TRADE_MAPPING_FILE, files.get(TRADE_MAPPING_FILE)) : null;
      await buildTrade2Mapping({ outDir: temp, installRoot: ctx.installRoot, gamePatch: synced.patch, log: false, requireLive: true, previous });
      const bytes = await readFile(join(temp, TRADE_MAPPING_FILE));
      decodeL10nFile(TRADE_MAPPING_FILE, bytes);
      files.set(TRADE_MAPPING_FILE, bytes);
      return retainedNote || null;
    } catch (error) {
      if (!files.has(TRADE_MAPPING_FILE)) throw error;
      return retainedNote + '官方市集词条暂时无法同步，本次沿用本地官方词条快照。';
    }
  } finally {
    for (const file of [MODS_FILE, TRADE_MAPPING_FILE, 'l10n-manifest.json']) await unlink(join(temp, file)).catch(() => {});
    await rmdir(temp).catch(() => {});
  }
}

async function updateL10nFiles(ctx, mode, job) {
  return withL10nWrite(async () => {
    const files = await readCurrentL10n(ctx);
    const previousFiles = new Map(files);
    if (!files.has(MODS_FILE) || !files.has(TRADE_MAPPING_FILE)) throw new Error('缺少可用的编年史词池或官方市集词条包。');
    let updateMethod = mode;
    let marketNote = null;
    let downloadedLinks = false;
    let releaseManifest = null;
    job.phase = 'check';
    job.percent = 3;
    if (mode === 'release') {
      job.message = '正在检查远端汉化词库版本…';
      const localVersions = getLocalPackageVersions(ctx);
      const probe = await probeRemoteL10n(localVersions.l10n, ctx.releasePublicKey, localVersions.app.version);
      if (probe.securityError) throw new Error(probe.securityError);
      if (probe.blockedByApp) throw new Error(probe.message || '请先更新程序本体，再更新汉化词库。');
      if (probe.localNewer) {
        const existing = readTradeAffixInputs(ctx);
        return { updateMethod: 'unchanged', updateNote: probe.message, links: existing.links?.payload.coverage,
          ...getL10nStatus(ctx.baseRoot, ctx.installRoot, ctx.dataDir) };
      }
      if (probe.downloadUrl) {
        downloadedLinks = await downloadL10nRelease(probe, files, job);
        releaseManifest = probe.manifest;
        updateMethod = probe.remoteSource;
      } else {
        throw new Error(probe.message || '远端签名词库包暂不可用。');
      }
    } else if (mode === 'upstream') {
      marketNote = await refreshUpstreamL10n(ctx, files, job);
    }

    if (mode === 'local') {
      const mods = decodeL10nFile(MODS_FILE, files.get(MODS_FILE));
      const overrides = readL10nOverrides(ctx.dataDir, mods.updatedAt);
      if (overrides) files.set(MODS_FILE, gzipSync(JSON.stringify({ ...mods, updatedAt: overrides.updatedAt, classes: { ...mods.classes, ...overrides.classes } })));
    }
    const reviewed = decodeReviewedMappings(files.get(REVIEWED_MAPPINGS_FILE));
    if (mode !== 'release' && reviewed) {
      const source = decodeL10nFile(MODS_FILE, files.get(MODS_FILE));
      const translated = applyReviewedTranslations(source, reviewed);
      if (JSON.stringify(source) !== JSON.stringify(translated)) files.set(MODS_FILE, gzipSync(JSON.stringify(translated)));
    }
    const modsBytes = files.get(MODS_FILE);
    const marketBytes = files.get(TRADE_MAPPING_FILE);
    const treeBytesByVersion = Object.fromEntries(Object.entries(inspectPassiveTrees(ctx)).map(([version, tree]) => [version, tree?.bytes]));
    let linkData = files.has(TRADE_LINKS_FILE) ? decodeL10nFile(TRADE_LINKS_FILE, files.get(TRADE_LINKS_FILE)) : null;
    const modsAndMarketCompatible = Boolean(
      linkData
      && linkData.sources.mods?.sha256 === sha256Buffer(modsBytes)
      && linkData.sources.market?.sha256 === sha256Buffer(marketBytes),
    );
    if (downloadedLinks && !modsAndMarketCompatible) throw new Error('发布的关联包与词库版本不一致，已保留原词库。');
    const engine = await inspectTradeEngine(ctx.engineDir);
    if (mode === 'local' && !engine) throw new Error('请先配置已初始化的 PoB2 引擎，再重建关联。');
    if (engine && mode !== 'release') {
      job.phase = 'build';
      job.percent = 91;
      job.message = '正在用 PoB2 交易哈希重建词缀、中文别名与官方市集的关联…';
      const rebuilt = await buildTradeAffixLinks({ modsBytes, marketBytes, reviewedBytes: files.get(REVIEWED_MAPPINGS_FILE), engineDir: ctx.engineDir, treeBytesByVersion });
      if (rebuilt.payload.sources.engine.sha256 !== engine.sha256) throw new Error('重建期间 PoB2 数据发生变化，请完成引擎更新后重试。');
      files.set('uniques-index.json.gz', buildUniquesIndex({ engineDir: ctx.engineDir, modsBytes, marketBytes, reviewedBytes: files.get(REVIEWED_MAPPINGS_FILE) }).bytes);
      files.set('bases-index.json.gz', buildBasesIndex({ engineDir: ctx.engineDir, modsBytes }).bytes);
      const verified = await inspectTradeEngine(ctx.engineDir);
      if (verified?.sha256 !== engine.sha256) throw new Error('重建期间 PoB2 数据发生变化，请完成引擎更新后重试。');
      files.set(TRADE_LINKS_FILE, rebuilt.bytes);
      linkData = rebuilt.payload;
    } else if (!modsAndMarketCompatible) {
      files.delete(TRADE_LINKS_FILE);
      linkData = null;
    }

    job.phase = 'audit';
    job.percent = 95;
    job.message = '正在核验词条 ID、词条域、数值范围、汉化关联与匹配覆盖变化…';
    const audit = assertDataAudit(auditL10nFiles(files, { treeBytesByVersion, previousFiles,
      requireLinks: Boolean(linkData), requireTreeMatch: mode !== 'release' && Boolean(engine) }));
    const auditSummary = { schema: audit.schema, checkedAt: audit.checkedAt, checked: audit.checked, coverage: audit.coverage, warnings: audit.warnings.length,
      changes: audit.changes && { added: audit.changes.added.length, removed: audit.changes.removed.length, changed: audit.changes.changed.length } };
    files.set('data-audit.json', Buffer.from(JSON.stringify(audit, null, 2) + '\n'));
    const mods = decodeL10nFile(MODS_FILE, modsBytes);
    const companions = {};
    for (const file of L10N_COMPANION_FILES) {
      if (!files.has(file)) continue;
      companions[file] = { size: files.get(file).length, sha256: sha256Buffer(files.get(file)) };
    }
    if (files.has('trade-rules.json')) companions['trade-rules.json'].version = decodeL10nFile('trade-rules.json', files.get('trade-rules.json')).rulesVersion;
    files.set('l10n-manifest.json', Buffer.from(JSON.stringify({
      schema: 1, kind: 'l10n', patch: mods.patch, updatedAt: mods.updatedAt,
      dataRevision: releaseManifest?.dataRevision ?? reviewed?.revision ?? 0,
      slugCount: Object.keys(mods.classes).length,
      gemCount: Object.keys(mods.gems ?? {}).length,
      passiveCount: Object.keys(mods.passives ?? {}).length,
      file: MODS_FILE, size: modsBytes.length, sha256: sha256Buffer(modsBytes), companions,
      audit: auditSummary,
    }, null, 2)));
    job.phase = 'apply';
    job.percent = 97;
    job.message = '正在切换已校验的数据版本…';
    await activateL10nFiles(ctx.dataDir, files);
    if (mode === 'release') await unlink(join(ctx.dataDir, '.l10n-cache', 'overrides.json')).catch(() => {});
    clearAffixCache();
    clearGemPackCache();
    reloadTreeData();
    reloadTradeMapping();
    return { updateMethod, marketNote, audit: auditSummary, links: linkData?.coverage ?? null, ...getL10nStatus(ctx.baseRoot, ctx.installRoot, ctx.dataDir) };
  });
}

async function expandZipWindows(zipPath, destDir) {
  await mkdir(destDir, { recursive: true });
  const ps = `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory('${zipPath.replaceAll("'", "''")}', '${destDir.replaceAll("'", "''")}')`;
  await run('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true, timeout: 60_000 });
}

export async function validateAssetsPackage(directory, manifest) {
  const artFile = manifest.artIndex?.file || 'art-index.json.gz';
  if (artFile !== 'art-index.json.gz') throw new Error('资源包图标索引路径无效。');
  const entries = [{ ...manifest.artIndex, file: artFile }, ...(manifest.tree || [])];
  if (manifest.treeVersion) {
    for (const name of ['data.json.gz', 'frame.webp', 'mastery-effect-active.webp', 'skills.webp']) {
      if (!entries.some(entry => entry.file === `tree/${manifest.treeVersion}/${name}`)) {
        throw new Error(`资源包缺少天赋资源 ${name}。`);
      }
    }
  }
  for (const entry of entries) {
    if (entry.file !== artFile && !/^tree\/\d+_\d+(?:_\d+)?\/(?:data\.json\.gz|frame\.webp|mastery-effect-active\.webp|skills\.webp)$/.test(entry.file)) {
      throw new Error('资源包文件路径无效。');
    }
    const bytes = await readFile(join(directory, entry.file));
    if (entry.size != null && bytes.length !== entry.size) throw new Error(`${entry.file} 大小校验失败。`);
    if (entry.sha256 && sha256Buffer(bytes) !== entry.sha256) throw new Error(`${entry.file} SHA-256 校验失败。`);
    if (entry.file.endsWith('.gz')) {
      const payload = JSON.parse(gunzipSync(bytes));
      if (entry.file === artFile) {
        const count = Object.keys(payload?.art ?? {}).length;
        if (!count || (manifest.artCount != null && count !== manifest.artCount)
          || !Object.values(payload.art).every(path => typeof path === 'string' && path.length > 0)) {
          throw new Error('资源包图标索引内容无效。');
        }
      } else {
        const nodes = payload?.data?.nodes;
        const hasConnections = Object.values(nodes ?? {}).some(node =>
          Array.isArray(node?.out) || Array.isArray(node?.in) || Array.isArray(node?.connections));
        const hasEdges = Array.isArray(payload?.data?.edges) || hasConnections;
        if (!Object.keys(nodes ?? {}).length || !hasEdges
          || !Object.keys(payload?.skills ?? {}).length
          || !Object.keys(payload?.masteries ?? {}).length
          || !Object.keys(payload?.frames ?? {}).length) {
          throw new Error('资源包天赋树数据无效。');
        }
      }
    } else if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') {
      throw new Error(`${entry.file} 图集格式无效。`);
    }
  }
}

async function findExtractedRoot(dir, requiredFile) {
  if (existsSync(join(dir, requiredFile))) return dir;
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const sub = join(dir, entry.name);
    if (existsSync(join(sub, requiredFile))) return sub;
  }
  return null;
}

const isFileBusy = error => ['EBUSY', 'EPERM', 'EACCES'].includes(error?.code);

async function moveAppPath(from, to) {
  const waits = [60, 150, 300, 500];
  for (let attempt = 0; ; attempt++) {
    try {
      return await rename(from, to);
    } catch (error) {
      if (!isFileBusy(error) || attempt >= waits.length) throw error;
      await delay(waits[attempt]);
    }
  }
}

// All moves stay on the data volume. Never recursively remove the running overlay.
async function activateAppOverlay(dataDir, staged, work) {
  const overlay = join(dataDir, '.app-update');
  const previous = join(dataDir, '.app-update-prev');
  const old = join(work, 'old');
  const undo = [];
  const move = async (from, to) => {
    await moveAppPath(from, to);
    undo.push([to, from]);
  };
  try {
    const installed = existsSync(overlay);
    // A failed legacy update may have left an empty overlay and a usable backup.
    const keepOld = installed && existsSync(join(overlay, 'server.mjs'))
      && existsSync(join(overlay, 'dist', 'index.html')) && readJsonSafe(join(overlay, 'app-manifest.json'))?.version;
    if (keepOld && existsSync(previous)) await move(previous, join(work, 'previous'));

    let inPlace = false;
    if (installed) {
      try {
        await move(overlay, old);
      } catch (error) {
        if (!isFileBusy(error)) throw error;
        // Older workers can hold the root as their Windows working directory.
        // Swap each child in place, leaving the version marker until last.
        inPlace = true;
        await mkdir(old);
        const before = new Set(await readdir(overlay));
        const after = new Set(await readdir(staged));
        const names = new Set([...before, ...after]);
        for (const name of ['server.mjs', 'app-manifest.json']) {
          names.delete(name);
          names.add(name);
        }
        for (const name of names) {
          if (before.has(name)) await move(join(overlay, name), join(old, name));
          if (after.has(name)) await move(join(staged, name), join(overlay, name));
        }
      }
    }
    if (!inPlace) await move(staged, overlay);
    if (keepOld) await move(old, previous);
    return overlay;
  } catch (error) {
    let recoveryError;
    for (const [from, to] of undo.reverse()) {
      try { await moveAppPath(from, to); } catch (cause) { recoveryError ??= cause; }
    }
    if (recoveryError) {
      throw Object.assign(new Error(`本体切换失败，旧版未能完全恢复。已保留恢复文件：${work}。请勿删除此目录。`,
        { cause: recoveryError }), { preserveWork: true });
    }
    if (isFileBusy(error)) {
      throw new Error('程序目录被占用或没有写入权限，已保留原版本。请关闭占用该目录的程序后重试更新。', { cause: error });
    }
    throw error;
  }
}

async function installAppUpdate(dataDir, bytes, probe, local, job) {
  const temp = join(dataDir, '.app-update-tmp');
  await mkdir(temp, { recursive: true });
  const work = await mkdtemp(join(temp, 'install-'));
  let preserveWork = false;
  try {
    const zipPath = join(work, 'app.zip');
    const extractDir = join(work, 'extracted');
    await writeFile(zipPath, bytes);
    await expandZipWindows(zipPath, extractDir);
    const staged = await findExtractedRoot(extractDir, 'server.mjs');
    if (!staged || !existsSync(join(staged, 'dist', 'index.html'))) {
      throw new Error('下载的本体包不完整（缺少 server.mjs 或 dist/index.html），已中止更新。');
    }
    job.phase = 'verify';
    job.percent = 88;
    job.message = '正在校验新版服务端语法…';
    await run(process.execPath, ['--check', join(staged, 'server.mjs')], { windowsHide: true, timeout: 10_000 });
    const stagedManifest = readJsonSafe(join(staged, 'app-manifest.json')) || {};
    const manifest = {
      kind: 'app',
      schema: 1,
      ...stagedManifest,
      version: probe.remoteVersion || stagedManifest.version || local.app.version,
      commit: probe.remoteCommit || stagedManifest.commit || null,
      updatedAt: new Date().toISOString(),
    };
    await writeFile(join(staged, 'app-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    job.phase = 'apply';
    job.percent = 95;
    job.message = '正在切换至新版本覆盖层…';
    const overlayDir = await activateAppOverlay(dataDir, staged, work);
    return { version: manifest.version, overlayDir };
  } catch (error) {
    preserveWork = error.preserveWork;
    throw error;
  } finally {
    if (!preserveWork) {
      await rm(work, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
      await rmdir(temp).catch(() => {});
    }
  }
}

function createJob(target) {
  const job = {
    jobId: `upd_${target}_${Date.now().toString(36)}_${randomBytes(2).toString('hex')}`,
    target,
    status: 'running',
    phase: 'init',
    percent: 0,
    receivedBytes: 0,
    totalBytes: null,
    message: '正在准备更新…',
    autoReload: null,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    result: null,
    error: null,
  };
  activeJobs.set(target, job);
  return job;
}

export function getUpdateJob(target) {
  return activeJobs.get(target) ?? null;
}

export function listUpdateJobs() {
  return Object.fromEntries([...activeJobs.entries()]);
}

export function startUpdateJob(target, ctx, { onAppUpdated, l10nMode = 'release' } = {}) {
  if (!['app', 'desktop', 'l10n', 'assets'].includes(target)) {
    throw new Error(`不支持的更新目标：${target}`);
  }
  const existing = activeJobs.get(target);
  if (existing && (existing.status === 'running' || existing.status === 'applying' || existing.status === 'reloading')) {
    return existing;
  }

  const job = createJob(target);

  (async () => {
    try {
      const { rootDir, baseRoot = rootDir, dataDir = rootDir, installRoot } = ctx;

      if (target === 'desktop') {
        if (ctx.desktop?.mode !== 'installed') throw new Error('请在 Windows 安装版内更新桌面程序。');
        const localApp = getLocalPackageVersions(ctx).app;
        return await installDesktop({
          baseRoot, dataDir, localApp, releasePublicKey: ctx.releasePublicKey,
          async getRelease(version, name, onProgress) {
            // Follow the already installed app, even if Latest changes during the restart.
            const base = normalizeBaseUrl(process.env.POE2_APP_UPDATE_URL?.trim()
              || 'https://github.com/' + updateRepo() + '/releases/download/v' + version + '/');
            const res = await fetchWithGithubFallback(smartFetch, new URL(name, base).href, {
              timeoutMs: onProgress ? 180_000 : 15_000, retries: 1, onProgress,
            });
            if (!res?.ok) throw new Error('获取桌面更新失败（HTTP ' + (res?.status || 'ERR') + '）。');
            return res.body;
          },
        }, job);
      }

      if (target === 'l10n') {
        const result = await updateL10nFiles({ rootDir, baseRoot, dataDir, installRoot, engineDir: ctx.engineDir, releasePublicKey: ctx.releasePublicKey }, l10nMode, job);
        job.status = 'done';
        job.phase = 'done';
        job.percent = 100;
        job.autoReload = 'data';
        job.finishedAt = new Date().toISOString();
        job.result = result;
        const note = result.marketNote ? ` ${result.marketNote}` : '';
        job.message = result.updateNote || `词库已生效，已关联 ${result.links?.linked ?? 0} 条词缀记录。${note}`;
        return;
      }

      if (target === 'assets') {
        job.phase = 'check';
        job.percent = 4;
        job.message = '正在检查远端静态资源包…';
        const local = getLocalPackageVersions(ctx);
        const probe = await probeRemoteAssets(local.assets, ctx.releasePublicKey, local.app.version);
        if (probe.blockedByApp) throw new Error(probe.message || '请先更新程序本体，再更新静态资源。');
        if (!probe.downloadUrl) {
          throw new Error(probe.message || '当前没有可自动下载的远端资源包地址。');
        }
        job.phase = 'download';
        job.message = `正在下载静态资源包 v${probe.remoteVersion || ''}…`;
        const res = await fetchWithGithubFallback(smartFetch, probe.downloadUrl, {
          timeoutMs: 90_000,
          retries: 1,
          headers: probe.remoteSource === 'custom-mirror' ? {} : githubHeaders(),
          onProgress: ({ receivedBytes, totalBytes, percent }) => {
            job.receivedBytes = receivedBytes;
            job.totalBytes = totalBytes;
            if (percent != null) job.percent = Math.min(78, Math.max(6, Math.round(percent * 0.72) + 6));
          },
        });
        if (!res?.ok) throw new Error(`下载静态资源包失败（HTTP ${res?.status ?? 'ERR'}）`);
        if (probe.manifest?.sha256 && sha256Buffer(res.body) !== probe.manifest.sha256) {
          throw new Error('静态资源压缩包 SHA-256 校验失败。');
        }

        job.phase = 'extract';
        job.percent = 84;
        job.message = '正在解压并校验资源包…';
        const tmpBase = join(dataDir, '.assets-update-tmp');
        const zipPath = join(tmpBase, 'assets.zip');
        const extractDir = join(tmpBase, 'extracted');
        try {
          await rm(tmpBase, { recursive: true, force: true });
          await mkdir(tmpBase, { recursive: true });
          await writeFile(zipPath, res.body);
          await expandZipWindows(zipPath, extractDir);

          const extractedRoot = await findExtractedRoot(extractDir, 'art-index.json.gz');
          if (!extractedRoot) throw new Error('资源包缺少 art-index.json.gz，已中止安装。');
          await validateAssetsPackage(extractedRoot, probe.manifest);

          job.phase = 'apply';
          job.percent = 94;
          job.message = '正在热加载新静态资源包…';
          await activateAssetsPackage(dataDir, extractedRoot, probe.manifest);
        } finally {
          await rm(tmpBase, { recursive: true, force: true }).catch(() => {});
        }

        reloadArtIndex();
        reloadTreeData();
        reloadTradeMapping();
        job.status = 'done';
        job.phase = 'done';
        job.percent = 100;
        job.autoReload = 'data';
        job.finishedAt = new Date().toISOString();
        job.result = { version: probe.remoteVersion };
        job.message = `静态资源包已更新至 v${probe.remoteVersion || ''}，正在自动重新加载资源…`;
        return;
      }

      if (target === 'app') {
        job.phase = 'check';
        job.percent = 4;
        job.message = '正在检查远端程序本体版本…';
        const local = getLocalPackageVersions(ctx);
        const probe = await probeRemoteApp(local.app, ctx.releasePublicKey);
        if (probe.localNewer) throw new Error(probe.message || '本机程序版本高于远端版本，已阻止降级安装。');
        if (!probe.downloadUrl) {
          throw new Error(probe.message || '当前未找到可下载的本体更新包（poe2_Web-app-*.zip）。');
        }

        job.phase = 'download';
        job.message = `正在下载程序本体 v${probe.remoteVersion || ''}…`;
        const res = await fetchWithGithubFallback(smartFetch, probe.downloadUrl, {
          timeoutMs: 90_000,
          retries: 1,
          headers: probe.remoteSource === 'custom-mirror' ? {} : githubHeaders(),
          onProgress: ({ receivedBytes, totalBytes, percent }) => {
            job.receivedBytes = receivedBytes;
            job.totalBytes = totalBytes;
            if (percent != null) job.percent = Math.min(72, Math.max(6, Math.round(percent * 0.66) + 6));
          },
        });
        if (!res?.ok) throw new Error(`下载程序本体失败（HTTP ${res?.status ?? 'ERR'}）`);

        if (probe.sha256) {
          const actual = createHash('sha256').update(res.body).digest('hex');
          if (actual !== probe.sha256) throw new Error('程序本体压缩包 SHA-256 校验失败，已中止更新。');
        }

        job.phase = 'extract';
        job.percent = 78;
        job.message = '正在解压新版程序本体…';
        const result = await installAppUpdate(dataDir, res.body, probe, local, job);

        job.status = 'reloading';
        job.phase = 'reloading';
        job.percent = 100;
        job.autoReload = 'restart';
        job.finishedAt = new Date().toISOString();
        job.result = result;
        job.message = `程序本体 v${result.version} 已就绪，正在自动重启服务并加载新版本…`;

        if (typeof onAppUpdated === 'function') {
          setTimeout(() => onAppUpdated(result), 400);
        }
      }
    } catch (error) {
      job.status = 'error';
      job.phase = 'error';
      job.finishedAt = new Date().toISOString();
      job.error = error?.message || '更新失败，请检查网络或远端配置。';
      job.message = job.error;
    }
  })();

  return job;
}
