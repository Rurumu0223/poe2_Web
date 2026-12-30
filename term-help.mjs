import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { translateGemName } from './l10n.mjs';
import { affinityCatalog } from './encyclopedia-effects.mjs';
import { affinityClientLines, legacies, radiusClientLine, translateLegacyLine } from './unique-l10n.mjs';
import passiveOptions from './scripts/unique-passive-options.json' with { type: 'json' };

const LOCALES = { tw: 'tw', cn: 'cn', en: 'us' };
const defaultRoot = fileURLToPath(new URL('.', import.meta.url));

const PALE_NOTE = Object.freeze({
  tw: '低階、中階各 1 條，高階 0–1 條。按帶有對應詞綴標籤的裝備件數獲得獎勵，同一件裝備的同一標籤只計一次。',
  cn: '低阶、中阶各 1 条，高阶 0–1 条。按带有对应词缀标签的装备件数获得奖励，同一件装备的同一标签只计一次。',
  en: 'One Lesser, one Moderate and up to one Greater Affinity. Rewards scale with items bearing the matching modifier tag. Each item counts once per tag.',
});

const MAGEBLOOD_NOTE = Object.freeze({
  tw: '4 條魔遺，可重複。同名基礎效果只生效一次，每條重複魔遺使所有魔遺效果提高 25–50%。',
  cn: '4 条魔遗，可重复。同名基础效果只生效一次，每条重复魔遗使所有魔遗效果提高 25–50%。',
  en: '4 Legacies, repeats allowed. Each base effect applies once. Each duplicate increases all Legacy effects by 25–50%.',
});

const CONTROLLED_NOTE = Object.freeze({
  tw: '隨機選擇一種環形範圍。範圍內的天賦無需連結天賦樹即可配置。',
  cn: '随机选择一种环形范围。范围内的天赋无需连接天赋树即可配置。',
  en: 'One ring size. Passives in the ring can be allocated without connecting to your tree.',
});

const FROM_NOTHING_NOTE = Object.freeze({
  tw: '隨機指定一個天賦，以其為中心的小範圍（1000）內可跳過連線配置天賦。',
  cn: '随机指定一个天赋，以其为中心的小范围（1000）内可跳过连线配置天赋。',
  en: 'One designated passive. Allocate passives within its small radius (1000) without a path to your tree.',
});

const SKILL_BADGE = Object.freeze({
  tw: '裝備賦予技能',
  cn: '装备赋予技能',
  en: 'Granted Skill',
});

const MAGEBLOOD_BADGE = Object.freeze({
  tw: '魔血 · 魔遺',
  cn: '法师之血 · 魔遗',
  en: 'Mageblood · Legacy',
});

const CONTROLLED_BADGE = Object.freeze({
  tw: '受控的蛻變 · 環形範圍',
  cn: '可控变形 · 环形范围',
  en: 'Controlled Metamorphosis',
});

const FROM_NOTHING_BADGE = Object.freeze({
  tw: '從無到有 · 中心天賦',
  cn: '无根之源 · 中心天赋',
  en: 'From Nothing',
});

const normalizeKey = text => String(text ?? '')
  .normalize('NFKD')
  .replace(/\p{M}/gu, '')
  .replace(/['’]/g, "'")
  .replace(/\s+/g, ' ')
  .replace(/\.+$/, '')
  .trim()
  .toLowerCase();

function dbUrlsForSlug(slug) {
  return Object.fromEntries(
    Object.entries(LOCALES).map(([lang, path]) => [lang, `https://poe2db.tw/${path}/${encodeURIComponent(slug)}`]),
  );
}

let cache = null;

function loadIndexes() {
  if (cache) return cache;

  const affinityMap = new Map();
  for (const entry of affinityCatalog()) {
    const enFull = `Grants ${entry.names.en}`;
    const client = affinityClientLines(enFull);
    const title = client
      ? { en: entry.names.en, tw: client.tw.replace(/^賦予/, ''), cn: client.cn.replace(/^赋予/, '') }
      : { en: entry.names.en, tw: entry.names.tw, cn: entry.names.cn };
    const tierLabel = /^Lesser /i.test(entry.names.en)
      ? { tw: '低階親和', cn: '低阶亲和', en: 'Lesser Affinity' }
      : /^Moderate /i.test(entry.names.en)
        ? { tw: '中階親和', cn: '中阶亲和', en: 'Moderate Affinity' }
        : { tw: '高階親和', cn: '高阶亲和', en: 'Greater Affinity' };
    const badge = {
      tw: `${tierLabel.tw} · ${entry.tags.tw}`,
      cn: `${tierLabel.cn} · ${entry.tags.cn}`,
      en: `${tierLabel.en} · ${entry.tags.en}`,
    };
    const help = {
      kind: 'affinity',
      badge,
      title,
      rewards: entry.rewards,
      note: PALE_NOTE,
      dbUrls: entry.dbUrls,
    };
    affinityMap.set(normalizeKey(enFull), help);
    affinityMap.set(normalizeKey(entry.names.en), help);
    if (client?.tw) affinityMap.set(normalizeKey(client.tw), help);
    if (client?.cn) affinityMap.set(normalizeKey(client.cn), help);
  }

  const legacyMap = new Map();
  const magebloodUrls = dbUrlsForSlug('Mageblood');
  for (const [, en, , , cnText, twText, enText] of legacies) {
    const enFull = `Legacy of ${en}`;
    const help = {
      kind: 'legacy',
      badge: MAGEBLOOD_BADGE,
      title: {
        en: enFull,
        tw: translateLegacyLine(enFull, 'tw') || enFull,
        cn: translateLegacyLine(enFull, 'cn') || enFull,
      },
      description: { tw: twText, cn: cnText, en: enText },
      note: MAGEBLOOD_NOTE,
      dbUrls: magebloodUrls,
    };
    legacyMap.set(normalizeKey(enFull), help);
    for (const line of [help.title.tw, help.title.cn]) legacyMap.set(normalizeKey(line), help);
  }

  const uniqueOptionMap = new Map();
  for (const { id, cn, tw, en } of passiveOptions) {
    const isRing = String(id).startsWith('explicit.stat_3642528642|');
    const enLine = isRing
      ? `Only affects Passives in ${en}`
      : `Passives in Radius of ${en} can be Allocated without being connected to your tree`;
    const help = {
      kind: 'unique_option',
      badge: isRing ? CONTROLLED_BADGE : FROM_NOTHING_BADGE,
      title: { tw, cn, en },
      description: isRing
        ? {
            tw: `只會影響${tw}內的天賦`,
            cn: `只影响${cn}内的天赋`,
            en: `Only affects Passives in ${en}`,
          }
        : {
            tw: radiusClientLine(tw, 'tw'),
            cn: radiusClientLine(cn, 'cn'),
            en: radiusClientLine(en, 'en'),
          },
      note: isRing ? CONTROLLED_NOTE : FROM_NOTHING_NOTE,
      dbUrls: dbUrlsForSlug(isRing ? 'Controlled_Metamorphosis' : 'From_Nothing'),
    };
    uniqueOptionMap.set(normalizeKey(enLine), help);
    for (const line of Object.values(help.description)) uniqueOptionMap.set(normalizeKey(line), help);
    if (isRing) {
      uniqueOptionMap.set(normalizeKey(`Only affects Passives in ${en} Ring`), help);
    }
  }

  const skillMap = new Map();
  let snapshot = {};
  try {
    snapshot = JSON.parse(gunzipSync(readFileSync(new URL('./scripts/encyclopedia-effects.json.gz', import.meta.url))));
  } catch {
    snapshot = {};
  }

  const addSkillCard = (nameEn, slug, cards, isSupport = false) => {
    const key = normalizeKey(nameEn);
    if (!key) return;
    const existing = skillMap.get(key);
    // Prefer active/non-support skills when names collide, and richer gem cards over engineCards.
    if (existing && (existing.isSupport === false && isSupport)) return;
    if (existing && existing.hasRichDesc && !cards?.tw?.description?.length) return;

    const pickDesc = lang => {
      const list = cards?.[lang]?.description ?? cards?.en?.description ?? [];
      return list.filter(Boolean).join(' ').trim();
    };
    const splitEffects = lang => {
      const sections = cards?.[lang]?.sections ?? cards?.en?.sections ?? [];
      const lines = [];
      for (const sec of sections) {
        for (const rawLine of sec?.effects ?? []) {
          for (const part of String(rawLine).split(/\r?\n/)) {
            const clean = part.trim();
            if (clean && !lines.includes(clean)) lines.push(clean);
          }
        }
      }
      return lines;
    };

    const enEffects = splitEffects('en');
    const twEffects = splitEffects('tw');
    const cnEffects = splitEffects('cn');
    const effectCount = Math.min(6, Math.max(enEffects.length, twEffects.length, cnEffects.length));
    const effects = [];
    for (let i = 0; i < effectCount; i++) {
      effects.push({
        tw: twEffects[i] || enEffects[i] || '',
        cn: cnEffects[i] || enEffects[i] || '',
        en: enEffects[i] || twEffects[i] || cnEffects[i] || '',
      });
    }

    const descTw = pickDesc('tw');
    const descCn = pickDesc('cn');
    const descEn = pickDesc('en');
    const hasDesc = Boolean(descTw || descCn || descEn);
    const dbSlug = String(slug || nameEn).trim().replace(/\s+/g, '_');

    skillMap.set(key, {
      isSupport,
      hasRichDesc: Boolean(cards?.tw?.description?.length && cards?.tw?.description?.[0] !== cards?.en?.description?.[0]),
      help: {
        kind: 'skill',
        badge: SKILL_BADGE,
        title: { en: nameEn },
        ...(hasDesc ? { description: { tw: descTw, cn: descCn, en: descEn } } : {}),
        ...(effects.length ? { effects } : {}),
        dbUrls: dbUrlsForSlug(dbSlug),
      },
    });
  };

  for (const [slug, entry] of Object.entries(snapshot.gems ?? {})) {
    if (entry?.en && entry?.cards) {
      addSkillCard(entry.en, slug, entry.cards, /support/i.test(slug));
    }
  }
  for (const [gemId, entry] of Object.entries(snapshot.engineCards ?? {})) {
    if (!entry?.name || !entry?.cards) continue;
    const isSupport = /Support$/i.test(entry.variantId || '') || /Support/i.test(gemId);
    const slug = String(entry.name).trim().replace(/\s+/g, '_');
    addSkillCard(entry.name, slug, entry.cards, isSupport);
  }

  cache = { affinityMap, legacyMap, uniqueOptionMap, skillMap };
  return cache;
}

function extractGrantedSkillName(line) {
  const cleaned = String(line ?? '').replace(/\s+/g, ' ').trim();
  let match = cleaned.match(/^Grants?\s+Skill:\s*(?:Level\s+\d+\s+)?(.+?)$/i);
  if (match) return match[1].replace(/\s+Skill$/i, '').replace(/\.+$/, '').trim();
  match = cleaned.match(/^Grants?\s+Level\s+\d+\s+(.+?)\s+Skill$/i);
  if (match) return match[1].replace(/\.+$/, '').trim();
  match = cleaned.match(/^Grants?\s+Level\s+\d+\s+(.+?)$/i);
  if (match) {
    const candidate = match[1].replace(/\.+$/, '').trim();
    if (!/Affinity$/i.test(candidate)) return candidate;
  }
  return '';
}

function candidateLines(record) {
  const out = [];
  const push = value => {
    const str = String(value ?? '').trim();
    if (str && !out.includes(str)) out.push(str);
  };
  for (const line of record?.linesByLang?.en ?? []) push(line);
  for (const line of record?.lines ?? []) push(line);
  if (record?.text) push(record.text);
  for (const line of record?.linesByLang?.tw ?? []) push(line);
  for (const line of record?.linesByLang?.cn ?? []) push(line);
  return out;
}

export function resolveAffixTermHelp(record, { rootDir = defaultRoot, engineDir, installRoot, dataDir = rootDir } = {}) {
  if (!record || typeof record !== 'object') return null;
  const { affinityMap, legacyMap, uniqueOptionMap, skillMap } = loadIndexes();
  const lines = candidateLines(record);

  for (const rawLine of lines) {
    const norm = normalizeKey(rawLine);
    if (!norm) continue;

    if (affinityMap.has(norm)) return affinityMap.get(norm);
    if (legacyMap.has(norm)) return legacyMap.get(norm);
    if (uniqueOptionMap.has(norm)) return uniqueOptionMap.get(norm);

    const skillName = extractGrantedSkillName(rawLine);
    if (skillName) {
      const hit = skillMap.get(normalizeKey(skillName));
      if (hit) {
        // Sections describe skill components (e.g. Projectile), not the gem name.
        const { names } = translateGemName(rootDir, engineDir, installRoot, hit.help.title.en, null, null, dataDir);
        return { ...hit.help, title: names };
      }
    }
  }

  // Handle multi-line From Nothing phrasing joined by whitespace or newline.
  if (lines.length > 1) {
    const joined = normalizeKey(lines.join(' '));
    if (uniqueOptionMap.has(joined)) return uniqueOptionMap.get(joined);
  }

  return null;
}

export function attachTermHelpToGroups(groups, ctx) {
  if (!groups || typeof groups !== 'object') return groups;
  for (const list of Object.values(groups)) {
    if (!Array.isArray(list)) continue;
    for (const record of list) {
      const help = resolveAffixTermHelp(record, ctx);
      if (!help) continue;
      record.termHelp = help;
      if (help.kind === 'skill' && help.dbUrls) {
        record.dbUrls = help.dbUrls;
        record.dbUrl = help.dbUrls.tw ?? help.dbUrls.cn ?? help.dbUrls.en ?? record.dbUrl;
      }
    }
  }
  return groups;
}
