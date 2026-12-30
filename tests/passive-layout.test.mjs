import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { assessCampaignRewards, campaignRewardNodeIds } from '../dist/campaign-rewards.js';
import { getTree } from '../tree.mjs';
import { foldSearchText } from '../search-fold.mjs';
import { collectTreeNodes, nodeDetails, passivePointCounts } from '../dist/passive-data.js';
import { encyclopediaEntry, searchEncyclopedia } from '../encyclopedia.mjs';

const baseRoot = fileURLToPath(new URL('..', import.meta.url));

test('every bundled class and named ascendancy stays near its class start, including identity aliases', async () => {
  let combinations = 0;
  for (const version of ['0_5', '1_0']) {
    const { data } = JSON.parse(gunzipSync(await readFile(join(baseRoot, 'assets', 'tree', version, 'data.json.gz'))));
    for (const [classId, entry] of data.classes.entries()) {
      for (const ascendancy of [null, ...entry.ascendancies.filter(asc => asc.name)]) {
        const input = { classId, className: entry.name, ascendClassName: ascendancy?.name, allocatedNodes: [] };
        const graph = await getTree('', version, input);
        const start = graph.nodes.find(node => node.id === graph.classStart);
        assert.ok(start, `${version} ${entry.name}`);
        assert.ok(data.nodes[start.id].classStartIndex.includes(classId));
        if (!ascendancy) continue;
        const ascStart = graph.nodes.find(node => node.id === graph.ascendancyStart);
        assert.ok(ascStart, ascendancy.name);
        assert.ok(Math.hypot(ascStart.x, ascStart.y) < 2500, ascendancy.name);
        assert.ok(graph.nodes.filter(node => node.ascendancy).every(node => node.ascendancy === ascendancy.id));
        assert.ok(graph.edges.some(([from, to]) => [from, to].includes(start.id) && [from, to].includes(ascStart.id)));
        const alias = await getTree('', version, { ...input, classId: 0,
          ascendClassName: ` ${ascendancy.id.toLowerCase()} `, allocatedNodes: [String(ascStart.id)] });
        assert.equal(alias.classStart, graph.classStart);
        assert.equal(alias.ascendancyStart, graph.ascendancyStart);
      }
      combinations += entry.ascendancies.filter(asc => asc.name).length + 1;
    }
  }
  assert.equal(combinations, 74);
});

test('engine compatibility trees reposition remote ascendancies and retain legacy class starts', async t => {
  const engineDir = await mkdtemp(join(tmpdir(), 'poe2-layout-'));
  t.after(() => rm(engineDir, { recursive: true, force: true }));
  const dir = join(engineDir, 'PoE2', 'TreeData', '9_9');
  await mkdir(dir, { recursive: true });
  const lua = [
    'return {', '\tclasses={', '\t\t[10]={', '\t\t\tname="Monk",', '\t\t\tascendancies={', '\t\t\t\t[1]={',
    '\t\t\t\t\tname="Martial Artist",', '\t\t\t\t\tid="Martial Artist",', '\t\t\t\t\tinternalId="Monk1",',
    '\t\t\t\t},', '\t\t\t},', '\t\t},', '\t},', '\tconstants={', '\t\torbitRadii={', '\t\t\t[1]=0,', '\t\t},',
    '\t\torbitAnglesByOrbit={', '\t\t\t[1]={', '\t\t\t\t[1]=0,', '\t\t\t},', '\t\t},', '\t},',
    '\tgroups={', '\t\t[1]={', '\t\t\tx=1200,', '\t\t\ty=-700,', '\t\t},',
    '\t\t[2]={', '\t\t\tx=19000,', '\t\t\ty=-8000,', '\t\t},', '\t},', '\tnodes={',
    '\t\t[1]={', '\t\t\tname="SIX",', '\t\t\tgroup=1,', '\t\t\torbit=0,', '\t\t\torbitIndex=0,',
    '\t\t\tclassesStart={', '\t\t\t\t[1]="Shadow",', '\t\t\t\t[2]="Monk",', '\t\t\t},', '\t\t},',
    '\t\t[2]={', '\t\t\tname="Martial Artist",', '\t\t\tgroup=2,', '\t\t\torbit=0,', '\t\t\torbitIndex=0,',
    '\t\t\tascendancyName="Martial Artist",', '\t\t\tisAscendancyStart=true,', '\t\t},', '\t}', '}', '',
  ].join('\n');
  await writeFile(join(dir, 'tree.lua'), lua);
  const input = { classId: 4, className: 'Monk', classNameZh: '武僧', ascendClassName: 'monk1', allocatedNodes: [2] };
  const graph = await getTree(engineDir, '9_9', input);
  assert.equal(graph.classStart, 1);
  assert.equal(graph.ascendancyStart, 2);
  assert.deepEqual([graph.nodes[1].x, graph.nodes[1].y], [1080, -630]);
  assert.ok(graph.edges.some(edge => edge[0] === 1 && edge[1] === 2));
  assert.equal(nodeDetails({ ...input, ...graph }, graph.nodes[0], 1, 'cn').name, '武僧');
  assert.equal(nodeDetails({ ...input, ...graph }, graph.nodes[0], 1, 'en').name, 'Monk');
  const legacy = await getTree(engineDir, '9_9', { className: 'Shadow', allocatedNodes: [] });
  assert.equal(legacy.classStart, 1);
});

test('official 1.0.1 campaign stats and all 15 variant effects retain their quest identities', async () => {
  const { data } = JSON.parse(gunzipSync(await readFile(join(baseRoot, 'assets/tree/1_0/data.json.gz'))));
  const input = { allocatedNodes: campaignRewardNodeIds, className: 'Sorceress' };
  const graph = await getTree('', '1_0', input);
  assert.equal(graph.nodes.filter(n => n.isQuestReward).length, 19);
  let variants = 0;
  for (const id of campaignRewardNodeIds) {
    const node = data.nodes[id];
    for (const option of node.variantEffects ?? [{}]) {
      const result = assessCampaignRewards('1_0', {}, { ...input, ...graph,
        overrides: { [id]: { stats: option.stats } }, variantOverrides: { [id]: option.effect } });
      const reward = Object.keys(result.evidence).find(k => result.evidence[k].nodeId === id);
      assert.ok(result.checks[reward], node.name);
      assert.equal(result.evidence[reward].variantId, option.effect);
      if (option.effect) variants++;
      else assert.equal(result.checks[reward], 'claimed');
    }
  }
  assert.equal(variants, 15);
});

test('PoB quest rewards keep the official layout, pictures and stats for both weapon sets', async t => {
  const engineDir = await mkdtemp(join(tmpdir(), 'poe2-reward-layout-'));
  t.after(() => rm(engineDir, { recursive: true, force: true }));
  const dir = join(engineDir, 'PoE2', 'TreeData', '1_0');
  await mkdir(dir, { recursive: true });
  const node = (id, name, icon, flag, stat = '') => [
    `\t\t[${id}]={`, `\t\t\tname="${name}",`, `\t\t\ticon="${icon}",`,
    '\t\t\tgroup=1,', '\t\t\torbit=0,', '\t\t\torbitIndex=0,', `\t\t\t${flag}=true,`,
    '\t\t\tstats={', ...(stat ? [`\t\t\t\t[1]="${stat}"`] : []), '\t\t\t},', '\t\t},',
  ];
  const art = 'Art/2DArt/SkillIcons/passives/';
  await writeFile(join(dir, 'tree.lua'), [
    'return {', '\tconstants={', '\t\torbitRadii={', '\t\t\t[1]=0,', '\t\t},',
    '\t\torbitAnglesByOrbit={', '\t\t\t[1]={', '\t\t\t\t[1]=0,', '\t\t\t},', '\t\t},', '\t},',
    '\tgroups={', '\t\t[1]={', '\t\t\tx=584,', '\t\t\ty=-1513,', '\t\t},', '\t},', '\tnodes={',
    ...node(34570, 'Head of the Winter Wolf', 'a1wolfhead.dds', 'isQuestReward', '+10% to Cold Resistance'),
    ...node(7855, 'Tattoo of Ngamahu', 'a4tattoostr.dds', 'isQuestReward'),
    ...node(13254, 'Minion Damage', art + 'Bloodmage/BloodMageNode.dds', 'isNotable'),
    ...node(240, 'Lightning Mastery', art + 'MasteryGroupLightning.dds', 'isOnlyImage'),
    ...node(344, 'Jewel Socket', art + 'MasteryBlank.dds', 'isJewelSocket'),
    ...node(4, 'Changed artwork', art + 'Missing.dds', 'isNotable'),
    '\t}', '}', '',
  ].join('\n'));
  const base = { className: 'Sorceress', ascendClassName: 'Stormweaver', allocatedNodes: [4] };
  const original = await getTree('', '1_0', base);
  const input = { ...base, allocatedNodes: [4, 34570, 7855],
    overrides: { 7855: { name: 'Fire Tattoo of Ngamahu', stats: ['+5% to Fire Resistance'] } } };
  const graph = await getTree(engineDir, '1_0', input);
  assert.deepEqual(graph.atlases, original.atlases);
  assert.deepEqual(graph.edges, original.edges);
  assert.equal(graph.ascendancyStart, original.ascendancyStart);
  assert.deepEqual(graph.nodes.filter(n => !n.isQuestReward).map(n => n.icon), original.nodes.filter(n => !n.isQuestReward).map(n => n.icon));
  assert.ok(graph.nodes.filter(n => n.isQuestReward).map(n => n.id).includes(7855));
  assert.ok(graph.nodes.filter(n => n.isQuestReward).map(n => n.id).includes(34570));
  assert.equal(graph.nodes.filter(n => n.isQuestReward).length, 19);
  const tree = { ...input, ...graph };
  const selected = collectTreeNodes(tree, 'en');
  assert.deepEqual(selected.get(34570).stats, ['+10% to Cold Resistance']);
  assert.deepEqual(selected.get(7855).stats, ['+5% to Fire Resistance']);
  assert.equal(passivePointCounts(tree, selected).common, 1);

  // An actual new passive in the other weapon set still requires the PoB layout.
  const fallback = await getTree(engineDir, '1_0', { ...input, weaponSetState: { nodeModes: { 13254: 2 } } });
  const byId = new Map(fallback.nodes.map(n => [n.id, n]));
  assert.deepEqual(fallback.atlases, original.atlases);
  assert.equal(byId.get(13254).icon[0], 0);
  assert.equal(byId.get(240).icon[0], 1);
  assert.equal(byId.get(344).icon[0], 2);
  assert.equal(byId.get(4).icon, undefined, 'a reused ID must not inherit unrelated artwork');
  assert.equal(byId.get(34570).isQuestReward, true);
});

test('encyclopedia resolves mixed-script names, gem categories, class overrides and pagination without an engine', async () => {
  assert.equal(foldSearchText('心靈昇華 路線'), '心灵升华 路线');
  const ctx = { baseRoot };
  const cn = await searchEncyclopedia(ctx, { query: '闪电', type: 'passive' });
  const mixed = await searchEncyclopedia(ctx, { query: '闪電', type: 'passive' });
  assert.ok(cn.count > 0);
  assert.equal(mixed.count, cn.count);
  assert.deepEqual(mixed.items.map(item => item.id), cn.items.map(item => item.id));
  const englishMixed = await searchEncyclopedia(ctx, { query: '闪電 Lightning', type: 'passive' });
  assert.ok(englishMixed.count > 0);
  assert.ok(englishMixed.items.every(item => /lightning/i.test(item.names.en)));
  const support = await searchEncyclopedia(ctx, { query: '永久咒术', type: 'support' });
  assert.equal(support.items[0].names.en, 'Abiding Hex');
  const fireball = await searchEncyclopedia(ctx, { query: 'Fireball', type: 'skill' });
  const granted = await searchEncyclopedia(ctx, { query: '女王冲锋', type: 'skill' });
  assert.equal(granted.items[0].kind, '升华授予技能');
  assert.equal(granted.items[0].names.tw, '女王進軍');
  assert.equal(granted.items[0].gemSlug, 'Queens_Procession');
  assert.equal(fireball.items[0].names.cn, '火球');
  const englishCase = await searchEncyclopedia(ctx, { query: 'fIrEbAlL', type: 'skill' });
  assert.equal(englishCase.items[0].id, fireball.items[0].id);
  const entry = await encyclopediaEntry(ctx, fireball.items[0].id, { cli: async () => ({ items: [
    { name: 'Fireball', description: 'Test description', naturalMaxLevel: 20, stats: [] },
  ] }) });
  assert.equal(entry.description, 'Test description');
  const witch = await searchEncyclopedia(ctx, { query: 'Spell and Minion Damage', type: 'passive', classId: 1 });
  assert.ok(witch.items.some(node => node.nodeId === 1755));
  const page = await searchEncyclopedia(ctx, { type: 'passive', limit: 2, offset: 2 });
  const all = await searchEncyclopedia(ctx, { type: 'passive', limit: 4 });
  assert.deepEqual(page.items.map(node => node.id), all.items.slice(2).map(node => node.id));
  assert.ok(all.items.every(node => node.statsByLang.cn && node.statsByLang.tw && node.statsByLang.en));
});

test('encyclopedia indexes crafting currencies, omens, essences and per-slot modifier weights offline', async () => {
  const ctx = { baseRoot };
  const allCur = await searchEncyclopedia(ctx, { type: 'currency', limit: 100 });
  assert.equal(allCur.count, 145);
  assert.equal(allCur.gearSlugs.length, 60);
  assert.deepEqual(allCur.subKinds.map(s => [s.id, s.count]), [
    ['currency', 21],
    ['bone', 9],
    ['reveal', 1],
    ['essence', 82],
    ['alloy', 13],
    ['omen', 19],
  ]);

  const omensOnly = await searchEncyclopedia(ctx, { type: 'currency', subKind: 'omen', query: '右旋提升' });
  assert.equal(omensOnly.count, 1);
  assert.equal(omensOnly.items[0].id, 'currency:Omen_of_Dextral_Exaltation');

  const greaterEx = await searchEncyclopedia(ctx, { type: 'currency', query: '强效崇高' });
  assert.ok(greaterEx.items.some(item => item.id === 'currency:Greater_Exalted_Orb'));

  const ringDetail = await encyclopediaEntry(ctx, 'currency:Greater_Exalted_Orb', { slug: 'Rings', ilvl: '82' });
  assert.equal(ringDetail.craftScope.mode, 'pool');
  assert.equal(ringDetail.craftScope.minLevel, 35);
  assert.equal(ringDetail.craftScope.selectedSlug, 'Rings');
  assert.ok(ringDetail.craftScope.rows.every(r => r.level >= 35 && r.level <= 82 && r.weight > 0));
  const sumTot = ringDetail.craftScope.rows.reduce((s, r) => s + r.totalShare, 0);
  const sumPre = ringDetail.craftScope.rows.filter(r => r.affixType === 'prefix').reduce((s, r) => s + r.sideShare, 0);
  const sumSuf = ringDetail.craftScope.rows.filter(r => r.affixType === 'suffix').reduce((s, r) => s + r.sideShare, 0);
  assert.ok(Math.abs(sumTot - 1) < 1e-6);
  assert.ok(Math.abs(sumPre - 1) < 1e-6);
  assert.ok(Math.abs(sumSuf - 1) < 1e-6);
  assert.equal(
    ringDetail.craftScope.familyRollup.reduce((s, f) => s + f.weight, 0),
    ringDetail.craftScope.summary.totalWeight,
  );

  const chestDetail = await encyclopediaEntry(ctx, 'currency:Greater_Exalted_Orb', { slug: 'Body_Armours_int', ilvl: '82' });
  assert.equal(chestDetail.craftScope.selectedSlug, 'Body_Armours_int');
  assert.notEqual(chestDetail.craftScope.summary.totalWeight, ringDetail.craftScope.summary.totalWeight);

  const flames = await encyclopediaEntry(ctx, 'currency:Essence_of_Flames', { slug: 'Rings' });
  assert.equal(flames.craftScope.mode, 'directed');
  assert.ok(flames.craftScope.slotMatrix.length > 5);
  assert.ok(flames.craftScope.slotMatrix.every(slot => slot.results.length > 0 && slot.results[0].templates?.cn));

  const dextral = await encyclopediaEntry(ctx, 'currency:Omen_of_Dextral_Exaltation', { slug: 'Rings', ilvl: '82' });
  assert.equal(dextral.craftScope.forcedSide, 'suffix');
  assert.equal(dextral.craftScope.summary.prefixCount, 0);
  assert.ok(dextral.craftScope.summary.suffixCount > 0);
  assert.ok(dextral.linkedPrimaries.some(p => p.id === 'currency:Exalted_Orb'));
  assert.equal(dextral.craftScope.pairedPrimary?.matId, 'Exalted_Orb');

  const dextralGreater = await encyclopediaEntry(ctx, 'currency:Omen_of_Dextral_Exaltation', {
    slug: 'Rings', ilvl: '82', primary: 'currency:Greater_Exalted_Orb',
  });
  assert.equal(dextralGreater.craftScope.pairedPrimary?.matId, 'Greater_Exalted_Orb');
  assert.equal(dextralGreater.craftScope.minLevel, 35);
  assert.equal(dextralGreater.craftScope.summary.prefixCount, 0);
  assert.ok(dextralGreater.craftScope.summary.suffixCount < dextral.craftScope.summary.suffixCount);

  const erasure = await encyclopediaEntry(ctx, 'currency:Omen_of_Dextral_Erasure', { slug: 'Rings', ilvl: '82' });
  assert.equal(erasure.craftScope.forcedSide, null);
  assert.equal(erasure.craftScope.removalConstraint?.side, 'suffix');
  assert.ok(erasure.craftScope.summary.prefixCount > 0);
  assert.ok(erasure.craftScope.summary.suffixCount > 0);

  const gnawedBlocked = await encyclopediaEntry(ctx, 'currency:Gnawed_Collarbone', { slug: 'Rings', ilvl: '82' });
  assert.equal(gnawedBlocked.craftScope.status, 'blocked');
  assert.equal(gnawedBlocked.craftScope.ineligibleIlvl, true);
  assert.equal(gnawedBlocked.craftScope.rows.length, 0);
  assert.equal(gnawedBlocked.craftScope.summary.totalCount, 0);
  assert.equal(gnawedBlocked.craftScope.referencePool?.ilvl, 64);
  assert.ok(gnawedBlocked.craftScope.referencePool?.rows.length > 0);
  assert.deepEqual(gnawedBlocked.applicableSlugs, ['Amulets', 'Rings', 'Belts']);

  const gnawedOk = await encyclopediaEntry(ctx, 'currency:Gnawed_Collarbone', { slug: 'Rings', ilvl: '64' });
  assert.equal(gnawedOk.craftScope.status, 'available');
  assert.equal(gnawedOk.craftScope.effectiveIlvl, 64);
  assert.ok(gnawedOk.craftScope.rows.length > 0);

  const alloy = await encyclopediaEntry(ctx, 'currency:Adaptive_Alloy', { slug: 'Sceptres' });
  const sceptreSlot = alloy.craftScope.slotMatrix.find(s => s.slug === 'Sceptres');
  assert.equal(sceptreSlot?.status, 'pending');
  assert.equal(sceptreSlot?.results[0]?.status, 'pending');
  assert.ok(sceptreSlot?.results[0]?.pending);
  assert.ok(alloy.craftScope.summary.pendingOutcomeCount > 0);
  assert.equal(
    alloy.craftScope.summary.confirmedOutcomeCount + alloy.craftScope.summary.pendingOutcomeCount,
    alloy.craftScope.summary.outcomeCount,
  );

  const preserved = await encyclopediaEntry(ctx, 'currency:Preserved_Collarbone', { slug: 'Rings', ilvl: '82' });
  assert.ok(preserved.craftScope.exclusiveRows.length > 0);

  const divine = await encyclopediaEntry(ctx, 'currency:Divine_Orb', {});
  assert.equal(divine.craftScope.mode, 'state_only');
  assert.ok(divine.linkedOmens.some(o => o.id === 'currency:Omen_of_the_Blessed'));
});

test('an application overlay indexes crafting materials even when the installed base has no crafting scripts', async t => {
  const installedBase = await mkdtemp(join(tmpdir(), 'poe2-old-encyclopedia-base-'));
  t.after(() => rm(installedBase, { recursive: true, force: true }));
  for (const directory of ['l10n', 'assets']) {
    await cp(join(baseRoot, directory), join(installedBase, directory), { recursive: true });
  }
  const ctx = { baseRoot: installedBase, dataDir: join(installedBase, 'profile') };
  const currency = await searchEncyclopedia(ctx, { type: 'currency' });
  assert.equal(currency.count, 145);
  assert.equal(currency.subKinds.find(row => row.id === 'essence')?.count, 82);
  assert.equal(currency.subKinds.find(row => row.id === 'alloy')?.count, 13);
  const essence = await encyclopediaEntry(ctx, 'currency:Essence_of_Flames', { slug: 'Bows' });
  assert.ok(essence.craftScope.slotMatrix.some(row => row.slug === 'Bows' && row.confirmedCount > 0));
  const alloy = await encyclopediaEntry(ctx, 'currency:Adaptive_Alloy', { slug: 'Sceptres' });
  assert.equal(alloy.craftScope.slotMatrix.find(row => row.slug === 'Sceptres')?.status, 'pending');
});
