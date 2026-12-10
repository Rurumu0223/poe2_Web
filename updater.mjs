import { createHash, randomBytes } from 'node:crypto';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { reloadArtIndex } from './art.mjs';
import { clearAffixCache, getL10nStatus } from './mod-affixes.mjs';
import { smartFetch } from './net-fetch.mjs';
import { syncL10nToDir } from './scripts/sync-poe2db.mjs';
import { reloadTradeMapping } from './trade-search.mjs';
import { reloadTreeData } from './tree.mjs';

const run = promisify(execFile);
const activeJobs = new Map();
const L10N_COMPANION_FILES = ['trade-rules.json', 'trade2-mapping.json.gz', 'uniques-index.json.gz', 'bases-index.json.gz'];

function sha256Buffer(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function inspectLocalCompanions(baseRoot, dataDir) {
  const result = {};
  for (const fileName of L10N_COMPANION_FILES) {
    const cachePath = join(dataDir, '.l10n-cache', fileName);
    const builtinPath = join(baseRoot, 'l10n', fileName);
    const chosen = existsSync(cachePath) ? [cachePath, 'cache'] : (existsSync(builtinPath) ? [builtinPath, 'builtin'] : null);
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

  const l10nCacheManifest = readJsonSafe(join(dataDir, '.l10n-cache', 'l10n-manifest.json'));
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

  let res = await fetchJsonRemote(base + 'l10n-manifest.json', { headers: githubHeaders() });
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
        const rulesRes = await smartFetch(remoteBase + 'trade-rules.json', { timeoutMs: 5000, retries: 0, headers: githubHeaders() });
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
    const message = isClear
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
      state: isClear ? 'clear' : 'outdated',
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

export function startUpdateJob(target, ctx, { onAppUpdated } = {}) {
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
        job.phase = 'check';
        job.percent = 3;
        job.message = '正在检查远端汉化词库版本…';
        const local = getLocalPackageVersions(ctx);
        const probe = await probeRemoteL10n(local.l10n);
        const cacheDir = join(dataDir, '.l10n-cache');
        let usedRemote = false;

        if (probe.downloadUrl) {
          job.phase = 'download';
          job.message = '正在下载汉化词库包…';
          try {
            const res = await smartFetch(probe.downloadUrl, {
              timeoutMs: 45_000,
              retries: 1,
              headers: githubHeaders(),
              onProgress: ({ receivedBytes, totalBytes, percent }) => {
                job.receivedBytes = receivedBytes;
                job.totalBytes = totalBytes;
                if (percent != null) job.percent = Math.min(86, Math.max(5, Math.round(percent * 0.82) + 4));
              },
            });
            if (res?.ok && res.body?.length > 1000) {
              job.phase = 'verify';
              job.percent = 90;
              job.message = '正在校验词库完整性…';
              if (probe.sha256) {
                const actual = createHash('sha256').update(res.body).digest('hex');
                if (actual !== probe.sha256) throw new Error('汉化词缀包 SHA-256 校验失败');
              }
              JSON.parse(gunzipSync(res.body).toString('utf8'));
              job.phase = 'apply';
              job.percent = 95;
              job.message = '正在落盘并热加载新词库…';
              await mkdir(cacheDir, { recursive: true });
              const manifestToWrite = probe.manifest || {
                kind: 'l10n',
                patch: probe.remoteVersion || '1.0.0',
                sha256: createHash('sha256').update(res.body).digest('hex'),
                updatedAt: new Date().toISOString(),
              };
              await Promise.all([
                writeFile(join(cacheDir, 'poe2db-mods.json.gz'), res.body),
                writeFile(join(cacheDir, 'l10n-manifest.json'), JSON.stringify(manifestToWrite, null, 2) + '\n', 'utf8'),
              ]);
              // Sync optional companion trade rules & indices from the same l10n release (best-effort, hash-verified when manifest specifies sha256)
              const baseReleaseUrl = probe.downloadUrl.replace(/\/[^/]+$/, '/');
              const expectedCompanions = probe.manifest?.companions && typeof probe.manifest.companions === 'object'
                ? probe.manifest.companions
                : {};
              await Promise.all(L10N_COMPANION_FILES.map(async fileName => {
                try {
                  const compRes = await smartFetch(baseReleaseUrl + fileName, { timeoutMs: 20_000, retries: 0, headers: githubHeaders() });
                  if (!compRes?.ok || !compRes.body?.length) return;
                  const expectedSha = expectedCompanions[fileName]?.sha256;
                  if (expectedSha && sha256Buffer(compRes.body) !== expectedSha) return;
                  if (fileName.endsWith('.gz')) JSON.parse(gunzipSync(compRes.body).toString('utf8'));
                  else JSON.parse(compRes.body.toString('utf8'));
                  await writeFile(join(cacheDir, fileName), compRes.body);
                } catch { /* older releases may not include all companion files */ }
              }));
              usedRemote = true;
            }
          } catch {
            usedRemote = false;
          }
        }

        if (!usedRemote) {
          const statusNow = getL10nStatus(baseRoot, installRoot, dataDir);
          const builtinGz = join(baseRoot, 'l10n', 'poe2db-mods.json.gz');
          let slugs = [];
          if (existsSync(builtinGz)) {
            const payload = JSON.parse(gunzipSync(readFileSync(builtinGz)).toString('utf8'));
            slugs = Object.keys(payload?.classes ?? {});
          }
          if (!slugs.length) throw new Error('找不到内置词缀大类列表，无法同步。');
          job.phase = 'sync';
          job.receivedBytes = 0;
          job.totalBytes = null;
          await syncL10nToDir(cacheDir, {
            slugs,
            log: false,
            onProgress: (p) => {
              if (p.percent != null) job.percent = p.percent;
              if (p.message) job.message = p.message;
            },
          });
          job.result = { updateMethod: 'poe2db-live', previousPatch: statusNow.patch };
        } else {
          job.result = { updateMethod: probe.remoteSource };
        }

        clearAffixCache();
        reloadTradeMapping();
        const refreshed = getL10nStatus(baseRoot, installRoot, dataDir);
        job.status = 'done';
        job.phase = 'done';
        job.percent = 100;
        job.autoReload = 'data';
        job.finishedAt = new Date().toISOString();
        job.result = { ...job.result, ...refreshed };
        job.message = `汉化词库已更新至 v${refreshed.patch || '1.0.0'}（${refreshed.slugCount} 类），正在自动刷新页面词缀…`;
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
