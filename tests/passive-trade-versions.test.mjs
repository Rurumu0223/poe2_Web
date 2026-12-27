import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import test from 'node:test';
import { buildAnalysisBundle, hydrateSnapshotTradeIds, normalizeBuildSnapshot } from '../analysis-snapshot.mjs';
import { auditL10nFiles, auditOfficialTradeStats, decodeDataFile } from '../data-audit.mjs';
import { TRADE_LINKS_FILE, TRADE_MAPPING_FILE } from '../l10n-store.mjs';
import { readAuditFiles } from '../scripts/audit-data.mjs';
import { getVerifiedFourDomainLinks } from '../trade-affix-links.mjs';
import { buildTradeDraftFromPassive, compileTradeLink, getSnapshotHydrationContext } from '../trade-search.mjs';

const baseRoot = fileURLToPath(new URL('..', import.meta.url));
const ctx = { baseRoot, dataDir: join(baseRoot, 'tests', 'isolated-data') };
const files = await readAuditFiles(join(baseRoot, 'l10n'));
const treeBytesByVersion = Object.fromEntries(['0_5', '1_0'].map(v => [v, readFileSync(join(baseRoot, 'assets', 'tree', v, 'data.json.gz'))]));
const draft = (node, mode = 'anoint') => buildTradeDraftFromPassive(node, { mode, ctx, league: 'Standard' });
const filter = node => compileTradeLink(draft(node), ctx).queryPayload.query.stats[0].filters[0];
const snapshot = (version, name) => normalizeBuildSnapshot({
  summary: { build: { treeVersion: version } },
  tree: { allocatedNodes: [44765], nodes: [{ id: 44765, name, notable: true }] },
});
const option = 'enchant.stat_2954116742|44765';

test('new allocation IDs are keyed by tree, English identity and trade domain', () => {
  for (const [id, name, domains] of [
    [52880, 'Vampiric Transfusion', ['explicit', 'crafted']],
    [6681, 'Ancestral Blockade', ['explicit', 'crafted']],
    [47490, 'For Honour', ['explicit', 'crafted']],
    [44424, 'For Battle', ['explicit', 'crafted', 'fractured']],
    [32979, 'Blademaster', ['explicit', 'crafted']],
    [7128, 'Dangerous Blossom', ['fractured']],
    [13693, 'Rhythm of Ice', ['fractured']],
  ]) {
    for (const domain of domains) {
      const spec = draft({ treeVersion: '1_0', id, name }, domain === 'explicit' ? 'megalomaniac' : domain);
      const compiled = compileTradeLink(spec, ctx);
      assert.deepEqual(compiled.queryPayload.query.stats[0].filters, [{ id: domain + '.stat_2954116742|' + id }]);
    }
  }
});

test('the same ID on two trees cannot leak an option or count as a common passive', () => {
  const bundle = buildAnalysisBundle({ current: snapshot('1_0', 'Momentum'), reference: snapshot('0_5', 'Distracting Presence') });
  const context = getSnapshotHydrationContext(ctx);
  hydrateSnapshotTradeIds(bundle, context);
  const current = bundle.current.passiveTree.allocatedNodes[0];
  const reference = bundle.reference.passiveTree.allocatedNodes[0];
  assert.notEqual(bundle.current.meta.snapshotId, bundle.reference.meta.snapshotId);
  assert.equal(bundle.diff.passiveTree.sharedCount, 0);
  assert.equal(bundle.diff.passiveTree.sameTree, false);
  assert.ok(current.tradeOptionIds.includes(option));
  assert.equal(reference.tradeOptionIds, null);
  assert.deepEqual(filter(current), { id: option });
  assert.throws(() => draft(reference), /没有已核验/);
  assert.throws(() => draft({ ...current, overrideRenamed: true }), /改写/);
  assert.throws(() => draft({ ...current, name: 'Distracting Presence', names: {} }), /不一致/);
  assert.deepEqual(filter({ treeVersion: '0_5', id: 63579, name: 'Momentum' }), { id: option });
  assert.equal(draft(current, 'megalomaniac').stats[0].statId, 'explicit.stat_2954116742|44765');
  assert.equal(draft(current, 'fractured').stats[0].statId, 'fractured.stat_2954116742|44765');
  const keystone = { treeVersion: '1_0', id: 32349, name: "Giant's Blood" };
  assert.equal(draft(keystone, 'from_nothing').stats[0].statId, 'explicit.stat_2422708892|32349');
  assert.equal(draft(keystone, 'keystone_item').stats[0].statId, 'explicit.stat_3831171903|2');
  bundle.current.passiveTree.version = '9_9';
  context.passiveLinksByNodeId = context.passiveLinksByTreeVersion['1_0'];
  hydrateSnapshotTradeIds(bundle, context);
  assert.equal(current.tradeOptionIds, null);
  assert.deepEqual(getVerifiedFourDomainLinks({ ...ctx, treeVersion: '9_9' }).passives, {});
});

test('new-tree fingerprints, completeness, and official-only 1.0 IDs are audited independently', () => {
  const links = decodeDataFile(TRADE_LINKS_FILE, files.get(TRADE_LINKS_FILE));
  const entry = links.passiveTrees['1_0'].passives[143];
  const id = entry.tradeOptionIds[0];
  const market = decodeDataFile(TRADE_MAPPING_FILE, files.get(TRADE_MAPPING_FILE));
  const official = new Map(market.stats.map(row => [row.id, { domain: row.d, text: row.en }]));
  official.delete(id);
  assert.ok(auditOfficialTradeStats(files, official).errors.some(e => e.location === id));
  const swapped = { ...treeBytesByVersion, '1_0': treeBytesByVersion['0_5'] };
  assert.ok(auditL10nFiles(files, { treeBytesByVersion: swapped }).errors.some(e => e.code === 'tree-source' && e.location.endsWith('1_0')));
  const candidate = new Map(files);
  delete links.passiveTrees['1_0'].passives[143];
  candidate.set(TRADE_LINKS_FILE, gzipSync(JSON.stringify(links)));
  assert.ok(auditL10nFiles(candidate, { treeBytesByVersion }).errors.some(e => e.code === 'passive-association' && e.location.endsWith('1_0/143')));
});
