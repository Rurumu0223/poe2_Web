import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { getTree } from '../tree.mjs';
import { nodeDetails } from '../dist/passive-data.js';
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

test('encyclopedia resolves mixed-script names, gem categories, class overrides and pagination without an engine', async () => {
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
