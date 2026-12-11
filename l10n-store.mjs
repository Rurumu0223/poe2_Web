import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rename, rmdir, unlink, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

export const MODS_FILE = 'poe2db-mods.json.gz';
export const TRADE_MAPPING_FILE = 'trade2-mapping.json.gz';
export const TRADE_LINKS_FILE = 'trade-affix-links.json.gz';
export const REVIEWED_MAPPINGS_FILE = 'reviewed-mappings.json';
export const L10N_FILES = [MODS_FILE, TRADE_MAPPING_FILE, TRADE_LINKS_FILE, REVIEWED_MAPPINGS_FILE, 'trade-rules.json', 'uniques-index.json.gz', 'bases-index.json.gz', 'l10n-manifest.json'];

export function activeL10nDir(dataDir) {
  if (!dataDir) return null;
  const cache = join(dataDir, '.l10n-cache');
  try {
    const { generation } = JSON.parse(readFileSync(join(cache, 'active.json'), 'utf8'));
    if (/^generation-[a-zA-Z0-9]+$/.test(generation)) {
      const dir = join(cache, generation);
      if (existsSync(join(dir, MODS_FILE)) && existsSync(join(dir, 'l10n-manifest.json'))) return dir;
    }
  } catch { /* Older installations store files at the cache root. */ }
  return cache;
}

function readManifest(dir) {
  if (!dir) return null;
  try {
    return JSON.parse(readFileSync(join(dir, 'l10n-manifest.json'), 'utf8'));
  } catch {
    return null;
  }
}

export function compareL10nPatches(a, b) {
  const parse = value => /^v?(\d+)\.(\d+)\.(\d+)([a-z]?)$/i.exec(String(value ?? '').trim().toLowerCase());
  const left = parse(a);
  const right = parse(b);
  if (!left || !right) return null;
  for (let part = 1; part <= 3; part++) {
    const diff = Number(left[part]) - Number(right[part]);
    if (diff) return diff;
  }
  return left[4].localeCompare(right[4], 'en');
}

export function shouldPreferBuiltinL10n(baseRoot, dataDir) {
  if (!baseRoot || !dataDir) return false;
  const cacheDir = activeL10nDir(dataDir);
  const builtinDir = join(baseRoot, 'l10n');
  if (!cacheDir || !existsSync(join(cacheDir, MODS_FILE)) || !existsSync(join(builtinDir, MODS_FILE))) {
    return false;
  }
  const cacheMan = readManifest(cacheDir);
  const builtinMan = readManifest(builtinDir);
  if (!builtinMan) return false;
  if (!cacheMan) return existsSync(join(builtinDir, TRADE_LINKS_FILE));

  const patchCmp = compareL10nPatches(builtinMan.patch, cacheMan.patch);
  if (patchCmp) return patchCmp > 0;

  const builtinRevision = builtinMan.dataRevision || 0;
  const cacheRevision = cacheMan.dataRevision || 0;
  if (builtinRevision !== cacheRevision) return builtinRevision > cacheRevision;

  const builtinTime = Date.parse(builtinMan.updatedAt || '');
  const cacheTime = Date.parse(cacheMan.updatedAt || '');
  if (Number.isFinite(builtinTime) && Number.isFinite(cacheTime) && builtinTime !== cacheTime) {
    return builtinTime > cacheTime;
  }
  const cacheHasActiveGen = existsSync(join(dataDir, '.l10n-cache', 'active.json'));
  if (!cacheHasActiveGen && existsSync(join(builtinDir, TRADE_LINKS_FILE)) && !existsSync(join(cacheDir, TRADE_LINKS_FILE))) {
    return true;
  }
  return false;
}

export function l10nFileCandidates(baseRoot, dataDir, file) {
  const cache = activeL10nDir(dataDir);
  const cacheEntry = cache && [join(cache, file), 'cache'];
  const builtinEntry = baseRoot && [join(baseRoot, 'l10n', file), 'builtin'];
  if (shouldPreferBuiltinL10n(baseRoot, dataDir)) {
    return [builtinEntry, cacheEntry].filter(Boolean);
  }
  return [cacheEntry, builtinEntry].filter(Boolean);
}

export function readL10nOverrides(dataDir, sourceUpdatedAt) {
  if (!dataDir) return null;
  try {
    const overrides = JSON.parse(readFileSync(join(dataDir, '.l10n-cache', 'overrides.json'), 'utf8'));
    return Date.parse(overrides.updatedAt) > (Date.parse(sourceUpdatedAt) || 0) && overrides.classes ? overrides : null;
  } catch { return null; }
}

export async function activateL10nFiles(dataDir, files) {
  const cache = join(dataDir, '.l10n-cache');
  await mkdir(cache, { recursive: true });
  const stage = await mkdtemp(join(cache, 'generation-'));
  const pointer = join(cache, `active-${randomUUID()}.tmp`);
  try {
    for (const [file, bytes] of files) await writeFile(join(stage, file), bytes);
    await writeFile(pointer, JSON.stringify({ generation: basename(stage) }));
    await rename(pointer, join(cache, 'active.json'));
  } catch (error) {
    await unlink(pointer).catch(() => {});
    for (const file of files.keys()) await unlink(join(stage, file)).catch(() => {});
    await rmdir(stage).catch(() => {});
    throw error;
  }
}

let l10nWrites = Promise.resolve();

export function withL10nWrite(task) {
  const job = l10nWrites.then(task);
  l10nWrites = job.catch(() => {});
  return job;
}
