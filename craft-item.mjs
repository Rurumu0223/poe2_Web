import { groupConflicts } from './craft-groups.mjs';
import { digest, spawnCheck } from './craft-catalog.mjs';
import { computeRollPct, fillLocalizedTemplate, matchBaseImplicit } from './mod-affixes.mjs';

export const blocked = reason => ({ status: 'blocked', reason });
export const pending = reason => ({ status: 'pending', reason });
export const available = { status: 'available' };

export function requireInput(condition, reason, status = 400) {
  if (!condition) throw Object.assign(new Error(reason), { status });
}

const nonAffixKinds = new Set(['implicit', 'rune', 'bonded', 'enchant', 'anoint', 'socketable', 'corrupted', 'corruption_upgrade']);
function supplemental(m) {
  if (!m || ['prefix', 'suffix'].includes(m.affixType)) return false;
  return nonAffixKinds.has(m.affixType) || m.tagKeys?.some?.(tag => nonAffixKinds.has(tag))
    || /^(?:-{3,}|(?:Twice )?Corrupted|Mirrored|Fractured Item|Sanctified|Unidentified|Split|(?:Item Level|Quality|Sockets|LevelReq|Requirements|Rune|Rarity):.*)$/i.test(m.text);
}

function validateRecord(m) {
  requireInput(m && typeof m === 'object', '缺少词缀实例');
  requireInput(Array.isArray(m.sourceFlags ?? []) && Array.isArray(m.tagKeys ?? [])
    && Array.isArray(m.lines ?? []) && (m.lines ?? []).every(line => typeof line === 'string')
    && Array.isArray(m.values ?? []) && (m.values ?? []).every(Number.isFinite)
    && Array.isArray(m.ranges ?? []) && (m.ranges ?? []).every(pair =>
      Array.isArray(pair) && pair.length === 2 && pair.every(Number.isFinite) && pair[0] <= pair[1]), '词缀标签或数值区间格式无效');
}

function identify(m, side, families, catalog) {
  if (m.affixLinkKey) return catalog.byLinkKey.get(m.affixLinkKey);
  const directed = catalog.directed.get(m.origin?.slug)?.results;
  const candidates = (directed ?? catalog.normal).filter(row =>
    row.affixType === side && families.some(f => row.families.includes(f))
    && (!m.pool || m.pool === row.pool)
    && (!m.templates?.en || m.templates.en === row.templates.en)
    && (!m.ranges?.length || JSON.stringify(m.ranges) === JSON.stringify(row.ranges))
    && m.values?.length && !checkValues(row, m.values));
  return candidates.length === 1 ? candidates[0] : null;
}

export function normalizeCraftItem(input, catalog) {
  requireInput(!input.importInfo || input.importInfo.identity === 'matched', '请先核对游戏装备底材和类别');
  const data = input.affixData ?? {};
  const groups = data.groups ?? input.affixes;
  if (groups != null && !Array.isArray(groups)) {
    requireInput(typeof groups === 'object' && ['prefixes', 'suffixes', 'others', 'implicits']
      .every(key => groups[key] == null || Array.isArray(groups[key])), '词缀分组格式无效');
  }
  const explicit = Array.isArray(groups) ? groups : ['prefixes', 'suffixes', 'others'].flatMap(key => groups?.[key] ?? []);
  const rawImplicit = groups?.implicits ?? input.implicits ?? [];
  requireInput(Array.isArray(rawImplicit) && explicit.length <= 32 && rawImplicit.length <= 64, '词缀实例数量超出装备范围');
  for (const record of [...rawImplicit, ...explicit]) validateRecord(record);
  const list = explicit.filter(m => !supplemental(m));
  const extras = explicit.filter(supplemental);
  const implicits = [...rawImplicit, ...extras.filter(m => m.affixType === 'implicit')].map((m, index) => {
    const affixType = m.affixType ?? 'implicit';
    const flags = [...(m.tagKeys ?? []), ...(m.sourceFlags ?? [])];
    const variableBase = affixType === 'implicit'
      && !flags.some(f => f !== 'implicit' && nonAffixKinds.has(f))
      && !/^Grants Skill:/i.test(m.text ?? '');
    const base = variableBase && matchBaseImplicit(catalog.base, m);
    const templates = (m.templates?.cn || m.templates?.tw)
      ? m.templates
      : (base?.templates ?? m.templates ?? null);
    const ranges = m.ranges?.length ? m.ranges : base?.ranges ?? [];
    const values = m.values?.length ? m.values : base?.values ?? [];
    let linesByLang = m.linesByLang ?? null;
    if ((!linesByLang || (!linesByLang.tw && !linesByLang.cn)) && templates && (templates.tw || templates.cn) && values.length) {
      const en = m.lines?.length ? m.lines : (fillLocalizedTemplate(templates.en, values) ?? (m.text ? [m.text] : []));
      const tw = fillLocalizedTemplate(templates.tw, values) ?? en;
      const cn = fillLocalizedTemplate(templates.cn, values) ?? fillLocalizedTemplate(templates.tw, values) ?? en;
      linesByLang = { en, tw, cn };
    }
    return { ...m, affixType, instanceId: String(m.instanceId ?? 'implicit-' + index),
      fractured: Boolean(m.fractured || flags.includes('fractured')), baseImplicit: variableBase,
      ranges, templates, values, ...(linesByLang ? { linesByLang } : {}) };
  });
  const affixes = list.map((m, index) => {
    const flags = new Set([...(m.sourceFlags ?? []), ...(m.tagKeys ?? [])]);
    const families = m.families ?? (m.family ? [m.family] : []);
    requireInput(Array.isArray(families) && families.every(f => typeof f === 'string' && f), '词族格式无效');
    const mark = Boolean(m.mark || families.includes('EssenceAbyss') || /^EssenceAbyss(?:Prefix|Suffix)$/.test(m.modId));
    const placeholderSide = String(m.text ?? '').match(/^Desecrated (Prefix|Suffix)$/i)?.[1];
    const placeholder = Boolean(m.unrevealed || placeholderSide);
    const side = placeholderSide?.toLowerCase() ?? m.affixType;
    const instanceId = String(m.instanceId ?? 'original-' + index);
    requireInput(instanceId, '词缀身份无效');
    const matched = identify(m, side, families, catalog);
    return {
      instanceId, affixType: side, families: families.length ? families : matched?.families ?? [],
      values: m.values ?? [], ranges: m.ranges?.length ? m.ranges : matched?.ranges ?? [],
      lines: m.lines ?? (m.text ? [m.text] : []), linesByLang: m.linesByLang ?? null,
      templates: m.templates?.en ? m.templates : matched?.templates ?? null, pool: m.pool ?? null, tier: m.tier ?? null,
      level: matched?.level ?? m.ilvlReq ?? m.level ?? null,
      modId: matched?.pobModId ?? m.modId ?? null, pobGroup: matched?.pobGroup ?? m.pobGroup ?? null, affixLinkKey: m.affixLinkKey ?? null,
      origin: m.origin ?? null, sourceFlags: [...flags],
      fractured: Boolean(m.fractured || flags.has('fractured')), crafted: Boolean(m.crafted || flags.has('crafted')),
      desecrated: Boolean(m.desecrated || flags.has('desecrated') || placeholder),
      mark, unrevealed: placeholder, contributes: !mark && !placeholder,
      minLevel: m.minLevel ?? 1, elevated: Boolean(m.elevated),
      desecrateOmen: placeholder ? (m.desecrateOmen ?? null) : null,
    };
  });
  const ids = [...implicits, ...affixes].map(m => m.instanceId);
  requireInput(ids.every(Boolean) && new Set(ids).size === ids.length, '重复或无效的词缀实例 ID');
  const level = data.itemLevel ?? input.itemLevel;
  requireInput(level == null || (Number.isInteger(level) && level > 0 && level <= 100), '物等须为 1 至 100 的整数');
  const item = {
    sourceId: input.id ?? input.sourceId ?? null, slug: catalog.slug, baseName: input.baseName ?? null,
    rarity: String(input.rarity ?? '').toLowerCase(), itemLevel: level ?? null,
    quality: input.quality ?? null, sockets: input.sockets ?? data.sockets ?? null, runes: input.runes ?? data.runes ?? [],
    properties: input.properties ?? [], baseImplicit: catalog.base?.implicitRaw ?? null,
    implicits, supplemental: extras.filter(m => m.affixType !== 'implicit'),
    affixes, corrupted: Boolean(input.corrupted || data.corrupted || [...rawImplicit, ...extras].some(m =>
      ['corrupted', 'corruption_upgrade'].includes(m.affixType) || m.tagKeys?.includes('corrupted') || /^(?:Twice )?Corrupted$/i.test(m.text))),
    mirrored: Boolean(input.mirrored || data.mirrored), sanctified: Boolean(input.sanctified || data.sanctified),
    unidentified: Boolean(input.unidentified || data.unidentified), destroyed: Boolean(input.destroyed),
    fractured: Boolean(input.fractured || data.fractured || affixes.some(m => m.fractured)),
  };
  if (!item.baseName) item.unknown = '请指定具体底材';
  else if (!item.rarity || !level) item.unknown = '缺少物等或稀有度';
  else if (!groups && (input.raw || input.mods?.length)) item.unknown = '请先解析原始装备词缀';
  else if (data.patch && data.patch !== catalog.version.patch) item.unknown = '词池版本已变更，请重新解析原装备';
  else if (item.fractured && !affixes.some(m => m.fractured)) item.unknown = '无法定位已破裂的词缀';
  else if (affixes.some(m => !['prefix', 'suffix'].includes(m.affixType) || (!m.families.length && !m.unrevealed && !m.mark))) {
    item.unknown = '已有词缀的位置或词族待核';
  } else if (affixes.some(m => m.sourceFlags.some(f => f === 'mutated' || f === 'custom'))) {
    item.unknown = '变异或自定义词缀的制作限制待核';
  } else if (affixes.filter(m => m.unrevealed).length > 1) item.unknown = '多重亵渎需要专属规则';
  else if (affixes.some(m => m.fractured && m.desecrated)) item.unknown = '同一条词缀不能同时亵渎和破裂';
  else if (affixes.some(m => m.lines?.some?.(line => /(?:Prefix|Suffix) Modifiers? allowed/i.test(line)))) item.unknown = '显性词缀改变位置上限，需核对特殊容量';
  else if (affixes.filter(m => m.crafted).length > 1) item.unknown = '存在多条工艺词缀，需核对导入标记';
  else if (['normal', 'magic', 'rare'].includes(item.rarity)) {
    const cap = capacity(item, catalog);
    if (['prefix', 'suffix'].some(side => affixes.filter(m => m.affixType === side).length > cap[side])) {
      item.unknown = '已有词缀超出底材容量，请核对复合词缀和特殊限制';
    }
  }
  return structuredClone(item);
}

export function capacity(item, catalog) {
  const jewel = /^(Ruby|Sapphire|Emerald|Diamond)$/.test(item.slug);
  const limit = item.rarity === 'magic' ? 1 : item.rarity === 'rare' ? (jewel ? 2 : 3) : 0;
  const result = { prefix: limit, suffix: limit };
  if (!limit) return result;
  for (const [, n, side] of (catalog.base?.implicitRaw ?? '').matchAll(/([+-]\d+) (Prefix|Suffix) Modifiers? allowed/gi)) {
    const key = side.toLowerCase();
    result[key] = Math.max(0, Math.min(limit * 2, result[key] + Number(n)));
  }
  return result;
}

export function checkAdd(item, row, catalog) {
  const conflicts = groupConflicts(item.affixes, row, capacity(item, catalog), catalog.groupLimits);
  if (conflicts.length) {
    const first = conflicts[0];
    const reason = first.kind === 'slot' ? (first.key === 'prefix' ? '没有可用的前缀位置' : '没有可用的后缀位置')
      : first.kind === 'crafted' ? '已有工艺词缀，不能同时保留两条'
      : first.kind === 'quota' ? '该词组最多可同时存在 ' + first.limit + ' 条词缀'
      : '与现有词缀 ' + first.instanceIds[0] + ' 的词族互斥';
    return { ...blocked(reason), conflicts };
  }
  if (row.pending) return pending(row.pending);
  const unavailable = spawnCheck(item, row);
  if (unavailable) return unavailable;
  if (item.affixes.some(m => m.families.includes(row.pobGroup) || row.families.includes(m.pobGroup))) {
    return pending('PoB 组与编年史词族的互斥关系待核');
  }
  return null;
}

export function rollDigits([min, max]) {
  return Math.max(...[min, max].map(n => String(n).split('.')[1]?.length ?? 0));
}

export function checkValues(row, values) {
  if (!Array.isArray(values) || values.length !== row.ranges.length) return blocked('请逐项指定完整数值');
  for (const [index, [min, max]] of row.ranges.entries()) {
    const value = values[index];
    const digits = rollDigits([min, max]);
    if (!Number.isFinite(value) || value < min || value > max || Number(value.toFixed(digits)) !== value) {
      return blocked('分量 ' + (index + 1) + ' 允许范围 ' + min + ' 至 ' + max + '，小数位最多 ' + digits);
    }
  }
  return null;
}

export function renderValues(affix, values) {
  const en = fillLocalizedTemplate(affix.templates?.en, values);
  const linesByLang = { en };
  // Fixed base descriptions may reorder constants or spell out "one".
  const localizedValues = affix.affixType === 'implicit' && affix.ranges?.every(([lo, hi]) => lo === hi) ? [] : values;
  for (const lang of ['cn', 'tw']) linesByLang[lang] = fillLocalizedTemplate(affix.templates?.[lang], localizedValues) ?? en;
  return { ...affix, values: [...values], rollPct: computeRollPct(values, affix.ranges),
    linesByLang, lines: en, text: en?.join(' / ') ?? null };
}

export const craftAffixId = (row, act, parent, index) => 'plan-' + digest([parent, act.id, row.id, index]).slice(0, 24);

export function plannedAffix(row, values, action, parent, index, extra = {}) {
  const { id, pool, affixType, families, ranges, templates, tier, affixLinkKey, pobModId, pobGroup, mark, crafted, fractured } = row;
  return renderValues({
    instanceId: craftAffixId(row, action, parent, index),
    pool, affixType, families, ranges, templates, tier, affixLinkKey, level: row.level ?? null, modId: pobModId, pobGroup,
    origin: { evidence: 'plan', actionId: action.id, outcomeId: id, proof: row.evidence },
    mark, crafted, fractured, desecrated: false, unrevealed: false, contributes: !mark, ...extra,
  }, values);
}

export function withoutIds(item, removeIds) {
  const removed = new Set(removeIds);
  return { ...item, affixes: item.affixes.filter(m => !removed.has(m.instanceId)) };
}

export function appendCraftAffix(item, mod) {
  return { ...item, affixes: [...item.affixes, mod], fractured: item.fractured || mod.fractured };
}

// An initial item records existing modifiers, without applying currencies or
// inventing a sequence of rolls. Both browsing and starting use this check.
export function templateConflict(item, row, catalog) {
  if (row.pool === 'normal') {
    if (row.level > item.itemLevel) return '词缀需要物等 ≥ ' + row.level;
  } else if (item.rarity !== 'rare' || !catalog.directed.get(row.material)?.results.includes(row)) {
    return '该来源不属于当前底材或稀有度的起始词池';
  }
  if (row.fractured && item.fractured) return '已有破裂词缀';
  if (row.mark && item.affixes.some(m => m.mark)) return '已有深渊印记';
  return checkAdd(item, row, catalog)?.reason;
}

export function buildTemplateItem(input, entries, catalog) {
  requireInput(catalog.base && ['normal', 'magic', 'rare'].includes(input.rarity) && input.itemLevel != null,
    '请指定底材、稀有度和物等');
  requireInput(Array.isArray(entries) && entries.length <= 12, '起始词缀格式或数量无效');
  const implicits = (catalog.base.implicitAffixes ?? []).map((base, i) => {
    const ranges = base.rollRanges ?? [];
    const values = input.implicits?.[i]?.values ?? ranges.map(([lo]) => lo);
    const invalid = checkValues({ ranges }, values);
    requireInput(!invalid, invalid?.reason);
    return renderValues({ affixType: 'implicit', modId: base.modId, families: base.families,
      pool: 'base_implicit', ranges, templates: base.templates ?? { en: base.template } }, values);
  });
  let item = normalizeCraftItem({ baseName: catalog.base.baseName, itemLevel: input.itemLevel,
    rarity: input.rarity, implicits, affixes: [] }, catalog);
  for (const [i, choice] of entries.entries()) {
    const row = catalog.byId.get(choice?.id);
    requireInput(row && Object.keys(choice).every(k => ['id', 'values', 'fractured'].includes(k))
      && (choice.fractured === undefined || typeof choice.fractured === 'boolean'), '起始词缀编号或字段无效');
    const reason = templateConflict(item, row, catalog) || checkValues(row, choice.values)?.reason;
    requireInput(!reason, '第 ' + (i + 1) + ' 条起始词缀不可用，' + reason, 422);
    const fractured = row.fractured || Boolean(choice.fractured);
    requireInput(!fractured || (!item.fractured && !row.mark), '只能指定一条可破裂词缀', 422);
    const origin = { evidence: 'template', outcomeId: row.id, proof: row.evidence, slug: row.material };
    item = appendCraftAffix(item, plannedAffix(row, choice.values, { id: 'template' }, item.baseName, i,
      { instanceId: 'original-' + i, origin, fractured }));
  }
  return item;
}
