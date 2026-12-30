import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { smartFetch } from './net-fetch.mjs';
import { affinityClientLines } from './unique-l10n.mjs';
import { decodeEntities } from './scripts/sync-poe2db.mjs';

const locales = { cn: 'cn', tw: 'tw', en: 'us' };
// These companion commands have no individual gem page. The command action is
// identified by Gems.lua variantId, with text from the PoB2 0.26 locale tables.
const squireCommands = {
  CommandSquireLeapSlam: {
    names: { en: 'Rapid Reposition', cn: '迅捷换位', tw: '迅捷換位' },
    cn: '命令侍从跃向目标区域，落地时造成伤害并击退敌人。落点上的敌人会被推开。',
    tw: '命令侍從躍向目標區域，落地時造成傷害並擊退敵人。落點上的敵人會被推開。',
    en: 'Jump into the air, damaging and Knocking Back enemies where you land. Enemies you would land on are pushed out of the way.',
  },
  CommandSquireShieldWall: {
    names: { en: 'Bolstered Bulwark', cn: '固化壁垒', tw: '固化壁壘' },
    cn: '命令侍从在地面升起一道石柱墙。敌人可以攻击墙段，重击和战吼会立刻击碎整面墙。墙段破碎时爆炸，对前方及周围敌人造成伤害。',
    tw: '命令侍從在地面升起一道石柱牆。敵人可以攻擊牆段，重擊和戰吼會立刻擊碎整面牆。牆段破碎時爆炸，對前方及周圍敵人造成傷害。',
    en: 'Stomp the ground, throwing up a wall of earthen pillars. Enemies can attack your wall segments, and Slams and Warcries will instantly shatter them all. The segments explode when shattered, damaging enemies in front of and around them.',
  },
  CommandSquireWarcry: {
    names: { en: 'Fervent Cry', cn: '热切战吼', tw: '熱切戰吼' },
    cn: '命令侍从发出战吼。若附近有敌人，赋能后续近战攻击。可消耗侍从的一颗耐力球来跳过冷却。',
    tw: '命令侍從發出戰吼。若附近有敵人，賦能後續近戰攻擊。可消耗侍從的一顆耐力球來跳過冷卻。',
    en: "Perform a Warcry, Empowering subsequent Melee Attacks if there are enemies nearby. This Skill's cooldown can be bypassed by expending one of your Squire's Endurance Charges.",
  },
};
export function commandNames(gem) {
  const command = squireCommands[gem.variantId];
  return command?.names?.en === gem.name ? command.names : null;
}
const pending = new Map();
const memory = new Map();
let bundled;
function snapshot() {
  if (!bundled) {
    try {
      bundled = JSON.parse(gunzipSync(readFileSync(new URL('./scripts/encyclopedia-effects.json.gz', import.meta.url))));
    } catch { bundled = {}; }
  }
  return bundled;
}

const plain = html => decodeEntities(html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ''))
  .replace(/[ \t]+/g, ' ').trim();
const normalize = s => s?.normalize('NFKD').replace(/\p{M}/gu, '').replace(/['’]/g, "'").toLowerCase().trim();

export function engineEffects(entry, patch) {
  const data = snapshot();
  const row = data.patch === patch && data.engineCards?.[entry.gemId];
  if (!row || row.variantId !== entry.variantId || normalize(row.name) !== normalize(entry.names.en)) return null;
  if (commandNames(row) && !row.cards.en.description.length) {
    const command = squireCommands[row.variantId];
    const cards = Object.fromEntries(Object.entries(row.cards).map(([lang, card]) =>
      [lang, { ...card, description: [command[lang]] }]));
    return { ...row, cards, version: data.engineVersion, command: true };
  }
  return { ...row, version: data.engineVersion };
}

// Only the skill's own tooltip. The tables that follow include related skills,
// monsters and development flags, none of which describe this gem's bonuses.
export function parseGemCard(html, expectedName) {
  const start = html.indexOf('class="newItemPopup GemPopup');
  const end = html.indexOf('class="itemboximage"', start);
  if (start < 0 || end < start) return null;
  const card = html.slice(start, end);
  const names = [...card.matchAll(/<div(?: class="itemName")?>\s*((?:<span class="lc">)?[^<>]+?(?:<\/span>)?)\s*<\/div>/gi)]
    .map(m => normalize(plain(m[1])));
  if (!names.includes(normalize(expectedName))) return null;
  const result = { properties: [], description: [], sections: [], quality: [], alternateQuality: [] };
  let section = { title: '', effects: [] };
  const fields = /<div\s+class="(property|requirements|secDescrText|explicitMod|qualityMod|secondaryQualityMod|TextGem TitleBar)"[^>]*>([\s\S]*?)<\/div>/gi;
  for (const [, key, raw] of card.matchAll(fields)) {
    const lines = plain(raw.replace(/<span class="secondary collapse">[\s\S]*?<\/span>/gi, ''))
      .split(/\r?\n/).map(s => s.trim()).filter(s => s && !/\s\[[+\-.\d,\s]+\]$/.test(s));
    if (!lines.length) continue;
    if (key === 'TextGem TitleBar') section = { title: lines.join(' '), effects: [] };
    else if (key === 'explicitMod') {
      if (!section.effects.length) result.sections.push(section);
      section.effects.push(...lines);
    } else if (key === 'secDescrText') result.description.push(...lines);
    else if (key === 'qualityMod') result.quality.push(...lines);
    else if (key === 'secondaryQualityMod') result.alternateQuality.push(...lines);
    else result.properties.push(...lines);
  }
  return result.sections.length || result.description.length ? result : null;
}

function validCard(card) {
  const lines = list => Array.isArray(list) && list.every(s => typeof s === 'string');
  return card && [card.description, card.properties, card.quality, card.alternateQuality].every(lines)
    && Array.isArray(card.sections) && card.sections.every(s => typeof s?.title === 'string' && lines(s.effects));
}

export async function fetchGemCards(slug, names, fetcher = smartFetch) {
  if (!slug || /[\\/?#]/.test(slug) || /^\.+$/.test(slug)) return {};
  const cards = {};
  await Promise.all(Object.entries(locales).map(async ([lang, path]) => {
    try {
      const res = await fetcher('https://poe2db.tw/' + path + '/' + encodeURIComponent(slug), { timeoutMs: 5500, retries: 0 });
      if (!res.ok) return;
      const html = res.body.toString('utf8');
      const card = parseGemCard(html, names.en);
      if (card) cards[lang] = card;
    } catch { /* Each locale can fall back independently. */ }
  }));
  return cards;
}

export async function gemEffects(ctx, entry, patch) {
  if (!entry.gemSlug) return {};
  const bundledCard = snapshot().patch === patch && snapshot().gems?.[entry.gemSlug];
  if (bundledCard?.en === entry.names.en) return bundledCard.cards;
  if (!ctx.gemFetcher) return {};
  const hash = createHash('sha256').update(JSON.stringify([patch, entry.gemSlug, entry.names.en])).digest('hex');
  const dir = ctx.dataDir && join(ctx.dataDir, '.encyclopedia-cache');
  const key = [dir, hash].join('|');
  if (memory.get(key)?.until > Date.now()) return memory.get(key).cards;
  if (pending.has(key)) return pending.get(key);
  const task = (async () => {
    const path = dir && join(dir, hash + '.json');
    let old = {};
    if (path) {
      try {
        const cached = JSON.parse(await readFile(path, 'utf8'));
        if (cached.hash === hash && cached.cards && Object.values(cached.cards).every(validCard)) {
          old = cached.cards;
          if (cached.until > Date.now()) { memory.set(key, cached); return old; }
        }
      } catch { /* First visit or interrupted cache write. */ }
    }
    const fresh = await fetchGemCards(entry.gemSlug, entry.names, ctx.gemFetcher);
    const cards = { ...old, ...fresh };
    const complete = Object.keys(fresh).length === 3;
    const record = { hash, cards, until: Date.now() + (complete ? 86400000 : 60000) };
    memory.set(key, record);
    if (path && Object.keys(fresh).length) {
      try {
        await mkdir(dir, { recursive: true });
        await writeFile(path, JSON.stringify(record), 'utf8');
      } catch { /* Read-only installations still get the in-memory results. */ }
    }
    return cards;
  })().finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}

export function parseAffinityCards(html, lang = 'en') {
  const cards = {};
  const rows = /<div class="flex-grow-1 ms-2">(?:<span\b[^>]*>)?([^<]+)(?:<\/span>)?<div><span class="text-secondary">[^<]*<\/span> ([^<]+)<\/div>([\s\S]*?)<\/div><\/div><\/div>/g;
  for (const [, name, tag, body] of html.matchAll(rows)) {
    if (lang === 'en' && !/ Affinity$/.test(name)) continue;
    if (lang !== 'en' && !/(?:親和|亲和)$/.test(name)) continue;
    const rewards = [];
    for (const [, no, text] of body.matchAll(/<div\b[^>]*>\s*<span class="text-secondary(?:\s+[^"]*)?">(\d+):<\/span>\s*(.+?)(?:<\/div>|$)/gs)) {
      if (Number(no) !== rewards.length + 1) throw new Error('亲和奖励件数不连续 ' + name);
      rewards.push(plain(text).replace(/\[[^\]|]+\|([^\]]+)\]/g, '$1'));
    }
    cards[lang === 'en' ? 'Grants ' + name : plain(name)] = { tag: plain(tag), rewards };
  }
  return cards;
}

export function affinityCatalog() {
  const entries = [];
  for (const [en, data] of Object.entries(snapshot().affinities ?? {})) {
    const client = affinityClientLines(en);
    const names = { en: en.slice(7), cn: client?.cn.slice(2), tw: client?.tw.slice(2) };
    const tags = Object.fromEntries(Object.keys(locales).map(lang => [lang, data[lang].tag]));
    const rewards = data.en.rewards.map((_, index) => Object.fromEntries(Object.keys(locales).map(lang => [lang, data[lang].rewards[index]])));
    entries.push({ id: 'affinity:' + data.id, type: 'affinity', names, tags, rewards, kind: '苍白王谕 · ' + tags.cn,
      dbUrls: Object.fromEntries(Object.entries(locales).map(([lang, path]) => [lang, 'https://poe2db.tw/' + path + '/Pale_Sovereigns_Demand'])) });
  }
  return entries;
}
