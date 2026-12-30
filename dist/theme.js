export const THEME_STORAGE_KEY = 'poe2_theme';
export const DEFAULT_THEME_ID = 'emerald-obsidian';

export const THEMES = Object.freeze([
  Object.freeze({
    id: 'emerald-obsidian',
    names: Object.freeze({ tw: '翡翠黑曜', cn: '翡翠黑曜', en: 'Emerald Obsidian' }),
    colorScheme: 'dark',
    themeColor: '#101417',
  }),
  Object.freeze({
    id: 'precision-slate',
    names: Object.freeze({ tw: '極簡石板', cn: '极简石板', en: 'Precision Slate' }),
    colorScheme: 'dark',
    themeColor: '#0b0d10',
  }),
  Object.freeze({
    id: 'parchment-light',
    names: Object.freeze({ tw: '羊皮紙淺色', cn: '羊皮纸浅色', en: 'Parchment Light' }),
    colorScheme: 'light',
    themeColor: '#f3efe6',
  }),
]);

const themeById = new Map(THEMES.map(theme => [theme.id, theme]));
const listeners = new Set();
let activeThemeId = DEFAULT_THEME_ID;
let storageBound = false;

export function resolveThemeId(id) {
  const key = String(id ?? '').trim();
  return themeById.has(key) ? key : DEFAULT_THEME_ID;
}

export function getActiveThemeId() {
  return activeThemeId;
}

export function getThemeDefinition(id = activeThemeId) {
  return themeById.get(resolveThemeId(id)) ?? THEMES[0];
}

export function onThemeChange(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(theme) {
  for (const listener of listeners) {
    try { listener(theme); } catch { /* ignore listener errors */ }
  }
}

export function applyTheme(id, { persist = true } = {}) {
  const nextId = resolveThemeId(id);
  const theme = getThemeDefinition(nextId);
  activeThemeId = nextId;
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    if (root) {
      if (root.dataset) root.dataset.theme = nextId;
      root.setAttribute?.('data-theme', nextId);
      if (root.style) root.style.colorScheme = theme.colorScheme;
    }
    const meta = document.querySelector?.('meta[name="theme-color"]');
    meta?.setAttribute?.('content', theme.themeColor);
  }
  if (persist) {
    try { localStorage?.setItem?.(THEME_STORAGE_KEY, nextId); } catch { /* ignore */ }
  }
  notify(theme);
  return theme;
}

export function initTheme() {
  let saved = DEFAULT_THEME_ID;
  try {
    const raw = localStorage?.getItem?.(THEME_STORAGE_KEY);
    if (raw) saved = resolveThemeId(raw);
  } catch { /* ignore */ }
  if (!storageBound && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    storageBound = true;
    window.addEventListener('storage', event => {
      if (event?.key === THEME_STORAGE_KEY && event.newValue) {
        applyTheme(event.newValue, { persist: false });
      }
    });
  }
  return applyTheme(saved, { persist: false });
}

const CANVAS_DEFAULTS = Object.freeze({
  cur0: '#e4bb69',
  cur1: '#ef6475',
  cur2: '#46d895',
  ref0: '#fff0b4',
  ref1: '#ffc3ce',
  ref2: '#bcffd3',
  curHi0: '#ffe18d',
  curHi1: '#ff929f',
  curHi2: '#78ffb6',
  refHi0: '#fff8de',
  refHi1: '#ffe5ea',
  refHi2: '#e1ffec',
  jewelUnique: '#f29c68',
  jewelRare: '#e9d089',
  jewelMagic: '#a9b8fc',
  jewelOther: '#9ab0ba',
  edgeIdle: '#536368',
  nodeIdle: '#617376',
  nodeFill: '#111a1c',
  nodeRing: '#84909390',
  backdropFill: '#1e292b',
  backdropStroke: '#3f4c46',
});

export function readCanvasTheme() {
  const styles = (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function' && typeof document !== 'undefined' && document.documentElement)
    ? window.getComputedStyle(document.documentElement)
    : null;
  const pick = (cssVar, fallback) => styles?.getPropertyValue?.(cssVar)?.trim() || fallback;
  return {
    routeColors: [
      [pick('--tree-cur-0', CANVAS_DEFAULTS.cur0), pick('--tree-cur-1', CANVAS_DEFAULTS.cur1), pick('--tree-cur-2', CANVAS_DEFAULTS.cur2)],
      [pick('--tree-ref-0', CANVAS_DEFAULTS.ref0), pick('--tree-ref-1', CANVAS_DEFAULTS.ref1), pick('--tree-ref-2', CANVAS_DEFAULTS.ref2)],
    ],
    highlightColors: [
      [pick('--tree-cur-hi-0', CANVAS_DEFAULTS.curHi0), pick('--tree-cur-hi-1', CANVAS_DEFAULTS.curHi1), pick('--tree-cur-hi-2', CANVAS_DEFAULTS.curHi2)],
      [pick('--tree-ref-hi-0', CANVAS_DEFAULTS.refHi0), pick('--tree-ref-hi-1', CANVAS_DEFAULTS.refHi1), pick('--tree-ref-hi-2', CANVAS_DEFAULTS.refHi2)],
    ],
    jewelColors: {
      UNIQUE: pick('--tree-jewel-unique', CANVAS_DEFAULTS.jewelUnique),
      RARE: pick('--tree-jewel-rare', CANVAS_DEFAULTS.jewelRare),
      MAGIC: pick('--tree-jewel-magic', CANVAS_DEFAULTS.jewelMagic),
    },
    jewelOther: pick('--tree-jewel-other', CANVAS_DEFAULTS.jewelOther),
    edgeIdle: pick('--tree-edge-idle', CANVAS_DEFAULTS.edgeIdle),
    nodeIdle: pick('--tree-node-idle', CANVAS_DEFAULTS.nodeIdle),
    nodeFill: pick('--tree-node-fill', CANVAS_DEFAULTS.nodeFill),
    nodeRing: pick('--tree-node-ring', CANVAS_DEFAULTS.nodeRing),
    backdropFill: pick('--tree-backdrop-fill', CANVAS_DEFAULTS.backdropFill),
    backdropStroke: pick('--tree-backdrop-stroke', CANVAS_DEFAULTS.backdropStroke),
  };
}
