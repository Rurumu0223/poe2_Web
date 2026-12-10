import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

class Element {
  constructor(tag = 'div', className = '', text = '') {
    this.tag = tag;
    this.className = className;
    this.textContent = text;
    this.children = [];
    this.dataset = {};
    this.listeners = {};
    this.classList = { add() {}, remove() {} };
    this.isConnected = true;
  }
  append(...children) {
    for (const child of children) {
      child.parent = this;
      this.children.push(child);
    }
  }
  replaceChildren(...children) { this.children = []; this.append(...children); }
  replaceWith(replacement) {
    const index = this.parent.children.indexOf(this);
    replacement.parent = this.parent;
    this.parent.children[index] = replacement;
  }
  setAttribute() {}
  createTHead() { const head = new Element('thead'); this.append(head); return head; }
  createTBody() { const body = new Element('tbody'); this.append(body); return body; }
  insertRow() { const row = new Element('tr'); this.append(row); return row; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  dispatch(name) { return this.listeners[name]?.({ preventDefault() {} }); }
  querySelector(selector) {
    const matches = el => selector.startsWith('#')
      ? el.id === selector.slice(1)
      : el.className.split(/\s+/).includes(selector.slice(1));
    for (const child of this.children) {
      if (matches(child)) return child;
      const nested = child.querySelector(selector);
      if (nested) return nested;
    }
    return null;
  }
}

test('planner marks in-flight results stale after editing and searches the full metric catalog', async () => {
  const source = await readFile(new URL('../dist/upgrade-planner-ui.js', import.meta.url), 'utf8');
  const { setupUpgradePlanner } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  const oldGlobals = { document: globalThis.document, Option: globalThis.Option, localStorage: globalThis.localStorage };
  const host = new Element();
  const make = (tag, className = '', text = '') => new Element(tag, className, text);
  globalThis.document = { createElementNS: (_, tag) => new Element(tag) };
  globalThis.Option = class extends Element {
    constructor(label, value) { super('option', '', label); this.value = value; }
  };
  globalThis.localStorage = { getItem(key) {
    if (key !== 'poe2_upgrade_planner_draft_v1') return null;
    return JSON.stringify({ manual: {
      baselineMode: 'fixed_plus_positions', fixedContributions: { fixture: 0 }, currentTotal: {},
      positions: [{ positionId: 'W', slotKey: 'Weapon 1', slug: 'Wands', baseName: 'Siphoning Wand', itemLevel: 82, contributions: { fixture: 0 } }],
    } });
  }, setItem() {} };
  let resolveSolve;
  const metric = { metricKey: 'fixture', labelByLang: { cn: '测试目标' } };
  const problem = { positions: [], goals: [], metrics: [metric], baselineValues: {}, baselineScaled: {}, context: {} };
  const api = async path => {
    if (path === '/api/upgrade/inspect') return { problem, metrics: [metric], positionPotentials: [] };
    if (path.startsWith('/api/upgrade/metrics?q=')) return { items: [{ metricKey: 'remote', labelByLang: { cn: '远程词条' } }] };
    if (path === '/api/upgrade/solve') return new Promise(resolve => { resolveSolve = resolve; });
    throw new Error(`unexpected API call ${path}`);
  };
  try {
    const planner = setupUpgradePlanner({
      $: () => host, api, make, getLang: () => 'cn', getBuild: () => null,
      getReference: () => null, hideTooltip() {},
    });
    await planner.open({ mode: 'manual', prefillGoal: { metricKey: 'fixture', target: 20 } });
    await new Promise(resolve => setImmediate(resolve));

    const search = host.querySelector('.upg-metric-search');
    search.value = '远程词条';
    await search.dispatch('input');
    assert.equal(host.querySelector('.upg-metric-results').children[0].children[0].textContent, '远程词条');

    const solving = host.querySelector('#upg-solve-btn').dispatch('click');
    const goal = host.querySelector('.upg-goal-num');
    goal.value = '35';
    goal.dispatch('input');
    resolveSolve({ problem, solution: { plans: [], proofs: {}, stats: {} } });
    await solving;
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(host.querySelector('#upg-stale-banner'));
  } finally {
    Object.assign(globalThis, oldGlobals);
  }
});

test('result table computes net change from the displayed worst-case total', async () => {
  const source = await readFile(new URL('../dist/upgrade-planner-ui.js', import.meta.url), 'utf8');
  const { setupUpgradePlanner } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  const oldGlobals = { document: globalThis.document, Option: globalThis.Option, localStorage: globalThis.localStorage };
  const host = new Element();
  const make = (tag, className = '', text = '') => new Element(tag, className, text);
  globalThis.document = { createElementNS: (_, tag) => new Element(tag) };
  globalThis.Option = class extends Element { constructor(label, value) { super('option', '', label); this.value = value; } };
  globalThis.localStorage = { getItem() { return JSON.stringify({ manual: {
    baselineMode: 'fixed_plus_positions', fixedContributions: { fixture: 0 }, currentTotal: {},
    positions: [{ positionId: 'R', slotKey: 'Ring 1', slug: 'Rings', baseName: 'Iron Ring', itemLevel: 82, contributions: { fixture: 0 } }],
  } }); }, setItem() {} };
  const metric = { metricKey: 'fixture', labelByLang: { cn: '测试目标' } };
  const problem = { positions: [], goals: [], metrics: [metric], baselineValues: {}, baselineScaled: {}, context: {} };
  const api = async path => {
    if (path === '/api/upgrade/inspect') return { problem, metrics: [metric], positionPotentials: [] };
    if (path === '/api/upgrade/solve') return { problem, solution: { plans: [{
      planId: 'p', changedPositionCount: 1, difficulty: {},
      validated: { changedPositionCount: 1, positions: [], metrics: [{ metricKey: 'fixture', before: 0, target: 20, after: 75, worstCaseAfter: 61, netChange: 75, shortfall: 0 }] },
    }], proofs: {}, stats: {} } };
    throw new Error(`unexpected API call ${path}`);
  };
  try {
    const planner = setupUpgradePlanner({ $: () => host, api, make, getLang: () => 'cn', getBuild: () => null, getReference: () => null, hideTooltip() {} });
    await planner.open({ mode: 'manual', prefillGoal: { metricKey: 'fixture', target: 20 } });
    await new Promise(resolve => setImmediate(resolve));
    await host.querySelector('#upg-solve-btn').dispatch('click');
    const row = host.querySelector('.upg-metric-table').children[1].children[0];
    assert.equal(row.children[3].textContent, '61');
    assert.equal(row.children[4].textContent, '+61');
  } finally {
    Object.assign(globalThis, oldGlobals);
  }
});

test('blank manual planning requires entered baseline and old item values, including explicit zero', async () => {
  const source = await readFile(new URL('../dist/upgrade-planner-ui.js', import.meta.url), 'utf8');
  const { setupUpgradePlanner } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  const oldGlobals = { document: globalThis.document, Option: globalThis.Option, localStorage: globalThis.localStorage };
  const host = new Element();
  const make = (tag, className = '', text = '') => new Element(tag, className, text);
  globalThis.document = { createElementNS: (_, tag) => new Element(tag) };
  globalThis.Option = class extends Element {
    constructor(label, value) { super('option', '', label); this.value = value; }
  };
  globalThis.localStorage = { getItem() { return null; }, setItem() {} };
  const metric = { metricKey: 'fixture', labelByLang: { cn: '测试目标' } };
  let latestSolve = null;
  const notices = [];
  const api = async (path, options = {}) => {
    if (path === '/api/upgrade/inspect') {
      const { problemInput } = JSON.parse(options.body);
      return { metrics: [metric], positionPotentials: [], problem: {
        positions: problemInput.positions.map(position => ({ ...position, locked: false })),
        goals: [], metrics: [metric], baselineValues: {}, baselineScaled: {}, context: {},
      } };
    }
    if (path.startsWith('/api/upgrade/metrics?q=')) return { items: [metric] };
    if (path === '/api/upgrade/solve') {
      latestSolve = JSON.parse(options.body);
      return { problem: { metrics: [] }, solution: { plans: [], proofs: {}, stats: {} } };
    }
    throw new Error(`unexpected API call ${path}`);
  };
  const tick = () => new Promise(resolve => setImmediate(resolve));
  try {
    const planner = setupUpgradePlanner({
      $: () => host, api, make, art: () => new Element(), getLang: () => 'cn',
      getBuild: () => null, getReference: () => null, hideTooltip() {}, onNotice: message => notices.push(message),
    });
    await planner.open({ mode: 'manual', prefillGoal: { metricKey: 'fixture', target: 20 } });
    await tick();
    assert.equal(host.querySelector('.upg-slot-card'), null);
    host.querySelector('#upg-solve-btn').dispatch('click');
    assert.equal(latestSolve, null);
    assert.ok(notices.length);

    const addSlot = host.querySelector('.upg-pos-controls').children.find(child => child.textContent.includes('新增手工槽位'));
    addSlot.dispatch('click');
    await tick();
    let slot = host.querySelector('.upg-slot-card');
    const base = slot.querySelector('.upg-manual-base');
    assert.equal(base.value, '');
    base.value = 'Iron Ring';
    base.dispatch('change');
    await tick();
    slot = host.querySelector('.upg-slot-card');
    const level = slot.querySelector('.upg-manual-slot-bar').querySelector('.upg-mini-num');
    assert.equal(level.value, '');
    level.value = '82';
    level.dispatch('change');
    await tick();

    async function addMetric(editor, value) {
      const search = editor.querySelector('.upg-manual-metric-search');
      search.value = '测试目标';
      await search.dispatch('input');
      editor.querySelector('.upg-metric-results').children[0].dispatch('mousedown');
      await tick();
      const currentEditor = value === 0
        ? host.querySelector('.upg-slot-card').querySelector('.upg-manual-metrics')
        : host.querySelector('.upg-manual-box').querySelector('.upg-manual-metrics');
      const input = currentEditor.querySelector('.upg-mini-num');
      input.value = String(value);
      input.dispatch('change');
      await tick();
    }
    await addMetric(host.querySelector('.upg-manual-box').querySelector('.upg-manual-metrics'), 10);
    host.querySelector('#upg-solve-btn').dispatch('click');
    assert.equal(latestSolve, null);
    await addMetric(host.querySelector('.upg-slot-card').querySelector('.upg-manual-metrics'), 0);
    await host.querySelector('#upg-solve-btn').dispatch('click');
    assert.equal(latestSolve.problemInput.fixedContributions.fixture, 10);
    assert.equal(latestSolve.problemInput.positions[0].currentItem.contributions.fixture, 0);
  } finally {
    Object.assign(globalThis, oldGlobals);
  }
});
