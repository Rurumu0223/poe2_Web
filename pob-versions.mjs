import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { compareL10nPatches } from './l10n-store.mjs';
import { smartFetch } from './net-fetch.mjs';
import { fetchWithGithubFallback } from './update-sources.mjs';

const TOOL_RELEASES = 'https://github.com/Path-of-Agents/pob4agents/releases';
const ENGINE_RELEASES = 'https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases';
const ENGINE_RAW = 'https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2';
const stableVersion = value => typeof value === 'string' ? value.match(/^v?(\d+\.\d+\.\d+[a-z]?)$/i)?.[1] ?? null : null;
const manifestVersion = xml => xml.match(/<Version\b[^>]*\bnumber=["']([^"']+)["']/)?.[1] || null;

// A branch manifest can be bumped before a release exists. The release page
// survives API rate limits. Treat other signals only as hints for a tag lookup.
async function fallbackRelease(fetchRemote, cliVersion) {
  const read = url => fetchWithGithubFallback(fetchRemote, url, { timeoutMs: 4000, retries: 0 })
    .then(result => result.ok ? result.body.toString() : '').catch(() => '');
  // Asset mirrors can return their own homepage with HTTP 200 for HTML URLs.
  const page = await fetchRemote(ENGINE_RELEASES + '/latest', { timeoutMs: 4500, retries: 0 })
    .then(result => result.ok ? result.body.toString() : '').catch(() => '');
  const tag = page.match(/<meta\s+property=["']og:url["']\s+content=["'](?:https:\/\/github\.com)?\/PathOfBuildingCommunity\/PathOfBuilding-PoE2\/releases\/tag\/([^"']+)["']/i)?.[1];
  if (stableVersion(tag)) return { tag_name: tag, html_url: ENGINE_RELEASES + '/tag/' + tag };
  const branch = stableVersion(manifestVersion(await read(ENGINE_RAW + '/master/manifest.xml')));
  const candidates = [...new Set([branch, stableVersion(cliVersion)].filter(Boolean))];
  const verified = await Promise.all(candidates.map(async version => {
    const ref = 'v' + version;
    const xml = await read(ENGINE_RAW + '/refs/tags/' + ref + '/manifest.xml');
    if (stableVersion(manifestVersion(xml)) !== version) return null;
    return { tag_name: ref, html_url: ENGINE_RELEASES + '/tag/' + ref };
  }));
  return verified.find(Boolean) ?? null;
}

export async function readPobVersions(engineDir, cli) {
  const [version, manifest] = await Promise.all([
    cli(['--version'], { text: true }).catch(() => null),
    readFile(join(engineDir, 'PoE2', 'manifest.xml'), 'utf8').catch(() => ''),
  ]);
  return {
    tool: version?.match(/\bpob2\s+v?(\d+\.\d+\.\d+)/i)?.[1] || null,
    engine: manifestVersion(manifest),
    version,
  };
}

export function comparePobEngineVersions(left, right) {
  const parse = value => /^v?(\d+\.\d+\.\d+[a-z]?)(?:([-+])([\w.-]+))?$/i.exec(String(value ?? '').trim());
  const a = parse(left);
  const b = parse(right);
  if (!a || !b) return null;
  const comparison = compareL10nPatches(a[1], b[1]);
  if (comparison) return comparison;
  const isPreview = match => match[2] === '-' || /(?:^|[.-])(?:dev|alpha|beta|rc|preview)(?:[.-]|\d|$)/i.test(match[3] || '');
  return Number(isPreview(b)) - Number(isPreview(a));
}

function versionStatus(localVersion, remoteVersion, compare = compareL10nPatches) {
  const comparison = compare(localVersion, remoteVersion);
  if (comparison == null) return 'unknown';
  if (comparison < 0) return 'outdated';
  return comparison > 0 ? 'newer' : 'clear';
}

export async function checkPobVersions(engineDir, cli, { remote = false, fetchRemote = smartFetch } = {}) {
  const local = await readPobVersions(engineDir, cli);
  let toolUpdate = null;
  let engineUpdate = null;
  let engineRelease = null;
  let toolChannel = null;
  if (remote) {
    [toolUpdate, engineUpdate, engineRelease, toolChannel] = await Promise.all([
      cli(['update', '--check', '--cli'], { online: true, timeout: 15000 }).catch(() => null),
      cli(['update', '--check'], { online: true, timeout: 15000 }).catch(() => null),
      fetchWithGithubFallback(fetchRemote, 'https://api.github.com/repos/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/latest',
        { timeoutMs: 8000, retries: 0, headers: { Accept: 'application/vnd.github+json' } })
        .then(result => result.ok ? JSON.parse(result.body) : null).catch(() => null),
      fetchWithGithubFallback(fetchRemote, 'https://raw.githubusercontent.com/Path-of-Agents/pob4agents/main/bucket/pob2.json',
        { timeoutMs: 8000, retries: 0 }).then(result => result.ok ? JSON.parse(result.body) : null).catch(() => null),
    ]);
    if (!stableVersion(engineRelease?.tag_name) || engineRelease.draft || engineRelease.prerelease) {
      engineRelease = await fallbackRelease(fetchRemote, engineUpdate?.remotePobVersion);
    }
  }
  const toolRemoteVersion = toolChannel?.version || toolUpdate?.cli?.latest || null;
  const engineRemoteVersion = stableVersion(engineRelease?.tag_name);
  const toolLocalVersion = local.tool || toolUpdate?.cli?.current || null;
  const engineLocalVersion = local.engine || engineUpdate?.localPobVersion || null;
  return {
    checkedAt: new Date().toISOString(),
    remoteChecked: remote,
    tool: { localVersion: toolLocalVersion, remoteVersion: toolRemoteVersion,
      state: versionStatus(toolLocalVersion, toolRemoteVersion), releaseUrl: TOOL_RELEASES },
    engine: { localVersion: engineLocalVersion, remoteVersion: engineRemoteVersion,
      state: versionStatus(engineLocalVersion, engineRemoteVersion, comparePobEngineVersions),
      releaseUrl: engineRelease?.html_url || ENGINE_RELEASES,
      ref: engineRelease?.tag_name ?? null,
      dataVersion: engineUpdate?.dataVersion || null,
      source: engineRemoteVersion ? 'official' : null },
    version: local.version,
    cliUpdate: toolUpdate,
    engineUpdate,
  };
}
