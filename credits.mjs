import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fetchWithGithubFallback } from './update-sources.mjs';

export const DEFAULT_CREDITS_TTL_MS = 30 * 60_000;
export const DEFAULT_AVATAR_TTL_MS = 24 * 60 * 60_000;
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const DEFAULT_CREDITS_REPO = 'Rurumu0223/poe2_Web';
const DEFAULT_CREDITS_BRANCH = 'main';
const CACHE_FILENAME = '.credits-cache.json';
const AVATAR_CACHE_DIR = '.credits-avatars';
const SAFE_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

function detectImageMime(bytes, headerType = '') {
  const cleanHeader = String(headerType ?? '').split(';')[0].trim().toLowerCase();
  if (SAFE_IMAGE_TYPES.has(cleanHeader)) return cleanHeader;
  if (!Buffer.isBuffer(bytes) || bytes.length < 4) return '';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('ascii'))) return 'image/gif';
  return '';
}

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
  avatarTtlMs = DEFAULT_AVATAR_TTL_MS,
  now = () => Date.now(),
} = {}) {
  const cachePath = dataDir ? join(dataDir, CACHE_FILENAME) : '';
  const avatarDir = dataDir ? join(dataDir, AVATAR_CACHE_DIR) : '';
  const bundledPath = baseRoot ? join(baseRoot, 'credits.json') : '';
  let memoryCache = null;
  let inflight = null;
  const avatarCache = new Map();
  const avatarInflight = new Map();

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

  async function isAllowedCustomAvatarUrl(url) {
    const safe = safeHttpUrl(url);
    if (!safe) return false;
    const sources = [];
    if (memoryCache?.credits) sources.push(memoryCache.credits);
    const disk = await readDiskCache();
    if (disk?.credits) sources.push(disk.credits);
    const bundled = await readBundled();
    if (bundled) sources.push(bundled);
    for (const credits of sources) {
      for (const group of credits.groups ?? []) {
        for (const member of group.members ?? []) {
          if (member.avatarUrl && member.avatarUrl === safe) return true;
        }
      }
    }
    return false;
  }

  async function readAvatarDisk(key) {
    if (!avatarDir) return null;
    try {
      const meta = JSON.parse(await readFile(join(avatarDir, `${key}.json`), 'utf8'));
      const contentType = SAFE_IMAGE_TYPES.has(meta?.contentType) ? meta.contentType : '';
      if (!contentType) return null;
      const bytes = await readFile(join(avatarDir, `${key}.bin`));
      if (!bytes?.length) return null;
      return { contentType, bytes, fetchedAt: Number(meta?.fetchedAt) || 0 };
    } catch {
      return null;
    }
  }

  async function writeAvatarDisk(key, entry) {
    if (!avatarDir) return;
    try {
      await mkdir(avatarDir, { recursive: true });
      await writeFile(join(avatarDir, `${key}.bin`), entry.bytes);
      await writeFile(join(avatarDir, `${key}.json`), JSON.stringify({
        contentType: entry.contentType,
        fetchedAt: entry.fetchedAt,
      }), 'utf8');
    } catch {
      // Ignore disk cache errors; in-memory response still succeeds.
    }
  }

  async function getAvatar({ qq = '', url = '' } = {}) {
    const digits = String(qq ?? '').trim();
    let targetUrl = '';
    let key = '';

    if (/^\d{5,15}$/.test(digits)) {
      targetUrl = qqAvatarUrl(digits, 140);
      key = `qq-${digits}`;
    } else if (url) {
      const safe = safeHttpUrl(url);
      if (!safe) return null;
      const allowed = await isAllowedCustomAvatarUrl(safe);
      if (!allowed) return null;
      targetUrl = safe;
      key = `url-${createHash('sha256').update(safe).digest('hex').slice(0, 24)}`;
    } else {
      return null;
    }

    const ts = now();
    const mem = avatarCache.get(key);
    if (mem && (ts - mem.fetchedAt) < avatarTtlMs) {
      return { contentType: mem.contentType, bytes: mem.bytes };
    }

    const disk = await readAvatarDisk(key);
    if (disk && (ts - disk.fetchedAt) < avatarTtlMs) {
      avatarCache.set(key, disk);
      return { contentType: disk.contentType, bytes: disk.bytes };
    }

    if (!avatarInflight.has(key)) {
      const task = (async () => {
        try {
          if (typeof fetchRemote !== 'function') throw new Error('no fetcher');
          const res = await fetchRemote(targetUrl, { timeoutMs: 6000 });
          if (!res?.ok) throw new Error(`HTTP ${res?.status || 0}`);
          const bytes = Buffer.isBuffer(res.body) ? res.body : Buffer.from(res.body ?? '');
          if (!bytes.length || bytes.length > MAX_AVATAR_BYTES) throw new Error('invalid size');
          const contentType = detectImageMime(bytes, res.headers?.['content-type'] ?? res.headers?.get?.('content-type'));
          if (!contentType) throw new Error('unsupported image type');
          const entry = { contentType, bytes, fetchedAt: now() };
          avatarCache.set(key, entry);
          await writeAvatarDisk(key, entry);
          return { contentType: entry.contentType, bytes: entry.bytes };
        } catch {
          const fallback = mem || disk;
          return fallback ? { contentType: fallback.contentType, bytes: fallback.bytes } : null;
        } finally {
          avatarInflight.delete(key);
        }
      })();
      avatarInflight.set(key, task);
    }

    return avatarInflight.get(key);
  }

  return { getCredits, getAvatar };
}
