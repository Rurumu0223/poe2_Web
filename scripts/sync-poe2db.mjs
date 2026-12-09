import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dataDir = join(root, 'data');
const fallbackWeightsPath = join(root, '..', 'pob4agents2', 'bin', 'assets', 'ssot', 'data', 'modsview_weights.json.gz');

const modPoolKeys = [
  'normal', 'essence', 'perfect_essence', 'desecrated',
  'breach_otherworldly', 'breach_minion', 'breach_caster',
  'corrupted', 'corruption_upgrade', 'liquid', 'destruction',
  'chronomancy', 'marksman', 'decay', 'soul', 'berserking', 'rotmother',
  'socketable', 'bonded',
];

const artListPages = [
  'https://poe2db.tw/us/Unique_item',
  'https://poe2db.tw/us/Skill_Gems',
  'https://poe2db.tw/us/Support_Gems',
  'https://poe2db.tw/us/Spirit_Gems',
  'https://poe2db.tw/us/Meta_Gems',
];

const htmlEntities = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'",
  '&nbsp;': ' ', '&ndash;': '-', '&mdash;': '-', '&minus;': '-',
};

function decodeEntities(text) {
  return String(text ?? '').replace(/&(?:amp|lt|gt|quot|#39|apos|nbsp|ndash|mdash|minus|#\d+|#x[\da-f]+);/gi, match => {
    const lower = match.toLowerCase();
    if (htmlEntities[lower]) return htmlEntities[lower];
    if (lower.startsWith('&#x')) return String.fromCodePoint(parseInt(lower.slice(3, -1), 16));
    if (lower.startsWith('&#')) return String.fromCodePoint(parseInt(lower.slice(2, -1), 10));
    return match;
  });
}

function stripModHtml(html) {
  return decodeEntities(
    String(html ?? '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<span[^>]*class="ndash"[^>]*>[\s\S]*?<\/span>/gi, '-')
      .replace(/<[^>]+>/g, '')
  )
    .split(/\r?\n/)
    .map(line => line.replace(/[—–]/g, '-').replace(/\s+/g, ' ').trim())
    .filter(line => line && !/^local\s+jewel\s+effect\b/i.test(line))
    .join('\n');
}

function extractModsView(html) {
  const marker = 'new ModsView(';
  const idx = html.indexOf(marker);
  if (idx < 0) return null;
  const start = idx + marker.length;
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

async function fetchText(url, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      return await response.text();
    } catch (error) {
      if (attempt === retries) throw error;
      await new Promise(resolve => setTimeout(resolve, 600 * (attempt + 1)));
    }
  }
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
  return `${gen}|${level}|${fams.join(',')}`;
}

function mergeSlugLanguages(usData, twData, cnData) {
  const pools = {};
  for (const poolKey of modPoolKeys) {
    const usList = Array.isArray(usData?.[poolKey]) ? usData[poolKey] : [];
    const twList = Array.isArray(twData?.[poolKey]) ? twData[poolKey] : [];
    const cnList = Array.isArray(cnData?.[poolKey]) ? cnData[poolKey] : [];
    if (!usList.length) continue;

    const twBySig = new Map();
    const cnBySig = new Map();
    for (const [index, mod] of twList.entries()) {
      const sig = parseEntrySignature(mod);
      if (!twBySig.has(sig)) twBySig.set(sig, []);
      twBySig.get(sig).push({ index, mod });
    }
    for (const [index, mod] of cnList.entries()) {
      const sig = parseEntrySignature(mod);
      if (!cnBySig.has(sig)) cnBySig.set(sig, []);
      cnBySig.get(sig).push({ index, mod });
    }
    const twUsed = new Map();
    const cnUsed = new Map();

    const merged = [];
    for (const [index, mod] of usList.entries()) {
      const en = stripModHtml(mod.str);
      if (!en) continue;
      const sig = parseEntrySignature(mod);

      let twMod = twList[index] && parseEntrySignature(twList[index]) === sig ? twList[index] : null;
      if (!twMod) {
        const bucket = twBySig.get(sig) ?? [];
        const offset = twUsed.get(sig) ?? 0;
        if (offset < bucket.length) {
          twMod = bucket[offset].mod;
          twUsed.set(sig, offset + 1);
        }
      }
      let cnMod = cnList[index] && parseEntrySignature(cnList[index]) === sig ? cnList[index] : null;
      if (!cnMod) {
        const bucket = cnBySig.get(sig) ?? [];
        const offset = cnUsed.get(sig) ?? 0;
        if (offset < bucket.length) {
          cnMod = bucket[offset].mod;
          cnUsed.set(sig, offset + 1);
        }
      }

      const tw = twMod ? stripModHtml(twMod.str) : null;
      const cn = cnMod ? stripModHtml(cnMod.str) : null;
      const record = {
        g: Number(mod.ModGenerationTypeID) || 0,
        l: Number(mod.Level) || 1,
        w: Number(mod.DropChance) || 0,
        f: Array.isArray(mod.ModFamilyList) ? mod.ModFamilyList : [],
        en,
      };
      if (mod.Name) record.n = mod.Name;
      if (tw && tw !== en) record.tw = tw;
      if (cn && cn !== en) record.cn = cn;
      merged.push(record);
    }
    if (merged.length) pools[poolKey] = merged;
  }
  return pools;
}

export async function fetchSingleSlug(slug) {
  const encoded = encodeURIComponent(slug);
  const [usHtml, twHtml, cnHtml] = await Promise.all([
    fetchText(`https://poe2db.tw/us/${encoded}`),
    fetchText(`https://poe2db.tw/tw/${encoded}`),
    fetchText(`https://poe2db.tw/cn/${encoded}`),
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
  return { pools, art };
}

export async function syncAllToDir(outDir, { slugs, log = false } = {}) {
  if (!slugs?.length) throw new Error('未找到可用装备大类列表。');
  const homeHtml = await fetchText('https://poe2db.tw/tw/').catch(() => '');
  const versionMatch = homeHtml.match(/版本\s*(0\.\d+\.\d+[a-z]?|1\.\d+\.\d+[a-z]?)/i);
  const patch = versionMatch ? versionMatch[1] : '1.0.0';
  if (log) console.log(`Syncing ${slugs.length} slugs from poe2db.tw (patch ${patch})...`);

  const classes = {};
  const artMap = new Map();
  let done = 0;

  await runPool(slugs, 4, async slug => {
    try {
      const { pools, art } = await fetchSingleSlug(slug);
      classes[slug] = pools;
      for (const [k, v] of art) if (!artMap.has(k)) artMap.set(k, v);
      done++;
      if (log && (done % 10 === 0 || done === slugs.length)) {
        console.log(`  slugs ${done}/${slugs.length} (art=${artMap.size})`);
      }
    } catch (error) {
      if (log) console.error(`  failed ${slug}: ${error.message}`);
    }
  });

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

  if (!Object.keys(classes).length) {
    throw new Error('无法从流放编年史同步词缀数据，请检查网络连接。');
  }

  const updatedAt = new Date().toISOString();
  const modsPayload = {
    schema: 1,
    patch,
    updatedAt,
    source: 'poe2db.tw ModsView (us/tw/cn)',
    slugCount: Object.keys(classes).length,
    classes,
  };
  const artObject = Object.fromEntries([...artMap.entries()].sort((a, b) => a[0].localeCompare(b[0])));
  const artPayload = {
    schema: 1,
    patch,
    updatedAt,
    count: Object.keys(artObject).length,
    art: artObject,
  };

  await mkdir(outDir, { recursive: true });
  const modsGz = gzipSync(Buffer.from(JSON.stringify(modsPayload)), { level: 9 });
  const artGz = gzipSync(Buffer.from(JSON.stringify(artPayload)), { level: 9 });
  await writeFile(join(outDir, 'poe2db-mods.json.gz'), modsGz);
  await writeFile(join(outDir, 'art-index.json.gz'), artGz);

  const manifest = {
    schema: 1,
    patch,
    updatedAt,
    slugCount: modsPayload.slugCount,
    artCount: artPayload.count,
    files: {
      mods: { path: 'data/poe2db-mods.json.gz', size: modsGz.length, sha256: createHash('sha256').update(modsGz).digest('hex') },
      art: { path: 'data/art-index.json.gz', size: artGz.length, sha256: createHash('sha256').update(artGz).digest('hex') },
    },
  };
  await writeFile(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  if (log) console.log(`Done! mods=${(modsGz.length / 1024).toFixed(1)}KB (${modsPayload.slugCount} slugs), art=${(artGz.length / 1024).toFixed(1)}KB (${artPayload.count} entries)`);
  return manifest;
}

async function main() {
  const existingModsPath = join(dataDir, 'poe2db-mods.json.gz');
  let slugs = [];
  if (existsSync(fallbackWeightsPath)) {
    const weights = JSON.parse(gunzipSync(readFileSync(fallbackWeightsPath)).toString('utf8'));
    slugs = Object.keys(weights.classes ?? {});
  } else if (existsSync(existingModsPath)) {
    const existing = JSON.parse(gunzipSync(readFileSync(existingModsPath)).toString('utf8'));
    slugs = Object.keys(existing.classes ?? {});
  }
  await syncAllToDir(dataDir, { slugs, log: true });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
