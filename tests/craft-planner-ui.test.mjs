import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { relations } from '../craft-effects.mjs';
import { createCraftWorkspace } from '../craft-planner.mjs';
import { craftCatalog } from '../craft-catalog.mjs';
import { queryTradeBases, getTradeMeta } from '../trade-search.mjs';
import { setupCraftPlannerUI } from '../dist/craft-planner-ui.js';

function createElement(tag) {
  const listeners = new Map();
  const attrs = new Map();
  const el = {
    tagName: tag.toUpperCase(),
    className: '',
    id: '',
    hidden: false,
    disabled: false,
    checked: false,
    value: '',
    placeholder: '',
    type: '',
    min: '',
    max: '',
    step: '',
    title: '',
    role: '',
    dataset: {},
    style: {},
    children: [],
    parentNode: null,
    _text: '',
    classList: {
      add(...cls) {
        const set = new Set(el.className.split(/\s+/).filter(Boolean));
        for (const c of cls) set.add(c);
        el.className = [...set].join(' ');
      },
      remove(...cls) {
        const drop = new Set(cls);
        el.className = el.className.split(/\s+/).filter(c => c && !drop.has(c)).join(' ');
      },
      contains(c) {
        return el.className.split(/\s+/).filter(Boolean).includes(c);
      },
      toggle(c, force) {
        const has = el.classList.contains(c);
        const want = force === undefined ? !has : Boolean(force);
        if (want) el.classList.add(c);
        else el.classList.remove(c);
      },
    },
    get textContent() {
      return el._text || el.children.map(c => c.textContent).join('');
    },
    set textContent(v) {
      el._text = String(v ?? '');
      el.children = [];
    },
    get childNodes() {
      return el.children;
    },
    get childElementCount() {
      return el.children.filter(c => c.tagName && c.tagName !== '#text').length;
    },
    get firstChild() {
      return el.children[0] ?? null;
    },
    get selectedOptions() {
      if (el.multiple) return el.children.filter(c => c.selected);
      const match = el.children.find(c => c.value === el.value) || el.children[0];
      return match ? [match] : [];
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    removeAttribute(k) { attrs.delete(k); },
    append(...nodes) {
      for (const n of nodes) {
        if (!n) continue;
        const child = typeof n === 'string' ? { tagName: '#text', textContent: n, children: [], dataset: {}, querySelector: () => null } : n;
        child.parentNode = el;
        el.children.push(child);
      }
      if (el.tagName === 'SELECT' && !el.value && el.children[0]) {
        el.value = el.children[0].value ?? '';
      }
    },
    replaceChildren(...nodes) {
      el.children = [];
      el._text = '';
      el.append(...nodes);
    },
    addEventListener(type, fn) {
      const arr = listeners.get(type) ?? [];
      arr.push(fn);
      listeners.set(type, arr);
    },
    async trigger(type, extra = {}) {
      for (const fn of listeners.get(type) ?? []) {
        await fn({ type, target: el, preventDefault() {}, stopPropagation() {}, ...extra });
      }
    },
    querySelector(sel) {
      if (sel.startsWith('#')) {
        const id = sel.slice(1);
        for (const child of el.children) {
          if (child.id === id) return child;
          const nested = child.querySelector?.(sel);
          if (nested) return nested;
        }
      }
      return null;
    },
    querySelectorAll(cls) {
      const clean = cls.startsWith('.') ? cls.slice(1) : cls;
      const out = [];
      for (const child of el.children) {
        if (child.classList?.contains(clean)) out.push(child);
        if (child.querySelectorAll) out.push(...child.querySelectorAll(cls));
      }
      return out;
    },
  };
  return el;
}

test('dist/index.html, app.js and server.mjs wire crafting page and static route', () => {
  const html = readFileSync(join(process.cwd(), 'dist/index.html'), 'utf8');
  const app = readFileSync(join(process.cwd(), 'dist/app.js'), 'utf8');
  const server = readFileSync(join(process.cwd(), 'server.mjs'), 'utf8');
  const craftingNav = html.match(/<button\b[^>]*\bid="nav-crafting"[^>]*>/)?.[0];
  assert.ok(craftingNav, 'crafting must have a main navigation entry');
  assert.match(craftingNav, /data-page="crafting"/);
  assert.doesNotMatch(craftingNav, /\shidden(?:\s|=|>)/, 'crafting navigation must be visible after release');
  assert.match(html, /<section\b[^>]*\bid="crafting-page"[^>]*\shidden(?:\s|=|>)/);
  assert.match(app, /setupCraftPlannerUI/);
  assert.match(app, /openCraftingForItem/);
  assert.match(app, /error\.status\s*=\s*response\.status/);
  assert.match(server, /'\/craft-planner-ui\.js'/);
  assert.match(server, /url\.pathname === '\/api\/crafting\/prices'/);
  assert.match(server, /url\.pathname === '\/api\/crafting\/prices\/refresh'/);
});

test('craft planner UI mounts, persists planId, handles unique fallback and applies a craft step', async () => {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: k => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k),
  };

  const pageEl = createElement('section');
  pageEl.id = 'crafting-page';
  const calls = [];
  let planCounter = 0;

  const sampleState = (stepCount, overrides = {}) => ({
    planId: 'craft-00000000-0000-4000-8000-000000000001',
    snapshotId: 'snap-' + stepCount,
    generation: stepCount,
    revision: 'rev-1',
    rules: { patch: '1.0.0', ruleVersion: 2 },
    item: {
      baseName: 'Iron Ring',
      slug: 'Rings',
      rarity: stepCount > 0 ? 'magic' : 'normal',
      itemLevel: 82,
      implicits: [],
      affixes: stepCount > 0
        ? [{
          instanceId: 'plan-1',
          affixType: 'prefix',
          families: ['IncreasedLife'],
          values: [94],
          ranges: [[80, 99]],
          lines: ['+94 to maximum Life'],
          linesByLang: { cn: ['+94 最大生命'] },
        }]
        : [],
      ...overrides,
    },
    step: stepCount > 0
      ? { actionId: 'Orb_of_Transmutation', materials: [{ id: 'Orb_of_Transmutation', names: { cn: '蜕变石', en: 'Orb of Transmutation' }, quantity: 2 }], removed: [], added: [{ instanceId: 'plan-1', linesByLang: { cn: ['+94 最大生命'] } }], changed: [] }
      : null,
    capacity: { prefix: stepCount > 0 ? 1 : 0, suffix: stepCount > 0 ? 1 : 0 },
    stepCount,
    materialTotals: stepCount > 0 ? [{ id: 'Orb_of_Transmutation', names: { cn: '蜕变石', en: 'Orb of Transmutation' }, quantity: 2 }] : [],
    canUndo: stepCount > 0,
    canRedo: false,
    omens: [{ id: 'Omen_of_Light', names: { cn: '光明预兆', en: 'Omen of Light' }, effect: { desecrated: true }, actionIds: ['Orb_of_Annulment'] }],
  });

  const api = async (path, init) => {
    const body = init?.body ? JSON.parse(init.body) : null;
    calls.push([path, body]);
    if (path === '/api/crafting/prices') {
      return { schema: 1, status: 'ready', league: 'Early Access', sourceHour: 1_800_000_000, checkedAt: '2026-12-25T01:30:00.000Z', prices: { Orb_of_Transmutation: { divinePerUnit: 0.25 } } };
    }
    if (path === '/api/crafting/prices/refresh') {
      return { schema: 1, status: 'ready', league: 'Early Access', sourceHour: 1_800_003_600, checkedAt: '2026-12-25T02:30:00.000Z', prices: { Orb_of_Transmutation: { divinePerUnit: 0.5 } } };
    }
    if (path === '/api/crafting/history') {
      return { cursor: 1, snapshotId: 'snap-1', total: 2, materialTotals: sampleState(1).materialTotals, frames: [
        { index: 0, snapshotId: 'snap-0', item: sampleState(0).item, step: null, isCurrent: false, isRedo: false },
        { index: 1, snapshotId: 'snap-1', item: sampleState(1).item, step: sampleState(1).step, isCurrent: true, isRedo: false },
      ] };
    }
    if (path === '/api/trade/meta') {
      return { categories: [{ id: 'accessory.ring', labels: { cn: '戒指', tw: '戒指', en: 'Ring' } }] };
    }
    if (path === '/api/trade/bases') {
      return {
        subTypes: [{ id: 'default', labels: { cn: '默认', en: 'Default' } }],
        items: [{ name: 'Iron Ring', names: { cn: '锻铁戒指', en: 'Iron Ring' }, category: 'accessory.ring', subType: 'default', slug: 'Rings' }],
      };
    }
    if (path === '/api/crafting/start') {
      planCounter++;
      return sampleState(0, { rarity: body.item.rarity || 'normal' });
    }
    if (path === '/api/crafting/targets') return { options: [], limit: 30, offset: 0, total: 0 };
    if (path === '/api/crafting/actions') {
      return {
        actions: [{ id: 'Orb_of_Transmutation', names: { cn: '蜕变石', en: 'Orb of Transmutation' }, group: 'currency', kind: 'add', status: 'available', omenIds: [] }],
        omens: [{ id: 'Omen_of_Light', names: { cn: '光明预兆', en: 'Omen of Light' }, effect: { desecrated: true }, actionIds: [] }],
        counts: { total: 1, available: 1, pending: 0, blocked: 0 },
      };
    }
    if (path === '/api/crafting/outcomes') {
      return {
        status: 'available',
        requiredAdds: 1,
        categories: [{ id: 'life', labels: { cn: '生命', en: 'Life' }, count: 1, availableCount: 1 }],
        counts: { total: 1, available: 1, pending: 0, blocked: 0 },
        total: 1,
        offset: 0,
        limit: 40,
        options: [{ id: 'opt-life', tier: 1, affixType: 'prefix', pool: 'normal', level: 1, families: ['IncreasedLife'], ranges: [[80, 99]], templates: { cn: '+(80-99) 最大生命', en: '+(80-99) to maximum Life' }, status: 'available' }],
      };
    }
    if (path === '/api/crafting/preview') {
      const complete = Boolean(body.selection?.adds?.length);
      return complete
        ? { status: 'available', complete: true, previewId: 'prev-1', warnings: [], next: { snapshotId: 'snap-1', item: sampleState(1).item, step: sampleState(1).step } }
        : { status: 'available', complete: false, reason: '请指定新增词缀' };
    }
    if (path === '/api/crafting/apply') {
      return sampleState(1);
    }
    if (path === '/api/crafting/undo') {
      return sampleState(0);
    }
    if (path === '/api/crafting/resume') {
      return sampleState(1);
    }
    throw new Error('Unexpected API call: ' + path);
  };

  const controller = setupCraftPlannerUI({
    $: id => (id === 'crafting-page' ? pageEl : null),
    api,
    make: (tag, cls, text) => {
      const el = createElement(tag);
      if (cls) el.className = cls;
      if (text != null) el.textContent = text;
      return el;
    },
    getLang: () => 'cn',
    getBuild: () => null,
    getReference: () => null,
  });

  await controller.setVisible(true);
  assert.equal(planCounter, 0);

  // Trigger Unique fallback openForItem
  await controller.openForItem({ baseName: 'Iron Ring', rarity: 'UNIQUE', affixData: { slug: 'Rings', isUnique: true }, itemLevel: 82 });
  assert.equal(planCounter, 1);
  assert.equal(storage.get('poe2_craft_active_plan_v1'), 'craft-00000000-0000-4000-8000-000000000001');

  const tick = () => new Promise(resolve => setTimeout(resolve, 10));

  await pageEl.querySelectorAll('.craft-more-methods')[0].trigger('click');
  // Click action -> select outcome -> apply step
  const actionBtn = pageEl.querySelectorAll('.craft-action-card')[0];
  await actionBtn.trigger('click');
  await tick();
  const outcomeBtn = pageEl.querySelectorAll('.craft-outcome-row')[0];
  await outcomeBtn.trigger('click');
  await tick();
  const applyBtn = pageEl.querySelectorAll('.craft-apply-btn')[0];
  assert.equal(applyBtn.disabled, false);
  await applyBtn.trigger('click');
  await tick();

  assert.match(pageEl.querySelector('#craft-stepper').textContent, /≈ 0\.5 神圣石/);
  const stepperHeader = pageEl.querySelectorAll('.craft-stepper-header')[0];
  assert.ok(stepperHeader, 'the total belongs in the stepper header');
  assert.equal(stepperHeader.children[0].classList.contains('craft-stepper-heading'), true);
  assert.equal(stepperHeader.children[1].classList.contains('craft-stepper-total'), true,
    'the cumulative total sits beside the stepper title');
  assert.match(pageEl.querySelector('#craft-price-status').textContent, /Early Access/);
  await pageEl.querySelector('#craft-price-refresh').trigger('click');
  assert.equal(calls.filter(([path]) => path === '/api/crafting/prices/refresh').length, 1);
  assert.match(pageEl.querySelector('#craft-stepper').textContent, /≈ 1 神圣石/);

  const historyPanel = pageEl.querySelector('#craft-history-panel');
  historyPanel.open = true;
  await historyPanel.trigger('toggle');
  await tick();
  assert.ok(calls.some(([path]) => path === '/api/crafting/history'));
  assert.match(pageEl.querySelectorAll('.craft-step-cost')[0].textContent, /≈ 1 神圣石/);

  assert.ok(calls.some(([p, b]) => p === '/api/crafting/apply' && b.previewId === 'prev-1'));
  const undoBtn = pageEl.querySelector('#craft-undo-btn');
  assert.equal(undoBtn.disabled, false);

  // Workbench toolbar sits directly between stepper and workbench grid
  const kids = pageEl.children;
  const stepperIdx = kids.findIndex(el => el.id === 'craft-stepper');
  const toolbarIdx = kids.findIndex(el => el.id === 'craft-workbench-toolbar');
  const gridIdx = kids.findIndex(el => el.classList?.contains('craft-workbench'));
  assert.ok(stepperIdx >= 0 && toolbarIdx > stepperIdx && gridIdx > toolbarIdx,
    'workbench toolbar with undo/redo must sit between stepper and equipment workbench');
  const toolbar = kids[toolbarIdx];
  assert.equal(toolbar.hidden, false);
  assert.ok(toolbar.querySelector('#craft-undo-btn'));
  assert.ok(toolbar.querySelector('#craft-redo-btn'));
  assert.ok(toolbar.querySelector('#craft-step-badge'));

  // Also test undo
  await undoBtn.trigger('click');
  await tick();
  assert.ok(calls.some(([p]) => p === '/api/crafting/undo'));
});

function createRealHarness(storageDir) {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: k => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k),
  };

  const ctx = { rootDir: process.cwd(), baseRoot: process.cwd(), dataDir: process.cwd() };
  const workspace = createCraftWorkspace({ storageDir });
  const apiCalls = [];
  let lang = 'cn';
  const pageEl = createElement('section');
  pageEl.id = 'crafting-page';

  const api = async (path, init) => {
    const body = init?.body ? JSON.parse(init.body) : null;
    apiCalls.push({ path, body });
    if (path === '/api/trade/meta') return getTradeMeta(ctx);
    if (path === '/api/trade/bases') return queryTradeBases(ctx, {});
    if (path.startsWith('/api/crafting/')) {
      const op = path.slice('/api/crafting/'.length);
      return workspace(op, body, ctx);
    }
    throw new Error('Unexpected API path: ' + path);
  };

  const controller = setupCraftPlannerUI({
    $: id => (id === 'crafting-page' ? pageEl : null),
    api,
    make: (tag, cls, text) => {
      const el = createElement(tag);
      if (cls) el.className = cls;
      if (text != null) el.textContent = text;
      return el;
    },
    getLang: () => lang,
    getBuild: () => null,
    getReference: () => null,
  });

  const findTag = (root, tagName) => {
    const out = [];
    for (const c of root.children || []) {
      if (c.tagName === tagName.toUpperCase()) out.push(c);
      out.push(...findTag(c, tagName));
    }
    return out;
  };

  return {
    pageEl,
    apiCalls,
    controller,
    storage,
    setLang(next) { lang = next; controller.rerenderLang(); },
    findTag: tag => findTag(pageEl, tag),
    tick: () => new Promise(resolve => setTimeout(resolve, 15)),
  };
}

test('free single-roll simulation runs without target selection and commits as one step', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-craft-sim-free-ui-'));
  try {
    const h = createRealHarness(dir);
    await h.controller.setVisible(true);
    await h.tick();

    // Start rare Paralysing Staff with 4 mods
    const ctx = { rootDir: process.cwd(), dataDir: join(process.cwd(), 'tests', 'isolated-data') };
    const catalog = craftCatalog(ctx, { slug: 'Staves', baseName: 'Paralysing Staff' });
    const pickMod = (text, side, nth = 0) => catalog.normal.filter(row => row.templates.en.includes(text) && row.affixType === side)[nth];
    const workspace = createCraftWorkspace({ storageDir: dir });
    const plan = workspace('start', {
      item: { baseName: 'Paralysing Staff', slug: 'Staves', rarity: 'rare', itemLevel: 82 },
      template: [
        pickMod('Level of all Spell Skills', 'prefix'),
        pickMod('maximum Mana', 'prefix'),
        pickMod('to Intelligence', 'suffix'),
        pickMod('Attribute Requirements', 'suffix'),
      ].map(row => ({ id: row.id, values: row.ranges.map(([min]) => min) })),
    }, ctx);
    h.storage.set('poe2_craft_active_plan_v1', plan.planId);
    const h2 = createRealHarness(dir);
    h2.storage.set('poe2_craft_active_plan_v1', plan.planId);
    await h2.controller.setVisible(true);
    await h2.tick();

    await h2.pageEl.querySelectorAll('.craft-more-methods')[0].trigger('click');
    await h2.tick();
    await h2.pageEl.querySelectorAll('.craft-action-card').find(b => b.dataset.action === 'Exalted_Orb').trigger('click');
    await h2.tick();

    // Without picking any target affix, button switches to free single roll
    const simStartBtn = h2.pageEl.querySelectorAll('.craft-simulation-start-btn')[0];
    assert.ok(simStartBtn && !simStartBtn.disabled, 'free random roll must be enabled without selecting a target');
    assert.match(simStartBtn.textContent, /随机抽取一次/);
    await simStartBtn.trigger('click');
    await h2.tick();

    const modal = h2.pageEl.querySelector('#craft-simulation-modal');
    assert.equal(modal.hidden, false);
    assert.equal(modal.querySelectorAll('.craft-simulation-next-stage').length, 0,
      'next-stage form must be removed from simulation modal');
    const simSkip = modal.querySelector('#craft-sim-skip');
    assert.ok(simSkip, 'single-roll playback should expose a finish control');
    await simSkip.trigger('click');
    const resultCard = modal.querySelectorAll('.craft-sim-equip-card')[0];
    assert.match(resultCard.textContent, /单次随机结果已生成/);
    assert.doesNotMatch(resultCard.textContent, /命中期望目标/,
      'a free random roll must not be presented as a target hit');
    assert.ok(resultCard.classList.contains('is-verdict-complete'));
    assert.equal(resultCard.classList.contains('is-verdict-hit'), false);
    assert.ok(modal.querySelectorAll('.craft-simulation-attempt')[0].classList.contains('is-complete'));
    assert.ok(modal.querySelector('#craft-sim-reroll-free'), 'free mode must offer roll-again button');
    assert.equal(modal.querySelectorAll('.craft-sim-attempt-card-preview').length, 0,
      'attempts must stay collapsed by default until clicked');
    await modal.querySelectorAll('.craft-simulation-attempt')[0].trigger('click');
    assert.equal(modal.querySelectorAll('.craft-sim-attempt-card-preview').length, 1,
      'clicking attempt row must expand its item card and link left view');

    // Confirm and apply into main workbench as Step 1
    await modal.querySelector('#craft-sim-confirm').trigger('click');
    await h2.tick();
    assert.equal(modal.hidden, true);
    assert.match(h2.pageEl.querySelector('#craft-step-badge').textContent, /第 1 步/);
    assert.match(h2.pageEl.querySelector('#craft-materials-bar').textContent, /崇高石 ×1/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('active random simulation resumes after planner reload when its source plan snapshot is current', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-craft-sim-resume-ui-'));
  try {
    const ctx = { rootDir: process.cwd(), baseRoot: process.cwd(), dataDir: process.cwd() };
    const producer = createCraftWorkspace({ storageDir: dir });
    const plan = producer('start', {
      item: { baseName: 'Paralysing Staff', slug: 'Staves', rarity: 'rare', itemLevel: 82 },
    }, ctx);
    const started = producer('simulate-start', {
      planId: plan.planId,
      snapshotId: plan.snapshotId,
      generation: plan.generation,
      revision: plan.revision,
      actionId: 'Exalted_Orb',
      target: { anyOutcome: true },
      resetOnMiss: false,
      seed: 19,
    }, ctx);
    const completed = producer('simulate-run', { simulationId: started.simulationId, limit: 1 }, ctx);
    assert.equal(completed.status, 'complete');

    const h = createRealHarness(dir);
    h.storage.set('poe2_craft_active_plan_v1', plan.planId);
    h.storage.set('poe2.crafting.activeSimulation', started.simulationId);
    await h.controller.setVisible(true);
    await h.tick();

    assert.ok(h.apiCalls.some(call => call.path === '/api/crafting/simulate-resume'
      && call.body.simulationId === started.simulationId), 'the saved simulation must be resumed on startup');
    const modal = h.pageEl.querySelector('#craft-simulation-modal');
    assert.equal(modal.hidden, false, 'the resumed simulation modal must be restored');
    assert.match(modal.textContent, /随机单抽|隨機單抽|Random roll/);
    assert.match(modal.textContent, /崇高石/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a simulation stays safely inside the modal without modifying the plan until confirmed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-craft-sim-pending-ui-'));
  try {
    const ctx = { rootDir: process.cwd(), dataDir: join(process.cwd(), 'tests', 'isolated-data') };
    const workspace = createCraftWorkspace({ storageDir: dir });
    const plan = workspace('start', { item: { baseName: 'Iron Ring', slug: 'Rings', rarity: 'rare', itemLevel: 64 } }, ctx);
    const h = createRealHarness(dir);
    h.storage.set('poe2_craft_active_plan_v1', plan.planId);
    await h.controller.setVisible(true);
    await h.tick();

    // Verify modal starts closed and does NOT auto-open on load
    assert.equal(h.pageEl.querySelector('#craft-simulation-modal').hidden, true);
    assert.equal(h.pageEl.querySelectorAll('.craft-simulation-next-stage').length, 0);
    // Desecration now supports a one-roll simulation. The modal must remain a draft
    // until the user explicitly confirms its result into the plan.
    await h.pageEl.querySelectorAll('.craft-more-methods')[0].trigger('click');
    await h.tick();
    const bone = h.pageEl.querySelectorAll('.craft-action-card').find(b => b.dataset.action === 'Gnawed_Collarbone');
    assert.ok(bone, 'the current ring should expose a compatible desecration material');
    await bone.trigger('click');
    await h.tick();
    const simulate = h.pageEl.querySelectorAll('.craft-simulation-start-btn')[0];
    assert.equal(simulate.disabled, false, 'desecration simulation should be available');
    await simulate.trigger('click');
    await h.tick();
    const modal = h.pageEl.querySelector('#craft-simulation-modal');
    assert.equal(modal.hidden, false, 'simulation result should open in the modal');
    assert.equal(h.apiCalls.some(call => call.path === '/api/crafting/simulate-commit'), false,
      'opening and running a simulation must not modify the plan');
    assert.equal(modal.querySelector('#craft-sim-confirm').disabled, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('real pool: unreachable goal blocked, component-1 goal preserved across apply & resume, expansion works', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-craft-ui-real-'));
  try {
    const h = createRealHarness(dir);
    await h.controller.setVisible(true);
    await h.tick();

    // Start blank Iron Ring ilvl 82 normal
    const baseSel = h.pageEl.querySelector('#craft-base-select');
    baseSel.value = 'Iron Ring';
    await baseSel.trigger('change');
    const ilvlIn = h.pageEl.querySelector('#craft-base-ilvl');
    ilvlIn.value = '82';
    await ilvlIn.trigger('input');
    await h.pageEl.querySelector('#craft-start-blank').trigger('click');
    await h.tick();

    await h.pageEl.querySelectorAll('.craft-more-methods')[0].trigger('click');
    // Switch to Goal tab
    const modeBtns = h.pageEl.querySelectorAll('.craft-mode-tabs')[0]?.children || [];
    await modeBtns[1].trigger('click');
    await h.tick();

    // 1. Unreachable life min=200 must keep pick button disabled
    const goalForm = h.pageEl.querySelectorAll('.craft-goal-form')[0];
    const goalInputs = h.findTag('input').filter(i => i.parentNode === goalForm || i.parentNode?.parentNode === goalForm);
    // [qIn, matIn, minIn, maxIn, compIn]
    goalInputs[0].value = 'maximum life';
    await goalInputs[0].trigger('input');
    goalInputs[2].value = '200';
    await goalInputs[2].trigger('input');
    await goalForm.trigger('submit');
    await h.tick();

    const lifePickBtns = h.pageEl.querySelectorAll('.craft-goal-opt').map(row => row.children[1]).filter(Boolean);
    assert.ok(lifePickBtns.length > 0);
    assert.ok(lifePickBtns.every(btn => btn.disabled === true), 'All blocked Life>=200 options must stay disabled');

    // 2. Resistance goal shows >12 results and expands to show all 35+
    goalInputs[0].value = 'resistance';
    goalInputs[2].value = '';
    goalInputs[3].value = '';
    await goalInputs[0].trigger('input');
    await goalInputs[2].trigger('input');
    await goalInputs[3].trigger('input');
    await goalForm.trigger('submit');
    await h.tick();

    const resBeforeExpand = h.pageEl.querySelectorAll('.craft-goal-opt');
    const moreBtn = h.pageEl.querySelectorAll('.craft-goal-more-btn')[0];
    assert.ok(moreBtn, 'Expected show-all toggle when options > 12');
    await moreBtn.trigger('click');
    await h.tick();
    const resAfterExpand = h.pageEl.querySelectorAll('.craft-goal-opt');
    assert.ok(resAfterExpand.length > resBeforeExpand.length && resAfterExpand.length >= 35);

    // 3. Fire damage component=1 min=45 max=45 preserves 45 on component 1 through preview, apply & resume
    const gForm2 = h.pageEl.querySelectorAll('.craft-goal-form')[0];
    const gIn2 = h.findTag('input').filter(i => i.parentNode === gForm2 || i.parentNode?.parentNode === gForm2);
    gIn2[0].value = 'fire damage';
    gIn2[2].value = '45';
    gIn2[3].value = '45';
    gIn2[4].value = '1';
    for (const inp of [gIn2[0], gIn2[2], gIn2[3], gIn2[4]]) await inp.trigger('input');
    await gForm2.trigger('submit');
    await h.tick();

    const fireOpts = h.pageEl.querySelectorAll('.craft-goal-opt');
    const firstAvailPick = fireOpts.map(r => r.children[1]).find(b => b && !b.disabled);
    assert.ok(firstAvailPick, 'Should find available Fire Damage comp-1 45 option');
    await firstAvailPick.trigger('click');
    await h.tick();

    // Check values in selected chip editor: comp 1 must be 45 and violating it blocks apply until unbound
    const valInputs = h.pageEl.querySelectorAll('.craft-val-field').map(f => f.children.find(c => c.tagName === 'INPUT'));
    assert.equal(valInputs.length, 2);
    assert.equal(valInputs[1].value, '45');

    valInputs[1].value = '40';
    await valInputs[1].trigger('change');
    await h.tick();
    assert.equal(h.pageEl.querySelectorAll('.craft-apply-btn')[0].disabled, true, 'Out-of-goal value 40 must block apply');

    // Restore 45 and apply
    const curValInputs = h.pageEl.querySelectorAll('.craft-val-field').map(f => f.children.find(c => c.tagName === 'INPUT'));
    curValInputs[1].value = '45';
    await curValInputs[1].trigger('change');
    await h.tick();
    const applyBtn = h.pageEl.querySelectorAll('.craft-apply-btn')[0];
    assert.equal(applyBtn.disabled, false);
    await applyBtn.trigger('click');
    await h.tick();

    // Verify persisted step has [x, 45] AND survives fresh resume
    const planId = h.storage.get('poe2_craft_active_plan_v1');
    assert.ok(planId);
    const applyReq = h.apiCalls.filter(c => c.path === '/api/crafting/apply').at(-1);
    assert.equal(applyReq.body.selection.adds[0].values[1], 45);
    assert.deepEqual(applyReq.body.selection.adds[0].goal, { component: 1, targetRange: [45, 45] });

    const h2 = createRealHarness(dir);
    h2.storage.set('poe2_craft_active_plan_v1', planId);
    await h2.controller.setVisible(true);
    await h2.tick();
    assert.ok(h2.apiCalls.some(c => c.path === '/api/crafting/resume' && c.body.planId === planId));
    assert.match(h2.pageEl.querySelector('#craft-item-card').textContent, /45/);

    // After apply, Goal tab must NOT still carry old Normal-stage Transmutation results
    await h2.pageEl.querySelectorAll('.craft-more-methods')[0].trigger('click');
    const hModeBtns = h2.pageEl.querySelectorAll('.craft-mode-tabs')[0].children;
    await hModeBtns[1].trigger('click');
    await h2.tick();
    assert.equal(h2.pageEl.querySelectorAll('.craft-goal-opt').length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('real pool: Ruby Ring blank & unique fallback preserve base implicits for Divine Orb + Blessed Omen, plus input focus & lang retention', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-craft-ui-ruby-'));
  try {
    const h = createRealHarness(dir);
    await h.controller.setVisible(true);
    await h.tick();

    // Select Ruby Ring, set ilvl=64, change lang -> ilvl stays 64
    const baseSel = h.pageEl.querySelector('#craft-base-select');
    baseSel.value = 'Ruby Ring';
    await baseSel.trigger('change');
    const ilvlIn = h.pageEl.querySelector('#craft-base-ilvl');
    ilvlIn.value = '64';
    await ilvlIn.trigger('input');

    h.setLang('en');
    await h.tick();
    assert.equal(h.pageEl.querySelector('#craft-base-ilvl').value, '64');
    assert.equal(h.pageEl.querySelector('#craft-base-select').value, 'Ruby Ring');

    // Start blank Ruby Ring -> base implicit should exist & Divine_Orb + Omen_of_the_Blessed work
    await h.pageEl.querySelector('#craft-start-blank').trigger('click');
    await h.tick();
    assert.match(h.pageEl.querySelector('#craft-item-card').textContent, /Fire Resistance/i);

    await h.pageEl.querySelectorAll('.craft-more-methods')[0].trigger('click');
    const searchInputBefore = h.pageEl.querySelectorAll('.craft-search-input')[0];
    searchInputBefore.value = 'Divine';
    await searchInputBefore.trigger('input');
    await new Promise(r => setTimeout(r, 200));
    const searchInputAfter = h.pageEl.querySelectorAll('.craft-search-input')[0];
    assert.equal(searchInputAfter, searchInputBefore, 'Action search input DOM node must stay preserved across refresh');

    // Select Divine Orb and Omen of the Blessed
    const omenBtns = h.pageEl.querySelectorAll('.craft-omen-chip');
    const blessedBtn = omenBtns.find(b => b.textContent.includes('Blessed'));
    assert.ok(blessedBtn);
    await blessedBtn.trigger('click');
    await h.tick();

    const divineCard = h.pageEl.querySelectorAll('.craft-action-card').find(c => c.textContent.includes('Divine Orb'));
    assert.ok(divineCard);
    await divineCard.trigger('click');
    await h.tick();
    assert.ok(h.pageEl.querySelectorAll('.craft-divine-row').length === 1, 'Blessed Divine Orb must target the Ruby Ring implicit');

    // Clear Omen of the Blessed before cross-mode goal search
    const noneOmenBtn = h.pageEl.querySelectorAll('.craft-omen-chip')[0];
    await noneOmenBtn.trigger('click');
    await h.tick();

    // Cross-mode goal pick while material filter active: filter 'Transmutation', search Life>=90, pick Orb of Alchemy
    searchInputAfter.value = 'Transmutation';
    await searchInputAfter.trigger('input');
    await new Promise(r => setTimeout(r, 200));

    // Verify actions call did NOT send leftover selection.adds
    const lastActionsCall = h.apiCalls.filter(c => c.path === '/api/crafting/actions').at(-1);
    assert.equal(lastActionsCall.body.selection.adds, undefined);

    const modeTabs = h.pageEl.querySelectorAll('.craft-mode-tabs')[0].children;
    await modeTabs[1].trigger('click');
    await h.tick();
    const gForm = h.pageEl.querySelectorAll('.craft-goal-form')[0];
    const gInputs = h.findTag('input').filter(i => i.parentNode === gForm || i.parentNode?.parentNode === gForm);
    gInputs[0].value = 'maximum life';
    gInputs[2].value = '90';
    await gInputs[0].trigger('input');
    await gInputs[2].trigger('input');
    await gForm.trigger('submit');
    await h.tick();

    const alchGroup = h.pageEl.querySelectorAll('.craft-goal-group').find(g => g.textContent.includes('Orb of Alchemy'));
    assert.ok(alchGroup, 'Orb of Alchemy should appear in goal search despite material filter in Actions tab');
    const alchPick = alchGroup.querySelectorAll('.craft-goal-opt')[0].children[1];
    assert.equal(alchPick.disabled, false);
    await alchPick.trigger('click');
    await h.tick();
    assert.match(h.pageEl.querySelector('#craft-outcomes-panel').textContent, /Orb of Alchemy/);

    // Unique Ruby Ring fallback also retains base implicit
    await h.controller.openForItem({ baseName: 'Ruby Ring', rarity: 'UNIQUE', affixData: { slug: 'Rings', isUnique: true }, itemLevel: 80 });
    await h.tick();
    assert.match(h.pageEl.querySelector('#craft-item-card').textContent, /Fire Resistance/i);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const routeItem = { baseName: 'Iron Ring', rarity: 'rare', itemLevel: 82, affixes: [
  { instanceId: 'a', affixType: 'suffix', family: 'FireResistance', lines: ['+34% 火焰抗性'], values: [34] },
  { instanceId: 'b', affixType: 'suffix', family: 'ColdResistance', lines: ['+21% 冰霜抗性'], values: [21] },
  { instanceId: 'c', affixType: 'suffix', family: 'Strength', lines: ['+10 力量'], fractured: true, values: [10] },
  { instanceId: 'd', affixType: 'prefix', family: 'Mana', lines: ['+10 魔力'], values: [10] },
] };

test('unrevealed affix opens its reveal action and only offers its own auxiliary', async () => {
  const h = createRealHarness();
  const rows = cls => h.pageEl.querySelectorAll('.' + cls);
  const last = op => h.apiCalls.filter(c => c.path.endsWith('/' + op)).at(-1)?.body;
  await h.controller.setVisible(true);
  await h.controller.openForItem({ ...routeItem, affixes: [
    { instanceId: 'hidden', affixType: 'suffix', unrevealed: true, desecrated: true, text: 'Desecrated Suffix' },
  ] });
  await rows('craft-reveal-affix')[0].trigger('click');
  assert.equal(last('auxiliaries').actionId, 'Reveal_Desecrated');
  assert.equal(last('outcomes').actionId, 'Reveal_Desecrated');
  const chips = rows('craft-omen-chip').filter(row => row.dataset.omen);
  assert.deepEqual(chips.map(row => row.dataset.omen).sort(), [
    'Omen_of_Abyssal_Echoes', 'Omen_of_the_Liege', 'Omen_of_the_Blackblooded', 'Omen_of_the_Sovereign',
  ].sort());
  assert.equal(chips[0].disabled, false);
  await chips[0].trigger('click');
  await h.tick();
  assert.equal(last('preview').selection.omen, 'Omen_of_Abyssal_Echoes');
  await rows('craft-outcome-row').find(row => !row.disabled).trigger('click');
  await h.tick();
  assert.equal(last('preview').actionId, 'Reveal_Desecrated');
  assert.match(h.pageEl.querySelector('#craft-outcomes-panel').textContent, /重掷整组揭示选项一次/);
  await rows('craft-apply-btn')[0].trigger('click');
  await h.tick();
  assert.equal(last('apply').selection.omen, 'Omen_of_Abyssal_Echoes');
  assert.equal(rows('craft-reveal-affix').length, 0);
});

test('affix-first removal keeps the exact target, hides unrelated materials, supports single, double and replacement', async () => {
  const h = createRealHarness();
  const rows = cls => h.pageEl.querySelectorAll('.' + cls);
  const del = id => rows('craft-delete-affix').find(b => b.dataset.instance === id);
  const route = id => rows('craft-route').find(b => b.dataset.action === id);
  const omen = id => rows('craft-route-omen').find(b => b.dataset.omen === id);
  await h.controller.setVisible(true);
  await h.controller.openForItem(routeItem);
  assert.equal(rows('craft-keep-check').length, 0);
  assert.equal(rows('craft-mode-tabs').length, 0);
  assert.equal(h.apiCalls.some(c => c.path.endsWith('/actions')), false);
  assert.equal(del('c').disabled, true);
  await del('a').trigger('click');
  assert.deepEqual(h.apiCalls.at(-1).body.intent, { operation: 'remove', targetId: 'a' });
  assert.ok(!route('Exalted_Orb'));
  await route('Chaos_Orb').trigger('click');
  assert.equal(rows('craft-remove-chips').length, 0);
  assert.ok(rows('craft-outcome-row').length);
  await rows('craft-outcome-row')[0].trigger('click');
  await h.tick();
  const preview = () => h.apiCalls.filter(c => c.path.endsWith('/preview')).at(-1).body.selection;
  assert.equal(preview().removeId, 'a');
  assert.ok(preview().adds[0].id);
  assert.equal(rows('craft-apply-btn')[0].disabled, false);
  await route('Orb_of_Annulment').trigger('click');
  assert.doesNotMatch(h.pageEl.querySelector('#craft-outcomes-panel').textContent, /保留要求|保护其他词缀/);
  assert.deepEqual(preview(), { removeId: 'a' });
  assert.ok(!omen('Omen_of_Sinistral_Annulment'));
  await omen('Omen_of_Dextral_Annulment').trigger('click');
  assert.match(rows('craft-removal-odds')[0].textContent, /1\/2/);
  assert.equal(rows('is-at-risk').length, 2);
  await omen('Omen_of_Greater_Annulment').trigger('click');
  assert.equal(rows('craft-apply-btn')[0].disabled, true);
  const choices = rows('craft-remove-chips')[0].children;
  assert.equal(choices.length, 2);
  await choices.find(b => b.textContent.includes('冰霜')).trigger('click');
  await h.tick();
  assert.deepEqual(preview(), { removeIds: ['a', 'b'], omen: 'Omen_of_Greater_Annulment' });
  await rows('craft-apply-btn')[0].trigger('click');
  assert.deepEqual(rows('craft-delete-affix').map(b => b.dataset.instance), ['d', 'c']);
  assert.ok(!rows('craft-route').length && !rows('craft-apply-btn').length);
  await h.pageEl.querySelector('#craft-undo-btn').trigger('click');
  assert.ok(del('a') && del('b'));
  await h.pageEl.querySelector('#craft-redo-btn').trigger('click');
  assert.ok(!del('a') && !del('b'));
});

test('affix-first add translates target into the chosen source, binds the result and resets on snapshot change', async () => {
  const h = createRealHarness();
  const rows = cls => h.pageEl.querySelectorAll('.' + cls);
  const route = id => rows('craft-route').find(b => b.dataset.action === id);
  await h.controller.setVisible(true);
  await h.controller.openForItem({ ...routeItem, rarity: 'magic', affixes: [routeItem.affixes[0]] });
  await rows('craft-add-affix')[0].trigger('click');
  await rows('craft-target-next')[0].trigger('click');
  assert.equal(h.apiCalls.at(-1).body.filter.offset, 30);
  const input = h.pageEl.querySelector('#craft-target-search');
  input.value = 'maximum Life';
  await input.trigger('input');
  await new Promise(r => setTimeout(r, 175));
  assert.equal(h.pageEl.querySelector('#craft-target-search'), input);
  const target = rows('craft-target-row').find(row => /80.?99/.test(row.textContent));
  assert.ok(target);
  await target.trigger('click');
  const intent = h.apiCalls.at(-1).body.intent;
  assert.equal(intent.operation, 'add');
  assert.ok(intent.targetId && !intent.affixType);
  assert.ok(route('Essence_of_the_Body') && route('Orb_of_Augmentation'));
  assert.ok(!route('Exalted_Orb') && !route('Chaos_Orb'));
  await route('Essence_of_the_Body').trigger('click');
  assert.equal(rows('craft-outcome-row').length, 0);
  assert.equal(rows('craft-selected-chip-top')[0].children.length, 1);
  const value = rows('craft-val-field')[0].children[1];
  value.value = '94';
  await value.trigger('change');
  await h.tick();
  await rows('craft-apply-btn')[0].trigger('click');
  const req = h.apiCalls.find(c => c.path.endsWith('/apply')).body;
  assert.equal(req.actionId, 'Essence_of_the_Body');
  assert.notEqual(req.selection.adds[0].id, intent.targetId);
  assert.deepEqual(req.selection.adds[0].values, [94]);
  assert.equal(rows('craft-route').length, 0);
  assert.match(h.pageEl.querySelector('#craft-item-card').textContent, /94/);
  assert.equal(h.pageEl.querySelector('#craft-target-search').value, '');
  await h.controller.openForItem({ ...routeItem, corrupted: true });
  assert.ok(rows('craft-delete-affix').every(b => b.disabled));
  assert.ok(rows('craft-add-affix')[0].disabled);
  assert.equal(rows('craft-target-row').length, 0);
});

test('Rule v4: impact highlighting, exclusion reasons, double-removal odds and dual-omen stacking', async () => {
  const leveledItem = {
    baseName: 'Iron Ring',
    rarity: 'rare',
    itemLevel: 82,
    affixes: [
      { instanceId: 'a', affixType: 'suffix', family: 'FireResistance', lines: ['+8% to Fire Resistance'], values: [8] },
      { instanceId: 'b', affixType: 'suffix', family: 'ColdResistance', lines: ['+34% to Cold Resistance'], values: [34] },
      { instanceId: 'c', affixType: 'suffix', family: 'Strength', lines: ['+10 to Strength'], fractured: true, values: [10] },
      { instanceId: 'd', affixType: 'prefix', family: 'Mana', lines: ['+10 to maximum Mana'], values: [10] },
    ],
  };

  const h = createRealHarness();
  const rows = cls => h.pageEl.querySelectorAll('.' + cls);
  const del = id => rows('craft-delete-affix').find(b => b.dataset.instance === id);
  const route = id => rows('craft-route').find(b => b.dataset.action === id);
  const omen = id => rows('craft-route-omen').find(b => b.dataset.omen === id);

  await h.controller.setVisible(true);
  await h.controller.openForItem(leveledItem);

  // 1. Dextral Annulment: 2 suffixes removable (a, b), fractured (c) & prefix (d) excluded with reasons + 1/2 (50.0%) odds
  await del('a').trigger('click');
  await route('Orb_of_Annulment').trigger('click');
  await omen('Omen_of_Dextral_Annulment').trigger('click');
  await h.tick();

  assert.equal(rows('is-at-risk').length, 2);
  assert.equal(rows('is-impact-excluded').length, 2);
  assert.equal(rows('craft-impact-summary').length, 1);
  assert.match(rows('craft-impact-summary')[0].textContent, /2/);
  const exclText = rows('is-excluded-reason').map(e => e.textContent).join(' | ');
  assert.match(exclText, /已破裂排除/);
  assert.match(exclText, /非目标侧排除/);
  assert.match(rows('craft-removal-odds')[0].textContent, /1\/2\s*\(50\.0%\)/);

  // 2. Greater Annulment (double removal): switches cleanly from non-stackable omen & shows pair + single odds
  await omen('Omen_of_Greater_Annulment').trigger('click');
  await h.tick();
  const choices = rows('craft-remove-chips')[0].children;
  await choices.find(b => /34%|冰霜|Cold/i.test(b.textContent)).trigger('click');
  await h.tick();
  assert.match(rows('craft-removal-odds')[0].textContent, /1\/3/);
  assert.match(rows('craft-removal-odds')[0].textContent, /2\/3/);

  // 3. Chaos Orb dual-omen stacking: click Dextral Erasure first (unlocking Whittling even though prefix Mana is lower iLvl!)
  await del('a').trigger('click');
  await route('Chaos_Orb').trigger('click');
  await h.tick();
  await omen('Omen_of_Dextral_Erasure').trigger('click');
  await h.tick();
  assert.equal(omen('Omen_of_Whittling').classList.contains('is-stackable'), true);

  await omen('Omen_of_Whittling').trigger('click');
  await h.tick();
  const lastPreview = h.apiCalls.filter(c => c.path.endsWith('/preview')).at(-1).body.selection;
  assert.deepEqual(lastPreview.omens, ['Omen_of_Dextral_Erasure', 'Omen_of_Whittling']);
  assert.equal(lastPreview.omen, undefined);

  // Higher-level suffix (b) excluded as '需求等级更高', prefix (d) as '非目标侧排除', fractured (c) as '已破裂排除'
  const stackedExcl = rows('is-excluded-reason').map(e => e.textContent).join(' | ');
  assert.match(stackedExcl, /需求等级更高/);
  assert.match(stackedExcl, /非目标侧排除/);
  assert.match(stackedExcl, /已破裂排除/);

  // Toggle Whittling off -> collapses back cleanly to single omen 'Omen_of_Dextral_Erasure'
  await omen('Omen_of_Whittling').trigger('click');
  await h.tick();
  const unstackedPreview = h.apiCalls.filter(c => c.path.endsWith('/preview')).at(-1).body.selection;
  assert.equal(unstackedPreview.omen, 'Omen_of_Dextral_Erasure');
  assert.equal(unstackedPreview.omens, undefined);
});

test('Rule v4: directed vs weight_share probability modes and Divine + Blessed implicit impact', async () => {
  const h = createRealHarness();
  const rows = cls => h.pageEl.querySelectorAll('.' + cls);
  const route = id => rows('craft-route').find(b => b.dataset.action === id);

  await h.controller.setVisible(true);

  // 1. Magic ring -> directed Essence certainty badge
  await h.controller.openForItem({ ...routeItem, rarity: 'magic', affixes: [routeItem.affixes[0]] });
  await rows('craft-add-affix')[0].trigger('click');
  const input = h.pageEl.querySelector('#craft-target-search');
  input.value = 'maximum Life';
  await input.trigger('input');
  await new Promise(r => setTimeout(r, 175));
  const target = rows('craft-target-row').find(r => /80.?99/.test(r.textContent));
  await target.trigger('click');
  await route('Essence_of_the_Body').trigger('click');
  await h.tick();
  assert.equal(rows('is-known').filter(el => el.classList.contains('craft-prob-row')).length, 1);
  assert.match(h.pageEl.querySelector('#craft-preview-box').textContent, /定向必中.*100%/);

  // 2. The PoB 0.28 ring pool now maps the 1.0.1 rows, so show a weight share while keeping the exact hit chance pending.
  await h.controller.openForItem({ ...routeItem, rarity: 'rare', affixes: [routeItem.affixes[0]] });
  await rows('craft-add-affix')[0].trigger('click');
  const input2 = h.pageEl.querySelector('#craft-target-search');
  input2.value = 'maximum Life';
  await input2.trigger('input');
  await new Promise(r => setTimeout(r, 175));
  const target2 = rows('craft-target-row').find(r => /80.?99/.test(r.textContent));
  await target2.trigger('click');
  await route('Exalted_Orb').trigger('click');
  await h.tick();
  assert.ok(rows('craft-prob-row').some(el => el.classList.contains('is-weight')));
  assert.ok(rows('craft-prob-row').some(el => el.classList.contains('is-pending')),
    'the weighted share must not be presented as an exact in-game probability');

  // 3. Ruby Ring with Blessed Omen + Divine Orb highlights implicit as target & excludes explicit affix
  await h.pageEl.querySelector('#craft-base-select').trigger('change');
  // Start Ruby Ring blank then add one explicit via Transmutation, then inspect Divine + Blessed
  const baseSel = h.pageEl.querySelector('#craft-base-select');
  baseSel.value = 'Ruby Ring';
  await baseSel.trigger('change');
  await h.pageEl.querySelector('#craft-start-blank').trigger('click');
  await h.tick();
  await rows('craft-more-methods')[0].trigger('click');
  await rows('craft-action-card').find(c => c.textContent.includes('蜕变石')).trigger('click');
  await h.tick();
  await rows('craft-outcome-row')[0].trigger('click');
  await h.tick();
  await rows('craft-apply-btn')[0].trigger('click');
  await h.tick();

  // After apply, centerMode stays on 'actions'
  const blessedChip = rows('craft-omen-chip').find(b => b.textContent.includes('祝福'));
  await blessedChip.trigger('click');
  await h.tick();
  await rows('craft-action-card').find(c => c.textContent.includes('神圣石')).trigger('click');
  await h.tick();

  assert.equal(rows('is-impact-target').length, 1, 'Only Ruby Ring base implicit should be marked divine target');
  assert.equal(rows('is-impact-excluded').length, 1, 'Explicit affix must be marked out_of_scope');
  assert.match(rows('is-excluded-reason')[0].textContent, /不在重掷范围/);
});

test('Rule v4: cumulative materialTotals bar, lazy history timeline, compare and undo sync', async () => {
  const h = createRealHarness();
  const rows = cls => h.pageEl.querySelectorAll('.' + cls);
  await h.controller.setVisible(true);

  const baseSel = h.pageEl.querySelector('#craft-base-select');
  baseSel.value = 'Iron Ring';
  await baseSel.trigger('change');
  await h.pageEl.querySelector('#craft-start-blank').trigger('click');
  await h.tick();

  // History should NOT be fetched while collapsed
  assert.equal(h.apiCalls.some(c => c.path.endsWith('/history')), false);

  // Step 1: Orb of Transmutation
  await rows('craft-more-methods')[0].trigger('click');
  await h.tick();
  await rows('craft-action-card').find(c => c.textContent.includes('蜕变石')).trigger('click');
  await h.tick();
  await rows('craft-outcome-row')[0].trigger('click');
  await h.tick();
  await rows('craft-apply-btn')[0].trigger('click');
  await h.tick();

  // Step 2: Orb of Augmentation (centerMode remains in 'actions' after apply)
  await rows('craft-action-card').find(c => c.textContent.includes('增幅石')).trigger('click');
  await h.tick();
  await rows('craft-outcome-row')[0].trigger('click');
  await h.tick();
  await rows('craft-apply-btn')[0].trigger('click');
  await h.tick();

  // Cumulative material bar should list both steps without opening timeline
  const matBar = h.pageEl.querySelector('#craft-materials-bar');
  assert.equal(matBar.hidden, false);
  assert.match(matBar.textContent, /蜕变石\s*×1/);
  assert.match(matBar.textContent, /增幅石\s*×1/);
  assert.equal(h.apiCalls.some(c => c.path.endsWith('/history')), false);

  // Open timeline -> loads history (3 frames)
  const historyPanel = h.pageEl.querySelector('#craft-history-panel');
  historyPanel.open = true;
  await historyPanel.trigger('toggle');
  await h.tick();

  assert.ok(h.apiCalls.some(c => c.path.endsWith('/history')));
  const frames = rows('craft-history-frame');
  assert.equal(frames.length, 3);
  assert.equal(frames[2].classList.contains('is-current'), true);

  // Compare Frame 0 -> Frame 2
  await h.pageEl.querySelector('#craft-compare-btn').trigger('click');
  await h.tick();
  const cmpRes = h.pageEl.querySelector('#craft-compare-result');
  assert.ok(cmpRes);
  assert.match(cmpRes.textContent, /间隔 2 步/);
  assert.match(cmpRes.textContent, /普通\s*→\s*魔法/);
  assert.match(cmpRes.textContent, /蜕变石\s*×1/);
  assert.match(cmpRes.textContent, /增幅石\s*×1/);

  // Undo -> materialsBar drops Augmentation, frame 2 marked is-redo
  await h.pageEl.querySelector('#craft-undo-btn').trigger('click');
  await h.tick();
  assert.match(matBar.textContent, /蜕变石\s*×1/);
  assert.doesNotMatch(matBar.textContent, /增幅石/);
  const framesAfterUndo = rows('craft-history-frame');
  assert.equal(framesAfterUndo[1].classList.contains('is-current'), true);
  assert.equal(framesAfterUndo[2].classList.contains('is-redo'), true);
});

test('Acceptance #1: Greater Annulment in actions mode supports 2-target picking, repicking, cancelling and switching back to single', async () => {
  const h = createRealHarness();
  const rows = cls => h.pageEl.querySelectorAll('.' + cls);
  await h.controller.setVisible(true);
  await h.controller.openForItem(routeItem);

  await rows('craft-more-methods')[0].trigger('click');
  await h.tick();
  await rows('craft-omen-chip').find(b => b.textContent.includes('强效剥离')).trigger('click');
  await h.tick();
  await rows('craft-action-card').find(c => c.textContent.includes('剥离石')).trigger('click');
  await h.tick();

  // Pick 1st from right panel ('a' Fire Res): candidates must remain on both panels and preview must NOT send single removeId
  const rightBtns1 = rows('craft-remove-chips')[0].children;
  assert.equal(rightBtns1.length, 3);
  await rightBtns1.find(b => b.textContent.includes('火焰')).trigger('click');
  await h.tick();

  const midPreviewReq = h.apiCalls.filter(c => c.path.endsWith('/preview')).at(-1).body.selection;
  assert.equal(midPreviewReq.removeId, undefined);
  assert.equal(midPreviewReq.removeIds, undefined);
  assert.equal(rows('craft-apply-btn')[0].disabled, true);
  assert.equal(rows('craft-remove-chips')[0].children.length, 3);
  assert.equal(rows('craft-affix-actions').flatMap(w => w.children).length, 3);

  // Pick 2nd from left panel ('b' Cold Res; note prefixes render before suffixes on the card!): now preview receives removeIds: ['a', 'b']
  const leftCards = rows('craft-affix-item');
  await leftCards.find(c => c.textContent.includes('冰霜')).querySelectorAll('.craft-mini-btn')[0].trigger('click');
  await h.tick();
  const fullPreviewReq = h.apiCalls.filter(c => c.path.endsWith('/preview')).at(-1).body.selection;
  assert.deepEqual(fullPreviewReq.removeIds, ['a', 'b']);
  assert.equal(rows('craft-apply-btn')[0].disabled, false);

  // Re-pick 3rd ('d' Mana) from left panel -> ['b', 'd'], cancel 'd' from right panel -> ['b']
  await rows('craft-affix-item').find(c => c.textContent.includes('魔力')).querySelectorAll('.craft-mini-btn')[0].trigger('click');
  await h.tick();
  assert.deepEqual(h.apiCalls.filter(c => c.path.endsWith('/preview')).at(-1).body.selection.removeIds, ['b', 'd']);

  await rows('craft-remove-chips')[0].children.find(b => b.textContent.includes('魔力')).trigger('click');
  await h.tick();
  assert.equal(rows('craft-apply-btn')[0].disabled, true);

  // Turn off Greater Annulment -> kept single target ('b') converts to valid single removal!
  await rows('craft-omen-chip').find(b => b.textContent.includes('强效剥离')).trigger('click');
  await h.tick();
  const singleReq = h.apiCalls.filter(c => c.path.endsWith('/preview')).at(-1).body.selection;
  assert.equal(singleReq.removeIds, undefined);
  assert.equal(singleReq.removeId, 'b');
  assert.equal(rows('craft-apply-btn')[0].disabled, false);
});

test('Acceptance #2: Divine Orb <-> Omen of the Blessed reconciles rolls in both toggle directions', async () => {
  const rubyWithExplicit = {
    baseName: 'Ruby Ring',
    slug: 'Rings',
    rarity: 'magic',
    itemLevel: 82,
    implicits: [{
      instanceId: 'implicit-0',
      affixType: 'implicit',
      pool: 'base_implicit',
      baseImplicit: true,
      ranges: [[20, 30]],
      values: [24],
      lines: ['+24% to Fire Resistance'],
      linesByLang: { cn: ['+24% 火焰抗性'] },
    }],
    affixes: [{
      instanceId: 'orig-life',
      affixType: 'prefix',
      family: 'IncreasedLife',
      ranges: [[80, 99]],
      values: [83],
      lines: ['+83 to maximum Life'],
      linesByLang: { cn: ['+83 最大生命'] },
    }],
  };

  const h = createRealHarness();
  const rows = cls => h.pageEl.querySelectorAll('.' + cls);
  await h.controller.setVisible(true);
  await h.controller.openForItem(rubyWithExplicit);

  await rows('craft-more-methods')[0].trigger('click');
  await h.tick();
  // Select Divine Orb FIRST (before Blessed Omen)
  await rows('craft-action-card').find(c => c.textContent.includes('神圣石')).trigger('click');
  await h.tick();
  assert.equal(rows('craft-divine-row').length, 2);

  // Edit implicit roll to 27
  const impInput = rows('craft-divine-row')[0].querySelectorAll('.craft-val-field')[0].children[1];
  impInput.value = '27';
  await impInput.trigger('change');
  await h.tick();

  // Enable Omen of the Blessed AFTER editing Divine rolls -> explicit roll must be pruned cleanly
  await rows('craft-omen-chip').find(b => b.textContent.includes('祝福')).trigger('click');
  await h.tick();
  assert.equal(rows('craft-divine-row').length, 1);
  const blessedPreview = h.apiCalls.filter(c => c.path.endsWith('/preview')).at(-1).body.selection;
  assert.deepEqual(blessedPreview.rolls, { 'implicit-0': [27] });
  assert.equal(rows('craft-apply-btn')[0].disabled, false);

  // Toggle Blessed OFF -> keeps 27 and restores explicit roll cleanly
  await rows('craft-omen-chip').find(b => b.textContent.includes('祝福')).trigger('click');
  await h.tick();
  assert.equal(rows('craft-divine-row').length, 2);
  const unblessedPreview = h.apiCalls.filter(c => c.path.endsWith('/preview')).at(-1).body.selection;
  assert.deepEqual(unblessedPreview.rolls['implicit-0'], [27]);
  assert.ok(Array.isArray(unblessedPreview.rolls['orig-life']));
  assert.equal(rows('craft-apply-btn')[0].disabled, false);

  // Re-enable Blessed and apply -> saved item has +27% Fire Res and untouched +83 Life
  await rows('craft-omen-chip').find(b => b.textContent.includes('祝福')).trigger('click');
  await h.tick();
  await rows('craft-apply-btn')[0].trigger('click');
  await h.tick();
  const cardText = h.pageEl.querySelector('#craft-item-card').textContent;
  assert.match(cardText, /27%/);
  assert.match(cardText, /83/);
});

test('Acceptance #3 & #5: reverse unstack clears incompatible Whittling safely and preserves compatible replacement adds', async () => {
  const unstackItem = {
    baseName: 'Iron Ring',
    rarity: 'rare',
    itemLevel: 82,
    affixes: [
      { instanceId: 'a', affixType: 'suffix', family: 'FireResistance', lines: ['+21% to Fire Resistance'], values: [21] },
      { instanceId: 'b', affixType: 'suffix', family: 'ColdResistance', lines: ['+34% to Cold Resistance'], values: [34] },
      { instanceId: 'c', affixType: 'suffix', family: 'Strength', lines: ['+10 to Strength'], fractured: true, values: [10] },
      { instanceId: 'd', affixType: 'prefix', family: 'Mana', lines: ['+10 to maximum Mana'], values: [10] },
    ],
  };

  const h = createRealHarness();
  const rows = cls => h.pageEl.querySelectorAll('.' + cls);
  const del = id => rows('craft-delete-affix').find(b => b.dataset.instance === id);
  const route = id => rows('craft-route').find(b => b.dataset.action === id);
  const omen = id => rows('craft-route-omen').find(b => b.dataset.omen === id);

  await h.controller.setVisible(true);
  await h.controller.openForItem(unstackItem);

  // Issue 5 (Part A): Delete Fire Res -> Chaos_Orb -> pick replacement & set value -> toggle Dextral_Erasure preserves add+value
  await del('a').trigger('click');
  await h.tick();
  await route('Chaos_Orb').trigger('click');
  await h.tick();
  assert.equal(Boolean(omen('Omen_of_Whittling')), false, 'Whittling must not appear before Dextral Erasure');

  await rows('craft-outcome-row')[0].trigger('click');
  await h.tick();
  const chosenAddId = h.apiCalls.filter(c => c.path.endsWith('/preview')).at(-1).body.selection.adds[0].id;
  const valField = rows('craft-val-field')[0].children[1];
  const minVal = Number(valField.min);
  valField.value = String(minVal);
  await valField.trigger('change');
  await h.tick();

  // Enable Dextral Erasure -> selected replacement affix & manual value remain preserved!
  await omen('Omen_of_Dextral_Erasure').trigger('click');
  await h.tick();
  const afterOmenSel = h.apiCalls.filter(c => c.path.endsWith('/preview')).at(-1).body.selection;
  assert.equal(afterOmenSel.removeId, 'a');
  assert.equal(afterOmenSel.omen, 'Omen_of_Dextral_Erasure');
  assert.equal(afterOmenSel.adds?.[0]?.id, chosenAddId);
  assert.deepEqual(afterOmenSel.adds?.[0]?.values, [minVal]);
  assert.equal(rows('craft-apply-btn')[0].disabled, false);

  // Issue 3: Stack Whittling on top of Dextral Erasure, then remove Dextral Erasure FIRST
  await omen('Omen_of_Whittling').trigger('click');
  await h.tick();
  assert.deepEqual(h.apiCalls.filter(c => c.path.endsWith('/preview')).at(-1).body.selection.omens,
    ['Omen_of_Dextral_Erasure', 'Omen_of_Whittling']);

  await omen('Omen_of_Dextral_Erasure').trigger('click');
  await h.tick();
  const afterUnstackSel = h.apiCalls.filter(c => c.path.endsWith('/preview')).at(-1).body.selection;
  assert.equal(afterUnstackSel.removeId, 'a', 'Must preserve user Fire Res target a, never Mana d');
  assert.equal(afterUnstackSel.omen, undefined, 'Incompatible Whittling must be cleared');
  assert.equal(afterUnstackSel.omens, undefined);
  assert.equal(Boolean(omen('Omen_of_Whittling')), false, 'Stack-only Whittling must disappear after clearing direction limit');
  assert.match(h.pageEl.querySelector('#craft-notice').textContent, /削切/);

  // Issue 5 (Part B): Exalted Orb in actions mode clears incompatible Prefix when Dextral Exaltation (Suffix) enables, with explanation
  await h.controller.openForItem({ ...routeItem, rarity: 'rare', affixes: [routeItem.affixes[0]] });
  await rows('craft-more-methods')[0].trigger('click');
  await h.tick();
  await rows('craft-action-card').find(c => c.textContent.includes('崇高石')).trigger('click');
  await h.tick();
  await rows('craft-side-tab').find(b => b.dataset.side === 'prefix').trigger('click');
  await h.tick();
  await rows('craft-outcome-row')[0].trigger('click');
  await h.tick();
  assert.equal(rows('craft-apply-btn')[0].disabled, false);

  await rows('craft-omen-chip').find(b => b.textContent.includes('右旋崇高')).trigger('click');
  await h.tick();
  assert.match(h.pageEl.querySelector('#craft-notice').textContent, /已选词缀/);
  const postDropSel = h.apiCalls.filter(c => c.path.endsWith('/preview')).at(-1).body.selection;
  assert.equal(postDropSel.adds, undefined);
});

test('Acceptance #4 & #6: 51-step paged timeline, cross-page compare, stale compare clear, branch & resume recovery', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-craft-ui-51-'));
  try {
    const h = createRealHarness(dir);
    await h.controller.setVisible(true);
    await h.controller.openForItem({
      baseName: 'Ruby Ring',
      slug: 'Rings',
      rarity: 'normal',
      itemLevel: 82,
      implicits: [{
        instanceId: 'implicit-0',
        affixType: 'implicit',
        pool: 'base_implicit',
        baseImplicit: true,
        ranges: [[20, 30]],
        values: [20],
        lines: ['+20% to Fire Resistance'],
        linesByLang: { cn: ['+20% 火焰抗性'] },
      }],
      affixes: [],
    });

    const rows = cls => h.pageEl.querySelectorAll('.' + cls);
    await rows('craft-more-methods')[0].trigger('click');
    await h.tick();
    await rows('craft-omen-chip').find(b => b.textContent.includes('祝福')).trigger('click');
    await h.tick();
    await rows('craft-action-card').find(c => c.textContent.includes('神圣石')).trigger('click');
    await h.tick();

    // Run 51 consecutive reroll steps (52 frames total: 0..51)
    for (let step = 1; step <= 51; step++) {
      const targetVal = String(21 + (step % 9));
      const inp = rows('craft-divine-row')[0].querySelectorAll('.craft-val-field')[0].children[1];
      inp.value = targetVal;
      await inp.trigger('change');
      await h.tick();
      await rows('craft-apply-btn')[0].trigger('click');
      await h.tick();
      if (step < 51) {
        await rows('craft-action-card').find(c => c.textContent.includes('神圣石')).trigger('click');
        await h.tick();
      }
    }

    const hp = h.pageEl.querySelector('#craft-history-panel');
    hp.open = true;
    await hp.trigger('toggle');
    await h.tick();

    // Current frame 51 must be visible on page 2 (`50..51`) and selectors must expose all 52 frames (`0..51`)
    const page2Frames = rows('craft-history-frame');
    assert.equal(page2Frames.length, 2);
    assert.equal(page2Frames[1].classList.contains('is-current'), true);
    assert.match(page2Frames[1].textContent, /第 51 步/);

    const fromSel = h.pageEl.querySelector('#craft-compare-from');
    const toSel = h.pageEl.querySelector('#craft-compare-to');
    assert.equal(fromSel.children.length, 52);
    assert.equal(toSel.children.length, 52);

    // Cross-page compare 0 -> 51
    await h.pageEl.querySelector('#craft-compare-btn').trigger('click');
    await h.tick();
    assert.match(h.pageEl.querySelector('#craft-compare-result').textContent, /间隔 51 步/);

    // Issue 6: changing endpoint clears stale result immediately until Compare button is clicked again
    fromSel.value = toSel.children[51].value;
    await fromSel.trigger('change');
    toSel.value = toSel.children[49].value;
    await toSel.trigger('change');
    assert.equal(h.pageEl.querySelector('#craft-compare-result'), null);

    await h.pageEl.querySelector('#craft-compare-btn').trigger('click');
    await h.tick();
    const backCmp = h.pageEl.querySelector('#craft-compare-result').textContent;
    assert.match(backCmp, /逆向对比/);
    assert.match(backCmp, /间隔 2 步/);

    // Pagination & Jump to Current
    await rows('craft-history-prev')[0].trigger('click');
    assert.equal(rows('craft-history-frame').length, 50);
    await rows('craft-history-jump-current')[0].trigger('click');
    assert.equal(rows('craft-history-frame').length, 2);

    // Undo x2 (51 -> 49), Redo x1 (50), Undo x1 (49), apply new branch step 50 with roll 30, then resume cleanly from disk
    await h.pageEl.querySelector('#craft-undo-btn').trigger('click');
    await h.tick();
    await h.pageEl.querySelector('#craft-undo-btn').trigger('click');
    await h.tick();
    await h.pageEl.querySelector('#craft-redo-btn').trigger('click');
    await h.tick();
    await h.pageEl.querySelector('#craft-undo-btn').trigger('click');
    await h.tick();

    await rows('craft-action-card').find(c => c.textContent.includes('神圣石')).trigger('click');
    await h.tick();
    const branchInp = rows('craft-divine-row')[0].querySelectorAll('.craft-val-field')[0].children[1];
    branchInp.value = '30';
    await branchInp.trigger('change');
    await h.tick();
    await rows('craft-apply-btn')[0].trigger('click');
    await h.tick();

    assert.equal(rows('craft-history-frame').length, 1);
    assert.match(rows('craft-history-frame')[0].textContent, /第 50 步/);

    const savedPlanId = h.storage.get('poe2_craft_active_plan_v1');
    const h2 = createRealHarness(dir);
    h2.storage.set('poe2_craft_active_plan_v1', savedPlanId);
    await h2.controller.setVisible(true);
    await h2.tick();
    assert.match(h2.pageEl.querySelector('#craft-item-card').textContent, /30%/);
    const hp2 = h2.pageEl.querySelector('#craft-history-panel');
    hp2.open = true;
    await hp2.trigger('toggle');
    await h2.tick();
    assert.equal(h2.pageEl.querySelector('#craft-compare-from').children.length, 51);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Acceptance Recheck: Greater Exaltation toggle, repeated switches, directed omen switch and actions-mode subset preservation', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-craft-ui-exalt-'));
  try {
    const h = createRealHarness(dir);
    const rows = cls => h.pageEl.querySelectorAll('.' + cls);
    const last = op => h.apiCalls.filter(c => c.path.endsWith('/' + op)).at(-1)?.body;
    const toggleRouteOmen = async id => {
      await rows('craft-route-omen').find(b => b.dataset.omen === id).trigger('click');
      await h.tick();
    };

    await h.controller.setVisible(true);
    await h.controller.openForItem({ baseName: 'Iron Ring', rarity: 'rare', itemLevel: 82, affixes: [] });

    const input = h.pageEl.querySelector('#craft-target-search');
    input.value = '生命上限';
    await input.trigger('input');
    await new Promise(resolve => setTimeout(resolve, 200));
    await rows('craft-target-row').find(row => /80.?99/.test(row.textContent)).trigger('click');
    await rows('craft-route').find(b => b.dataset.action === 'Exalted_Orb').trigger('click');
    await h.tick();

    const roll = rows('craft-val-field')[0].children[1];
    roll.value = '94';
    await roll.trigger('change');
    await h.tick();
    const originalLife = structuredClone(last('preview').selection.adds[0]);
    assert.deepEqual(originalLife.values, [94]);

    // 1. Enable Greater Exaltation -> pick Strength -> turn OFF Greater Exaltation -> Life +94 must stay
    await toggleRouteOmen('Omen_of_Greater_Exaltation');
    await rows('craft-outcome-row').find(b => !b.disabled && /力量/.test(b.textContent)).trigger('click');
    await h.tick();
    assert.equal(last('preview').selection.adds.length, 2);

    await toggleRouteOmen('Omen_of_Greater_Exaltation');
    assert.deepEqual(last('preview').selection.adds, [originalLife]);
    assert.equal(last('preview').selection.omen, undefined);
    assert.equal(rows('craft-apply-btn')[0].disabled, false);
    assert.equal(rows('craft-outcome-row').length, 0);

    // 2. Repeated toggle ON + pick Strength + switch directly to Sinistral Exaltation (Prefix) -> keeps Life +94!
    await toggleRouteOmen('Omen_of_Greater_Exaltation');
    await rows('craft-outcome-row').find(b => !b.disabled && /力量/.test(b.textContent)).trigger('click');
    await h.tick();
    assert.equal(last('preview').selection.adds.length, 2);

    await toggleRouteOmen('Omen_of_Sinistral_Exaltation');
    assert.equal(last('preview').selection.omen, 'Omen_of_Sinistral_Exaltation');
    assert.deepEqual(last('preview').selection.adds, [originalLife]);
    assert.equal(rows('craft-apply-btn')[0].disabled, false);

    // Toggle Sinistral off -> still Life +94 -> apply & verify persisted journal + materialTotals
    await toggleRouteOmen('Omen_of_Sinistral_Exaltation');
    assert.deepEqual(last('preview').selection.adds, [originalLife]);
    await rows('craft-apply-btn')[0].trigger('click');
    await h.tick();

    const savedPlanId = h.storage.get('poe2_craft_active_plan_v1');
    const state = createCraftWorkspace({ storageDir: dir })('resume', { planId: savedPlanId },
      { rootDir: process.cwd(), baseRoot: process.cwd(), dataDir: process.cwd() });
    assert.deepEqual(state.item.affixes.map(m => [m.families, m.values]), [[['IncreasedLife'], [94]]]);
    assert.deepEqual(state.materialTotals.map(m => [m.id, m.quantity]), [['Exalted_Orb', 1]]);

    // 3. Actions mode: pick Prefix + Suffix under Greater Exaltation -> switch to Dextral Exaltation (Suffix) -> keeps Suffix!
    const h2 = createRealHarness();
    const rows2 = cls => h2.pageEl.querySelectorAll('.' + cls);
    const last2 = op => h2.apiCalls.filter(c => c.path.endsWith('/' + op)).at(-1)?.body;
    await h2.controller.setVisible(true);
    await h2.controller.openForItem({ baseName: 'Iron Ring', rarity: 'rare', itemLevel: 82, affixes: [] });

    await rows2('craft-more-methods')[0].trigger('click');
    await h2.tick();
    await rows2('craft-omen-chip').find(b => b.textContent.includes('强效崇高')).trigger('click');
    await h2.tick();
    await rows2('craft-action-card').find(c => c.textContent.includes('崇高石')).trigger('click');
    await h2.tick();

    await rows2('craft-side-tab').find(b => b.dataset.side === 'prefix').trigger('click');
    await h2.tick();
    await rows2('craft-outcome-row')[0].trigger('click');
    await h2.tick();

    await rows2('craft-side-tab').find(b => b.dataset.side === 'suffix').trigger('click');
    await h2.tick();
    await rows2('craft-outcome-row')[0].trigger('click');
    await h2.tick();
    assert.equal(last2('preview').selection.adds.length, 2);
    const suffixEntry = structuredClone(last2('preview').selection.adds[1]);

    // Switch directly to Dextral Exaltation (Suffix only) -> incompatible Prefix dropped, compatible Suffix retained!
    await rows2('craft-omen-chip').find(b => b.textContent.includes('右旋崇高')).trigger('click');
    await h2.tick();
    assert.equal(last2('preview').selection.omen, 'Omen_of_Dextral_Exaltation');
    assert.deepEqual(last2('preview').selection.adds, [suffixEntry]);
    assert.equal(rows2('craft-apply-btn')[0].disabled, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('template browser sets four existing mods and shows the same fracture and chaos calculation in preview and history', async () => {
  const h = createRealHarness();
  const el = id => h.pageEl.querySelector('#craft-' + id);
  const rows = cls => h.pageEl.querySelectorAll('.craft-' + cls);
  const click = async button => {
    assert.ok(button && !button.disabled, button?.textContent);
    await button.trigger('click');
    await h.tick();
  };
  await h.controller.setVisible(true);
  assert.equal(el('step-badge').hidden, true);
  await click(el('template-toggle'));
  assert.equal(el('base-rarity').value, 'rare');
  assert.ok(rows('template-base').length);
  await click(rows('template-next')[0]);
  assert.match(el('template-bases').textContent, /13–24/);
  el('base-cat').value = 'weapon.staff';
  await el('base-cat').trigger('change');
  el('base-search').value = '麻痹';
  await el('base-search').trigger('input');
  await click(rows('template-base').find(b => b.dataset.name === 'Paralysing Staff'));
  assert.match(el('template-bases').textContent, /智/);
  const tplCatBtn = id => rows('pill-btn').find(b => b.dataset.templateCategory === id);
  const allTplCatBtn = () => rows('pill-btn').find(b => b.textContent === '全部类别');
  await click(tplCatBtn('speed'));
  assert.equal(tplCatBtn('speed').getAttribute('aria-pressed'), 'true');
  assert.equal(allTplCatBtn().getAttribute('aria-pressed'), 'false');
  const speedCount = rows('template-option').length;
  await click(tplCatBtn('attributes'));
  assert.equal(tplCatBtn('speed').getAttribute('aria-pressed'), 'true');
  assert.equal(tplCatBtn('attributes').getAttribute('aria-pressed'), 'true');
  assert.ok(rows('template-option').length > speedCount);
  await click(allTplCatBtn());
  assert.equal(allTplCatBtn().getAttribute('aria-pressed'), 'true');
  for (const query of ['所有法术技能等级','魔力上限','法术暴击率','施法速度']) {
    el('template-search').value = query;
    await el('template-search').trigger('input');
    await new Promise(resolve => setTimeout(resolve, 180));
    await click(rows('template-option')[0]);
  }
  assert.equal(rows('template-existing').length, 4);
  assert.equal(h.apiCalls.some(c => c.path.endsWith('/start')), false);
  const input = rows('template-value')[0];
  input.value = '9999';
  await input.trigger('input');
  assert.ok(el('template-start').disabled);
  input.value = input.max;
  await input.trigger('input');
  const lock = rows('template-fracture')[0];
  lock.checked = true;
  await lock.trigger('change');
  assert.ok(rows('template-fracture')[1].disabled);
  const unlock = rows('template-fracture')[0];
  unlock.checked = false;
  await unlock.trigger('change');
  el('base-ilvl').value = '60';
  await el('base-ilvl').trigger('input');
  assert.ok(el('template-start').disabled);
  el('base-ilvl').value = '82';
  await el('base-ilvl').trigger('input');
  h.setLang('en');
  await h.tick();
  assert.equal(rows('template-value')[0].value, input.max);
  h.setLang('cn');
  await h.tick();
  await click(el('template-start'));
  assert.ok(el('template-editor').hidden);
  assert.equal(h.apiCalls.find(c => c.path.endsWith('/start')).body.template.length, 4);
  assert.match(el('step-badge').textContent, /第 0 步/);
  await click(rows('more-methods')[0]);
  const act = id => rows('action-card').find(b => b.dataset.action === id);
  await click(act('Fracturing_Orb'));
  await click(rows('special-editor')[0].children[1]);
  assert.match(el('preview-box').textContent, /25\.0%1\/4/);
  await click(rows('apply-btn')[0]);
  await click(act('Chaos_Orb'));
  const crit = () => rows('remove-chips')[0].children.find(b => b.textContent.includes('法术暴击率'));
  const int = () => rows('outcome-row').find(r => r.textContent.includes('31-33') && r.textContent.includes('智慧'));
  const original = int().textContent;
  await click(crit());
  const specific = int().textContent;
  assert.notEqual(specific, original);
  await click(crit());
  assert.equal(int().textContent, original);
  await click(crit());
  await click(int());
  assert.ok(specific.includes(el('preview-box').textContent.match(/普通词池权重占比：(\S+?%)/)[1]));
  const formula = rows('path-formula').at(-1).textContent;
  assert.match(formula, /^1\/3 × 1000\/\d+$/);
  await click(rows('apply-btn')[0]);
  assert.match(el('item-card').textContent, /本步路径估算/);
  el('history-panel').open = true;
  await el('history-panel').trigger('toggle');
  await h.tick();
  assert.equal(rows('history-frame').length, 3);
  assert.ok(rows('history-frame')[2].textContent.includes(formula));
});

test('staff double exalt shows available actions and facets first and reserves the last suffix slot', async () => {
  const h = createRealHarness();
  const rows = cls => h.pageEl.querySelectorAll('.craft-' + cls);
  await h.controller.setVisible(true);
  await h.controller.openForItem({ baseName:'Paralysing Staff', slug:'Staves', rarity:'rare', itemLevel:82, affixes:[
    {affixType:'prefix',fractured:true,family:'IncreaseSocketedGemLevel',pobGroup:'GlobalIncreaseSpellSkillGemLevelWeapon',values:[4]},
    {affixType:'suffix',family:'SpellCriticalStrikeChanceIncrease',values:[100]},
    {affixType:'suffix',family:'IncreasedCastSpeed',pobGroup:'CastSpeedDamageAsExtraColdHybrid',modId:'AlloyCastSpeedDamageAsExtraColdHybrid1',values:[14,43]},
  ] });
  await rows('more-methods')[0].trigger('click');
  await h.tick();
  await rows('action-card').find(c => c.dataset.action === 'Perfect_Exalted_Orb').trigger('click');
  await h.tick();
  await rows('omen-chip').find(b => b.dataset.omen === 'Omen_of_Greater_Exaltation').trigger('click');
  await h.tick();
  assert.deepEqual(rows('action-card').slice(0,3).map(c => c.dataset.action), ['Exalted_Orb','Greater_Exalted_Orb','Perfect_Exalted_Orb']);
  const categories = rows('pill-btn').filter(b => b.dataset.category);
  const firstEmpty = categories.findIndex(b => b.classList.contains('is-empty'));
  assert.ok(firstEmpty > 0 && categories.slice(firstEmpty).every(b => b.classList.contains('is-empty')));
  const side = id => rows('side-tab').find(b => b.dataset.side === id);
  assert.equal(side('suffix').children[0].textContent, '22');
  await side('suffix').trigger('click');
  await h.tick();
  assert.ok(rows('outcome-row').every(b => b.dataset.side === 'suffix'));
  await rows('outcome-row').find(r => r.textContent.includes('智慧') && !r.disabled).trigger('click');
  await h.tick();
  assert.equal(side('suffix').children[0].textContent, '0');
  assert.equal(side('prefix').children[0].textContent, '15');
  assert.equal(side('').getAttribute('aria-pressed'), 'true');
  assert.match(rows('cap-bar')[0].textContent, /后缀 2 → 3/);
  assert.match(rows('add-scope')[0].textContent, /下一条只能选前缀/);
  assert.ok(rows('outcome-row').filter(b => !b.disabled).every(b => b.dataset.side === 'prefix'));
});

test('3-layer UI: tiered Exalted Orbs show minLevel badges, share complete exalt omens, and filter outcomes by level', async () => {
  const h = createRealHarness();
  const rows = cls => h.pageEl.querySelectorAll('.' + cls);
  await h.controller.setVisible(true);
  await h.controller.openForItem({ baseName: 'Iron Ring', rarity: 'rare', itemLevel: 82, affixes: [] });

  await rows('craft-more-methods')[0].trigger('click');
  await h.tick();

  const greaterExalt = rows('craft-action-card').find(c => c.dataset.action === 'Greater_Exalted_Orb');
  const perfectExalt = rows('craft-action-card').find(c => c.dataset.action === 'Perfect_Exalted_Orb');
  assert.ok(greaterExalt && perfectExalt, 'Tiered Exalted Orbs should appear in actions list');
  assert.match(greaterExalt.textContent, /词缀等级\s*≥\s*35/);
  assert.match(perfectExalt.textContent, /词缀等级\s*≥\s*50/);

  await perfectExalt.trigger('click');
  await h.tick();

  const omens = rows('craft-omen-chip').filter(b => b.dataset.omen);
  const omenIds = omens.map(b => b.dataset.omen);
  assert.ok(omenIds.includes('Omen_of_Greater_Exaltation'), 'Perfect Exalted Orb must share exalt omens');
  assert.ok(omenIds.includes('Omen_of_Dextral_Exaltation'));
  assert.ok(omenIds.includes('Omen_of_Sinistral_Exaltation'));
  const greaterChip = omens.find(b => b.dataset.omen === 'Omen_of_Greater_Exaltation');
  assert.match(greaterChip.textContent, /一次添加两条/, 'Complete omen effect label must render cleanly');

  const outPanel = h.pageEl.querySelector('#craft-outcomes-panel');
  assert.match(outPanel.textContent, /词缀等级\s*≥\s*50/);
  const availOutcomes = rows('craft-outcome-row').filter(r => !r.disabled);
  assert.ok(availOutcomes.length > 0);
  // Available outcomes for Perfect_Exalted_Orb (minLevel 50) must have level >= 50
  for (const r of availOutcomes) {
    const lvMatch = r.textContent.match(/L(\d+)/);
    if (lvMatch) assert.ok(Number(lvMatch[1]) >= 50, `Expected mod level >= 50, got ${r.textContent}`);
  }
});

test('3-layer UI: Desecration + Sinistral Necromancy narrows full-side removals and chains into Reveal + Abyssal Echoes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-craft-ui-desecrate-'));
  try {
    const h = createRealHarness(dir);
    const rows = cls => h.pageEl.querySelectorAll('.' + cls);
    const last = op => h.apiCalls.filter(c => c.path.endsWith('/' + op)).at(-1)?.body;
    await h.controller.setVisible(true);
    await h.controller.openForItem({
      baseName: 'Iron Ring',
      rarity: 'rare',
      itemLevel: 82,
      affixes: [
        { instanceId: 'p1', affixType: 'prefix', family: 'IncreasedLife', lines: ['+45 最大生命'], fractured: true, values: [45] },
        { instanceId: 'p2', affixType: 'prefix', family: 'Mana', lines: ['+30 魔力'], values: [30] },
        { instanceId: 'p3', affixType: 'prefix', family: 'AddedPhysicalDamage', lines: ['攻击附加物理伤害'], values: [2, 4] },
        { instanceId: 's1', affixType: 'suffix', family: 'FireResistance', lines: ['+30% 火焰抗性'], values: [30] },
      ],
    });

    await rows('craft-more-methods')[0].trigger('click');
    await h.tick();

    const boneCard = rows('craft-action-card').find(c => c.dataset.action === 'Ancient_Collarbone');
    assert.ok(boneCard, 'Ancient_Collarbone should be listed');
    assert.match(boneCard.textContent, /词缀等级\s*≥\s*40/);
    assert.match(boneCard.textContent, /亵渎占位/);
    await boneCard.trigger('click');
    await h.tick();

    // Activate Sinistral Necromancy (Force Prefix) when prefixes are full -> prompt to remove 1 of 2 non-fractured prefixes
    const sinistralChip = rows('craft-omen-chip').find(b => b.dataset.omen === 'Omen_of_Sinistral_Necromancy');
    assert.ok(sinistralChip && !sinistralChip.disabled);
    assert.match(sinistralChip.textContent, /必出前缀/);
    await sinistralChip.trigger('click');
    await h.tick();

    assert.equal(rows('is-at-risk').length, 2, 'Only 2 non-fractured prefixes are removable candidates');
    assert.equal(rows('is-impact-excluded').length, 2, 'Fractured prefix and wrong-side suffix must be excluded on item card');
    assert.equal(rows('craft-remove-chips').length, 1);
    assert.equal(rows('craft-remove-chips')[0].children.length, 2);

    // Choose Mana prefix removal & Desecrated Prefix placeholder -> apply
    await rows('craft-remove-chips')[0].children.find(b => b.textContent.includes('魔力')).trigger('click');
    await rows('craft-outcome-row').find(r => !r.disabled && r.textContent.includes('未揭示亵渎前缀')).trigger('click');
    await h.tick();

    assert.equal(rows('craft-apply-btn')[0].disabled, false);
    assert.match(h.pageEl.querySelector('#craft-outcomes-panel').textContent, /方向必中|仅有一个合法占位/);
    await rows('craft-apply-btn')[0].trigger('click');
    await h.tick();

    // Item card shows unrevealed placeholder with carried minLevel >= L40 and prominent Reveal button
    const itemCardText = h.pageEl.querySelector('#craft-item-card').textContent;
    assert.match(itemCardText, /揭示 ≥ L40/);
    assert.equal(rows('craft-reveal-affix').length, 1);

    // Chain directly into Reveal + Omen of Abyssal Echoes
    await rows('craft-reveal-affix')[0].trigger('click');
    await h.tick();
    const echoChip = rows('craft-omen-chip').find(b => b.dataset.omen === 'Omen_of_Abyssal_Echoes');
    assert.ok(echoChip && !echoChip.disabled);
    await echoChip.trigger('click');
    await h.tick();
    assert.match(h.pageEl.querySelector('#craft-outcomes-panel').textContent, /重掷整组揭示选项一次/);

    await rows('craft-outcome-row').find(r => !r.disabled).trigger('click');
    await h.tick();
    await rows('craft-apply-btn')[0].trigger('click');
    await h.tick();

    assert.equal(last('apply').selection.omen, 'Omen_of_Abyssal_Echoes');
    const matBarText = h.pageEl.querySelector('#craft-materials-bar').textContent;
    assert.match(matBarText, /远古锁骨|Ancient Collarbone/);
    assert.match(matBarText, /左旋死灵预兆|Omen of Sinistral Necromancy/);
    assert.match(matBarText, /深渊回响预兆|Omen of Abyssal Echoes/);

    const lastDiffText = h.pageEl.querySelector('#craft-item-card').textContent;
    assert.doesNotMatch(lastDiffText, /Reveal_Desecrated/);
    const histPanel = h.pageEl.querySelector('#craft-history-panel');
    histPanel.open = true;
    await histPanel.trigger('toggle');
    await h.tick();
    assert.doesNotMatch(histPanel.textContent, /Reveal_Desecrated/);
    assert.match(histPanel.textContent, /揭示词缀|揭示亵渎词缀/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('3-layer UI: rich snapshot item card renders specs/runes/roll-bar and 3-step guide progresses cleanly', async () => {
  const h = createRealHarness();
  const rows = cls => h.pageEl.querySelectorAll('.' + cls);
  await h.controller.setVisible(true);
  await h.controller.openForItem({
    id: 'build-ring-1',
    baseName: 'Iron Ring',
    rarity: 'rare',
    itemLevel: 82,
    quality: 20,
    sockets: 1,
    properties: ['Quality: 20', 'Sockets: S', 'Rune: Iron Rune', 'LevelReq: 64'],
    affixes: [
      {
        instanceId: 'm1',
        affixType: 'prefix',
        pool: 'essence',
        family: 'IncreasedLife',
        tier: 1,
        level: 75,
        ranges: [[90, 99]],
        values: [99],
        rollPct: 100,
        lines: ['+99 to maximum Life'],
        linesByLang: { cn: ['+99 最大生命'], tw: ['+99 最大生命'], en: ['+99 to maximum Life'] },
      },
    ],
  });

  const stepper = h.pageEl.querySelector('#craft-stepper');
  assert.equal(stepper.hidden, false);
  const stepNode = n => rows('craft-step-node').find(s => s.dataset.step === String(n));
  assert.ok(stepNode(1).classList.contains('is-active'));

  const itemCardText = h.pageEl.querySelector('#craft-item-card').textContent;
  assert.match(itemCardText, /Q20%/);
  assert.match(itemCardText, /插槽\s*1/);
  assert.match(itemCardText, /需求等级/);
  assert.match(itemCardText, /L75/);
  assert.match(itemCardText, /精华/);
  assert.match(itemCardText, /100%/);
  assert.ok(rows('craft-slot-pip').length > 0);
  assert.ok(rows('craft-roll-bar').length === 1);

  // Progress through Step 1 -> Step 2 -> Step 3
  const search = h.pageEl.querySelector('#craft-target-search');
  search.value = '火焰抗性';
  await search.trigger('input');
  await new Promise(resolve => setTimeout(resolve, 200));
  await rows('craft-target-row')[0].trigger('click');
  assert.ok(stepNode(2).classList.contains('is-active'), 'After choosing target, Step 2 must be active');

  await rows('craft-route').find(b => b.dataset.action === 'Exalted_Orb').trigger('click');
  await h.tick();
  assert.ok(stepNode(3).classList.contains('is-ready'), 'Complete configuration should mark Step 3 ready');
});

test('plan-scoped display metadata survives restart without changing snapshotId, resists duplicate PoB item IDs, keeps legacy fallback, and formats PoB Sockets', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-craft-ui-display-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const runesA = { 'Iron Rune': { en: 'Iron Rune', cn: '甲戒铁符文', tw: '甲戒鐵符文' } };
  const runesB = { 'Iron Rune': { en: 'Iron Rune', cn: '乙戒铁符文', tw: '乙戒鐵符文' } };
  const itemA = {
    id: 1,
    title: 'Alpha Ring',
    names: { en: 'Alpha Ring', cn: '校验甲戒', tw: '校驗甲戒' },
    runeNames: runesA,
    baseName: 'Iron Ring',
    slug: 'Rings',
    rarity: 'rare',
    itemLevel: 82,
    properties: ['Sockets: S S', 'Rune: Iron Rune'],
    affixData: { slug: 'Rings', sockets: 'Sockets: S S', groups: { prefixes: [], suffixes: [] } },
  };
  const itemB = {
    id: 1,
    title: 'Beta Ring',
    names: { en: 'Beta Ring', cn: '校验乙戒', tw: '校驗乙戒' },
    runeNames: runesB,
    baseName: 'Iron Ring',
    slug: 'Rings',
    rarity: 'rare',
    itemLevel: 82,
    properties: ['Rune: Iron Rune'],
    affixes: [],
  };

  // Start A and B in one session where both share PoB item id = 1
  const h1 = createRealHarness(dir);
  await h1.controller.setVisible(true);
  await h1.controller.openForItem(itemA);
  const planAId = h1.storage.get('poe2_craft_active_plan_v1');
  const firstCardA = h1.pageEl.querySelector('#craft-item-card').textContent;
  assert.match(firstCardA, /校验甲戒/);
  assert.match(firstCardA, /甲戒铁符文/);
  assert.doesNotMatch(firstCardA, /插槽\s*Sockets:/);
  assert.match(firstCardA, /插槽\s*S S/);

  // Compare initial.snapshotId with a stripped version lacking display metadata (without disturbing h1's localStorage)
  const journalA = JSON.parse(readFileSync(join(dir, `${planAId}.json`), 'utf8'));
  assert.equal(journalA.display.title, 'Alpha Ring');
  const plainWs = createCraftWorkspace({ storageDir: dir });
  const plainCtx = { rootDir: process.cwd(), baseRoot: process.cwd(), dataDir: process.cwd() };
  const plainState = plainWs('start', {
    item: { id: 1, baseName: 'Iron Ring', slug: 'Rings', rarity: 'rare', itemLevel: 82, sockets: 'Sockets: S S', properties: ['Sockets: S S', 'Rune: Iron Rune'], affixes: [] },
  }, plainCtx);
  const plainJournal = JSON.parse(readFileSync(join(dir, `${plainState.planId}.json`), 'utf8'));
  assert.equal(journalA.initial.snapshotId, plainJournal.initial.snapshotId, 'display metadata must never alter rule-verified snapshotId');

  // Opening B with the same id = 1 must not rename A when A is resumed
  await h1.controller.openForItem(itemB);
  assert.match(h1.pageEl.querySelector('#craft-item-card').textContent, /校验乙戒.*乙戒铁符文/);
  const recentSel = h1.pageEl.querySelector('#craft-recent-select');
  assert.ok(recentSel.children.some(o => o.value === planAId && /校验甲戒/.test(o.textContent)));
  recentSel.value = planAId;
  await recentSel.trigger('change');
  const resumedCardA = h1.pageEl.querySelector('#craft-item-card').textContent;
  assert.match(resumedCardA, /校验甲戒.*甲戒铁符文/);
  assert.doesNotMatch(resumedCardA, /校验乙戒|乙戒铁符文/);

  // Fresh backend + fresh UI harness simulating full process restart with only activePlanId stored
  const hRestart = createRealHarness(dir);
  hRestart.storage.set('poe2_craft_active_plan_v1', planAId);
  await hRestart.controller.setVisible(true);
  const restartCardA = hRestart.pageEl.querySelector('#craft-item-card').textContent;
  assert.match(restartCardA, /校验甲戒.*甲戒铁符文/);
  assert.doesNotMatch(restartCardA, /插槽\s*Sockets:/);

  // Legacy journal lacking `display` must still resume cleanly with base-name fallback
  const legacyJournal = { ...journalA };
  delete legacyJournal.display;
  writeFileSync(join(dir, `${planAId}.json`), JSON.stringify(legacyJournal));
  const hLegacy = createRealHarness(dir);
  hLegacy.storage.set('poe2_craft_active_plan_v1', planAId);
  await hLegacy.controller.setVisible(true);
  const legacyCard = hLegacy.pageEl.querySelector('#craft-item-card').textContent;
  assert.match(legacyCard, /锻铁戒指 \(Iron Ring\)/);
  assert.match(legacyCard, /Iron Rune/);
});

test('currency art-index covers all crafting materials and UI renders icons and visible category groups/filters', async () => {
  const artPayload = JSON.parse(gunzipSync(readFileSync(join(process.cwd(), 'assets', 'art-index.json.gz'))).toString('utf8'));
  const lowerArt = new Map(Object.entries(artPayload.art).map(([k, v]) => [k.toLowerCase().replace(/['’]/g, ''), v]));
  const evidence = JSON.parse(readFileSync(join(process.cwd(), 'scripts', 'craft-evidence.json'), 'utf8'));
  const expectedNames = [
    ...relations.primary.filter(r => r.id !== 'Reveal_Desecrated').map(r => r.en || r.id.replaceAll('_', ' ')),
    ...relations.auxiliary.map(r => r.en || r.id.replaceAll('_', ' ')),
    ...Object.entries(evidence.materials).map(([slug, entry]) => entry.names?.en || slug.replaceAll('_', ' ')),
  ];
  const missingArt = expectedNames.filter(name => !artPayload.art[name] && !lowerArt.get(name.toLowerCase().replace(/['’]/g, '')));
  assert.deepEqual(missingArt, [], 'All crafting primary, auxiliary and directed materials must resolve in assets/art-index.json.gz');

  const h = createRealHarness();
  const rows = cls => h.pageEl.querySelectorAll('.' + cls);
  await h.controller.setVisible(true);
  await h.controller.openForItem({ baseName: 'Iron Ring', rarity: 'rare', itemLevel: 82, affixes: [] });

  // 1. All-methods mode renders category filter pills, section headings, material artwork <img> and omen icons
  await rows('craft-more-methods')[0].trigger('click');
  await h.tick();

  const groupPills = h.pageEl.querySelector('#craft-group-pills').children;
  const groupIds = groupPills.map(p => p.dataset.groupId);
  assert.deepEqual(groupIds, ['all', 'currency', 'bone', 'essence', 'alloy', 'reveal']);
  assert.ok(rows('craft-action-group-head').length >= 4);

  const exaltCard = rows('craft-action-card').find(c => c.dataset.action === 'Exalted_Orb');
  assert.equal(exaltCard.dataset.category, 'currency');
  assert.match(exaltCard.textContent, /基础通货/);
  const exaltImg = exaltCard.querySelectorAll('.craft-mat-icon')[0].children.find(n => n.tagName === 'IMG');
  assert.equal(exaltImg.src, '/api/icon?v=2&name=Exalted%20Orb');

  const revealCard = rows('craft-action-card').find(c => c.dataset.action === 'Reveal_Desecrated');
  assert.equal(revealCard.dataset.category, 'reveal');
  assert.ok(revealCard.querySelectorAll('.is-reveal-emblem').length === 1);
  assert.equal(revealCard.querySelectorAll('.craft-mat-icon')[0].children.some(n => n.tagName === 'IMG'), false);

  // Filter by Bone category tab
  await groupPills.find(p => p.dataset.groupId === 'bone').trigger('click');
  assert.ok(rows('craft-action-card').length >= 3);
  assert.ok(rows('craft-action-card').every(c => c.dataset.category === 'bone'));
  assert.equal(rows('craft-action-group-head').length, 0);

  // Select Ancient Collarbone -> outcomes panel & omen chips show category badge + artwork <img>
  await rows('craft-action-card').find(c => c.dataset.action === 'Ancient_Collarbone').trigger('click');
  await h.tick();
  const omenChip = rows('craft-omen-chip').find(b => b.dataset.omen === 'Omen_of_Sinistral_Necromancy');
  const omenImg = omenChip.querySelectorAll('.craft-mat-icon')[0].children.find(n => n.tagName === 'IMG');
  assert.equal(omenImg.src, '/api/icon?v=2&name=Omen%20of%20Sinistral%20Necromancy');
  assert.match(h.pageEl.querySelector('#craft-outcomes-panel').textContent, /亵渎骸骨/);

  // 2. Affix-first target mode on Magic item renders multi-category route filter pills & applies material icon into materials bar
  await h.controller.openForItem({ baseName: 'Iron Ring', rarity: 'magic', itemLevel: 82, affixes: [] });
  const search = h.pageEl.querySelector('#craft-target-search');
  search.value = '生命上限';
  await search.trigger('input');
  await new Promise(resolve => setTimeout(resolve, 200));
  await rows('craft-target-row').find(r => /80.?99/.test(r.textContent)).trigger('click');
  const routeCatPills = rows('craft-route-cats')[0]?.children || [];
  assert.ok(routeCatPills.some(p => p.dataset.routeCat === 'currency'));
  assert.ok(routeCatPills.some(p => p.dataset.routeCat === 'essence'));
  await routeCatPills.find(p => p.dataset.routeCat === 'currency').trigger('click');
  assert.ok(rows('craft-route').every(r => r.dataset.category === 'currency'));

  await rows('craft-route').find(b => b.dataset.action === 'Regal_Orb').trigger('click');
  await h.tick();
  await rows('craft-apply-btn')[0].trigger('click');
  await h.tick();
  assert.ok(h.pageEl.querySelector('#craft-materials-bar').querySelectorAll('.craft-mat-icon').length >= 1);
});

test('linear card-style step comparison renders before/hub/after cards, diff highlights and range compare cards', async () => {
  const h = createRealHarness();
  const rows = cls => h.pageEl.querySelectorAll('.' + cls);
  await h.controller.setVisible(true);
  await h.controller.openForItem({
    baseName: 'Ruby Ring',
    slug: 'Rings',
    rarity: 'normal',
    itemLevel: 82,
    implicits: [{
      instanceId: 'implicit-0',
      affixType: 'implicit',
      pool: 'base_implicit',
      baseImplicit: true,
      ranges: [[20, 30]],
      values: [25],
      lines: ['+25% to Fire Resistance'],
      linesByLang: { cn: ['+25% 火焰抗性'] },
    }],
    affixes: [],
  });

  // Step 1: Orb of Transmutation -> add 1 prefix (normal -> magic)
  await rows('craft-more-methods')[0].trigger('click');
  await h.tick();
  await rows('craft-action-card').find(c => c.dataset.action === 'Orb_of_Transmutation').trigger('click');
  await h.tick();
  await rows('craft-side-tab').find(b => b.dataset.side === 'prefix').trigger('click');
  await h.tick();
  await rows('craft-outcome-row')[0].trigger('click');
  await h.tick();
  await rows('craft-apply-btn')[0].trigger('click');
  await h.tick();

  // Step 2: Regal Orb -> add 1 suffix (magic -> rare)
  await rows('craft-action-card').find(c => c.dataset.action === 'Regal_Orb').trigger('click');
  await h.tick();
  await rows('craft-side-tab').find(b => b.dataset.side === 'suffix').trigger('click');
  await h.tick();
  await rows('craft-outcome-row')[0].trigger('click');
  await h.tick();
  await rows('craft-apply-btn')[0].trigger('click');
  await h.tick();

  // Step 3: Chaos Orb + Dextral Erasure omen -> replace suffix
  await rows('craft-omen-chip').find(b => b.dataset.omen === 'Omen_of_Dextral_Erasure').trigger('click');
  await h.tick();
  await rows('craft-action-card').find(c => c.dataset.action === 'Chaos_Orb').trigger('click');
  await h.tick();
  await rows('craft-remove-chips')[0].children[0].trigger('click');
  await h.tick();
  await rows('craft-outcome-row')[0].trigger('click');
  await h.tick();
  await rows('craft-apply-btn')[0].trigger('click');
  await h.tick();

  // Expand timeline panel
  const hp = h.pageEl.querySelector('#craft-history-panel');
  hp.open = true;
  await hp.trigger('toggle');
  await h.tick();

  const frames = rows('craft-history-frame');
  assert.equal(frames.length, 4, 'Expected initial frame + 3 step cards');
  assert.equal(rows('craft-step-compare-stage').length, 3, 'Expected 3 step comparison stages');
  assert.equal(rows('craft-timeline-connector').length, 3, 'Expected 3 linear vertical connectors');

  // Verify Step 1 card: Before (normal, 0 affixes) -> Hub (Orb of Transmutation + lg icon) -> After (magic, state-changed + added diff)
  const step1 = frames[1];
  const step1Before = step1.querySelectorAll('.craft-mini-card').find(c => c.classList.contains('is-before'));
  const step1Hub = step1.querySelectorAll('.craft-step-action-hub')[0];
  const step1After = step1.querySelectorAll('.craft-mini-card').find(c => c.classList.contains('is-after'));
  assert.ok(step1Before && step1Hub && step1After);
  assert.equal(step1Before.dataset.rarity, 'normal');
  assert.equal(step1Before.querySelectorAll('.craft-mini-empty').length, 1);
  assert.ok(step1Hub.querySelectorAll('.craft-mat-icon').some(i => i.classList.contains('is-lg')));
  assert.match(step1Hub.textContent, /蜕变石/);
  assert.equal(step1After.dataset.rarity, 'magic');
  assert.equal(step1After.querySelectorAll('.craft-rarity-pill').some(p => p.classList.contains('is-state-changed')), true);
  assert.equal(step1After.querySelectorAll('.craft-mini-mod').filter(m => m.classList.contains('is-diff-added')).length, 1);

  // Verify Step 3 card: Chaos Orb + Dextral Erasure omen highlights removed on Before and added on After
  const step3 = frames[3];
  assert.equal(step3.classList.contains('is-current'), true);
  const step3Before = step3.querySelectorAll('.craft-mini-card').find(c => c.classList.contains('is-before'));
  const step3Hub = step3.querySelectorAll('.craft-step-action-hub')[0];
  const step3After = step3.querySelectorAll('.craft-mini-card').find(c => c.classList.contains('is-after'));
  assert.match(step3Hub.textContent, /混沌石/);
  assert.ok(step3Hub.querySelectorAll('.craft-step-hub-omen-pill').length === 1);
  assert.match(step3Hub.querySelectorAll('.craft-step-hub-omens')[0].textContent, /右旋抹除/);
  assert.equal(step3Before.querySelectorAll('.craft-mini-mod').filter(m => m.classList.contains('is-diff-removed')).length, 1);
  assert.equal(step3After.querySelectorAll('.craft-mini-mod').filter(m => m.classList.contains('is-diff-added')).length, 1);

  // Trigger range comparison (0 -> 3) and confirm visual comparison cards appear
  await h.pageEl.querySelector('#craft-compare-btn').trigger('click');
  await h.tick();
  const cmpRes = h.pageEl.querySelector('#craft-compare-result');
  assert.ok(cmpRes);
  const rangeStages = cmpRes.querySelectorAll('.craft-step-compare-stage').filter(s => s.classList.contains('is-range-compare'));
  assert.equal(rangeStages.length, 1);
  assert.equal(rangeStages[0].querySelectorAll('.craft-mini-card').filter(c => c.classList.contains('is-before')).length, 1);
  assert.equal(rangeStages[0].querySelectorAll('.craft-mini-card').filter(c => c.classList.contains('is-after')).length, 1);
});

test('clicking any material icon opens equipment-detail popover without triggering card selection', async () => {
  const h = createRealHarness();
  const rows = cls => h.pageEl.querySelectorAll('.' + cls);
  await h.controller.setVisible(true);
  await h.controller.openForItem({
    baseName: 'Ruby Ring',
    slug: 'Rings',
    rarity: 'rare',
    itemLevel: 82,
    affixes: [],
  });

  await rows('craft-more-methods')[0].trigger('click');
  await h.tick();
  const outcomesBefore = h.apiCalls.filter(c => c.path.endsWith('/outcomes')).length;

  // 1. Click Greater Exalted Orb icon inside its action card
  const greaterExaltCard = rows('craft-action-card').find(c => c.dataset.action === 'Greater_Exalted_Orb');
  const greaterExaltIcon = greaterExaltCard.querySelectorAll('.craft-mat-icon').find(i => i.classList.contains('is-inspectable'));
  assert.ok(greaterExaltIcon);
  await greaterExaltIcon.trigger('click');

  const pop = h.pageEl.querySelector('#craft-material-popover');
  assert.equal(pop.hidden, false);
  assert.equal(pop.dataset.cat, 'currency');
  assert.match(pop.textContent, /强效崇高石/);
  assert.match(pop.textContent, /基础通货/);
  assert.match(pop.textContent, /≥ 35/);
  const dbLink = pop.querySelectorAll('.craft-mat-pop-db')[0];
  assert.equal(dbLink.href, 'https://poe2db.tw/cn/Greater_Exalted_Orb');
  assert.equal(h.apiCalls.filter(c => c.path.endsWith('/outcomes')).length, outcomesBefore, 'Icon inspection must not select action card');

  // 2. Click a compatible omen chip inside the popover to jump to omen details
  const omenChip = pop.querySelectorAll('.craft-mat-pop-chip').find(c => c.dataset.materialId === 'Omen_of_Greater_Exaltation');
  assert.ok(omenChip);
  await omenChip.trigger('click');
  assert.equal(pop.dataset.cat, 'omen');
  assert.match(pop.textContent, /强效崇高预兆/);
  assert.match(pop.textContent, /一次添加两条/);
  assert.ok(pop.querySelectorAll('.craft-mat-pop-chip').some(c => c.dataset.materialId === 'Greater_Exalted_Orb'));

  // 3. Close via close button, reopen via same icon, and toggle closed by clicking same icon again
  await pop.querySelectorAll('.craft-mat-pop-close')[0].trigger('click');
  assert.equal(pop.hidden, true);
  await greaterExaltIcon.trigger('click');
  assert.equal(pop.hidden, false);
  await greaterExaltIcon.trigger('click');
  assert.equal(pop.hidden, true);

  // 4. Minimal { id, names, quantity } icon inside #craft-materials-bar resolves full fallback rules
  await h.controller.openForItem({ baseName: 'Ruby Ring', slug: 'Rings', rarity: 'normal', itemLevel: 82, affixes: [] });
  await rows('craft-more-methods')[0].trigger('click');
  await h.tick();
  await rows('craft-action-card').find(c => c.dataset.action === 'Orb_of_Transmutation').trigger('click');
  await h.tick();
  await rows('craft-outcome-row')[0].trigger('click');
  await h.tick();
  await rows('craft-apply-btn')[0].trigger('click');
  await h.tick();

  const barIcon = h.pageEl.querySelector('#craft-materials-bar').querySelectorAll('.craft-mat-icon')[0];
  assert.ok(barIcon);
  await barIcon.trigger('click');
  assert.equal(pop.hidden, false);
  assert.equal(pop.dataset.cat, 'currency');
  assert.match(pop.textContent, /蜕变石/);
  assert.match(pop.textContent, /→ 魔法/);
  assert.match(pop.textContent, /升级为魔法/);
});

test('Ruby Ring starter implicit, item card implicit, slug badge and Divine rerolls render localized trilingual text', async () => {
  const h = createRealHarness();
  const rows = cls => h.pageEl.querySelectorAll('.' + cls);
  await h.controller.setVisible(true);

  const baseSel = h.pageEl.querySelector('#craft-base-select');
  baseSel.value = 'Ruby Ring';
  await baseSel.trigger('change');

  // Starter implicit label in cn shows simplified localization
  const impBox = h.pageEl.querySelector('#craft-base-implicits');
  assert.match(impBox.textContent, /火焰抗性 \+\(20-30\)%/);

  // Start blank Ruby Ring -> item card implicit & slug pill are localized (not raw English or raw 'Rings')
  await h.pageEl.querySelector('#craft-start-blank').trigger('click');
  await h.tick();
  const card = () => h.pageEl.querySelector('#craft-item-card');
  assert.match(card().textContent, /火焰抗性 \+25%/);
  assert.doesNotMatch(card().textContent, /\+25% to Fire Resistance/);
  const metaPills = rows('craft-meta-pill').map(p => p.textContent);
  assert.ok(metaPills.some(p => /戒指/.test(p)), 'Class slug pill must localize Rings -> 戒指');
  assert.equal(metaPills.includes('Rings'), false);

  // Switch to Traditional Chinese -> starter implicit & item card implicit update cleanly
  h.setLang('tw');
  await h.tick();
  assert.match(h.pageEl.querySelector('#craft-base-implicits').textContent, /\+\(20-30\)%火焰抗性/);
  assert.match(card().textContent, /\+25%火焰抗性/);

  // Switch to English -> shows English implicit
  h.setLang('en');
  await h.tick();
  assert.match(card().textContent, /\+25% to Fire Resistance/);

  // Switch back to cn, Divine Orb + Omen of the Blessed reroll 25 -> 28 keeps localization on card & timeline
  h.setLang('cn');
  await h.tick();
  await rows('craft-more-methods')[0].trigger('click');
  await h.tick();
  await rows('craft-omen-chip').find(b => b.dataset.omen === 'Omen_of_the_Blessed').trigger('click');
  await h.tick();
  await rows('craft-action-card').find(c => c.dataset.action === 'Divine_Orb').trigger('click');
  await h.tick();
  const impInp = rows('craft-divine-row')[0].querySelectorAll('.craft-val-field')[0].children[1];
  impInp.value = '28';
  await impInp.trigger('change');
  await h.tick();
  await rows('craft-apply-btn')[0].trigger('click');
  await h.tick();

  assert.match(card().textContent, /火焰抗性 \+28%/);
  const hp = h.pageEl.querySelector('#craft-history-panel');
  hp.open = true;
  await hp.trigger('toggle');
  await h.tick();
  assert.match(rows('craft-mini-card').find(c => c.classList.contains('is-after')).textContent, /火焰抗性 \+28%/);
});

test('template options pagination keeps existing DOM and start button steady while loading', async () => {
  const ctx = { rootDir: process.cwd(), baseRoot: process.cwd(), dataDir: process.cwd() };
  const workspace = createCraftWorkspace();
  const pageEl = createElement('section');
  pageEl.id = 'crafting-page';
  let holdTemplate = false;
  let releaseTemplate = null;

  const controller = setupCraftPlannerUI({
    $: id => (id === 'crafting-page' ? pageEl : null),
    api: async (path, init) => {
      const body = init?.body ? JSON.parse(init.body) : null;
      if (path === '/api/trade/meta') return getTradeMeta(ctx);
      if (path === '/api/trade/bases') return queryTradeBases(ctx, {});
      if (path.startsWith('/api/crafting/')) {
        const op = path.slice('/api/crafting/'.length);
        const result = workspace(op, body, ctx);
        if (op === 'template' && holdTemplate) {
          await new Promise(resolve => { releaseTemplate = resolve; });
        }
        return result;
      }
      throw new Error('Unexpected API path: ' + path);
    },
    make: (tag, cls, text) => {
      const el = createElement(tag);
      if (cls) el.className = cls;
      if (text != null) el.textContent = text;
      return el;
    },
    getLang: () => 'cn',
    getBuild: () => null,
    getReference: () => null,
  });

  const el = id => pageEl.querySelector('#craft-' + id);
  const rows = cls => pageEl.querySelectorAll('.craft-' + cls);
  const tick = () => new Promise(resolve => setTimeout(resolve, 15));

  await controller.setVisible(true);
  await el('template-toggle').trigger('click');
  await tick();

  el('base-cat').value = 'weapon.staff';
  await el('base-cat').trigger('change');
  await tick();
  await rows('template-base').find(b => b.dataset.name === 'Paralysing Staff').trigger('click');
  await tick();

  const initialOptionCount = rows('template-option').length;
  assert.ok(initialOptionCount > 0, 'initial template options should be loaded');
  assert.equal(el('template-start').disabled, false, 'start button should be ready before paging');

  const optionsZone = el('template-options');
  const nextBtn = optionsZone.querySelectorAll('.craft-template-next')[0];
  assert.ok(nextBtn && !nextBtn.disabled, 'next page button should be enabled');

  // Hold the /template API call so we can inspect the synchronous in-flight state
  holdTemplate = true;
  const pendingClick = nextBtn.trigger('click');

  assert.equal(optionsZone.querySelectorAll('.craft-template-option').length, initialOptionCount,
    'existing option rows must stay mounted while paginating');
  assert.equal(optionsZone.getAttribute('aria-busy'), 'true');
  assert.equal(optionsZone.classList.contains('is-loading'), true);
  assert.equal(el('template-start').disabled, false,
    'start button must not flicker disabled during pagination');

  // Release API response and verify page updates and busy state clears
  holdTemplate = false;
  releaseTemplate();
  await pendingClick;
  await tick();

  assert.equal(optionsZone.getAttribute('aria-busy'), null);
  assert.equal(optionsZone.classList.contains('is-loading'), false);
  assert.match(optionsZone.textContent, /25–48/);
  assert.equal(el('template-start').disabled, false);
});

test('template and target search keep lists visible during debounce and IME composition', async () => {
  const h = createRealHarness();
  const el = id => h.pageEl.querySelector('#craft-' + id);
  const rows = cls => h.pageEl.querySelectorAll('.craft-' + cls);
  const tick = () => new Promise(resolve => setTimeout(resolve, 15));

  await h.controller.setVisible(true);
  await el('template-toggle').trigger('click');
  await tick();
  el('base-cat').value = 'weapon.staff';
  await el('base-cat').trigger('change');
  await tick();
  await rows('template-base').find(b => b.dataset.name === 'Paralysing Staff').trigger('click');
  await tick();

  const tplZone = el('template-options');
  const tplSearch = el('template-search');
  const tplCountBefore = tplZone.querySelectorAll('.craft-template-option').length;
  assert.ok(tplCountBefore > 0);

  // 1. IME composition must keep existing options & not query raw pinyin
  const tplCallsBeforeIme = h.apiCalls.filter(c => c.path.endsWith('/template')).length;
  tplSearch.value = 'moli';
  await tplSearch.trigger('compositionstart');
  await tplSearch.trigger('input', { isComposing: true });
  await new Promise(resolve => setTimeout(resolve, 180));
  assert.equal(tplZone.querySelectorAll('.craft-template-option').length, tplCountBefore,
    'template options must remain visible during IME composition');
  assert.equal(h.apiCalls.filter(c => c.path.endsWith('/template')).length, tplCallsBeforeIme,
    'IME composition must not trigger premature template API search');

  // 2. After compositionend, existing options stay mounted while debouncing/loading, then update
  tplSearch.value = '魔力';
  await tplSearch.trigger('compositionend');
  assert.equal(tplZone.querySelectorAll('.craft-template-option').length, tplCountBefore,
    'template options must remain visible immediately after compositionend');
  assert.equal(tplZone.getAttribute('aria-busy'), 'true');
  assert.equal(tplZone.classList.contains('is-loading'), true);
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(tplZone.getAttribute('aria-busy'), null);
  assert.equal(tplZone.classList.contains('is-loading'), false);
  assert.ok(tplZone.querySelectorAll('.craft-template-option').length > 0);
  assert.match(tplZone.textContent, /魔力/);

  // 3. Lower workbench #craft-target-search must keep existing rows visible while debouncing
  await el('template-start').trigger('click');
  await tick();
  await new Promise(resolve => setTimeout(resolve, 50));
  const targetZone = el('target-list');
  const targetSearch = el('target-search');
  const targetCountBefore = targetZone.querySelectorAll('.craft-target-row').length;
  assert.ok(targetCountBefore > 0, 'target list should have initial rows');

  targetSearch.value = '火焰';
  await targetSearch.trigger('input');
  assert.equal(targetZone.querySelectorAll('.craft-target-row').length, targetCountBefore,
    'target rows must remain visible during input debounce');
  assert.equal(targetZone.getAttribute('aria-busy'), 'true');
  assert.equal(targetZone.classList.contains('is-loading'), true);
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(targetZone.getAttribute('aria-busy'), null);
  assert.equal(targetZone.classList.contains('is-loading'), false);
  assert.ok(targetZone.querySelectorAll('.craft-target-row').length > 0);
  assert.match(targetZone.textContent, /火/);
});

test('simulation playback renders PoE2 result card, fracture diff, candidate highlights, skip and click replay', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-craft-sim-playback-'));
  try {
    const ctx = { rootDir: process.cwd(), dataDir: join(process.cwd(), 'tests', 'isolated-data') };
    const catalog = craftCatalog(ctx, { slug: 'Staves', baseName: 'Paralysing Staff' });
    const choose = (text, side, nth = 0) => catalog.normal.filter(row => row.templates.en.includes(text)
      && row.affixType === side)[nth];
    const templateRows = [
      choose('Level of all Spell Skills', 'prefix'),
      choose('maximum Mana', 'prefix'),
      choose('to Intelligence', 'suffix'),
      choose('Attribute Requirements', 'suffix'),
    ];
    assert.ok(templateRows.every(Boolean));

    const workspace = createCraftWorkspace({ storageDir: dir });
    const plan = workspace('start', {
      item: { baseName: 'Paralysing Staff', slug: 'Staves', rarity: 'rare', itemLevel: 82 },
      template: templateRows.map(row => ({ id: row.id, values: row.ranges.map(([min]) => min) })),
    }, ctx);
    const spellMod = plan.item.affixes.find(mod => mod.modId === templateRows[0].pobModId);
    assert.ok(spellMod);

    const h = createRealHarness(dir);
    h.storage.set('poe2_craft_active_plan_v1', plan.planId);
    await h.controller.setVisible(true);
    await h.tick();

    // Open Fracturing Orb and target Spell Skills mod
    await h.pageEl.querySelectorAll('.craft-more-methods')[0].trigger('click');
    await h.tick();
    assert.equal(h.pageEl.querySelector('#craft-item-card').querySelectorAll('.craft-affix-meta').length, 0,
      'item card must not leak raw English internal mod/family IDs');
    assert.doesNotMatch(h.pageEl.querySelector('#craft-item-card').textContent,
      /GlobalSpellGemsLevelTwoHandWeaponPrefix|IncreasedManaTwoHandWeapon/);
    await h.pageEl.querySelectorAll('.craft-action-card').find(b => b.dataset.action === 'Fracturing_Orb').trigger('click');
    await h.tick();
    const specBtns = h.pageEl.querySelectorAll('.craft-special-editor')[0].children;
    const targetBtn = specBtns.find(b => /法术技能|Spell/.test(b.textContent));
    assert.ok(targetBtn, 'target fracturing button should exist');
    await targetBtn.trigger('click');
    await h.tick();

    // Start random simulation
    const simStartBtn = h.pageEl.querySelectorAll('.craft-simulation-start-btn')[0];
    assert.ok(simStartBtn && !simStartBtn.disabled);
    await simStartBtn.trigger('click');
    await h.tick();

    const simPanel = h.pageEl.querySelector('#craft-simulation-panel');
    assert.equal(simPanel.hidden, false);

    // Attempt log must list fractured affix text (never bare '—')
    const attemptCards = simPanel.querySelectorAll('.craft-simulation-attempt');
    assert.ok(attemptCards.length >= 1, 'at least one attempt should be logged');
    for (const card of attemptCards) {
      assert.match(card.textContent, /破裂锁定/, 'each fracturing attempt must display fractured modifier detail');
      assert.doesNotMatch(card.querySelectorAll('.craft-simulation-attempt-diff')[0].textContent.trim(), /^—$/);
    }

    // Left equipment card must start in 'before' phase with candidate highlights and playback skip button
    const equipCardBefore = simPanel.querySelectorAll('.craft-sim-equip-card')[0];
    assert.ok(equipCardBefore, 'PoE2 simulation equip card must render');
    assert.doesNotMatch(equipCardBefore.textContent, /\bundefined\b/, 'equip card headings must not render undefined');
    assert.match(equipCardBefore.textContent, /前缀 \(2\)/);
    assert.match(equipCardBefore.textContent, /后缀 \(2\)/);
    assert.equal(equipCardBefore.dataset.phase, 'before');
    assert.ok(equipCardBefore.querySelectorAll('.is-sim-candidate').length >= 1,
      'before phase must highlight fracturing candidates');
    const skipBtn = simPanel.querySelector('#craft-sim-skip');
    assert.ok(skipBtn, 'skip button must be visible beneath card during playback');

    // Click skip: if multi-attempt, jumps to final attempt (before); click skip again if still active to finish
    await skipBtn.trigger('click');
    const skipBtn2 = simPanel.querySelector('#craft-sim-skip');
    if (skipBtn2) await skipBtn2.trigger('click');

    const equipCardFinal = simPanel.querySelectorAll('.craft-sim-equip-card')[0];
    assert.equal(equipCardFinal.dataset.phase, 'idle');
    assert.ok(equipCardFinal.classList.contains('is-verdict-hit'), 'final completed card should show hit state');
    assert.ok(simPanel.querySelector('#craft-sim-replay-final'), 'replay final button should appear after finish');

    // Clicking first attempt log card inspects #1 on the left card and expands only #1's card
    await attemptCards[0].trigger('click');
    assert.equal(simPanel.querySelectorAll('.craft-sim-equip-card')[0].dataset.phase, 'idle');
    assert.match(simPanel.querySelectorAll('.craft-sim-attempt-badge')[0].textContent, /^#1$/);
    assert.equal(simPanel.querySelectorAll('.craft-sim-attempt-card-preview').length, 1);

    // Clicking the compact replay button on attempt #1 triggers single-attempt replay on left card
    await attemptCards[0].querySelectorAll('.craft-sim-row-replay')[0].trigger('click');
    assert.equal(simPanel.querySelectorAll('.craft-sim-equip-card')[0].dataset.phase, 'before');
    assert.match(simPanel.querySelectorAll('.craft-sim-attempt-badge')[0].textContent, /^#1$/);

    // Confirm and apply hit simulation result as ONE single step in the plan & timeline
    const modal = h.pageEl.querySelector('#craft-simulation-modal');
    assert.equal(modal.hidden, false);
    assert.equal(modal.querySelectorAll('.craft-simulation-next-stage').length, 0);
    await simPanel.querySelector('#craft-sim-confirm').trigger('click');
    await h.tick();
    assert.equal(modal.hidden, true);
    assert.match(h.pageEl.querySelector('#craft-step-badge').textContent, /第 1 步/);
    assert.match(h.pageEl.querySelector('#craft-item-card').textContent, /含破裂词/);

    // Expand history timeline and confirm only ONE step exists with attempt count & total currency
    const hp = h.pageEl.querySelector('#craft-history-panel');
    hp.open = true;
    await hp.trigger('toggle');
    await h.tick();
    assert.equal(hp.querySelectorAll('.is-step-card').length, 1, 'history timeline must show exactly one step for the committed simulation');
    assert.match(hp.textContent, /随机模拟 · 执行 \d+ 次/);

    // Hiding page cleans up playback cleanly (no errors or dangling timers)
    await h.controller.setVisible(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('directed desecration auto-selects a placeholder and blocks reveal simulation without exclusive pool evidence', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-craft-desecrate-auto-'));
  try {
    const ctx = { rootDir: process.cwd(), dataDir: join(process.cwd(), 'tests', 'isolated-data') };
    const workspace = createCraftWorkspace({ storageDir: dir });
    const plan = workspace('start', { item: { baseName: 'Runic Fork', slug: 'Wands', rarity: 'rare', itemLevel: 82 } }, ctx);

    const h = createRealHarness(dir);
    h.storage.set('poe2_craft_active_plan_v1', plan.planId);
    await h.controller.setVisible(true);
    await h.tick();

    const rows = cls => h.pageEl.querySelectorAll('.' + cls);
    await rows('craft-more-methods')[0].trigger('click');
    await h.tick();
    await rows('craft-action-card').find(b => b.dataset.action === 'Preserved_Jawbone').trigger('click');
    await h.tick();

    // Activate Sinistral Necromancy -> sole unrevealed prefix placeholder must auto-select without manual row click
    const sinistral = rows('craft-omen-chip').find(b => b.dataset.omen === 'Omen_of_Sinistral_Necromancy');
    assert.ok(sinistral && !sinistral.disabled);
    await sinistral.trigger('click');
    await h.tick();
    await h.tick();

    assert.equal(rows('craft-apply-btn')[0].disabled, false, 'apply button should be ready automatically when only one desecration placeholder exists');
    assert.equal(rows('craft-simulation-start-btn')[0].disabled, false, 'random simulation button should also be ready');

    // Click 启动随机模拟 directly with the auto-selected unrevealed-prefix placeholder
    await rows('craft-simulation-start-btn')[0].trigger('click');
    await h.tick();
    const desModal = h.pageEl.querySelector('#craft-simulation-modal');
    assert.equal(desModal.hidden, false, 'directed desecration simulation modal must open without 422 error');
    assert.equal(desModal.querySelector('#craft-sim-confirm').disabled, false);
    await desModal.querySelector('#craft-sim-confirm').trigger('click');
    await h.tick();
    assert.equal(desModal.hidden, true);
    assert.equal(rows('craft-reveal-affix').length, 1);

    // Enter Reveal flow -> free random reveal enabled without manually picking an outcome
    await rows('craft-reveal-affix')[0].trigger('click');
    await h.tick();
    assert.ok(rows('craft-reveal-priority-chip').length > 2, 'available reveal outcomes need priority chips');
    await rows('craft-reveal-priority-chip')[0].trigger('click');
    await h.tick();
    assert.equal(rows('craft-reveal-priority-chip')[0].dataset.priorityRank, '1');
    await rows('craft-reveal-priority-chip')[1].trigger('click');
    await h.tick();
    await rows('craft-reveal-priority-chip')[0].trigger('click');
    await h.tick();
    assert.equal(rows('craft-reveal-priority-chip')[0].dataset.priorityRank, '2');
    const simBtn = rows('craft-simulation-start-btn')[0];
    assert.ok(simBtn && !simBtn.disabled, 'reveal should allow a priority-targeted simulation');
    await simBtn.trigger('click');
    await h.tick();

    const started = h.apiCalls.find(call => call.path === '/api/crafting/simulate-start'
      && call.body?.actionId === 'Reveal_Desecrated');
    assert.ok(started?.body?.target?.revealPriorities, 'simulation request should carry reveal priorities');
    assert.deepEqual(started.body.target.revealPriorities.map(group => group.rank), [1, 2]);

    const modal = h.pageEl.querySelector('#craft-simulation-modal');
    assert.equal(modal.hidden, false);
    assert.equal(modal.querySelector('#craft-sim-confirm').disabled, true);
    assert.match(modal.textContent, /普通或专属亵渎词池覆盖未完整核实/);
    assert.equal(modal.querySelectorAll('.craft-sim-reveal-option').length, 0,
      'unreviewed candidates must not be presented as a complete reveal draw');
    await modal.querySelector('#craft-sim-close').trigger('click');
    await h.tick();
    assert.equal(modal.hidden, true);
    assert.match(h.pageEl.querySelector('#craft-step-badge').textContent, /第 1 步/);
    assert.match(h.pageEl.querySelector('#craft-item-card').textContent, /未揭示/,
      'blocked reveal must preserve the unrevealed placeholder in the snapshot');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('craft UI sliding mode switch preserves DOM node; reveal prioritizes top and locks other currencies until canceled', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'craft-reveal-lock-'));
  try {
    const ctx = { rootDir: process.cwd(), dataDir: join(process.cwd(), 'tests', 'isolated-data') };
    const workspace = createCraftWorkspace({ storageDir: dir });
    const plan = workspace('start', { item: { baseName: 'Paralysing Staff', slug: 'Staves', rarity: 'rare', itemLevel: 82 } }, ctx);

    const h = createRealHarness(dir);
    h.storage.set('poe2_craft_active_plan_v1', plan.planId);
    await h.controller.setVisible(true);
    await h.tick();

    const rows = cls => h.pageEl.querySelectorAll('.' + cls);

    // 1. Sliding mode switch persists DOM element across mode transitions
    const switchEl = h.pageEl.querySelector('#craft-mode-switch');
    assert.ok(switchEl, 'sliding mode switch must render');
    assert.equal(switchEl.dataset.mode, 'targets');
    await rows('craft-more-methods')[0].trigger('click');
    await h.tick();
    assert.equal(h.pageEl.querySelector('#craft-mode-switch'), switchEl, 'switch DOM node must persist so CSS slider animates');
    assert.equal(switchEl.dataset.mode, 'actions');
    await rows('craft-mode-targets-btn')[0].trigger('click');
    await h.tick();
    assert.equal(h.pageEl.querySelector('#craft-mode-switch'), switchEl);
    assert.equal(switchEl.dataset.mode, 'targets');

    // Switch back to actions and apply Preserved Jawbone + Sinistral Necromancy to create an unrevealed prefix
    await rows('craft-more-methods')[0].trigger('click');
    await h.tick();
    await rows('craft-action-card').find(b => b.dataset.action === 'Preserved_Jawbone').trigger('click');
    await h.tick();
    await rows('craft-omen-chip').find(b => b.dataset.omen === 'Omen_of_Sinistral_Necromancy').trigger('click');
    await h.tick();
    await h.tick();
    await rows('craft-apply-btn')[0].trigger('click');
    await h.tick();

    // 2. Click Reveal affix -> Reveal_Desecrated moves to the top, other currencies dimmed & locked
    assert.equal(rows('craft-reveal-affix').length, 1);
    await rows('craft-reveal-affix')[0].trigger('click');
    await h.tick();

    const listZone = h.pageEl.querySelector('#craft-actions-list-zone');
    const groupHeads = listZone.querySelectorAll('.craft-action-group-head');
    assert.ok(groupHeads[0]?.className.includes('is-reveal'), 'reveal group header must render first at the top');
    const actionCards = listZone.querySelectorAll('.craft-action-card');
    assert.equal(actionCards[0]?.dataset.action, 'Reveal_Desecrated', 'Reveal_Desecrated card must be first');

    const groupPills = h.pageEl.querySelector('#craft-group-pills').querySelectorAll('.craft-pill-btn');
    assert.equal(groupPills[0]?.dataset.groupId, 'all');
    assert.equal(groupPills[1]?.dataset.groupId, 'reveal', 'reveal pill must follow all pill when unrevealed affix exists');

    const cancelBtn = h.pageEl.querySelector('#craft-cancel-reveal');
    assert.ok(cancelBtn, 'cancel reveal button must render inside reveal lock bar');
    assert.equal(rows('craft-reveal-lock-bar').length, 1);

    const targetsModeBtn = h.pageEl.querySelector('#craft-mode-targets-btn');
    assert.ok(targetsModeBtn?.disabled, 'affix mode must stay locked while revealing');
    await targetsModeBtn.trigger('click');
    await h.tick();
    assert.equal(h.pageEl.querySelector('#craft-mode-switch').dataset.mode, 'actions',
      'clicking the locked affix mode must not leave the reveal flow');

    const exaltCard = actionCards.find(b => b.dataset.action === 'Exalted_Orb');
    const chaosCard = actionCards.find(b => b.dataset.action === 'Chaos_Orb');
    assert.ok(exaltCard?.disabled && exaltCard.classList.contains('is-reveal-locked'), 'Exalted Orb must be disabled and reveal-locked');
    assert.ok(chaosCard?.disabled && chaosCard.classList.contains('is-reveal-locked'), 'Chaos Orb must be disabled and reveal-locked');
    assert.equal(actionCards[0].disabled, false, 'Reveal_Desecrated card must remain active');

    const echoChip = rows('craft-omen-chip').find(b => b.dataset.omen === 'Omen_of_Abyssal_Echoes');
    assert.ok(echoChip && !echoChip.disabled, 'compatible reveal omen must stay clickable');

    const goalTabBtn = h.pageEl.querySelector('#craft-mode-tabs-goal');
    assert.equal(goalTabBtn?.disabled, true, 'goal tab must be disabled while revealing');

    // Attempt clicking locked Exalted Orb -> must keep Reveal_Desecrated active
    await exaltCard.trigger('click');
    await h.tick();
    assert.ok(h.pageEl.querySelector('#craft-cancel-reveal'), 'reveal lock must remain active after clicking locked card');

    // 3. Cancel reveal -> restores all other currencies and removes lock bar
    await cancelBtn.trigger('click');
    await h.tick();
    assert.equal(h.pageEl.querySelector('#craft-cancel-reveal'), null);
    assert.equal(rows('craft-reveal-lock-bar').length, 0);
    const unlockedExalt = h.pageEl.querySelector('#craft-actions-list-zone').querySelectorAll('.craft-action-card').find(b => b.dataset.action === 'Exalted_Orb');
    assert.ok(unlockedExalt && !unlockedExalt.disabled && !unlockedExalt.classList.contains('is-reveal-locked'));
    assert.equal(h.pageEl.querySelector('#craft-mode-tabs-goal')?.disabled, false);

    // Exalted Orb can now be selected cleanly
    await unlockedExalt.trigger('click');
    await h.tick();
    assert.ok(unlockedExalt.classList.contains('active') || h.pageEl.querySelector('#craft-actions-list-zone').querySelectorAll('.craft-action-card').find(b => b.dataset.action === 'Exalted_Orb').classList.contains('active'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('craft-motion.css wiring, in-place item card transitions, collapsible impact banner, route sheet & stagger hooks', async () => {
  const html = readFileSync(join(process.cwd(), 'dist/index.html'), 'utf8');
  const server = readFileSync(join(process.cwd(), 'server.mjs'), 'utf8');
  assert.match(html, /href="\/craft-motion\.css"/, 'index.html must load /craft-motion.css');
  assert.match(server, /'\/craft-motion\.css'/, 'server.mjs must serve /craft-motion.css');

  const dir = mkdtempSync(join(tmpdir(), 'craft-motion-ui-'));
  try {
    const ctx = { rootDir: process.cwd(), dataDir: join(process.cwd(), 'tests', 'isolated-data') };
    const catalog = craftCatalog(ctx, { slug: 'Staves', baseName: 'Paralysing Staff' });
    const choose = (text, side, nth = 0) => catalog.normal.filter(row => row.templates.en.includes(text)
      && row.affixType === side)[nth];
    const templateRows = [
      choose('Level of all Spell Skills', 'prefix'),
      choose('maximum Mana', 'prefix'),
      choose('to Intelligence', 'suffix'),
    ];
    assert.ok(templateRows.every(Boolean));
    const workspace = createCraftWorkspace({ storageDir: dir });
    const starter = workspace('start', {
      item: { baseName: 'Paralysing Staff', slug: 'Staves', rarity: 'rare', itemLevel: 82 },
      template: templateRows.map((row, idx) => ({
        id: row.id,
        values: row.ranges.map(([min]) => min),
        ...(idx === 0 ? { fractured: true } : {}),
      })),
    }, ctx);

    const h = createRealHarness(dir);
    h.storage.set('poe2_craft_active_plan_v1', starter.planId);
    await h.controller.setVisible(true);
    await h.tick();

    const rows = cls => h.pageEl.querySelectorAll('.' + cls);

    // 1. Affix mode route sheet rise & route omen drawer
    const firstTarget = rows('craft-target-row')[0];
    assert.ok(firstTarget, 'target row must exist');
    await firstTarget.trigger('click');
    await h.tick();
    const sheet = h.pageEl.querySelector('#craft-route-sheet');
    assert.ok(sheet && sheet.dataset.sheetState === 'enter', 'route sheet must render in enter state');
    const routeCards = sheet.querySelectorAll('.craft-route');
    assert.ok(routeCards.length > 0 && routeCards[0].dataset.stagger === '0', 'route cards must receive stagger index');
    const exaltRoute = routeCards.find(b => b.dataset.action === 'Exalted_Orb') || routeCards[0];
    await exaltRoute.trigger('click');
    await h.tick();
    const omenDrawer = h.pageEl.querySelectorAll('.craft-route-omen-drawer')[0];
    if (omenDrawer) {
      assert.equal(omenDrawer.dataset.open, 'true');
      const omenBtns = omenDrawer.querySelectorAll('.craft-route-omen');
      if (omenBtns.length) assert.equal(omenBtns[0].dataset.stagger, '0');
    }
    await rows('craft-change-target')[0].trigger('click');
    await h.tick();
    assert.equal(rows('craft-browse-pane').length, 1, 'changing target must return to browse pane');

    // 2. Currency mode: Chaos Orb preserves exact affix DOM nodes while toggling impact highlights & banner
    await rows('craft-more-methods')[0].trigger('click');
    await h.tick();
    const itemCard = h.pageEl.querySelector('#craft-item-card');
    const beforeCards = itemCard.querySelectorAll('.craft-affix-item');
    assert.equal(beforeCards.length, 3);
    const chaosCard = rows('craft-action-card').find(b => b.dataset.action === 'Chaos_Orb');
    assert.ok(chaosCard);
    await chaosCard.trigger('click');
    await h.tick();
    await h.tick();

    const afterChaosCards = itemCard.querySelectorAll('.craft-affix-item');
    assert.equal(afterChaosCards.length, 3);
    for (let i = 0; i < 3; i++) {
      assert.equal(afterChaosCards[i], beforeCards[i], 'affix card DOM node must be preserved for CSS transition');
    }
    assert.equal(itemCard.querySelectorAll('.is-at-risk').length, 2, 'two non-fractured affixes should highlight');
    assert.equal(itemCard.querySelectorAll('.is-impact-excluded').length, 1, 'fractured affix should dim');
    const impactSlot = h.pageEl.querySelector('#craft-impact-slot');
    assert.equal(impactSlot.dataset.open, 'true');
    assert.equal(rows('craft-impact-summary').length, 1);

    // Omen box & outcomes list carry decoupled motion hooks
    const omenBox = h.pageEl.querySelector('#craft-omen-box');
    assert.equal(omenBox.dataset.motionRegion, '1');
    const resZone = h.pageEl.querySelector('#craft-outcomes-results-zone');
    assert.equal(resZone.dataset.motionRegion, '1');
    const outcomeRows = resZone.querySelectorAll('.craft-outcome-row');
    if (outcomeRows.length) assert.equal(outcomeRows[0].dataset.stagger, '0');

    // 3. Switch to Exalted Orb -> preserves nodes, clears highlights & collapses impact banner cleanly
    const exaltCard = rows('craft-action-card').find(b => b.dataset.action === 'Exalted_Orb');
    await exaltCard.trigger('click');
    await h.tick();
    await h.tick();

    const afterExaltCards = itemCard.querySelectorAll('.craft-affix-item');
    for (let i = 0; i < 3; i++) {
      assert.equal(afterExaltCards[i], beforeCards[i], 'affix card DOM node must remain preserved when switching currency');
    }
    assert.equal(itemCard.querySelectorAll('.is-at-risk').length, 0);
    assert.equal(itemCard.querySelectorAll('.is-impact-excluded').length, 0);
    assert.equal(impactSlot.dataset.open, 'false');
    assert.equal(rows('craft-impact-summary').length, 0, 'semantic impact summary class clears immediately for tests');
    assert.ok(h.pageEl.querySelector('#craft-impact-box'), 'impact box element stays mounted for smooth collapse');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Iron Ring reveal UI: boss omen tags, priority board, incomplete-pool block and inline errors', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'craft-reveal-ui-full-'));
  try {
    const ctx = { rootDir: process.cwd(), dataDir: join(process.cwd(), 'tests', 'isolated-data') };
    const workspace = createCraftWorkspace({ storageDir: dir });
    const ringPlan = workspace('start', { item: { baseName: 'Iron Ring', slug: 'Rings', rarity: 'rare', itemLevel: 82 } }, ctx);

    const h = createRealHarness(dir);
    h.storage.set('poe2_craft_active_plan_v1', ringPlan.planId);
    await h.controller.setVisible(true);
    await h.tick();

    const rows = cls => h.pageEl.querySelectorAll('.' + cls);
    await rows('craft-more-methods')[0].trigger('click');
    await h.tick();
    await rows('craft-action-card').find(b => b.dataset.action === 'Preserved_Collarbone').trigger('click');
    await h.tick();
    await rows('craft-omen-chip').find(b => b.dataset.omen === 'Omen_of_Sinistral_Necromancy').trigger('click');
    await h.tick();
    await h.tick();
    await rows('craft-apply-btn')[0].trigger('click');
    await h.tick();

    // Open Reveal flow
    await rows('craft-reveal-affix')[0].trigger('click');
    await h.tick();

    // 1. Boss omen carries is-boss-omen and localized pool tag
    const liegeChip = rows('craft-omen-chip').find(b => b.dataset.omen === 'Omen_of_the_Liege');
    assert.ok(liegeChip, 'Boss omen Omen_of_the_Liege must appear for Iron Ring reveal');
    assert.ok(liegeChip.classList.contains('is-boss-omen'), 'Boss omen must carry is-boss-omen class');
    assert.match(liegeChip.textContent, /阿玛纳姆保底|阿瑪納姆保底|Amanamu pool/);

    // 2. Priority summary board syncs with cycling, removal, and clear button
    const board = h.pageEl.querySelector('#craft-reveal-priority-board');
    assert.ok(board && !board.hidden);
    const clearBtn = h.pageEl.querySelector('#craft-reveal-priority-clear');
    assert.equal(clearBtn.hidden, true);

    await rows('craft-reveal-priority-chip')[0].trigger('click');
    await h.tick();
    await rows('craft-reveal-priority-chip')[1].trigger('click');
    await h.tick();
    await rows('craft-reveal-priority-chip')[1].trigger('click');
    await h.tick();

    assert.equal(h.pageEl.querySelector('#craft-reveal-priority-clear').hidden, false);
    assert.equal(rows('craft-priority-pinned-chip').length, 2);
    assert.equal(rows('craft-outcome-row').filter(r => r.classList.contains('is-priority-1')).length, 1);
    assert.equal(rows('craft-outcome-row').filter(r => r.classList.contains('is-priority-2')).length, 1);

    // Iron Ring reveal works with its fully reviewed normal and exclusive pools.
    await rows('craft-simulation-start-btn')[0].trigger('click');
    await h.tick();
    const simModal = h.pageEl.querySelector('#craft-simulation-modal');
    assert.equal(simModal.hidden, false);
    assert.equal(simModal.querySelector('#craft-sim-confirm').disabled, false,
      'the simulator may draw from the fully reviewed Iron Ring pool');
    assert.ok(simModal.querySelector('#craft-sim-stage-left').querySelectorAll('.craft-sim-stage-reveal-tray').length === 1,
      'simulation modal left stage must display the 3-choice reveal tray');
    assert.ok(simModal.querySelectorAll('.craft-sim-reveal-option').length >= 3);
    await simModal.querySelector('#craft-sim-close').trigger('click');
    await h.tick();

    // Remove one chip & clear rest
    await rows('craft-priority-chip-remove')[0].trigger('click');
    await h.tick();
    assert.equal(rows('craft-priority-pinned-chip').length, 1);
    await h.pageEl.querySelector('#craft-reveal-priority-clear').trigger('click');
    await h.tick();
    assert.equal(rows('craft-priority-pinned-chip').length, 0);

    // 3. Manual 3-choice reveal + Abyssal Echoes reroll + stale offer invalidation on omen toggle + commit
    const echoChip = rows('craft-omen-chip').find(b => b.dataset.omen === 'Omen_of_Abyssal_Echoes');
    await echoChip.trigger('click');
    await h.tick();
    await rows('craft-manual-reveal-draw')[0].trigger('click');
    await h.tick();
    assert.equal(rows('craft-manual-reveal-option').length, 3, 'draw must render three distinct reviewed options');
    assert.ok(rows('craft-manual-reveal-reroll').length === 1, 'Abyssal Echoes must expose one reroll');

    await rows('craft-manual-reveal-reroll')[0].trigger('click');
    await h.tick();
    assert.equal(rows('craft-manual-reveal-option').length, 3);
    assert.equal(rows('craft-manual-reveal-reroll').length, 0, 'reroll must be consumed after one use');
    assert.equal(rows('craft-manual-reveal-prev').length, 1, 'discarded first draw must stay inspectable');

    // Toggling the omen invalidates the manual offer.
    await echoChip.trigger('click');
    await h.tick();
    assert.equal(rows('craft-manual-reveal-option').length, 0, 'changing omen must clear stale manual offer');

    // Draw again and commit one offered option.
    await rows('craft-manual-reveal-draw')[0].trigger('click');
    await h.tick();
    await rows('craft-manual-reveal-option')[0].trigger('click');
    await h.tick();
    assert.match(h.pageEl.querySelector('#craft-step-badge').textContent, /第 2 步/);
    assert.equal(rows('craft-reveal-affix').length, 0);

    // 4. Unmapped base (Staff) shows inline manual reveal error inside .craft-manual-reveal
    const staffPlan = workspace('start', { item: { baseName: 'Paralysing Staff', slug: 'Staves', rarity: 'rare', itemLevel: 82 } }, ctx);
    h.storage.set('poe2_craft_active_plan_v1', staffPlan.planId);
    const h2 = createRealHarness(dir);
    h2.storage.set('poe2_craft_active_plan_v1', staffPlan.planId);
    await h2.controller.setVisible(true);
    await h2.tick();
    const r2 = cls => h2.pageEl.querySelectorAll('.' + cls);
    await r2('craft-more-methods')[0].trigger('click');
    await h2.tick();
    await r2('craft-action-card').find(b => b.dataset.action === 'Preserved_Jawbone').trigger('click');
    await h2.tick();
    await r2('craft-omen-chip').find(b => b.dataset.omen === 'Omen_of_Sinistral_Necromancy').trigger('click');
    await h2.tick();
    await h2.tick();
    await r2('craft-apply-btn')[0].trigger('click');
    await h2.tick();
    await r2('craft-reveal-affix')[0].trigger('click');
    await h2.tick();
    await r2('craft-manual-reveal-draw')[0].trigger('click');
    await h2.tick();
    assert.equal(r2('craft-manual-reveal-error').length, 1, 'unmapped base must display inline manual reveal error');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('generic card affix FX engine: fractured mini-card distinction, roulette dim, burn collapse, plain & desecrate grow-ltr insert', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'craft-fx-engine-'));
  try {
    const ctx = { rootDir: process.cwd(), dataDir: join(process.cwd(), 'tests', 'isolated-data') };
    const catalog = craftCatalog(ctx, { slug: 'Staves', baseName: 'Paralysing Staff' });
    const choose = (text, side, nth = 0) => catalog.normal.filter(row => row.templates.en.includes(text)
      && row.affixType === side)[nth];
    const templateRows = [
      choose('Level of all Spell Skills', 'prefix'),
      choose('maximum Mana', 'prefix'),
      choose('to Intelligence', 'suffix'),
      choose('Attribute Requirements', 'suffix'),
    ];
    assert.ok(templateRows.every(Boolean));
    const workspace = createCraftWorkspace({ storageDir: dir });
    const plan = workspace('start', {
      item: { baseName: 'Paralysing Staff', slug: 'Staves', rarity: 'rare', itemLevel: 82 },
      template: templateRows.map(row => ({ id: row.id, values: row.ranges.map(([min]) => min) })),
    }, ctx);

    const h = createRealHarness(dir);
    h.storage.set('poe2_craft_active_plan_v1', plan.planId);
    await h.controller.setVisible(true);
    await h.tick();

    const rows = cls => h.pageEl.querySelectorAll('.' + cls);
    const waitMs = ms => new Promise(resolve => setTimeout(resolve, ms));

    // 1. Fracturing Orb: starts in roulette dim with theme='fracture', commits with distinct is-fractured mini card on after side only
    await rows('craft-more-methods')[0].trigger('click');
    await h.tick();
    await rows('craft-action-card').find(b => b.dataset.action === 'Fracturing_Orb').trigger('click');
    await h.tick();
    const fracBtn = rows('craft-special-editor')[0].children.find(b => /法术技能|Spell/.test(b.textContent));
    await fracBtn.trigger('click');
    await h.tick();
    await rows('craft-simulation-start-btn')[0].trigger('click');
    await h.tick();

    const simPanel = h.pageEl.querySelector('#craft-simulation-panel');
    const fracCard = simPanel.querySelectorAll('.craft-sim-equip-card')[0];
    assert.equal(fracCard.dataset.phase, 'before');
    assert.equal(fracCard.dataset.fxStage, 'roulette');
    assert.equal(fracCard.dataset.fxTheme, 'fracture');
    assert.ok(fracCard.querySelectorAll('.is-fx-pool-dim').length >= 2, 'roulette stage must dim candidates');

    // Replay final attempt via explicit replay button and confirm reveal stage does NOT put sheen on outer card
    const attempts = simPanel.querySelectorAll('.craft-simulation-attempt');
    assert.equal(simPanel.querySelectorAll('.craft-sim-attempt-card-preview').length, 0,
      'attempts must start collapsed with no auto-expanded right card');
    await attempts.at(-1).querySelectorAll('.craft-sim-row-replay')[0].trigger('click');
    await waitMs(700);
    const impactCard = simPanel.querySelectorAll('.craft-sim-equip-card')[0];
    assert.equal(impactCard.dataset.fxStage, 'impact');
    assert.equal(impactCard.dataset.fxTheme, 'fracture');
    assert.equal(impactCard.classList.contains('is-sim-sheen'), false, 'outer card sheen belongs to verdict phase, not affix reveal phase');
    assert.equal(impactCard.querySelectorAll('.is-fx-hit-impact').length, 1);
    assert.equal(impactCard.querySelectorAll('.is-fx-lock-stamp').length, 1);
    await waitMs(740);
    const verdictCard = simPanel.querySelectorAll('.craft-sim-equip-card')[0];
    assert.equal(verdictCard.dataset.phase, 'verdict');
    assert.equal(verdictCard.classList.contains('is-verdict-hit'), true);
    assert.equal(verdictCard.classList.contains('is-sim-sheen'), true);

    // Single-open accordion & left-card linkage when clicking attempt rows
    if (attempts.length >= 2) {
      await attempts[0].trigger('click');
      assert.equal(simPanel.querySelectorAll('.craft-sim-attempt-card-preview').length, 1);
      assert.equal(attempts[0].querySelectorAll('.craft-sim-attempt-card-preview').length, 1);
      assert.match(simPanel.querySelectorAll('.craft-sim-attempt-badge')[0].textContent, new RegExp(`^#${attempts[0].dataset.attemptIndex}$`));
      await attempts[1].trigger('click');
      assert.equal(simPanel.querySelectorAll('.craft-sim-attempt-card-preview').length, 1, 'previous attempt card must auto-hide');
      assert.equal(attempts[0].querySelectorAll('.craft-sim-attempt-card-preview').length, 0);
      assert.equal(attempts[1].querySelectorAll('.craft-sim-attempt-card-preview').length, 1);
      assert.match(simPanel.querySelectorAll('.craft-sim-attempt-badge')[0].textContent, new RegExp(`^#${attempts[1].dataset.attemptIndex}$`));
      await attempts[1].trigger('click');
      assert.equal(simPanel.querySelectorAll('.craft-sim-attempt-card-preview').length, 0, 'clicking expanded row again collapses it');
    }

    await simPanel.querySelector('#craft-sim-confirm').trigger('click');
    await h.tick();
    const hp = h.pageEl.querySelector('#craft-history-panel');
    hp.open = true;
    await hp.trigger('toggle');
    await h.tick();
    const beforeCard = hp.querySelectorAll('.craft-mini-card').find(c => c.classList.contains('is-before'));
    const afterCard = hp.querySelectorAll('.craft-mini-card').find(c => c.classList.contains('is-after'));
    assert.equal(beforeCard.querySelectorAll('.craft-mini-mod').filter(m => m.classList.contains('is-fractured')).length, 0,
      'before mini card must not carry is-fractured');
    assert.equal(afterCard.querySelectorAll('.craft-mini-mod').filter(m => m.classList.contains('is-fractured')).length, 1,
      'after mini card must carry distinct is-fractured class');

    // 2. Chaos Orb (remove + add): roulette(burn) -> burn slot -> insert(plain) grow-ltr
    await rows('craft-action-card').find(b => b.dataset.action === 'Chaos_Orb').trigger('click');
    await h.tick();
    await h.tick();
    await rows('craft-simulation-start-btn')[0].trigger('click');
    await h.tick();

    const chaosRoulette = simPanel.querySelectorAll('.craft-sim-equip-card')[0];
    assert.equal(chaosRoulette.dataset.fxStage, 'roulette');
    assert.equal(chaosRoulette.dataset.fxTheme, 'burn');
    await waitMs(660);
    const chaosBurn = simPanel.querySelectorAll('.craft-sim-equip-card')[0];
    assert.equal(chaosBurn.dataset.fxStage, 'burn');
    assert.equal(chaosBurn.dataset.fxTheme, 'burn');
    assert.equal(chaosBurn.querySelectorAll('.craft-fx-burn-slot').length, 1);
    assert.equal(chaosBurn.querySelectorAll('.is-fx-burning').length, 1);
    await waitMs(640);
    const chaosInsert = simPanel.querySelectorAll('.craft-sim-equip-card')[0];
    assert.equal(chaosInsert.dataset.fxStage, 'insert');
    assert.equal(chaosInsert.dataset.fxTheme, 'plain');
    assert.equal(chaosInsert.querySelectorAll('.craft-fx-insert-slot').length, 1);
    assert.equal(chaosInsert.querySelectorAll('.is-fx-grow-ltr').length, 1);
    await simPanel.querySelector('#craft-sim-close').trigger('click');
    await h.tick();

    // 3. Desecration: insert stage uses polluted green theme='desecrate'
    await rows('craft-action-card').find(b => b.dataset.action === 'Preserved_Jawbone').trigger('click');
    await h.tick();
    await rows('craft-omen-chip').find(b => b.dataset.omen === 'Omen_of_Sinistral_Necromancy').trigger('click');
    await h.tick();
    await h.tick();
    await rows('craft-simulation-start-btn')[0].trigger('click');
    await h.tick();
    const desPrep = simPanel.querySelectorAll('.craft-sim-equip-card')[0];
    assert.equal(desPrep.dataset.phase, 'before');
    assert.equal(desPrep.dataset.fxTheme, 'desecrate');
    await waitMs(360);
    const desInsert = simPanel.querySelectorAll('.craft-sim-equip-card')[0];
    assert.equal(desInsert.dataset.fxStage, 'insert');
    assert.equal(desInsert.dataset.fxTheme, 'desecrate');
    assert.equal(desInsert.querySelectorAll('.is-fx-grow-ltr').length, 1);
    await h.controller.setVisible(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
