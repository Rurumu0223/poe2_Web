import { smartFetch } from './net-fetch.mjs';

export const DEFAULT_GITHUB_MIRROR_BASE_URL = 'https://gh-proxy.com/';

const GITHUB_HOSTS = new Set(['github.com', 'api.github.com', 'raw.githubusercontent.com']);

function configuredMirrorBase() {
  const value = process.env.POE2_GITHUB_MIRROR_BASE_URL?.trim() || DEFAULT_GITHUB_MIRROR_BASE_URL;
  const normalized = value.endsWith('/') ? value : value + '/';
  return normalized.endsWith('/https://') ? normalized.slice(0, -'https://'.length) : normalized;
}

function directGithubUrl(url) {
  const mirrorBase = configuredMirrorBase();
  if (!url.startsWith(mirrorBase)) return null;
  const direct = url.slice(mirrorBase.length);
  return /^https:\/\/(?:github\.com|api\.github\.com|raw\.githubusercontent\.com)\//i.test(direct)
    ? direct
    : null;
}

export function githubRequestCandidates(url) {
  const suppliedMirrorUrl = directGithubUrl(url) ? url : null;
  const directUrl = directGithubUrl(url) || url;
  let hostname;
  try {
    hostname = new URL(directUrl).hostname;
  } catch {
    return [{ url: directUrl, source: 'custom' }];
  }
  if (!GITHUB_HOSTS.has(hostname)) return [{ url: directUrl, source: 'custom' }];

  const mirrorUrl = suppliedMirrorUrl || configuredMirrorBase() + directUrl;
  if (mirrorUrl === directUrl) return [{ url: directUrl, source: 'github' }];
  return [
    { url: mirrorUrl, source: 'domestic-mirror' },
    { url: directUrl, source: 'github' },
  ];
}

export async function fetchWithGithubFallback(fetchRemote, url, options = {}) {
  const candidates = githubRequestCandidates(url);
  let lastResult = null;
  let lastSource = null;
  let lastError = null;
  for (const candidate of candidates) {
    const headers = { ...(options.headers || {}) };
    if (candidate.source !== 'github') {
      for (const name of Object.keys(headers)) {
        if (name.toLowerCase() === 'authorization') delete headers[name];
      }
    }
    try {
      const result = await fetchRemote(candidate.url, { ...options, headers });
      lastResult = result;
      lastSource = candidate.source;
      if (result?.ok) return { ...result, source: candidate.source, requestedUrl: candidate.url };
    } catch (error) {
      lastError = error;
    }
  }
  if (lastResult) return { ...lastResult, source: lastSource ?? 'unavailable' };
  if (lastError) throw lastError;
  return { ok: false, status: 0, body: Buffer.alloc(0), source: 'unavailable' };
}

export function githubMirrorBaseUrl() {
  return configuredMirrorBase();
}

export function createGithubFallbackFetcher(fetchRemote = smartFetch) {
  return (url, options) => fetchWithGithubFallback(fetchRemote, url, options);
}
