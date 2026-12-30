import { signTestRelease, testReleasePublicKey } from './fixtures/release-signing.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { ANALYSIS_RESULT_JSON_SCHEMA, RESULT_SCHEMA_VERSION, validateAnalysisResult } from '../agents/protocol.mjs';
import { buildAnalysisBundle, hydrateSnapshotTradeIds, normalizeBuildSnapshot } from '../analysis-snapshot.mjs';
import { collectTreeNodes, passiveBenefitRows } from '../dist/passive-data.js';
import { translateRuneName } from '../l10n.mjs';
import { enrichItemAffixes } from '../mod-affixes.mjs';
import { activateL10nFiles, L10N_FILES, TRADE_LINKS_FILE } from '../l10n-store.mjs';
import { buildTradeDraftFromGem, buildTradeDraftFromPassive, compileTradeBatch, compileTradeLink, getSnapshotHydrationContext, searchTradeGems } from '../trade-search.mjs';
import { importTradeWishlistBatch, refreshTradeWishlistAll } from '../trade-wishlist.mjs';
import { buildTradeAffixLinks, getVerifiedFourDomainLinks, getVerifiedTradeAffixLinks, inspectTradeEngine, readTradeAffixInputs } from '../trade-affix-links.mjs';
import { getTradeDataStatus, startUpdateJob } from '../updater.mjs';
import { getSkillSources } from '../skill-sources.mjs';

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

test('node-granted skills keep their origin across PoB aliases, snapshot hydration and trade', async () => {
  const gems = getVerifiedFourDomainLinks(ctx).gems;
  const grants = Object.entries(gems).filter(([, row]) => row.gameId?.includes('SkillGemAscendancy'));
  assert.ok(grants.length >= 58);
  for (const [gemId, meta] of grants) {
    assert.throws(() => buildTradeDraftFromGem({ gemId, name: meta.name }, { ctx }), /不可在市集交易/);
  }
  for (const [id, name] of [['SkillGemTimeFreeze', 'Time Freeze'], ['SkillGemQueensProcessionReservation', "Queen's Procession"]]) {
    const gemId = 'Metadata/Items/Gems/' + id;
    const skills = await getSkillSources(dataDir, 'guide', { groups: [{ index: 1, source: true, gems: [
      { gemId, name }, { gemId: 'Metadata/Items/Gems/SkillGemCooldownRecoverySupportTwo', name: 'Cooldown Recovery II', support: true },
    ] }] }, async () => ({ items: [] }), { rootDir: baseRoot, dataDir });
    const [main, support] = skills.groups[0].gems;
    assert.equal(main.fromNode, true);
    assert.equal(main.fromItem, false);
    assert.equal(support.fromNode, undefined);
    const snap = normalizeBuildSnapshot({ summary: { build: {} }, skills }, { role: 'current' });
    const [primary, linked] = snap.skills.groups[0].gems;
    assert.equal(linked.tradeable, true);
    Object.assign(primary, { fromNode: false, fromItem: true, tradeable: true });
    hydrateSnapshotTradeIds(snap, getSnapshotHydrationContext(ctx));
    assert.equal(primary.fromNode, true);
    assert.equal(primary.fromItem, false);
    assert.equal(primary.tradeable, false);
    assert.equal(primary.tradeCategory, null);
    assert.ok(!searchTradeGems(ctx, { query: name }).items.some(gem => gem.name === name));
    assert.equal(compileTradeLink({ category: 'gem.activegem', gemName: name, isGem: true, stats: [] }, ctx).ready, false);
  }
});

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
  const conditionalResult = structuredClone(validResult);
  conditionalResult.items[0].tradeSpecs[0].statGroupType = 'if';
  conditionalResult.items[0].tradeSpecs[0].stats[0].groupRole = 'if';
  assert.equal(validateAnalysisResult(conditionalResult, 'task_test_001').valid, true);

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

test('Step 2 four-domain verified links cover real gems, real passives, fixed-option Trade2 drafts, and real snapshot hydration', () => {
  const verified = getVerifiedFourDomainLinks(ctx);
  assert.ok(verified, 'Expected verified trade-affix-links.json.gz');
  assert.ok(verified.gems && Object.keys(verified.gems).length >= 900, 'Expected >= 900 verified PoB2 gem links');
  assert.ok(verified.passives && Object.keys(verified.passives).length >= 1200, 'Expected >= 1200 verified tree passive links');

  // 1. Real gem linkage by PoB2 gemId (active + meta + accented lineage support)
  const iceNova = verified.gems['Metadata/Items/Gems/SkillGemIceNova'];
  assert.ok(iceNova);
  assert.equal(iceNova.poe2dbSlug, 'Ice_Nova');
  assert.equal(iceNova.tradeCategory, 'gem.activegem');

  const gemDraft = buildTradeDraftFromGem({ gemId: 'Metadata/Items/Gems/SkillGemIceNova', name: 'Ice Nova', level: 20, quality: 20 }, { ctx, league: 'Standard' });
  assert.equal(gemDraft.category, 'gem.activegem');
  assert.equal(gemDraft.source.slug, 'Ice_Nova');

  const lineage = verified.gems['Metadata/Items/Gems/SkillGemOisinsOathSupport'];
  assert.ok(lineage?.poe2dbSlug, 'Expected accented Lineage Support Oisin\'s Oath to link to PoE2DB');
  assert.equal(lineage.tradeCategory, 'gem.supportgem');

  // 2. Real passive linkage by official tree nodeId (Anoint Notable + From Nothing Keystone)
  const throatseeker = verified.passives['56265'];
  assert.ok(throatseeker);
  assert.equal(throatseeker.name, 'Throatseeker');
  assert.equal(throatseeker.poe2dbSlug, 'Throatseeker');
  assert.ok(throatseeker.tradeOptionIds.includes('enchant.stat_2954116742|56265'));
  assert.ok(throatseeker.tradeOptionIds.includes('explicit.stat_2954116742|56265'));

  const anointDraft = buildTradeDraftFromPassive({ id: 56265, name: 'Throatseeker' }, { mode: 'anoint', ctx, league: 'Standard' });
  assert.equal(anointDraft.category, 'accessory.amulet');
  assert.equal(anointDraft.stats[0].statId, 'enchant.stat_2954116742|56265');
  assert.equal(anointDraft.stats[0].isFixedOption, true);
  const anointCompiled = compileTradeLink(anointDraft, ctx);
  assert.equal(anointCompiled.ready, true, JSON.stringify(anointCompiled.unresolvedFilters));
  assert.deepEqual(anointCompiled.queryPayload.query.stats[0].filters, [{ id: 'enchant.stat_2954116742|56265' }]);
  assert.equal(anointCompiled.appliedSummary.stats[0].isFixedOption, true);

  const giantsBlood = verified.passives['32349'];
  assert.ok(giantsBlood);
  assert.equal(giantsBlood.poe2dbSlug, 'Giants_Blood');
  assert.ok(giantsBlood.tradeOptionIds.includes('explicit.stat_2422708892|32349'));

  const fnDraft = buildTradeDraftFromPassive({ id: 32349, name: "Giant's Blood" }, { mode: 'auto', ctx, league: 'Standard' });
  assert.equal(fnDraft.isUnique, true);
  assert.equal(fnDraft.uniqueName, 'From Nothing');
  const fnCompiled = compileTradeLink(fnDraft, ctx);
  assert.equal(fnCompiled.ready, true);
  assert.deepEqual(fnCompiled.queryPayload.query.stats[0].filters, [{ id: 'explicit.stat_2422708892|32349' }]);

  // 3. Real non-mocked snapshot hydration across all 4 domains
  const realHydration = getSnapshotHydrationContext(ctx);
  assert.ok(realHydration.gemsById?.size >= 900);
  assert.ok(realHydration.passiveLinksByNodeId?.size >= 1200);
  const snap = normalizeBuildSnapshot({
    slot: 'guide',
    summary: { build: { level: 95, className: 'Witch' } },
    equipment: { slots: [], items: [] },
    skills: {
      groups: [{
        index: 1,
        isMain: true,
        displayLabel: 'Wave of Frost',
        gems: [
          { gemId: 'Metadata/Items/Gems/SkillGemIceNova', skillId: 'IceNova', name: 'Ice Nova', support: false, level: 20, quality: 20 },
          { gemId: 'Metadata/Items/Gems/SkillGemOisinsOathSupport', skillId: 'OisinsOath', name: "Oisin's Oath", support: true, level: 1, quality: 0 },
        ],
      }],
    },
    tree: {
      allocatedNodes: [32349, 56265],
      keystones: ["Giant's Blood"],
      nodes: [
        { id: 32349, name: "Giant's Blood", notable: true, isKeystone: true, stats: [] },
        { id: 56265, name: 'Throatseeker', notable: true, stats: [] },
      ],
    },
  }, { role: 'current', l10nPatch: '1.0.0' });

  hydrateSnapshotTradeIds(snap, realHydration);
  assert.equal(snap.skills.groups[0].gems[0].poe2dbSlug, 'Ice_Nova');
  assert.equal(snap.skills.groups[0].gems[0].tradeCategory, 'gem.activegem');
  assert.ok(snap.skills.groups[0].gems[1].poe2dbSlug);
  assert.equal(snap.skills.groups[0].gems[1].tradeCategory, 'gem.supportgem');
  const gbNode = snap.passiveTree.allocatedNodes.find(n => n.id === 32349);
  const tsNode = snap.passiveTree.allocatedNodes.find(n => n.id === 56265);
  assert.equal(gbNode.poe2dbSlug, 'Giants_Blood');
  assert.ok(gbNode.dbUrls.tw.includes('/tw/Giants_Blood'));
  assert.ok(gbNode.tradeOptionIds.includes('explicit.stat_2422708892|32349'));
  assert.equal('tradeStatIds' in gbNode, false);
  assert.equal(tsNode.poe2dbSlug, 'Throatseeker');
  assert.ok(tsNode.tradeOptionIds.includes('enchant.stat_2954116742|56265'));
  assert.equal(snap.passiveTree.notables.find(n => n.id === 56265).poe2dbId, 'Throatseeker');
});

test('Codex review regressions: fractured domain safety, granted skills, re-hydration cleanup, and strict tradeSpecs validation', async t => {
  // 1. [P1] Fractured affix sharing normal-pool affixLinkKey must NOT be hydrated with explicit stat ID
  const ringRaw = { id: 101, type: 'Ring', rarity: 'RARE', baseName: 'Iron Ring', raw: 'Item Level: 82\nImplicits: 0\n+40% to Fire Resistance' };
  const enrichedRing = { ...ringRaw, ...enrichItemAffixes({ rootDir: baseRoot, dataDir }, ringRaw) };
  const normalSuffix = enrichedRing.affixData.groups.suffixes[0];
  assert.ok(normalSuffix.affixLinkKey);
  const fracturedRing = structuredClone(enrichedRing);
  fracturedRing.affixData.groups.suffixes[0].tagKeys = ['fractured'];

  const curBuild = {
    slot: 'guide',
    summary: { build: { level: 97, className: 'Witch' } },
    equipment: {
      slots: [{ name: 'Ring 1', label: 'Ring 1', selItemId: 101, shown: true }],
      items: [fracturedRing],
    },
    skills: {
      groups: [
        {
          // Item-granted skill group where PoB2 sets group.source=true & slot, NOT gem.fromItem!
          index: 1,
          source: true,
          slot: 'Weapon 1',
          displayLabel: 'Mirror of Refraction',
          gems: [
            { gemId: 'Metadata/Items/Gems/SkillGemMirrorOfRefraction', skillId: 'MirrorOfRefractionPlayer', name: 'Mirror of Refraction', support: false, level: 20, quality: 0 },
            { gemId: 'Metadata/Items/Gems/SkillGemCooldownRecoverySupportTwo', skillId: 'SupportCooldownRecoveryPlayerTwo', name: 'Cooldown Recovery II', support: true, level: 1, quality: 0 },
          ],
        },
        {
          // Default weapon attack & missing gemId skill
          index: 2,
          source: false,
          displayLabel: 'Bow Shot',
          gems: [
            { gemId: 'Metadata/Items/Gems/SkillGemPlayerDefaultBow', skillId: 'MeleeBowPlayer', name: 'Bow Shot', support: false, level: 20, quality: 0 },
            { gemId: null, skillId: 'InnateGrantedSkill', name: 'Ice Nova', support: false, level: 1, quality: 0 },
          ],
        },
      ],
    },
    tree: {
      allocatedNodes: [56265],
      nodes: [{ id: 56265, name: 'Throatseeker', notable: true, stats: [] }],
    },
  };
  const refBuild = {
    ...structuredClone(curBuild),
    equipment: {
      slots: [{ name: 'Ring 1', label: 'Ring 1', selItemId: 101, shown: true }],
      items: [enrichedRing],
    },
  };

  const bundle = buildAnalysisBundle({
    current: normalizeBuildSnapshot(curBuild, { role: 'current', l10nPatch: '1.0.0' }),
    reference: normalizeBuildSnapshot(refBuild, { role: 'reference', l10nPatch: '1.0.0' }),
  });

  // [P2 #3] Granted skills without fromItem must be non-tradeable, while socketed support in same group stays tradeable
  const grantedMain = bundle.current.skills.groups[0].gems[0];
  const socketedSup = bundle.current.skills.groups[0].gems[1];
  const defaultBow = bundle.current.skills.groups[1].gems[0];
  const missingGemId = bundle.current.skills.groups[1].gems[1];
  assert.equal(grantedMain.fromItem, true);
  assert.equal(grantedMain.tradeable, false);
  assert.equal(grantedMain.tradeCategory, null);
  assert.equal(socketedSup.tradeable, true);
  assert.equal(socketedSup.tradeCategory, 'gem.supportgem');
  assert.equal(defaultBow.tradeable, false);
  assert.equal(defaultBow.tradeCategory, null);
  assert.equal(missingGemId.tradeable, false);
  assert.equal(missingGemId.tradeCategory, null);

  const realHydration = getSnapshotHydrationContext(ctx);
  hydrateSnapshotTradeIds(bundle, realHydration);

  // [P1 #1] Fractured affix on current must remain null (never stamped explicit.stat_3372524247), while normal ref gets it!
  assert.equal(bundle.current.equipment.items[0].affixes.suffixes[0].tradeStatIds, null);
  assert.equal(bundle.diff.equipment[0].current.tieredAffixes[0].tradeStatIds, null);
  assert.deepEqual(bundle.reference.equipment.items[0].affixes.suffixes[0].tradeStatIds, ['explicit.stat_3372524247']);
  assert.deepEqual(bundle.diff.equipment[0].reference.tieredAffixes[0].tradeStatIds, ['explicit.stat_3372524247']);
  // Hydration must also NEVER flip non-tradeable granted skill's tradeCategory back on
  assert.equal(bundle.current.skills.groups[0].gems[0].tradeCategory, null);
  assert.equal(bundle.current.skills.groups[1].gems[1].tradeCategory, null);
  assert.equal(bundle.current.passiveTree.allocatedNodes[0].poe2dbId, 'Throatseeker');

  // [P2 #4] Re-hydrating with newer version and empty maps must clear stale IDs everywhere (not keep v1 IDs under v2 stamp!)
  hydrateSnapshotTradeIds(bundle, {
    affixLinks: {},
    gemsById: new Map(),
    gemsByName: new Map(),
    passiveLinksByNodeId: new Map(),
    dataVersions: { mappingVersion: 'trade2-v2-clean', rulesVersion: '2.0.0', mappingFingerprint: 'ff'.repeat(32) },
  });
  assert.equal(bundle.reference.equipment.items[0].affixes.suffixes[0].tradeStatIds, null);
  assert.equal(bundle.reference.equipment.items[0].affixes.suffixes[0].tradeParts, null);
  assert.equal(bundle.diff.equipment[0].reference.tieredAffixes[0].tradeStatIds, null);
  assert.equal(bundle.current.passiveTree.allocatedNodes[0].poe2dbId, null);
  assert.equal(bundle.current.passiveTree.allocatedNodes[0].tradeOptionIds, null);
  assert.equal(bundle.current.passiveTree.notables[0].poe2dbId, null);
  assert.equal(bundle.reference.meta.dataVersions.mappingVersion, 'trade2-v2-clean');

  // [P1 #2] Invalid tradeSpecs must be rejected by protocol validator AND never become ready:true in wishlist batch
  const baseResult = (tradeSpecs) => ({
    schemaVersion: RESULT_SCHEMA_VERSION,
    taskId: 'task_val_01',
    summary: '检查无效筛选拦截',
    items: [{
      id: 'item_1',
      category: 'equipment',
      priority: 'high',
      title: '测试项',
      explanation: '验证筛选校验',
      tradeSpecs,
    }],
  });
  for (const invalidSpec of [
    {},
    { category: 'accessory.ring', stats: [] }, // missing schemaVersion
    { schemaVersion: 'poe2-trade-filter/1.0', category: 'accessory.ring', stats: 'not-an-array' },
    { schemaVersion: 'poe2-trade-filter/1.0', category: 'accessory.ring', stats: [{ min: 10 }] }, // missing statId
    { schemaVersion: 'poe2-trade-filter/1.0', realm: 'mars', category: 'accessory.ring', stats: [] },
    { schemaVersion: 'poe2-trade-filter/1.0', isGem: true, stats: [] }, // missing gemName
    { schemaVersion: 'poe2-trade-filter/1.0', isUnique: true, stats: [] }, // missing uniqueName
    { schemaVersion: 'poe2-trade-filter/1.0', stats: [] }, // no target at all
  ]) {
    const res = validateAnalysisResult(baseResult([invalidSpec]), 'task_val_01');
    assert.equal(res.valid, false, `Expected invalid tradeSpec to be rejected: ${JSON.stringify(invalidSpec)}`);
  }

  // Even if invalid specs bypass protocol validation and hit wishlist batch directly, they must NOT become ready:true
  const tmpDir = await mkdtemp(join(tmpdir(), 'poe2-wl-invalid-'));
  t.after(() => rm(tmpDir, { recursive: true, force: true }));
  const batchRes = await importTradeWishlistBatch({ baseRoot, dataDir: tmpDir }, {
    items: [
      { schemaVersion: 'poe2-trade-filter/1.0', category: 'accessory.ring', stats: 'not-an-array' },
      { schemaVersion: 'poe2-trade-filter/1.0', category: 'nonexistent.cat', stats: [] },
      { schemaVersion: 'poe2-trade-filter/1.0', isGem: true, stats: [] },
    ],
  });
  for (const wlItem of batchRes.wishlist.items) {
    assert.equal(wlItem.compiled.ready, false, `Invalid spec must never enter wishlist as ready:true (${wlItem.label})`);
    assert.equal(wlItem.compiled.tradeUrl, null);
  }
});

test('Codex 0a9ab98 regressions: passive nodeId binding, canonical gem Trade2 name, and Gems.lua/tree staleness detection', async t => {
  // 1. [P1] Passive draft must never emit another node's Trade2 option stat
  const mismatchedKnown = buildTradeDraftFromPassive({
    id: 56265,
    name: 'Throatseeker',
    tradeOptionIds: ['enchant.stat_2954116742|44566'], // Lightning Rod (foreign node!)
  }, { mode: 'anoint', ctx, league: 'Standard' });
  assert.equal(mismatchedKnown.stats[0].statId, 'enchant.stat_2954116742|56265');

  assert.throws(() => buildTradeDraftFromPassive({
    id: 11111,
    name: 'Small Passive',
    tradeOptionIds: ['enchant.stat_2954116742|56265'],
  }, { mode: 'anoint', ctx, league: 'Standard' }), /没有已核验/);

  // 2. [P2] Gem draft must preserve canonical Official Trade2 item names (including accented names)
  const oisinAccented = buildTradeDraftFromGem({
    gemId: 'Metadata/Items/Gems/SkillGemOisinsOathSupport',
    nameSpec: "Oisín's Oath",
    name: "Oisin's Oath",
    support: true,
  }, { ctx, league: 'Standard' });
  assert.equal(oisinAccented.gemName, "Oisín's Oath");
  assert.equal(oisinAccented.category, 'gem.supportgem');

  const oisinAscii = buildTradeDraftFromGem({
    gemId: 'Metadata/Items/Gems/SkillGemOisinsOathSupport',
    nameSpec: "Oisin's Oath",
    support: true,
  }, { ctx, league: 'Standard' });
  assert.equal(oisinAscii.gemName, "Oisín's Oath");

  const morrigan = buildTradeDraftFromGem({
    gemId: 'Metadata/Items/Gems/SkillGemMorrigansInsightSupport',
    name: "Morrigan's Insight",
    support: true,
  }, { ctx, league: 'Standard' });
  assert.equal(morrigan.gemName, "Mórrigan's Insight");

  // 3. [P2] Engine Gems.lua changes must change inspectTradeEngine().sha256
  const tmpEngine = await mkdtemp(join(tmpdir(), 'poe2-eng-hash-'));
  t.after(() => rm(tmpEngine, { recursive: true, force: true }));
  const dataSub = join(tmpEngine, 'PoE2', 'Data');
  await mkdir(dataSub, { recursive: true });
  await writeFile(join(dataSub, 'ModItem.lua'), 'return {}');
  await writeFile(join(dataSub, 'Gems.lua'), 'return { ["a"] = { name = "A" } }');
  const eng1 = await inspectTradeEngine(tmpEngine);
  await writeFile(join(dataSub, 'Gems.lua'), 'return { ["a"] = { name = "A-v2" } }');
  const eng2 = await inspectTradeEngine(tmpEngine);
  assert.ok(eng1?.sha256 && eng2?.sha256);
  assert.notEqual(eng1.sha256, eng2.sha256, 'Gems.lua modification must invalidate engine sha256');

  // 4. [P2] Cached passive tree data.json.gz changes must invalidate verified link packages & report incompatible
  const tmpData = await mkdtemp(join(tmpdir(), 'poe2-tree-stale-'));
  t.after(() => rm(tmpData, { recursive: true, force: true }));
  const cachedTreeDir = join(tmpData, '.assets-cache', 'tree', '0_5');
  await mkdir(cachedTreeDir, { recursive: true });
  await writeFile(join(cachedTreeDir, 'data.json.gz'), gzipSync(Buffer.from(JSON.stringify({ data: { nodes: {} } }))));

  const staleCtx = { rootDir: baseRoot, baseRoot, dataDir: tmpData };
  const inputs = readTradeAffixInputs(staleCtx);
  assert.ok(inputs.links?.payload.sources?.tree?.sha256, 'Built-in trade-affix-links must stamp sources.tree.sha256');
  const degradedFour = getVerifiedFourDomainLinks(staleCtx);
  assert.equal(degradedFour.passivesCompatible, false, 'Changed tree data.json.gz must strip passives');
  assert.deepEqual(degradedFour.passives, {});
  assert.equal(Object.keys(degradedFour.links).length, Object.keys(inputs.links.payload.links).length, 'Gear affix links must remain available when only tree changed');
  assert.ok(Object.keys(degradedFour.gems).length > 900, 'Gem links must remain available when only tree changed');
  const degradedTrade = getVerifiedTradeAffixLinks(staleCtx, inputs.market.sha256);
  assert.equal(degradedTrade.passivesCompatible, false);
  assert.deepEqual(degradedTrade.passives, {});
  const status = await getTradeDataStatus(staleCtx, { remote: false });
  assert.equal(status.links.compatible, false);
  assert.equal(status.tree.usedByLinks, false);
});

test('Codex adc91af follow-up regressions: empty batch, refresh preserves invalid stats, bound slot tradeable, fromNode draft rejection, and null passive map cleanup', async t => {
  // 1. [P1] Empty {} and target-less filter specs in batch must fail instead of producing unconditional search URLs
  const batchEmpty = compileTradeBatch({
    items: [
      {},
      { schemaVersion: 'poe2-trade-filter/1.0', stats: [] },
    ],
  }, ctx);
  assert.equal(batchEmpty.summary.failedCount, 2);
  assert.equal(batchEmpty.summary.readyCount, 0);
  for (const r of batchEmpty.items) {
    assert.equal(r.ok, false);
    assert.equal(r.linkResult.ready, false);
    assert.equal(r.linkResult.tradeUrl ?? null, null);
  }

  // 2. [P1] Refreshing wishlist must NOT turn an invalid non-array stats entry into ready:true
  const tmpDir = await mkdtemp(join(tmpdir(), 'poe2-wl-refresh-invalid-'));
  t.after(() => rm(tmpDir, { recursive: true, force: true }));
  const wlCtx = { baseRoot, dataDir: tmpDir };
  const imported = await importTradeWishlistBatch(wlCtx, {
    items: [
      {},
      { schemaVersion: 'poe2-trade-filter/1.0', category: 'accessory.ring', stats: 'not-an-array' },
    ],
  });
  assert.equal(imported.failedCount, 1, 'Empty {} must fail batch import');
  assert.equal(imported.addedCount, 1);
  assert.equal(imported.wishlist.items[0].compiled.ready, false);
  assert.equal(imported.wishlist.items[0].spec.stats, 'not-an-array');

  const refreshed = await refreshTradeWishlistAll(wlCtx);
  assert.equal(refreshed.wishlist.items[0].compiled.ready, false, 'Refresh must keep invalid stats blocked');
  assert.equal(refreshed.wishlist.items[0].compiled.tradeUrl, null);
  assert.equal(refreshed.wishlist.items[0].spec.stats, 'not-an-array');

  // 3. [P2] Normal gem bound to Weapon 1 (group.slot set, group.source=false) MUST remain tradeable!
  const boundSnap = normalizeBuildSnapshot({
    slot: 'guide',
    summary: { build: { level: 95, className: 'Witch' } },
    equipment: { slots: [], items: [] },
    skills: {
      groups: [{
        index: 1,
        source: false,
        slot: 'Weapon 1',
        displayLabel: 'Frost Bomb',
        gems: [
          { gemId: 'Metadata/Items/Gems/SkillGemFrostBomb', skillId: 'FrostBombPlayer', name: 'Frost Bomb', support: false, level: 20, quality: 20 },
        ],
      }],
    },
    tree: {
      allocatedNodes: [56265],
      nodes: [{ id: 56265, name: 'Throatseeker', notable: true, stats: [] }],
    },
  }, { role: 'current', l10nPatch: '1.0.0' });
  const frostBomb = boundSnap.skills.groups[0].gems[0];
  assert.equal(frostBomb.fromItem, false);
  assert.equal(frostBomb.tradeable, true);
  assert.equal(frostBomb.tradeCategory, 'gem.activegem');

  // 4. [P2] buildTradeDraftFromGem must reject granted skills (fromNode/fromItem/ascendancy/default/missing gemId)
  for (const granted of [
    { name: 'Kelari, the Tainted Sands', fromNode: true },
    { name: 'Mirror of Refraction', fromItem: true },
    { name: 'Ice Nova', tradeable: false },
    { gemId: 'Metadata/Items/Gems/SkillGemAscendancySummonSandDjinn', name: 'Kelari, the Tainted Sands' },
    { gemId: 'Metadata/Items/Gems/SkillGemPlayerDefaultBow', name: 'Bow Shot' },
    { gemId: null, skillId: 'GrantedSkillPlayer', name: 'Blink' },
  ]) {
    assert.throws(() => buildTradeDraftFromGem(granted, { ctx, league: 'Standard' }), /不可在市集交易/);
  }

  // 5. [P2] Re-hydrating with passiveLinksByNodeId: null (whole passive map missing) must clear old poe2dbId & dbUrls!
  hydrateSnapshotTradeIds(boundSnap, getSnapshotHydrationContext(ctx));
  assert.equal(boundSnap.passiveTree.allocatedNodes[0].poe2dbId, 'Throatseeker');
  assert.ok(boundSnap.passiveTree.allocatedNodes[0].dbUrls?.tw);
  assert.equal(boundSnap.passiveTree.notables[0].poe2dbId, 'Throatseeker');

  hydrateSnapshotTradeIds(boundSnap, {
    affixLinks: null,
    gemsById: null,
    gemsByName: null,
    passiveLinksByNodeId: null,
    dataVersions: { mappingVersion: 'trade2-v3-no-passives', rulesVersion: '1.0.0' },
  });
  assert.equal(boundSnap.passiveTree.allocatedNodes[0].poe2dbId, null);
  assert.equal(boundSnap.passiveTree.allocatedNodes[0].poe2dbSlug, null);
  assert.equal(boundSnap.passiveTree.allocatedNodes[0].dbUrls, null);
  assert.equal(boundSnap.passiveTree.allocatedNodes[0].tradeOptionIds, null);
  assert.equal(boundSnap.passiveTree.notables[0].poe2dbId, null);
});

test('Codex final boundary regressions: renamed override sources, legacy passive cache without tree sha, stale passive draft, and inactive batch targets', async t => {
  // 1. [P1] Renamed override passive node in passiveBenefitRows must NOT inherit original node dbUrls/tradeOptionIds
  const mockTree = {
    allocatedNodes: [56265],
    overrides: {
      56265: { name: 'Conquered Notable', stats: ['+25 to Maximum Life'], names: { en: 'Conquered Notable', tw: '被征服天賦', cn: '被征服天赋' } },
    },
    nodes: [{
      id: 56265,
      name: 'Throatseeker',
      names: { en: 'Throatseeker', tw: '割喉者', cn: '割喉者' },
      stats: ['+30% to Critical Damage Bonus'],
      dbUrls: { tw: 'https://poe2db.tw/tw/Throatseeker', cn: 'https://poe2db.tw/cn/Throatseeker', en: 'https://poe2db.tw/us/Throatseeker' },
      poe2dbSlug: 'Throatseeker',
      tradeOptionIds: ['enchant.stat_2954116742|56265'],
    }],
  };
  const alloc = collectTreeNodes(mockTree, 'tw');
  const rows = passiveBenefitRows(alloc, new Map(), { lang: 'tw' });
  assert.equal(rows.length, 1);
  const srcNode = rows[0].sources[0][0].node;
  assert.equal(srcNode.isRenamedOverride, true);
  assert.equal(srcNode.dbUrls, null);
  assert.equal(srcNode.poe2dbSlug, null);
  assert.equal(srcNode.tradeOptionIds, null);

  // 2. [P2] Legacy cached trade-affix-links containing passives WITHOUT sources.tree.sha256 must fail compatibility!
  const tmpCache = await mkdtemp(join(tmpdir(), 'poe2-legacy-tree-links-'));
  t.after(() => rm(tmpCache, { recursive: true, force: true }));
  const files = new Map();
  const builtinManifest = JSON.parse(readFileSync(join(baseRoot, 'l10n', 'l10n-manifest.json'), 'utf8'));
  const legacyLinksObj = JSON.parse(gunzipSync(readFileSync(join(baseRoot, 'l10n', TRADE_LINKS_FILE))).toString('utf8'));
  delete legacyLinksObj.sources.tree;
  const legacyLinksGz = gzipSync(Buffer.from(JSON.stringify(legacyLinksObj)));
  for (const name of L10N_FILES) {
    if (name === TRADE_LINKS_FILE) files.set(name, legacyLinksGz);
    else if (name === 'l10n-manifest.json') files.set(name, Buffer.from(JSON.stringify({ ...builtinManifest, updatedAt: '2099-01-01T00:00:00.000Z' })));
    else files.set(name, readFileSync(join(baseRoot, 'l10n', name)));
  }
  await activateL10nFiles(tmpCache, files);
  const legacyCtx = { rootDir: baseRoot, baseRoot, dataDir: tmpCache };
  const legacyInputs = readTradeAffixInputs(legacyCtx);
  const legacyFour = getVerifiedFourDomainLinks(legacyCtx);
  assert.equal(legacyFour.passivesCompatible, false, 'Passives pack missing sources.tree.sha256 must strip passives');
  assert.deepEqual(legacyFour.passives, {});
  assert.equal(Object.keys(legacyFour.links).length, Object.keys(legacyInputs.links.payload.links).length, 'Gear affix links stay preserved on tree-only mismatch');
  assert.deepEqual(getVerifiedTradeAffixLinks(legacyCtx, legacyInputs.market.sha256).passives, {});
  const legacyStatus = await getTradeDataStatus(legacyCtx, { remote: false });
  assert.equal(legacyStatus.links.compatible, false);
  assert.equal(legacyStatus.tree.usedByLinks, false);
  assert.equal(legacyStatus.trees['1_0'].usedByLinks, true);
  const validNewTree = getVerifiedFourDomainLinks({ ...legacyCtx, treeVersion: '1_0' });
  assert.equal(validNewTree.passives[44765].name, 'Momentum');
  assert.ok(validNewTree.passives[44765].tradeOptionIds.includes('enchant.stat_2954116742|44765'));

  // 3. [P2] Once passive links are invalidated, buildTradeDraftFromPassive must reject stale client tradeOptionIds
  assert.throws(() => buildTradeDraftFromPassive({
    id: 56265,
    name: 'Throatseeker',
    tradeOptionIds: ['enchant.stat_2954116742|56265'],
  }, { mode: 'anoint', ctx: legacyCtx, league: 'Standard' }), /已核验/);

  // 4. [P1] Batch & protocol must reject specs whose only conditions are disabled/inactive
  const inactiveSpecs = [
    { schemaVersion: 'poe2-trade-filter/1.0', stats: [{ statId: 'explicit.stat_3372524247', enabled: false }] },
    { schemaVersion: 'poe2-trade-filter/1.0', baseName: 'Iron Ring', limitBaseType: false, stats: [] },
    { schemaVersion: 'poe2-trade-filter/1.0', uniqueName: 'Headhunter', isUnique: false, stats: [] },
    { schemaVersion: 'poe2-trade-filter/1.0', gemName: 'Frost Bomb', isGem: false, stats: [] },
  ];
  const inactiveBatch = compileTradeBatch({ items: inactiveSpecs }, ctx);
  assert.equal(inactiveBatch.summary.failedCount, inactiveSpecs.length);
  assert.equal(inactiveBatch.summary.readyCount, 0);
  for (const spec of inactiveSpecs) {
    const check = validateAnalysisResult({
      schemaVersion: RESULT_SCHEMA_VERSION,
      taskId: 'task_inactive_01',
      summary: 'test',
      items: [{ id: 'i1', category: 'equipment', priority: 'high', title: 't', explanation: 'e', tradeSpecs: [spec] }],
    }, 'task_inactive_01');
    assert.equal(check.valid, false, `Inactive tradeSpec must fail protocol validation: ${JSON.stringify(spec)}`);
  }
});

test('Codex 796bb96 regressions: dropped-all-stats batch block, renamed override snapshot isolation, and tree-first l10n release update', async t => {
  // 1. [P1] allowDropUnresolved dropping all stats with no remaining category/unique/gem/base target must fail instead of returning unconditional URL
  const droppedAll = compileTradeBatch({
    allowDropUnresolved: true,
    items: [
      { schemaVersion: 'poe2-trade-filter/1.0', stats: [{ statId: 'explicit.stat_999999999', enabled: true }] },
      { schemaVersion: 'poe2-trade-filter/1.0', category: 'accessory.ring', stats: [{ statId: 'explicit.stat_999999999', enabled: true }] },
    ],
  }, ctx);
  assert.equal(droppedAll.items[0].ok, false);
  assert.equal(droppedAll.items[0].linkResult.ready, false);
  assert.equal(droppedAll.items[0].linkResult.tradeUrl ?? null, null);
  assert.equal(droppedAll.items[1].ok, true, 'Category target remains valid when unresolved stat is explicitly dropped');
  assert.equal(droppedAll.items[1].linkResult.ready, true);

  // 2. [P2] Renamed passive override in agent snapshot must NOT inherit or re-hydrate original node's poe2dbId or tradeOptionIds
  const ovSnap = normalizeBuildSnapshot({
    slot: 'guide',
    summary: { build: { level: 95, className: 'Witch' } },
    equipment: { slots: [], items: [] },
    skills: { groups: [] },
    tree: {
      allocatedNodes: [56265],
      overrides: {
        56265: { name: 'Conquered Notable', why: 'Timeless Jewel', stats: ['+25 to Maximum Life'] },
      },
      nodes: [{
        id: 56265,
        name: 'Throatseeker',
        notable: true,
        poe2dbId: 'Throatseeker',
        poe2dbSlug: 'Throatseeker',
        dbUrls: { tw: 'https://poe2db.tw/tw/Throatseeker' },
        tradeOptionIds: ['enchant.stat_2954116742|56265'],
        stats: ['+30% to Critical Damage Bonus'],
      }],
    },
  }, { role: 'current', l10nPatch: '1.0.0' });
  hydrateSnapshotTradeIds(ovSnap, getSnapshotHydrationContext(ctx));
  const ovNode = ovSnap.passiveTree.allocatedNodes[0];
  assert.equal(ovNode.name, 'Conquered Notable');
  assert.equal(ovNode.poe2dbId, null);
  assert.equal(ovNode.poe2dbSlug, null);
  assert.equal(ovNode.dbUrls, null);
  assert.equal(ovNode.tradeOptionIds, null);
  assert.equal(ovSnap.passiveTree.notables[0].poe2dbId, null);

  // 3. [P2] Updating passive tree asset FIRST must NOT block subsequent l10n release update
  const tmpDir = await mkdtemp(join(tmpdir(), 'poe2-tree-first-l10n-'));
  const cachedTreeDir = join(tmpDir, '.assets-cache', 'tree', '0_5');
  await mkdir(cachedTreeDir, { recursive: true });
  await writeFile(join(cachedTreeDir, 'data.json.gz'), gzipSync(Buffer.from(JSON.stringify({ data: { nodes: {} } }))));

  const folder = join(baseRoot, 'l10n');
  const manifest = { ...JSON.parse(readFileSync(join(folder, 'l10n-manifest.json'), 'utf8')), patch: '9.9.9', updatedAt: '2099-01-01T00:00:00.000Z' };
  const allowed = new Set([manifest.file, ...Object.keys(manifest.companions)]);
  const mirror = createServer((req, res) => {
    const name = req.url.slice(1);
    if (name === 'l10n-manifest.json') return res.end(JSON.stringify(signTestRelease(manifest)));
    if (!allowed.has(name)) { res.statusCode = 404; return res.end(); }
    res.end(readFileSync(join(folder, name)));
  });
  await new Promise(resolve => mirror.listen(0, '127.0.0.1', resolve));
  const origUrl = process.env.POE2_L10N_URL;
  process.env.POE2_L10N_URL = `http://127.0.0.1:${mirror.address().port}`;
  t.after(async () => {
    mirror.closeAllConnections();
    await new Promise(resolve => mirror.close(resolve));
    if (origUrl === undefined) delete process.env.POE2_L10N_URL;
    else process.env.POE2_L10N_URL = origUrl;
    await rm(tmpDir, { recursive: true, force: true });
  });

  const job = startUpdateJob('l10n', { releasePublicKey: testReleasePublicKey, rootDir: baseRoot, baseRoot, dataDir: tmpDir });
  for (let i = 0; i < 150 && !['done', 'error'].includes(job.status); i++) await delay(30);
  assert.equal(job.status, 'done', `Expected l10n release update to succeed even after newer tree asset, got error: ${job.error}`);

  // [P2] Even without PoB2 engine, gear & gem links MUST remain available after tree-first l10n update (only passives stripped!)
  const afterUpdateCtx = { rootDir: baseRoot, baseRoot, dataDir: tmpDir };
  const afterFour = getVerifiedFourDomainLinks(afterUpdateCtx);
  assert.ok(afterFour && Object.keys(afterFour.links).length > 600, 'Gear affix links must survive tree-mismatch release update without engine');
  assert.ok(Object.keys(afterFour.gems).length > 900, 'Gem links must survive tree-mismatch release update without engine');
  assert.deepEqual(afterFour.passives, {}, 'Stale passives must stay stripped until tree matches or engine rebuilds');
});

test('Codex 4d5ea05 final regressions: renamed passive draft rejection and tree-rename stat text verification on rebuild', async t => {
  // 1. [P1] Direct draft-passive call for a renamed override node must be rejected (never search original node!)
  for (const renamedNode of [
    { id: 56265, name: 'Conquered Notable' },
    { id: 56265, name: '被征服天赋' },
    { id: 56265, name: 'Throatseeker', overrideRenamed: true },
    { id: 56265, name: '割喉者', names: { en: 'Conquered Notable', tw: '被征服天賦' } },
  ]) {
    assert.throws(() => buildTradeDraftFromPassive(renamedNode, { mode: 'anoint', ctx, league: 'Standard' }), /改写|不一致/);
  }
  // Genuine Throatseeker (English or matching Chinese) still compiles cleanly
  assert.equal(buildTradeDraftFromPassive({ id: 56265, name: 'Throatseeker' }, { mode: 'anoint', ctx, league: 'Standard' }).stats[0].statId, 'enchant.stat_2954116742|56265');
  assert.equal(buildTradeDraftFromPassive({ id: 56265, name: '割喉者' }, { mode: 'anoint', ctx, league: 'Standard' }).stats[0].statId, 'enchant.stat_2954116742|56265');

  // 2. [P2] Rebuilding links after a tree renames node 56265 must NOT bind old "Allocates Throatseeker" stat to the renamed node!
  const tmpData = await mkdtemp(join(tmpdir(), 'poe2-tree-rename-rebuild-'));
  t.after(() => rm(tmpData, { recursive: true, force: true }));
  const treeDir = join(tmpData, '.assets-cache', 'tree', '0_5');
  await mkdir(treeDir, { recursive: true });
  await writeFile(join(treeDir, 'data.json.gz'), gzipSync(Buffer.from(JSON.stringify({
    data: {
      nodes: {
        56265: { skill: 56265, name: 'Completely Renamed Notable', isNotable: true },
        32349: { skill: 32349, name: "Giant's Blood", isKeystone: true },
      },
    },
  }))));
  const engineDir = join(tmpData, 'synthetic-engine');
  const engineDataDir = join(engineDir, 'PoE2', 'Data');
  await mkdir(engineDataDir, { recursive: true });
  await writeFile(join(engineDataDir, 'ModItem.lua'), [
    'return {',
    '\t["FireResist1"] = { type = "Suffix", affix = "of the Whelpling", "+(6-10)% to Fire Resistance", statOrder = { 1014 }, level = 1, group = "FireResistance", weightKey = { "ring", "default" }, weightVal = { 1, 0 }, modTags = { "fire_resistance" }, tradeHashes = { [3372524247] = { "+(6-10)% to Fire Resistance" }, } },',
    '}',
  ].join('\n'), 'utf8');
  const modsBytes = readFileSync(join(baseRoot, 'l10n', 'poe2db-mods.json.gz'));
  const marketBytes = readFileSync(join(baseRoot, 'l10n', 'trade2-mapping.json.gz'));
  const rebuilt = await buildTradeAffixLinks({ modsBytes, marketBytes, engineDir, baseRoot, dataDir: tmpData });
  assert.equal(rebuilt.payload.passives['56265']?.tradeOptionIds, undefined, 'Renamed tree node must NOT bind stale Trade2 stat from old name');
  assert.ok(rebuilt.payload.passives['32349']?.tradeOptionIds?.includes('explicit.stat_2422708892|32349'), 'Unchanged Keystone still links cleanly');
});

test('gem category search works without gemName and searchTradeGems filters by gem subcategory', () => {
  // Category-only Meta Gem search (e.g. manual filter -> Meta Gem) must be ready:true
  const metaCompiled = compileTradeLink({
    schemaVersion: 'poe2-trade-filter/1.0',
    realm: 'intl',
    league: 'Standard',
    category: 'gem.metagem',
    isGem: true,
    gemName: null,
    gemLevelMin: 18,
    stats: [],
  }, ctx);
  assert.equal(metaCompiled.ready, true, JSON.stringify(metaCompiled.unresolvedFilters));
  assert.equal(metaCompiled.queryPayload.query.type, undefined);
  assert.equal(metaCompiled.queryPayload.query.filters.type_filters.filters.category.option, 'gem.metagem');
  assert.equal(metaCompiled.queryPayload.query.filters.misc_filters.filters.gem_level.min, 18);

  // Protocol must also accept category-only gem search, while still rejecting isGem:true with neither gemName nor gem category
  assert.equal(validateAnalysisResult({
    schemaVersion: RESULT_SCHEMA_VERSION,
    taskId: 'task_gem_cat_01',
    summary: '搜18级以上元技能宝石',
    items: [{
      id: 'i1', category: 'skill', priority: 'medium', title: 'Meta Gem', explanation: 'browse meta gems',
      tradeSpecs: [{ schemaVersion: 'poe2-trade-filter/1.0', category: 'gem.metagem', isGem: true, stats: [] }],
    }],
  }, 'task_gem_cat_01').valid, true);

  const missingBoth = compileTradeLink({
    schemaVersion: 'poe2-trade-filter/1.0',
    realm: 'intl',
    league: 'Standard',
    isGem: true,
    stats: [],
  }, ctx);
  assert.equal(missingBoth.ready, false);

  // searchTradeGems filters cleanly by gem.metagem
  const metaList = searchTradeGems(ctx, { category: 'gem.metagem', limit: 50 });
  assert.ok(metaList.items.length > 0, 'Expected Meta Gems in catalog');
  assert.ok(metaList.items.every(g => g.tradeCategory === 'gem.metagem'));

  // Cross-subcategory gemName + category mismatch must be blocked
  const mismatch = compileTradeLink({
    schemaVersion: 'poe2-trade-filter/1.0',
    realm: 'intl',
    league: 'Standard',
    category: 'gem.metagem',
    isGem: true,
    gemName: 'Frostbolt',
    stats: [],
  }, ctx);
  assert.equal(mismatch.ready, false);
  assert.ok(mismatch.unresolvedFilters.some(f => f.blocking && /分类|不?一致/.test(f.reason || f.text)));

  // Parent category 'gem' with a valid gemName remains allowed
  const parentCatOk = compileTradeLink({
    schemaVersion: 'poe2-trade-filter/1.0',
    realm: 'intl',
    league: 'Standard',
    category: 'gem',
    isGem: true,
    gemName: 'Frostbolt',
    stats: [],
  }, ctx);
  assert.equal(parentCatOk.ready, true);
});

test('translateRuneName and enrichItemAffixes localize socketed runes from bundled PoE2DB pack', () => {
  const rune = translateRuneName(null, baseRoot, 'Perfect Iron Rune', baseRoot, baseRoot);
  assert.equal(rune.en, 'Perfect Iron Rune');
  assert.equal(rune.tw, '完美鍛鐵符文');
  assert.equal(rune.cn, '完美钢铁符文');

  const enriched = enrichItemAffixes({ rootDir: baseRoot, dataDir: baseRoot, installRoot: baseRoot, engineDir: null }, {
    rarity: 'RARE',
    name: 'Honour Ward',
    baseName: 'Kamasa Crown',
    raw: [
      'Rarity: RARE',
      'Honour Ward',
      'Kamasa Crown',
      'Sockets: S S',
      'Rune: Perfect Iron Rune',
      'Rune: Perfect Iron Rune',
      'Item Level: 80',
      'Implicits: 1',
      '{rune}40% increased Armour, Evasion and Energy Shield',
      '+70 to maximum Energy Shield',
    ].join('\n'),
  });
  assert.deepEqual(enriched.runeNames?.['Perfect Iron Rune'], {
    en: 'Perfect Iron Rune',
    tw: '完美鍛鐵符文',
    cn: '完美钢铁符文',
  });
});
