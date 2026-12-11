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
      { positionId: 'body', positionKind: 'equipment', slotKey: 'Body Armour', currentItem: { instanceId: 'item:1', title: '甲', contributions: { life: 30 }, affixes: [{ modId: 'Life1', lockComponents: [{ metricKey: 'life', minValue: 30 }] }], unmodeledEffects: [{ text: '特殊护甲机制' }] } },
      { positionId: 'jewel', positionKind: 'jewel', slotKey: 'Jewel 1', currentItem: { instanceId: 'item:2', title: '珠', contributions: { life: 15 }, affixes: [], unmodeledEffects: [{ text: '特殊珠宝机制' }] } },
    ],
    goals: [], metrics: [metric, strength], baselineValues: { life: 100 }, baselineScaled: { life: 1000000 },
    metricPolicies: { life: 'guard' }, context: {},
  };
  let inspectCount = 0;
  let solveInput;
  let solveRequest;
  const newMetric = { metricKey: 'stat:Mana:flat:global', kind: 'numeric', direction: 'higher_is_better', scope: { locality: 'global' }, labelByLang: { cn: '最大魔力' } };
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
      solveRequest = JSON.parse(options.body);
      solveInput = solveRequest.problemInput;
      return { problem, solution: { plans: [], proofs: {}, stats: {} } };
    }
    if (path.startsWith('/api/upgrade/metrics?q=')) return { items: [newMetric] };
    throw new Error(`unexpected API call ${path}`);
  };
  try {
    const planner = setupUpgradePlanner({
      $: () => host, api, make, art: () => new Element(), getLang: () => 'cn',
      getBuild: () => ({ slot: 'guide', modifierLedger: { rows: [], categories: [] } }), getReference: () => null, getWeaponSet: () => 1,
      getModifierSources: () => ({ equipment: true, tree: true, jewel: true }), hideTooltip() {},
      onWorkspaceRender: (node, state) => { workspace = node; workspaceState = state; },
    });
    await planner.open({ mode: 'build' });
    assert.equal(host.querySelector('.upg-goals-sec'), null);
    assert.equal(host.querySelector('.upg-positions-sec'), null);
    assert.equal(host.querySelector('.upg-advanced'), null);
    assert.ok(workspace.querySelector('.upg-workspace-options'));
    assert.equal(workspace.querySelector('.upg-workspace-review').children.length, 2);
    assert.match(workspace.querySelector('.upg-paused-goal').children[0].textContent, /力量.*没有可计算的基线值/);
    assert.deepEqual(workspaceState.selectedIds, ['body']);
    planner.togglePosition('Body Armour');
    assert.deepEqual(workspaceState.selectedIds, ['body']);
    workspace.querySelector('.upg-workspace-jewels').children[0].dispatch('click');
    assert.equal(workspace.querySelector('.upg-workspace-review').children.length, 3);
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

    await planner.setSearch('最大魔力');
    const newRow = workspace.querySelector('.upg-workspace-row');
    assert.equal(newRow.dataset.rowKey, newMetric.metricKey);
    assert.equal(newRow.children[1].textContent, '0');
    assert.equal(newRow.children[2].disabled, false);
    newRow.children[2].value = '50';
    newRow.children[2].dispatch('input');
    await planner.setSearch('');
    const allRows = workspace.querySelector('.upg-workspace-list').children;
    assert.ok(allRows.some(row => row.dataset.rowKey === newMetric.metricKey && row.children[2].value === 50));
    const options = workspace.querySelector('.upg-workspace-options');
    const base = options.querySelector('.compact-select');
    base.value = 'original_only'; base.dispatch('change');
    const max = options.querySelector('.upg-mini-num');
    max.value = '1'; max.dispatch('input');
    await workspace.querySelector('#upg-solve-btn').dispatch('click');
    assert.ok(solveInput.goals.some(goal => goal.metricKey === newMetric.metricKey && goal.target === 50));
    assert.equal(solveRequest.catalogOptions.baseMode, 'original_only');
    assert.equal(solveRequest.searchLimits.maxChangedPositions, 1);
    assert.equal(inspectCount, 2);
  } finally {
    Object.assign(globalThis, oldGlobals);
  }
});

test('saved triple-resistance and reference targets remain editable in the graphical workspace', async () => {
  const source = await readFile(new URL('../dist/upgrade-planner-ui.js', import.meta.url), 'utf8');
  const { setupUpgradePlanner } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  const oldGlobals = { document: globalThis.document, Option: globalThis.Option, localStorage: globalThis.localStorage };
  const host = new Element();
  const make = (tag, className = '', text = '') => new Element(tag, className, text);
  globalThis.document = { createElementNS: (_, tag) => new Element(tag) };
  globalThis.Option = class extends Element { constructor(label, value) { super('option', '', label); this.value = value; } };
  const resistKeys = ['stat:FireResist:points:global', 'stat:ColdResist:points:global', 'stat:LightningResist:points:global'];
  const referenceGoal = { metricKey: 'life', mode: 'reference_plus', delta: 5 };
  const goals = [{ type: 'tripleResist', metricKey: 'tripleResist', mode: 'absolute', target: 75 }, referenceGoal];
  globalThis.localStorage = { getItem(key) {
    return key === 'poe2_upgrade_planner_draft_v1' ? JSON.stringify({ goals }) : null;
  }, setItem() {} };
  const metrics = [...resistKeys, 'life'].map(metricKey => ({ metricKey, kind: 'numeric', direction: 'higher_is_better' }));
  const current = { rowKey: 'life', kind: 'numeric', filteredValue: 100, hasActiveSources: true };
  const reference = { rowKey: 'life', kind: 'numeric', filteredValue: 140, hasActiveSources: true };
  const problem = {
    positions: [{ positionId: 'body', positionKind: 'equipment', currentItem: { instanceId: 'item:1', contributions: { life: 30 } } }],
    goals: [], metrics, baselineValues: { life: 100, ...Object.fromEntries(resistKeys.map(key => [key, 40])) },
    context: {},
  };
  let workspace;
  let solveInput;
  try {
    const planner = setupUpgradePlanner({
      $: () => host,
      api: async (path, options) => {
        if (path === '/api/upgrade/inspect') return { problem, metrics };
        if (path === '/api/upgrade/solve') {
          solveInput = JSON.parse(options.body).problemInput;
          return { problem, solution: { plans: [], proofs: {}, stats: {} } };
        }
        throw new Error(`unexpected API call ${path}`);
      },
      make, art: () => new Element(), getLang: () => 'cn',
      getBuild: () => ({ slot: 'guide', modifierLedger: { rows: [current] } }),
      getReference: () => ({ slot: 'guide-reference', modifierLedger: { rows: [reference] } }),
      getWeaponSet: () => 1, projectLedgerRow: row => row, hideTooltip() {},
      onWorkspaceRender: node => { workspace = node; },
    });
    await planner.open({ mode: 'build' });
    const rows = workspace.querySelector('.upg-workspace-list').children;
    for (const key of resistKeys) {
      const row = rows.find(entry => entry.dataset.rowKey === key);
      assert.equal(row.children[2].value, 75);
      assert.match(row.children[3].title, /不得低于 75/);
    }
    assert.equal(rows.find(entry => entry.dataset.rowKey === 'life').children[2].value, 145);
    rows.find(entry => entry.dataset.rowKey === resistKeys[0]).children[3].dispatch('click');
    await workspace.querySelector('#upg-solve-btn').dispatch('click');
    assert.deepEqual(solveInput.goals.map(goal => goal.metricKey), [...resistKeys.slice(1), 'life']);
    assert.deepEqual(solveInput.goals.at(-1), referenceGoal);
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

test('dual entry guard policies, decoupled sub-source locking, source preservation, and inspect retry recovery', async () => {
  const source = await readFile(new URL('../dist/upgrade-planner-ui.js', import.meta.url), 'utf8');
  const { setupUpgradePlanner } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  const oldGlobals = { document: globalThis.document, Option: globalThis.Option, localStorage: globalThis.localStorage };
  const host = new Element();
  const make = (tag, className = '', text = '') => new Element(tag, className, text);
  globalThis.document = { createElementNS: (_, tag) => new Element(tag) };
  globalThis.Option = class extends Element { constructor(label, value) { super('option', '', label); this.value = value; } };
  globalThis.localStorage = { getItem() { return null; }, setItem() {} };

  const spellKey = 'mod:spell_damage_inc:increased:%:global|perm';
  const spellMeta = { metricKey: spellKey, kind: 'numeric', direction: 'higher_is_better', unit: '%', labelByLang: { cn: '法术伤害' } };
  const lifeKey = 'life';
  const lifeMeta = { metricKey: lifeKey, kind: 'numeric', direction: 'higher_is_better', labelByLang: { cn: '最大生命' } };
  const coldKey = 'stat:ColdResist:points:global';
  const coldMeta = { metricKey: coldKey, kind: 'numeric', direction: 'higher_is_better', unit: '%', labelByLang: { cn: '冰冷抗性' } };
  const zeroKey = 'stat:Mana:flat:global';
  const zeroMeta = { metricKey: zeroKey, kind: 'numeric', direction: 'higher_is_better', labelByLang: { cn: '最大魔力' } };

  const spellRow = {
    rowKey: spellKey,
    kind: 'numeric',
    hasActiveSources: true,
    filteredValue: 200,
    filteredGroups: {
      equipment: {
        sources: [
          { sourceKey: 'item:w1:0', slotKey: 'Weapon 1', rawValue: 120, effectiveValue: 120 },
          { sourceKey: 'item:a1:0', slotKey: 'Amulet', rawValue: 50, effectiveValue: 50 },
        ],
      },
      jewel: { sources: [] },
      tree: { sources: [{ sourceKey: 'tree:n1', rawValue: 30, effectiveValue: 30 }] },
    },
  };
  const itemMetaKey = 'mod:+1 prefix modifier allowed:points:flat:global|perm';
  const itemMetaRow = {
    rowKey: itemMetaKey,
    kind: 'numeric',
    hasActiveSources: true,
    filteredValue: 1,
    scope: { locality: 'global', conditional: false, itemMeta: true },
    labelByLang: { cn: '允许的前缀 +1', tw: '允許前綴 +1', en: '+1 Prefix Modifier allowed' },
    filteredGroups: {
      equipment: { sources: [{ sourceKey: 'item:a1:m0', slotKey: 'Amulet', rawValue: 1, effectiveValue: 1 }] },
      jewel: { sources: [] },
      tree: { sources: [] },
    },
  };
  const baseProblem = {
    positions: [
      { positionId: 'weapon', positionKind: 'equipment', slotKey: 'Weapon 1', currentItem: { instanceId: 'item:w1', title: '法杖', contributions: { [spellKey]: 120 } } },
      { positionId: 'amulet', positionKind: 'equipment', slotKey: 'Amulet', currentItem: { instanceId: 'item:a1', title: '项链', contributions: { [spellKey]: 50 } } },
      { positionId: 'jewel1', positionKind: 'jewel', slotKey: 'Jewel 1', currentItem: { instanceId: 'item:j1', title: '蓝玉', contributions: { [lifeKey]: 20 } } },
    ],
    goals: [],
    metrics: [spellMeta, lifeMeta, coldMeta, zeroMeta],
    baselineValues: { [spellKey]: 200, [lifeKey]: 100, [coldKey]: 70, [zeroKey]: 0 },
    baselineScaled: { [spellKey]: 2000000, [lifeKey]: 1000000, [coldKey]: 700000, [zeroKey]: 0 },
    metricPolicies: { [spellKey]: 'guard', [lifeKey]: 'guard', [coldKey]: 'guard', [zeroKey]: 'allow_loss' },
    context: {},
  };

  let failCallsRemaining = 2;
  let lastSolve = null;
  let workspace = null;
  const notices = [];
  const api = async (path, options = {}) => {
    if (path === '/api/upgrade/inspect') {
      if (failCallsRemaining > 0) {
        failCallsRemaining--;
        throw new Error('模拟检查失败');
      }
      const req = JSON.parse(options.body);
      const positions = baseProblem.positions.map(pos => {
        if (pos.positionKind === 'jewel' && !req.problemInput.sourceMask.jewel) {
          return { ...pos, lockReason: 'source_excluded' };
        }
        return pos;
      });
      return {
        problem: {
          ...baseProblem,
          positions,
          metricPolicies: { [spellKey]: 'allow_loss', [lifeKey]: 'allow_loss', [coldKey]: 'allow_loss', [zeroKey]: 'allow_loss' },
        },
        metrics: [spellMeta, lifeMeta, coldMeta, zeroMeta],
        positionPotentials: [],
      };
    }
    if (path === '/api/upgrade/solve') {
      lastSolve = JSON.parse(options.body).problemInput;
      return { problem: baseProblem, solution: { plans: [], proofs: {}, stats: {} } };
    }
    throw new Error(`unexpected API call ${path}`);
  };

  try {
    const planner = setupUpgradePlanner({
      $: () => host,
      api,
      make,
      art: () => new Element(),
      getLang: () => 'cn',
      getBuild: () => ({ slot: 'guide', modifierLedger: { rows: [spellRow, itemMetaRow], categories: [] } }),
      getReference: () => null,
      getWeaponSet: () => 1,
      getModifierSources: () => ({ equipment: true, tree: true, jewel: true }),
      projectLedgerRow: (row, mask) => ({
        ...row,
        filteredGroups: {
          equipment: mask.equipment ? row.filteredGroups.equipment : { sources: [] },
          jewel: mask.jewel ? row.filteredGroups.jewel : { sources: [] },
          tree: mask.tree ? row.filteredGroups.tree : { sources: [] },
        },
      }),
      shouldIncludeFilteredRow: r => Boolean(r?.hasActiveSources),
      hideTooltip() {},
      onNotice: msg => notices.push(msg),
      onWorkspaceRender: node => { workspace = node; },
    });

    // 1. inspectError shows retry panel instead of stuck loading text
    await planner.open({ mode: 'build', entry: 'toolbar' });
    const errBox = workspace.querySelector('.upg-inspect-error');
    assert.ok(errBox, 'Expected error notice on inspect failure');
    assert.match(errBox.children[0].textContent, /模拟检查失败/);
    await errBox.querySelector('.upg-mini-btn').dispatch('click');

    // 2. Toolbar entry starts with 仅保底已锁 (guardOnlyKeys = [])
    let overlay = planner.getPlanningOverlay();
    assert.equal(overlay.getRowState(spellKey).lockedState, 'unlocked');
    assert.equal(overlay.getRowState(lifeKey).lockedState, 'unlocked');

    // Select Amulet and Jewel 1 in addition to default Weapon 1
    planner.togglePosition('amulet');
    planner.togglePosition('jewel1');

    // 3. Turn jewel source off then back on -> jewel1 selection is preserved
    await planner.setSource('jewel', false);
    await planner.setSource('jewel', true);

    // 4. Decoupled sub-source locking: lock Weapon 1 (120) of 170 swappable out of 200 baseline -> floor = 150 (partial)
    overlay = planner.getPlanningOverlay();
    overlay.onTargetInput(lifeKey, '120');
    overlay.onToggleSubSourceLock(spellKey, { sourceKey: 'item:w1:0', slotKey: 'Weapon 1', effectiveValue: 120 });
    overlay = planner.getPlanningOverlay();
    const stPartial = overlay.getRowState(spellKey);
    assert.equal(stPartial.lockedState, 'partial');
    assert.equal(stPartial.threshold, 150);
    await workspace.querySelector('#upg-solve-btn').dispatch('click');
    assert.ok(lastSolve.swappablePositionIds.includes('jewel1'), 'Jewel position should stay selected after source toggle off/on');
    assert.deepEqual(lastSolve.guards.find(g => g.metricKey === spellKey), { metricKey: spellKey, floorValue: 150 });

    // Lock second swappable source Amulet -> full baseline lock (200)
    overlay.onToggleSubSourceLock(spellKey, { sourceKey: 'item:a1:0', slotKey: 'Amulet', effectiveValue: 50 });
    overlay = planner.getPlanningOverlay();
    assert.equal(overlay.getRowState(spellKey).lockedState, 'full');
    assert.equal(overlay.getRowState(spellKey).threshold, 200);

    // First toggle summary lock unlocks from full, second locks it again (`explicitGuards[key] = 200`); deselecting Weapon 1 must PRESERVE it!
    overlay.onToggleSummaryLock(spellKey);
    overlay.onToggleSummaryLock(spellKey);
    overlay = planner.getPlanningOverlay();
    assert.equal(overlay.getRowState(spellKey).lockedState, 'full');
    assert.equal(overlay.isSubSourceLocked(spellKey, { sourceKey: 'item:w1:0' }), true);
    planner.togglePosition('weapon');
    overlay = planner.getPlanningOverlay();
    assert.equal(overlay.getRowState(spellKey).lockedState, 'full');
    assert.equal(overlay.getRowState(spellKey).threshold, 200);
    planner.togglePosition('weapon');

    // Toggle summary lock clears it to unlocked, then clear life goal so life has no explicit goal
    overlay.onToggleSummaryLock(spellKey);
    overlay.onTargetInput(lifeKey, '');
    overlay = planner.getPlanningOverlay();
    assert.equal(overlay.getRowState(spellKey).lockedState, 'unlocked');
    assert.equal(overlay.getRowState(lifeKey).lockedState, 'unlocked');

    // P2 #5: itemMetaRow (+1 Prefix Modifier allowed) stays excluded from pool and cannot be planned/locked
    assert.equal(overlay.poolKeys.includes(itemMetaKey), false);
    assert.equal(overlay.getRowState(itemMetaKey).canPlan, false);
    assert.equal(overlay.getRowState(itemMetaKey).lockDisabled, true);

    // 5. Clicking row_goal when user already configured allowLossKeys/toolbar policy PRESERVES existing configuration!
    await planner.open({
      mode: 'build',
      entry: 'row_goal',
      prefillGoal: { metricKey: spellKey, mode: 'delta', delta: 20 },
    });
    overlay = planner.getPlanningOverlay();
    assert.equal(workspace.querySelector('.upg-guard-seg'), null);
    assert.equal(overlay.getRowState(spellKey).lockedState, 'full');
    assert.equal(overlay.getRowState(lifeKey).lockedState, 'unlocked'); // preserved user's earlier unlock!
    await workspace.querySelector('#upg-solve-btn').dispatch('click');
    assert.deepEqual(lastSolve.guardOnlyKeys, []);
    assert.ok(lastSolve.allowLossKeys.includes(lifeKey));

    // 6. Fresh row_goal session: defaults non-zero existing metrics to full lock (even with stale allow_loss),
    //    never auto-locks zero-baseline rows (zeroKey), and preserves subsequent edits across a 2nd row_goal click!
    const freshHost = new Element();
    let freshSolve = null;
    let freshWorkspace = null;
    const freshPlanner = setupUpgradePlanner({
      $: () => freshHost,
      api: async (path, options = {}) => {
        if (path === '/api/upgrade/inspect') {
          return {
            problem: {
              ...baseProblem,
              metricPolicies: { [spellKey]: 'allow_loss', [lifeKey]: 'allow_loss', [coldKey]: 'allow_loss', [zeroKey]: 'allow_loss' },
            },
            metrics: [spellMeta, lifeMeta, coldMeta, zeroMeta],
            positionPotentials: [],
          };
        }
        if (path === '/api/upgrade/solve') {
          freshSolve = JSON.parse(options.body).problemInput;
          return { problem: baseProblem, solution: { plans: [], proofs: {}, stats: {} } };
        }
        throw new Error(`unexpected API call ${path}`);
      },
      make,
      art: () => new Element(),
      getLang: () => 'cn',
      getBuild: () => ({ slot: 'guide', modifierLedger: { rows: [spellRow], categories: [] } }),
      getReference: () => null,
      getWeaponSet: () => 1,
      hideTooltip() {},
      onWorkspaceRender: node => { freshWorkspace = node; },
    });
    await freshPlanner.open({
      mode: 'build',
      entry: 'row_goal',
      prefillGoal: { metricKey: spellKey, mode: 'delta', delta: 20 },
    });
    let fOverlay = freshPlanner.getPlanningOverlay();
    assert.equal(fOverlay.getRowState(spellKey).lockedState, 'full');
    assert.equal(fOverlay.getRowState(lifeKey).lockedState, 'full');
    assert.equal(fOverlay.getRowState(lifeKey).threshold, 100);
    assert.equal(fOverlay.getRowState(zeroKey).lockedState, 'unlocked'); // 0-baseline row stays unlocked!

    // User unlocks lifeKey and adds an explicit guard on coldKey (60%), then clicks a 2nd +goal (`row_goal`) -> config must NOT be wiped!
    fOverlay.onToggleSummaryLock(lifeKey);
    await freshPlanner.open({
      mode: 'build',
      entry: 'row_goal',
      prefillGoal: { metricKey: coldKey, mode: 'delta', delta: 10 },
    });
    fOverlay = freshPlanner.getPlanningOverlay();
    assert.equal(fOverlay.getRowState(lifeKey).lockedState, 'unlocked');
    assert.equal(fOverlay.getRowState(spellKey).goalTarget, 220);
    assert.equal(fOverlay.getRowState(coldKey).goalTarget, 80);
    assert.equal(fOverlay.getRowState(zeroKey).lockedState, 'unlocked');
    await freshWorkspace.querySelector('#upg-solve-btn').dispatch('click');
    assert.equal(freshSolve.guardOnlyKeys, null);
    assert.ok(freshSolve.allowLossKeys.includes(lifeKey));
    assert.equal(freshSolve.goals.length, 2);

    // P2: Standalone manual mode renders .upg-positions-sec without .upg-guard-seg
    const standaloneHost = new Element();
    const standalonePlanner = setupUpgradePlanner({
      $: () => standaloneHost,
      api: async path => path === '/api/upgrade/inspect'
        ? { problem: { positions: [], goals: [], metrics: [spellMeta, lifeMeta], baselineValues: {}, baselineScaled: {}, context: {} }, metrics: [spellMeta, lifeMeta], positionPotentials: [] }
        : { problem: baseProblem, solution: { plans: [], proofs: {}, stats: {} } },
      make,
      art: () => new Element(),
      getLang: () => 'cn',
      getBuild: () => null,
      getReference: () => null,
      getWeaponSet: () => 1,
      hideTooltip() {},
    });
    await standalonePlanner.open({ mode: 'manual' });
    const posSec = standaloneHost.querySelector('.upg-positions-sec');
    assert.ok(posSec, 'Standalone planner should render positions section');
    assert.equal(posSec.querySelector('.upg-guard-seg'), null);
  } finally {
    Object.assign(globalThis, oldGlobals);
  }
});
