import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { smartFetch } from './net-fetch.mjs';
import { activeAssetsDir } from './assets-store.mjs';

const pending = new Map();
const unavailable = new Map();
const waiting = [];
let running = 0;
let indexCache;
let discoveredCache;
let discoveredDir;
let discoveredSaveTimer;

const fallbackArtPaths = {
  Ruby: 'Art/2DItems/Jewels/RubyJewel.webp',
  Emerald: 'Art/2DItems/Jewels/EmeraldJewel.webp',
  Sapphire: 'Art/2DItems/Jewels/SapphireJewel.webp',
  Diamond: 'Art/2DItems/Jewels/DiamondJewel.webp',
  'Time-Lost Ruby': 'Art/2DItems/Jewels/SpecialRubyJewel.webp',
  'Time-Lost Emerald': 'Art/2DItems/Jewels/SpecialEmeraldJewel.webp',
  'Time-Lost Sapphire': 'Art/2DItems/Jewels/SpecialSapphireJewel.webp',
  'Time-Lost Diamond': 'Art/2DItems/Jewels/TimelostDiamondJewel.webp',
  'Topaz Charm': 'Art/2DItems/Charms/Basetypes/TopazCharm.webp',
  'Thawing Charm': 'Art/2DItems/Charms/Basetypes/ThawingCharm.webp',
  'Pearl Ring': 'Art/2DItems/Rings/Basetypes/PearlRing.webp',
  'Bloodstone Amulet': 'Art/2DItems/Amulets/Basetypes/BloodstoneAmulet.webp',
  'Amor Mandragora': 'Art/2DItems/Offhand/Talismans/Uniques/AmorMandragora.webp',
  'Changeling Talisman': 'Art/2DItems/Offhand/Talismans/ChangelingTalisman.webp',
  'Frost Bomb': 'art/2dart/skillicons/4k/sorceressfrostbomb.webp',
  'Living Lightning': 'art/2dart/skillicons/support/4k/livinglightningsupport.webp',
  'Bidding I': 'art/2dart/skillicons/support/4k/biddingsupport.webp',
  Malice: 'art/2dart/skillicons/4k/maliceweaponskill.webp',
  'Raise Shield': 'art/2dart/skillicons/4k/bruteshieldblock.webp',
  'Mark for Death': 'art/2dart/skillicons/support/4k/singleoutsupport.webp',
  'Last Gasp': 'art/2dart/skillicons/support/4k/lastgaspsupport.webp',
  'Kelari, the Tainted Sands': 'art/2dart/skillicons/4k/sorceresssummonsanddjinn.webp',
  'Skeletal Warrior': 'art/2dart/skillicons/4k/witchwarriorskeleton.webp',
  'Bind Spectre': 'art/2dart/skillicons/4k/witchbindspectre.webp',
  'Skeletal Frost Mage': 'art/2dart/skillicons/4k/witchfrostskeleton.webp',
  Thorns: 'Art/2DArt/SkillIcons/passives/ThornsNode1.webp',
  'Skeletal Arsonist': 'art/2dart/skillicons/4k/witcharsonistskeleton.webp',
  'Skeletal Sniper': 'art/2dart/skillicons/4k/witcharcherskeleton.webp',
  Pounce: 'art/2dart/skillicons/4k/druidwolfleapattack.webp',
  "Kurgal's Leash": 'Art/2DItems/Gems/New/NewSupport/Lineage/AbyssKurgal.webp',
  "Vorana's Siege": 'Art/2DItems/Gems/New/NewSupport/Lineage/VoranasSiege.webp',
  "Dialla's Desire": 'Art/2DItems/Gems/New/NewSupport/Lineage/Dialla.webp',
  "Uhtred's Augury": 'Art/2DItems/Gems/New/NewSupport/Lineage/LineageUhtredGreater.webp',
  "Breachlord's Amalgam": 'Art/2DItems/Gems/New/NewSupport/Lineage/BreachlordsAmalgam.webp',
  "Rakiata's Flow": 'Art/2DItems/Gems/New/NewSupport/Lineage/Rakiata.webp',
  "Khatal's Rejuvenation": 'Art/2DItems/Gems/New/NewSupport/Lineage/LineageKhatal.webp',
  "Ahn's Citadel": 'Art/2DItems/Gems/New/NewSupport/Lineage/LineageAhnChisel.webp',
  "Kaom's Madness": 'Art/2DItems/Gems/New/NewSupport/Lineage/LineageKaom.webp',
  "Uruk's Smelting": 'Art/2DItems/Gems/New/NewSupport/Lineage/LineageArmourBreak.webp',
  "Uhtred's Omen": 'Art/2DItems/Gems/New/NewSupport/Lineage/LineageUhtredStandard.webp',
  "Uhtred's Constellation": 'Art/2DItems/Gems/New/NewSupport/Lineage/UhtredsConstellation.webp',
};

function loadArtIndex(rootDir, dataDir = rootDir) {
  if (indexCache) return indexCache;
  const exact = new Map(Object.entries(fallbackArtPaths));
  const lower = new Map();
  let source = 'fallback';
  let count = exact.size;

  const candidates = [];
  if (dataDir) candidates.push([join(activeAssetsDir(dataDir), 'art-index.json.gz'), 'cache']);
  if (rootDir) {
    candidates.push([join(rootDir, 'assets', 'art-index.json.gz'), 'builtin']);
    candidates.push([join(rootDir, 'data', 'art-index.json.gz'), 'legacy']);
  }

  for (const [filePath, tag] of candidates) {
    if (!existsSync(filePath)) continue;
    try {
      const payload = JSON.parse(gunzipSync(readFileSync(filePath)).toString('utf8'));
      for (const [name, artPath] of Object.entries(payload?.art ?? {})) {
        if (name && artPath && !exact.has(name)) exact.set(name, artPath);
      }
      source = tag;
      count = exact.size;
      break;
    } catch {
      // Ignore corrupt cache and fall through to next candidate.
    }
  }

  for (const [name, artPath] of exact) {
    const key = name.toLowerCase();
    if (!lower.has(key)) lower.set(key, artPath);
  }
  indexCache = { exact, lower, source, count };
  return indexCache;
}

export function reloadArtIndex() {
  indexCache = undefined;
  unavailable.clear();
}

export function getArtIndexStats(rootDir, dataDir = rootDir) {
  const idx = loadArtIndex(rootDir, dataDir);
  return { artSource: idx.source, artCount: idx.count };
}

function loadDiscovered(cacheDir) {
  if (discoveredCache && discoveredDir === cacheDir) return discoveredCache;
  discoveredDir = cacheDir;
  discoveredCache = new Map();
  const filePath = join(cacheDir, 'discovered-art.json');
  if (existsSync(filePath)) {
    try {
      const obj = JSON.parse(readFileSync(filePath, 'utf8'));
      for (const [k, v] of Object.entries(obj)) discoveredCache.set(k, v);
    } catch {
      // Ignore corrupt discovered cache.
    }
  }
  return discoveredCache;
}

function saveDiscoveredSoon(cacheDir) {
  if (discoveredSaveTimer) return;
  discoveredSaveTimer = setTimeout(async () => {
    discoveredSaveTimer = undefined;
    try {
      await mkdir(cacheDir, { recursive: true });
      const obj = Object.fromEntries(discoveredCache ?? []);
      await writeFile(join(cacheDir, 'discovered-art.json'), JSON.stringify(obj), 'utf8');
    } catch {
      // Best-effort persistence.
    }
  }, 500);
}

function lookupIndexedPath(rootDir, dataDir, cacheDir, name) {
  const idx = loadArtIndex(rootDir, dataDir);
  const discovered = loadDiscovered(cacheDir);
  const strippedTier = name.replace(/\s+(?:I|II|III|IV|V)$/, '');
  const variants = [
    name,
    name.replace(/^(?:Runeforged|Exceptional|Superior)\s+/i, ''),
    strippedTier,
    strippedTier ? strippedTier + ' I' : '',
    strippedTier ? strippedTier + ' II' : '',
    strippedTier ? strippedTier + ' III' : '',
  ];
  for (const candidate of variants) {
    if (!candidate) continue;
    const key = candidate.toLowerCase();
    // PoE2DB may omit apostrophes from indexed names such as Atziris Rule.
    const hit = idx.exact.get(candidate)
      ?? discovered.get(candidate)
      ?? idx.lower.get(key)
      ?? idx.lower.get(key.replace(/['’]/g, ''));
    if (hit) return hit;
  }
  return null;
}

function limited(operation) {
  return new Promise((resolve, reject) => {
    const start = () => {
      running++;
      operation().then(resolve, reject).finally(() => {
        running--;
        waiting.shift()?.();
      });
    };
    if (running < 8) start();
    else waiting.push(start);
  });
}

async function findWikiImage(name) {
  const clean = name.trim();
  const slugs = [...new Set([
    clean.replace(/'/g, '').replace(/\s+/g, '_'),
    clean.replace(/\s+/g, '_'),
    clean.replace(/\s+(?:I|II|III|IV|V)$/, '').replace(/'/g, '').replace(/\s+/g, '_'),
  ].filter(Boolean))];
  for (const slug of slugs) {
    const page = 'https://poe2db.tw/us/' + encodeURIComponent(slug);
    const response = await smartFetch(page, { timeoutMs: 8000, retries: 1 });
    if (!response?.ok) continue;
    const text = response.body.toString('utf8');
    const url = text.match(/<meta\s+property=["']og:image["']\s+content=["'](https:\/\/cdn\.poe2db\.tw\/image\/([^"']+))["']/i);
    if (url && /^Art\/(?:2DItems|2DArt\/SkillIcons)\//i.test(url[2])) {
      return url[2];
    }
  }
  throw new Error('图标未收录');
}

async function downloadArt(rootDir, dataDir, cacheDir, name) {
  const filePath = join(cacheDir, createHash('sha256').update(name).digest('hex') + '.webp');
  try {
    return await readFile(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  let artPath = lookupIndexedPath(rootDir, dataDir, cacheDir, name);
  if (!artPath) {
    artPath = await findWikiImage(name);
    const discovered = loadDiscovered(cacheDir);
    discovered.set(name, artPath);
    saveDiscoveredSoon(cacheDir);
  }
  const url = 'https://cdn.poe2db.tw/image/' + artPath;
  const response = await smartFetch(url, { timeoutMs: 8000, retries: 1 });
  if (!response?.ok) throw new Error('图标下载失败');
  const bytes = response.body;
  if (bytes.length < 12 || bytes.length > 800_000 ||
    bytes.subarray(0, 4).toString() !== 'RIFF' || bytes.subarray(8, 12).toString() !== 'WEBP') {
    throw new Error('图标格式不可用');
  }
  await mkdir(cacheDir, { recursive: true });
  await writeFile(filePath, bytes);
  return bytes;
}

export async function getIcon(cacheDir, name, rootDir, dataDir = rootDir) {
  const list = Array.isArray(name) ? name : String(name ?? '').split('|');
  const candidates = [...new Set(list.map(v => String(v ?? '').trim()).filter(v =>
    v && v.length <= 100 && !/[\/\\\u0000-\u001f]/u.test(v)
  ))];
  if (!candidates.length) return null;

  // Prefer already-indexed candidate first so we never waste wiki requests on rare/fallback names
  const ordered = [
    ...candidates.filter(c => lookupIndexedPath(rootDir, dataDir, cacheDir, c)),
    ...candidates.filter(c => !lookupIndexedPath(rootDir, dataDir, cacheDir, c)),
  ];

  for (const candidate of ordered) {
    if ((unavailable.get(candidate) ?? 0) > Date.now()) continue;
    if (!pending.has(candidate)) {
      pending.set(candidate, limited(() => downloadArt(rootDir, dataDir, cacheDir, candidate)).catch(() => {
        if (unavailable.size >= 500) unavailable.clear();
        unavailable.set(candidate, Date.now() + 60_000);
        return null;
      }).finally(() => pending.delete(candidate)));
    }
    const bytes = await pending.get(candidate);
    if (bytes) return bytes;
  }
  return null;
}
