import assert from 'node:assert/strict';
import test from 'node:test';
import { allocatedPassiveIds, benefitDisplay, collectTreeNodes, passiveBenefitRows, passivePointCounts } from '../dist/passive-data.js';
import { passiveTreeRouteVisibility } from '../dist/passive-tree.js';

function fixture() {
  return {
    classStart: 1, ascendancyStart: 5,
    allocatedNodes: [1, 2, 3, 5, 6],
    nodes: [
      { id: 1, name: 'Class', stats: [] },
      { id: 2, name: 'Common', stats: ['10% increased Spell Damage', '+5 to Intelligence'] },
      { id: 3, name: 'First weapon', stats: ['20% increased Spell Damage'] },
      { id: 4, name: 'Second weapon', stats: ['30% increased Spell Damage'] },
      { id: 5, name: 'Ascendancy start', ascendancy: 'Example', stats: [] },
      { id: 6, name: 'Ascendancy', ascendancy: 'Example', stats: ['40% increased Spell Damage'] },
    ],
    weaponSetState: { nodeModes: { 1: 0, 2: 0, 3: 1, 4: 2, 5: 0, 6: 0 } },
  };
}

test('both weapon groups remain allocated when the active-node list omits the other group', () => {
  const tree = fixture();
  tree.allocatedNodes = tree.allocatedNodes.map(String);
  assert.deepEqual(allocatedPassiveIds(tree).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6]);
  const nodes = collectTreeNodes(tree, 'en');
  assert.equal(nodes.get(3).weaponMode, 1);
  assert.equal(nodes.get(4).weaponMode, 2);
  assert.equal(nodes.get(6).ascendancy, true);
  assert.deepEqual(passivePointCounts(tree, nodes), { common: 1, weapon1: 1, weapon2: 1, ascendancy: 1 });
});

test('common, weapon-specific and ascendancy modifiers keep independent contributions', () => {
  const rows = passiveBenefitRows(collectTreeNodes(fixture(), 'en'), new Map(), { lang: 'en' });
  const damage = rows.filter(row => row.name.includes('Spell Damage'));
  assert.equal(damage.length, 4);
  assert.deepEqual(damage.filter(row => !row.ascendancy).map(row => row.value).sort((a, b) => a - b), [10, 20, 30]);
  assert.equal(damage.find(row => row.ascendancy).group, '升华天赋');
  assert.equal(rows.find(row => row.name.includes('Intelligence')).group, '属性');
  assert.equal(damage.find(row => row.weaponMode === 1).sources[0].length, 1);
  assert.equal(damage.find(row => row.weaponMode === 2).sources[0].length, 1);
});

test('role comparisons align the same weapon group when a node changes weapon assignment', () => {
  const current = fixture();
  const reference = fixture();
  reference.weaponSetState.nodeModes[3] = 2;
  reference.weaponSetState.nodeModes[4] = 1;
  const rows = passiveBenefitRows(collectTreeNodes(current, 'en'), collectTreeNodes(reference, 'en'), { differences: true, lang: 'en' });
  assert.equal(rows.length, 2);
  assert.equal(benefitDisplay(rows.find(row => row.weaponMode === 1)).delta, '-10%');
  assert.equal(benefitDisplay(rows.find(row => row.weaponMode === 2)).delta, '+10%');
});

test('point counters prefer PoB supplied budgets and retain zero as a valid count', () => {
  const tree = fixture();
  tree.points = { used: 97, ascUsed: 8, weaponSets: [{ used: 0 }, { used: 12 }] };
  assert.deepEqual(passivePointCounts(tree), { common: 97, weapon1: 0, weapon2: 12, ascendancy: 8 });
});

test('dual-tree route visibility isolates current, reference, and combined comparison views', () => {
  assert.deepEqual(passiveTreeRouteVisibility('current'), [true, false]);
  assert.deepEqual(passiveTreeRouteVisibility('reference'), [false, true]);
  assert.deepEqual(passiveTreeRouteVisibility('all'), [true, true]);
  assert.deepEqual(passiveTreeRouteVisibility('unknown'), [true, true]);
});
