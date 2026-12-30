import { createHash } from 'node:crypto';
import { isEffectiveAffix } from './item-effects.mjs';
import { isAscendancySkill } from './trade-affix-links.mjs';

export const BUILD_SNAPSHOT_SCHEMA_VERSION = 'poe2-build-snapshot/1.0';
export const ANALYSIS_BUNDLE_SCHEMA_VERSION = 'poe2-analysis-bundle/1.0';

function pickLangMap(obj, lang = 'all') {
  if (!obj || typeof obj !== 'object') return null;
  if (lang === 'all') return obj;
  if (lang === 'en') return { en: obj.en ?? null };
  return { en: obj.en ?? null, [lang]: obj[lang] ?? obj.en ?? null };
}

function cleanLangMap(obj, fallback = null, lang = 'all') {
  if (!obj || typeof obj !== 'object') {
    if (!fallback) return null;
    return pickLangMap({ en: fallback, tw: fallback, cn: fallback }, lang);
  }
  const en = obj.en ?? fallback ?? null;
  const tw = obj.tw ?? en ?? null;
  const cn = obj.cn ?? tw ?? en ?? null;
  if (!en && !tw && !cn) return null;
  return pickLangMap({ en, tw, cn }, lang);
}

function classifySlotCategory(slot) {
  const name = String(slot?.name ?? slot?.slot ?? '');
  if (slot?.isJewel || slot?.nodeId || /^Jewel\s+\d+$/i.test(name)) return 'jewel';
  if (slot?.isFlask || /^(?:Flask|Charm)\s*\d*$/i.test(name)) return 'accessory';
  return 'gear';
}

function normalizeAffixRecord(record, lang = 'all') {
  if (!record || typeof record !== 'object' || !isEffectiveAffix(record)) return null;
  const lines = Array.isArray(record.lines)
    ? record.lines
    : (Array.isArray(record.texts) ? record.texts : (record.text ? [record.text] : []));
  const rawLinesByLang = record.linesByLang ?? record.textsByLang ?? null;
  const linesByLang = pickLangMap(rawLinesByLang, lang);
  const tagsByLang = pickLangMap(record.tagsByLang, lang);
  return {
    affixType: record.affixType ?? 'other',
    pool: record.pool ?? null,
    families: record.families ?? [],
    ranges: record.ranges ?? [],
    templates: record.templates ?? null,
    sourceFlags: record.sourceFlags ?? record.tagKeys ?? [],
    ...(record.origin ? { origin: { ...record.origin, names: pickLangMap(record.origin.names, lang) } } : {}),
    tier: record.tier ?? null,
    tierCount: record.tierCount ?? null,
    tierLabel: record.tierNote || (record.tier ? `T${record.tier}` : null),
    modId: record.modId ?? null,
    affixLinkKey: record.affixLinkKey ?? null,
    tradeStatIds: Array.isArray(record.tradeStatIds) ? record.tradeStatIds : null,
    tradeParts: Array.isArray(record.tradeParts) ? record.tradeParts : null,
    ilvlReq: record.ilvlReq ?? null,
    rangeText: record.rangeText ?? null,
    rollPct: typeof record.rollPct === 'number' ? record.rollPct : null,
    tagKeys: Array.isArray(record.tagKeys) ? record.tagKeys : [],
    tags: Array.isArray(record.tags) ? record.tags : [],
    tagsByLang,
    text: record.text ?? lines.join(' / '),
    lines,
    linesByLang,
    values: Array.isArray(record.values) ? record.values : [],
    ...(record.unresolvedRoll ? { unresolvedRoll: true } : {}),
    dbUrl: record.dbUrl ?? record.dbUrls?.tw ?? null,
  };
}

function normalizeItem(item, slotByItemId, lang = 'all') {
  const slotInfo = slotByItemId.get(item.id) ?? null;
  const affixData = item.affixData ?? {};
  const groups = affixData.groups ?? {};
  const slotKey = slotInfo?.name ?? slotInfo?.slot ?? item.usedIn?.[0] ?? item.primarySlot ?? null;
  return {
    id: item.id,
    poe2dbId: item.poe2dbId ?? null,
    slotKey,
    slotLabel: slotInfo?.label ?? null,
    slotLabelZh: slotInfo?.labelZh ?? null,
    socketIndex: slotInfo?.socketIndex ?? null,
    nodeId: slotInfo?.nodeId ?? null,
    weaponSet: slotInfo?.weaponSet ?? null,
    equipped: Boolean(slotInfo && slotInfo.shown !== false),
    category: slotInfo ? classifySlotCategory(slotInfo) : (affixData.isJewel ? 'jewel' : 'gear'),
    rarity: item.rarity ?? null,
    type: item.type ?? null,
    name: item.title || item.name || null,
    baseName: item.baseName ?? null,
    names: cleanLangMap(item.names, item.title || item.name, lang),
    bases: cleanLangMap(item.bases, item.baseName, lang),
    itemLevel: affixData.itemLevel ?? item.itemLevel ?? null,
    quality: item.quality ?? null,
    sockets: item.sockets ?? affixData.sockets ?? null,
    runes: Array.isArray(item.runes) ? item.runes : Array.isArray(affixData.runes) ? affixData.runes : [],
    corrupted: Boolean(item.corrupted || affixData.corrupted),
    mirrored: Boolean(item.mirrored || affixData.mirrored),
    fractured: Boolean(item.fractured || affixData.fractured),
    unidentified: Boolean(item.unidentified || affixData.unidentified),
    sanctified: Boolean(affixData.sanctified),
    slug: affixData.slug ?? null,
    dbUrl: affixData.dbUrl ?? affixData.dbUrls?.tw ?? null,
    dbUrls: pickLangMap(affixData.dbUrls, lang),
    properties: Array.isArray(item.properties) ? item.properties : [],
    affixes: {
      prefixCount: affixData.prefixCount ?? (groups.prefixes?.length ?? 0),
      suffixCount: affixData.suffixCount ?? (groups.suffixes?.length ?? 0),
      implicits: (groups.implicits ?? []).map(r => normalizeAffixRecord(r, lang)).filter(Boolean),
      prefixes: (groups.prefixes ?? []).map(r => normalizeAffixRecord(r, lang)).filter(Boolean),
      suffixes: (groups.suffixes ?? []).map(r => normalizeAffixRecord(r, lang)).filter(Boolean),
      others: (groups.others ?? []).map(r => normalizeAffixRecord(r, lang)).filter(Boolean),
    },
  };
}

function normalizeStatSourceEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const out = {
    category: entry.category ?? null,
    label: entry.label ?? null,
    labelByLang: entry.labelByLang ?? null,
    value: entry.value ?? null,
    number: typeof entry.number === 'number' ? entry.number : null,
    kind: entry.kind ?? null,
  };
  if (entry.slotKey) out.slotKey = entry.slotKey;
  if (entry.slot) out.slot = entry.slot;
  if (entry.itemId !== undefined && entry.itemId !== null) out.itemId = entry.itemId;
  if (entry.nodeId !== undefined && entry.nodeId !== null) out.nodeId = entry.nodeId;
  if (entry.detail) out.detail = entry.detail;
  if (entry.factor) out.factor = entry.factor;
  if (Array.isArray(entry.mods) && entry.mods.length) out.mods = entry.mods;
  return out;
}

function normalizeModifierLedgerSource(src, lang = 'all') {
  if (!src || typeof src !== 'object') return null;
  const out = { ...src };
  if (src.slotByLang) out.slotByLang = pickLangMap(src.slotByLang, lang);
  if (src.itemNameByLang) out.itemNameByLang = pickLangMap(src.itemNameByLang, lang);
  if (src.nodeNameByLang) out.nodeNameByLang = pickLangMap(src.nodeNameByLang, lang);
  if (src.tagsByLang) out.tagsByLang = pickLangMap(src.tagsByLang, lang);
  if (src.origin?.names) out.origin = { ...src.origin, names: pickLangMap(src.origin.names, lang) };
  if (src.lineByLang) out.lineByLang = pickLangMap(src.lineByLang, lang);
  if (src.dbUrls) out.dbUrls = pickLangMap(src.dbUrls, lang);
  return out;
}

function normalizeModifierLedger(ledger, lang = 'all') {
  if (!ledger || typeof ledger !== 'object' || !Array.isArray(ledger.rows)) return null;
  return {
    schemaVersion: ledger.schemaVersion ?? 'poe2-modifier-ledger/1.0',
    revision: ledger.revision ?? null,
    context: ledger.context ? { ...ledger.context } : null,
    categories: Array.isArray(ledger.categories) ? ledger.categories.map(c => ({ id: c.id, labels: pickLangMap(c.labels, lang) })) : [],
    summary: ledger.summary ? { ...ledger.summary } : null,
    rows: ledger.rows.map(row => ({
      ...row,
      labelByLang: pickLangMap(row.labelByLang, lang),
      scope: row.scope ? {
        ...row.scope,
        ...(row.scope.slotByLang ? { slotByLang: pickLangMap(row.scope.slotByLang, lang) } : {}),
      } : null,
      groups: {
        equipment: {
          ...(row.groups?.equipment ?? { count: 0, value: null, valueMin: null, valueMax: null, hasUnknown: false }),
          sources: (row.groups?.equipment?.sources ?? []).map(s => normalizeModifierLedgerSource(s, lang)).filter(Boolean),
        },
        tree: {
          ...(row.groups?.tree ?? { count: 0, value: null, valueMin: null, valueMax: null, hasUnknown: false }),
          sources: (row.groups?.tree?.sources ?? []).map(s => normalizeModifierLedgerSource(s, lang)).filter(Boolean),
        },
        jewel: {
          ...(row.groups?.jewel ?? { count: 0, value: null, valueMin: null, valueMax: null, hasUnknown: false }),
          sources: (row.groups?.jewel?.sources ?? []).map(s => normalizeModifierLedgerSource(s, lang)).filter(Boolean),
        },
      },
    })),
  };
}

function normalizeStatSources(statSources) {
  if (!statSources?.stats || typeof statSources.stats !== 'object') return null;
  const stats = {};
  for (const [statKey, part] of Object.entries(statSources.stats)) {
    if (!part || typeof part !== 'object') continue;
    const normalized = {
      equipment: (part.equipment ?? []).map(normalizeStatSourceEntry).filter(Boolean),
      jewels: (part.jewels ?? []).map(normalizeStatSourceEntry).filter(Boolean),
      accessories: (part.accessories ?? []).map(normalizeStatSourceEntry).filter(Boolean),
      skills: (part.skills ?? []).map(normalizeStatSourceEntry).filter(Boolean),
      conversion: (part.conversion ?? []).map(normalizeStatSourceEntry).filter(Boolean),
      tree: (part.tree ?? []).map(normalizeStatSourceEntry).filter(Boolean),
      other: (part.other ?? []).map(normalizeStatSourceEntry).filter(Boolean),
      formula: Array.isArray(part.formula) ? part.formula : [],
    };
    if (part.relatedGroups && typeof part.relatedGroups === 'object') {
      normalized.relatedGroups = Object.fromEntries(
        Object.entries(part.relatedGroups).map(([bucket, list]) => [
          bucket,
          (list ?? []).map(normalizeStatSourceEntry).filter(Boolean),
        ]),
      );
    }
    stats[statKey] = normalized;
  }
  return {
    weaponSet: statSources.weaponSet ?? 1,
    stats,
  };
}

function extractPoE2DBSlugFromUrls(dbUrls) {
  const url = dbUrls?.en || dbUrls?.tw || dbUrls?.cn || null;
  if (typeof url !== 'string') return null;
  const m = url.match(/poe2db\.tw\/(?:us|tw|cn)\/([^#?]+)/i);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
}

function normalizeSupportEffect(eff, lang = 'all') {
  if (!eff || typeof eff !== 'object') return null;
  return {
    key: eff.key ?? null,
    numeric: typeof eff.numeric === 'number' ? eff.numeric : null,
    unit: eff.unit ?? null,
    displayValue: eff.displayValue ?? null,
    textByLang: pickLangMap(eff.textByLang, lang),
    labelByLang: pickLangMap(eff.labelByLang, lang),
  };
}

function normalizeSkills(skills, weaponSetState, lang = 'all') {
  const wsList = Array.isArray(skills?.skillWeaponSets)
    ? skills.skillWeaponSets
    : (Array.isArray(weaponSetState?.skillWeaponSets) ? weaponSetState.skillWeaponSets : []);
  const wsByIndex = new Map(wsList.map(item => [item.index, item]));

  const groups = (skills?.groups ?? []).map(group => {
    const ws = wsByIndex.get(group.index) ?? null;
    return {
      index: group.index,
      isMain: Boolean(group.isMain),
      enabled: group.enabled !== false,
      includeInFullDPS: Boolean(group.includeInFullDPS),
      slot: group.slot ?? null,
      source: group.source ?? null,
      weaponSets: ws ? {
        set1: Boolean(ws.set1),
        set2: Boolean(ws.set2),
        forcedBoth: Boolean(ws.forcedBoth),
      } : null,
      displayLabel: group.displayLabel ?? null,
      displayNames: cleanLangMap(group.displayNames, group.displayLabel, lang),
      supportBindings: group.supportBindings ?? null,
      gems: (group.gems ?? []).map((gem, gemIdx) => {
        const isGroupGrantedActive = Boolean(group.source && !gem.support && gemIdx === 0);
        const isInnateSkill = /SkillGem(?:PlayerDefault|Innate)/i.test(gem.gemId ?? '');
        const isMissingGemId = !gem.gemId && Boolean(gem.skillId);
        const fromNode = isAscendancySkill(gem);
        const fromItem = !fromNode && Boolean(gem.fromItem || isGroupGrantedActive);
        const tradeable = Boolean(!fromItem && !fromNode && !isInnateSkill && !isMissingGemId && (gem.nameSpec || gem.name || gem.names?.en));
        return {
          gemId: gem.gemId ?? null,
          skillId: gem.skillId ?? null,
          poe2dbSlug: gem.poe2dbSlug ?? extractPoE2DBSlugFromUrls(gem.dbUrls),
          name: gem.name || gem.nameSpec || null,
          names: cleanLangMap(gem.names, gem.name || gem.nameSpec, lang),
          support: Boolean(gem.support),
          tradeable,
          tradeCategory: tradeable ? (gem.tradeCategory || (gem.support ? 'gem.supportgem' : 'gem.activegem')) : null,
          tradeOptionIds: Array.isArray(gem.tradeOptionIds) ? gem.tradeOptionIds : null,
          enabled: gem.enabled !== false,
          level: gem.level ?? null,
          effectiveLevel: gem.effectiveLevel ?? gem.level ?? null,
          quality: gem.quality ?? null,
          effectiveQuality: gem.effectiveQuality ?? gem.quality ?? null,
          corrupted: Boolean(gem.corrupted),
          fromItem,
          fromNode,
          supportTier: gem.supportTier ?? null,
          supportStats: Array.isArray(gem.supportStats) ? gem.supportStats : null,
          supportEffects: Array.isArray(gem.supportEffects)
            ? gem.supportEffects.map(eff => normalizeSupportEffect(eff, lang)).filter(Boolean)
            : null,
          dbUrls: pickLangMap(gem.dbUrls, lang),
        };
      }),
    };
  });
  return {
    activeGroupIndex: skills?.activeGroupIndex ?? skills?.mainSocketGroup ?? groups.find(g => g.isMain)?.index ?? null,
    groupCount: groups.length,
    groups,
  };
}

function normalizePassiveTree(tree, jewelsByNodeId, lang = 'all', fallbackVersion = null) {
  if (!tree) return null;
  const version = tree.versionStamp?.treeVersion ?? tree.specs?.find(spec => spec.active)?.treeVersion
    ?? tree.version ?? fallbackVersion ?? tree.nodes?.[0]?.treeVersion ?? null;
  const allocatedSet = new Set(
    (tree.allocatedNodes ?? tree.nodesAllocated ?? tree.allocated ?? [])
      .map(n => Number(typeof n === 'object' ? n?.id : n))
      .filter(Number.isFinite),
  );
  const allNodes = Array.isArray(tree.nodes) ? tree.nodes : [];
  const nodeById = new Map(allNodes.map(n => [Number(n.id), n]));
  const keystoneNames = new Set((Array.isArray(tree.keystones) ? tree.keystones : []).map(k => (typeof k === 'string' ? k : k?.name)).filter(Boolean));
  const overrides = (tree.overrides && typeof tree.overrides === 'object') ? tree.overrides : {};
  const allocatedNodes = [];
  const ascendancyNodes = [];
  const notables = [];
  const jewelSockets = [];
  let overrideCount = 0;

  for (const id of [...allocatedSet].sort((a, b) => a - b)) {
    const raw = nodeById.get(id);
    const ov = overrides[String(id)] ?? null;
    if (ov) overrideCount += 1;
    const effectiveName = ov?.name ?? raw?.name ?? null;
    const effectiveNames = ov
      ? cleanLangMap(ov.names ?? { en: ov.name, tw: ov.nameZh ?? ov.name, cn: ov.nameZh ?? ov.name }, effectiveName, lang)
      : cleanLangMap(raw?.names, raw?.name, lang);
    const effectiveStats = Array.isArray(ov?.stats) && (ov.stats.length || ov.conqueredSocket)
      ? ov.stats
      : (Array.isArray(raw?.stats) ? raw.stats : []);
    const effectiveStatsByLang = ov
      ? pickLangMap(ov.statsByLang ?? {
        en: ov.stats ?? effectiveStats,
        tw: ov.statsZh ?? ov.stats ?? effectiveStats,
        cn: ov.statsZh ?? ov.stats ?? effectiveStats,
      }, lang)
      : pickLangMap(raw?.statsByLang, lang);
    const isJewelSocket = Boolean(raw?.isJewelSocket || jewelsByNodeId.has(id) || /Jewel Socket/i.test(effectiveName ?? ''));
    const isKeystone = Boolean(raw?.isKeystone || (effectiveName && keystoneNames.has(effectiveName)));
    const isRenamedOverride = Boolean(
      ov?.conqueredSocket || (ov?.name && raw?.name
      && String(ov.name).trim().toLowerCase() !== String(raw.name).trim().toLowerCase()),
    );

    const summary = {
      id,
      treeVersion: version,
      poe2dbId: isRenamedOverride ? (ov?.poe2dbId ?? null) : (raw?.poe2dbId ?? null),
      poe2dbSlug: isRenamedOverride ? (ov?.poe2dbSlug ?? extractPoE2DBSlugFromUrls(ov?.dbUrls)) : (raw?.poe2dbSlug ?? extractPoE2DBSlugFromUrls(raw?.dbUrls)),
      dbUrls: isRenamedOverride ? pickLangMap(ov?.dbUrls, lang) : pickLangMap(raw?.dbUrls, lang),
      name: effectiveName,
      names: effectiveNames,
      ascendancy: raw?.ascendancy ?? null,
      notable: Boolean(raw?.notable),
      isKeystone,
      isJewelSocket,
      tradeOptionIds: isRenamedOverride ? null : (Array.isArray(raw?.tradeOptionIds) ? raw.tradeOptionIds : null),
      overrideReason: ov?.why ?? null,
      ...(ov?.conqueredSocket ? { jewelNodeId: Number(ov.conqueredSocket), originalName: ov.originalName ?? raw?.name } : {}),
      ...(isRenamedOverride ? { overrideRenamed: true } : {}),
      stats: effectiveStats,
      statsByLang: effectiveStatsByLang,
    };
    allocatedNodes.push(summary);
    if (summary.ascendancy) ascendancyNodes.push({ id, poe2dbId: summary.poe2dbId, name: summary.name, names: summary.names, ascendancy: summary.ascendancy });
    if (summary.notable) notables.push({ id, poe2dbId: summary.poe2dbId, name: summary.name, names: summary.names, isKeystone });
    if (isJewelSocket) {
      const jewel = jewelsByNodeId.get(id) ?? null;
      jewelSockets.push({
        nodeId: id,
        name: summary.name,
        itemId: jewel?.id ?? null,
        poe2dbId: jewel?.poe2dbId ?? null,
        jewelName: jewel?.name ?? null,
        jewelNames: jewel?.names ?? null,
      });
    }
  }

  return {
    version,
    points: tree.points ?? null,
    weaponSetState: tree.weaponSetState ? {
      useSecondWeaponSet: Boolean(tree.weaponSetState.useSecondWeaponSet),
      weaponSet1Used: tree.weaponSetState.weaponSet1Used ?? null,
      weaponSet2Used: tree.weaponSetState.weaponSet2Used ?? null,
      allocMode: tree.weaponSetState.allocMode ?? null,
    } : null,
    allocatedCount: allocatedSet.size,
    overrideCount,
    allocatedNodeIds: [...allocatedSet].sort((a, b) => a - b),
    keystones: Array.isArray(tree.keystones) ? tree.keystones : [],
    ascendancyNotables: Array.isArray(tree.ascendancyNotables) ? tree.ascendancyNotables : [],
    ascendancyNodes,
    notables,
    jewelSockets,
    allocatedNodes,
  };
}

function extractNormalizedCoreStats(raw, defence) {
  const s = { ...(defence ?? {}), ...(raw ?? {}) };
  return {
    attributes: {
      strength: s.Str ?? null,
      dexterity: s.Dex ?? null,
      intelligence: s.Int ?? null,
    },
    pools: {
      life: s.Life ?? null,
      lifeUnreserved: s.LifeUnreserved ?? null,
      energyShield: s.EnergyShield ?? null,
      mana: s.Mana ?? null,
      manaUnreserved: s.ManaUnreserved ?? null,
      spirit: s.Spirit ?? null,
      spiritUnreserved: s.SpiritUnreserved ?? null,
    },
    defences: {
      armour: s.Armour ?? null,
      evasion: s.Evasion ?? null,
      blockChance: s.EffectiveBlockChance ?? s.BlockChance ?? null,
      totalEhp: s.TotalEHP ?? null,
      physicalMaxHit: s.PhysicalMaximumHitTaken ?? null,
      elementalMaxHit: s.EleMaxHit ?? null,
      fireMaxHit: s.FireMaximumHitTaken ?? null,
      coldMaxHit: s.ColdMaximumHitTaken ?? null,
      lightningMaxHit: s.LightningMaximumHitTaken ?? null,
      chaosMaxHit: s.ChaosMaximumHitTaken ?? null,
    },
    resistances: {
      fire: s.FireResist ?? null,
      fireOverCap: s.FireResistOverCap ?? null,
      cold: s.ColdResist ?? null,
      coldOverCap: s.ColdResistOverCap ?? null,
      lightning: s.LightningResist ?? null,
      lightningOverCap: s.LightningResistOverCap ?? null,
      chaos: s.ChaosResist ?? null,
      chaosOverCap: s.ChaosResistOverCap ?? null,
    },
    offence: {
      combinedDps: s.CombinedDPS ?? null,
      totalDps: s.TotalDPS ?? null,
      fullDps: s.FullDPS ?? null,
      averageDamage: s.AverageDamage ?? null,
      speed: s.Speed ?? null,
      critChance: s.CritChance ?? null,
      critMultiplier: s.CritMultiplier ?? null,
      hitChance: s.HitChance ?? null,
      manaCost: s.ManaCost ?? null,
    },
    raw: s,
  };
}

function normalizeConfig(config, dirtyConfig) {
  if (!config && !dirtyConfig) return null;
  const inputs = (config?.inputs && typeof config.inputs === 'object') ? config.inputs : {};
  const customMods = typeof config?.customMods === 'string' && config.customMods.trim()
    ? config.customMods.trim().split(/\r?\n/).filter(Boolean)
    : [];
  const questRewards = {};
  const combatToggles = {};
  for (const [key, value] of Object.entries(inputs)) {
    if (key.startsWith('quest')) questRewards[key] = value;
    else combatToggles[key] = value;
  }
  return {
    activeConfigSetId: config?.activeConfigSetId ?? null,
    resistancePenalty: config?.vars?.resistancePenalty ?? null,
    enemySizePreset: config?.vars?.enemySizePreset ?? null,
    combatToggles,
    questRewards,
    customMods,
    dirtyConfig: dirtyConfig ? {
      inflationToggleCount: dirtyConfig.inflationToggleCount ?? 0,
      hiddenActiveCount: dirtyConfig.hiddenActiveCount ?? 0,
      entries: Array.isArray(dirtyConfig.dirtyEntries) ? dirtyConfig.dirtyEntries : [],
    } : null,
  };
}

function normalizeUnsimulatedMechanics(audit, slotGate) {
  const um = audit?.unsupportedMods ?? null;
  const gate = audit?.redTextGate ?? um?.gate ?? slotGate ?? null;
  if (!um && !gate) return null;
  const simplify = item => ({
    kind: item.kind ?? null,
    tier: item.tier ?? null,
    sourceKind: item.sourceKind ?? null,
    slot: item.slot ?? null,
    weaponSet: item.weaponSet ?? null,
    sourceName: item.sourceName ?? null,
    sourceNameZh: item.sourceNameZh ?? null,
    line: item.line ?? null,
    affectedDimensions: Array.isArray(item.affectedDimensions) ? item.affectedDimensions : [],
    directionHint: item.directionHint ?? null,
    impactSummary: item.impactSummary ?? null,
    gateQuestionZh: item.gateQuestionZh ?? null,
  });
  return {
    gate,
    totalRawCount: um?.totalRawCount ?? null,
    coreSuspects: Array.isArray(um?.coreSuspects) ? um.coreSuspects.map(simplify) : [],
    impactful: Array.isArray(um?.impactful) ? um.impactful.map(simplify) : [],
    confirmPrompts: Array.isArray(um?.confirmPrompts) ? um.confirmPrompts : [],
    guardrailNotice: um?.guardrailNotice ?? null,
  };
}

export function normalizeBuildSnapshot(buildData, {
  role = 'current',
  historyId = null,
  label = null,
  l10nPatch = null,
  lang = 'all',
} = {}) {
  if (!buildData || typeof buildData !== 'object') return null;

  const info = buildData.summary?.build ?? {};
  const rawSlots = Array.isArray(buildData.equipment?.slots) ? buildData.equipment.slots : [];
  const rawItems = Array.isArray(buildData.equipment?.items) ? buildData.equipment.items : [];

  const slotByItemId = new Map();
  const normalizedSlots = [];
  for (const slot of rawSlots) {
    const slotKey = slot.name ?? slot.slot ?? null;
    const itemId = Number(slot.selItemId || slot.itemId || 0) || null;
    const category = classifySlotCategory(slot);
    if (itemId && (!slotByItemId.has(itemId) || slot.shown !== false)) {
      slotByItemId.set(itemId, slot);
    }
    // Skip unallocated empty jewel sockets to keep snapshot compact and focused
    if (category === 'jewel' && !itemId && slot.shown === false) continue;
    normalizedSlots.push({
      slotKey,
      label: slot.label ?? slotKey,
      labelZh: slot.labelZh ?? null,
      category,
      itemId,
      socketIndex: slot.socketIndex ?? null,
      nodeId: slot.nodeId ?? null,
      weaponSet: slot.weaponSet ?? null,
      shown: slot.shown !== false,
    });
  }

  const normalizedItems = rawItems.map(item => normalizeItem(item, slotByItemId, lang));
  const jewels = normalizedItems.filter(item => item.category === 'jewel');
  const jewelsByNodeId = new Map(jewels.filter(j => j.nodeId != null).map(j => [Number(j.nodeId), j]));

  const weaponSetState = buildData.summary?.weaponSetState ?? buildData.tree?.weaponSetState ?? null;
  const skills = normalizeSkills(buildData.skills, weaponSetState, lang);
  const mainGroup = skills.groups.find(g => g.isMain) ?? skills.groups[0] ?? null;
  const passiveTree = normalizePassiveTree(buildData.tree, jewelsByNodeId, lang, info.treeVersion);
  const statSources = normalizeStatSources(buildData.statSources);
  const modifierLedger = normalizeModifierLedger(buildData.modifierLedger, lang);
  const config = normalizeConfig(buildData.config, buildData.audit?.dirtyConfig);
  const unsimulatedMechanics = normalizeUnsimulatedMechanics(buildData.audit, buildData.slotGate);
  const notesText = typeof buildData.notes?.text === 'string' && buildData.notes.text.trim() ? buildData.notes.text.trim() : null;

  const canonical = {
    schemaVersion: BUILD_SNAPSHOT_SCHEMA_VERSION,
    meta: {
      snapshotId: null,
      role,
      lang,
      historyId: historyId ?? buildData.historyId ?? null,
      slot: buildData.slot ?? null,
      label: label ?? info.ascendClassNameZh ?? info.ascendClassName ?? info.className ?? null,
      capturedAt: new Date().toISOString(),
      gamePatch: buildData.summary?.gamePatch ?? null,
      pob2Version: buildData.summary?.pob2Version ?? null,
      treeVersion: passiveTree?.version ?? info.treeVersion ?? null,
      ledgerRevision: modifierLedger?.revision ?? null,
      l10nPatch,
      dataVersions: {
        l10nPatch: l10nPatch ?? null,
        rulesVersion: null,
        mappingVersion: null,
        mappingFingerprint: null,
        affixLinksCreatedAt: null,
      },
      warnings: Array.isArray(buildData.summary?.warnings) ? buildData.summary.warnings : [],
      redTextGate: buildData.audit?.redTextGate ?? buildData.slotGate ?? null,
    },
    character: {
      level: info.level ?? null,
      className: info.className ?? null,
      ascendClassName: info.ascendClassName ?? null,
      classNames: cleanLangMap({ en: info.className, tw: info.classNameZh, cn: info.classNameZh }, null, lang),
      ascendClassNames: cleanLangMap({ en: info.ascendClassName, tw: info.ascendClassNameZh, cn: info.ascendClassNameZh }, null, lang),
      mainSkill: mainGroup?.displayLabel ?? null,
      mainSkillNames: mainGroup?.displayNames ?? null,
      weaponSet: statSources?.weaponSet ?? (weaponSetState?.useSecondWeaponSet ? 2 : 1),
      weaponSetState: weaponSetState ? {
        activeSet: weaponSetState.useSecondWeaponSet ? 2 : 1,
        weaponSet1PointsUsed: weaponSetState.weaponSet1Used ?? null,
        weaponSet2PointsUsed: weaponSetState.weaponSet2Used ?? null,
      } : null,
    },
    coreStats: extractNormalizedCoreStats(buildData.summary?.coreStats, buildData.summary?.defence),
    config,
    unsimulatedMechanics,
    notes: notesText,
    equipment: {
      slots: normalizedSlots,
      items: normalizedItems.filter(item => item.category !== 'jewel'),
    },
    jewels,
    statSources,
    modifierLedger,
    skills,
    passiveTree,
  };

  const hashBasis = JSON.stringify({
    character: canonical.character,
    coreStats: canonical.coreStats.raw,
    equipment: canonical.equipment.slots,
    itemCount: canonical.equipment.items.length,
    jewelCount: canonical.jewels.length,
    treeVersion: canonical.meta.treeVersion,
    tree: canonical.passiveTree?.allocatedNodeIds ?? [],
  });
  canonical.meta.snapshotId = 'snap_' + createHash('sha256').update(hashBasis).digest('hex').slice(0, 12);

  return canonical;
}

function summarizeItemForDiff(item) {
  if (!item) return null;
  const tierTags = [
    ...(item.affixes?.prefixes ?? []),
    ...(item.affixes?.suffixes ?? []),
  ].filter(m => m.tier != null || m.affixLinkKey).map(m => ({
    affixType: m.affixType,
    pool: m.pool ?? null,
    tagKeys: Array.isArray(m.tagKeys) ? m.tagKeys : [],
    tier: m.tier,
    tierCount: m.tierCount,
    modId: m.modId ?? null,
    affixLinkKey: m.affixLinkKey ?? null,
    tradeStatIds: m.tradeStatIds ?? null,
    tradeParts: m.tradeParts ?? null,
    rangeText: m.rangeText,
    text: m.text ?? m.lines?.[0] ?? null,
  }));
  return {
    itemId: item.id,
    poe2dbId: item.poe2dbId ?? null,
    rarity: item.rarity,
    name: item.name,
    baseName: item.baseName,
    names: item.names,
    itemLevel: item.itemLevel,
    prefixCount: item.affixes?.prefixCount ?? 0,
    suffixCount: item.affixes?.suffixCount ?? 0,
    tieredAffixes: tierTags,
  };
}

function computeDiff(current, reference) {
  if (!current || !reference) return null;

  const statKeys = new Set([
    ...Object.keys(current.coreStats?.raw ?? {}),
    ...Object.keys(reference.coreStats?.raw ?? {}),
  ]);
  const coreStats = {};
  for (const key of statKeys) {
    const curVal = current.coreStats?.raw?.[key];
    const refVal = reference.coreStats?.raw?.[key];
    if (typeof curVal !== 'number' && typeof refVal !== 'number') continue;
    const c = typeof curVal === 'number' ? curVal : 0;
    const r = typeof refVal === 'number' ? refVal : 0;
    const delta = Number((c - r).toFixed(4));
    const deltaPct = r !== 0 ? Number((((c - r) / Math.abs(r)) * 100).toFixed(2)) : null;
    coreStats[key] = { current: curVal ?? null, reference: refVal ?? null, delta, deltaPct };
  }

  const curItemsBySlot = new Map(current.equipment.items.filter(i => i.slotKey).map(i => [i.slotKey, i]));
  const refItemsBySlot = new Map(reference.equipment.items.filter(i => i.slotKey).map(i => [i.slotKey, i]));
  const allSlots = [...new Set([...curItemsBySlot.keys(), ...refItemsBySlot.keys()])];
  const equipment = allSlots.map(slotKey => {
    const curItem = curItemsBySlot.get(slotKey) ?? null;
    const refItem = refItemsBySlot.get(slotKey) ?? null;
    let status = 'changed';
    if (!curItem && refItem) status = 'missing_current';
    else if (curItem && !refItem) status = 'missing_reference';
    else if (curItem && refItem && curItem.name === refItem.name && curItem.baseName === refItem.baseName
      && JSON.stringify(curItem.affixes) === JSON.stringify(refItem.affixes)) {
      status = 'same';
    }
    return {
      slotKey,
      status,
      current: summarizeItemForDiff(curItem),
      reference: summarizeItemForDiff(refItem),
    };
  });

  const sameTree = current.meta?.treeVersion === reference.meta?.treeVersion;
  const curNodeMap = new Map((current.passiveTree?.allocatedNodes ?? []).map(n => [n.id, n]));
  const refNodeMap = new Map((reference.passiveTree?.allocatedNodes ?? []).map(n => [n.id, n]));
  const onlyInCurrent = [];
  const onlyInReference = [];
  let sharedCount = 0;
  for (const [id, node] of curNodeMap) {
    if (sameTree && refNodeMap.has(id)) sharedCount += 1;
    else onlyInCurrent.push({ id, name: node.name, names: node.names, notable: node.notable, ascendancy: node.ascendancy });
  }
  for (const [id, node] of refNodeMap) {
    if (!sameTree || !curNodeMap.has(id)) {
      onlyInReference.push({ id, name: node.name, names: node.names, notable: node.notable, ascendancy: node.ascendancy });
    }
  }

  const curSkillNames = new Set((current.skills?.groups ?? []).map(g => g.displayLabel).filter(Boolean));
  const refSkillNames = new Set((reference.skills?.groups ?? []).map(g => g.displayLabel).filter(Boolean));

  const curToggles = current.config?.combatToggles ?? {};
  const refToggles = reference.config?.combatToggles ?? {};
  const configDiff = [];
  for (const key of new Set([...Object.keys(curToggles), ...Object.keys(refToggles)])) {
    if (JSON.stringify(curToggles[key] ?? null) !== JSON.stringify(refToggles[key] ?? null)) {
      configDiff.push({ key, current: curToggles[key] ?? null, reference: refToggles[key] ?? null });
    }
  }

  return {
    coreStats,
    configDifferences: configDiff,
    equipment,
    jewels: {
      currentCount: current.jewels.length,
      referenceCount: reference.jewels.length,
      delta: current.jewels.length - reference.jewels.length,
    },
    skills: {
      sharedGroups: [...curSkillNames].filter(name => refSkillNames.has(name)),
      onlyInCurrent: [...curSkillNames].filter(name => !refSkillNames.has(name)),
      onlyInReference: [...refSkillNames].filter(name => !curSkillNames.has(name)),
    },
    passiveTree: {
      sameTree,
      sharedCount,
      currentCount: curNodeMap.size,
      referenceCount: refNodeMap.size,
      onlyInCurrent,
      onlyInReference,
    },
  };
}

export function buildAnalysisBundle({ current, reference = null, goal = null } = {}) {
  const mode = reference ? 'compare' : 'single';
  return {
    schemaVersion: ANALYSIS_BUNDLE_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    mode,
    goal: typeof goal === 'string' && goal.trim() ? goal.trim() : null,
    current,
    reference,
    diff: reference ? computeDiff(current, reference) : null,
  };
}

function primaryDomainForAffix(affix) {
  const tags = new Set(Array.isArray(affix?.tagKeys) ? affix.tagKeys : []);
  const type = affix?.affixType ?? '';
  if (tags.has('fractured')) return 'fractured';
  if (tags.has('desecrated')) return 'desecrated';
  if (tags.has('rune') || type === 'rune') return 'rune';
  if (tags.has('enchant') || tags.has('anoint') || type === 'enchant') return 'enchant';
  if (type === 'implicit' || tags.has('implicit') || tags.has('corrupted')) return 'implicit';
  return 'explicit';
}

function hydrateAffixList(list, affixLinks) {
  if (!Array.isArray(list)) return;
  for (const affix of list) {
    if (!affix || typeof affix !== 'object') continue;
    // Always clear previous hydrated IDs first so re-hydration never leaves stale IDs under new dataVersions.
    affix.tradeStatIds = null;
    affix.tradeParts = null;
    if (!affixLinks || !affix.affixLinkKey) continue;
    const link = affixLinks[affix.affixLinkKey];
    if (!link?.parts?.length) continue;
    // Domain safety: never stamp an explicit link onto fractured/desecrated/enchant/rune/implicit affixes.
    if (link.domain && primaryDomainForAffix(affix) !== link.domain) continue;
    affix.tradeStatIds = link.parts.map(p => p.id);
    affix.tradeParts = link.parts.map(p => ({ id: p.id, start: p.start, count: p.count }));
  }
}

function hydrateSingleSnapshot(snapshot, { affixLinks = null, gemsById = null, gemsByName = null, passiveLinksByNodeId = null, passiveLinksByTreeVersion = null, dataVersions = null } = {}) {
  if (!snapshot || typeof snapshot !== 'object') return snapshot;
  if (dataVersions && snapshot.meta) {
    snapshot.meta.dataVersions = {
      l10nPatch: snapshot.meta.dataVersions?.l10nPatch ?? null,
      rulesVersion: dataVersions.rulesVersion ?? null,
      mappingVersion: dataVersions.mappingVersion ?? null,
      mappingFingerprint: dataVersions.mappingFingerprint ?? null,
      affixLinksCreatedAt: dataVersions.affixLinksCreatedAt ?? null,
    };
  }
  const allItems = [
    ...(snapshot.equipment?.items ?? []),
    ...(snapshot.jewels ?? []),
  ];
  for (const item of allItems) {
    if (!item?.affixes) continue;
    hydrateAffixList(item.affixes.implicits, affixLinks);
    hydrateAffixList(item.affixes.prefixes, affixLinks);
    hydrateAffixList(item.affixes.suffixes, affixLinks);
    hydrateAffixList(item.affixes.others, affixLinks);
  }
  for (const group of snapshot.skills?.groups ?? []) {
    for (const gem of group.gems ?? []) {
      gem.tradeOptionIds = null;
      const hit = (gem.gemId && gemsById?.get(gem.gemId))
        || (gem.name && gemsByName?.get(String(gem.name).toLowerCase()))
        || null;
      if (isAscendancySkill(gem, hit)) {
        gem.fromNode = true;
        gem.fromItem = false;
        gem.tradeable = false;
        gem.tradeCategory = null;
      }
      if (hit) {
        if (hit.poe2dbSlug || hit.slug) gem.poe2dbSlug = hit.poe2dbSlug || hit.slug;
        gem.tradeCategory = gem.tradeable
          ? (hit.tradeCategory || (gem.support ? 'gem.supportgem' : 'gem.activegem'))
          : null;
        if (Array.isArray(hit.tradeOptionIds) && hit.tradeOptionIds.length) {
          gem.tradeOptionIds = [...hit.tradeOptionIds];
        }
      } else {
        gem.tradeCategory = gem.tradeable ? (gem.support ? 'gem.supportgem' : 'gem.activegem') : null;
      }
    }
  }
  const version = snapshot.passiveTree?.version ?? snapshot.meta?.treeVersion ?? snapshot.modifierLedger?.context?.treeVersion;
  function passiveFor(id, sourceVersion) {
    if (sourceVersion && version && sourceVersion !== version) return null;
    const selectedVersion = sourceVersion ?? version;
    if (selectedVersion && passiveLinksByTreeVersion) {
      return Object.hasOwn(passiveLinksByTreeVersion, selectedVersion)
        ? passiveLinksByTreeVersion[selectedVersion]?.get(Number(id)) ?? null : null;
    }
    return passiveLinksByNodeId?.get(Number(id)) ?? null;
  }
  if (snapshot.passiveTree?.allocatedNodes) {
    const hydratedById = new Map();
    for (const node of snapshot.passiveTree.allocatedNodes) {
      const rawHit = passiveFor(node.id, node.treeVersion);
      const isRenamed = Boolean(
        node.overrideRenamed || node.isRenamedOverride
        || (rawHit?.name && node.name && String(node.name).trim().toLowerCase() !== String(rawHit.name).trim().toLowerCase()),
      );
      const hit = isRenamed ? null : rawHit;
      node.tradeOptionIds = null;
      if (hit) {
        node.poe2dbId = hit.poe2dbId ?? null;
        node.poe2dbSlug = hit.poe2dbSlug ?? null;
        node.dbUrls = hit.dbUrls ?? node.dbUrls ?? null;
        if (Array.isArray(hit.tradeOptionIds) && hit.tradeOptionIds.length) {
          node.tradeOptionIds = [...hit.tradeOptionIds];
        }
      } else {
        node.poe2dbId = null;
        node.poe2dbSlug = null;
        node.dbUrls = null;
      }
      hydratedById.set(Number(node.id), node);
    }
    for (const list of [snapshot.passiveTree.notables, snapshot.passiveTree.ascendancyNodes]) {
      if (!Array.isArray(list)) continue;
      for (const summary of list) {
        const full = hydratedById.get(Number(summary.id));
        if (full) summary.poe2dbId = full.poe2dbId ?? null;
      }
    }
  }
  if (snapshot.modifierLedger?.rows) {
    for (const row of snapshot.modifierLedger.rows) {
      for (const bucket of ['equipment', 'jewel']) {
        hydrateAffixList(row.groups?.[bucket]?.sources, affixLinks);
      }
      for (const src of (row.groups?.tree?.sources ?? [])) {
        if (!src || typeof src !== 'object') continue;
        const rawHit = passiveFor(src.nodeId, src.treeVersion);
        const srcEnName = src.nodeNameByLang?.en ?? null;
        const isRenamed = Boolean(
          src.isRenamedOverride
          || (rawHit?.name && srcEnName && String(srcEnName).trim().toLowerCase() !== String(rawHit.name).trim().toLowerCase()),
        );
        const hit = isRenamed ? null : rawHit;
        src.tradeOptionIds = null;
        if (hit) {
          src.poe2dbSlug = hit.poe2dbSlug ?? null;
          src.dbUrls = hit.dbUrls ?? src.dbUrls ?? null;
          if (Array.isArray(hit.tradeOptionIds) && hit.tradeOptionIds.length) {
            src.tradeOptionIds = [...hit.tradeOptionIds];
          }
        } else {
          src.poe2dbSlug = null;
          src.dbUrls = null;
        }
      }
    }
  }
  return snapshot;
}

/**
 * Pure Data-Layer Hydrator: enriches a poe2-build-snapshot/1.0 or poe2-analysis-bundle/1.0
 * with verified Trade2 stat IDs, PoE2DB slugs, passive/gem option IDs, and data version stamps
 * without coupling analysis-snapshot.mjs to trade-search.mjs or l10n files.
 */
export function hydrateSnapshotTradeIds(target, hydrationCtx = {}) {
  if (!target || typeof target !== 'object') return target;
  if (target.schemaVersion === ANALYSIS_BUNDLE_SCHEMA_VERSION) {
    hydrateSingleSnapshot(target.current, hydrationCtx);
    hydrateSingleSnapshot(target.reference, hydrationCtx);
    if (target.diff?.equipment) {
      for (const slotDiff of target.diff.equipment) {
        hydrateAffixList(slotDiff.current?.tieredAffixes, hydrationCtx.affixLinks ?? null);
        hydrateAffixList(slotDiff.reference?.tieredAffixes, hydrationCtx.affixLinks ?? null);
      }
    }
    return target;
  }
  return hydrateSingleSnapshot(target, hydrationCtx);
}
