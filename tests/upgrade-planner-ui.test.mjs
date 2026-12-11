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
  remove() { this.parent.children = this.parent.children.filter(child => child !== this); }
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

test('build workspace merges selected items and links target and gain without repeated inspection', async () => {
  const source = await readFile(new URL('../dist/upgrade-planner-ui.js', import.meta.url), 'utf8');
  const { setupUpgradePlanner } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  const oldGlobals = { document: globalThis.document, Option: globalThis.Option, localStorage: globalThis.localStorage };
  const host = new Element();
  const make = (tag, className = '', text = '') => new Element(tag, className, text);
  globalThis.document = { createElementNS: (_, tag) => new Element(tag) };
  globalThis.Option = class extends Element { constructor(label, value) { super('option', '', label); this.value = value; } };
  const staleGoal = { metricKey: 'stat:Str:flat:global', mode: 'delta', delta: 20 };
  globalThis.localStorage = { getItem(key) {
    return key === 'poe2_upgrade_planner_draft_v1' ? JSON.stringify({ goals: [staleGoal] }) : null;
  }, setItem() {} };
  const metric = { metricKey: 'life', labelByLang: { cn: '最大生命' }, direction: 'higher_is_better' };
  const strength = { metricKey: staleGoal.metricKey, labelByLang: { cn: '力量' }, direction: 'higher_is_better' };
  const problem = {
    positions: [
      { positionId: 'body', positionKind: 'equipment', slotKey: 'Body Armour', currentItem: { instanceId: 'item:1', title: '甲', contributions: { life: 30 }, affixes: [{ modId: 'Life1', lockComponents: [{ metricKey: 'life', minValue: 30 }] }] } },
      { positionId: 'jewel', positionKind: 'jewel', slotKey: 'Jewel 1', currentItem: { instanceId: 'item:2', title: '珠', contributions: { life: 15 }, affixes: [] } },
    ],
    goals: [], metrics: [metric, strength], baselineValues: { life: 100 }, baselineScaled: { life: 1000000 },
    metricPolicies: { life: 'guard' }, context: {},
  };
  let inspectCount = 0;
  let solveInput;
  let workspace;
  let workspaceState;
  const api = async (path, options) => {
    if (path === '/api/upgrade/inspect') {
      inspectCount++;
      const request = JSON.parse(options.body);
      assert.equal(request.includePositionPotentials, false);
      assert.equal(request.problemInput.sourceMask.tree, false);
      assert.deepEqual(request.problemInput.goals, []);
      const contextProblem = request.problemInput.weaponSet === 2 ? {
        ...problem, baselineValues: { ...problem.baselineValues, [strength.metricKey]: 0 },
      } : problem;
      return { problem: contextProblem, metrics: [metric, strength], positionPotentials: [] };
    }
    if (path === '/api/upgrade/solve') {
      solveInput = JSON.parse(options.body).problemInput;
      return { problem, solution: { plans: [], proofs: {}, stats: {} } };
    }
    throw new Error(`unexpected API call ${path}`);
  };
  try {
    const planner = setupUpgradePlanner({
      $: () => host, api, make, art: () => new Element(), getLang: () => 'cn',
      getBuild: () => ({ slot: 'guide' }), getReference: () => null, getWeaponSet: () => 1,
      getModifierSources: () => ({ equipment: true, tree: true, jewel: true }), hideTooltip() {},
      onWorkspaceRender: (node, state) => { workspace = node; workspaceState = state; },
    });
    await planner.open({ mode: 'build' });
    assert.match(workspace.querySelector('.upg-paused-goal').children[0].textContent, /力量.*没有可计算的基线值/);
    assert.deepEqual(workspaceState.selectedIds, ['body']);
    planner.togglePosition('Body Armour');
    assert.deepEqual(workspaceState.selectedIds, ['body']);
    workspace.querySelector('.upg-workspace-jewels').children[0].dispatch('click');
    assert.equal(workspace.querySelector('.planner-check').textContent, '✓');
    const row = workspace.querySelector('.upg-workspace-row');
    const poolRow = workspace.querySelector('.upg-pool-row');
    assert.equal(poolRow.children[1].textContent, '+45');
    assert.equal(row.dataset.rowKey, poolRow.dataset.rowKey);
    const target = row.children[2];
    const gain = poolRow.children[2];
    const lock = row.children[3];
    assert.equal(lock.title, '未锁定：点击锁定当前总值');
    target.value = '120'; target.dispatch('input');
    assert.equal(gain.value, 20);
    assert.match(lock.className, /is-locked/);
    assert.match(lock.title, /不得低于 120.*清空目标/);
    gain.value = '0'; gain.dispatch('input');
    assert.equal(target.value, 100);
    assert.match(lock.title, /不得低于 100.*清空目标/);
    gain.value = ''; gain.dispatch('input');
    assert.equal(target.value, '');
    assert.equal(lock.title, '未锁定：点击锁定当前总值');
    lock.dispatch('click');
    assert.match(lock.title, /不得低于 100 · 点击解锁$/);
    assert.equal(gain.value, '');
    lock.dispatch('click');
    assert.equal(lock.title, '未锁定：点击锁定当前总值');
    gain.value = '35'; gain.dispatch('input');
    assert.equal(target.value, 135);
    assert.match(lock.title, /不得低于 135/);
    lock.dispatch('click');
    assert.equal(target.value, '');
    assert.equal(gain.value, '');
    assert.equal(lock.title, '未锁定：点击锁定当前总值');
    target.value = '135'; target.dispatch('input');
    const affixCheckbox = workspace.querySelector('.upg-affix-lock-row').children[0];
    affixCheckbox.checked = true;
    affixCheckbox.dispatch('change');
    assert.equal(inspectCount, 1);
    await workspace.querySelector('#upg-solve-btn').dispatch('click');
    assert.deepEqual(solveInput.swappablePositionIds, ['body', 'jewel']);
    assert.deepEqual(solveInput.goals, [{ type: 'metric', metricKey: 'life', mode: 'absolute', target: 135 }]);
    assert.deepEqual(solveInput.guardOnlyKeys, []);
    assert.deepEqual(solveInput.guards, []);
    assert.deepEqual(solveInput.affixLocks, [{ positionId: 'body', affixKey: 'Life1:0', affixIndex: 0, instanceId: 'item:1', enabled: true, preserveCurrent: true }]);
    assert.equal(inspectCount, 1);
    await planner.setWeaponSet(2);
    assert.equal(workspace.querySelector('.upg-paused-goals'), null);
    const restoredLock = workspace.querySelector('.upg-workspace-guard');
    assert.match(restoredLock.title, /不得低于 135/);
    restoredLock.dispatch('click');
    restoredLock.dispatch('click');
    await workspace.querySelector('#upg-solve-btn').dispatch('click');
    assert.deepEqual(solveInput.goals, [staleGoal]);
    assert.deepEqual(solveInput.guards, [{ metricKey: 'life', floorValue: 100 }]);
  } finally {
    Object.assign(globalThis, oldGlobals);
  }
});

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
