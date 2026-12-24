import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { smartFetch } from '../net-fetch.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const l10nDir = join(root, 'l10n');
const assetsDir = join(root, 'assets');
const fallbackWeightsPath = join(root, '..', 'pob4agents2', 'bin', 'assets', 'ssot', 'data', 'modsview_weights.json.gz');

// PoE2DB renamed the attribute-specific shield pages in its current catalog.
const shieldAffixPages = new Map([
  ['Shields_str', 'Tower_Shields'],
  ['Shields_str_dex', 'Targes'],
  ['Shields_str_int', 'Crest_Shields'],
]);

export function poe2dbAffixPage(slug) {
  return shieldAffixPages.get(slug) ?? slug;
}

const modPoolKeys = [
  'normal', 'essence', 'perfect_essence', 'desecrated',
  'breach_otherworldly', 'breach_minion', 'breach_caster',
  'corrupted', 'corruption_upgrade', 'liquid', 'destruction',
  'chronomancy', 'marksman', 'decay', 'soul', 'berserking', 'rotmother',
  'socketable', 'bonded',
];

const gemListSlugs = ['Skill_Gems', 'Support_Gems', 'Spirit_Gems', 'Meta_Gems', 'Lineage_Supports'];
const passiveListSpecs = [
  { slug: 'Keystone', kind: 'keystone' },
  { slug: 'Notable', kind: 'notable' },
  { slug: 'Ascendancy_class', kind: 'ascendancy' },
];
const artListPages = [
  'https://poe2db.tw/us/Unique_item',
  'https://poe2db.tw/us/Stackable_Currency',
  'https://poe2db.tw/us/Essence',
  'https://poe2db.tw/us/Omen',
  'https://poe2db.tw/us/Currency',
  ...gemListSlugs.map(slug => `https://poe2db.tw/us/${slug}`),
];

function parseGemListHtml(html, langPrefix) {
  const map = new Map();
  const re = new RegExp(`class="(?:gem_(?:red|green|blue|white)|gemitem)"[^>]*href="/${langPrefix}/([^"#?]+)"[^>]*>([^<]+)</a>`, 'gi');
  let m;
  while ((m = re.exec(html))) {
    const slug = decodeURIComponent(m[1]).trim();
    const label = decodeEntities(m[2]).trim();
    if (slug && label && !map.has(slug)) map.set(slug, label);
  }
  return map;
}

export function parsePassiveListHtml(html) {
  const map = new Map();
  const re = /<a\b[^>]*class="[^"]*PassiveSkills[^"]*"[^>]*\bhref="(?:\/(?:us|tw|cn)\/)?([^"#?]+)"[^>]*>([^<]+)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const slug = decodeURIComponent(m[1]).trim();
    const label = decodeEntities(m[2]).trim();
    if (slug && label && !map.has(slug)) map.set(slug, label);
  }
  return map;
}

export async function fetchTriLingualGems(log = false) {
  const gems = {};
  await runPool(gemListSlugs, 2, async page => {
    try {
      const [usHtml, twHtml, cnHtml] = await Promise.all([
        fetchText(`https://poe2db.tw/us/${page}`),
        fetchText(`https://poe2db.tw/tw/${page}`),
        fetchText(`https://poe2db.tw/cn/${page}`),
      ]);
      const us = parseGemListHtml(usHtml, 'us');
      const tw = parseGemListHtml(twHtml, 'tw');
      const cn = parseGemListHtml(cnHtml, 'cn');
      for (const [slug, en] of us) {
        if (!gems[en]) {
          const entry = { s: slug };
          if (tw.get(slug) && tw.get(slug) !== en) entry.tw = tw.get(slug);
          if (cn.get(slug) && cn.get(slug) !== en) entry.cn = cn.get(slug);
          gems[en] = entry;
        }
      }
      if (log) console.log(`  gem list ${page}: ${us.size} gems`);
    } catch (error) {
      if (log) console.error(`  gem list failed ${page}: ${error.message}`);
    }
  });
  // The 1.0.1 catalog has stable slugs but its simplified-Chinese gem list
  // currently omits these two translated labels. Use the names on the 1.0.1 notes.
  const reviewedNames = {
    'Toxic Residue': { tw: '毒性殘留', cn: '毒性残留' },
    'Scattered Fragments': { tw: '零星碎片', cn: '零星碎片' },
  };
  for (const [name, labels] of Object.entries(reviewedNames)) {
    if (gems[name]) Object.assign(gems[name], labels);
  }
  return gems;
}

export async function fetchTriLingualPassives(log = false) {
  const catalogs = new Array(passiveListSpecs.length);
  await runPool(passiveListSpecs, 2, async ({ slug: page, kind }, index) => {
    try {
      const [usHtml, twHtml, cnHtml] = await Promise.all([
        fetchText(`https://poe2db.tw/us/${page}`),
        fetchText(`https://poe2db.tw/tw/${page}`),
        fetchText(`https://poe2db.tw/cn/${page}`),
      ]);
      const us = parsePassiveListHtml(usHtml);
      const tw = parsePassiveListHtml(twHtml);
      const cn = parsePassiveListHtml(cnHtml);
      catalogs[index] = { kind, us, tw, cn };
      if (log) console.log(`  passive list ${page}: ${us.size} passives`);
    } catch (error) {
      if (log) console.error(`  passive list failed ${page}: ${error.message}`);
    }
  });
  return mergeTriLingualPassives(catalogs.filter(Boolean));
}

export function mergeTriLingualPassives(catalogs) {
  const passives = {};
  const kindPriority = { notable: 1, ascendancy: 2, keystone: 3 };
  for (const { kind, us, tw, cn } of catalogs) {
    for (const [slug, en] of us) {
      const previous = passives[en];
      if (!previous) {
        const entry = { s: slug, k: kind };
        if (tw.get(slug) && tw.get(slug) !== en) entry.tw = tw.get(slug);
        if (cn.get(slug) && cn.get(slug) !== en) entry.cn = cn.get(slug);
        passives[en] = entry;
        continue;
      }
      if ((kindPriority[kind] ?? 0) > (kindPriority[previous.k] ?? 0)) previous.k = kind;
      if (!previous.tw && tw.get(slug) && tw.get(slug) !== en) previous.tw = tw.get(slug);
      if (!previous.cn && cn.get(slug) && cn.get(slug) !== en) previous.cn = cn.get(slug);
    }
  }
  // 1.0.1's list pages currently assign stale CN labels to these new notable
  // slugs. The localized 1.0.1 patch notes provide the verified names.
  const reviewedNames = {
    'Explosives Expert': { tw: '爆破專家', cn: '爆破专家' },
    'Infinite Incantation': { tw: '無盡咒語', cn: '无尽咒语' },
    'Harmony of Elements': { tw: '元素和諧', cn: '元素和谐' },
  };
  for (const [name, labels] of Object.entries(reviewedNames)) {
    if (passives[name]) Object.assign(passives[name], labels);
  }
  return passives;
}

export function applyReviewedUniqueDisplayNames(items) {
  const next = { ...items };
  const reviewed = {
    Anoint_in_Blood: { en: 'Anoint in Blood', cn: '鲜血祝圣', tw: '鮮血祝聖' },
  };
  for (const [slug, labels] of Object.entries(reviewed)) {
    const source = next[slug];
    if (source?.en?.name !== labels.en) continue;
    next[slug] = { ...source, cn: { ...source.cn, name: labels.cn }, tw: { ...source.tw, name: labels.tw } };
  }
  return next;
}

const htmlEntities = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'",
  '&nbsp;': ' ', '&ndash;': '-', '&mdash;': '-', '&minus;': '-',
};

export function decodeEntities(text) {
  return String(text ?? '').replace(/&(?:amp|lt|gt|quot|#39|apos|nbsp|ndash|mdash|minus|#\d+|#x[\da-f]+);/gi, match => {
    const lower = match.toLowerCase();
    if (htmlEntities[lower]) return htmlEntities[lower];
    if (lower.startsWith('&#x')) return String.fromCodePoint(parseInt(lower.slice(3, -1), 16));
    if (lower.startsWith('&#')) return String.fromCodePoint(parseInt(lower.slice(2, -1), 10));
    return match;
  });
}

function normalizeModRollOrder(text) {
  return String(text ?? '').replace(/\(([+-]?\d+(?:\.\d+)?)-([+-]?\d+(?:\.\d+)?)\)/g,
    (range, a, b) => Number(a) > Number(b) ? `(${b}-${a})` : range);
}

function stripModHtml(html) {
  return decodeEntities(
    String(html ?? '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<span[^>]*class="ndash"[^>]*>[\s\S]*?<\/span>/gi, '-')
      .replace(/<[^>]+>/g, '')
  )
    .split(/\r?\n/)
    .map(line => normalizeModRollOrder(line.replace(/[—–]/g, '-').replace(/\s+/g, ' ').trim()))
    .filter(line => line && !/^local\s+jewel\s+effect\b/i.test(line))
    .join('\n');
}

function extractModsView(html) {
  const marker = 'new ModsView(';
  const idx = html.indexOf(marker);
  if (idx < 0) return null;
  const start = idx + marker.length;
  if (!/^\s*\{/.test(html.slice(start))) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  let end = -1;
  for (let i = start; i < html.length; i++) {
    const code = html.charCodeAt(i);
    if (inStr) {
      if (esc) esc = false;
      else if (code === 92) esc = true;
      else if (code === 34) inStr = false;
    } else {
      if (code === 34) inStr = true;
      else if (code === 123) depth++;
      else if (code === 125) {
        depth--;
        if (depth === 0) {
          end = i + 1;
          break;
        }
      }
    }
  }
  if (end < 0) return null;
  return JSON.parse(html.slice(start, end));
}

function extractArtPairs(html, map) {
  const re = /<a[^>]+href="([^"#?]+)"[^>]*>(?:<span[^>]*>)?\s*<img[^>]+src="https:\/\/cdn\.poe2db\.tw\/image\/(Art\/(?:2DItems|2DArt\/SkillIcons)\/[^"]+)"/gi;
  let match;
  while ((match = re.exec(html))) {
    const rawHref = match[1].replace(/^\/(?:us|tw|cn)\//i, '').trim();
    const artPath = match[2];
    if (!rawHref || rawHref.includes('/') || rawHref === 'Waystones') continue;
    let decoded;
    try {
      decoded = decodeURIComponent(rawHref).replace(/_/g, ' ').trim();
    } catch {
      decoded = rawHref.replace(/_/g, ' ').trim();
    }
    if (!decoded || decoded.length > 100) continue;
    if (!map.has(decoded)) map.set(decoded, artPath);
  }
}

async function fetchText(url, { retries = 2, timeoutMs = 20000 } = {}) {
  const response = await smartFetch(url, { timeoutMs, retries });
  if (!response?.ok) throw new Error(`HTTP ${response?.status ?? 'ERR'} for ${url}`);
  return response.body.toString('utf8');
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index], index);
    }
  }));
  return results;
}

function parseEntrySignature(mod) {
  const gen = Number(mod.ModGenerationTypeID) || 0;
  const level = Number(mod.Level) || 1;
  const fams = Array.isArray(mod.ModFamilyList) ? mod.ModFamilyList : [];
  const numbers = stripModHtml(mod.str).match(/[+-]?\d+(?:\.\d+)?/g) ?? [];
  return JSON.stringify([gen, level, fams, numbers.map(Number)]);
}

function makeLocaleIndex(list) {
  const byId = new Map();
  const bySignature = new Map();
  for (const mod of list) {
    const key = mod.hover;
    if (key) byId.set(key, byId.has(key) ? null : mod);
    const sig = parseEntrySignature(mod);
    bySignature.set(sig, bySignature.has(sig) ? null : mod);
  }
  return { byId, bySignature };
}

const isLocaleHoverUrl = hover => /^https:\/\/cdn\.poe2db\.tw\/cache2\/[a-z]+\//i.test(hover ?? '');

export function mergeSlugLanguages(usData, twData, cnData) {
  const pools = {};
  for (const poolKey of modPoolKeys) {
    const usList = Array.isArray(usData?.[poolKey]) ? usData[poolKey] : [];
    const twList = Array.isArray(twData?.[poolKey]) ? twData[poolKey] : [];
    const cnList = Array.isArray(cnData?.[poolKey]) ? cnData[poolKey] : [];
    if (!usList.length) continue;

    const usIndex = makeLocaleIndex(usList);
    const locales = { tw: makeLocaleIndex(twList), cn: makeLocaleIndex(cnList) };

    const merged = [];
    for (const mod of usList) {
      const en = stripModHtml(mod.str);
      if (!en) continue;
      const sig = parseEntrySignature(mod);

      const record = {
        g: Number(mod.ModGenerationTypeID) || 0,
        l: Number(mod.Level) || 1,
        w: Number(mod.DropChance) || 0,
        f: Array.isArray(mod.ModFamilyList) ? mod.ModFamilyList : [],
        en,
      };
      if (mod.Name) record.n = mod.Name;
      if (mod.hover) record.h = mod.hover;
      record.localeMatch = {};
      for (const [lang, localized] of Object.entries(locales)) {
        const idMatch = mod.hover && usIndex.byId.get(mod.hover) && localized.byId.get(mod.hover);
        const signatureMatch = usIndex.bySignature.get(sig) && localized.bySignature.get(sig);
        const localeSpecificHover = isLocaleHoverUrl(mod.hover) || isLocaleHoverUrl(signatureMatch?.hover);
        const match = idMatch || (localeSpecificHover || (!mod.hover && !signatureMatch?.hover) ? signatureMatch : null);
        if (!match) continue;
        const text = stripModHtml(match.str);
        if (text && text !== en) record[lang] = text;
        if (match.Name && match.Name !== mod.Name) record[`${lang}Name`] = match.Name;
        record.localeMatch[lang] = idMatch ? 'id' : 'signature';
      }
      merged.push(record);
    }
    if (merged.length) pools[poolKey] = merged;
  }
  return pools;
}

export function mergePreviousSlugRecords(pools, previousPools = {}) {
  // Keep a previously published pool when a source page stops exposing that
  // pool. PoE2DB currently omits socketable rows for several item pages, and
  // treating an absent payload as a real deletion would drop valid local data.
  for (const [pool, rows] of Object.entries(previousPools)) {
    if (!Array.isArray(pools[pool]) && Array.isArray(rows)) pools[pool] = rows;
  }
  const sourceKey = row => JSON.stringify([row.g, row.l, row.f, row.en, row.n]);
  for (const [pool, rows] of Object.entries(pools)) {
    const previousRows = previousPools[pool] ?? [];
    const previousByDefinition = new Map();
    const definitionCounts = new Map();
    for (const row of previousRows) {
      const key = sourceKey(row);
      previousByDefinition.set(key, previousByDefinition.has(key) ? null : row);
    }
    for (const row of rows) {
      const key = sourceKey(row);
      definitionCounts.set(key, (definitionCounts.get(key) ?? 0) + 1);
    }
    for (const row of rows) {
      const key = sourceKey(row);
      const previous = previousByDefinition.get(key);
      if (!previous || definitionCounts.get(key) !== 1) continue;
      // Only locale-specific CDN URLs may stand in for a shared hover ID.
      // Two different shared IDs require independent review even for identical rolls.
      if (isLocaleHoverUrl(row.h) && previous.h) row.h = previous.h;
      if (row.h !== previous.h) continue;
      for (const lang of ['tw', 'cn']) {
        if (row[lang] || !previous[lang]) continue;
        row[lang] = previous[lang];
        if (previous[`${lang}Name`] && !row[`${lang}Name`]) row[`${lang}Name`] = previous[`${lang}Name`];
        if (previous.localeMatch?.[lang]) row.localeMatch[lang] = previous.localeMatch[lang];
      }
    }
  }
  return pools;
}

function itemAnchors(html) {
  const items = new Map();
  for (const match of html.matchAll(/<a\b[^>]*\bhref="\/(?:us|tw|cn)\/([^"/?#]+)"[^>]*>\s*<span class="uniqueName">([^<]+)<\/span>\s*<span class="uniqueTypeLine">([^<]+)<\/span>\s*<\/a>/g)) {
    const [, id, name, base] = match;
    items.set(id, { name: decodeEntities(name), base: decodeEntities(base) });
  }
  return items;
}

export function mergeItemLanguages(usHtml, twHtml, cnHtml) {
  const tw = itemAnchors(twHtml);
  const cn = itemAnchors(cnHtml);
  return Object.fromEntries([...itemAnchors(usHtml)].map(([id, en]) => [id, { en, tw: tw.get(id), cn: cn.get(id) }]));
}

export async function fetchSingleSlug(slug, fetchOptions) {
  const encoded = encodeURIComponent(poe2dbAffixPage(slug));
  const [usHtml, twHtml, cnHtml] = await Promise.all([
    fetchText(`https://poe2db.tw/us/${encoded}`, fetchOptions),
    fetchText(`https://poe2db.tw/tw/${encoded}`, fetchOptions),
    fetchText(`https://poe2db.tw/cn/${encoded}`, fetchOptions),
  ]);
  const art = new Map();
  const og = usHtml.match(/<meta\s+property=["']og:image["']\s+content=["']https:\/\/cdn\.poe2db\.tw\/image\/(Art\/(?:2DItems|2DArt\/SkillIcons)\/[^"']+)["']/i);
  if (og) art.set(slug.replace(/_/g, ' '), og[1]);
  extractArtPairs(usHtml, art);
  const pools = mergeSlugLanguages(
    extractModsView(usHtml),
    extractModsView(twHtml),
    extractModsView(cnHtml),
  );
  return { pools, art, items: mergeItemLanguages(usHtml, twHtml, cnHtml) };
}

export async function probePoe2dbPatch(fetchOptions) {
  const html = await fetchText('https://poe2db.tw/tw/', fetchOptions);
  return html.match(/版本\s*(\d+\.\d+\.\d+[a-z]?)/i)?.[1] ?? null;
}

export async function probePoe2dbSamples(localClasses) {
  const slugs = ['Rings', 'Boots_int', 'One_Hand_Maces'].filter(slug => localClasses?.[slug]);
  return Promise.all(slugs.map(async slug => {
    try {
      const { pools } = await fetchSingleSlug(slug, { timeoutMs: 7000, retries: 0 });
      if (!Object.keys(pools).length) return { slug, state: 'unavailable' };
      const matches = JSON.stringify(mergePreviousSlugRecords(pools, localClasses[slug])) === JSON.stringify(localClasses[slug]);
      return { slug, state: matches ? 'same' : 'different' };
    } catch { return { slug, state: 'unavailable' }; }
  }));
}

async function fetchUniqueItemNames() {
  const [us, tw, cn] = await Promise.all(['us', 'tw', 'cn'].map(lang => fetchText(`https://poe2db.tw/${lang}/Unique_item`).catch(() => '')));
  return mergeItemLanguages(us, tw, cn);
}

const defaultL10nSource = { fetchSingleSlug, probePoe2dbPatch, fetchTriLingualGems, fetchTriLingualPassives, fetchUniqueItemNames };

export async function syncL10nToDir(outDir, { slugs, log = false, onProgress, requireComplete = false, previousClasses = {}, previousSyncStatus, previousGems = {}, previousItems = {}, previousPassives = {}, source = defaultL10nSource } = {}) {
  if (!slugs?.length) throw new Error('未找到可用装备大类列表。');
  onProgress?.({ phase: 'probe', completed: 0, total: slugs.length + 2, percent: 2, message: '正在探测流放编年史最新版本…' });
  const patch = await source.probePoe2dbPatch().catch(() => null);
  if (log) console.log(`Syncing l10n for ${slugs.length} slugs from poe2db.tw (patch ${patch})...`);

  const classes = {};
  const itemGroups = {};
  const artMap = new Map();
  const failed = [];
  const retained = {};
  let done = 0;

  await runPool(slugs, 4, async slug => {
    try {
      const { pools, art, items } = await source.fetchSingleSlug(slug);
      if (!Object.keys(pools).length) throw new Error('没有取得装备词池');
      classes[slug] = mergePreviousSlugRecords(pools, previousClasses[slug]);
      itemGroups[slug] = items;
      for (const [k, v] of art) if (!artMap.has(k)) artMap.set(k, v);
      done++;
      const percent = Math.min(88, Math.round((done / slugs.length) * 84) + 4);
      onProgress?.({ phase: 'sync', completed: done, total: slugs.length, percent, message: `正在同步编年史词缀 (${done}/${slugs.length}) · ${slug}` });
      if (log && (done % 10 === 0 || done === slugs.length)) {
        console.log(`  l10n slugs ${done}/${slugs.length}`);
      }
    } catch (error) {
      failed.push(slug);
      if (Object.keys(previousClasses[slug] ?? {}).length) {
        classes[slug] = previousClasses[slug];
        retained[slug] = { since: previousSyncStatus?.retained?.[slug]?.since || new Date().toISOString(), message: error.message };
      }
      if (log) console.error(`  failed ${slug}: ${error.message}`);
    }
  });

  if (!Object.keys(classes).length) {
    throw new Error('无法从流放编年史同步词缀汉化数据，请检查网络连接。');
  }
  const missing = failed.filter(slug => !classes[slug]);
  if (requireComplete && missing.length) throw new Error(`编年史以下部位同步失败且没有可保留的旧词池：${missing.join('、')}`);

  onProgress?.({ phase: 'gems', completed: slugs.length, total: slugs.length + 2, percent: 91, message: '正在同步技能宝石与天赋三语词库…' });
  const [freshGems, freshPassives, uniqueNames] = await Promise.all([
    source.fetchTriLingualGems(log),
    source.fetchTriLingualPassives(log),
    source.fetchUniqueItemNames(),
  ]);
  const gems = { ...previousGems, ...freshGems };
  const passives = { ...previousPassives, ...freshPassives };
  const items = { ...previousItems };
  for (const slug of slugs) for (const [id, record] of Object.entries(itemGroups[slug] ?? {})) {
    items[id] = { ...items[id], ...Object.fromEntries(Object.entries(record).filter(([, value]) => value)) };
  }
  for (const [id, record] of Object.entries(uniqueNames)) {
    items[id] = { ...items[id], ...Object.fromEntries(Object.entries(record).filter(([, value]) => value)) };
  }
  Object.assign(items, applyReviewedUniqueDisplayNames(items));
  onProgress?.({ phase: 'write', completed: slugs.length + 1, total: slugs.length + 2, percent: 96, message: '正在压缩并写入本地词库缓存…' });
  const updatedAt = new Date().toISOString();
  const modsPayload = {
    schema: 1,
    sourceSchema: 2,
    patch,
    updatedAt,
    source: 'poe2db.tw ModsView, Gems & Passives (us/tw/cn)',
    slugCount: Object.keys(classes).length,
    gemCount: Object.keys(gems).length,
    passiveCount: Object.keys(passives).length,
    classes,
    gems,
    passives,
    items,
    syncStatus: { retained, missing },
  };

  await mkdir(outDir, { recursive: true });
  const modsGz = gzipSync(Buffer.from(JSON.stringify(modsPayload)), { level: 9 });
  await writeFile(join(outDir, 'poe2db-mods.json.gz'), modsGz);

  const manifest = {
    schema: 1,
    kind: 'l10n',
    patch,
    updatedAt,
    slugCount: modsPayload.slugCount,
    gemCount: modsPayload.gemCount,
    passiveCount: modsPayload.passiveCount,
    file: 'poe2db-mods.json.gz',
    size: modsGz.length,
    sha256: createHash('sha256').update(modsGz).digest('hex'),
  };
  await writeFile(join(outDir, 'l10n-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  if (log) console.log(`L10n done! ${(modsGz.length / 1024).toFixed(1)}KB (${modsPayload.slugCount} slugs, ${modsPayload.gemCount} gems, ${modsPayload.passiveCount} passives)`);
  return { manifest, artMap, patch, updatedAt, retained: Object.keys(retained) };
}

export async function refreshCatalogOnlyToDir(outDir, { log = true } = {}) {
  const existingPath = join(outDir, 'poe2db-mods.json.gz');
  if (!existsSync(existingPath)) throw new Error(`找不到现有词库：${existingPath}`);
  const existing = JSON.parse(gunzipSync(readFileSync(existingPath)).toString('utf8'));
  const [freshGems, freshPassives] = await Promise.all([
    fetchTriLingualGems(log),
    fetchTriLingualPassives(log),
  ]);
  const gems = { ...(existing.gems ?? {}), ...freshGems };
  const passives = { ...(existing.passives ?? {}), ...freshPassives };
  const updatedAt = new Date().toISOString();
  const nextPayload = {
    ...existing,
    updatedAt,
    source: 'poe2db.tw ModsView, Gems & Passives (us/tw/cn)',
    gemCount: Object.keys(gems).length,
    passiveCount: Object.keys(passives).length,
    gems,
    passives,
  };
  const modsGz = gzipSync(Buffer.from(JSON.stringify(nextPayload)), { level: 9 });
  await writeFile(existingPath, modsGz);
  const manifestPath = join(outDir, 'l10n-manifest.json');
  const prevManifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
  const manifest = {
    ...prevManifest,
    schema: 1,
    kind: 'l10n',
    patch: nextPayload.patch ?? prevManifest.patch ?? null,
    updatedAt,
    slugCount: nextPayload.slugCount ?? Object.keys(nextPayload.classes ?? {}).length,
    gemCount: nextPayload.gemCount,
    passiveCount: nextPayload.passiveCount,
    file: 'poe2db-mods.json.gz',
    size: modsGz.length,
    sha256: createHash('sha256').update(modsGz).digest('hex'),
  };
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  if (log) console.log(`Catalog refresh done! ${(modsGz.length / 1024).toFixed(1)}KB (${manifest.gemCount} gems, ${manifest.passiveCount} passives)`);
  return { manifest, updatedAt };
}

export async function syncAssetsToDir(outDir, { slugs, seedArtMap = null, patch = '1.0.0', treeExport = null, log = false } = {}) {
  const artMap = new Map(seedArtMap ?? []);
  if (!seedArtMap && slugs?.length) {
    if (log) console.log(`Collecting base art from ${slugs.length} slug pages...`);
    await runPool(slugs, 4, async slug => {
      try {
        const html = await fetchText(`https://poe2db.tw/us/${encodeURIComponent(poe2dbAffixPage(slug))}`);
        const og = html.match(/<meta\s+property=["']og:image["']\s+content=["']https:\/\/cdn\.poe2db\.tw\/image\/(Art\/(?:2DItems|2DArt\/SkillIcons)\/[^"']+)["']/i);
        if (og) artMap.set(slug.replace(/_/g, ' '), og[1]);
        extractArtPairs(html, artMap);
      } catch { /* ignore individual page error */ }
    });
  }

  if (log) console.log('Syncing gem & unique art lists...');
  await runPool(artListPages, 3, async url => {
    try {
      const html = await fetchText(url);
      extractArtPairs(html, artMap);
      if (log) console.log(`  art page ok: ${url} (total art=${artMap.size})`);
    } catch (error) {
      if (log) console.error(`  art page failed ${url}: ${error.message}`);
    }
  });

  // Reforging currency names and art changed together in 1.0.0C. Keep old snapshots renderable.
  for (const [name, previous] of [['Sanguar Resin', 'Crimson Copper'], ['Sanguar Thread', 'Crimson Leather'], ['Sanguar Oil', 'Crimson Silver']]) {
    const path = 'Art/2DItems/Currency/ConquerorsofWraeclast/' + name.replace(' ', '') + '.webp';
    if (!artMap.has(name)) artMap.set(name, path);
    if (!artMap.has(previous)) artMap.set(previous, artMap.get(name));
  }
  const updatedAt = new Date().toISOString();
  const artObject = Object.fromEntries([...artMap.entries()].sort((a, b) => a[0].localeCompare(b[0])));
  const artPayload = {
    schema: 1,
    patch,
    updatedAt,
    count: Object.keys(artObject).length,
    art: artObject,
  };

  await mkdir(outDir, { recursive: true });
  const artGz = gzipSync(Buffer.from(JSON.stringify(artPayload)), { level: 9 });
  await writeFile(join(outDir, 'art-index.json.gz'), artGz);

  const treeRoot = join(outDir, 'tree');
  const requiredTreeFiles = ['data.json.gz', 'frame.webp', 'mastery-effect-active.webp', 'skills.webp'];
  const treeVersions = existsSync(treeRoot)
    ? readdirSync(treeRoot, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && /^\d+_\d+(?:_\d+)?$/.test(entry.name))
      .map(entry => entry.name)
      .sort()
    : [];
  const completeTreeVersions = treeVersions.filter(version =>
    requiredTreeFiles.every(file => existsSync(join(treeRoot, version, file))));
  const treeFiles = completeTreeVersions.flatMap(version => requiredTreeFiles.map(file => {
    const bytes = readFileSync(join(treeRoot, version, file));
    return { file: `tree/${version}/${file}`, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  }));
  if (!completeTreeVersions.length) throw new Error('没有完整的官方天赋树坐标与图集资源，无法生成资源包清单。');
  const previousManifestPath = join(outDir, 'assets-manifest.json');
  const previousManifest = existsSync(previousManifestPath)
    ? JSON.parse(readFileSync(previousManifestPath, 'utf8'))
    : {};
  const primaryTreeVersion = completeTreeVersions.includes(previousManifest.treeVersion)
    ? previousManifest.treeVersion
    : completeTreeVersions.at(-1);

  const manifest = {
    schema: 1,
    kind: 'assets',
    patch,
    treeVersion: primaryTreeVersion,
    treeVersions: completeTreeVersions,
    updatedAt,
    artCount: artPayload.count,
    artIndex: {
      file: 'art-index.json.gz',
      size: artGz.length,
      sha256: createHash('sha256').update(artGz).digest('hex'),
    },
    tree: treeFiles,
    ...(treeExport || previousManifest.treeExport ? { treeExport: treeExport || previousManifest.treeExport } : {}),
  };
  await writeFile(join(outDir, 'assets-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  if (log) console.log(`Assets done! art=${(artGz.length / 1024).toFixed(1)}KB (${artPayload.count} entries)`);
  return manifest;
}

async function main() {
  const onlyIdx = process.argv.indexOf('--only');
  const only = onlyIdx >= 0 ? process.argv[onlyIdx + 1] : 'all';
  const existingModsPath = join(l10nDir, 'poe2db-mods.json.gz');
  const previous = existsSync(existingModsPath) ? JSON.parse(gunzipSync(readFileSync(existingModsPath))) : {};
  let slugs = [];
  if (existsSync(fallbackWeightsPath)) {
    const weights = JSON.parse(gunzipSync(readFileSync(fallbackWeightsPath)).toString('utf8'));
    slugs = Object.keys(weights.classes ?? {});
  } else if (existsSync(existingModsPath)) {
    const existing = JSON.parse(gunzipSync(readFileSync(existingModsPath)).toString('utf8'));
    slugs = Object.keys(existing.classes ?? {});
  }
  let seedArtMap = null;
  let patch = '1.0.0';
  if (only === 'catalog') {
    await refreshCatalogOnlyToDir(l10nDir, { log: true });
    return;
  }
  if (only === 'all' || only === 'l10n') {
    const res = await syncL10nToDir(l10nDir, { slugs, log: true, requireComplete: true, previousClasses: previous.classes,
      previousSyncStatus: previous.syncStatus, previousGems: previous.gems, previousPassives: previous.passives, previousItems: previous.items });
    seedArtMap = res.artMap;
    patch = res.patch;
  }
  if (only === 'all' || only === 'assets') {
    await syncAssetsToDir(assetsDir, { slugs, seedArtMap, patch, log: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
