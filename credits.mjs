import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fetchWithGithubFallback } from './update-sources.mjs';

export const DEFAULT_CREDITS_TTL_MS = 30 * 60_000;
const DEFAULT_CREDITS_REPO = 'Rurumu0223/poe2_Web';
const DEFAULT_CREDITS_BRANCH = 'main';
const CACHE_FILENAME = '.credits-cache.json';

function safeHttpUrl(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.href;
  } catch {
    return '';
  }
}

export function qqAvatarUrl(qq, size = 140) {
  const digits = String(qq ?? '').trim();
  if (!/^\d{5,15}$/.test(digits)) return '';
  const allowed = Number(size) > 0 && Number(size) <= 640 ? Math.floor(Number(size)) : 140;
  return `https://q1.qlogo.cn/g?b=qq&nk=${digits}&s=${allowed}`;
}

export function resolveCreditsUrl() {
  const override = process.env.POE2_CREDITS_URL?.trim();
  if (override) return safeHttpUrl(override) || override;
  const repo = process.env.POE2_UPDATE_REPO?.trim() || DEFAULT_CREDITS_REPO;
  const branch = process.env.POE2_CREDITS_BRANCH?.trim() || DEFAULT_CREDITS_BRANCH;
  return `https://raw.githubusercontent.com/${repo}/${branch}/credits.json`;
}

function normalizeMember(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const name = typeof entry.name === 'string' ? entry.name.trim() : '';
  if (!name) return null;
  const role = typeof entry.role === 'string' ? entry.role.trim() : '';
  const qqDigits = String(entry.qq ?? '').trim();
  const qq = /^\d{5,15}$/.test(qqDigits) ? qqDigits : '';
  const explicitAvatar = safeHttpUrl(entry.avatar ?? entry.avatarUrl);
  const avatarUrl = explicitAvatar || qqAvatarUrl(qq);
  const url = safeHttpUrl(entry.url);
  return {
    name,
    role,
    qq,
    avatarUrl,
    url,
  };
}

function normalizeGroup(group, index) {
  if (!group || typeof group !== 'object') return null;
  const title = typeof group.title === 'string' ? group.title.trim() : '';
  if (!title) return null;
  const rawId = typeof group.id === 'string' ? group.id.trim() : '';
  const id = /^[a-z0-9_-]{1,48}$/i.test(rawId) ? rawId : `group-${index + 1}`;
  const layout = group.layout === 'scroll' ? 'scroll' : 'cards';
  const rawCols = Number(group.columns);
  const defaultCols = layout === 'scroll' ? 1 : 3;
  const columns = Number.isFinite(rawCols) ? Math.max(1, Math.min(4, Math.floor(rawCols))) : defaultCols;
  const collapsible = typeof group.collapsible === 'boolean' ? group.collapsible : layout === 'scroll';
  const defaultOpen = typeof group.defaultOpen === 'boolean' ? group.defaultOpen : !collapsible;
  const members = Array.isArray(group.members) ? group.members.map(normalizeMember).filter(Boolean) : [];
  return {
    id,
    title,
    layout,
    columns,
    collapsible,
    defaultOpen,
    members,
  };
}

export function normalizeCredits(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : '致谢名单';
  const description = typeof raw.description === 'string' ? raw.description.trim() : '';
  const links = Array.isArray(raw.links)
    ? raw.links
      .map(link => {
        if (!link || typeof link !== 'object') return null;
        const label = typeof link.label === 'string' ? link.label.trim() : '';
        const url = safeHttpUrl(link.url);
        if (!label || !url) return null;
        return { label, url };
      })
      .filter(Boolean)
    : [];
  const groups = Array.isArray(raw.groups) ? raw.groups.map(normalizeGroup).filter(Boolean) : [];
  const version = typeof raw.schema === 'number' && Number.isFinite(raw.schema) ? raw.schema : 1;
  return { schema: version, title, description, links, groups };
}

function parseJsonObject(input) {
  const text = Buffer.isBuffer(input) ? input.toString('utf8') : String(input ?? '');
  if (!text.trim()) return null;
  const parsed = JSON.parse(text);
  return normalizeCredits(parsed);
}

export function createCreditsStore({
  baseRoot,
  dataDir,
  fetchRemote,
  remoteUrl,
  ttlMs = DEFAULT_CREDITS_TTL_MS,
  now = () => Date.now(),
} = {}) {
  const cachePath = dataDir ? join(dataDir, CACHE_FILENAME) : '';
  const bundledPath = baseRoot ? join(baseRoot, 'credits.json') : '';
  let memoryCache = null;
  let inflight = null;

  async function readBundled() {
    if (!bundledPath) return normalizeCredits({ title: '致谢名单', description: '', links: [], groups: [] });
    try {
      const text = await readFile(bundledPath, 'utf8');
      return parseJsonObject(text);
    } catch {
      return normalizeCredits({ title: '致谢名单', description: '', links: [], groups: [] });
    }
  }

  async function readDiskCache() {
    if (!cachePath) return null;
    try {
      const text = await readFile(cachePath, 'utf8');
      const parsed = JSON.parse(text);
      const credits = normalizeCredits(parsed?.credits);
      if (!credits) return null;
      return {
        credits,
        fetchedAt: Number(parsed?.fetchedAt) || 0,
        remoteUrl: typeof parsed?.remoteUrl === 'string' ? parsed.remoteUrl : '',
      };
    } catch {
      return null;
    }
  }

  async function writeDiskCache(entry) {
    if (!cachePath || !dataDir) return;
    try {
      await mkdir(dataDir, { recursive: true });
      await writeFile(cachePath, JSON.stringify(entry, null, 2), 'utf8');
    } catch {
      // Ignore cache write errors; in-memory response still succeeds.
    }
  }

  function makePayload(credits, { source, stale, fetchedAt, targetUrl, error = '' }) {
    return {
      ...credits,
      source,
      stale,
      fetchedAt,
      remoteUrl: targetUrl,
      ...(error ? { error } : {}),
    };
  }

  async function loadRemote(targetUrl) {
    if (typeof fetchRemote !== 'function' || !targetUrl) {
      throw new Error('未配置远端拉取器或地址。');
    }
    const response = await fetchWithGithubFallback(fetchRemote, targetUrl, { timeoutMs: 6000 });
    if (!response?.ok) {
      throw new Error(`HTTP ${response?.status || 0}`);
    }
    const parsed = parseJsonObject(response.body);
    if (!parsed) {
      throw new Error('致谢名单格式无效。');
    }
    return parsed;
  }

  async function getCredits({ refresh = false } = {}) {
    const targetUrl = remoteUrl ? safeHttpUrl(remoteUrl) || String(remoteUrl) : resolveCreditsUrl();
    const ts = now();

    if (!refresh && memoryCache && memoryCache.remoteUrl === targetUrl && (ts - memoryCache.fetchedAt) < ttlMs) {
      return makePayload(memoryCache.credits, {
        source: 'github',
        stale: false,
        fetchedAt: memoryCache.fetchedAt,
        targetUrl,
      });
    }

    if (!refresh && !memoryCache) {
      const disk = await readDiskCache();
      if (disk && disk.remoteUrl === targetUrl && (ts - disk.fetchedAt) < ttlMs) {
        memoryCache = disk;
        return makePayload(disk.credits, {
          source: 'github',
          stale: false,
          fetchedAt: disk.fetchedAt,
          targetUrl,
        });
      }
    }

    if (!inflight) {
      inflight = (async () => {
        try {
          const credits = await loadRemote(targetUrl);
          const entry = { credits, fetchedAt: now(), remoteUrl: targetUrl };
          memoryCache = entry;
          await writeDiskCache(entry);
          return makePayload(credits, {
            source: 'github',
            stale: false,
            fetchedAt: entry.fetchedAt,
            targetUrl,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const disk = memoryCache || await readDiskCache();
          if (disk?.credits && disk.remoteUrl === targetUrl) {
            return makePayload(disk.credits, {
              source: 'cache-fallback',
              stale: true,
              fetchedAt: disk.fetchedAt,
              targetUrl,
              error: message,
            });
          }
          const bundled = await readBundled();
          return makePayload(bundled, {
            source: 'local-bundled',
            stale: true,
            fetchedAt: 0,
            targetUrl,
            error: message,
          });
        } finally {
          inflight = null;
        }
      })();
    }

    return inflight;
  }

  return { getCredits };
}
