import assert from 'node:assert/strict';
import test from 'node:test';
import { searchPassiveNodes } from '../dist/passive-search.js';
import { setupPassiveTree } from '../dist/passive-tree.js';

const nodes = [
  { id: 10, names: { en: 'Cold Damage', cn: '冰冷伤害', tw: '冰冷傷害' } },
  { id: 20, names: { en: 'Cold Resistance', cn: '冰冷抗性', tw: '冰冷抗性' } },
  { id: 30, names: { en: 'Spell Damage', cn: '法术伤害', tw: '法術傷害' } },
];

test('passive search matches English, simplified, and traditional names', () => {
  assert.equal(searchPassiveNodes(nodes, 'cold dam').items[0].id, 10);
  assert.equal(searchPassiveNodes(nodes, '冰冷伤害').items[0].id, 10);
  assert.equal(searchPassiveNodes(nodes, '冰冷傷害').items[0].id, 10);
  assert.equal(searchPassiveNodes(nodes, 'binglengshanghai').items[0].id, 10);
});

test('passive search accepts full pinyin, initials, partial input, and result limits', () => {
  assert.equal(searchPassiveNodes(nodes, 'blsh').items[0].id, 10);
  assert.equal(searchPassiveNodes(nodes, 'fssh').items[0].id, 30);
  assert.equal(searchPassiveNodes(nodes, 'bingleng').items.some(node => node.id === 20), true);
  const limited = searchPassiveNodes(nodes, '冰冷', 1);
  assert.equal(limited.items.length, 1);
  assert.equal(limited.count, 2);
  assert.deepEqual(searchPassiveNodes(nodes, '   '), { items: [], count: 0 });
});

test('passive navigation wraps across all matches, retains input focus and clears stale positions', t => {
  let focused;
  class Control extends EventTarget {
    dataset = {};
    value = '';
    children = [];
    clientWidth = 600;
    clientHeight = 400;
    classList = { toggle() {} };
    append(...items) { this.children.push(...items); }
    replaceChildren(...items) { this.children = items; }
    focus() { focused = this; }
    setAttribute(k, v) { this[k] = v; }
    removeAttribute(k) { delete this[k]; }
    getContext() { return {}; }
    getBoundingClientRect() { return { top: 0, height: 400 }; }
    querySelectorAll() { return []; }
    createTHead() { return new Control(); }
    createTBody() { return new Control(); }
    insertRow() { return new Control(); }
    insertCell() { return new Control(); }
  }
  const controls = new Map();
  const $ = id => {
    if (!controls.has(id)) controls.set(id, new Control());
    return controls.get(id);
  };
  const make = () => new Control();
  const globals = {
    document: Object.assign(new EventTarget(), { createElement: make }),
    Path2D: class {}, ResizeObserver: class { observe() {} }, requestAnimationFrame: () => 1, innerHeight: 900,
  };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => { if (original) Object.defineProperty(globalThis, key, original); else delete globalThis[key]; });
    globalThis[key] = value;
  }
  const panel = setupPassiveTree({ $, make, hideTooltip() {}, getLang: () => 'cn' });
  const tree = { nodes: Array.from({ length: 65 }, (_, i) => ({ ...nodes[0], name: nodes[0].names.en, id: i + 1, x: i * 10, y: i * 5 })) };
  panel.render(tree, null, false, []);
  const input = $('tree-search-input'), results = $('tree-search-results');
  const status = () => $('tree-search-status').textContent;
  const key = (key, options) => input.dispatchEvent(Object.assign(new Event('keydown'), { key, ...options }));
  input.value = 'blsh';
  input.dispatchEvent(new Event('input'));
  assert.equal(results.children.length, 40);
  key('Enter', { isComposing: true });
  assert.equal(results.hidden, false);
  results.children[39].dispatchEvent(new Event('click'));
  assert.equal(focused, input);
  assert.equal(results.hidden, true);
  key('Enter');
  assert.equal(status(), '41 / 65');
  assert.equal(results.children[0].dataset.nodeId, '41');
  key('Enter', { shiftKey: true });
  assert.equal(status(), '40 / 65');
  $('tree-reset').dispatchEvent(new Event('click'));
  assert.match(status(), /共 65 条/);
  $('tree-search-prev').dispatchEvent(new Event('click'));
  assert.equal(status(), '65 / 65');
  $('tree-search-next').dispatchEvent(new Event('click'));
  assert.equal(status(), '1 / 65');
  key('Escape');
  assert.equal(input.value, '');
  assert.equal($('tree-search-nav').hidden, true);
});
