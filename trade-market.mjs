import { smartFetch } from './net-fetch.mjs';
import { compileTradeLink, getTradeMeta, listTradeUniques } from './trade-search.mjs';

// Public POE2 Scout catalogue. Only the league leaves the local service.
// The quote is for the named unique and base, never for a specific set of rolls.
const catalogueUrl = 'https://api.poe2scout.com/poe2/Leagues/';
const normalize = text => String(text ?? '').normalize('NFC').trim().replace(/[’‘]/g, "'").toLowerCase();
const positive = n => typeof n === 'number' && Number.isFinite(n) && n > 0;
const matchKey = (name, base) => JSON.stringify([normalize(name), normalize(base)]);

function readCatalogue(body) {
  const rows = JSON.parse(body.toString('utf8'));
  if (!Array.isArray(rows)) throw new Error('Invalid catalogue');
  const currency = id => rows.find(row => row?.CategoryApiId === 'currency' && row.ApiId === id)?.CurrentPrice;
  if (currency('exalted') !== 1) throw new Error('Unexpected quote currency');
  const divine = currency('divine');
  const prices = new Map();
  for (const row of rows) {
    if (!row?.Name || !row.Type || !['accessory', 'armour', 'weapon', 'flask', 'jewel'].includes(row.CategoryApiId)) continue;
    const key = matchKey(row.Name, row.Type);
    prices.set(key, prices.has(key) || !positive(row.CurrentPrice) ? null : row.CurrentPrice);
  }
  if (!prices.size) throw new Error('Missing equipment');
  return { prices, divine: positive(divine) ? divine : null };
}

export function createTradeMarket({ fetchRemote = smartFetch, now = Date.now } = {}) {
  const cache = new Map();
  const inflight = new Map();
  async function catalogue(league) {
    const previous = cache.get(league);
    if (previous?.expires > now()) return previous;
    if (inflight.has(league)) return inflight.get(league);
    const task = (async () => {
      try {
        const res = await fetchRemote(catalogueUrl + encodeURIComponent(league) + '/Items', {
          timeoutMs: 12000, retries: 0, headers: { Accept: 'application/json' },
        });
        if (!res.ok) throw new Error('Market unavailable');
        return { ...readCatalogue(res.body), fetchedAt: now(), expires: now() + 5 * 60_000 };
      } catch {
        // Never present an expired quote as a successful result during an outage.
        return { expires: now() + 60_000 };
      }
    })();
    inflight.set(league, task);
    try {
      const result = await task;
      cache.set(league, result);
      if (cache.size > 8) cache.delete(cache.keys().next().value);
      return result;
    } finally {
      inflight.delete(league);
    }
  }

  return async function quote(spec, ctx) {
    const compiled = compileTradeLink(spec, ctx);
    const { realm, league, appliedSummary: summary } = compiled;
    const scope = { realm, league };
    if (!summary.isUnique || summary.isGem) return { ...scope, status: 'listings-only' };
    if (realm !== 'intl') return { ...scope, status: 'unsupported-realm' };
    const meta = await getTradeMeta(ctx);
    if (!meta.realms.intl.leagues.some(row => row.id === league)) return { ...scope, status: 'unsupported-league' };
    const base = summary.baseType || spec.baseName;
    const matches = listTradeUniques(ctx).filter(item => normalize(item.name) === normalize(summary.uniqueName)
      && (!base || normalize(item.baseName) === normalize(base)));
    if (matches.length !== 1) return { ...scope, status: 'unmatched' };
    const { name, baseName } = matches[0];
    const data = await catalogue(league);
    if (!data.prices) return { ...scope, status: 'unavailable' };
    const price = data.prices.get(matchKey(name, baseName));
    if (!positive(price)) return { ...scope, status: 'unmatched' };
    return { ...scope, status: 'ok', source: 'POE2 Scout', scope: 'unique-base', name, baseName,
      fetchedAt: data.fetchedAt, price, currency: 'exalted', divineRate: data.divine };
  };
}
