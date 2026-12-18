import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { sourceSlug } from '../item-effects.mjs';
import { validateGroupLimitIndex } from '../craft-groups.mjs';

// Offline review export. Only identities and provenance ship with the application.
// Values are always read from the active database and must match a reviewed tuple.
const input = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const { patch, revision, engine, inputSha256, summary } = input;
const bytes = readFileSync(new URL('../l10n/poe2db-mods.json.gz', import.meta.url));
assert.equal(createHash('sha256').update(bytes).digest('hex'), inputSha256['poe2db-mods.json.gz']);
const { classes } = JSON.parse(gunzipSync(bytes));
const groupLimits = validateGroupLimitIndex(input.groupLimits ?? {}, { classes, inputSha256 });
const materials = Object.fromEntries(input.materials.map(({ slug, metadata, name, cn, tw }) =>
  [slug, { metadata, names: { en: name, cn, tw } }]));
const records = new Map();
function add(slug, pool, material, branch, description, evidence, candidate) {
  const { side, level, families } = branch;
  const key = [pool, material, side.toLowerCase(), level, families, description.en];
  const matched = classes[slug][pool].some(row => (material === null || sourceSlug(row) === material)
    && row.g === (side === 'Prefix' ? 1 : 2) && row.l === level
    && JSON.stringify(row.f) === JSON.stringify(families) && row.en === description.en);
  assert.ok(matched, slug + ' ' + JSON.stringify(key));
  const data = { key, evidence, modId: candidate?.modId ?? null, group: candidate?.group ?? null };
  const id = JSON.stringify(data);
  if (!records.has(id)) records.set(id, { ...data, classes: [] });
  records.get(id).classes.push(slug);
}
for (const r of input.relations) {
  assert.ok(Object.hasOwn(materials, r.currencySlug));
  for (const branch of r.branches) add(r.classSlug, r.pool, r.currencySlug, branch, r.description, r.evidence,
    r.pobCandidates.find(mod => mod.side === branch.side));
}
for (const r of input.ironRingDesecratedExclusive) {
  add('Rings', 'desecrated', null, r, r.description, r.source, r.pobCandidate);
}
const header = JSON.stringify({ patch, revision, engine, inputSha256, summary, materials,
  ...(Object.keys(groupLimits).length ? { groupLimits } : {}) }, null, 2).slice(0, -2);
const rows = [...records.values()].map(row => '    ' + JSON.stringify(row));
writeFileSync(new URL('./craft-evidence.json', import.meta.url), header + ',\n  "records": [\n' + rows.join(',\n') + '\n  ]\n}\n');
