import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { compareL10nPatches } from './l10n-store.mjs';
import { smartFetch } from './net-fetch.mjs';
import { fetchWithGithubFallback } from './update-sources.mjs';

const TOOL_RELEASES = 'https://github.com/Path-of-Agents/pob4agents/releases';
const ENGINE_RELEASES = 'https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases';

export async function readPobVersions(engineDir, cli) {
  const [version, manifest] = await Promise.all([
    cli(['--version'], { text: true }).catch(() => null),
    readFile(join(engineDir, 'PoE2', 'manifest.xml'), 'utf8').catch(() => ''),
  ]);
  return {
    tool: version?.match(/\bpob2\s+v?(\d+\.\d+\.\d+)/i)?.[1] || null,
    engine: manifest.match(/<Version\b[^>]*\bnumber=["']([^"']+)["']/)?.[1] || null,
    version,
  };
}

function versionStatus(localVersion, remoteVersion) {
  const comparison = compareL10nPatches(localVersion, remoteVersion);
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
    if (!engineRelease?.tag_name) {
      const manifest = await fetchWithGithubFallback(fetchRemote, 'https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/master/manifest.xml',
        { timeoutMs: 8000, retries: 0 }).then(result => result.ok ? result.body.toString() : '').catch(() => '');
      const version = manifest.match(/<Version\b[^>]*\bnumber=["']([^"']+)["']/)?.[1];
      if (version) engineRelease = { tag_name: version, html_url: ENGINE_RELEASES };
    }
  }
  const toolRemoteVersion = toolChannel?.version || toolUpdate?.cli?.latest || null;
  const engineRemoteVersion = engineRelease?.tag_name?.replace(/^v/, '') || engineUpdate?.remotePobVersion || null;
  const toolLocalVersion = local.tool || toolUpdate?.cli?.current || null;
  const engineLocalVersion = local.engine || engineUpdate?.localPobVersion || null;
  return {
    checkedAt: new Date().toISOString(),
    remoteChecked: remote,
    tool: { localVersion: toolLocalVersion, remoteVersion: toolRemoteVersion,
      state: versionStatus(toolLocalVersion, toolRemoteVersion), releaseUrl: TOOL_RELEASES },
    engine: { localVersion: engineLocalVersion, remoteVersion: engineRemoteVersion,
      state: versionStatus(engineLocalVersion, engineRemoteVersion),
      releaseUrl: engineRelease?.html_url || ENGINE_RELEASES,
      dataVersion: engineUpdate?.dataVersion || null,
      source: engineRelease ? 'official' : engineRemoteVersion ? 'pob4agents2' : null },
    version: local.version,
    cliUpdate: toolUpdate,
    engineUpdate,
  };
}
