import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

export function activeAssetsDir(dataDir) {
  const cache = join(dataDir, '.assets-cache');
  try {
    const { generation } = JSON.parse(readFileSync(join(cache, 'active.json'), 'utf8'));
    if (/^generation-[a-zA-Z0-9]+$/.test(generation)) {
      const dir = join(cache, generation);
      if (existsSync(join(dir, 'art-index.json.gz')) && existsSync(join(dir, 'assets-manifest.json'))) return dir;
    }
  } catch { /* Older installations store files at the cache root. */ }
  return cache;
}

export async function activateAssetsPackage(dataDir, sourceDir, manifest) {
  const cache = join(dataDir, '.assets-cache');
  await mkdir(cache, { recursive: true });
  const stage = await mkdtemp(join(cache, 'generation-'));
  const pointer = join(cache, `active-${randomUUID()}.tmp`);
  try {
    await cp(sourceDir, stage, { recursive: true });
    await writeFile(join(stage, 'assets-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    await writeFile(pointer, JSON.stringify({ generation: basename(stage) }));
    await rename(pointer, join(cache, 'active.json'));
  } catch (error) {
    await unlink(pointer).catch(() => {});
    await rm(stage, { recursive: true, force: true });
    throw error;
  }
}
