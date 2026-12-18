import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { craftPoolSource, listBasesForSlug } from './mod-affixes.mjs';
import { relations } from './craft-effects.mjs';
import { validateGroupLimits } from './craft-groups.mjs';
import { statCategoryIds } from './trade-search.mjs';
import { foldSearchText } from './search-fold.mjs';

export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const evidence = JSON.parse(readFileSync(new URL('./scripts/craft-evidence.json', import.meta.url)));
export const craftMaterialEvidence = Object.freeze(evidence.materials);
const groups = JSON.parse(gunzipSync(readFileSync(new URL('./scripts/craft-normal-groups.json.gz', import.meta.url))));
const evidenceId = digest([evidence, groups]);
const normalByKey = new Map();
for (const { key, classes, modId, group } of groups.records) {
  for (const slug of classes) normalByKey.set(slug + '|' + key, { modId, group, evidence: 'pob_normal' });
}
const reviewed = new Map();
const reviewedGear = new Set();
for (const { key, classes, ...record } of evidence.records) {
  for (const slug of classes) {
    reviewed.set(JSON.stringify([slug, ...key]), record);
    if (key[1]) reviewedGear.add(slug);
  }
}
const catalogs = new WeakMap();

function outcome(slug, row, patch, registry) {
  const { pool, affixType, families, level, weight, ranges, tier, affixLinkKey } = row;
  const directed = registry.sources.some(source => source.pool === pool);
  const material = directed ? row.sourceSlug : null;
  const key = [slug, pool, material, affixType, level, families, row.enTemplate];
  const proof = pool === 'normal' && patch === groups.patch ? normalByKey.get(slug + '|' + affixLinkKey)
    : patch === evidence.patch ? reviewed.get(JSON.stringify(key)) : null;
  let identity = proof;
  const templates = { en: row.enTemplate, cn: row.cnTemplate, tw: row.twTemplate };
  let pending = pool === 'normal' && !proof?.group ? '当前普通词缀缺少已复核的 PoB 互斥组' : null;
  if (pool !== 'normal' && !proof) pending = '当前版本的来源、部位或词缀定义尚未交叉复核';
  if (proof?.evidence === 'trap_base_pending') pending = '陷阱缺少可复核的具体底材和 PoB 结果';
  if (proof?.evidence === 'passive_reference_only') pending = '随机核心天赋缺少实际分配结果';
  if (proof?.evidence === 'alloy_unresolved') pending = '权杖适性合金缺少对应的 PoB 结果';
  if (proof?.evidence === 'display_template_only') {
    const branch = row.effective;
    identity = null;
    if (branch && patch === groups.patch) {
      if (branch.key) identity = normalByKey.get(slug + '|' + branch.key);
      else if (families.length === 1) {
        const hits = groups.attributes.filter(m => m.affixType === affixType && m.level === level
          && m.group === families[0] && m.en === branch.en);
        if (hits.length === 1) identity = hits[0];
      }
    }
    if (!identity) pending = '展示模板未确定底材实际生效的属性或防御分量';
    else Object.assign(templates, { en: branch.en, cn: branch.cn, tw: branch.tw });
  }
  templates.cn ||= templates.en;
  templates.tw ||= templates.en;
  if (!['prefix', 'suffix'].includes(affixType)) pending = '词缀位置待核';
  const categoryIds = statCategoryIds(templates.en);
  if (row.lineCount > 1) categoryIds.push('hybrid');
  const { mark = false, crafted = false, fractured = false } = (material && registry.flags[material]) || {};
  return {
    id: digest(key).slice(0, 32), pool, material, affixType, families, level, weight,
    tier: pool === 'normal' ? tier : null, ranges, templates, categoryIds, affixLinkKey,
    evidence: row.effective && identity ? (row.effective.key ? 'resolved_defences' : 'resolved_attributes')
      : proof?.evidence ?? (pool === 'normal' ? 'class_pool' : null),
    pobModId: identity?.modId ?? null, pobGroup: identity?.group ?? null,
    groupReview: Boolean(directed && proof?.group && !families.includes(proof.group) && !mark),
    mark, crafted, fractured, pending, sourceCount: 1,
  };
}

function compile(source, slug, registry) {
  const byId = new Map();
  const directed = new Map();
  const normal = [];
  const exclusive = [];
  for (const pool of ['normal', ...registry.sources.map(row => row.pool), 'desecrated']) {
    for (const row of source.compiled.pools.get(pool)?.allEntries ?? []) {
      if (pool === 'normal' && !(row.weight > 0)) continue;
      const record = outcome(slug, row, source.patch, registry);
      const duplicate = byId.get(record.id);
      if (duplicate) {
        duplicate.sourceCount++;
        continue;
      }
      byId.set(record.id, record);
      if (pool === 'normal') normal.push(record);
      else if (pool === 'desecrated') {
        if (row.weight > 0 && record.evidence) exclusive.push(record);
      } else if (record.material) {
        const id = record.material;
        const meta = evidence.materials[id];
        if (!directed.has(id)) directed.set(id, {
          id, group: id.endsWith('_Alloy') ? 'alloy' : 'essence',
          names: meta?.names ?? row.sourceNames, metadata: meta?.metadata ?? null,
          pool, results: [],
        });
        if (directed.get(id).pool !== pool) throw new Error('定向材料属于多个来源池 ' + id);
        directed.get(id).results.push(record);
      }
    }
  }
  // Optional reviewed quotas apply to a category, never to a particular
  // material. The evidence digest covers them in the plan revision.
  const groupLimits = evidence.groupLimits?.[slug] ?? [];
  const families = groupLimits.length ? new Set([...byId.values()].flatMap(row => row.families)) : undefined;
  validateGroupLimits(groupLimits, { families, inputSha256: evidence.inputSha256 });
  const version = { patch: source.patch, updatedAt: source.updatedAt, evidenceId, engine: evidence.engine,
    relationId: registry.revision, reviewRevision: evidence.revision, poolHash: digest([...byId.values()]) };
  const byLinkKey = new Map(normal.map(row => [row.affixLinkKey, row]));
  return { version, registry, reviewedGear: reviewedGear.has(slug), directed, normal, exclusive, byLinkKey, byId, groupLimits,
    normalCoverage: groups.classCoverage?.[slug] ?? null };
}

export function craftCatalog(ctx, { slug, baseName }, registry = relations) {
  if (!slug && baseName) slug = listBasesForSlug(ctx, {}).find(b => b.baseName === baseName)?.slug;
  if (typeof slug !== 'string' || !slug) return null;
  const source = craftPoolSource(ctx, slug);
  if (!source?.compiled) return null;
  if (!catalogs.has(registry)) catalogs.set(registry, new WeakMap());
  const cache = catalogs.get(registry);
  if (!cache.has(source.compiled)) {
    const bases = listBasesForSlug(ctx, { slug });
    cache.set(source.compiled, { ...compile(source, slug, registry), bases });
  }
  const catalog = cache.get(source.compiled);
  const base = catalog.bases.find(b => b.baseName === baseName);
  return { ...catalog, slug, base, exclusive: baseName === 'Iron Ring' ? catalog.exclusive : [] };
}

// PoB eligibility uses the first matching tag. Its 0/1 flags do not
// represent relative drop chances. Rebuild tags after each selected removal.
export function spawnCheck(item, row) {
  if (row.pool !== 'normal' || row.pending) return null;
  const spawn = groups.spawn[row.pobModId];
  const tags = groups.baseTags[item.baseName];
  if (!Array.isArray(spawn?.keys) || !Array.isArray(tags)) return { status: 'pending', reason: '具体底材的生成标签待核' };
  const index = spawn.keys.findIndex(tag => tags.includes(tag) || item.affixes.some(m =>
    groups.spawn[m.modId]?.tags?.includes(tag)));
  if (!(spawn.weights[index] > 0)) return { status: 'blocked', reason: '当前底材或已有词缀的生成标签不允许该词缀' };
  return null;
}

export function matchesCraftFilter(row, { query, statCategory, affixType, family } = {}) {
  if (affixType && row.affixType !== affixType) return false;
  if (family && !row.families.includes(family)) return false;
  if (statCategory && !row.categoryIds.includes(statCategory)) return false;
  if (!query) return true;
  const blob = foldSearchText([...Object.values(row.templates), ...row.families].join(' '));
  return foldSearchText(query).split(' ').every(token => blob.includes(token));
}
