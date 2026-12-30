import { affinityCatalog } from './encyclopedia-effects.mjs';
import { affinityClientLines, legacies, translateLegacyLine } from './unique-l10n.mjs';
import passiveOptions from './scripts/unique-passive-options.json' with { type: 'json' };
import { foldSearchText } from './search-fold.mjs';

const names = (cn, tw, en) => ({ cn, tw, en });
const owners = [
  {
    names: names('法师之血', '魔血', 'Mageblood'), slug: 'Mageblood', aliases: ['法血', '法師之血'],
    note: names('4 条魔遗，可重复。同名基础效果只生效一次，每条重复魔遗使所有魔遗效果提高 25–50%。市集按种类筛选，无法指定重复次数。',
      '4 條魔遺，可重複。同名基礎效果只生效一次，每條重複魔遺使所有魔遺效果提高 25–50%。市集按種類篩選，無法指定重複次數。',
      '4 Legacies, repeats allowed. Each base effect applies once. Each duplicate increases all Legacy effects by 25–50%. Trade filters by kind, not duplicate count.'),
    groups: [{ family: '264262054', labels: names('魔遗', '魔遺', 'Legacies'), max: 4 }],
  },
  {
    names: names('苍白王谕', '蒼白君主的號令', "Pale Sovereign's Demand"), slug: 'Pale_Sovereigns_Demand',
    aliases: ['苍白君主号令', '苍白君主的号令', '蒼白君主號令', '蒼白王諭'],
    note: names('低阶、中阶各 1 条，高阶 0–1 条。按带有对应词缀标签的装备件数获得奖励，同一件装备的同一标签只计一次。',
      '低階、中階各 1 條，高階 0–1 條。按帶有對應詞綴標籤的裝備件數獲得獎勵，同一件裝備的同一標籤只計一次。',
      'One Lesser, one Moderate and up to one Greater Affinity. Rewards scale with items bearing the matching modifier tag. Each item counts once per tag.'),
    groups: [
      { family: '1867001943', labels: names('低阶亲和', '低階親和', 'Lesser Affinity'), max: 1 },
      { family: '3850797892', labels: names('中阶亲和', '中階親和', 'Moderate Affinity'), max: 1 },
      { family: '2541588780', labels: names('高阶亲和', '高階親和', 'Greater Affinity'), max: 1 },
    ],
  },
  {
    names: names('可控变形', '受控的蛻變', 'Controlled Metamorphosis'), slug: 'Controlled_Metamorphosis',
    note: names('随机选择一种环形范围。范围内的天赋无需连接天赋树即可配置。',
      '隨機選擇一種環形範圍。範圍內的天賦無需連結天賦樹即可配置。',
      'One ring size. Passives in the ring can be allocated without connecting to your tree.'),
    groups: [{ family: '3642528642', labels: names('环形范围', '環形範圍', 'Ring size'), max: 1 }],
  },
  {
    names: names('无根之源', '從無到有', 'From Nothing'), slug: 'From_Nothing',
    note: names('随机指定一个天赋，以其为中心的小范围（1000）内可跳过连线配置天赋。',
      '隨機指定一個天賦，以其為中心的小範圍（1000）內可跳過連線配置天賦。',
      'One designated passive. Allocate passives within its small radius (1000) without a path to your tree.'),
    groups: [{ family: '2422708892', labels: names('中心天赋', '中心天賦', 'Centre passive'), max: 1 }],
  },
];

const families = new Map();
for (const owner of owners) for (const group of owner.groups) {
  families.set('explicit.stat_' + group.family, { owner, group: { ...group, id: 'unique:' + group.family } });
}

// Only reviewed option families are eligible. An ID alone does not validate a
// translation or an effect. Keep unmatched records readable in the encyclopedia.
export function uniqueEffectOwner(id) {
  return families.get(id?.split('|')[0])?.owner.names.en;
}

export function uniqueEffectCatalog(stats) {
  const rows = new Map(stats.filter(r => r?.d === 'explicit' && r.id?.includes('|')).map(r => [r.id, r]));
  const entries = [];
  const verified = new Map();
  const unverified = new Set(stats.filter(r => uniqueEffectOwner(r?.id)).map(r => r.id));
  const byOwner = new Map();
  function add(id, expected, effect, extra = []) {
    const relation = families.get(id.split('|')[0]);
    if (!relation) return;
    const { owner, group } = relation;
    const raw = rows.get(id);
    const matched = raw?.en === expected;
    const aliases = [...Object.values(owner.names), ...(owner.aliases ?? []), ...Object.values(group.labels),
      ...Object.values(effect.names), ...Object.values(effect.description ?? {}), ...Object.values(effect.tags ?? {}),
      ...(effect.rewards ?? []).flatMap(Object.values), ...extra];
    if (matched) aliases.push(raw.cn, raw.tw, raw.en);
    const searchNames = aliases.filter(Boolean).map(foldSearchText);
    const record = { ...effect, owner: owner.names, group, searchNames, tradeId: matched ? id : null };
    entries.push({ type: effect.rewards ? 'affinity' : 'unique', id: (effect.rewards ? 'affinity:' : 'unique:') + id,
      subKind: owner.slug, note: owner.note,
      kind: owner.names.cn + ' · ' + group.labels.cn,
      dbUrls: Object.fromEntries(['cn', 'tw', 'en'].map(l => [l, 'https://poe2db.tw/' + (l === 'en' ? 'us' : l) + '/' + owner.slug])),
      ...record });
    if (!matched) { unverified.add(id); return; }
    unverified.delete(id);
    verified.set(id, record);
    if (!byOwner.has(owner.names.en)) byOwner.set(owner.names.en, { names: owner.names, note: owner.note, aliases: owner.aliases ?? [], groups: [] });
    const { groups } = byOwner.get(owner.names.en);
    let summary = groups.find(g => g.id === group.id);
    if (!summary) groups.push(summary = { ...group, count: 0 });
    summary.count++;
  }
  for (const [n, en, , , cnText, twText, enText, alias] of legacies) {
    const title = 'Legacy of ' + en;
    add('explicit.stat_264262054|' + n, title, {
      names: names(translateLegacyLine(title, 'cn'), translateLegacyLine(title, 'tw'), title),
      description: names(cnText, twText, enText),
    }, ['宝石之遗', '魔法遗产', alias]);
  }
  for (const { id, names, tags, rewards } of affinityCatalog()) {
    const en = 'Grants ' + names.en;
    const client = affinityClientLines(en);
    const displayTexts = client && { ...client, en };
    const titles = client ? { en: names.en, tw: client.tw.slice(2), cn: client.cn.slice(2) } : names;
    add(id.slice('affinity:'.length), en, { names: titles, tags, rewards, displayTexts },
      [names.tw, names.cn, '賦予' + names.tw, '赋予' + names.cn, ...Object.values(client ?? {}),
        ...(en.startsWith('Grants Lesser ') ? ['次级亲和', '次級親和'] : [])]);
  }
  // Keep the reviewed node ID with the name. A renumbered tree must not
  // silently attach the previous node's text to another passive.
  for (const { id, cn, tw, en } of passiveOptions) {
    const description = id.startsWith('explicit.stat_3642528642|')
      ? names('只影响' + cn + '内的天赋', '只會影響' + tw + '內的天賦', 'Only affects Passives in ' + en)
      : names(cn + '范围内的天赋可在未连接天赋树时配置', tw + '範圍內的天賦可在未連結天賦樹時配置',
        'Passives in Radius of ' + en + ' can be Allocated\nwithout being connected to your tree');
    add(id, description.en, { names: names(cn, tw, en), description, inlineDescription: true });
  }
  for (const owner of owners) {
    const info = byOwner.get(owner.names.en);
    if (info) info.groups = owner.groups.map(g => info.groups.find(item => item.family === g.family)).filter(Boolean);
  }
  const subKinds = owners.map(owner => ({ names: owner.names, id: owner.slug,
    count: entries.filter(item => item.subKind === owner.slug).length })).filter(item => item.count);
  return { entries, verified, byOwner, subKinds, unverified };
}
