import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  TRADE_FILTER_SCHEMA_VERSION,
  compileTradeBatch,
  compileTradeLink,
  evaluateTradeStats,
  getTradeMappingRevision,
} from './trade-search.mjs';
import { loadTradeRules } from './trade-rules.mjs';

export const TRADE_WISHLIST_SCHEMA_VERSION = 'poe2-trade-wishlist/1.0';
const WISHLIST_FILE = '.trade-wishlist.json';
const MAX_ITEMS = 120;

export const CATEGORY_DEFAULT_ICONS = Object.freeze({
  'armour.helmet': 'Ancestral Tiara',
  'armour.chest': 'Feathered Raiment',
  'armour.gloves': 'Sirenscale Gloves',
  'armour.boots': 'Sekhema Sandals',
  'armour.shield': 'Blacksteel Crest Shield',
  'armour.focus': 'Leyline Focus',
  'armour.buckler': 'Gutspike Buckler',
  'armour.quiver': 'Penetrating Quiver',
  'accessory.amulet': 'Portent Amulet',
  'accessory.ring': 'Unset Ring',
  'accessory.belt': 'Heavy Belt',
  'weapon.wand': 'Twisted Wand',
  'weapon.staff': 'Dark Staff',
  'weapon.warstaff': 'Dreaming Quarterstaff',
  'weapon.sceptre': 'Aromatic Sceptre',
  'weapon.bow': 'Obliterator Bow',
  'weapon.crossbow': 'Gemini Crossbow',
  'weapon.spear': 'Flying Spear',
  'weapon.onemace': 'Strife Pick',
  'weapon.twomace': 'Tawhoan Greatclub',
  'weapon.onesword': 'Messer',
  'weapon.twosword': 'Flanged Greatblade',
  'weapon.oneaxe': 'Battle Axe',
  'weapon.twoaxe': 'Ceremonial Halberd',
  'weapon.dagger': 'Parrying Dagger',
  'weapon.claw': 'Armoured Claw',
  'weapon.flail': 'Tearing Flail',
  'weapon.talisman': 'Jade Talisman',
  jewel: 'Sapphire',
  flask: 'Transcendent Life Flask',
  charm: 'Cleansing Charm',
  gem: 'Frost Bomb',
  'gem.activegem': 'Frost Bomb',
  'gem.supportgem': 'Controlled Destruction',
  'gem.metagem': 'Cast on Critical',
});

export function resolveWishlistIcons(spec) {
  const catFallback = CATEGORY_DEFAULT_ICONS[spec?.category] || 'Sapphire';
  const isGem = Boolean(spec?.isGem || String(spec?.category || '').startsWith('gem'));
  if (isGem) {
    const primary = spec?.gemName || catFallback;
    const secondary = catFallback !== primary ? catFallback : 'Frost Bomb';
    return { iconName: primary, fallbackIconName: secondary, rarity: 'gem' };
  }
  const primary = (spec?.isUnique && spec?.uniqueName)
    ? spec.uniqueName
    : (spec?.baseName || catFallback);
  const secondary = (spec?.baseName && spec.baseName !== primary)
    ? spec.baseName
    : (catFallback !== primary ? catFallback : 'Sapphire');
  const rarity = spec?.isUnique
    ? 'unique'
    : (['normal', 'magic', 'rare', 'unique'].includes(spec?.rarity) ? spec.rarity : String(spec?.source?.rarity || 'rare').toLowerCase());
  return { iconName: primary, fallbackIconName: secondary, rarity };
}

let writeQueue = Promise.resolve();
function withLock(task) {
  const next = writeQueue.then(task, task);
  writeQueue = next.catch(() => {});
  return next;
}

function filePathFor(dataDir) {
  return join(dataDir, WISHLIST_FILE);
}

function makeItemId() {
  return `wl_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
}

function deriveLabel(spec, rules, lang = 'cn') {
  if ((spec?.isGem || String(spec?.category || '').startsWith('gem')) && spec?.gemName) {
    const srcName = spec?.source?.names?.[lang];
    return srcName && srcName !== spec.gemName
      ? `${srcName} (${spec.gemName})`
      : spec.gemName;
  }
  if (spec?.isUnique && spec?.uniqueName) {
    const srcName = spec?.source?.names?.[lang];
    return srcName && srcName !== spec.uniqueName
      ? `${srcName} (${spec.uniqueName})`
      : spec.uniqueName;
  }
  if (spec?.limitBaseType && spec?.baseName) {
    const srcBase = spec?.source?.bases?.[lang];
    return srcBase && srcBase !== spec.baseName
      ? `${srcBase} (${spec.baseName})`
      : spec.baseName;
  }
  const cat = rules.categoryById.get(spec?.category);
  if (cat) return cat.labels?.[lang] || cat.labels?.en || cat.id;
  return lang === 'en' ? 'Custom Trade Filter' : '手动市集筛选';
}

function normalizeStore(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) {
    return { schemaVersion: TRADE_WISHLIST_SCHEMA_VERSION, updatedAt: null, items: [] };
  }
  return {
    schemaVersion: TRADE_WISHLIST_SCHEMA_VERSION,
    updatedAt: raw.updatedAt || null,
    items: raw.items
      .filter(it => it && typeof it === 'object' && typeof it.id === 'string' && it.spec)
      .map(it => {
        if (it.iconName && it.fallbackIconName && it.rarity) return it;
        const visual = resolveWishlistIcons(it.spec);
        return {
          ...it,
          iconName: it.iconName || visual.iconName,
          fallbackIconName: it.fallbackIconName || visual.fallbackIconName,
          rarity: it.rarity || visual.rarity,
          ...(it.dedupeKey ? { dedupeKey: String(it.dedupeKey) } : {}),
          ...(it.planTag ? { planTag: it.planTag } : {}),
        };
      }),
  };
}

const COMPILED_WISHLIST_VERSION = 12;

async function readStore(ctx, lang = 'cn') {
  const p = filePathFor(ctx.dataDir);
  if (!existsSync(p)) {
    return { schemaVersion: TRADE_WISHLIST_SCHEMA_VERSION, updatedAt: null, items: [] };
  }
  let parsed;
  try {
    parsed = JSON.parse(await readFile(p, 'utf8'));
  } catch {
    return { schemaVersion: TRADE_WISHLIST_SCHEMA_VERSION, updatedAt: null, items: [] };
  }
  const store = normalizeStore(parsed);
  let mappingFingerprint = null;
  try { mappingFingerprint = getTradeMappingRevision(ctx); } catch { /* Recompile to a blocked link if the database is unavailable. */ }
  store.items = store.items.map(item => {
    if (mappingFingerprint && item.compiled?.mappingFingerprint === mappingFingerprint
      && item.compiled?.validationVersion === COMPILED_WISHLIST_VERSION) return item;
    let spec = item.spec;
    if (Array.isArray(spec?.stats) && spec.stats.some(r => r?.hybridGroupId)) {
      try {
        const next = evaluateTradeStats({ ...spec, autoDisableForeign: false }, ctx);
        for (const [i, row] of next.stats.entries()) {
          // Repair only explicit tier chip clicks saved with a standalone ladder.
          // A hand-entered bound is independent of the tier, even if out of range.
          const old = spec.stats[i];
          if (!row.hybridGroupId || !row.selectedTier || old.tierLadder?.hybridSeries || !row.tierLadder.hybridSeries) continue;
          const previous = old.tierLadder?.tiers?.find(t => t.tier === row.selectedTier);
          const corrected = row.tierLadder.tiers.find(t => t.tier === row.selectedTier);
          if (previous && corrected && old.min === (previous.min ?? previous.max)) row.min = corrected.min ?? corrected.max;
        }
        spec = { ...spec, stats: next.stats };
      } catch { /* The compiler below still reports invalid or unavailable mappings. */ }
    }
    return { ...item, spec, compiled: summarizeItemForStorage(spec, ctx, lang).compiled };
  });
  return store;
}

async function writeStore(dataDir, store) {
  await mkdir(dataDir, { recursive: true });
  const p = filePathFor(dataDir);
  const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
  const payload = {
    schemaVersion: TRADE_WISHLIST_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    items: store.items.slice(0, MAX_ITEMS),
  };
  await writeFile(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  await rename(tmp, p);
  return payload;
}

function summarizeItemForStorage(spec, ctx, lang = 'cn') {
  const rules = loadTradeRules(ctx);
  const cleanSpec = {
    schemaVersion: TRADE_FILTER_SCHEMA_VERSION,
    ...spec,
    ...(spec?.stats === undefined ? { stats: [] } : { stats: spec.stats }),
  };
  let compiled = null;
  let compileError = null;
  try {
    compiled = compileTradeLink({ ...cleanSpec, lang, allowDropUnresolved: false }, ctx);
  } catch (err) {
    compileError = err?.message || '编译筛选链接失败';
  }
  const visual = resolveWishlistIcons(cleanSpec);
  return {
    spec: cleanSpec,
    defaultLabel: deriveLabel(cleanSpec, rules, lang),
    iconName: visual.iconName,
    fallbackIconName: visual.fallbackIconName,
    rarity: visual.rarity,
    compiled: compiled
      ? {
          validationVersion: COMPILED_WISHLIST_VERSION,
          mappingFingerprint: compiled.mappingFingerprint,
          ready: compiled.ready,
          requiresConfirmation: compiled.requiresConfirmation,
          prefillVerified: compiled.prefillVerified,
          realm: compiled.realm,
          league: compiled.league,
          tradeUrl: compiled.ready ? compiled.tradeUrl : null,
          portalUrl: compiled.portalUrl,
          appliedSummary: compiled.appliedSummary,
          unresolvedCount: compiled.unresolvedFilters?.length ?? 0,
          feasibilityCount: compiled.feasibilityIssues?.length ?? 0,
          warnings: compiled.warnings ?? [],
          copyChecklist: compiled.copyChecklist || '',
        }
      : {
          validationVersion: COMPILED_WISHLIST_VERSION,
          ready: false,
          requiresConfirmation: true,
          prefillVerified: false,
          realm: cleanSpec.realm || 'intl',
          league: cleanSpec.league || 'Standard',
          tradeUrl: null,
          portalUrl: null,
          appliedSummary: null,
          unresolvedCount: 0,
          feasibilityCount: 0,
          warnings: compileError ? [compileError] : [],
          copyChecklist: '',
          error: compileError,
        },
  };
}

export async function listTradeWishlist(ctx, { lang = 'cn' } = {}) {
  const store = await readStore(ctx, lang);
  return {
    schemaVersion: TRADE_WISHLIST_SCHEMA_VERSION,
    updatedAt: store.updatedAt,
    count: store.items.length,
    purchasedCount: store.items.filter(i => i.purchased).length,
    items: store.items,
    lang,
  };
}

export async function upsertTradeWishlistItem(ctx, {
  id = null,
  label,
  note = null,
  purchased = null,
  sourceTag = null,
  spec,
  lang = 'cn',
} = {}) {
  if (!spec || typeof spec !== 'object') {
    throw new Error('缺少市集筛选 spec 数据。');
  }
  return withLock(async () => {
    const store = await readStore(ctx, lang);
    const existingIdx = id ? store.items.findIndex(item => item.id === id) : -1;
    if (id && existingIdx < 0) throw new Error('此预购条目已不存在。');
    const hasValidStatsArray = Array.isArray(spec.stats)
      && spec.stats.every(row => row && typeof row === 'object' && !Array.isArray(row));
    const evaluated = hasValidStatsArray
      ? evaluateTradeStats({ ...spec, autoDisableForeign: false }, ctx)
      : null;
    const enrichedSpec = evaluated
      ? {
          ...spec,
          poolSlugs: evaluated.poolSlugs,
          maxAffixPerSide: evaluated.maxAffixPerSide,
          stats: evaluated.stats,
        }
      : { ...spec };
    const { spec: cleanSpec, defaultLabel, iconName, fallbackIconName, rarity, compiled } = summarizeItemForStorage(enrichedSpec, ctx, lang);
    const now = new Date().toISOString();

    const customLabel = typeof label === 'string' ? label.trim() : '';
    let savedItem;
    if (existingIdx >= 0) {
      const prev = store.items[existingIdx];
      savedItem = {
        ...prev,
        label: customLabel || (label === undefined && prev.customLabel ? prev.label : defaultLabel),
        customLabel: Boolean(customLabel || (label === undefined && prev.customLabel)),
        note: note !== null ? String(note).trim() : (prev.note || ''),
        purchased: purchased !== null ? Boolean(purchased) : Boolean(prev.purchased),
        sourceTag: sourceTag || prev.sourceTag || 'manual',
        iconName,
        fallbackIconName,
        rarity,
        updatedAt: now,
        spec: cleanSpec,
        compiled,
      };
      store.items[existingIdx] = savedItem;
    } else {
      savedItem = {
        id: makeItemId(),
        label: customLabel || defaultLabel,
        customLabel: Boolean(customLabel),
        note: note ? String(note).trim() : '',
        purchased: Boolean(purchased),
        sourceTag: sourceTag || (cleanSpec.source?.itemId ? (cleanSpec.source?.side === 'reference' ? 'reference' : 'current') : 'manual'),
        iconName,
        fallbackIconName,
        rarity,
        createdAt: now,
        updatedAt: now,
        spec: cleanSpec,
        compiled,
      };
      store.items.unshift(savedItem);
    }

    const written = await writeStore(ctx.dataDir, store);
    return {
      item: savedItem,
      wishlist: {
        schemaVersion: TRADE_WISHLIST_SCHEMA_VERSION,
        updatedAt: written.updatedAt,
        count: written.items.length,
        purchasedCount: written.items.filter(i => i.purchased).length,
        items: written.items,
      },
    };
  });
}

export async function importTradeWishlistBatch(ctx, batchSpec = {}) {
  const mode = batchSpec?.mode === 'replace' ? 'replace' : 'append';
  const lang = ['tw', 'cn', 'en'].includes(batchSpec?.lang) ? batchSpec.lang : 'cn';
  const sourceTag = batchSpec?.sourceTag || 'batch';
  const compiledBatch = compileTradeBatch({ ...batchSpec, lang }, ctx);

  return withLock(async () => {
    const store = await readStore(ctx, lang);
    const now = new Date().toISOString();
    const added = [];
    let dedupedCount = 0;
    const failed = [];
    const rawEntries = Array.isArray(batchSpec?.items) ? batchSpec.items : [];
    const existingByDedupe = new Map();
    if (mode !== 'replace') {
      store.items.forEach((it, idx) => {
        if (it?.dedupeKey) existingByDedupe.set(String(it.dedupeKey), idx);
      });
    }

    for (const entry of compiledBatch.items) {
      if (!entry.ok || !entry.draft) {
        failed.push({ index: entry.index, id: entry.id, label: entry.label, error: entry.error });
        continue;
      }
      const rawEntry = rawEntries[entry.index] ?? {};
      const dedupeKey = typeof rawEntry.dedupeKey === 'string' && rawEntry.dedupeKey.trim()
        ? rawEntry.dedupeKey.trim()
        : null;
      const entryNote = typeof rawEntry.note === 'string' ? rawEntry.note.trim() : '';
      const planTag = rawEntry.planTag && typeof rawEntry.planTag === 'object' ? rawEntry.planTag : null;

      const { spec: cleanSpec, defaultLabel, iconName, fallbackIconName, rarity, compiled } = summarizeItemForStorage(entry.draft, ctx, lang);
      if (dedupeKey && existingByDedupe.has(dedupeKey)) {
        const existingIdx = existingByDedupe.get(dedupeKey);
        const prev = store.items[existingIdx];
        store.items[existingIdx] = {
          ...prev,
          label: entry.label || (prev.customLabel ? prev.label : defaultLabel),
          customLabel: Boolean(entry.label) || Boolean(prev.customLabel),
          note: entryNote || prev.note || '',
          sourceTag,
          dedupeKey,
          ...(planTag ? { planTag } : (prev.planTag ? { planTag: prev.planTag } : {})),
          iconName,
          fallbackIconName,
          rarity,
          updatedAt: now,
          spec: cleanSpec,
          compiled,
        };
        dedupedCount += 1;
        continue;
      }

      const item = {
        id: makeItemId(),
        label: entry.label || defaultLabel,
        customLabel: Boolean(entry.label),
        note: entryNote,
        purchased: false,
        sourceTag,
        ...(dedupeKey ? { dedupeKey } : {}),
        ...(planTag ? { planTag } : {}),
        iconName,
        fallbackIconName,
        rarity,
        createdAt: now,
        updatedAt: now,
        spec: cleanSpec,
        compiled,
      };
      added.push(item);
      if (dedupeKey && mode !== 'replace') existingByDedupe.set(dedupeKey, -1);
    }

    store.items = mode === 'replace' ? added : [...added, ...store.items];
    const written = await writeStore(ctx.dataDir, store);
    return {
      addedCount: added.length,
      dedupedCount,
      failedCount: failed.length,
      failed,
      wishlist: {
        schemaVersion: TRADE_WISHLIST_SCHEMA_VERSION,
        updatedAt: written.updatedAt,
        count: written.items.length,
        purchasedCount: written.items.filter(i => i.purchased).length,
        items: written.items,
      },
    };
  });
}

export async function updateTradeWishlistEntry(ctx, { id, purchased = undefined, label = undefined, note = undefined } = {}) {
  if (!id) throw new Error('缺少预购清单条目 ID。');
  return withLock(async () => {
    const store = await readStore(ctx);
    const idx = store.items.findIndex(item => item.id === id);
    if (idx < 0) return null;
    const prev = store.items[idx];
    const next = {
      ...prev,
      purchased: purchased !== undefined ? Boolean(purchased) : prev.purchased,
      label: typeof label === 'string' && label.trim() ? label.trim() : prev.label,
      customLabel: typeof label === 'string' && label.trim() ? true : prev.customLabel,
      note: typeof note === 'string' ? note.trim() : prev.note,
      updatedAt: new Date().toISOString(),
    };
    store.items[idx] = next;
    const written = await writeStore(ctx.dataDir, store);
    return {
      item: next,
      wishlist: {
        schemaVersion: TRADE_WISHLIST_SCHEMA_VERSION,
        updatedAt: written.updatedAt,
        count: written.items.length,
        purchasedCount: written.items.filter(i => i.purchased).length,
        items: written.items,
      },
    };
  });
}

export async function deleteTradeWishlistEntries(ctx, { id = null, clearPurchased = false, clearAll = false } = {}) {
  return withLock(async () => {
    const store = await readStore(ctx);
    if (clearAll) {
      store.items = [];
    } else if (clearPurchased) {
      store.items = store.items.filter(item => !item.purchased);
    } else if (id) {
      store.items = store.items.filter(item => item.id !== id);
    }
    const written = await writeStore(ctx.dataDir, store);
    return {
      wishlist: {
        schemaVersion: TRADE_WISHLIST_SCHEMA_VERSION,
        updatedAt: written.updatedAt,
        count: written.items.length,
        purchasedCount: written.items.filter(i => i.purchased).length,
        items: written.items,
      },
    };
  });
}

export async function refreshTradeWishlistAll(ctx, { lang = 'cn', realm = null, league = null } = {}) {
  return withLock(async () => {
    const store = await readStore(ctx, lang);
    const now = new Date().toISOString();
    store.items = store.items.map(item => {
      const nextSpec = {
        ...item.spec,
        ...(realm ? { realm } : {}),
        ...(league ? { league } : {}),
      };
      const hasValidStatsArray = Array.isArray(nextSpec.stats)
        && nextSpec.stats.every(row => row && typeof row === 'object' && !Array.isArray(row));
      const evaluated = hasValidStatsArray
        ? evaluateTradeStats({ ...nextSpec, autoDisableForeign: false }, ctx)
        : null;
      const enrichedSpec = evaluated
        ? {
            ...nextSpec,
            poolSlugs: evaluated.poolSlugs,
            maxAffixPerSide: evaluated.maxAffixPerSide,
            stats: evaluated.stats,
          }
        : nextSpec;
      const { spec: cleanSpec, defaultLabel, iconName, fallbackIconName, rarity, compiled } = summarizeItemForStorage(enrichedSpec, ctx, lang);
      return {
        ...item,
        label: item.customLabel ? item.label : defaultLabel,
        iconName,
        fallbackIconName,
        rarity,
        updatedAt: now,
        spec: cleanSpec,
        compiled,
      };
    });
    const written = await writeStore(ctx.dataDir, store);
    return {
      wishlist: {
        schemaVersion: TRADE_WISHLIST_SCHEMA_VERSION,
        updatedAt: written.updatedAt,
        count: written.items.length,
        purchasedCount: written.items.filter(i => i.purchased).length,
        items: written.items,
      },
    };
  });
}
