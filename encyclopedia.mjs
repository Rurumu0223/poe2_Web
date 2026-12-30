import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { activeAssetsDir } from './assets-store.mjs';
import { craftCatalog, craftMaterialEvidence } from './craft-catalog.mjs';
import { craftActions, omenCatalog, relations } from './craft-effects.mjs';
import { l10nFileCandidates, MODS_FILE, TRADE_LINKS_FILE, TRADE_MAPPING_FILE } from './l10n-store.mjs';
import { translateGemName, translatePassiveNode, translateSupportStat } from './l10n.mjs';
import { craftPoolSource, listBasesForSlug, tagI18n } from './mod-affixes.mjs';
import { gemEffects, engineEffects, commandNames } from './encyclopedia-effects.mjs';
import { getUniqueEffectDirectory } from './trade-search.mjs';
import { getPassiveCatalog } from './tree.mjs';
import { isAscendancySkill, parseEngineGems } from './trade-affix-links.mjs';
import { loadTradeRules } from './trade-rules.mjs';
import { foldSearchText } from './search-fold.mjs';

let cached;

function dataFile(ctx, file) {
  return l10nFileCandidates(ctx.baseRoot, ctx.dataDir, file).map(([path]) => path).find(existsSync);
}

function readGzip(file) {
  return file ? JSON.parse(gunzipSync(readFileSync(file))) : {};
}

function fileStamp(file) {
  if (!file) return null;
  try { const stat = statSync(file); return [file, stat.mtimeMs, stat.size]; }
  catch { return [file, null]; }
}

const SUB_KIND_LABELS = {
  currency: { cn: '基础通货', tw: '基礎通貨', en: 'Currency' },
  bone: { cn: '亵渎骸骨', tw: '褻瀆骸骨', en: 'Desecrated Bone' },
  reveal: { cn: '亵渎揭示', tw: '褻瀆揭示', en: 'Desecrate Reveal' },
  essence: { cn: '精华', tw: '精髓', en: 'Essence' },
  alloy: { cn: '合金', tw: '合金', en: 'Alloy' },
  omen: { cn: '预兆', tw: '預兆', en: 'Omen' },
};

const PRIMARY_TW = {
  Orb_of_Transmutation: '蛻變石',
  Greater_Orb_of_Transmutation: '高階蛻變石',
  Perfect_Orb_of_Transmutation: '完美蛻變石',
  Orb_of_Augmentation: '增幅石',
  Greater_Orb_of_Augmentation: '高階增幅石',
  Perfect_Orb_of_Augmentation: '完美增幅石',
  Regal_Orb: '富豪石',
  Greater_Regal_Orb: '高階富豪石',
  Perfect_Regal_Orb: '完美富豪石',
  Exalted_Orb: '崇高石',
  Greater_Exalted_Orb: '高階崇高石',
  Perfect_Exalted_Orb: '完美崇高石',
  Chaos_Orb: '混沌石',
  Greater_Chaos_Orb: '高階混沌石',
  Perfect_Chaos_Orb: '完美混沌石',
  Orb_of_Alchemy: '點金石',
  Orb_of_Annulment: '剝離石',
  Fracturing_Orb: '破裂石',
  Divine_Orb: '神聖石',
  Vaal_Orb: '瓦爾寶珠',
  Architects_Orb: '建築師寶珠',
  Gnawed_Collarbone: '啃噬鎖骨',
  Preserved_Collarbone: '遺存鎖骨',
  Ancient_Collarbone: '遠古鎖骨',
  Reveal_Desecrated: '揭示褻瀆詞綴',
  Gnawed_Jawbone: '啃噬顎骨',
  Preserved_Jawbone: '遺存顎骨',
  Ancient_Jawbone: '遠古顎骨',
  Gnawed_Rib: '啃噬肋骨',
  Preserved_Rib: '遺存肋骨',
  Ancient_Rib: '遠古肋骨',
};

const PRIMARY_EN = {
  Architects_Orb: "Architect's Orb",
};

const RARITY_LABELS = {
  normal: { cn: '普通', tw: '普通', en: 'Normal' },
  magic: { cn: '魔法', tw: '魔法', en: 'Magic' },
  rare: { cn: '稀有', tw: '稀有', en: 'Rare' },
};

const SIDE_LABELS = {
  prefix: { cn: '前缀', tw: '前綴', en: 'Prefix' },
  suffix: { cn: '后缀', tw: '後綴', en: 'Suffix' },
};

function dbUrlsForCurrency(matId) {
  const slug = encodeURIComponent(matId === 'Reveal_Desecrated' ? 'Desecrated_Modifiers' : matId);
  return {
    tw: `https://poe2db.tw/tw/${slug}`,
    cn: `https://poe2db.tw/cn/${slug}`,
    en: `https://poe2db.tw/us/${slug}`,
  };
}

function currencyCategoryScope(rules, categories) {
  if (!Array.isArray(categories) || !categories.length) return null;
  const labels = { cn: [], tw: [], en: [] };
  const special = {
    accessory: { cn: '饰品（项链 / 戒指 / 腰带）', tw: '飾品（項鍊 / 戒指 / 腰帶）', en: 'Accessories (Amulet / Ring / Belt)' },
    weapon: { cn: '武器', tw: '武器', en: 'Weapons' },
  };
  for (const catId of categories) {
    const meta = rules.categoryById.get(catId)?.labels ?? special[catId];
    if (!meta) continue;
    for (const lang of ['cn', 'tw', 'en']) {
      if (meta[lang] && !labels[lang].includes(meta[lang])) labels[lang].push(meta[lang]);
    }
  }
  return {
    cn: labels.cn.join(' / '),
    tw: labels.tw.join(' / '),
    en: labels.en.join(' / '),
  };
}

function matchesRuleCategories(cat, allowedCategories) {
  if (!Array.isArray(allowedCategories) || !allowedCategories.length) return true;
  return allowedCategories.some(ruleCat => cat === ruleCat || cat.startsWith(ruleCat + '.'));
}

function omenEffectTexts(effect, requires) {
  if (!effect) return { cn: '修正关联通货范围', tw: '修正關聯通貨範圍', en: 'Modifies linked currency scope' };
  if (effect.addCount > 1) return {
    cn: `使下次崇高添加数量翻倍（新增 ${effect.addCount} 条词缀）`,
    tw: `使下次崇高新增數量翻倍（新增 ${effect.addCount} 條詞綴）`,
    en: `Adds ${effect.addCount} affixes instead of 1`,
  };
  if (effect.removeCount > 1) return {
    cn: `使下次剥离移除数量翻倍（移除 ${effect.removeCount} 条词缀）`,
    tw: `使下次剝離移除數量翻倍（移除 ${effect.removeCount} 條詞綴）`,
    en: `Removes ${effect.removeCount} affixes instead of 1`,
  };
  if (effect.add) {
    const s = SIDE_LABELS[effect.add];
    return {
      cn: `将本次新增词缀限定为${s.cn}`,
      tw: `將本次新增詞綴限定為${s.tw}`,
      en: `Restricts added modifier to ${s.en}`,
    };
  }
  if (effect.remove) {
    const s = SIDE_LABELS[effect.remove];
    return {
      cn: `将本次移除词缀限定为${s.cn}`,
      tw: `將本次移除詞綴限定為${s.tw}`,
      en: `Restricts removed modifier to ${s.en}`,
    };
  }
  if (effect.lowest) return {
    cn: '混沌石优先重掷当前需求物等最低的显性词缀',
    tw: '混沌石優先重骰當前需求物等最低的顯性詞綴',
    en: 'Chaos Orb prioritizes removing lowest-level modifier',
  };
  if (effect.desecrated) return {
    cn: '剥离石仅以已揭示或未揭示的亵渎词缀为目标',
    tw: '剝離石僅以已揭示或未揭示的褻瀆詞綴為目標',
    en: 'Orb of Annulment removes only a Desecrated modifier',
  };
  if (effect.revealRerolls) return {
    cn: `揭示亵渎词缀时额外提供 ${effect.revealRerolls} 次选项重掷（影响词池展示与普通/专属说明）`,
    tw: `揭示褻瀆詞綴時額外提供 ${effect.revealRerolls} 次選項重骰`,
    en: `Grants ${effect.revealRerolls} extra reroll when unveiling Desecrated options`,
  };
  if (effect.implicitOnly) return {
    cn: '神圣石仅重掷装备固有（基底）词缀数值，保留显性词缀数值',
    tw: '神聖石僅重骰裝備固有（基底）詞綴數值，保留顯性詞綴數值',
    en: 'Divine Orb rerolls Implicit modifier values only',
  };
  return {
    cn: `搭配 ${requires || ''} 生效`,
    tw: `搭配 ${requires || ''} 生效`,
    en: `Pairs with ${requires || 'linked currency'}`,
  };
}

function currencyStatsByLang(entry, rules) {
  const { subKind, rules: meta } = entry;
  const rar = Array.isArray(meta.rarity) && meta.rarity.length
    ? {
      cn: meta.rarity.map(r => RARITY_LABELS[r]?.cn ?? r).join(' / '),
      tw: meta.rarity.map(r => RARITY_LABELS[r]?.tw ?? r).join(' / '),
      en: meta.rarity.map(r => RARITY_LABELS[r]?.en ?? r).join(' / '),
    }
    : null;
  const toRar = meta.to ? RARITY_LABELS[meta.to] : null;
  const scopeText = currencyCategoryScope(rules, meta.categories);
  const lines = { cn: [], tw: [], en: [] };

  if (subKind === 'omen') {
    const eff = omenEffectTexts(meta.effect, meta.requires);
    for (const l of ['cn', 'tw', 'en']) lines[l].push(eff[l]);
  } else if (subKind === 'essence' || subKind === 'alloy') {
    const isPerfect = meta.pool === 'perfect_essence';
    const confirmedSlots = meta.confirmedSlotCount ?? entry.applicableSlugs.length;
    const pendingSlots = meta.pendingSlotCount ?? 0;
    const suffixCn = pendingSlots > 0 ? `（已确认 ${confirmedSlots} 类部位，另有 ${pendingSlots} 类待核）` : `（共适配 ${confirmedSlots} 类装备部位）`;
    const suffixTw = pendingSlots > 0 ? `（已確認 ${confirmedSlots} 類部位，另有 ${pendingSlots} 類待核）` : `（共適配 ${confirmedSlots} 類裝備部位）`;
    const suffixEn = pendingSlots > 0 ? `(${confirmedSlots} confirmed classes, ${pendingSlots} pending review)` : `(${confirmedSlots} gear classes)`;
    lines.cn.push(isPerfect
      ? `用于稀有装备，移除 1 条现有词缀并定向添加对应词缀${suffixCn}`
      : `将魔法装备升级为稀有并定向添加对应词缀${suffixCn}`);
    lines.tw.push(isPerfect
      ? `用於稀有裝備，移除 1 條現有詞綴並定向新增對應詞綴${suffixTw}`
      : `將魔法裝備升級為稀有並定向新增對應詞綴${suffixTw}`);
    lines.en.push(isPerfect
      ? `Reforges Rare item: removes 1 modifier and adds a guaranteed modifier ${suffixEn}`
      : `Upgrades Magic item to Rare with a guaranteed modifier ${suffixEn}`);
    if (meta.flagNote) {
      lines.cn.push(meta.flagNote.cn);
      lines.tw.push(meta.flagNote.tw);
      lines.en.push(meta.flagNote.en);
    }
  } else if (meta.kind === 'add') {
    lines.cn.push(toRar ? `用于${rar.cn}装备，添加 1 条随机词缀并升级为${toRar.cn}` : `用于${rar?.cn ?? ''}装备，添加 1 条随机词缀`);
    lines.tw.push(toRar ? `用於${rar.tw}裝備，新增 1 條隨機詞綴並升級為${toRar.tw}` : `用於${rar?.tw ?? ''}裝備，新增 1 條隨機詞綴`);
    lines.en.push(toRar ? `Applies to ${rar.en} gear: adds 1 random modifier and upgrades to ${toRar.en}` : `Applies to ${rar?.en ?? ''} gear: adds 1 random modifier`);
  } else if (meta.kind === 'replace') {
    lines.cn.push('用于稀有装备，随机移除 1 条显性词缀并添加 1 条新词缀');
    lines.tw.push('用於稀有裝備，隨機移除 1 條顯性詞綴並新增 1 條新詞綴');
    lines.en.push('Reforges a Rare item by removing 1 modifier and adding 1 random modifier');
  } else if (meta.kind === 'rebuild') {
    lines.cn.push(`用于${rar?.cn ?? '普通 / 魔法'}装备，升级为稀有并生成 ${meta.count ?? 4} 条随机词缀`);
    lines.tw.push(`用於${rar?.tw ?? '普通 / 魔法'}裝備，升級為稀有並生成 ${meta.count ?? 4} 條隨機詞綴`);
    lines.en.push(`Upgrades ${rar?.en ?? 'Normal / Magic'} gear to Rare with ${meta.count ?? 4} random modifiers`);
  } else if (meta.kind === 'remove') {
    lines.cn.push('随机移除 1 条未破裂且未受锁定的显性词缀');
    lines.tw.push('隨機移除 1 條未破裂且未受鎖定的顯性詞綴');
    lines.en.push('Removes 1 random mutable modifier (excludes fractured)');
  } else if (meta.kind === 'fracture') {
    lines.cn.push('随机锁定 1 条显性词缀为「破裂」状态，后续不可修改或移除');
    lines.tw.push('隨機鎖定 1 條顯性詞綴為「破裂」狀態，後續不可修改或移除');
    lines.en.push('Fractures 1 random modifier permanently (immune to later removal or reroll)');
  } else if (meta.kind === 'divine') {
    lines.cn.push('重掷物品已有显性词缀与固有词缀的数值区间（不改变词缀条目与 T 阶）');
    lines.tw.push('重骰物品已有顯性詞綴與固有詞綴的數值區間（不改變詞綴條目與 T 階）');
    lines.en.push('Rerolls numeric values within existing modifier ranges (preserves mods and tiers)');
  } else if (meta.kind === 'corrupt') {
    lines.cn.push('腐化装备使其不可再常规制作；可能触发孔位、附魔或词缀变异');
    lines.tw.push('腐化裝備使其不可再常規製作；可能觸發插槽、附魔或詞綴變異');
    lines.en.push('Corrupts an item irreversibly (may alter sockets, implicits, or modifiers)');
  } else if (meta.kind === 'double') {
    lines.cn.push('双倍腐化或触发特殊建筑师变异流程（状态操作，不直接按普通词池抽取）');
    lines.tw.push('雙倍腐化或觸發特殊建築師變異流程（狀態操作，不直接按普通詞池抽取）');
    lines.en.push("Architect's double-corruption / state transformation (no standalone spawn pool)");
  } else if (meta.kind === 'desecrate') {
    lines.cn.push('为稀有装备施加「未揭示亵渎」前缀或后缀占位（满词时先替换 1 条原有词缀）');
    lines.tw.push('為稀有裝備施加「未揭示褻瀆」前綴或後綴佔位（滿詞時先替換 1 條原有詞綴）');
    lines.en.push('Adds an Unrevealed Desecrated Prefix/Suffix placeholder to Rare gear');
  } else if (meta.kind === 'reveal') {
    lines.cn.push('揭示未揭示的亵渎占位，从对应位置普通权重词池与专属亵渎词中抽取选项');
    lines.tw.push('揭示未揭示的褻瀆佔位，從對應位置普通權重詞池與專屬褻瀆詞中抽取選項');
    lines.en.push('Unveils an Unrevealed Desecrated modifier from weighted normal + exclusive Abyss pools');
  }

  if (meta.minLevel > 1) {
    lines.cn.push(`词缀等级门槛：仅抽取需求等级 ≥ ${meta.minLevel} 的词缀`);
    lines.tw.push(`詞綴等級門檻：僅抽取需求等級 ≥ ${meta.minLevel} 的詞綴`);
    lines.en.push(`Minimum modifier level: ≥ ${meta.minLevel}`);
  }
  if (meta.maxLevel) {
    lines.cn.push(`装备物等上限：仅可用于物等 ≤ ${meta.maxLevel} 的目标装备`);
    lines.tw.push(`裝備物等上限：僅可用於物等 ≤ ${meta.maxLevel} 的目標裝備`);
    lines.en.push(`Maximum target item level: ≤ ${meta.maxLevel}`);
  }
  if (scopeText) {
    lines.cn.push(`适用装备类别：${scopeText.cn}`);
    lines.tw.push(`適用裝備類別：${scopeText.tw}`);
    lines.en.push(`Applicable gear categories: ${scopeText.en}`);
  }
  return {
    cn: lines.cn.join('\n'),
    tw: lines.tw.join('\n'),
    en: lines.en.join('\n'),
  };
}

function currencyPoolMode(entry) {
  const { subKind, rules } = entry;
  if (subKind === 'essence' || subKind === 'alloy') return 'directed';
  if (['add', 'replace', 'rebuild'].includes(rules.kind)) return 'normal';
  if (rules.kind === 'desecrate' || rules.kind === 'reveal') return 'normal_and_desecrated';
  if (subKind === 'omen') {
    const eff = rules.effect ?? {};
    if (eff.desecrated) return 'desecrated_only';
    if (eff.revealRerolls) return 'normal_and_desecrated';
    if (rules.requires === 'desecrate') return 'normal_and_desecrated';
    if ((rules.requires === 'exalt' && (eff.add || eff.addCount))
      || (rules.requires === 'chaos' && (eff.remove || eff.lowest))) return 'normal';
  }
  return 'state_only';
}

const extraNames = {
  Ruby: ['红玉', '紅寶石'], Emerald: ['翡翠', '綠寶石'], Sapphire: ['蓝玉', '藍寶石'], Diamond: ['宝钻', '鑽石'],
  Abyss_Tablet: ['深渊碑牌', '深淵碑牌'], Breach_Tablet: ['裂痕碑牌', '裂痕碑牌'],
  Delirium_Tablet: ['谵妄碑牌', '譫妄碑牌'], Expedition_Tablet: ['探险碑牌', '探險碑牌'],
  Irradiated_Tablet: ['辐照碑牌', '輻照碑牌'], Overseer_Tablet: ['总督碑牌', '總督碑牌'],
  Ritual_Tablet: ['祭祀碑牌', '祭祀碑牌'], Temple_Tablet: ['神庙碑牌', '神廟碑牌'],
  Amphora_Relic: ['陶罐圣物', '陶罐聖物'], Coffer_Relic: ['宝箱圣物', '寶箱聖物'],
  Incense_Relic: ['香炉圣物', '香爐聖物'], Seal_Relic: ['草纸圣物', '草紙聖物'],
  Tapestry_Relic: ['圣经圣物', '聖經聖物'], Urn_Relic: ['古瓮圣物', '古甕聖物'], Vase_Relic: ['器皿圣物', '器皿聖物'],
  Waystones_low_tier: ['低阶引路石', '低階換界石'], Waystones_mid_tier: ['中阶引路石', '中階換界石'],
  Waystones_top_tier: ['高阶引路石', '高階換界石'],
};

function slotNames(slug, gearNames) {
  const key = slug.replace(/^Time-Lost_/, '');
  const en = slug.replaceAll('_', ' ');
  if (!extraNames[key]) return gearNames ?? { cn: en, tw: en, en };
  const [cn, tw] = extraNames[key];
  if (/^(Ruby|Emerald|Sapphire|Diamond)$/.test(key)) return {
    cn: '珠宝 · ' + (key === slug ? '' : '失落的') + cn, tw: '珠寶 · ' + (key === slug ? '' : '時迭') + tw, en: 'Jewel · ' + en,
  };
  return { cn, tw, en };
}

const normalNames = { cn: '普通词缀', tw: '普通詞綴', en: 'Normal' };
function weightPools(ctx, slug) {
  const source = craftPoolSource(ctx, slug).compiled.pools;
  const cat = craftCatalog(ctx, { slug });
  const pools = new Map();
  for (const [pool, { allEntries }] of source) {
    // Directed outcomes are already deduplicated and resolved for this base class.
    // Trade2 keys can be null for entire pools and must never join unrelated rows.
    if (cat.registry.sources.some(s => s.pool === pool)) {
      pools.set(pool, [...cat.byId.values()].filter(row => row.pool === pool).map(row => ({
        ...row, sourceNames: cat.directed.get(row.material)?.names,
      })));
      continue;
    }
    const byKey = new Map([...cat.byId.values()].filter(r => r.pool === pool && r.affixLinkKey).map(r => [r.affixLinkKey, r]));
    pools.set(pool, allEntries.map(row => {
      const reviewed = byKey.get(row.affixLinkKey);
      if (reviewed) return { ...reviewed, sourceNames: row.sourceNames };
      return { id: row.modId, pool, affixType: row.affixType, level: row.level, weight: row.weight,
        tier: pool === 'normal' ? row.tier : null, families: row.families, ranges: row.ranges,
        affixLinkKey: row.affixLinkKey, sourceNames: row.sourceNames,
        templates: { en: row.enTemplate, cn: row.cnTemplate, tw: row.twTemplate } };
    }));
  }
  return pools;
}

function weightScope(entry, pool, rawIlvl) {
  const source = entry.pools;
  const selectedPool = source.has(pool) ? pool : 'normal';
  const requestedIlvl = Math.min(100, Math.max(1, parseInt(rawIlvl, 10) || 100));
  const pools = [...source].map(([key, rows]) => ({ id: key, names: key === 'normal' ? normalNames : tagI18n[key],
    count: rows.filter(row => row.level <= requestedIlvl).length }));
  const normal = source.get(selectedPool);
  return { mode: 'pool', selectedSlug: entry.slug, selectedPool, pools, requestedIlvl,
    ...buildWeightedPoolData({ normal }, { poolMode: 'normal', minLevel: 1, ilvl: requestedIlvl }) };
}

function pickHighestTierPreview(rows) {
  return [...rows].sort((a, b) => (a.tier ?? 99) - (b.tier ?? 99) || b.level - a.level || b.weight - a.weight)[0];
}

function poolSlice(cat, { poolMode, minLevel, ilvl, forcedSide }) {
  const eligible = row => (row.level ?? 1) >= minLevel && (row.level ?? 1) <= ilvl
    && (!forcedSide || row.affixType === forcedSide);
  const normal = poolMode === 'normal' || poolMode === 'normal_and_desecrated' ? cat?.normal ?? [] : [];
  const weightedRaw = normal.filter(eligible);
  const exclusiveRaw = poolMode === 'normal_and_desecrated' || poolMode === 'desecrated_only'
    ? [...(cat?.byId?.values() ?? [])].filter(row => row.pool === 'desecrated' && eligible(row)) : [];
  // A constant marker (all 1), or no weights (all 0), is not evidence of equal odds.
  const measured = normal.some(row => row.weight > 1);
  const sum = { measured, totalCount: weightedRaw.length, prefixCount: 0, suffixCount: 0,
    totalWeight: 0, prefixWeight: 0, suffixWeight: 0, exclusiveCount: exclusiveRaw.length };
  for (const row of weightedRaw) {
    if (!SIDE_LABELS[row.affixType]) continue;
    sum[row.affixType + 'Count']++;
    if (measured) {
      sum[row.affixType + 'Weight'] += row.weight;
      sum.totalWeight += row.weight;
    }
  }
  if (!measured) sum.totalWeight = sum.prefixWeight = sum.suffixWeight = null;
  return { weightedRaw, exclusiveRaw, sum };
}

function buildWeightedPoolData(cat, constraints) {
  const mapRow = (row, totalW, preW, sufW, unweighted = false) => {
    const sideTotal = row.affixType === 'prefix' ? preW : sufW;
    return {
      id: row.id,
      pool: row.pool,
      affixType: row.affixType,
      tier: row.tier,
      level: row.level,
      weight: unweighted ? null : row.weight,
      rawWeight: row.weight,
      sourceNames: row.sourceNames,
      pending: row.pending ?? null,
      unweighted,
      totalShare: !unweighted && totalW > 0 ? row.weight / totalW : null,
      sideShare: !unweighted && sideTotal > 0 ? row.weight / sideTotal : null,
      families: row.families,
      pobGroup: row.pobGroup ?? null,
      categoryIds: row.categoryIds ?? [],
      templates: row.templates,
      ranges: row.ranges ?? [],
      evidence: row.evidence ?? null,
      affixLinkKey: row.affixLinkKey ?? null,
    };
  };

  const { weightedRaw, exclusiveRaw, sum } = poolSlice(cat, constraints);
  const { prefixWeight, suffixWeight, totalWeight } = sum;

  const rows = [...weightedRaw]
    .sort((a, b) => b.weight - a.weight || b.level - a.level || a.id.localeCompare(b.id))
    .map(row => mapRow(row, totalWeight, prefixWeight, suffixWeight, !sum.measured));
  const exclusiveRows = exclusiveRaw
    .sort((a, b) => b.level - a.level || a.id.localeCompare(b.id))
    .map(row => mapRow(row, 0, 0, 0, true));

  // Family rollup over weighted normal pool for grouped weight inspection
  const familyBuckets = new Map();
  for (const row of weightedRaw) {
    const key = `${row.affixType}:${row.pobGroup || row.families[0] || row.id}`;
    if (!familyBuckets.has(key)) familyBuckets.set(key, []);
    familyBuckets.get(key).push(row);
  }
  const familyRollup = [...familyBuckets.entries()].map(([groupKey, groupRows]) => {
    const weightSum = groupRows.reduce((sum, r) => sum + r.weight, 0);
    const affixType = groupRows[0].affixType;
    const sideTotal = affixType === 'prefix' ? prefixWeight : suffixWeight;
    const best = pickHighestTierPreview(groupRows);
    const minLvl = Math.min(...groupRows.map(r => r.level ?? 1));
    const maxLvl = Math.max(...groupRows.map(r => r.level ?? 1));
    const tiers = groupRows.map(r => r.tier).filter(t => t != null);
    return {
      groupKey,
      affixType,
      pobGroup: groupRows[0].pobGroup ?? null,
      families: groupRows[0].families ?? [],
      tierCount: groupRows.length,
      bestTier: tiers.length ? Math.min(...tiers) : null,
      minLevel: minLvl,
      maxLevel: maxLvl,
      weight: sum.measured ? weightSum : null,
      totalShare: totalWeight > 0 ? weightSum / totalWeight : null,
      sideShare: sideTotal > 0 ? weightSum / sideTotal : null,
      pending: groupRows.find(row => row.pending)?.pending ?? null,
      templates: best.templates,
    };
  }).sort((a, b) => b.weight - a.weight || a.groupKey.localeCompare(b.groupKey));

  return {
    summary: {
      ...sum,
      familyCount: familyRollup.length,
    },
    rows,
    familyRollup,
    exclusiveRows,
  };
}

function emptyPoolData() {
  return {
    summary: {
      totalCount: 0,
      prefixCount: 0,
      suffixCount: 0,
      totalWeight: 0,
      prefixWeight: 0,
      suffixWeight: 0,
      exclusiveCount: 0,
      familyCount: 0,
    },
    rows: [],
    familyRollup: [],
    exclusiveRows: [],
  };
}

function computePoolScope(entry, cat, gearSlugs, requestedSlug, rawIlvl, options = {}) {
  const pairedPrimary = options.pairedPrimary ?? null;
  const pairedPrimaryOptions = options.pairedPrimaryOptions ?? null;
  const applicableSlugs = options.applicableSlugs?.length
    ? options.applicableSlugs
    : entry.applicableSlugs.length
      ? entry.applicableSlugs
      : gearSlugs.filter(s => s.hasNormalPool).map(s => s.slug);
  const selectedSlug = applicableSlugs.includes(requestedSlug) ? requestedSlug
    : applicableSlugs.includes('Rings') ? 'Rings'
    : applicableSlugs[0];
  const maxLevel = pairedPrimary?.maxLevel ?? entry.rules.maxLevel ?? null;
  const minLevel = Math.max(entry.rules.minLevel ?? 1, pairedPrimary?.minLevel ?? 1);
  const parsedIlvl = Number.parseInt(rawIlvl, 10);
  const requestedIlvl = Number.isFinite(parsedIlvl) ? Math.min(100, Math.max(1, parsedIlvl)) : 82;
  const ineligibleIlvl = Boolean(maxLevel && requestedIlvl > maxLevel);
  const effectiveIlvl = ineligibleIlvl ? null : requestedIlvl;
  const eff = entry.rules.effect ?? {};
  // Removal-side omens (e.g. Omen of Dextral Erasure) constrain what is removed, never what is added.
  const forcedSide = eff.add ?? null;
  const hasRemovalModifier = Boolean(eff.remove || eff.lowest || eff.desecrated || (eff.removeCount && eff.removeCount > 1));
  const removalConstraint = hasRemovalModifier
    ? {
      side: eff.remove ?? null,
      lowest: Boolean(eff.lowest),
      desecrated: Boolean(eff.desecrated),
      count: eff.removeCount ?? null,
    }
    : null;
  const poolMode = currencyPoolMode(entry);
  const slugMeta = gearSlugs.find(s => s.slug === selectedSlug);

  if (ineligibleIlvl) {
    const refData = buildWeightedPoolData(cat, { poolMode, minLevel, ilvl: maxLevel, forcedSide });
    return {
      mode: 'pool',
      status: 'blocked',
      blockedReason: `物等 ${requestedIlvl}，允许最高 ${maxLevel}`,
      referenceOnly: true,
      poolMode,
      applicableSlugs,
      selectedSlug,
      selectedSlugNames: slugMeta?.names ?? { cn: selectedSlug, tw: selectedSlug, en: selectedSlug },
      requestedIlvl,
      effectiveIlvl: null,
      ineligibleIlvl: true,
      ilvlCapped: false,
      minLevel,
      maxLevel,
      forcedSide,
      removalConstraint,
      pairedPrimary,
      pairedPrimaryOptions,
      ...emptyPoolData(),
      referencePool: {
        ilvl: maxLevel,
        ...refData,
      },
    };
  }

  const activeData = buildWeightedPoolData(cat, { poolMode, minLevel, ilvl: effectiveIlvl, forcedSide });
  return {
    mode: 'pool',
    status: 'available',
    blockedReason: null,
    referenceOnly: true,
    poolMode,
    applicableSlugs,
    selectedSlug,
    selectedSlugNames: slugMeta?.names ?? { cn: selectedSlug, tw: selectedSlug, en: selectedSlug },
    requestedIlvl,
    effectiveIlvl,
    ineligibleIlvl: false,
    ilvlCapped: false,
    minLevel,
    maxLevel,
    forcedSide,
    removalConstraint,
    pairedPrimary,
    pairedPrimaryOptions,
    ...activeData,
    referencePool: null,
  };
}

async function buildCurrencyEntries(ctx, craftRoot, gearSlugs, rules) {
  const slugNamesById = new Map(gearSlugs.map(s => [s.slug, s.names]));
  const poolSlugs = gearSlugs.filter(s => s.hasNormalPool).map(s => s.slug);

  // Collect directed outcomes per (materialId, slug) using cached craftCatalog across active gear slugs
  const directedMatrix = new Map();
  for (const slug of poolSlugs) {
    const cat = await craftCatalog({ ...ctx, rootDir: craftRoot, baseRoot: craftRoot }, { slug });
    if (!cat?.directed) continue;
    for (const [matId, dir] of cat.directed) {
      if (!directedMatrix.has(matId)) directedMatrix.set(matId, []);
      const results = dir.results.map(r => ({
        id: r.id,
        affixType: r.affixType,
        level: r.level,
        families: r.families,
        pobGroup: r.pobGroup ?? null,
        templates: r.templates,
        ranges: r.ranges ?? [],
        evidence: r.evidence ?? null,
        pending: r.pending ?? null,
        status: r.pending ? 'pending' : 'available',
        mark: Boolean(r.mark),
        fractured: Boolean(r.fractured),
        crafted: Boolean(r.crafted),
        groupReview: Boolean(r.groupReview),
      }));
      const confirmedCount = results.filter(r => r.status === 'available').length;
      const pendingCount = results.length - confirmedCount;
      directedMatrix.get(matId).push({
        slug,
        slugNames: slugNamesById.get(slug) ?? { cn: slug, tw: slug, en: slug },
        pool: dir.pool,
        status: confirmedCount > 0 ? (pendingCount > 0 ? 'partial' : 'available') : 'pending',
        confirmedCount,
        pendingCount,
        results,
      });
    }
  }

  // Synthesize action catalog for compatibility linking between omens, primaries, and directed essences/alloys
  const craftEntries = new Map();
  const dummyCatalog = {
    bases: [],
    directed: new Map(),
    registry: { ...relations, primary: relations.primary.map(({ categories, ...rest }) => rest) },
  };
  for (const [matId, meta] of Object.entries(craftMaterialEvidence)) {
    const slots = directedMatrix.get(matId) ?? [];
    const samplePool = slots[0]?.pool ?? (matId.startsWith('Perfect_') || matId.endsWith('_Alloy') || matId === 'Essence_of_the_Abyss' || matId === 'Essence_of_the_Breach' ? 'perfect_essence' : 'essence');
    dummyCatalog.directed.set(matId, {
      id: matId,
      group: matId.endsWith('_Alloy') ? 'alloy' : 'essence',
      names: meta.names ?? { en: matId.replaceAll('_', ' '), cn: matId, tw: matId },
      metadata: meta.metadata ?? null,
      pool: samplePool,
      results: slots[0]?.results ?? [],
    });
  }
  const allActions = craftActions(dummyCatalog);
  const actionById = new Map(allActions.map(a => [a.id, a]));
  const allOmens = omenCatalog(allActions);

  // Build primary currency / bone / reveal entries
  for (const row of relations.primary) {
    const act = actionById.get(row.id) ?? row;
    const subKind = row.kind === 'desecrate' ? 'bone' : (row.kind === 'reveal' || row.id === 'Reveal_Desecrated') ? 'reveal' : 'currency';
    const en = PRIMARY_EN[row.id] ?? row.en ?? row.id.replaceAll('_', ' ');
    const names = {
      cn: row.cn,
      tw: row.tw ?? PRIMARY_TW[row.id] ?? row.cn,
      en,
    };
    const applicableSlugs = row.categories?.length
      ? gearSlugs.filter(s => s.hasNormalPool && matchesRuleCategories(s.cat, row.categories)).map(s => s.slug)
      : [...poolSlugs];
    const linkedOmens = allOmens
      .filter(o => o.actionIds.includes(row.id))
      .map(o => ({ id: `currency:${o.id}`, matId: o.id, names: o.names, scopeTags: o.scopeTags, effect: o.effect }));
    const entry = {
      id: `currency:${row.id}`,
      matId: row.id,
      type: 'currency',
      subKind,
      subKindLabels: SUB_KIND_LABELS[subKind],
      kind: SUB_KIND_LABELS[subKind].cn,
      names,
      iconName: subKind === 'reveal' ? null : en,
      artMode: subKind === 'reveal' ? 'reveal' : 'icon',
      dbUrls: dbUrlsForCurrency(row.id),
      applicableSlugs,
      linkedOmens,
      linkedPrimaries: [],
      rules: {
        role: 'primary',
        kind: row.kind,
        rarity: row.rarity ?? [],
        to: row.to ?? null,
        count: row.count ?? null,
        minLevel: row.minLevel ?? 1,
        maxLevel: row.maxLevel ?? null,
        categories: row.categories ?? null,
        tags: row.tags ?? [],
        scopeTags: act.scopeTags ?? [],
        poolMode: null,
      },
    };
    entry.rules.poolMode = currencyPoolMode(entry);
    entry.statsByLang = currencyStatsByLang(entry, rules);
    craftEntries.set(row.id, entry);
  }

  // Build directed essence & alloy entries
  for (const [matId, meta] of Object.entries(craftMaterialEvidence)) {
    const slots = directedMatrix.get(matId) ?? [];
    const subKind = matId.endsWith('_Alloy') ? 'alloy' : 'essence';
    const pool = slots[0]?.pool ?? (subKind === 'alloy' || matId.startsWith('Perfect_') || matId === 'Essence_of_the_Abyss' || matId === 'Essence_of_the_Breach' ? 'perfect_essence' : 'essence');
    const act = actionById.get(matId);
    const flagInfo = relations.flags?.[matId];
    const flagNote = flagInfo?.note
      ? { cn: flagInfo.note, tw: flagInfo.note, en: flagInfo.note }
      : null;
    const names = {
      en: meta.names?.en ?? matId.replaceAll('_', ' '),
      cn: meta.names?.cn ?? meta.names?.en ?? matId,
      tw: meta.names?.tw ?? meta.names?.cn ?? meta.names?.en ?? matId,
    };
    const linkedOmens = allOmens
      .filter(o => o.actionIds.includes(matId))
      .map(o => ({ id: `currency:${o.id}`, matId: o.id, names: o.names, scopeTags: o.scopeTags, effect: o.effect }));
    const confirmedSlots = slots.filter(s => s.confirmedCount > 0).map(s => s.slug);
    const pendingSlots = slots.filter(s => s.pendingCount > 0).map(s => s.slug);
    const confirmedOutcomeCount = slots.reduce((n, s) => n + s.confirmedCount, 0);
    const pendingOutcomeCount = slots.reduce((n, s) => n + s.pendingCount, 0);
    const entry = {
      id: `currency:${matId}`,
      matId,
      type: 'currency',
      subKind,
      subKindLabels: SUB_KIND_LABELS[subKind],
      kind: SUB_KIND_LABELS[subKind].cn,
      names,
      iconName: names.en,
      artMode: 'icon',
      dbUrls: dbUrlsForCurrency(matId),
      applicableSlugs: slots.map(s => s.slug),
      slotMatrix: slots,
      linkedOmens,
      linkedPrimaries: [],
      rules: {
        role: 'primary',
        kind: pool === 'perfect_essence' ? 'replace' : 'upgrade',
        pool,
        rarity: pool === 'perfect_essence' ? ['rare'] : ['magic'],
        to: pool === 'perfect_essence' ? null : 'rare',
        minLevel: 1,
        maxLevel: null,
        categories: null,
        tags: act?.tags ?? [pool === 'perfect_essence' ? 'directed_replace' : 'directed_upgrade'],
        scopeTags: act?.scopeTags ?? [],
        poolMode: 'directed',
        confirmedSlotCount: confirmedSlots.length,
        pendingSlotCount: pendingSlots.length,
        confirmedOutcomeCount,
        pendingOutcomeCount,
        flagNote,
      },
    };
    entry.statsByLang = currencyStatsByLang(entry, rules);
    craftEntries.set(matId, entry);
  }

  // Build auxiliary omen entries
  for (const omen of allOmens) {
    const linkedAll = omen.actionIds.map(aid => craftEntries.get(aid)).filter(Boolean);
    const linkedDirectPrimaries = linkedAll.filter(e => e.rules.poolMode !== 'directed');
    const directedCount = linkedAll.length - linkedDirectPrimaries.length;
    const applicableSet = new Set();
    for (const target of linkedAll) {
      for (const s of target.applicableSlugs) applicableSet.add(s);
    }
    const applicableSlugs = gearSlugs.map(s => s.slug).filter(s => applicableSet.has(s));
    const names = {
      cn: omen.names.cn,
      tw: omen.names.tw ?? omen.names.cn,
      en: omen.names.en ?? omen.id.replaceAll('_', ' '),
    };
    const entry = {
      id: `currency:${omen.id}`,
      matId: omen.id,
      type: 'currency',
      subKind: 'omen',
      subKindLabels: SUB_KIND_LABELS.omen,
      kind: SUB_KIND_LABELS.omen.cn,
      names,
      iconName: names.en,
      artMode: 'icon',
      dbUrls: dbUrlsForCurrency(omen.id),
      applicableSlugs: applicableSlugs.length ? applicableSlugs : [...poolSlugs],
      linkedOmens: [],
      linkedPrimaries: linkedDirectPrimaries.slice(0, 12).map(t => ({
        id: t.id,
        matId: t.matId,
        subKind: t.subKind,
        names: t.names,
        minLevel: t.rules.minLevel ?? 1,
        maxLevel: t.rules.maxLevel ?? null,
        applicableSlugs: t.applicableSlugs,
      })),
      linkedDirectedCount: directedCount,
      rules: {
        role: 'auxiliary',
        kind: 'omen',
        requires: omen.requires,
        effect: omen.effect ?? null,
        scopeTags: omen.scopeTags ?? [],
        exclusiveWithCount: (omen.exclusiveWith ?? []).length,
        minLevel: 1,
        maxLevel: null,
        poolMode: null,
      },
    };
    entry.rules.poolMode = currencyPoolMode(entry);
    entry.statsByLang = currencyStatsByLang(entry, rules);
    craftEntries.set(omen.id, entry);
  }

  const subKinds = Object.entries(SUB_KIND_LABELS).map(([id, names]) => ({
    id,
    names,
    count: [...craftEntries.values()].filter(e => e.subKind === id).length,
  }));
  return { entries: [...craftEntries.values()], subKinds };
}

async function buildCatalog(ctx, version, modsFile, linksFile) {
  const passive = await getPassiveCatalog(version, ctx);
  const mods = readGzip(modsFile);
  const links = readGzip(linksFile);
  const classes = passive.classes.map(entry => ({ ...entry,
    names: translatePassiveNode(ctx.engineDir, ctx.installRoot, entry.name, [], { rootDir: ctx.baseRoot, dataDir: ctx.dataDir }).names,
    ascendancies: entry.ascendancies.map(asc => ({ ...asc,
      names: translatePassiveNode(ctx.engineDir, ctx.installRoot, asc.name, [], { rootDir: ctx.baseRoot, dataDir: ctx.dataDir }).names })),
  }));
  const entries = passive.nodes.map((node, index) => ({
    id: `passive:${node.id}:${index}`, nodeId: node.id, type: 'passive', names: node.names,
    statsByLang: node.statsByLang, dbUrls: node.dbUrls,
    classes: node.classes, ascendancy: node.ascendancy ? node.ascendancyName : null,
    kind: node.ascendancy ? '升华天赋' : node.isKeystone ? '核心天赋' : node.isNotable ? '显著天赋' : '小天赋',
    requirements: node.unlockConstraint?.nodes ?? [],
  }));
  const gemKey = name => name.normalize('NFD').replace(/\p{M}/gu, '');
  const gems = new Map(Object.entries(links.gems ?? {}).map(([id, gem]) => [gemKey(gem.name), { ...gem, id }]));
  for (const gem of parseEngineGems(ctx.engineDir)) {
    const key = gemKey(gem.name);
    if (!/\[DNT|UNUSED/i.test(gem.name)) {
      const linked = gems.get(key);
      gems.set(key, { ...linked, ...gem, name: linked?.name ?? gem.name, id: gem.gemId });
    }
  }
  for (const gem of gems.values()) {
    const translated = translateGemName(ctx.baseRoot, ctx.engineDir, ctx.installRoot, gem.name, null, null, ctx.dataDir,
      { verifiedSlug: gem.poe2dbSlug || mods.gems?.[gem.name]?.s });
    const command = !gem.poe2dbSlug && !mods.gems?.[gem.name]?.s && commandNames(gem);
    if (command) Object.assign(translated, { names: command, slug: null, dbUrls: null });
    entries.push({ id: `gem:${gem.id}`, gemId: gem.id, gameId: gem.gameId, variantId: gem.variantId, gemSlug: translated.slug,
      type: gem.tradeCategory === 'gem.supportgem' ? 'support' : 'skill', names: translated.names,
      dbUrls: translated.dbUrls, kind: isAscendancySkill(gem) ? '升华授予技能' : gem.tradeCategory === 'gem.supportgem' ? '辅助宝石' : '技能宝石' });
  }
  const craftRoot = ctx.baseRoot ?? ctx.rootDir;
  const rules = loadTradeRules({ baseRoot: craftRoot, dataDir: ctx.dataDir });
  // Localized pools and bases use the installed data, while crafting evidence
  // ships with the running application, including an application overlay.
  const rawBases = listBasesForSlug({ rootDir: craftRoot, dataDir: ctx.dataDir, installRoot: ctx.installRoot }, {});
  const slugMetaMap = new Map();
  for (const base of rawBases) {
    if (!base.slug) continue;
    if (!slugMetaMap.has(base.slug)) slugMetaMap.set(base.slug, { slug: base.slug, cat: base.cat, sub: base.sub, baseCount: 0 });
    slugMetaMap.get(base.slug).baseCount++;
  }
  const catOrder = new Map(rules.categories.map((c, idx) => [c.id, idx]));
  const gearSlugs = [];
  for (const info of slugMetaMap.values()) {
    const catMeta = rules.categoryById.get(info.cat);
    const subMeta = rules.baseSubTypes?.[info.sub];
    const catLabels = catMeta?.labels ?? { cn: info.cat, tw: info.cat, en: info.cat };
    const names = info.sub && info.sub !== 'default' && subMeta?.labels
      ? {
        cn: `${catLabels.cn} · ${subMeta.labels.cn}`,
        tw: `${catLabels.tw} · ${subMeta.labels.tw}`,
        en: `${catLabels.en} · ${subMeta.labels.en}`,
      }
      : { ...catLabels };
    const catObj = await craftCatalog({ ...ctx, rootDir: craftRoot, baseRoot: craftRoot }, { slug: info.slug });
    const hasNormalPool = Boolean(catObj?.normal?.length);
    gearSlugs.push({ ...info, hasNormalPool, names: slotNames(info.slug, names) });
  }
  gearSlugs.sort((a, b) => (catOrder.get(a.cat) ?? 999) - (catOrder.get(b.cat) ?? 999)
    || ((rules.baseSubTypes?.[a.sub]?.order ?? 99) - (rules.baseSubTypes?.[b.sub]?.order ?? 99))
    || a.slug.localeCompare(b.slug));

  const { entries: currencyEntries, subKinds } = await buildCurrencyEntries(ctx, craftRoot, gearSlugs, rules);
  const effects = getUniqueEffectDirectory(ctx);
  entries.push(...currencyEntries, ...effects.entries);
  for (const [slug, pools] of Object.entries(mods.classes ?? {})) {
    const names = slotNames(slug, gearSlugs.find(s => s.slug === slug)?.names);
    const count = Object.values(pools).reduce((n, rows) => n + rows.length, 0);
    entries.push({ type: 'weights', id: 'weights:' + slug, slug, names, count,
      kind: Object.keys(pools).length + ' 类来源 · ' + count + ' 条记录',
      pools: weightPools({ ...ctx, rootDir: craftRoot }, slug) });
  }

  for (const entry of entries) {
    if (entry.searchNames) continue;
    const aliases = entry.gemId ? [gemKey(entry.names.en)] : [];
    entry.searchNames = [...Object.values(entry.names), ...aliases].map(foldSearchText);
  }
  return { version, patch: mods.patch, updatedAt: mods.updatedAt, classes, subKinds, uniqueKinds: effects.subKinds, gearSlugs, craftRoot, entries,
    byId: new Map(entries.map(entry => [entry.id, entry])) };
}

async function catalog(ctx, version) {
  const modsFile = dataFile(ctx, MODS_FILE);
  const linksFile = dataFile(ctx, TRADE_LINKS_FILE);
  const gemsFile = join(ctx.engineDir ?? '', 'PoE2', 'Data', 'Gems.lua');
  const localeFiles = ['zh-rCN', 'zh-rTW'].flatMap(lang => ['passives.json', 'stats.json', 'gems.json', 'stats_by_id.json']
    .map(file => fileStamp(join(ctx.engineDir ?? '', 'Data', 'poe2', lang, file))));
  const key = JSON.stringify([ctx.baseRoot, ctx.dataDir, ctx.engineDir, ctx.installRoot, version,
    fileStamp(modsFile), fileStamp(linksFile), fileStamp(gemsFile), localeFiles,
    fileStamp(dataFile(ctx, TRADE_MAPPING_FILE)),
    fileStamp(dataFile(ctx, 'bases-index.json.gz')),
    fileStamp(dataFile(ctx, 'trade-rules.json')),
    fileStamp(join(ctx.baseRoot, 'assets', 'tree', version, 'data.json.gz')),
    ctx.dataDir && fileStamp(join(activeAssetsDir(ctx.dataDir), 'tree', version, 'data.json.gz'))]);
  if (cached?.key !== key) {
    const promise = buildCatalog(ctx, version, modsFile, linksFile);
    cached = { key, promise };
    promise.catch(() => { if (cached?.promise === promise) cached = null; });
  }
  return cached.promise;
}

function summary(entry) {
  const { searchNames, slotMatrix, pools, poolIndex, ...publicEntry } = entry;
  return publicEntry;
}

function matchPool(entry, terms) {
  const missing = terms.filter(term => !entry.searchNames.some(name => name.includes(term)));
  if (!missing.length) return { pool: 'normal', terms: [] };
  entry.poolIndex ??= [...entry.pools].map(([pool, rows]) => ({
    pool, labels: Object.values(pool === 'normal' ? normalNames : tagI18n[pool] ?? {}).map(foldSearchText),
    texts: rows.map(row => foldSearchText([...Object.values(row.templates), ...Object.values(row.sourceNames ?? {}),
      row.pobGroup, ...row.families].join(' '))),
  }));
  for (const { pool, labels, texts } of entry.poolIndex) {
    const keywords = missing.filter(term => !labels.some(label => label.includes(term)));
    if (texts.some(text => keywords.every(term => text.includes(term)))) return { pool, terms: keywords };
  }
  return null;
}

export async function searchEncyclopedia(ctx, { query = '', type = 'passive', subKind = '', classId = '', ascendancy = '', version = '1_0', offset = 0, limit = 50 } = {}) {
  if (!['passive', 'skill', 'support', 'currency', 'weights', 'affinity', 'unique'].includes(type)) throw new Error('查询类型无效。');
  const data = await catalog(ctx, version);
  const terms = foldSearchText(query).split(' ').filter(Boolean);
  const matches = new Map();
  const acceptsQuery = entry => {
    if (type !== 'weights') return terms.every(term => entry.searchNames.some(name => name.includes(term)));
    const match = matchPool(entry, terms);
    if (match) matches.set(entry.id, match);
    return Boolean(match);
  };
  const filtered = data.entries.filter(entry => (type === 'unique' ? !!entry.owner : entry.type === type)
    && (type !== 'passive' || classId === '' || entry.classes.includes(Number(classId)))
    && (type !== 'passive' || !ascendancy || !entry.ascendancy || entry.ascendancy === ascendancy)
    && (!['currency', 'unique'].includes(type) || !subKind || entry.subKind === subKind)
    && acceptsQuery(entry));
  const exact = foldSearchText(query);
  filtered.sort((a, b) => Number(b.searchNames.includes(exact)) - Number(a.searchNames.includes(exact))
    || a.names.en.localeCompare(b.names.en) || a.id.localeCompare(b.id));
  const start = Math.max(0, Math.trunc(Number(offset)) || 0);
  const size = Math.min(100, Math.max(1, Math.trunc(Number(limit)) || 50));
  return { version, patch: data.patch, updatedAt: data.updatedAt, classes: data.classes,
    subKinds: type === 'unique' ? data.uniqueKinds : data.subKinds, gearSlugs: data.gearSlugs,
    count: filtered.length, offset: start, limit: size, items: filtered.slice(start, start + size).map(entry =>
      type === 'weights' ? { ...summary(entry), match: matches.get(entry.id) } : summary(entry)) };
}

export async function encyclopediaEntry(ctx, id, { version = '1_0', slug = '', ilvl = '', primary = '', pool = '', cli } = {}) {
  const data = await catalog(ctx, version);
  const entry = data.byId.get(id);
  if (!entry) throw new Error('此条目已更新，请重新搜索。');
  if (entry.type === 'passive' || entry.owner) return summary(entry);
  if (entry.type === 'weights') {
    return { ...summary(entry), craftScope: weightScope(entry, pool, ilvl) };
  }
  if (entry.type === 'currency') {
    const base = summary(entry);
    const poolMode = entry.rules.poolMode;
    if (poolMode === 'directed') {
      const slotMatrix = entry.slotMatrix ?? [];
      const selectedSlug = slotMatrix.some(s => s.slug === slug) ? slug : (slotMatrix.find(s => s.slug === 'Rings')?.slug ?? slotMatrix[0]?.slug ?? '');
      const selectedSlot = slotMatrix.find(s => s.slug === selectedSlug) ?? null;
      const confirmedSlotCount = slotMatrix.filter(s => s.confirmedCount > 0).length;
      const pendingSlotCount = slotMatrix.filter(s => s.pendingCount > 0).length;
      const confirmedOutcomeCount = slotMatrix.reduce((n, s) => n + s.confirmedCount, 0);
      const pendingOutcomeCount = slotMatrix.reduce((n, s) => n + s.pendingCount, 0);
      return {
        ...base,
        craftScope: {
          mode: 'directed',
          pool: entry.rules.pool,
          applicableSlugs: entry.applicableSlugs,
          selectedSlug,
          selectedResults: selectedSlot?.results ?? [],
          slotMatrix,
          summary: {
            slotCount: slotMatrix.length,
            confirmedSlotCount,
            pendingSlotCount,
            outcomeCount: confirmedOutcomeCount + pendingOutcomeCount,
            confirmedOutcomeCount,
            pendingOutcomeCount,
          },
        },
      };
    }
    if (poolMode === 'state_only') {
      return {
        ...base,
        craftScope: {
          mode: 'state_only',
          poolMode,
          applicableSlugs: entry.applicableSlugs,
          selectedSlug: entry.applicableSlugs.includes(slug) ? slug : (entry.applicableSlugs[0] ?? ''),
          summaryByLang: entry.statsByLang,
        },
      };
    }

    let pairedPrimary = null;
    let pairedPrimaryOptions = null;
    let effectiveApplicableSlugs = entry.applicableSlugs;
    if (entry.subKind === 'omen' && entry.linkedPrimaries?.length) {
      pairedPrimaryOptions = entry.linkedPrimaries;
      const parsedReqIlvl = Number.parseInt(ilvl, 10);
      const targetIlvl = Number.isFinite(parsedReqIlvl) ? Math.min(100, Math.max(1, parsedReqIlvl)) : 82;
      const explicit = primary
        ? pairedPrimaryOptions.find(p => p.id === primary || p.matId === primary)
        : null;
      if (explicit) {
        pairedPrimary = explicit;
      } else {
        const fitsSlug = p => !slug || !p.applicableSlugs?.length || p.applicableSlugs.includes(slug);
        const fitsIlvl = p => (!p.maxLevel || targetIlvl <= p.maxLevel) && (!(p.minLevel > 1) || targetIlvl >= p.minLevel);
        pairedPrimary = pairedPrimaryOptions.find(p => fitsSlug(p) && fitsIlvl(p))
          ?? pairedPrimaryOptions.find(fitsSlug)
          ?? pairedPrimaryOptions[0];
      }
      if (pairedPrimary?.applicableSlugs?.length) {
        effectiveApplicableSlugs = pairedPrimary.applicableSlugs;
      }
    }

    const applicableSlugs = effectiveApplicableSlugs.length
      ? effectiveApplicableSlugs
      : data.gearSlugs.filter(s => s.hasNormalPool).map(s => s.slug);
    const targetSlug = applicableSlugs.includes(slug) ? slug
      : applicableSlugs.includes('Rings') ? 'Rings'
      : applicableSlugs[0];
    const cat = targetSlug
      ? await craftCatalog({ ...ctx, rootDir: data.craftRoot, baseRoot: data.craftRoot }, { slug: targetSlug })
      : null;
    const pairedPrimarySummary = pairedPrimary
      ? {
        id: pairedPrimary.id,
        matId: pairedPrimary.matId,
        subKind: pairedPrimary.subKind,
        names: pairedPrimary.names,
        minLevel: pairedPrimary.minLevel ?? 1,
        maxLevel: pairedPrimary.maxLevel ?? null,
      }
      : null;
    const scope = computePoolScope(entry, cat, data.gearSlugs, targetSlug, ilvl, {
      applicableSlugs, pairedPrimary: pairedPrimarySummary, pairedPrimaryOptions,
    });
    if (scope.status === 'available' && scope.poolMode !== 'desecrated_only') {
      const source = { ...ctx, rootDir: data.craftRoot };
      scope.slotWeights = applicableSlugs.map(slot => ({
        slug: slot,
        ...poolSlice(craftCatalog(source, { slug: slot }), { poolMode, ilvl: scope.effectiveIlvl,
          minLevel: scope.minLevel, forcedSide: scope.forcedSide }).sum,
      }));
    }
    return { ...base, craftScope: scope };
  }
  const [cardsByLang, result] = await Promise.all([
    gemEffects(ctx, entry, data.patch),
    Promise.resolve().then(() => cli?.(['data', 'gem', entry.names.en, '--limit', '100', '--fields', 'items'])).catch(() => null),
  ]);
  const items = result?.items ?? [];
  const gem = items.find(item => (item.gemId === entry.gemId || (entry.gameId && item.gemId === entry.gameId))
      && (!item.variantId || !entry.variantId || item.variantId === entry.variantId))
    ?? items.find(item => !item.gemId && item.variantId && item.variantId === entry.variantId)
    ?? items.find(item => !item.gemId && !item.variantId && item.name === entry.names.en);
  const engineCard = engineEffects(entry, data.patch);
  const detail = { ...summary(entry), cardsByLang, engineCard };
  if (engineCard?.command) {
    detail.detailMessage = '侍从指令的说明根据 PoB2 技能标识和本地化资料补译。上游未提供独立伤害或增益数值。';
  } else if (!Object.keys(cardsByLang).length && !engineCard?.cards.en.sections.length) {
    detail.detailMessage = '当前版本暂无可核实的分段数值，仅显示已有说明和属性。';
  }
  if (!gem) return detail;
  return { ...detail, description: gem.description,
    statsByLang: Object.fromEntries(['cn', 'tw', 'en'].map(lang => [lang, (gem.stats ?? []).flatMap(line =>
      String(lang === 'en' ? line : translateSupportStat(ctx.engineDir, ctx.installRoot, String(line))?.textByLang?.[lang] || line)
        .split(/\\n|\r?\n/).filter(Boolean))])),
    maxLevel: gem.naturalMaxLevel, manaCost: gem.manaCost, castTime: gem.castTime,
    qualityStats: gem.qualityStats ?? [] };
}
