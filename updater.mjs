import { createHash, randomBytes } from 'node:crypto';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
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
import { activeL10nDir, activateL10nFiles, compareL10nPatches, l10nFileCandidates, L10N_FILES, MODS_FILE, readL10nOverrides, TRADE_LINKS_FILE, TRADE_MAPPING_FILE, withL10nWrite } from './l10n-store.mjs';
import { buildTradeAffixLinks, inspectTradeEngine, inspectTreeData, readTradeAffixInputs, validateTradeAffixLinks } from './trade-affix-links.mjs';
import { reloadTradeMapping, validateMappingPayload } from './trade-search.mjs';
import { validateRulesPayload } from './trade-rules.mjs';
import { reloadTreeData } from './tree.mjs';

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

  const assetsCacheManifest = readJsonSafe(join(dataDir, '.assets-cache', 'assets-manifest.json'));
  const assetsBuiltinManifest = readJsonSafe(join(baseRoot, 'assets', 'assets-manifest.json'));
  const assetsUsingCache = existsSync(join(dataDir, '.assets-cache', 'art-index.json.gz'));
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
      sha256: l10nManifest.sha256 || null,
      rulesVersion: l10nCompanions['trade-rules.json']?.version || null,
      companions: l10nCompanions,
      slugCount: l10nStatus.slugCount ?? l10nManifest.slugCount ?? 0,
      updatedAt: l10nStatus.updatedAt || l10nManifest.updatedAt || null,
      source: l10nStatus.source || 'builtin',
    },
    assets: {
      version: assetsManifest.patch || '1.0.0',
      artCount: l10nStatus.artCount ?? assetsManifest.artCount ?? 0,
      updatedAt: assetsManifest.updatedAt || null,
      source: assetsUsingCache ? 'cache' : 'builtin',
    },
  };
}

async function fetchJsonRemote(url, { timeoutMs = 8000, headers = {} } = {}) {
  const res = await smartFetch(url, { timeoutMs, retries: 0, headers });
  if (!res?.ok) return { ok: false, status: res?.status ?? 0, data: null };
  try {
    return { ok: true, status: res.status, data: JSON.parse(res.body.toString('utf8')) };
  } catch {
    return { ok: false, status: res.status, data: null };
  }
}

function normalizeBaseUrl(baseUrl) {
  return baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
}

async function probeRemoteApp(localApp) {
  const repo = updateRepo();
  const customBase = process.env.POE2_APP_UPDATE_URL?.trim();
  const releasePage = `https://github.com/${repo}/releases`;

  if (customBase) {
    const base = normalizeBaseUrl(customBase);
    const res = await fetchJsonRemote(base + 'app-manifest.json', { headers: githubHeaders() });
    if (res.ok && res.data?.version) {
      const remoteVer = normVer(res.data.version);
      const localVer = normVer(localApp.version);
      const sameVer = remoteVer === localVer && (!res.data.commit || !localApp.commit || res.data.commit === localApp.commit);
      return {
        target: 'app',
        label: '程序本体',
        localVersion: localApp.version,
        localCommit: localApp.commit,
        localSource: localApp.source,
        remoteVersion: remoteVer,
        remoteCommit: res.data.commit || null,
        remoteSource: 'mirror',
        state: sameVer ? 'clear' : 'outdated',
        canAutoUpdate: Boolean(res.data.file || res.data.downloadUrl),
        downloadUrl: res.data.downloadUrl || (res.data.file ? base + res.data.file : null),
        sha256: res.data.sha256 || null,
        releaseUrl: res.data.releaseUrl || releasePage,
        message: sameVer ? '与远端版本一致' : `发现新版本 v${remoteVer}`,
      };
    }
  }

  // 1. Check GitHub Releases Latest
  const ghLatest = await fetchJsonRemote(`https://api.github.com/repos/${repo}/releases/latest`, { headers: githubHeaders() });
  if (ghLatest.ok && ghLatest.data?.tag_name) {
    const remoteVer = normVer(ghLatest.data.tag_name);
    const localVer = normVer(localApp.version);
    const assets = Array.isArray(ghLatest.data.assets) ? ghLatest.data.assets : [];
    const appZipAsset = assets.find(a => /poe2_Web-app-.*\.zip$/i.test(a.name))
      || assets.find(a => /app.*\.zip$/i.test(a.name));
    const sameVer = remoteVer === localVer;
    return {
      target: 'app',
      label: '程序本体',
      localVersion: localApp.version,
      localCommit: localApp.commit,
      localSource: localApp.source,
      remoteVersion: remoteVer,
      remoteCommit: null,
      remoteSource: 'github-release',
      state: sameVer ? 'clear' : 'outdated',
      canAutoUpdate: Boolean(appZipAsset?.browser_download_url),
      downloadUrl: appZipAsset?.browser_download_url || null,
      releaseUrl: ghLatest.data.html_url || releasePage,
      message: sameVer
        ? '与 GitHub Latest Release 版本一致'
        : (appZipAsset ? `发现 GitHub 新版 v${remoteVer}，可直接下载并自动热加载` : `发现 GitHub 新版 v${remoteVer}（Release 未附带 app.zip，请前往发布页下载）`),
    };
  }

  // 2. Fallback: raw app-manifest.json on main branch
  const rawRes = await fetchJsonRemote(`https://raw.githubusercontent.com/${repo}/main/app-manifest.json`, { headers: githubHeaders() });
  if (rawRes.ok && rawRes.data?.version) {
    const remoteVer = normVer(rawRes.data.version);
    const localVer = normVer(localApp.version);
    const sameVer = remoteVer === localVer;
    return {
      target: 'app',
      label: '程序本体',
      localVersion: localApp.version,
      localCommit: localApp.commit,
      localSource: localApp.source,
      remoteVersion: remoteVer,
      remoteCommit: rawRes.data.commit || null,
      remoteSource: 'github-main',
      state: sameVer ? 'clear' : 'outdated',
      canAutoUpdate: false,
      downloadUrl: null,
      releaseUrl: releasePage,
      message: sameVer ? '与 Git main 分支版本一致' : `Git main 已有新版 v${remoteVer}`,
    };
  }

  return {
    target: 'app',
    label: '程序本体',
    localVersion: localApp.version,
    localCommit: localApp.commit,
    localSource: localApp.source,
    remoteVersion: null,
    remoteCommit: null,
    remoteSource: 'unavailable',
    state: 'unknown',
    canAutoUpdate: false,
    downloadUrl: null,
    releaseUrl: releasePage,
    message: ghLatest.status === 404
      ? 'GitHub 仓库当前为私有或尚未发布 Latest Release（可公开仓库 / 配置 POE2_GITHUB_TOKEN / 或使用 POE2_APP_UPDATE_URL）'
      : `无法连接 Git 远端检查版本（HTTP ${ghLatest.status || 'ERR'}）`,
  };
}

async function probeRemoteL10n(localL10n) {
  const repo = updateRepo();
  const base = normalizeBaseUrl(process.env.POE2_L10N_URL?.trim() || `https://github.com/${repo}/releases/download/l10n-latest/`);
  const releaseUrl = `https://github.com/${repo}/releases/tag/l10n-latest`;

  const headers = process.env.POE2_L10N_URL?.trim() ? {} : githubHeaders();
  let res = await fetchJsonRemote(base + 'l10n-manifest.json', { headers });
  let remoteSource = process.env.POE2_L10N_URL?.trim() ? 'mirror' : 'github-release';

  if (!res.ok && !process.env.POE2_L10N_URL?.trim()) {
    const raw = await fetchJsonRemote(`https://raw.githubusercontent.com/${repo}/main/l10n/l10n-manifest.json`, { headers: githubHeaders() });
    if (raw.ok) {
      res = raw;
      remoteSource = 'github-main';
    }
  }

  if (res.ok && (res.data?.patch || res.data?.sha256)) {
    const remoteVer = normVer(res.data.patch || '1.0.0');
    const localVer = normVer(localL10n.version);
    const samePatch = remoteVer === localVer;
    const sameHash = !res.data.sha256 || !localL10n.sha256 || res.data.sha256 === localL10n.sha256;
    const fileName = res.data.file || 'poe2db-mods.json.gz';
    const remoteBase = remoteSource === 'github-main'
      ? `https://raw.githubusercontent.com/${repo}/main/l10n/`
      : base;

    const changedCompanions = [];
    const remoteCompanions = res.data.companions && typeof res.data.companions === 'object' ? res.data.companions : null;
    if (remoteCompanions) {
      for (const [compName, compMeta] of Object.entries(remoteCompanions)) {
        if (compName === TRADE_LINKS_FILE && localL10n.companions?.[compName]?.source === 'cache') continue;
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

    // Even if a mirror updates trade-rules.json independently without bumping l10n-manifest.json, probe trade-rules.json directly
    let remoteRulesVersion = remoteCompanions?.['trade-rules.json']?.version || null;
    if (!changedCompanions.includes('trade-rules.json')) {
      try {
        const rulesRes = await smartFetch(remoteBase + 'trade-rules.json', { timeoutMs: 5000, retries: 0, headers });
        if (rulesRes?.ok && rulesRes.body?.length) {
          const parsedRules = JSON.parse(rulesRes.body.toString('utf8'));
          const remoteRulesSha = sha256Buffer(rulesRes.body);
          if (parsedRules?.rulesVersion) remoteRulesVersion = parsedRules.rulesVersion;
          const localRules = localL10n.companions?.['trade-rules.json'];
          if ((localRules?.sha256 && remoteRulesSha !== localRules.sha256)
            || (!localRules)
            || (remoteRulesVersion && localRules?.version && normVer(remoteRulesVersion) !== normVer(localRules.version))) {
            changedCompanions.push('trade-rules.json');
          }
        }
      } catch { /* older releases may not publish trade-rules.json separately */ }
    }

    const isClear = samePatch && sameHash && changedCompanions.length === 0;
    const patchComparison = compareL10nPatches(localL10n.version, res.data.patch);
    const localNewer = patchComparison > 0 || (samePatch && !sameHash && Date.parse(localL10n.updatedAt) > Date.parse(res.data.updatedAt));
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
      remoteRulesVersion,
      remoteSha: res.data.sha256 ? res.data.sha256.slice(0, 8) : null,
      remoteSource,
      changedCompanions,
      state: isClear || localNewer ? 'clear' : 'outdated',
      localNewer,
      canAutoUpdate: true,
      downloadUrl: remoteBase + fileName,
      sha256: res.data.sha256 || null,
      manifest: res.data,
      releaseUrl,
      message,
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
    canAutoUpdate: true,
    downloadUrl: null,
    releaseUrl,
    message: '未获取到 Git 远端词库版本（仓库私有或未发 l10n-latest）；仍可直接点击更新以直连流放编年史同步',
  };
}

async function probeRemoteAssets(localAssets) {
  const repo = updateRepo();
  const base = normalizeBaseUrl(process.env.POE2_ASSETS_URL?.trim() || `https://github.com/${repo}/releases/download/assets-latest/`);
  const releaseUrl = `https://github.com/${repo}/releases/tag/assets-latest`;

  let res = await fetchJsonRemote(base + 'assets-manifest.json', { headers: githubHeaders() });
  let remoteSource = process.env.POE2_ASSETS_URL?.trim() ? 'mirror' : 'github-release';

  if (!res.ok && !process.env.POE2_ASSETS_URL?.trim()) {
    const raw = await fetchJsonRemote(`https://raw.githubusercontent.com/${repo}/main/assets/assets-manifest.json`, { headers: githubHeaders() });
    if (raw.ok) {
      res = raw;
      remoteSource = 'github-main';
    }
  }

  if (res.ok && res.data?.patch) {
    const remoteVer = normVer(res.data.patch);
    const localVer = normVer(localAssets.version);
    const sameVer = remoteVer === localVer && (!res.data.artCount || localAssets.artCount >= res.data.artCount);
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
      state: sameVer ? 'clear' : 'outdated',
      canAutoUpdate: remoteSource !== 'github-main',
      downloadUrl: remoteSource === 'github-main' ? null : base + zipFile,
      manifest: res.data,
      releaseUrl,
      message: sameVer ? '与远端静态资源包一致' : `远端资源包已更新（v${remoteVer}）`,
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
    message: '未获取到 Git 远端资源包版本（仓库私有或未发 assets-latest）',
  };
}

export async function checkAllUpdates(ctx) {
  const local = getLocalPackageVersions(ctx);
  const [app, l10n, assets] = await Promise.all([
    probeRemoteApp(local.app),
    probeRemoteL10n(local.l10n),
    probeRemoteAssets(local.assets),
  ]);
  return {
    checkedAt: new Date().toISOString(),
    repo: updateRepo(),
    packages: { app, l10n, assets },
  };
}

export async function getTradeDataStatus(ctx, { remote = false } = {}) {
  const inputs = readTradeAffixInputs(ctx);
  const versions = getLocalPackageVersions(ctx);
  const [engine, upstreamPatch, samples, release, marketRemote] = await Promise.all([
    inspectTradeEngine(ctx.engineDir),
    remote ? probePoe2dbPatch({ timeoutMs: 7000, retries: 0 }).catch(() => null) : null,
    remote ? probePoe2dbSamples(inputs.mods?.payload.classes) : [],
    remote ? probeRemoteL10n(versions.l10n) : null,
    remote ? probeTrade2Stats(inputs.market?.payload.stats).catch(() => null) : null,
  ]);
  const sources = inputs.links?.payload.sources;
  const hasPassives = Boolean(inputs.links?.payload?.passives && Object.keys(inputs.links.payload.passives).length);
  const treeMatches = sources?.tree?.sha256
    ? Boolean(inputs.tree && sources.tree.sha256 === inputs.tree.sha256)
    : !hasPassives;
  const compatible = Boolean(sources && sources.mods?.sha256 === inputs.mods?.sha256 && sources.market?.sha256 === inputs.market?.sha256 && treeMatches);
  return {
    engine: engine && { ...engine, usedByLinks: engine.sha256 === sources?.engine?.sha256 },
    tree: inputs.tree && { sha256: inputs.tree.sha256, usedByLinks: treeMatches },
    poe2db: inputs.mods && { source: inputs.mods.source, patch: inputs.mods.payload.patch, updatedAt: inputs.mods.payload.updatedAt, upstreamPatch, samples },
    market: inputs.market && { source: inputs.market.payload.source, version: inputs.market.payload.mappingVersion, updatedAt: inputs.market.payload.updatedAt, count: inputs.market.payload.stats.length, remote: marketRemote },
    release: release && { state: release.state, version: release.remoteVersion, changedCompanions: release.changedCompanions ?? [], message: release.message },
    links: inputs.links && { compatible, source: inputs.links.source, createdAt: inputs.links.payload.createdAt, coverage: inputs.links.payload.coverage },
  };
}

function decodeL10nFile(file, bytes) {
  const json = JSON.parse(file.endsWith('.gz') ? gunzipSync(bytes) : bytes);
  const valid = file === MODS_FILE ? Object.keys(json.classes ?? {}).length > 0
    : file === TRADE_MAPPING_FILE ? validateMappingPayload(json)
    : file === TRADE_LINKS_FILE ? validateTradeAffixLinks(json)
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
  const headers = probe.remoteSource === 'mirror' ? {} : githubHeaders();
  const expected = probe.manifest?.companions ?? {};
  const known = [MODS_FILE, ...L10N_COMPANION_FILES];
  job.phase = 'download';
  job.percent = 8;
  job.message = '正在下载词库与市集数据并校验完整性…';
  const downloads = await Promise.all(known.map(async file => {
    const required = file === MODS_FILE || Object.hasOwn(expected, file);
    const metadata = file === MODS_FILE ? { sha256: probe.sha256 } : expected[file];
    const url = file === MODS_FILE ? probe.downloadUrl : base + file;
    try {
      const response = await smartFetch(url, { timeoutMs: 45000, retries: 0, headers });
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
  return downloads.some(entry => entry?.[0] === TRADE_LINKS_FILE);
}

async function refreshUpstreamL10n(ctx, files, job) {
  const previous = decodeL10nFile(MODS_FILE, files.get(MODS_FILE));
  const temp = await mkdtemp(join(tmpdir(), 'poe2-l10n-'));
  try {
    const synced = await syncL10nToDir(temp, {
      slugs: Object.keys(previous.classes), previousGems: previous.gems, previousItems: previous.items, previousPassives: previous.passives, requireComplete: true,
      onProgress: progress => {
        job.phase = 'sync';
        job.percent = Math.min(78, Math.round(progress.percent * 0.8));
        job.message = progress.message;
      },
    });
    files.set(MODS_FILE, await readFile(join(temp, MODS_FILE)));
    job.percent = 80;
    job.message = '正在同步官方市集词条元数据…';
    try {
      const previous = files.has(TRADE_MAPPING_FILE) ? decodeL10nFile(TRADE_MAPPING_FILE, files.get(TRADE_MAPPING_FILE)) : null;
      await buildTrade2Mapping({ outDir: temp, installRoot: ctx.installRoot, gamePatch: synced.patch, log: false, requireLive: true, previous });
      const bytes = await readFile(join(temp, TRADE_MAPPING_FILE));
      decodeL10nFile(TRADE_MAPPING_FILE, bytes);
      files.set(TRADE_MAPPING_FILE, bytes);
      return null;
    } catch (error) {
      if (!files.has(TRADE_MAPPING_FILE)) throw error;
      return '官方市集词条暂时无法同步，本次沿用本地官方词条快照。';
    }
  } finally {
    for (const file of [MODS_FILE, TRADE_MAPPING_FILE, 'l10n-manifest.json']) await unlink(join(temp, file)).catch(() => {});
    await rmdir(temp).catch(() => {});
  }
}

async function updateL10nFiles(ctx, mode, job) {
  return withL10nWrite(async () => {
    const files = await readCurrentL10n(ctx);
    if (!files.has(MODS_FILE) || !files.has(TRADE_MAPPING_FILE)) throw new Error('缺少可用的编年史词池或官方市集词条包。');
    let updateMethod = mode;
    let marketNote = null;
    let downloadedLinks = false;
    job.phase = 'check';
    job.percent = 3;
    if (mode === 'release') {
      job.message = '正在检查远端汉化词库版本…';
      const probe = await probeRemoteL10n(getLocalPackageVersions(ctx).l10n);
      if (probe.localNewer) {
        const existing = readTradeAffixInputs(ctx);
        return { updateMethod: 'unchanged', updateNote: probe.message, links: existing.links?.payload.coverage,
          ...getL10nStatus(ctx.baseRoot, ctx.installRoot, ctx.dataDir) };
      }
      if (probe.downloadUrl) {
        downloadedLinks = await downloadL10nRelease(probe, files, job);
        updateMethod = probe.remoteSource;
      } else {
        marketNote = await refreshUpstreamL10n(ctx, files, job);
        updateMethod = 'upstream';
      }
    } else if (mode === 'upstream') {
      marketNote = await refreshUpstreamL10n(ctx, files, job);
    }

    if (mode === 'local') {
      const mods = decodeL10nFile(MODS_FILE, files.get(MODS_FILE));
      const overrides = readL10nOverrides(ctx.dataDir, mods.updatedAt);
      if (overrides) files.set(MODS_FILE, gzipSync(JSON.stringify({ ...mods, updatedAt: overrides.updatedAt, classes: { ...mods.classes, ...overrides.classes } })));
    }
    const modsBytes = files.get(MODS_FILE);
    const marketBytes = files.get(TRADE_MAPPING_FILE);
    const currentTree = inspectTreeData({ baseRoot: ctx.baseRoot, dataDir: ctx.dataDir });
    let linkData = files.has(TRADE_LINKS_FILE) ? decodeL10nFile(TRADE_LINKS_FILE, files.get(TRADE_LINKS_FILE)) : null;
    const hasPassives = Boolean(linkData?.passives && Object.keys(linkData.passives).length);
    const treeCompatible = linkData?.sources?.tree?.sha256
      ? Boolean(currentTree && linkData.sources.tree.sha256 === currentTree.sha256)
      : !hasPassives;
    const modsAndMarketCompatible = Boolean(
      linkData
      && linkData.sources.mods?.sha256 === sha256Buffer(modsBytes)
      && linkData.sources.market?.sha256 === sha256Buffer(marketBytes),
    );
    const compatible = modsAndMarketCompatible && treeCompatible;
    if (downloadedLinks && !modsAndMarketCompatible) throw new Error('发布的关联包与词库版本不一致，已保留原词库。');
    const engine = await inspectTradeEngine(ctx.engineDir);
    if (mode === 'local' && !engine) throw new Error('请先配置已初始化的 PoB2 引擎，再重建关联。');
    if (engine && (mode !== 'release' || !compatible)) {
      job.phase = 'build';
      job.percent = 91;
      job.message = '正在用 PoB2 交易哈希重建词缀、中文别名与官方市集的关联…';
      const rebuilt = await buildTradeAffixLinks({ modsBytes, marketBytes, engineDir: ctx.engineDir, baseRoot: ctx.baseRoot, dataDir: ctx.dataDir });
      if (rebuilt.payload.sources.engine.sha256 !== engine.sha256) throw new Error('重建期间 PoB2 数据发生变化，请完成引擎更新后重试。');
      files.set('uniques-index.json.gz', buildUniquesIndex({ engineDir: ctx.engineDir, modsBytes, marketBytes }).bytes);
      files.set('bases-index.json.gz', buildBasesIndex({ engineDir: ctx.engineDir }).bytes);
      const verified = await inspectTradeEngine(ctx.engineDir);
      if (verified?.sha256 !== engine.sha256) throw new Error('重建期间 PoB2 数据发生变化，请完成引擎更新后重试。');
      files.set(TRADE_LINKS_FILE, rebuilt.bytes);
      linkData = rebuilt.payload;
    } else if (!modsAndMarketCompatible) {
      files.delete(TRADE_LINKS_FILE);
      linkData = null;
    }

    const mods = decodeL10nFile(MODS_FILE, modsBytes);
    const companions = {};
    for (const file of L10N_COMPANION_FILES) {
      if (!files.has(file)) continue;
      companions[file] = { size: files.get(file).length, sha256: sha256Buffer(files.get(file)) };
    }
    if (files.has('trade-rules.json')) companions['trade-rules.json'].version = decodeL10nFile('trade-rules.json', files.get('trade-rules.json')).rulesVersion;
    files.set('l10n-manifest.json', Buffer.from(JSON.stringify({
      schema: 1, kind: 'l10n', patch: mods.patch, updatedAt: mods.updatedAt,
      slugCount: Object.keys(mods.classes).length,
      gemCount: Object.keys(mods.gems ?? {}).length,
      passiveCount: Object.keys(mods.passives ?? {}).length,
      file: MODS_FILE, size: modsBytes.length, sha256: sha256Buffer(modsBytes), companions,
    }, null, 2)));
    job.phase = 'apply';
    job.percent = 97;
    job.message = '正在切换已校验的数据版本…';
    await activateL10nFiles(ctx.dataDir, files);
    clearAffixCache();
    clearGemPackCache();
    reloadTreeData();
    reloadTradeMapping();
    return { updateMethod, marketNote, links: linkData?.coverage ?? null, ...getL10nStatus(ctx.baseRoot, ctx.installRoot, ctx.dataDir) };
  });
}

async function expandZipWindows(zipPath, destDir) {
  await mkdir(destDir, { recursive: true });
  const ps = `Expand-Archive -LiteralPath '${zipPath.replaceAll("'", "''")}' -DestinationPath '${destDir.replaceAll("'", "''")}' -Force`;
  await run('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true, timeout: 60_000 });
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
  if (!['app', 'l10n', 'assets'].includes(target)) {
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

      if (target === 'l10n') {
        const result = await updateL10nFiles({ rootDir, baseRoot, dataDir, installRoot, engineDir: ctx.engineDir }, l10nMode, job);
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
        const probe = await probeRemoteAssets(local.assets);
        if (!probe.downloadUrl) {
          throw new Error(probe.message || '当前没有可自动下载的远端资源包地址。');
        }
        job.phase = 'download';
        job.message = `正在下载静态资源包 v${probe.remoteVersion || ''}…`;
        const res = await smartFetch(probe.downloadUrl, {
          timeoutMs: 90_000,
          retries: 1,
          headers: githubHeaders(),
          onProgress: ({ receivedBytes, totalBytes, percent }) => {
            job.receivedBytes = receivedBytes;
            job.totalBytes = totalBytes;
            if (percent != null) job.percent = Math.min(78, Math.max(6, Math.round(percent * 0.72) + 6));
          },
        });
        if (!res?.ok) throw new Error(`下载静态资源包失败（HTTP ${res?.status ?? 'ERR'}）`);

        job.phase = 'extract';
        job.percent = 84;
        job.message = '正在解压并校验资源包…';
        const tmpBase = join(dataDir, '.assets-update-tmp');
        const zipPath = join(tmpBase, 'assets.zip');
        const extractDir = join(tmpBase, 'extracted');
        await rm(tmpBase, { recursive: true, force: true });
        await mkdir(tmpBase, { recursive: true });
        await writeFile(zipPath, res.body);
        await expandZipWindows(zipPath, extractDir);

        const extractedRoot = await findExtractedRoot(extractDir, 'art-index.json.gz');
        if (!extractedRoot) throw new Error('资源包缺少 art-index.json.gz，已中止安装。');

        job.phase = 'apply';
        job.percent = 94;
        job.message = '正在热加载新静态资源包…';
        const cacheDir = join(dataDir, '.assets-cache');
        await mkdir(cacheDir, { recursive: true });
        await cp(extractedRoot, cacheDir, { recursive: true, force: true });
        if (probe.manifest) {
          await writeFile(join(cacheDir, 'assets-manifest.json'), JSON.stringify(probe.manifest, null, 2) + '\n', 'utf8');
        }
        await rm(tmpBase, { recursive: true, force: true });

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
        const probe = await probeRemoteApp(local.app);
        if (!probe.downloadUrl) {
          throw new Error(probe.message || '当前未找到可下载的本体更新包（poe2_Web-app-*.zip）。');
        }

        job.phase = 'download';
        job.message = `正在下载程序本体 v${probe.remoteVersion || ''}…`;
        const res = await smartFetch(probe.downloadUrl, {
          timeoutMs: 90_000,
          retries: 1,
          headers: githubHeaders(),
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
        const tmpBase = join(dataDir, '.app-update-tmp');
        const zipPath = join(tmpBase, 'app.zip');
        const extractDir = join(tmpBase, 'extracted');
        await rm(tmpBase, { recursive: true, force: true });
        await mkdir(tmpBase, { recursive: true });
        await writeFile(zipPath, res.body);
        await expandZipWindows(zipPath, extractDir);

        const extractedRoot = await findExtractedRoot(extractDir, 'server.mjs');
        if (!extractedRoot || !existsSync(join(extractedRoot, 'dist', 'index.html'))) {
          throw new Error('下载的本体包不完整（缺少 server.mjs 或 dist/index.html），已中止更新。');
        }

        job.phase = 'verify';
        job.percent = 88;
        job.message = '正在校验新版服务端语法…';
        await run(process.execPath, ['--check', join(extractedRoot, 'server.mjs')], { windowsHide: true, timeout: 10_000 });

        const stagedManifest = readJsonSafe(join(extractedRoot, 'app-manifest.json')) || {};
        const finalManifest = {
          kind: 'app',
          schema: 1,
          ...stagedManifest,
          version: probe.remoteVersion || stagedManifest.version || local.app.version,
          commit: probe.remoteCommit || stagedManifest.commit || null,
          updatedAt: new Date().toISOString(),
        };
        await writeFile(join(extractedRoot, 'app-manifest.json'), JSON.stringify(finalManifest, null, 2) + '\n', 'utf8');

        job.phase = 'apply';
        job.percent = 95;
        job.message = '正在切换至新版本覆盖层…';
        const overlayDir = join(dataDir, '.app-update');
        const backupDir = join(dataDir, '.app-update-prev');
        await rm(backupDir, { recursive: true, force: true });
        if (existsSync(overlayDir)) {
          await cp(overlayDir, backupDir, { recursive: true, force: true });
          await rm(overlayDir, { recursive: true, force: true });
        }
        await mkdir(overlayDir, { recursive: true });
        await cp(extractedRoot, overlayDir, { recursive: true, force: true });
        await rm(tmpBase, { recursive: true, force: true });

        job.status = 'reloading';
        job.phase = 'reloading';
        job.percent = 100;
        job.autoReload = 'restart';
        job.finishedAt = new Date().toISOString();
        job.result = { version: finalManifest.version, overlayDir };
        job.message = `程序本体 v${finalManifest.version} 已就绪，正在自动重启服务并加载新版本…`;

        if (typeof onAppUpdated === 'function') {
          setTimeout(() => onAppUpdated({ overlayDir, version: finalManifest.version }), 400);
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
