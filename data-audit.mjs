import { gunzipSync } from 'node:zlib';
import { affixLinkKey, buildGemLinks, buildPassiveLinks, decodeReviewedMappings, hashData, reviewedSourceChanged, tradePartRolls, tradeRolls, tradeSkeleton, validateTradeAffixLinks, passiveTreeIndexes, reviewedItemCatalog, PASSIVE_TREE_VERSIONS } from './trade-affix-links.mjs';
import { MODS_FILE, REVIEWED_MAPPINGS_FILE, TRADE_MAPPING_FILE, TRADE_LINKS_FILE } from './l10n-store.mjs';
import { validateMappingPayload } from './trade-search.mjs';
import { uniqueEffectCatalog } from './unique-effects.mjs';
import { validateRulesPayload } from './trade-rules.mjs';

export const DATA_AUDIT_SCHEMA = 1;
const poolDomains = { normal: 'explicit', corrupted: 'implicit', corruption_upgrade: 'implicit', desecrated: 'desecrated' };

export function decodeDataFile(file, bytes) {
  if (!bytes) throw new Error(`缺少 ${file}`);
  return JSON.parse(file.endsWith('.gz') ? gunzipSync(bytes) : bytes);
}

function numericSignature(text) {
  const rolls = tradeRolls(tradeSkeleton(text), text);
  return rolls && JSON.stringify(rolls.map(range => JSON.stringify(range)).sort());
}

// All inputs are the candidate generation's bytes. Never consult active caches or fall back to bundled data.
export function auditL10nFiles(files, { treeBytes, treeBytesByVersion, previousFiles, requireLinks = true, requireTreeMatch = true } = {}) {
  const report = { schema: DATA_AUDIT_SCHEMA, checkedAt: new Date().toISOString(), ok: false,
    files: Object.fromEntries([...files].filter(([name]) => name !== 'l10n-manifest.json').map(([name, bytes]) => [name, hashData(bytes)])),
    errors: [], warnings: [], unmatched: [], coverage: null, changes: null,
    checked: { records: 0, links: 0, parts: 0, gems: 0, passives: 0, bases: 0, uniqueMods: 0 } };
  const error = (code, location, message) => report.errors.push({ code, location, message });
  const warning = (code, location, message) => report.warnings.push({ code, location, message });
  let mods, market, rules, links, reviewed;
  try {
    mods = decodeDataFile(MODS_FILE, files.get(MODS_FILE));
    market = decodeDataFile(TRADE_MAPPING_FILE, files.get(TRADE_MAPPING_FILE));
    rules = decodeDataFile('trade-rules.json', files.get('trade-rules.json'));
    reviewed = decodeReviewedMappings(files.get(REVIEWED_MAPPINGS_FILE));
    if (!Object.keys(mods.classes ?? {}).length) throw new Error('编年史词池为空');
    if (!validateMappingPayload(market)) throw new Error('官方市集数据结构无效');
    if (!validateRulesPayload(rules)) throw new Error('市集规则结构无效');
    if (files.has(TRADE_LINKS_FILE)) {
      links = decodeDataFile(TRADE_LINKS_FILE, files.get(TRADE_LINKS_FILE));
      if (!validateTradeAffixLinks(links)) throw new Error('关联表结构无效');
    } else if (requireLinks) throw new Error('缺少市集关联表');
  } catch (e) {
    error('structure', 'package', e.message);
    return report;
  }
  const stats = new Map();
  for (const stat of market.stats) {
    const idDomain = stat.id?.split('.')[0];
    if (!stat.id || !stat.en || !stat.d || (idDomain !== stat.d && !(idDomain === 'rune' && stat.d === 'augment'))) error('stat-domain', stat.id, '官方词条 ID 与词条域不一致');
    if (stats.has(stat.id)) error('duplicate-stat', stat.id, '官方词条 ID 重复');
    stats.set(stat.id, stat);
    if (stat.opt && (!Array.isArray(stat.opt) || new Set(stat.opt.map(option => String(option.id))).size !== stat.opt.length)) {
      error('stat-options', stat.id, '固定选项列表无效或 ID 重复');
    }
  }
  if (market.statCount != null && market.statCount !== stats.size) error('stat-count', TRADE_MAPPING_FILE, '官方词条数量与声明不符');
  const categories = new Set();
  for (const category of rules.categories) {
    if (categories.has(category.id)) error('duplicate-category', category.id, '装备类别 ID 重复');
    categories.add(category.id);
    for (const slug of category.slugs ?? []) if (!mods.classes[slug]) warning('missing-pool', category.id, `没有 ${slug} 的编年史词池`);
  }
  if (!rules.realmAdapters[rules.defaultRealm]) error('default-realm', 'trade-rules.json', '默认服务区不存在');
  for (const [realm, config] of Object.entries(rules.realmAdapters)) {
    try {
      const url = new URL(config.webBaseUrl);
      if (url.protocol !== 'https:' || !url.pathname.endsWith('/trade2/search/poe2')) throw new Error();
    } catch { error('trade-url', realm, '服务区地址必须指向 PoE2 Trade2'); }
  }
  if (links) {
    if ((reviewed && (links.sources.reviewed?.sha256 !== hashData(files.get(REVIEWED_MAPPINGS_FILE)) || links.sources.reviewed?.revision !== reviewed.revision))
      || (!reviewed && links.sources.reviewed)) error('reviewed-source', REVIEWED_MAPPINGS_FILE, '关联表与已核验基准的指纹不一致');
    for (const [source, file] of [['mods', MODS_FILE], ['market', TRADE_MAPPING_FILE]]) {
      if (links.sources[source].sha256 !== hashData(files.get(file))) error('source-hash', file, '关联表来源指纹不一致');
    }
  }
  const seenLinks = new Set();
  const coveredIds = new Set();
  const coverage = { total: 0, linked: 0, missing: 0, localizedById: 0 };
  for (const [slug, pools] of Object.entries(mods.classes)) for (const [pool, rows] of Object.entries(pools)) {
    if (!Array.isArray(rows)) { error('pool-rows', `${slug}/${pool}`, '词池必须是数组'); continue; }
    for (const record of rows) {
      const location = `${slug}/${pool}/${record.h || record.n || record.en}`;
      report.checked.records++;
      if (typeof record.en !== 'string' || !record.en.trim()) { error('record-text', location, '缺少英文词条'); continue; }
      for (const lang of ['cn', 'tw']) {
        if (record[lang] && numericSignature(record.en) !== numericSignature(record[lang])) {
          warning('locale-numbers', location, `${lang} 数值或条件常数与英文不同，需要人工核对翻译`);
        }
        if (record.localeMatch?.[lang] && !['id', 'signature'].includes(record.localeMatch[lang])) error('locale-evidence', location, '汉化匹配依据无效');
        if (record.localeMatch?.[lang] === 'id' && !record.h) error('locale-id', location, '按 ID 汉化的记录缺少共享 ID');
      }
      const key = affixLinkKey(pool, record);
      if (!key) continue;
      coverage.total++;
      const link = links?.links[key];
      const decision = reviewed?.affixes[key];
      if (reviewedSourceChanged(reviewed, pool, record)) {
        warning('reviewed-source-change', location, '已核验词缀的定义、家族或范围发生变化，需要复核');
        if (link) error('reviewed-source-change', location, '变化后的词缀未经复核进入了市集映射');
      }
      if (decision && JSON.stringify(link ?? null) !== JSON.stringify(decision.link)) error('reviewed-link', location, '关联结果覆盖了已核验的对应关系');
      for (const [name, value] of Object.entries(decision?.translations ?? {})) {
        if (record[name] !== value) error('reviewed-translation', location, '译文覆盖了已核验的汉化');
      }
      if (!link) {
        coverage.missing++;
        report.unmatched.push({ slug, pool, key, text: record.en });
        continue;
      }
      coverage.linked++;
      if (record.localeMatch?.cn === 'id' || record.localeMatch?.tw === 'id') coverage.localizedById++;
      if (seenLinks.has(key)) continue;
      seenLinks.add(key);
      report.checked.links++;
      if (link.domain !== poolDomains[pool]) error('link-domain', location, '关联表词条域与来源词池不一致');
      if (!Array.isArray(link.modIds) || !link.modIds.length || link.modIds.some(id => typeof id !== 'string' || !id)) error('mod-ids', location, '关联表缺少 PoB2 词缀 ID');
      const lines = record.en.split(/\r?\n/);
      let nextLine = 0;
      for (const part of link.parts) {
        report.checked.parts++;
        const stat = stats.get(part.id);
        if (!stat) { error('missing-stat', location, `官方词条不存在 ${part.id}`); continue; }
        coveredIds.add(part.id);
        if (part.start !== nextLine || part.start + part.count > lines.length) error('part-lines', location, '复合词条行号重叠、缺失或越界');
        nextLine = part.start + part.count;
        const text = lines.slice(part.start, nextLine).join(' ');
        if (stat.d !== link.domain || stat.opt?.length) error('part-domain', location, '数值词缀关联到了其它域或选项词条');
        if (part.sourceText && !decision) error('part-adapter', location, '语义或数值转换缺少已复核决定');
        if (part.officialText && stat.en !== part.officialText) error('reviewed-official-change', location, '已复核目标的官方定义发生变化');
        if (!tradePartRolls(part, stat.en, text)) error('part-text', location, '官方词条与编年史英文定义不一致');
        if (JSON.stringify(tradePartRolls(part, stat.en, text)) !== JSON.stringify(part.ranges)) error('part-ranges', location, '词缀数值范围与来源不一致');
      }
      if (nextLine !== lines.length) error('part-coverage', location, '复合词条未完整覆盖');
    }
  }
  for (const key of Object.keys(links?.links ?? {})) if (!seenLinks.has(key)) error('orphan-link', key, '关联表记录在编年史来源中不存在');
  const sourceKeys = new Set(Object.values(mods.classes).flatMap(pools => Object.entries(pools).flatMap(([pool, rows]) => rows.map(record => affixLinkKey(pool, record)))));
  for (const key of Object.keys(reviewed?.affixes ?? {})) if (!sourceKeys.has(key)) warning('reviewed-source-missing', key, '已核验来源在本次词池中消失，需要复核版本或分类迁移');
  for (const id of Object.keys(links?.aliases ?? {})) if (!coveredIds.has(id)) error('orphan-alias', id, '汉化别名没有对应的已核验词条');
  const checkCatalog = (entry, slugs, location) => {
    if (entry.poe2dbSlug && !slugs.has(entry.poe2dbSlug)) error('catalog-slug', location, '关联的编年史条目不存在');
    for (const statId of entry.tradeOptionIds ?? []) {
      if (!stats.has(statId) || !statId.includes('|')) error('catalog-option', location, '官方固定选项不存在 ' + statId);
    }
  };
  if (links?.gems) {
    const slugs = new Set(Object.values(mods.gems ?? {}).map(row => row.s));
    const engineGems = Object.entries(links.gems).map(([gemId, gem]) => ({ ...gem, name: gem.engineName ?? gem.name, gemId }));
    const expected = buildGemLinks({ engineGems, mods, market, reviewed }).gems;
    for (const [id, entry] of Object.entries(links.gems)) {
      report.checked.gems++;
      checkCatalog(entry, slugs, 'gems/' + id);
      if (!categories.has(entry.tradeCategory)) error('gem-category', id, '宝石市集类别不存在');
      if (entry.poe2dbSlug !== expected[id]?.poe2dbSlug || JSON.stringify(entry.tradeOptionIds ?? []) !== JSON.stringify(expected[id]?.tradeOptionIds ?? [])) {
        error('gem-association', id, '宝石名称、编年史条目与官方选项不对应');
      }
    }
  }
  const indexes = passiveTreeIndexes(links);
  const slugs = new Set(Object.values(mods.passives ?? {}).map(row => row.s));
  report.checked.passivesByVersion = {};
  for (const version of PASSIVE_TREE_VERSIONS) {
    if (!links) break;
    const index = indexes[version];
    const bytes = treeBytesByVersion ? treeBytesByVersion[version] : version === '0_5' ? treeBytes : null;
    const matching = bytes && index?.treeSha256 === hashData(bytes);
    const location = 'passives/' + version;
    if (!matching && (treeBytesByVersion || version === '0_5')) {
      (requireTreeMatch ? error : warning)('tree-source', location, '缺少对应版本的天赋关联或天赋树指纹不一致');
    }
    if (!index) continue;
    const entries = Object.entries(index.passives);
    report.checked.passives += entries.length;
    report.checked.passivesByVersion[version] = {
      nodes: entries.length, withOptions: entries.filter(([, entry]) => entry.tradeOptionIds?.length).length,
    };
    for (const [id, entry] of entries) {
      if (Number(id) !== entry.id) error('passive-id', location + '/' + id, '天赋 ID 与索引不一致');
      checkCatalog(entry, slugs, location + '/' + id);
    }
    if (!matching) continue;
    const expected = buildPassiveLinks({ treeBytes: bytes, treeVersion: version, mods, market, reviewed });
    if (!expected.treeSha256) error('tree-structure', location, '无法读取天赋树节点');
    if (JSON.stringify(index.coverage) !== JSON.stringify(expected.coverage)) error('passive-coverage', location, '天赋关联覆盖统计不一致');
    for (const id of new Set([...Object.keys(index.passives), ...Object.keys(expected.passives)])) {
      if (JSON.stringify(index.passives[id]) !== JSON.stringify(expected.passives[id])) {
        error('passive-association', location + '/' + id, '天赋名称、节点 ID 与官方选项不对应');
      }
    }
  }
  const catalog = reviewedItemCatalog(mods, reviewed);
  if (catalog && Object.keys(catalog.uniques).length !== Object.keys(reviewed.itemCatalog.uniques).length) {
    error('item-catalog-source', REVIEWED_MAPPINGS_FILE, '已复核暗金与同版本编年史名称或底材不符');
  }
  for (const [file, key] of [['bases-index.json.gz', 'bases'], ['uniques-index.json.gz', 'uniques']]) {
    if (!files.has(file) && !requireLinks) continue;
    try {
      const payload = decodeDataFile(file, files.get(file));
      if (payload.schema !== 1 || !Array.isArray(payload[key]) || !payload[key].length) throw new Error('物品索引为空或结构无效');
      const countKey = key === 'bases' ? 'baseCount' : 'uniqueCount';
      if (payload[countKey] !== payload[key].length) error('index-count', file, '索引数量与声明不符');
      if (catalog) {
        const byName = new Map(payload[key].map(item => [item.n, item]));
        if (key === 'bases') {
          for (const [name, labels] of Object.entries(catalog.baseNames)) {
            const base = byName.get(name);
            if (['cn', 'tw'].some(lang => base?.[lang] !== labels[lang] || mods.reviewedBaseNames?.patch !== mods.patch
              || mods.reviewedBaseNames.names?.[name]?.[lang] !== labels[lang])) {
              error('item-catalog-base', name, '底材译名与已复核目录不符');
            }
          }
        } else for (const [slug, entry] of Object.entries(catalog.uniques)) {
          const item = byName.get(entry.name);
          if (item?.b !== entry.base || item.cat !== entry.cat || item.previousBase !== entry.previousBase
            || ['cn', 'tw'].some(lang => item[lang] !== entry[lang].name || item['b' + lang] !== entry[lang].base
              || mods.items[slug][lang]?.name !== entry[lang].name || mods.items[slug][lang]?.base !== entry[lang].base)) {
            error('item-catalog-unique', entry.name, '暗金名称、分类或底材与已复核目录不符');
          }
        }
      }
      const names = new Set();
      for (const item of payload[key]) {
        if (!item.n || names.has(item.n)) error('index-name', file, `物品名为空或重复 ${item.n}`);
        if (/^Metadata\//i.test(item.n)) error('index-display-name', item.n, '物品显示名误用了引擎内部路径');
        names.add(item.n);
        if (item.cat && !categories.has(item.cat)) error('index-category', item.n, `物品类别不存在 ${item.cat}`);
        const uniqueDecision = key === 'uniques' ? reviewed?.uniques?.[item.n] : null;
        if (uniqueDecision) {
          if (item.reviewedSourceHash !== uniqueDecision.sourceHash) warning('reviewed-unique-source', item.n, 'PoB2 暗金来源发生变化，需要复核已有模板');
          else for (const kind of ['imp', 'exp']) {
            if (JSON.stringify(item[kind].map(mod => [mod.en, mod.statId])) !== JSON.stringify(uniqueDecision[kind].map(mod => [mod.en, mod.statId ?? null]))) error('reviewed-unique', item.n, '暗金模板覆盖了已核验的对应关系');
          }
        }
        if (key === 'bases') {
          report.checked.bases++;
          if (item.req !== undefined && (!item.req || typeof item.req !== 'object' || Array.isArray(item.req)
            || Object.entries(item.req).some(([attribute, value]) => !['str', 'dex', 'int'].includes(attribute)
              || !Number.isSafeInteger(value) || value <= 0))) {
            error('base-requirements', item.n, '装备底材的属性需求无效');
          }
          if (item.slug && !mods.classes[item.slug]) warning('base-pool', item.n, `缺少 ${item.slug} 的词池`);
        } else for (const mod of [...item.imp, ...item.exp]) {
          report.checked.uniqueMods++;
          if (!mod.statId) continue;
          const stat = stats.get(mod.statId);
          if (!stat || stat.d !== mod.d) error('unique-stat', item.n, `暗金词条 ID 或词条域无效 ${mod.statId}`);
          // The unique index supports the official increased/reduced and more/less inverse pairs.
          const canonical = text => tradeSkeleton(text).replace(/\breduced\b/g, 'increased').replace(/\bless\b/g, 'more');
          if (stat && canonical(stat.en) !== canonical(mod.en)) error('unique-text', item.n, `暗金词条定义不一致 ${mod.statId}`);
          if (stat && tradeRolls(stat.en, mod.en) === null) error('unique-fixed-values', item.n, `暗金词条固定条件与官方定义不一致 ${mod.statId}`);
          if ((mod.min != null && !Number.isFinite(mod.min)) || (mod.max != null && !Number.isFinite(mod.max))
            || (mod.min != null && mod.max != null && mod.min > mod.max)) error('unique-range', item.n, '暗金数值范围无效');
        }
      }
    } catch (e) { error('index-structure', file, e.message); }
  }
  if (links && ['total', 'linked', 'localizedById'].some(key => links.coverage[key] !== coverage[key])) error('coverage-count', TRADE_LINKS_FILE, '关联覆盖数量与实际记录不符');
  report.coverage = { ...coverage, ratio: coverage.total ? coverage.linked / coverage.total : 0, ambiguous: links?.coverage.ambiguous ?? null };
  if (previousFiles?.has(TRADE_LINKS_FILE)) {
    const previous = decodeDataFile(TRADE_LINKS_FILE, previousFiles.get(TRADE_LINKS_FILE));
    const oldKeys = new Set(Object.keys(previous.links));
    const newKeys = new Set(Object.keys(links?.links ?? {}));
    report.changes = { previousCoverage: previous.coverage,
      added: [...newKeys].filter(key => !oldKeys.has(key)), removed: [...oldKeys].filter(key => !newKeys.has(key)),
      changed: [...newKeys].filter(key => oldKeys.has(key) && JSON.stringify(previous.links[key]) !== JSON.stringify(links.links[key])) };
    if (report.changes.removed.length) warning('coverage-loss', TRADE_LINKS_FILE, `${report.changes.removed.length} 个旧关联已失效并退出匹配`);
  }
  if (previousFiles?.has(MODS_FILE)) {
    const previousMods = decodeDataFile(MODS_FILE, previousFiles.get(MODS_FILE));
    const cleanName = value => String(value ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    const affixIdentity = (slug, pool, row) => JSON.stringify([slug, pool, row.g ?? null, row.l ?? null,
      row.f ?? [], cleanName(row.n) || row.h || '']);
    const currentAffixes = new Map();
    for (const [slug, pools] of Object.entries(mods.classes ?? {})) for (const [pool, rows] of Object.entries(pools ?? {})) {
      for (const row of rows ?? []) {
        const key = affixIdentity(slug, pool, row);
        if (!currentAffixes.has(key)) currentAffixes.set(key, []);
        currentAffixes.get(key).push(row);
      }
    }
    const hasHan = value => /\p{Script=Han}/u.test(cleanName(value));
    const lost = (before, after) => Boolean(before && (!cleanName(after) || (hasHan(before) && !hasHan(after))));
    const checkLocale = (before, after, location, fields) => {
      if (!after) return;
      for (const field of fields) if (lost(before[field], after[field])) {
        error('locale-regression', location, `更新后丢失已有${field.startsWith('tw') ? '繁体' : '简体'}译文`);
      }
    };
    for (const [slug, pools] of Object.entries(previousMods.classes ?? {})) for (const [pool, rows] of Object.entries(pools ?? {})) {
      for (const row of rows ?? []) {
        const matches = currentAffixes.get(affixIdentity(slug, pool, row));
        if (!matches?.length) continue;
        const i = matches.findIndex(r => r.en === row.en);
        const [next] = matches.splice(i === -1 ? 0 : i, 1);
        checkLocale(row, next, `${slug}/${pool}/${cleanName(row.n) || row.en}`, ['cn', 'tw', 'cnName', 'twName']);
      }
    }
    const currentByKind = Object.fromEntries(['gems', 'passives'].map(kind => [kind,
      new Map(Object.entries(mods[kind] ?? {}).map(([name, row]) => [row.s || name, row]))]));
    for (const kind of ['gems', 'passives']) for (const [name, row] of Object.entries(previousMods[kind] ?? {})) {
      checkLocale(row, currentByKind[kind].get(row.s || name), `${kind}/${name}`, ['cn', 'tw']);
    }
    for (const [slug, row] of Object.entries(previousMods.items ?? {})) {
      const next = mods.items?.[slug];
      for (const lang of ['cn', 'tw']) for (const field of ['name', 'base']) {
        if (lost(row?.[lang]?.[field], next?.[lang]?.[field])) {
          error('locale-regression', `items/${slug}`, `更新后丢失已有${lang === 'tw' ? '繁体' : '简体'}物品${field === 'name' ? '名称' : '底材'}译文`);
        }
      }
    }
  }
  for (const [slug, failure] of Object.entries(mods.syncStatus?.retained ?? {})) warning('retained-source', slug, `沿用旧词池 ${failure.message}`);
  report.ok = report.errors.length === 0;
  return report;
}

export function assertDataAudit(report) {
  if (!report.ok) throw new Error('数据匹配验收失败，已保留原数据。' + report.errors.slice(0, 4).map(row => `${row.location} ${row.message}`).join('；'));
  return report;
}

export function auditOfficialTradeStats(files, official) {
  const report = { checkedAt: new Date().toISOString(), ok: false, checked: 0, errors: [] };
  if (!official?.size) {
    report.errors.push({ code: 'official-unavailable', location: 'Trade2', message: '未取得官方当前词条，发布前需重试实时核验' });
    return report;
  }
  const market = decodeDataFile(TRADE_MAPPING_FILE, files.get(TRADE_MAPPING_FILE));
  const links = decodeDataFile(TRADE_LINKS_FILE, files.get(TRADE_LINKS_FILE));
  const uniques = decodeDataFile('uniques-index.json.gz', files.get('uniques-index.json.gz'));
  const local = new Map(market.stats.map(stat => [stat.id, stat]));
  const ids = new Set([
    ...Object.values(links.links).flatMap(link => link.parts.map(part => part.id)),
    ...Object.values(links.gems ?? {}).flatMap(entry => entry.tradeOptionIds ?? []),
    ...Object.values(passiveTreeIndexes(links)).flatMap(tree => Object.values(tree.passives).flatMap(entry => entry.tradeOptionIds ?? [])),
    ...uniques.uniques.flatMap(item => [...item.imp, ...item.exp].map(mod => mod.statId).filter(Boolean)),
    ...uniqueEffectCatalog(market.stats).verified.keys(),
  ]);
  const normalize = text => String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  for (const id of ids) {
    report.checked++;
    const current = official.get(id);
    const previous = local.get(id);
    if (!current) report.errors.push({ code: 'official-removed', location: id, message: '已引用词条在官方当前目录中不存在，需要核对新 ID' });
    else if (!previous || !(current.variants ?? [current]).some(variant => variant.domain === previous.d && normalize(variant.text) === normalize(previous.en))) {
      report.errors.push({ code: 'official-definition', location: id, message: '已引用词条的官方定义或域发生变化，需要复核语义', previous: previous?.en, current: current.text });
    }
  }
  report.ok = report.errors.length === 0;
  return report;
}
