import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { ANALYSIS_RESULT_JSON_SCHEMA, RESULT_SCHEMA_VERSION, validateAnalysisResult } from '../agents/protocol.mjs';
import { buildAnalysisBundle, hydrateSnapshotTradeIds, normalizeBuildSnapshot } from '../analysis-snapshot.mjs';
import { enrichItemAffixes } from '../mod-affixes.mjs';
import { compileTradeLink, getSnapshotHydrationContext } from '../trade-search.mjs';

const baseRoot = fileURLToPath(new URL('..', import.meta.url));
const dataDir = join(baseRoot, 'tests', 'isolated-data');
const ctx = { baseRoot, dataDir };

function collectMjsFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectMjsFiles(full));
    else if (entry.name.endsWith('.mjs')) out.push(full);
  }
  return out;
}

test('agents/ protocol & adapters remain strictly decoupled from PoE2 business modules', () => {
  const forbidden = /\b(?:server|mod-affixes|trade-search|trade-wishlist|trade-rules|trade-affix-links|analysis-snapshot|analysis-workspace|tree|l10n|stat-sources|skill-sources)\.mjs\b/;
  const agentFiles = collectMjsFiles(join(baseRoot, 'agents'));
  assert.ok(agentFiles.length >= 4);
  for (const file of agentFiles) {
    const src = readFileSync(file, 'utf8');
    assert.equal(forbidden.test(src), false, `Decoupling violation in ${file}`);
  }
});

test('snapshot Data layer and hydrateSnapshotTradeIds cover all 4 domains (gear, jewel, gem, passive) and diff', () => {
  const ringRaw = { id: 101, type: 'Ring', rarity: 'RARE', baseName: 'Iron Ring', raw: 'Item Level: 82\nImplicits: 0\n+40% to Fire Resistance' };
  const enrichedRing = { ...ringRaw, ...enrichItemAffixes({ rootDir: baseRoot, dataDir }, ringRaw) };
  const ringRefRaw = { id: 201, type: 'Ring', rarity: 'RARE', baseName: 'Iron Ring', raw: 'Item Level: 82\nImplicits: 0\n+25% to Fire Resistance' };
  const enrichedRefRing = { ...ringRefRaw, ...enrichItemAffixes({ rootDir: baseRoot, dataDir }, ringRefRaw) };

  const makeBuild = (ringItem) => ({
    slot: 'guide',
    summary: { build: { level: 95, className: 'Witch', ascendClassName: 'Stormweaver' }, coreStats: { Life: 1500, EnergyShield: 8000 } },
    equipment: {
      slots: [{ name: 'Ring 1', label: 'Ring 1', selItemId: ringItem.id, shown: true }],
      items: [ringItem],
    },
    skills: {
      groups: [{
        index: 1,
        isMain: true,
        displayLabel: 'Frost Bomb',
        gems: [
          { gemId: 'GemFrostBomb', skillId: 'FrostBomb', name: 'Frost Bomb', support: false, level: 20, quality: 20 },
          { gemId: 'ItemGrantedSkill', skillId: 'Granted', name: 'Blink', support: false, fromItem: true, level: 1, quality: 0 },
        ],
      }],
    },
    tree: {
      allocatedNodes: [12345, 54321],
      keystones: ['Chaos Inoculation'],
      nodes: [
        { id: 12345, name: 'Chaos Inoculation', notable: true, stats: ['Maximum Life becomes 1'] },
        { id: 54321, name: 'Jewel Socket', notable: true, stats: [] },
      ],
    },
  });

  const current = normalizeBuildSnapshot(makeBuild(enrichedRing), { role: 'current', l10nPatch: '1.0.0' });
  const reference = normalizeBuildSnapshot(makeBuild(enrichedRefRing), { role: 'reference', l10nPatch: '1.0.0' });
  // Before hydration, snapshot Data layer keeps placeholders null without importing trade-search
  assert.equal(current.equipment.items[0].affixes.suffixes[0].tradeStatIds, null);
  assert.equal(current.skills.groups[0].gems[0].tradeable, true);
  assert.equal(current.skills.groups[0].gems[0].tradeCategory, 'gem.activegem');
  assert.equal(current.skills.groups[0].gems[1].tradeable, false);
  assert.equal(current.skills.groups[0].gems[1].tradeCategory, null);
  assert.equal(current.passiveTree.allocatedNodes[0].isKeystone, true);
  assert.equal(current.passiveTree.allocatedNodes[0].tradeOptionIds, null);
  assert.equal('tradeStatIds' in current.passiveTree.allocatedNodes[0], false);
  assert.equal(current.passiveTree.allocatedNodes[1].isJewelSocket, true);

  const bundle = buildAnalysisBundle({ current, reference, goal: '对比火抗与宝石' });
  const hydration = getSnapshotHydrationContext(ctx);
  // Inject a mock passive link to verify the passive hydration path as well
  hydration.passiveLinksByNodeId = new Map([[12345, { poe2dbId: 'Chaos_Inoculation', poe2dbSlug: 'Chaos_Inoculation', tradeOptionIds: [99001] }]]);
  hydrateSnapshotTradeIds(bundle, hydration);

  assert.deepEqual(bundle.current.equipment.items[0].affixes.suffixes[0].tradeStatIds, ['explicit.stat_3372524247']);
  assert.deepEqual(bundle.diff.equipment[0].current.tieredAffixes[0].tradeStatIds, ['explicit.stat_3372524247']);
  assert.equal(bundle.current.skills.groups[0].gems[0].poe2dbSlug, 'Frost_Bomb');
  assert.equal(bundle.current.passiveTree.allocatedNodes[0].poe2dbId, 'Chaos_Inoculation');
  assert.deepEqual(bundle.current.passiveTree.allocatedNodes[0].tradeOptionIds, [99001]);
  assert.ok(bundle.current.meta.dataVersions.rulesVersion);
  assert.ok(bundle.current.meta.dataVersions.mappingVersion);
  assert.ok(bundle.current.meta.dataVersions.mappingFingerprint);
});

test('poe2-analysis-result/1.0 accepts v1.1 four-domain ID anchors and tradeSpecs while rejecting unknown fields', () => {
  const anchorProps = ANALYSIS_RESULT_JSON_SCHEMA.properties.items.items.properties.anchors.items.properties;
  for (const key of ['poe2dbId', 'affixLinkKey', 'tradeStatId', 'tradeOptionId']) {
    assert.ok(anchorProps[key], `Missing anchor schema property ${key}`);
  }

  const validResult = {
    schemaVersion: RESULT_SCHEMA_VERSION,
    taskId: 'task_test_001',
    summary: '建议提升戒指火抗并更换 20 级 5 孔寒霜爆。',
    items: [
      {
        id: 'find_1',
        category: 'equipment',
        priority: 'high',
        title: '补齐戒指火焰抗性',
        explanation: '当前戒指火抗低于目标。',
        anchors: [
          { kind: 'affix', side: 'current', slotKey: 'Ring 1', poe2dbId: 'Iron_Ring', affixLinkKey: 'deadbeef', tradeStatId: 'explicit.stat_3372524247' },
          { kind: 'passive_node', side: 'current', nodeId: 12345, poe2dbId: 'Chaos_Inoculation', tradeOptionId: 99001 },
        ],
        tradeSpecs: [
          {
            schemaVersion: 'poe2-trade-filter/1.0',
            label: '高火抗戒指',
            realm: 'intl',
            league: 'Standard',
            category: 'accessory.ring',
            statGroupType: 'weight2',
            weightMin: 40,
            sort: 'weight_desc',
            currency: '',
            priceMax: 50,
            stats: [{ rowId: 'r1', statId: 'explicit.stat_3372524247', enabled: true, weight: 1 }],
          },
          {
            schemaVersion: 'poe2-trade-filter/1.0',
            label: '5孔20级寒霜爆',
            realm: 'intl',
            league: 'Standard',
            category: 'gem.activegem',
            isGem: true,
            gemName: 'Frost Bomb',
            gemLevelMin: 20,
            gemSocketsMin: 5,
            currency: '',
            stats: [],
          },
        ],
      },
    ],
  };

  const check = validateAnalysisResult(validResult, 'task_test_001');
  assert.equal(check.valid, true, JSON.stringify(check.errors));

  // Verify every tradeSpec inside result.tradeSpecs compiles directly through compileTradeLink!
  for (const spec of validResult.items[0].tradeSpecs) {
    const compiled = compileTradeLink(spec, ctx);
    assert.equal(compiled.ready, true, JSON.stringify(compiled.unresolvedFilters));
    assert.ok(compiled.tradeUrl);
  }

  // Strict whitelist check must still reject bogus fields on items or anchors
  const badAnchor = structuredClone(validResult);
  badAnchor.items[0].anchors[0].rogueField = 'nope';
  assert.equal(validateAnalysisResult(badAnchor, 'task_test_001').valid, false);

  const badItem = structuredClone(validResult);
  badItem.items[0].unknownTopKey = 123;
  assert.equal(validateAnalysisResult(badItem, 'task_test_001').valid, false);
});
