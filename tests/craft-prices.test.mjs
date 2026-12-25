import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  craftPriceMetadata,
  latestCompletedExchangeHour,
  parseCraftCurrencyExchange,
  readCraftPriceSnapshot,
  refreshCraftPriceSnapshot,
} from '../craft-prices.mjs';

const divine = 'Metadata/Items/Currency/CurrencyModValues';
const exalt = 'Metadata/Items/Currency/CurrencyAddModToRare';
const chaos = 'Metadata/Items/Currency/CurrencyRerollRare';

function market(league, material, materialVolume, divineVolume) {
  return {
    league,
    market_pair: [material, divine],
    volume_traded: { [material]: materialVolume, [divine]: divineVolume },
  };
}

function payload(sourceHour) {
  return {
    next_change_id: sourceHour + 3600,
    markets: [
      market('Early Access', exalt, 10, 2),
      market('Early Access', exalt, 30, 6),
      market('Early Access', chaos, 0, 0),
      market('Conquerors of Wraeclast', chaos, 1, 9),
      { league: 'Early Access', market_pair: [chaos, exalt], volume_traded: { [chaos]: 100, [exalt]: 200 } },
    ],
  };
}

test('currency metadata map covers every crafting material, omen and primary action', async () => {
  const { relations } = await import('../craft-effects.mjs');
  const evidence = JSON.parse(await readFile(new URL('../scripts/craft-evidence.json', import.meta.url), 'utf8'));
  const ids = [...relations.primary.map(row => row.id), ...relations.auxiliary.map(row => row.id), ...Object.keys(evidence.materials)];
  const missing = [...new Set(ids)].filter(id => id !== 'Reveal_Desecrated' && !craftPriceMetadata[id]);
  assert.deepEqual(missing, []);
  assert.equal(craftPriceMetadata.Divine_Orb, divine);
});

test('parses direct same-league Divine trade volume as a volume-weighted unit ratio', () => {
  const sourceHour = Math.floor(1_800_000_000 / 3600) * 3600;
  const result = parseCraftCurrencyExchange(payload(sourceHour), { league: 'Early Access', sourceHour });
  assert.equal(result.status, 'ready');
  assert.equal(result.prices.Exalted_Orb.volume, 40);
  assert.equal(result.prices.Exalted_Orb.divineVolume, 8);
  assert.equal(result.prices.Exalted_Orb.divinePerUnit, 0.2);
  assert.equal(result.prices.Exalted_Orb.unitsPerDivine, 5);
  assert.equal(result.prices.Divine_Orb.divinePerUnit, 1);
  assert.equal(result.prices.Divine_Orb.numeraire, true);
  assert.equal(result.prices.Chaos_Orb, undefined, 'zero-volume and other-league rows are excluded');
  assert.equal(result.nextChangeId, sourceHour + 3600);
});

test('rejects incomplete hours and labels a league with no matching market rows', () => {
  const sourceHour = Math.floor(1_800_000_000 / 3600) * 3600;
  assert.throws(() => parseCraftCurrencyExchange({ ...payload(sourceHour), next_change_id: sourceHour + 7200 }, {
    league: 'Early Access', sourceHour,
  }), /完整/);
  const result = parseCraftCurrencyExchange(payload(sourceHour), { league: 'missing league', sourceHour });
  assert.equal(result.status, 'league_missing');
  assert.equal(result.pricedCount, 1, 'the Divine Orb numeraire remains available as a fixed identity rate');
});

test('refresh persists the latest completed hour and skips a repeated cached hour', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'poe2-craft-prices-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const sourceHour = Math.floor(1_800_000_000 / 3600) * 3600;
  const now = (sourceHour + 3600 + 300) * 1000;
  let requests = 0;
  const fetchRemote = async url => {
    requests++;
    assert.equal(url, `https://web.poecdn.com/api/currency-exchange/poe2/${sourceHour}`);
    return { ok: true, body: Buffer.from(JSON.stringify(payload(sourceHour))) };
  };
  const first = await refreshCraftPriceSnapshot({ dataDir, league: 'Early Access', now, force: true, fetchRemote });
  assert.equal(first.status, 'ready');
  assert.equal(first.sourceHour, latestCompletedExchangeHour(now));
  assert.ok(first.checkedAt);
  const second = await refreshCraftPriceSnapshot({ dataDir, league: 'Early Access', now: now + 60_000, fetchRemote });
  assert.equal(requests, 1);
  assert.equal(second.lastCheck.skipped, true);
  assert.equal((await readCraftPriceSnapshot({ dataDir })).prices.Exalted_Orb.divinePerUnit, 0.2);
});

test('manual refresh failure preserves the previous quote with an explicit stale marker', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'poe2-craft-prices-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const sourceHour = Math.floor(1_800_000_000 / 3600) * 3600;
  const now = (sourceHour + 3600 + 300) * 1000;
  await refreshCraftPriceSnapshot({ dataDir, league: 'Early Access', now, force: true,
    fetchRemote: async () => ({ ok: true, body: Buffer.from(JSON.stringify(payload(sourceHour))) }) });
  const stale = await refreshCraftPriceSnapshot({ dataDir, league: 'Early Access', now: now + 3600_000, force: true,
    fetchRemote: async () => { throw new Error('offline test'); } });
  assert.equal(stale.status, 'stale');
  assert.equal(stale.prices.Exalted_Orb.divinePerUnit, 0.2);
  assert.equal(stale.lastCheck.status, 'error');
  assert.match(stale.lastCheck.message, /offline test/);
});
