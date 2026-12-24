import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { sourceSlug } from '../item-effects.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const patch = process.argv[2];
const engineVersion = process.argv[3];
if (!patch || !engineVersion) throw new Error('用法：node scripts/revalidate-craft-evidence.mjs <PoE2版本> <PoB2版本>');

const engineDir = process.env.POB2_ENGINE_DIR
  || join(root, '..', 'pob4agents2', 'runtime', 'engine');
const installed = readFileSync(join(engineDir, 'PoE2', 'manifest.xml'), 'utf8').match(/<Version number="([^"]+)"/)?.[1];
assert.equal(installed, engineVersion, 'PoB2 安装版本不匹配');
const dbBytes = readFileSync(join(root, 'l10n', 'poe2db-mods.json.gz'));
const db = JSON.parse(gunzipSync(dbBytes));
assert.equal(db.patch, patch, `PoE2DB 版本应为 ${patch}，实际为 ${db.patch}`);

const evidencePath = join(root, 'scripts', 'craft-evidence.json');
const evidence = JSON.parse(readFileSync(evidencePath, 'utf8'));
const sourceFiles = Object.keys(evidence.inputSha256).filter(name => name !== 'poe2db-mods.json.gz');
const sourceBytes = new Map(sourceFiles.map(name => [name, readFileSync(join(engineDir, 'PoE2', name))]));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

let checkedPairs = 0;
const missingRows = [];
for (const record of evidence.records) {
  const [pool, material, side, level, families, english] = record.key;
  assert.ok(Array.isArray(record.classes) && record.classes.length, `缺少类别 ${JSON.stringify(record.key)}`);
  for (const slug of record.classes) {
    const matches = db.classes?.[slug]?.[pool]?.filter(row =>
      (material === null || sourceSlug(row) === material)
      && row.g === (side === 'prefix' ? 1 : 2)
      && row.l === level
      && JSON.stringify(row.f) === JSON.stringify(families)
      && row.en === english) ?? [];
    if (!matches.length) missingRows.push({ slug, key: record.key });
    else checkedPairs++;
  }
}
assert.deepEqual(missingRows, [], '制作证据包含已从当前词池移除或改变的词条');

const definitions = new Map();
for (const [name, bytes] of sourceBytes) {
  if (!/\/(?:ModItem|ModItemExclusive|ModVeiled)\.lua$/.test(name)) continue;
  for (const line of bytes.toString('utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*\["([^"]+)"\] = \{ type = "(Prefix|Suffix)", affix = "(.*?)", (.*?)statOrder = .*?level = (\d+), group = "([^"]+)"/);
    if (!match) continue;
    const row = { side: match[2].toLowerCase(), level: Number(match[5]), group: match[6] };
    if (!definitions.has(match[1])) definitions.set(match[1], []);
    definitions.get(match[1]).push(row);
  }
}
const missingMods = [];
const changedMods = [];
for (const record of evidence.records) {
  if (!record.modId) continue;
  const candidates = definitions.get(record.modId) ?? [];
  if (!candidates.length) missingMods.push(record.modId);
  if (candidates.length && !candidates.some(row => row.group === record.group
    && row.side === record.key[2] && row.level === record.key[3])) {
    changedMods.push({ modId: record.modId, group: record.group, side: record.key[2], level: record.key[3], candidates });
  }
}
assert.deepEqual(missingMods, [], 'PoB2 中找不到制作证据所引用的词缀身份');
assert.deepEqual(changedMods, [], 'PoB2 中的词缀组、位置或等级与制作证据不一致');

const previous = JSON.stringify(evidence);
evidence.patch = patch;
evidence.engine = engineVersion;
evidence.inputSha256 = {
  'poe2db-mods.json.gz': hash(dbBytes),
  ...Object.fromEntries([...sourceBytes].map(([name, bytes]) => [name, hash(bytes)])),
};
if (JSON.stringify(evidence) !== previous) evidence.revision++;
writeFileSync(evidencePath, JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify({
  patch,
  engine: engineVersion,
  revision: evidence.revision,
  records: evidence.records.length,
  checkedPairs,
  uniquePoBModIds: new Set(evidence.records.map(row => row.modId).filter(Boolean)).size,
}, null, 2));
