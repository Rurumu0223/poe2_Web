import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { smartFetch } from './net-fetch.mjs';
import { craftMaterialEvidence } from './craft-catalog.mjs';

const PRICE_MAP_FILE = new URL('./scripts/craft-price-currency-map.json', import.meta.url);
const PRICE_CACHE_FILE = '.craft-currency-prices.json';
const DIVINE_METADATA = 'Metadata/Items/Currency/CurrencyModValues';
const HOUR_SECONDS = 60 * 60;
const pendingRefreshes = new Map();
const PRICE_MAP = JSON.parse(await readFile(PRICE_MAP_FILE, 'utf8')).currencies;

function metadataMap() {
  const out = new Map(Object.entries(PRICE_MAP));
  for (const [id, row] of Object.entries(craftMaterialEvidence)) {
    if (row?.metadata && !out.has(id)) out.set(id, row.metadata);
  }
  return out;
}

export const craftPriceMetadata = Object.freeze(Object.fromEntries(metadataMap()));

function cachePath(dataDir) {
  return join(dataDir, PRICE_CACHE_FILE);
}

export async function readCraftPriceSnapshot({ dataDir }) {
  try {
    const parsed = JSON.parse(await readFile(cachePath(dataDir), 'utf8'));
    if (parsed?.schema === 1 && parsed.prices && typeof parsed.prices === 'object') return parsed;
  } catch { /* no local snapshot yet */ }
  return { schema: 1, status: 'missing', league: null, source: 'GGG PoE2 货币交易所', checkedAt: null,
    sourceHour: null, nextChangeId: null, prices: {}, mappingCount: metadataMap().size };
}

export function parseCraftCurrencyExchange(payload, { league, sourceHour } = {}) {
  const rows = Array.isArray(payload?.markets) ? payload.markets : null;
  if (!rows || !Number.isFinite(Number(payload?.next_change_id))) throw new Error('GGG 货币交易响应格式无效。');
  const nextChangeId = Number(payload.next_change_id);
  if (!Number.isInteger(sourceHour) || nextChangeId !== sourceHour + HOUR_SECONDS) {
    throw new Error('GGG 尚未发布完整的上一小时成交数据。');
  }
  if (typeof league !== 'string' || !league.trim()) throw new Error('未指定有效的 GGG 赛季。');

  const idByMetadata = new Map([...metadataMap()].map(([id, metadata]) => [metadata, id]));
  const accumulators = new Map();
  let leagueSeen = false;
  for (const row of rows) {
    if (row?.league !== league) continue;
    leagueSeen = true;
    const pair = Array.isArray(row.market_pair) ? row.market_pair : [];
    if (pair.length !== 2 || !pair.includes(DIVINE_METADATA)) continue;
    const metadata = pair.find(value => value !== DIVINE_METADATA);
    const id = idByMetadata.get(metadata);
    if (!id || id === 'Divine_Orb') continue;
    const materialVolume = Number(row.volume_traded?.[metadata]);
    const divineVolume = Number(row.volume_traded?.[DIVINE_METADATA]);
    if (!(Number.isFinite(materialVolume) && materialVolume > 0
      && Number.isFinite(divineVolume) && divineVolume > 0)) continue;
    const prior = accumulators.get(id) ?? { materialVolume: 0, divineVolume: 0, metadata };
    prior.materialVolume += materialVolume;
    prior.divineVolume += divineVolume;
    accumulators.set(id, prior);
  }

  const prices = Object.fromEntries([...accumulators].map(([id, value]) => [id, {
    metadata: value.metadata,
    divinePerUnit: value.divineVolume / value.materialVolume,
    unitsPerDivine: value.materialVolume / value.divineVolume,
    volume: value.materialVolume,
    divineVolume: value.divineVolume,
    sourceHour,
  }]));
  prices.Divine_Orb = {
    metadata: DIVINE_METADATA,
    divinePerUnit: 1,
    unitsPerDivine: 1,
    volume: null,
    divineVolume: null,
    sourceHour,
    numeraire: true,
  };
  const mappedIds = [...metadataMap().keys()];
  return {
    schema: 1,
    status: accumulators.size ? 'ready' : leagueSeen ? 'no_trades' : 'league_missing',
    league,
    source: 'GGG PoE2 货币交易所 · 最近已结束小时直接成交量',
    sourceHour,
    nextChangeId,
    checkedAt: null,
    prices,
    mappingCount: mappedIds.length,
    pricedCount: Object.keys(prices).length,
    unpricedMappedIds: mappedIds.filter(id => !prices[id]),
  };
}

async function writeSnapshot(dataDir, snapshot) {
  await mkdir(dataDir, { recursive: true });
  const target = cachePath(dataDir);
  const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temp, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
  await rename(temp, target);
}

export async function refreshCraftPriceSnapshot({ dataDir, league, fetchRemote = smartFetch, now = Date.now(), force = false } = {}) {
  if (typeof dataDir !== 'string' || !dataDir) throw new Error('缺少制作价格缓存目录。');
  const cacheKey = cachePath(dataDir);
  if (pendingRefreshes.has(cacheKey)) return pendingRefreshes.get(cacheKey);
  const task = (async () => {
    const previous = await readCraftPriceSnapshot({ dataDir });
    const checkedAt = new Date(now).toISOString();
    const sourceHour = Math.floor(now / 1000 / HOUR_SECONDS) * HOUR_SECONDS - HOUR_SECONDS;
    if (!force && ['ready', 'no_trades'].includes(previous.status)
      && previous.sourceHour === sourceHour && previous.league === league) {
      const snapshot = { ...previous, checkedAt, lastCheck: { status: 'ok', at: checkedAt, skipped: true } };
      await writeSnapshot(dataDir, snapshot);
      return snapshot;
    }
    try {
      const url = `https://web.poecdn.com/api/currency-exchange/poe2/${sourceHour}`;
      const response = await fetchRemote(url, { timeoutMs: 12000, retries: 1, headers: { Accept: 'application/json' } });
      if (!response?.ok) throw new Error(`GGG 货币交易接口返回 HTTP ${response?.status ?? '错误'}。`);
      const payload = JSON.parse(response.body.toString('utf8'));
      const snapshot = parseCraftCurrencyExchange(payload, { league, sourceHour });
      if (snapshot.status === 'league_missing') {
        const found = [...new Set((payload.markets ?? []).map(row => row?.league).filter(Boolean))];
        throw new Error(`GGG 小时数据没有赛季「${league}」。可用赛季：${found.slice(0, 8).join('、') || '无'}。`);
      }
      snapshot.checkedAt = checkedAt;
      snapshot.lastCheck = { status: 'ok', at: checkedAt, skipped: false };
      await writeSnapshot(dataDir, snapshot);
      return snapshot;
    } catch (error) {
      const message = String(error?.message || '获取成交数据失败。').slice(0, 500);
      const snapshot = {
        ...previous,
        schema: 1,
        source: 'GGG PoE2 货币交易所 · 最近已结束小时直接成交量',
        checkedAt,
        status: previous.status === 'ready' ? 'stale' : 'error',
        lastCheck: { status: 'error', at: checkedAt, message },
      };
      await writeSnapshot(dataDir, snapshot);
      return snapshot;
    }
  })().finally(() => pendingRefreshes.delete(cacheKey));
  pendingRefreshes.set(cacheKey, task);
  return task;
}

export function latestCompletedExchangeHour(now = Date.now()) {
  return Math.floor(now / 1000 / HOUR_SECONDS) * HOUR_SECONDS - HOUR_SECONDS;
}

