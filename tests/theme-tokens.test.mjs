import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_THEME_ID,
  THEME_STORAGE_KEY,
  THEMES,
  applyTheme,
  getActiveThemeId,
  initTheme,
  onThemeChange,
  readCanvasTheme,
  resolveThemeId,
} from '../dist/theme.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = rel => readFileSync(join(root, rel), 'utf8');

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

test('component and motion stylesheets contain zero raw color literals', () => {
  for (const rel of ['dist/styles.css', 'dist/game-item-overlay.css', 'dist/craft-motion.css']) {
    const css = stripComments(read(rel));
    const hexes = css.match(/#[0-9a-f]{3,8}\b/gi) || [];
    const rgbas = css.match(/rgba?\([^)]+\)/gi) || [];
    assert.deepEqual(hexes, [], `${rel} still contains raw hex colors`);
    assert.deepEqual(rgbas, [], `${rel} still contains raw rgb/rgba colors`);
  }
});

test('all referenced CSS custom properties are defined in theme.css or locally', () => {
  const defs = new Set(['--stagger']);
  for (const rel of ['dist/theme.css', 'dist/styles.css', 'dist/game-item-overlay.css', 'dist/craft-motion.css']) {
    const css = stripComments(read(rel));
    for (const m of css.matchAll(/(--[a-z0-9-]+)\s*:/gi)) defs.add(m[1]);
  }
  const missing = [];
  for (const rel of ['dist/styles.css', 'dist/game-item-overlay.css', 'dist/craft-motion.css']) {
    const css = stripComments(read(rel));
    for (const m of css.matchAll(/var\(\s*(--[a-z0-9-]+)/gi)) {
      if (!defs.has(m[1])) missing.push(`${rel}: ${m[1]}`);
    }
  }
  assert.deepEqual(missing, [], 'Undefined CSS variables found');
  assert.ok(read('dist/theme.css').includes('--ink: var(--text);'));
});

test('both HTML entry pages load theme.css before component stylesheets', () => {
  for (const rel of ['dist/index.html', 'dist/game-item-overlay.html']) {
    const html = read(rel);
    const themeIdx = html.indexOf('href="/theme.css"');
    const stylesIdx = html.indexOf('href="/styles.css"');
    assert.ok(themeIdx >= 0, `${rel} must load /theme.css`);
    assert.ok(themeIdx < stylesIdx, `${rel} must load /theme.css before /styles.css`);
  }
});

test('animation keyframes remain intact in motion and overlay stylesheets', () => {
  const motion = read('dist/craft-motion.css');
  const overlay = read('dist/game-item-overlay.css');
  assert.equal((motion.match(/@keyframes/g) || []).length, 24);
  assert.equal((overlay.match(/@keyframes/g) || []).length, 8);
  assert.match(motion, /--fx-accent:\s*var\(--fx-fracture-accent\)/);
  assert.match(motion, /--fx-accent:\s*var\(--fx-desecrate-accent\)/);
});

test('theme.js manages registry, fallback, persistence, listeners and canvas defaults', () => {
  assert.ok(THEMES.some(t => t.id === DEFAULT_THEME_ID));
  assert.equal(resolveThemeId('unknown-theme'), DEFAULT_THEME_ID);
  assert.equal(resolveThemeId(DEFAULT_THEME_ID), DEFAULT_THEME_ID);

  const origDoc = globalThis.document;
  const origLs = globalThis.localStorage;
  const store = new Map();
  const attrs = new Map();
  const metaAttrs = new Map();
  globalThis.document = {
    documentElement: {
      dataset: {},
      style: {},
      setAttribute: (k, v) => attrs.set(k, v),
    },
    querySelector: sel => (sel === 'meta[name="theme-color"]' ? { setAttribute: (k, v) => metaAttrs.set(k, v) } : null),
  };
  globalThis.localStorage = {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  };
  const seen = [];
  const off = onThemeChange(theme => seen.push(theme.id));
  try {
    initTheme();
    assert.equal(getActiveThemeId(), DEFAULT_THEME_ID);
    assert.equal(attrs.get('data-theme'), DEFAULT_THEME_ID);
    assert.equal(metaAttrs.get('content'), '#101417');

    applyTheme('emerald-obsidian', { persist: true });
    assert.equal(store.get(THEME_STORAGE_KEY), DEFAULT_THEME_ID);
    assert.ok(seen.length >= 2);

    const canvas = readCanvasTheme();
    assert.equal(canvas.routeColors.length, 2);
    assert.equal(canvas.jewelColors.UNIQUE, '#f29c68');
  } finally {
    off();
    globalThis.document = origDoc;
    globalThis.localStorage = origLs;
  }

  const treeJs = read('dist/passive-tree.js');
  assert.equal((treeJs.match(/#[0-9a-f]{3,8}\b/gi) || []).length, 0, 'passive-tree.js should not hardcode hex colors');
  assert.doesNotMatch(treeJs, /(?<!canvasTheme\.)\b(?:routeColors|highlightColors|jewelColors)\b/);
});
