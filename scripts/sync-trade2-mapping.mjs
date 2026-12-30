import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { affinityClientLines, translateAffinityLine } from '../unique-l10n.mjs';
import { smartFetch } from '../net-fetch.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const l10nDir = join(root, 'l10n');
const defaultInstall = join(root, '..', 'pob4agents2');

const STAT_ALIASES = {
  'explicit.stat_2250533757': ['移速', '跑速', '移动速度', '移動速度', 'ms', 'movement speed'],
  'explicit.stat_3299347043': ['生命', '血量', '最大生命', '生命上限', 'life', 'hp'],
  'explicit.stat_3489782002': ['护盾', '最大护盾', '能量护盾', '最大能量護盾', 'es', 'energy shield'],
  'explicit.stat_4015621042': ['护盾百分比', '能量护盾提高', '能量護盾%', 'es%', 'increased energy shield'],
  'explicit.stat_1050105434': ['魔力', '蓝量', '最大魔力', '魔力上限', 'mana'],
  'explicit.stat_3981240776': ['精魂', '精神', 'spirit'],
  'explicit.stat_3372524247': ['火抗', '火焰抗性', 'fire res', 'fire resistance'],
  'explicit.stat_4220027924': ['冰抗', '冰冷抗性', '冰霜抗性', 'cold res', 'cold resistance'],
  'explicit.stat_1671376347': ['电抗', '闪电抗性', '閃電抗性', 'light res', 'lightning resistance'],
  'explicit.stat_2901986750': ['全抗', '全元素抗性', '元素抗性', 'all res', 'all elemental resistances'],
  'explicit.stat_2923486259': ['混抗', '混沌抗性', 'chaos res', 'chaos resistance'],
  'explicit.stat_4080418644': ['力量', 'str', 'strength'],
  'explicit.stat_3261801346': ['敏捷', 'dex', 'dexterity'],
  'explicit.stat_328541901': ['智慧', '智力', 'int', 'intelligence'],
  'explicit.stat_1379411836': ['全属性', '全能力', 'all attributes'],
  'explicit.stat_3917489142': ['稀有度', '打宝', '物品稀有度', 'rarity', 'iir'],
  'explicit.stat_2891184298': ['施速', '施法速度', 'cast speed'],
  'explicit.stat_210067635': ['攻速', '攻击速度', 'attack speed'],
  'explicit.stat_587431675': ['暴击', '暴击率', '暴擊率', 'crit chance'],
  'explicit.stat_3556824919': ['暴伤', '暴击伤害', '暴擊傷害', 'crit multi', 'crit damage'],
  'explicit.stat_124131830': ['法术等级', '法术技能等级', '法術等級', 'spell level'],
  'explicit.stat_2477636501': ['冰冷技能等级', '冰等级', 'cold skill level'],
  'explicit.stat_591105508': ['火焰技能等级', '火等级', 'fire skill level'],
  'explicit.stat_2231156303': ['闪电技能等级', '电等级', 'lightning skill level'],
  'explicit.stat_3196823591': ['投射物等级', '投射物技能等级', 'projectile level'],
  'explicit.stat_9187492': ['近战等级', '近战技能等级', 'melee level'],
  'explicit.stat_3885634897': ['召唤物等级', '召唤技能等级', 'minion level'],
  'pseudo.pseudo_total_elemental_resistance': ['总元素抗性', '合计元素抗', 'total ele res'],
  'pseudo.pseudo_total_resistance': ['总抗性', 'total res'],
  'pseudo.pseudo_total_life': ['总生命', '合计生命', 'total life'],
  'pseudo.pseudo_total_energy_shield': ['总护盾', '合计护盾', 'total es'],
};

function loadHanFold(hanFoldPath) {
  if (!existsSync(hanFoldPath)) return null;
  try {
    const raw = JSON.parse(readFileSync(hanFoldPath, 'utf8'));
    return raw?.entries ?? raw?.t2s ?? raw ?? null;
  } catch {
    return null;
  }
}

function foldTwToCn(text, t2s) {
  if (!text || !t2s) return text;
  let out = '';
  for (const ch of text) out += t2s[ch] ?? ch;
  return out;
}

function readJson(filePath) {
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

async function fetchJson(url, { timeoutMs = 15000, retries = 1 } = {}) {
  const res = await smartFetch(url, { timeoutMs, retries });
  if (!res?.ok) return null;
  try {
    return JSON.parse(res.body.toString('utf8'));
  } catch {
    return null;
  }
}

const intlStatsUrl = 'https://www.pathofexile.com/api/trade2/data/stats';

function flattenGroups(payload) {
  const groups = Array.isArray(payload?.result) ? payload.result : [];
  const map = new Map();
  for (const group of groups) {
    const domain = group.id || group.label?.toLowerCase() || 'explicit';
    for (const entry of group.entries ?? []) {
      if (!entry?.id || !entry?.text) continue;
      map.set(entry.id, {
        id: entry.id,
        domain: entry.type || domain,
        text: entry.text,
        option: entry.option?.options?.length ? entry.option.options.map(o => ({ id: o.id, text: o.text })) : undefined,
      });
    }
  }
  return map;
}

export async function fetchOfficialTrade2Stats() {
  const payload = await fetchJson(intlStatsUrl, { timeoutMs: 7000, retries: 0 });
  const stats = flattenGroups(payload);
  for (const group of payload?.result ?? []) for (const entry of group.entries ?? []) {
    const stat = stats.get(entry.id);
    if (stat && entry.text) {
      stat.variants ??= [];
      stat.variants.push({ text: entry.text, domain: entry.type || group.id });
    }
  }
  return stats;
}

export async function probeTrade2Stats(localStats = []) {
  const remote = await fetchOfficialTrade2Stats();
  if (!remote.size) return null;
  const local = new Map(localStats.map(stat => [stat.id, stat]));
  let added = 0;
  let changed = 0;
  for (const [id, stat] of remote) {
    const prev = local.get(id);
    if (!prev) added++;
    else if (prev.en !== stat.text || prev.d !== stat.domain || JSON.stringify(prev.opt ?? []) !== JSON.stringify(stat.option ?? [])) changed++;
  }
  const removed = [...local.keys()].filter(id => !remote.has(id)).length;
  return { count: remote.size, added, removed, changed };
}

export async function buildTrade2Mapping({ outDir = l10nDir, log = true, installRoot = defaultInstall, gamePatch = null, requireLive = false, previous = null } = {}) {
  const assetCandidates = [join(installRoot, 'bin', 'assets', 'ssot'), join(installRoot, 'assets', 'ssot')];
  const assets = assetCandidates.find(existsSync);
  const t2s = assets ? loadHanFold(join(assets, 'data', 'han_fold.json')) : null;
  const getOffline = file => assets && (readJson(join(assets, 'trade2_meta', 'drifted_1_0', file)) || readJson(join(assets, 'trade2_meta', file)));
  if (log) console.log('Fetching live GGG Trade2 static stats & leagues (intl/tw) + local cn fallback...');

  const [intlStatsLive, twStatsLive, intlLeaguesLive, twLeaguesLive] = await Promise.all([
    fetchJson(intlStatsUrl),
    fetchJson('https://pathofexile.tw/api/trade2/data/stats'),
    fetchJson('https://www.pathofexile.com/api/trade2/data/leagues'),
    fetchJson('https://pathofexile.tw/api/trade2/data/leagues'),
  ]);

  const intlLive = flattenGroups(intlStatsLive);
  const twLive = flattenGroups(twStatsLive);
  if (requireLive && !intlLive.size) throw new Error('国际服 Trade2 词条元数据暂不可用。');
  const intlMap = intlLive.size ? intlLive : flattenGroups(getOffline('intl_stats.json'));
  const twMap = twLive.size ? twLive : flattenGroups(getOffline('tw_stats.json'));
  const cnMap = flattenGroups(getOffline('cn_stats.json'));

  if (!intlMap.size) {
    throw new Error('无法获取国际服 Trade2 词条元数据。');
  }

  const stats = [];
  const previousStats = new Map((previous?.stats ?? []).map(stat => [stat.id, stat]));
  const offlineEnglish = flattenGroups(getOffline('intl_stats.json'));
  const normalizeDefinition = text => String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  for (const [id, entry] of intlMap) {
    const previousRecord = previousStats.get(id);
    const previousText = previousRecord?.en === entry.text && previousRecord.d === entry.domain ? previousRecord : null;
    const remoteTw = twMap.get(id)?.text;
    const affinityTw = translateAffinityLine(entry.text, 'tw');
    const affinityCn = translateAffinityLine(entry.text, 'cn');
    const client = affinityClientLines(entry.text);
    const twText = client?.tw ?? (remoteTw && remoteTw !== entry.text ? remoteTw : previousText?.tw ?? affinityTw ?? null);
    const offlineMatches = normalizeDefinition(offlineEnglish.get(id)?.text) === normalizeDefinition(entry.text);
    const cnDirect = (offlineMatches ? cnMap.get(id)?.text : null) ?? previousText?.cn ?? null;
    const cnText = client?.cn || cnDirect || affinityCn || (twText ? foldTwToCn(twText, t2s) : null);
    const record = {
      id,
      d: entry.domain,
      en: entry.text,
    };
    if (twText && twText !== entry.text) record.tw = twText;
    if (cnText && cnText !== entry.text) record.cn = cnText;
    if (STAT_ALIASES[id]) record.a = STAT_ALIASES[id];
    if (entry.option) {
      record.opt = entry.option;
    }
    stats.push(record);
  }

  const pickLeagues = (live, fallback, defaults) => {
    const list = (live?.result?.length ? live.result : fallback?.result) || defaults;
    return list
      .filter(l => l?.id && (!l.realm || l.realm === 'poe2'))
      .map(l => ({ id: l.id, text: l.text || l.id }));
  };

  // Merge live leagues with fallback seasonal leagues only if live has non-standard, otherwise keep live exact
  const intlLeagues = pickLeagues(intlLeaguesLive, getOffline('intl_leagues.json'), [{ id: 'Standard', text: 'Standard' }]);
  const twLeagues = pickLeagues(twLeaguesLive, getOffline('tw_leagues.json'), [{ id: '標準模式', text: '標準模式' }]);
  const cnLeagues = pickLeagues(null, getOffline('cn_leagues.json'), [{ id: '标准模式', text: '标准模式' }]);

  const updatedAt = new Date().toISOString();
  const payload = {
    schema: 1,
    mappingVersion: null,
    gamePatch,
    updatedAt,
    source: intlLive.size ? 'pathofexile.com Trade2' : 'pob4agents2 offline trade2_meta',
    localeSources: { en: intlLive.size ? 'official' : 'pob4agents2', tw: twLive.size ? 'official' : (twMap.size ? 'pob4agents2' : null), cn: cnMap.size ? 'pob4agents2' : 'tw-fallback' },
    statCount: stats.length,
    realms: {
      intl: {
        id: 'intl',
        label: { tw: '國際服 (GGG)', cn: '国际服 (GGG)', en: 'International (GGG)' },
        webBaseUrl: 'https://www.pathofexile.com/trade2/search/poe2',
        prefillVerified: true,
        leagues: intlLeagues,
      },
      tw: {
        id: 'tw',
        label: { tw: '台服 (Garena/台服官網)', cn: '台服 (pathofexile.tw)', en: 'Taiwan (pathofexile.tw)' },
        webBaseUrl: 'https://pathofexile.tw/trade2/search/poe2',
        prefillVerified: false,
        leagues: twLeagues,
      },
      cn: {
        id: 'cn',
        label: { tw: '國服 (騰訊 WeGame)', cn: '国服 (腾讯 WeGame)', en: 'China (Tencent)' },
        webBaseUrl: 'https://poe.game.qq.com/trade2/search/poe2',
        prefillVerified: false,
        leagues: cnLeagues,
      },
    },
    stats,
  };
  const statsById = [...stats].sort((a, b) => a.id.localeCompare(b.id));
  payload.mappingVersion = `trade2-${createHash('sha256').update(JSON.stringify({ stats: statsById, realms: payload.realms })).digest('hex').slice(0, 12)}`;

  await mkdir(outDir, { recursive: true });
  const gz = gzipSync(Buffer.from(JSON.stringify(payload)), { level: 9 });
  const sha256 = createHash('sha256').update(gz).digest('hex');
  await writeFile(join(outDir, 'trade2-mapping.json.gz'), gz);

  if (log) {
    console.log(`Wrote l10n/trade2-mapping.json.gz: ${(gz.length / 1024).toFixed(1)} KB, ${stats.length} stats, sha256=${sha256.slice(0, 12)}`);
    console.log('intl leagues:', intlLeagues.map(l => l.id));
    console.log('tw leagues:', twLeagues.map(l => l.id));
  }
  return { statCount: stats.length, bytes: gz.length, sha256, updatedAt };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  buildTrade2Mapping({ log: true }).catch(err => {
    console.error(err);
    process.exitCode = 1;
  });
}
