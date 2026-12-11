import assert from 'node:assert/strict';
import test from 'node:test';
import { setupModifierPanel } from '../dist/modifier-panel.js';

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

async function enterManualFixture(host, queryLabel = '测试目标') {
  const tick = () => new Promise(resolve => setImmediate(resolve));
  host.querySelector('.upg-pos-controls').children
    .find(child => child.textContent.includes('新增手工槽位')).dispatch('click');
  await tick();
  const base = host.querySelector('.upg-manual-base');
  base.value = 'Iron Ring';
  base.dispatch('change');
  await tick();
  const level = host.querySelector('.upg-manual-slot-bar').querySelector('.upg-mini-num');
  level.value = '82';
  level.dispatch('change');
  await tick();
  for (const isPosition of [false, true]) {
    const editor = () => (isPosition ? host.querySelector('.upg-slot-card') : host.querySelector('.upg-manual-box'))
      .querySelector('.upg-manual-metrics');
    const search = editor().querySelector('.upg-manual-metric-search');
    search.value = queryLabel;
    await search.dispatch('input');
    editor().querySelector('.upg-metric-results').children[0].dispatch('mousedown');
    await tick();
    const input = editor().querySelector('.upg-mini-num');
    input.value = '0';
    input.dispatch('change');
    await tick();
  }
}

test('build workspace merges selected items and links target and gain without repeated inspection', async () => {
  const { setupUpgradePlanner } = await import('../dist/upgrade-planner-ui.js');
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
    assert.equal(workspace.querySelector('.upg-paused-goals'), null, 'Fresh entry discards saved goals');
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
    assert.equal(planner.getPlanningOverlay().getRowState('life').poolValue, 45);
    const target = row.children[2];
    const gain = poolRow.children[2];
    const lock = row.children[3];
    assert.equal(lock.title, '未锁定：点击锁定当前总值');
    target.value = '120'; target.dispatch('input');
    assert.equal(gain.value, 20);
    assert.equal(planner.getPlanningOverlay().getRowState('life').gain, 20);
    assert.match(lock.className, /is-locked/);
    assert.match(lock.title, /不得低于 120.*清空目标/);
    gain.value = '0'; gain.dispatch('input');
    assert.equal(target.value, 100);
    assert.equal(planner.getPlanningOverlay().getRowState('life').gain, 0);
    assert.match(lock.title, /不得低于 100.*清空目标/);
    gain.value = ''; gain.dispatch('input');
    assert.equal(target.value, '');
    assert.equal(planner.getPlanningOverlay().getRowState('life').gain, null);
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
    await planner.open({ mode: 'build', prefillGoal: staleGoal });
    assert.match(workspace.querySelector('.upg-paused-goal').children[0].textContent, /力量.*没有可计算的基线值/);
    await planner.setWeaponSet(2);
    assert.equal(workspace.querySelector('.upg-paused-goals'), null);
    const restoredLock = workspace.querySelector('.upg-workspace-guard');
    assert.match(restoredLock.title, /不得低于 135/);
    restoredLock.dispatch('click');
    restoredLock.dispatch('click');
    await workspace.querySelector('#upg-solve-btn').dispatch('click');
    assert.deepEqual(solveInput.goals.map(({ metricKey, mode, delta }) => ({ metricKey, mode, delta })), [staleGoal]);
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
    assert.equal(inspectCount, 3);
  } finally {
    Object.assign(globalThis, oldGlobals);
  }
});

test('triple-resistance and reference targets added in the current session remain editable', async () => {
  const { setupUpgradePlanner } = await import('../dist/upgrade-planner-ui.js');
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
    assert.ok(workspace.querySelector('.upg-workspace-list').children.every(row => row.children[2].value === ''));
    await planner.open({ mode: 'build', prefillGoal: goals[0] });
    await planner.open({ mode: 'build', prefillGoal: referenceGoal });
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
    const { metricKey, mode, delta } = solveInput.goals.at(-1);
    assert.deepEqual({ metricKey, mode, delta }, referenceGoal);
  } finally {
    Object.assign(globalThis, oldGlobals);
  }
});

test('planner marks in-flight results stale after editing and searches the full metric catalog', async () => {
  const { setupUpgradePlanner } = await import('../dist/upgrade-planner-ui.js');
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
  const api = async (path, options) => {
    if (path === '/api/upgrade/inspect') return {
      problem: { ...problem, positions: JSON.parse(options.body).problemInput.positions }, metrics: [metric], positionPotentials: [],
    };
    if (path.startsWith('/api/upgrade/metrics?q=')) return {
      items: decodeURIComponent(path).includes('测试目标') ? [metric] : [{ metricKey: 'remote', labelByLang: { cn: '远程词条' } }],
    };
    if (path === '/api/upgrade/solve') return new Promise(resolve => { resolveSolve = resolve; });
    throw new Error(`unexpected API call ${path}`);
  };
  try {
    const planner = setupUpgradePlanner({
      $: () => host, api, make, art: () => new Element(), getLang: () => 'cn', getBuild: () => null,
      getReference: () => null, hideTooltip() {},
    });
    await planner.open({ mode: 'manual', prefillGoal: { metricKey: 'fixture', target: 20 } });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(host.querySelector('.upg-slot-card'), null, 'Fresh manual entry clears saved slots');
    await enterManualFixture(host);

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
  const { setupUpgradePlanner } = await import('../dist/upgrade-planner-ui.js');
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
  const manualReviewItems = [{ text: '攻击附加伤害', reason: '请核对物品伤害下限至少为 8' }];
  let wishlistInput;
  const api = async (path, options) => {
    if (path === '/api/upgrade/inspect') return {
      problem: { ...problem, positions: JSON.parse(options.body).problemInput.positions }, metrics: [metric], positionPotentials: [],
    };
    if (path.startsWith('/api/upgrade/metrics?q=')) return { items: [metric] };
    if (path === '/api/upgrade/solve') return { problem, solution: { plans: [{
      planId: 'p', changedPositionCount: 1, difficulty: {},
      validated: { changedPositionCount: 1, tradeReadiness: { overall: 'unmapped' }, positions: [], metrics: [{ metricKey: 'fixture', before: 0, target: 20, after: 75, worstCaseAfter: 61, netChange: 75, shortfall: 0 }] },
    }], proofs: {}, stats: {} }, tradeBatchesByPlan: { p: { items: [{
      positionId: 'R', readiness: 'broad_review', manualReviewItems,
      draft: { baseName: 'Kinetic Ring', stats: [] },
    }] } } };
    if (path === '/api/trade/wishlist/batch') {
      wishlistInput = JSON.parse(options.body);
      return { addedCount: 1 };
    }
    throw new Error(`unexpected API call ${path}`);
  };
  try {
    const planner = setupUpgradePlanner({ $: () => host, api, make, art: () => new Element(), getLang: () => 'cn', getBuild: () => null, getReference: () => null, hideTooltip() {} });
    await planner.open({ mode: 'manual', prefillGoal: { metricKey: 'fixture', target: 20 } });
    await new Promise(resolve => setImmediate(resolve));
    await enterManualFixture(host);
    await host.querySelector('#upg-solve-btn').dispatch('click');
    const row = host.querySelector('.upg-metric-table').children[1].children[0];
    assert.equal(row.children[3].textContent, '61');
    assert.equal(row.children[4].textContent, '+61');
    assert.equal(host.querySelector('.upg-status-badges').children[2].textContent, '需人工复核/宽搜', 'Plan status follows the actual compiled trade batch');
    assert.match(host.querySelector('.upg-manual-rev-list').children[0].textContent, /下限至少为 8/);
    await host.querySelector('.upg-wl-plan-btn').dispatch('click');
    assert.match(wishlistInput.items[0].note, /下限至少为 8/, 'Wishlist export retains the endpoint review reason');
  } finally {
    Object.assign(globalThis, oldGlobals);
  }
});

test('failed search explains per-metric capacity and labels baseline gaps without claiming a closest plan', async () => {
  const { setupUpgradePlanner } = await import('../dist/upgrade-planner-ui.js');
  const oldGlobals = { document: globalThis.document, Option: globalThis.Option, localStorage: globalThis.localStorage };
  const host = new Element();
  const make = (tag, className = '', text = '') => new Element(tag, className, text);
  globalThis.document = { createElementNS: (_, tag) => new Element(tag) };
  globalThis.Option = class extends Element { constructor(label, value) { super('option', '', label); this.value = value; } };
  globalThis.localStorage = { getItem() { return null; }, setItem() {} };
  const crit = { metricKey: 'fixture', labelByLang: { cn: '暴击伤害加成提高' }, unit: '%' };
  const mana = { metricKey: 'mana', labelByLang: { cn: '击杀时恢复魔力' }, unit: '%' };
  const problem = { positions: [], goals: [], metrics: [crit, mana], baselineValues: {}, baselineScaled: {}, context: {} };
  const requirementBounds = [
    { metricKey: 'fixture', before: 106, target: 166, optimisticAfter: 109, shortfallAtBaseline: 60, shortfallAtOptimistic: 57, minimumChangedPositions: null },
    { metricKey: 'mana', before: 2, target: 4, optimisticAfter: 6, shortfallAtBaseline: 2, shortfallAtOptimistic: 0,
      fixedContribution: 0, requiredSelectedContribution: 4, maximumSingleContribution: 2, minimumContributingPositions: 2, minimumChangedPositions: 1 },
  ];
  const proofs = { catalogTruncated: true };
  const api = async (path, options) => {
    if (path === '/api/upgrade/inspect') return {
      problem: { ...problem, positions: JSON.parse(options.body).problemInput.positions }, metrics: [crit, mana], positionPotentials: [],
    };
    if (path.startsWith('/api/upgrade/metrics?q=')) return { items: [crit] };
    if (path === '/api/upgrade/solve') return { problem, solution: { plans: [], proofs, stats: {}, requirementBounds,
      nearMisses: [{ planId: 'k0_keep', changedPositionCount: 0, missingMetrics: [{ metricKey: 'fixture', after: 106, target: 166, shortfall: 60 }] }],
    } };
    throw new Error(`unexpected API call ${path}`);
  };
  const textOf = element => [element.textContent, ...element.children.map(textOf)].join(' ');
  try {
    const planner = setupUpgradePlanner({ $: () => host, api, make, art: () => new Element(), getLang: () => 'cn', getBuild: () => null, getReference: () => null });
    await planner.open({ mode: 'manual', prefillGoal: { metricKey: 'fixture', target: 166 } });
    await new Promise(resolve => setImmediate(resolve));
    await enterManualFixture(host, '暴击伤害加成提高');
    await host.querySelector('#upg-solve-btn').dispatch('click');
    let explanation = textOf(host.querySelector('.upg-nearmiss-box'));
    assert.match(explanation, /部分单项要求已超出当前候选范围/);
    assert.match(explanation, /109%.*仍差 57%/);
    assert.match(explanation, /单件最高 2%，至少 2 件需带有此属性/);
    assert.match(explanation, /至少需更换 1 件/);
    assert.doesNotMatch(explanation, /最接近|k0_keep/);
    assert.equal(host.querySelector('.upg-nearmiss-card'), null, 'Capacity explanations replace the unmodified baseline example');

    requirementBounds[0] = { ...requirementBounds[0], target: 109, shortfallAtBaseline: 3, shortfallAtOptimistic: 0 };
    await host.querySelector('#upg-solve-btn').dispatch('click');
    explanation = textOf(host.querySelector('.upg-nearmiss-box'));
    assert.match(explanation, /尚未找到同时满足全部目标与锁定保底的组合/);
    assert.doesNotMatch(explanation, /部分单项要求已超出/);

    Object.assign(proofs, { catalogTruncated: false, minChanges: 'proven_infeasible' });
    await host.querySelector('#upg-solve-btn').dispatch('click');
    explanation = textOf(host.querySelector('.upg-nearmiss-box'));
    assert.match(explanation, /这些目标与锁定保底无法同时满足/);
  } finally {
    Object.assign(globalThis, oldGlobals);
  }
});

test('blank manual planning requires entered baseline and old item values, including explicit zero', async () => {
  const { setupUpgradePlanner } = await import('../dist/upgrade-planner-ui.js');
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
    planner.close();
    await planner.open({ mode: 'manual' });
    assert.equal(host.querySelector('.upg-slot-card'), null);
    assert.equal(host.querySelector('.upg-goal-num'), null);
    assert.equal(host.querySelector('.upg-proof-bar'), null);
  } finally {
    Object.assign(globalThis, oldGlobals);
  }
});

test('dual entry guard policies, decoupled sub-source locking, source preservation, and inspect retry recovery', async () => {
  const { setupUpgradePlanner } = await import('../dist/upgrade-planner-ui.js');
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

test('source changes keep the panel, selected pool, goals and guard floors in sync and fresh entries reset them', async () => {
  const { setupUpgradePlanner } = await import('../dist/upgrade-planner-ui.js');
  const oldGlobals = { document: globalThis.document, Option: globalThis.Option, localStorage: globalThis.localStorage };
  const host = new Element();
  const make = (tag, className = '', text = '') => new Element(tag, className, text);
  globalThis.document = { createElementNS: (_, tag) => new Element(tag) };
  globalThis.Option = class extends Element { constructor(label, value) { super('option', '', label); this.value = value; } };
  let saved = JSON.stringify({
    goals: [{ metricKey: 'spirit', mode: 'absolute', target: 50 }, { metricKey: 'fire', mode: 'absolute', target: 120 }],
    explicitGuards: { lightning: 112 }, guardOnlyKeys: null,
    swappablePositionIds: ['jewel'], baseMode: 'original_only', maxChangedPositions: 1,
    affixLocksByPos: { body: [{ enabled: true, preserveCurrent: true, instanceId: 'item:body', affixIndex: 0 }] },
  });
  globalThis.localStorage = {
    getItem: key => key === 'poe2_upgrade_planner_draft_v1' ? saved : null,
    setItem: (key, value) => { if (key === 'poe2_upgrade_planner_draft_v1') saved = value; },
  };
  const labels = { spirit: '精魂', fire: '火焰抗性', lightning: '闪电抗性', crit: '暴击伤害加成', es: '能量护盾', mixed: '共有属性', new: '新增属性' };
  const metrics = Object.entries(labels).map(([metricKey, label]) => ({
    metricKey, kind: 'numeric', direction: 'higher_is_better', scope: { locality: 'global' }, labelByLang: { cn: label },
  }));
  const equipment = { spirit: 50, fire: 120, lightning: 112, mixed: 70 };
  const jewel = { crit: 106, es: 80, mixed: 30 };
  const rows = metrics.filter(metric => metric.metricKey !== 'new').map(metric => ({
    ...metric, rowKey: metric.metricKey,
    groups: Object.fromEntries(['equipment', 'jewel', 'tree'].map(type => [type, {
      sources: (type === 'equipment' ? equipment : type === 'jewel' ? jewel : {})[metric.metricKey]
        ? [{ sourceKey: `${type}:${metric.metricKey}`, slotKey: type === 'equipment' ? 'Body Armour' : 'Jewel 1', effectiveValue: (type === 'equipment' ? equipment : jewel)[metric.metricKey] }]
        : [],
    }])),
  }));
  const projectLedgerRow = (row, mask) => {
    const filteredGroups = Object.fromEntries(Object.entries(row.groups).map(([type, group]) => [type, mask[type] ? group : { sources: [] }]));
    const sources = Object.values(filteredGroups).flatMap(group => group.sources);
    return { ...row, filteredGroups, filteredValue: sources.reduce((sum, entry) => sum + entry.effectiveValue, 0), hasActiveSources: sources.length > 0 };
  };
  const positions = [
    { positionId: 'body', slotKey: 'Body Armour', positionKind: 'equipment', currentItem: { instanceId: 'item:body', contributions: equipment } },
    { positionId: 'jewel', slotKey: 'Jewel 1', positionKind: 'jewel', currentItem: { instanceId: 'item:jewel', contributions: jewel } },
  ];
  let workspace;
  let workspaceState;
  let lastSolve;
  let problem;
  let inspectCount = 0;
  const api = async (path, options) => {
    const request = JSON.parse(options.body);
    if (path === '/api/upgrade/inspect') {
      inspectCount++;
      const mask = request.problemInput.sourceMask;
      const baselineValues = Object.fromEntries(rows.map(row => [row.rowKey, projectLedgerRow(row, mask).filteredValue]));
      baselineValues.new = 0;
      problem = {
        metrics, goals: [], baselineValues, context: {},
        positions: positions.map(position => ({ ...position, lockReason: mask[position.positionKind] ? null : 'source_excluded' })),
      };
      return { problem, metrics };
    }
    if (path === '/api/upgrade/solve') {
      lastSolve = request;
      return { problem, solution: { plans: [], proofs: {}, stats: {} } };
    }
    throw new Error(`unexpected API call ${path}`);
  };
  try {
    const planner = setupUpgradePlanner({
      $: () => host, api, make, art: () => new Element(), getLang: () => 'cn',
      getBuild: () => ({ slot: 'guide', modifierLedger: { rows } }), getReference: () => null,
      getWeaponSet: () => 1, getModifierSources: () => ({ equipment: true, jewel: true, tree: true }),
      projectLedgerRow, shouldIncludeFilteredRow: row => row.hasActiveSources,
      onWorkspaceRender: (node, state) => { workspace = node; workspaceState = state; },
    });
    await planner.open({ mode: 'build', entry: 'toolbar' });
    assert.deepEqual(JSON.parse(saved).goals, []);
    assert.deepEqual(JSON.parse(saved).explicitGuards, {});
    assert.deepEqual(JSON.parse(saved).affixLocksByPos, {});
    assert.deepEqual(workspaceState.selectedIds, ['body']);
    planner.togglePosition('jewel');
    let overlay = planner.getPlanningOverlay();
    overlay.onTargetInput('spirit', '50');
    overlay.onTargetInput('fire', '120');
    overlay.onToggleSummaryLock('lightning');
    overlay.onTargetInput('crit', '109');
    overlay.onToggleSummaryLock('es');
    overlay.onToggleSummaryLock('mixed');
    assert.equal(inspectCount, 1, 'Editing configuration does not request a new inspect');
    await planner.setSource('equipment', false);
    overlay = planner.getPlanningOverlay();
    assert.deepEqual(workspaceState.selectedIds, ['jewel']);
    assert.equal(overlay.poolKeys.includes('spirit'), false);
    assert.equal(overlay.getRowState('crit').poolValue, 106);
    assert.equal(overlay.getRowState('mixed').threshold, 30, 'Full lock follows the active-source total');
    assert.equal(overlay.getRowState('spirit').hasGoal, false);
    const paused = workspace.querySelector('.upg-paused-goals');
    assert.deepEqual(paused.children.slice(1).map(row => row.dataset.metricKey), ['spirit', 'fire', 'lightning']);
    assert.match(paused.children[1].children[0].textContent, /精魂.*来源已关闭/);
    await workspace.querySelector('#upg-solve-btn').dispatch('click');
    assert.deepEqual(lastSolve.problemInput.sourceMask, { equipment: false, jewel: true, tree: false });
    assert.deepEqual(lastSolve.problemInput.swappablePositionIds, ['jewel']);
    assert.deepEqual(lastSolve.problemInput.goals.map(goal => goal.metricKey), ['crit']);
    assert.deepEqual(lastSolve.problemInput.guards, [{ metricKey: 'es', floorValue: 80 }, { metricKey: 'mixed', floorValue: 30 }]);
    overlay.onTargetInput('new', '5');
    await workspace.querySelector('#upg-solve-btn').dispatch('click');
    assert.ok(lastSolve.problemInput.goals.some(goal => goal.metricKey === 'new' && goal.target === 5), 'New zero-baseline goals remain active');
    workspace.querySelector('.upg-paused-goal').querySelector('.upg-mini-btn').dispatch('click');
    await planner.setSource('equipment', true);
    overlay = planner.getPlanningOverlay();
    assert.equal(workspace.querySelector('.upg-paused-goals'), null);
    assert.deepEqual(workspaceState.selectedIds, ['body', 'jewel']);
    assert.equal(overlay.getRowState('spirit').hasGoal, false, 'Removed paused goal stays removed');
    assert.equal(overlay.getRowState('fire').goalTarget, 120);
    assert.equal(overlay.getRowState('lightning').threshold, 112);
    assert.equal(overlay.getRowState('mixed').threshold, 100);

    // A partial source lock survives temporarily hiding that source and changing other selections.
    overlay.onToggleSummaryLock('mixed');
    overlay.onToggleSubSourceLock('mixed', { sourceKey: 'equipment:mixed' });
    assert.equal(overlay.getRowState('mixed').threshold, 70);
    await planner.setSource('equipment', false);
    planner.togglePosition('jewel'); // the only active position stays selected
    await workspace.querySelector('#upg-solve-btn').dispatch('click');
    assert.equal(lastSolve.problemInput.guards.some(guard => guard.metricKey === 'mixed'), false);
    await planner.setSource('equipment', true);
    assert.equal(planner.getPlanningOverlay().getRowState('mixed').threshold, 70);

    planner.close();
    await planner.open({ mode: 'build', entry: 'toolbar' });
    const reset = JSON.parse(saved);
    assert.deepEqual(reset.goals, []);
    assert.deepEqual(reset.explicitGuards, {});
    assert.deepEqual(reset.lockedSourcesByMetric, {});
    assert.deepEqual(reset.constraintSourcesByMetric, {});
    assert.deepEqual(reset.guardOnlyKeys, []);
    assert.deepEqual(reset.swappablePositionIds, ['body']);
    assert.equal(reset.baseMode, 'helpful_and_original');
    assert.equal(reset.maxChangedPositions, null);
    assert.equal(host.querySelector('.upg-proof-bar'), null);
    assert.equal(planner.getPlanningOverlay().getRowState('es').locked, false);
    planner.close();
    await planner.open({ mode: 'build', entry: 'row_goal', prefillGoal: { metricKey: 'crit', target: 109 } });
    assert.equal(planner.getPlanningOverlay().getRowState('es').locked, true);
    planner.getPlanningOverlay().onToggleSummaryLock('es');
    await planner.open({ mode: 'build', entry: 'row_goal', prefillGoal: { metricKey: 'fire', target: 125 } });
    assert.equal(planner.getPlanningOverlay().getRowState('es').locked, false);
    assert.equal(planner.getPlanningOverlay().getRowState('crit').goalTarget, 109);
  } finally {
    Object.assign(globalThis, oldGlobals);
  }
});

test('responses from a closed planning session cannot restore old goals or results', async () => {
  const { setupUpgradePlanner } = await import('../dist/upgrade-planner-ui.js');
  const oldGlobals = { document: globalThis.document, Option: globalThis.Option, localStorage: globalThis.localStorage };
  const host = new Element();
  globalThis.document = { createElementNS: (_, tag) => new Element(tag) };
  globalThis.Option = class extends Element { constructor(label, value) { super('option', '', label); this.value = value; } };
  globalThis.localStorage = { getItem() { return null; }, setItem() {} };
  const metric = { metricKey: 'life', kind: 'numeric', direction: 'higher_is_better' };
  const problem = {
    metrics: [metric], baselineValues: { life: 100 },
    positions: [{ positionId: 'body', slotKey: 'Body Armour', positionKind: 'equipment', currentItem: { instanceId: 'item:1', contributions: { life: 100 } } }],
  };
  let resolveInspect;
  let resolveSolve;
  let slowInspect = true;
  let workspace;
  let solveCalls = 0;
  let cancelCalls = 0;
  try {
    const planner = setupUpgradePlanner({
      $: () => host, make: (tag, className, text) => new Element(tag, className, text), art: () => new Element(), getLang: () => 'cn',
      getBuild: () => ({ slot: 'guide', modifierLedger: { rows: [] } }), getReference: () => null,
      onWorkspaceRender: node => { workspace = node; },
      api: async path => {
        if (path === '/api/upgrade/inspect') return slowInspect
          ? new Promise(resolve => { resolveInspect = resolve; }) : { problem, metrics: [metric] };
        if (path === '/api/upgrade/solve') {
          solveCalls++;
          return new Promise(resolve => { resolveSolve = resolve; });
        }
        if (path === '/api/upgrade/cancel') { cancelCalls++; return {}; }
        throw new Error(`unexpected API call ${path}`);
      },
    });
    const oldOpen = planner.open({ mode: 'build', prefillGoal: { metricKey: 'life', target: 140 } });
    planner.close();
    slowInspect = false;
    await planner.open({ mode: 'build', entry: 'toolbar' });
    resolveInspect({ problem, metrics: [metric] });
    await oldOpen;
    assert.equal(planner.getPlanningOverlay().getRowState('life').hasGoal, false);
    planner.getPlanningOverlay().onTargetInput('life', '120');
    const oldSolve = workspace.querySelector('#upg-solve-btn').dispatch('click');
    planner.close();
    await planner.open({ mode: 'build', prefillGoal: { metricKey: 'life', target: 130 } });
    resolveSolve({ problem, solution: { plans: [], proofs: {}, stats: {} } });
    await oldSolve;
    assert.equal(cancelCalls, 1);
    assert.equal(solveCalls, 1);
    assert.equal(planner.getPlanningOverlay().getRowState('life').goalTarget, 130);
    assert.equal(host.querySelector('.upg-proof-bar'), null);
    assert.equal(host.querySelector('#upg-stale-banner'), null);
    assert.equal(workspace.querySelector('#upg-solve-btn').disabled, false);
  } finally {
    Object.assign(globalThis, oldGlobals);
  }
});

test('planning split drawer hoists matched gear/jewels to top, syncs right expand, and separates click highlight from copy button', () => {
  class RichEl extends Element {
    constructor(tag = 'div', className = '', text = '') {
      super(tag, className, text);
      this.classList = {
        add: (...cls) => {
          const set = new Set(this.className.split(/\s+/).filter(Boolean));
          for (const c of cls) set.add(c);
          this.className = [...set].join(' ');
        },
        remove: (...cls) => {
          const rm = new Set(cls);
          this.className = this.className.split(/\s+/).filter(c => c && !rm.has(c)).join(' ');
        },
        toggle: (c, force) => {
          const has = this.className.split(/\s+/).includes(c);
          const next = force !== undefined ? Boolean(force) : !has;
          if (next) this.classList.add(c);
          else this.classList.remove(c);
          return next;
        },
      };
    }
    querySelectorAll(selector) {
      const out = [];
      const classes = selector.startsWith('.') ? selector.split('.').filter(Boolean) : null;
      const walk = node => {
        for (const child of node.children ?? []) {
          const childSet = new Set(String(child.className || '').split(/\s+/).filter(Boolean));
          if (classes?.length && classes.every(c => childSet.has(c))) out.push(child);
          walk(child);
        }
      };
      walk(this);
      return out;
    }
    closest(selector) {
      const tokens = selector.split(',').map(s => s.trim()).filter(Boolean);
      let cur = this;
      while (cur) {
        const hit = tokens.some(tok => {
          if (tok.startsWith('.')) return cur.className?.split(/\s+/).includes(tok.slice(1));
          return cur.tag === tok;
        });
        if (hit) return cur;
        cur = cur.parent || null;
      }
      return null;
    }
    dispatch(name, extra = {}) {
      const target = extra.target || this;
      let stopped = false;
      const ev = {
        target,
        preventDefault() {},
        stopPropagation() { stopped = true; },
        ...extra,
      };
      let cur = target;
      while (cur) {
        if (cur.listeners?.[name]) cur.listeners[name](ev);
        if (stopped) break;
        cur = cur.parent || null;
      }
    }
  }

  const oldGlobals = { document: globalThis.document };
  const elements = Object.fromEntries(
    ['modifier-panel', 'modifier-source-toggles', 'modifier-search', 'modifier-summary-bar', 'modifier-list']
      .map(id => [id, new RichEl('div', '', '')]),
  );
  globalThis.document = {
    createElementNS: (_, tag) => new RichEl(tag),
    activeElement: null,
  };
  const make = (tag, cls = '', text = '') => new RichEl(tag, cls, text);
  const highlighted = [];
  const focusedNodes = [];
  const copied = [];
  const subToggleCalls = [];

  try {
    const panel = setupModifierPanel({
      $: id => elements[id],
      make,
      getLang: () => 'cn',
      describeOnHover() {},
      hideTooltip() {},
      clearSourceHighlight() {},
      highlightEquipment: (slotKey, itemId) => highlighted.push({ slotKey, itemId }),
      focusNode: nodeId => focusedNodes.push(nodeId),
      canFocusNode: () => true,
      makeInlineCopyButton: enText => {
        const btn = make('button', 'inline-copy-btn');
        btn.addEventListener('click', ev => {
          ev.stopPropagation();
          copied.push(enText);
        });
        return btn;
      },
    });

    const metricKey = 'mod:spell_damage_inc:increased:%:global|perm';
    const selectedSlots = new Set(['Ring 1', 'Jewel 1']);
    const ledgerRow = {
      rowKey: metricKey,
      metricKey,
      kind: 'numeric',
      operation: 'increased',
      unit: '%',
      category: 'offence',
      priority: 10,
      scope: { locality: 'global', conditional: false },
      labelByLang: { cn: '法术伤害提高', tw: '法術傷害提高', en: 'increased Spell Damage' },
      groups: {
        equipment: {
          count: 2,
          value: 80,
          sources: [
            {
              sourceKey: 'cur:Weapon 1:1',
              sourceType: 'equipment',
              slotKey: 'Weapon 1',
              slotByLang: { cn: '主手' },
              itemId: 1,
              itemNameByLang: { cn: '未选法杖', en: 'Unselected Wand' },
              effectiveValue: 50,
              rawValue: 50,
            },
            {
              sourceKey: 'cur:Ring 1:2',
              sourceType: 'equipment',
              slotKey: 'Ring 1',
              slotByLang: { cn: '戒指 I' },
              itemId: 2,
              itemNameByLang: { cn: '已选戒指', en: 'Selected Ring' },
              effectiveValue: 30,
              rawValue: 30,
            },
          ],
        },
        jewel: {
          count: 2,
          value: 39,
          sources: [
            {
              sourceKey: 'cur:Jewel:10',
              sourceType: 'jewel',
              slotKey: 'Jewel 1',
              slotByLang: { cn: '天赋孔 #1' },
              nodeId: 10,
              itemId: 10,
              itemNameByLang: { cn: '已选蓝玉', en: 'Selected Sapphire' },
              effectiveValue: 20,
              rawValue: 20,
            },
            {
              sourceKey: 'cur:Jewel:20',
              sourceType: 'jewel',
              slotKey: 'Jewel 2',
              slotByLang: { cn: '天赋孔 #2' },
              nodeId: 20,
              itemId: 20,
              itemNameByLang: { cn: '未选蓝玉', en: 'Unselected Sapphire' },
              effectiveValue: 19,
              rawValue: 19,
            },
          ],
        },
        tree: { count: 0, value: 0, sources: [] },
      },
    };

    const lockedSet = new Set(['cur:Ring 1:2']);
    let sourceGoal = null;
    panel.setPlanningOverlay({
      sourceMask: { equipment: true, jewel: true, tree: false },
      poolKeys: [metricKey],
      getRowState: () => ({
        canPlan: true,
        isPoolMatched: true,
        lockedState: 'partial',
        poolValue: 50,
        baseline: 119,
        unit: '%',
        goalTarget: sourceGoal,
        hasGoal: sourceGoal !== null,
        gain: null,
        lockDisabled: false,
      }),
      isSourceSwappable: src => selectedSlots.has(src.slotKey),
      onTargetInput: (_, value) => { sourceGoal = value === '' ? null : Number(value); },
      isSubSourceLocked: (_, src) => lockedSet.has(src.sourceKey),
      onToggleSubSourceLock: (k, src) => {
        subToggleCalls.push({ k, sourceKey: src.sourceKey });
        if (lockedSet.has(src.sourceKey)) lockedSet.delete(src.sourceKey);
        else lockedSet.add(src.sourceKey);
      },
    });

    const build = { modifierLedger: { categories: [{ id: 'offence', labels: { cn: '攻击与施法' } }], rows: [ledgerRow] } };
    panel.render(build, null, false, 1, 1);

    const listEl = elements['modifier-list'];
    const leftExp = listEl.querySelector('.mod-expand-btn');
    const rightExp = listEl.querySelector('.mod-pool-expand-btn');
    assert.ok(leftExp && rightExp, 'Both left and right expand triggers exist');
    assert.equal(listEl.querySelector('.mod-sources-split'), null);

    // Expanding via the RIGHT calculator button opens the split drawer and updates BOTH buttons
    rightExp.dispatch('click');
    assert.equal(leftExp.textContent, '−');
    assert.equal(rightExp.textContent, '−');

    const split = listEl.querySelector('.mod-sources-split');
    assert.ok(split, 'Split drawer rendered on expand');
    const leftCells = split.querySelectorAll('.mod-split-cell.is-left');
    const rightCells = split.querySelectorAll('.mod-split-cell.is-right');
    assert.equal(leftCells.length, 4, 'Left side displays all 4 sources');
    assert.equal(rightCells.length, 4, 'Right side renders 4 aligned grid cells');

    // Left rows 0 & 1 are the hoisted matched sources; rows 2 & 3 are dimmed unselected sources with zero lock buttons
    assert.ok(leftCells[0].className.includes('is-matched-source'));
    assert.match(leftCells[0].querySelector('.mod-drawer-label').textContent, /已选戒指/);
    assert.ok(leftCells[1].className.includes('is-matched-source'));
    assert.match(leftCells[1].querySelector('.mod-drawer-label').textContent, /已选蓝玉/);
    assert.ok(leftCells[2].className.includes('is-dimmed-source'));
    assert.ok(leftCells[3].className.includes('is-dimmed-source'));
    assert.equal(leftCells.reduce((n, cell) => n + cell.querySelectorAll('.mod-sub-lock-btn').length, 0), 0);

    // Right rows 0 & 1 match left rows 0 & 1; rows 2 & 3 are empty spacers
    assert.match(rightCells[0].querySelector('.mod-pool-drawer-name').textContent, /已选戒指/);
    assert.match(rightCells[1].querySelector('.mod-pool-drawer-name').textContent, /已选蓝玉/);
    assert.ok(rightCells[0].querySelector('.mod-sub-lock-btn'));
    assert.ok(rightCells[1].querySelector('.mod-sub-lock-btn'));
    assert.ok(rightCells[2].className.includes('is-empty'));
    assert.ok(rightCells[3].className.includes('is-empty'));

    // Clicking the sub-lock button inside right drawer works
    rightCells[1].querySelector('.mod-sub-lock-btn').dispatch('click');
    assert.deepEqual(subToggleCalls, [{ k: metricKey, sourceKey: 'cur:Jewel:10' }]);
    assert.match(rightCells[1].querySelector('.mod-sub-lock-btn').className, /is-locked/);
    assert.equal(rightCells[1].querySelector('.mod-sub-lock-text').textContent, '已计下限');
    const targetInput = listEl.querySelector('.mod-plan-input');
    targetInput.value = '130';
    targetInput.dispatch('input');
    assert.equal(rightCells[1].querySelector('.mod-sub-lock-btn').disabled, true, 'A new goal immediately disables source locks in an already-open drawer');
    targetInput.value = '';
    targetInput.dispatch('input');
    assert.equal(rightCells[1].querySelector('.mod-sub-lock-btn').disabled, false);
    assert.match(rightCells[1].querySelector('.mod-sub-lock-btn').className, /is-locked/);

    // Clicking the localized item name triggers equipment/jewel highlight, NOT copy and NOT hidden tree focus!
    const jewelLbl = leftCells[1].querySelector('.mod-drawer-label');
    jewelLbl.dispatch('click', { target: jewelLbl });
    assert.deepEqual(highlighted, [{ slotKey: 'Jewel 1', itemId: 10 }]);
    assert.deepEqual(focusedNodes, []);
    assert.deepEqual(copied, []);

    // Clicking ONLY the inline copy button copies English WITHOUT triggering highlight!
    const copyBtn = leftCells[1].querySelector('.inline-copy-btn');
    copyBtn.dispatch('click', { target: copyBtn });
    assert.deepEqual(copied, ['Selected Sapphire']);
    assert.equal(highlighted.length, 1);
  } finally {
    Object.assign(globalThis, oldGlobals);
  }
});

test('build mode plan cards render compact Equipment + Character Panel visual layout with replaced highlights and Ring 3', async () => {
  const { setupUpgradePlanner } = await import('../dist/upgrade-planner-ui.js');
  const oldGlobals = { document: globalThis.document, Option: globalThis.Option, localStorage: globalThis.localStorage };
  const host = new Element();
  const make = (tag, className = '', text = '') => new Element(tag, className, text);
  globalThis.document = { createElementNS: (_, tag) => new Element(tag) };
  globalThis.Option = class extends Element { constructor(label, value) { super('option', '', label); this.value = value; } };
  globalThis.localStorage = { getItem() { return null; }, setItem() {} };

  const metric = { metricKey: 'critDmg', labelByLang: { cn: '暴击伤害加成' }, unit: '%', direction: 'higher_is_better' };
  const problem = {
    context: { weaponSet: 1 },
    positions: [
      { positionId: 'Ring 3', positionKind: 'equipment', slotKey: 'Ring 3', currentItem: { instanceId: 'item:r3', title: '第三戒', baseName: 'Ruby Ring', rarity: 'RARE', contributions: { critDmg: 10 } } },
      { positionId: 'Jewel 32763', positionKind: 'jewel', slotKey: 'Jewel 32763', currentItem: { instanceId: 'item:j1', title: 'Sapphire', baseName: 'Sapphire', rarity: 'RARE', contributions: { critDmg: 18 } } },
    ],
    goals: [], metrics: [metric], baselineValues: { critDmg: 106 },
  };
  const api = async (path) => {
    if (path === '/api/upgrade/inspect') return { problem, metrics: [metric] };
    if (path === '/api/upgrade/solve') {
      return {
        cacheKey: 'k1',
        problem,
        solution: {
          proofs: {},
          stats: { elapsedMs: 12, completedLayers: [1], feasibleCount: 1 },
          plans: [{
            planId: 'p1',
            roles: ['default_easy'],
            changedPositionCount: 1,
            replacements: [{ positionId: 'Jewel 32763', candidateId: 'c1' }, { positionId: 'Ring 3', candidateId: 'keep:Ring 3' }],
            difficulty: { requiredAffixIndexesByPos: { 'Jewel 32763': [0] }, relaxedThresholdsByPos: { 'Jewel 32763': { 0: [{ min: 20 }] } }, bottlenecks: [] },
            validated: {
              changedPositionCount: 1,
              feasibility: 'feasible',
              mechanismStatus: 'clean',
              positions: [
                { positionId: 'Ring 3', changed: false },
                { positionId: 'Jewel 32763', removed: { critDmg: 18 } },
              ],
              metrics: [{ metricKey: 'critDmg', before: 106, target: 109, after: 109, shortfall: 0 }],
            },
          }],
        },
        tradeBatchesByPlan: {
          p1: {
            items: [{
              positionId: 'Jewel 32763',
              slotKey: 'Jewel 32763',
              readiness: 'exact',
              label: 'Sapphire',
              draft: { baseName: 'Sapphire', stats: [{ origAffixIdx: 0, textByLang: { cn: '暴击伤害加成' }, tier: 1 }] },
              manualReviewItems: [],
            }],
          },
        },
      };
    }
    throw new Error(`unexpected ${path}`);
  };
  try {
    let workspace;
    const planner = setupUpgradePlanner({
      $: () => host, api, make, art: () => new Element(), getLang: () => 'cn',
      getBuild: () => ({ slot: 'guide', summary: { build: { ascendClassName: 'Ritualist' } }, equipment: { slots: [], items: [] }, modifierLedger: { rows: [], categories: [] } }),
      getReference: () => null, getWeaponSet: () => 1, hideTooltip() {},
      onWorkspaceRender: node => { workspace = node; },
    });
    await planner.open({ mode: 'build' });
    const row = workspace.querySelector('.upg-workspace-row');
    row.children[2].value = '109';
    row.children[2].dispatch('input');
    await workspace.querySelector('#upg-solve-btn').dispatch('click');

    const visualBody = host.querySelector('.upg-plan-visual-body');
    assert.ok(visualBody, 'Build plan card renders two-column Equipment + Character Panel body');
    const gearGrid = visualBody.querySelector('.upg-plan-gear-grid');
    assert.ok(gearGrid.querySelector('.ring3'), 'Ritualist / Ring 3 renders in the reserved ring3 slot');
    assert.match(gearGrid.querySelector('.ring3').className, /is-kept/, 'Explicit keep choices retain the unchanged highlight');
    const replacedJewel = visualBody.querySelector('.upg-plan-jewels').children[0];
    assert.match(replacedJewel.className, /is-replaced/);
    const diffRow = visualBody.querySelector('.upg-metric-table').children[1].children[0];
    assert.equal(diffRow.children[3].textContent, '109%');
    assert.equal(diffRow.children[4].textContent, '+3%');
  } finally {
    Object.assign(globalThis, oldGlobals);
  }
});
