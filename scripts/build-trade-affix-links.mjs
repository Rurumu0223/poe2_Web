import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTradeAffixLinks, hashData } from '../trade-affix-links.mjs';
import { MODS_FILE, REVIEWED_MAPPINGS_FILE, TRADE_MAPPING_FILE, TRADE_LINKS_FILE } from '../l10n-store.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const l10n = join(root, 'l10n');
const installRoot = process.env.POB2_INSTALL_ROOT || resolve(root, '..', 'pob4agents2');
const engineDir = process.env.POB2_ENGINE_DIR || join(installRoot, 'runtime', 'engine');
const [modsBytes, marketBytes] = await Promise.all([readFile(join(l10n, MODS_FILE)), readFile(join(l10n, TRADE_MAPPING_FILE))]);
const reviewedBytes = await readFile(join(l10n, REVIEWED_MAPPINGS_FILE)).catch(error => { if (error.code !== 'ENOENT') throw error; });
const { payload, bytes } = await buildTradeAffixLinks({ modsBytes, marketBytes, reviewedBytes, engineDir, baseRoot: root, dataDir: root });
await writeFile(join(l10n, TRADE_LINKS_FILE), bytes);
const manifestPath = join(l10n, 'l10n-manifest.json');
const manifest = JSON.parse(await readFile(manifestPath));
manifest.companions ??= {};
for (const file of [TRADE_LINKS_FILE, TRADE_MAPPING_FILE, REVIEWED_MAPPINGS_FILE, 'uniques-index.json.gz', 'bases-index.json.gz', 'trade-rules.json']) {
  const buffer = await readFile(join(l10n, file));
  const prev = manifest.companions[file] ?? {};
  manifest.companions[file] = { ...prev, size: buffer.length, sha256: hashData(buffer) };
}
await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(payload.coverage);
