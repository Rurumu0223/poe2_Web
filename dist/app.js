import { passiveText } from './passive-data.js';
import { affixTagLabel } from './affix-origin.js';
import { setupPassiveTree } from './passive-tree.js';
import { setupJewelComparison, socketedJewels } from './jewel-compare.js';
import { gemIconNames, groupActiveGems, groupWeaponPresentation, renderSkillComparison } from './skill-compare.js';
import { setupTradeModal } from './trade-modal.js';
import { setupTradeWishlist } from './trade-wishlist.js';
import { setupModifierPanel, shouldIncludeFilteredRow } from './modifier-panel.js';
import { projectLedgerRow, canCompareLedgerRow, plannerRowValue } from './modifier-projection.js';
import { setupUpgradePlanner } from './upgrade-planner-ui.js';
import { isPoeNinjaUrl, poeNinjaCharacter } from './poe-ninja-character.js';
import { renderCampaignRewardsPanel } from './campaign-rewards-panel.js';
import { setupEncyclopedia } from './encyclopedia.js';
import { hasAvailableUpdates, hasPobUpdate } from './update-indicator.js';
import { setupCraftPlannerUI } from './craft-planner-ui.js';
import { setupGameItemHistory } from './game-item-history.js';
import { activeSkills, weaponSetOf } from './equipment-context.js';
import { setupEquipmentWorkbench } from './equipment-workbench.js';
import { diagnosticButton, diagnosticSections, numericSection, sourceShares } from './pob-details.js';
import { renderCreditsCard } from './credits-panel.js';
import { renderTermHelpContent, TERM_POP_COPY } from './term-popover.js';
import { applyTheme, getActiveThemeId, initTheme, onThemeChange } from './theme.js';

initTheme();

const $ = id => document.getElementById(id);

function syncThemeSwitch(themeId = getActiveThemeId()) {
  const sw = $('theme-switch');
  if (!sw) return;
  for (const btn of sw.querySelectorAll('[data-theme]')) {
    const active = btn.dataset.theme === themeId;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

{
  const sw = $('theme-switch');
  if (sw) {
    for (const btn of sw.querySelectorAll('[data-theme]')) {
      btn.addEventListener('click', () => applyTheme(btn.dataset.theme));
    }
    syncThemeSwitch();
    onThemeChange(theme => syncThemeSwitch(theme.id));
  }
}

function triggerEntrance(el, cls = 'is-page-entering') {
  if (!el || el.hidden || typeof el.classList?.add !== 'function') return;
  el.classList.remove(cls);
  // Restart animation cleanly when switching tabs/pages.
  void el.offsetWidth;
  el.classList.add(cls);
}

const STAT_TONE = Object.freeze({
  CombinedDPS: 'dps',
  TotalEHP: 'ehp',
  Life: 'life',
  EnergyShield: 'es',
  Mana: 'mana',
  Spirit: 'spirit',
  Armour: 'defence',
  EffectiveBlockChance: 'defence',
  FireResist: 'fire',
  ColdResist: 'cold',
  LightningResist: 'lightning',
  ChaosResist: 'chaos',
});
const craftingEnabled = $('nav-crafting')?.hidden === false;
const make = (tag, className, content) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content != null) node.textContent = content;
  return node;
};
const encyclopedia = setupEncyclopedia({ $, make, api, getLang: () => itemLang });
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });
const signedNumber = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const display = value => Number.isFinite(value) ? number.format(value) : '—';
const tooltip = $('tooltip');
const dialog = $('import-dialog');
const historyDialog = $('history-dialog');
const roleRefreshDialog = $('role-refresh-dialog');
let build;
let reference;
let referenceSlot;
let referenceRequest;
let historyState = { activeCurrentId: null, activeReferenceId: null, entries: [] };
let lastEngineSlots = [];
let lastImportedDataRefresh = null;
let historyFilter = 'all';
let historySearch = '';
let historyRenamingId = null;
let historyConfirmDeleteId = null;
let historyBusy = false;
let weaponSet = 1;
let referenceWeaponSet = 1;
let comparing = false;
let tiledSkills = false;
let statsMode = 'attributes';
let campaignReference = false;
let renderedSkillTiles;
let importRole = 'current';
let pinned = null;
let highlightedSource;
let activePage = 'build';
let upgradePlannerOpen = false;
let setupData = null;
let setupBusy = false;
let itemLang = (() => {
  try {
    const saved = localStorage.getItem('poe2_item_lang');
    if (saved === 'tw' || saved === 'cn' || saved === 'en') return saved;
  } catch { /* ignore */ }
  return 'tw';
})();

const uiText = {
  tw: {
    rarity: { RARE: '稀有', UNIQUE: '傳奇', MAGIC: '魔法', NORMAL: '普通' },
    prop: { Quality: '品質', 'Item Level': '物品等級', LevelReq: '需求等級', Requirements: '需求', 'Granted Skill': '賦予技能', Armour: '護甲', Armor: '護甲', Evasion: '閃避', 'Energy Shield': '能量護盾', 'Runic Ward': '符文護衛', Spirit: '精魂', Sockets: '插槽', Rune: '鑲嵌符文', 'Physical Damage': '物理傷害', 'Critical Strike Chance': '暴擊率', 'Attacks per Second': '每秒攻擊次數', 'Block Chance': '格擋率', Radius: '範圍', 'Limited to': '上限', 'Charm Slots': '護符欄位' },
    corrupted: '已腐化',
    prefix: '前綴',
    suffix: '後綴',
    prefixShort: '前',
    suffixShort: '後',
    uniqueMods: '傳奇詞綴',
    otherMods: '其他詞綴',
    implicits: '基底與隱式',
    implicitsRune: '基底與符文',
    runesOnly: '符文與附魔',
    anointImplicits: '塗油與基底',
    maxRoll: '滿',
    dbSite: '流放編年史',
    dbShort: '編年史',
    tradeShort: '市集',
    tradeTip: '以當前裝備詞綴構造官方市集篩選條件',
    craftShort: '製作',
    craftTip: '在通貨製作模擬器中規劃此裝備',
    pinHint: '點擊固定提示後可查流放編年史或在市集搜尋',
    pinnedHint: '已固定 · 按住標題欄可拖動，可查編年史或市集',
    refreshSlug: '刷新此類詞庫',
    refreshingSlug: '刷新中…',
    viewOnDb: '在流放編年史查看',
    tierTotal: (t, n, lv) => `${t} / 共 ${n} 階${lv > 1 ? ' · 需求物等 ' + lv : ''}`,
    rollTip: p => `當前 Roll 位置 ${p}%`,
  },
  cn: {
    rarity: { RARE: '稀有', UNIQUE: '传奇', MAGIC: '魔法', NORMAL: '普通' },
    prop: { Quality: '品质', 'Item Level': '物品等级', LevelReq: '需求等级', Requirements: '需求', 'Granted Skill': '赋予技能', Armour: '护甲', Armor: '护甲', Evasion: '闪避', 'Energy Shield': '能量护盾', 'Runic Ward': '符文护卫', Spirit: '精魂', Sockets: '插槽', Rune: '镶嵌符文', 'Physical Damage': '物理伤害', 'Critical Strike Chance': '暴击率', 'Attacks per Second': '每秒攻击次数', 'Block Chance': '格挡率', Radius: '范围', 'Limited to': '上限', 'Charm Slots': '咒符槽位' },
    corrupted: '已腐化',
    prefix: '前缀',
    suffix: '后缀',
    prefixShort: '前',
    suffixShort: '后',
    uniqueMods: '独特词条',
    otherMods: '其他词条',
    implicits: '基底与隐式',
    implicitsRune: '基底与符文',
    runesOnly: '符文与附魔',
    anointImplicits: '涂灌与基底',
    maxRoll: '满',
    dbSite: '流放编年史',
    dbShort: '编年史',
    tradeShort: '市集',
    tradeTip: '以当前装备词缀构造官方市集筛选条件',
    craftShort: '制作',
    craftTip: '在通货制作模拟器中规划此装备',
    pinHint: '点击固定提示后可查流放编年史或在市集搜索',
    pinnedHint: '已固定 · 按住标题栏可拖动，可查编年史或市集',
    refreshSlug: '刷新此类词库',
    refreshingSlug: '刷新中…',
    viewOnDb: '在流放编年史查看',
    tierTotal: (t, n, lv) => `${t} / 共 ${n} 阶${lv > 1 ? ' · 需求物等 ' + lv : ''}`,
    rollTip: p => `当前 Roll 位置 ${p}%`,
  },
  en: {
    rarity: { RARE: 'Rare', UNIQUE: 'Unique', MAGIC: 'Magic', NORMAL: 'Normal' },
    prop: {},
    corrupted: 'Corrupted',
    prefix: 'Prefixes',
    suffix: 'Suffixes',
    prefixShort: 'P',
    suffixShort: 'S',
    uniqueMods: 'Unique Mods',
    otherMods: 'Other Mods',
    implicits: 'Implicits',
    implicitsRune: 'Implicits & Runes',
    runesOnly: 'Runes & Enchants',
    anointImplicits: 'Anoint & Implicits',
    maxRoll: 'Max',
    dbSite: 'PoE2DB',
    dbShort: 'PoE2DB',
    tradeShort: 'Trade2',
    tradeTip: 'Build official Trade2 search filters from this item',
    craftShort: 'Craft',
    craftTip: 'Simulate currency crafting from this item',
    pinHint: 'Click to pin tooltip, then open PoE2DB or Trade2',
    pinnedHint: 'Pinned · Drag header to move, open PoE2DB or Trade2',
    refreshSlug: 'Refresh class mods',
    refreshingSlug: 'Refreshing…',
    viewOnDb: 'View on PoE2DB',
    tierTotal: (t, n, lv) => `${t} / ${n} tiers${lv > 1 ? ' · iLvl ' + lv : ''}`,
    rollTip: p => `Roll position ${p}%`,
  },
};

const currentUi = () => uiText[itemLang] ?? uiText.tw;
const pickLang = (map, fallback) => map?.[itemLang] ?? map?.tw ?? map?.cn ?? map?.en ?? fallback;
const itemTitle = item => pickLang(item?.names, item?.titleZh || item?.title || item?.nameZh || item?.name || '');
const itemBase = item => pickLang(item?.bases, item?.baseNameZh || item?.baseName || '');
const pickDbUrl = (urls, fallback) => pickLang(urls, fallback);

async function api(path, options) {
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error ?? `本机服务暂时不可用 (${response.status})。`);
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

function notice(message) {
  $('notice').textContent = message;
  $('notice').hidden = !message;
}

let tooltipDragState = null;
let tooltipDragged = false;
let suppressNextTooltipDocClick = false;

function clampTooltipIntoViewport(margin = 10) {
  const box = tooltip.getBoundingClientRect();
  const maxLeft = Math.max(margin, innerWidth - box.width - margin);
  const maxTop = Math.max(margin, innerHeight - box.height - margin);
  tooltip.style.left = Math.max(margin, Math.min(box.left, maxLeft)) + 'px';
  tooltip.style.top = Math.max(margin, Math.min(box.top, maxTop)) + 'px';
}

function placeTooltip(x, y, alignLeft = false) {
  const margin = 10;
  const rightMargin = 76;
  const box = tooltip.getBoundingClientRect();
  let left = alignLeft ? x - box.width - 13 : x + 13;
  if (!alignLeft && left + box.width > innerWidth - rightMargin && x - box.width - 13 >= margin) {
    left = x - box.width - 13;
  }
  tooltip.style.left = Math.max(margin, Math.min(left, innerWidth - box.width - rightMargin)) + 'px';
  const top = y + 15 + box.height < innerHeight ? y + 15 : y - box.height - 12;
  tooltip.style.top = Math.max(margin, Math.min(top, innerHeight - box.height - margin)) + 'px';
}

function highlightSource(target) {
  highlightedSource?.classList?.remove('source-highlight');
  let resolved = target;
  if (resolved && !resolved.classList && typeof resolved === 'object' && resolved.slotKey) {
    const tiles = [...document.querySelectorAll('.gear-tile[data-slot-key]')];
    resolved = (resolved.itemId != null
      ? tiles.find(el => el.dataset.slotKey === resolved.slotKey && el.dataset.itemId === String(resolved.itemId))
      : null)
      ?? tiles.find(el => el.dataset.slotKey === resolved.slotKey)
      ?? null;
  }
  highlightedSource = resolved && resolved.classList ? resolved : null;
  if (highlightedSource) {
    highlightedSource.classList.add('source-highlight');
    highlightedSource.scrollIntoView?.({ block: 'nearest' });
  }
}

function linkTooltipSource(row, entry, equipmentPanel) {
  if (!pinned) return;
  let target = entry.highlightTarget;
  if (!target && equipmentPanel && entry.slotKey && entry.itemId != null) {
    target = [...equipmentPanel.querySelectorAll('.gear-tile[data-item-id]')].find(element =>
      element.dataset.slotKey === entry.slotKey && element.dataset.itemId === String(entry.itemId));
  }
  if (!target) return;
  row.classList.add('tooltip-linked-source');
  row.tabIndex = 0;
  const show = () => {
    entry.onHighlight?.();
    highlightSource(target);
  };
  const clear = () => { if (highlightedSource === target) highlightSource(); };
  row.addEventListener('pointerenter', show);
  row.addEventListener('pointerleave', clear);
  row.addEventListener('focus', show);
  row.addEventListener('blur', clear);
}

function makeCopyIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const rect = document.createElementNS(ns, 'rect');
  rect.setAttribute('x', '9');
  rect.setAttribute('y', '9');
  rect.setAttribute('width', '13');
  rect.setAttribute('height', '13');
  rect.setAttribute('rx', '2');
  svg.append(rect);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1');
  svg.append(path);
  return svg;
}

function makeCheckIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.4');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M20 6 9 17l-5-5');
  svg.append(path);
  return svg;
}

async function copyTextToClipboard(text) {
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fallback below */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function makeCopyButton(textToCopy, label = '', { inline = false } = {}) {
  if (!textToCopy) return null;
  const tip = label || (itemLang === 'en' ? `Copy: ${textToCopy}` : itemLang === 'tw' ? `複製英文：${textToCopy}` : `复制英文：${textToCopy}`);
  const btn = make('button', inline ? 'inline-copy-btn' : 'db-link copy-en-link');
  btn.type = 'button';
  btn.setAttribute('aria-label', tip);
  btn.dataset.enOriginal = textToCopy;
  btn.dataset.enAlways = '1';
  btn.append(makeCopyIcon());
  let resetTimer = null;
  btn.addEventListener('click', async event => {
    event.stopPropagation();
    const ok = await copyTextToClipboard(textToCopy);
    if (!ok) return;
    btn.classList.add('is-copied');
    btn.replaceChildren(makeCheckIcon());
    showEnPopoverCopied(btn, textToCopy);
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      btn.classList.remove('is-copied');
      btn.replaceChildren(makeCopyIcon());
    }, 1400);
  });
  return btn;
}

function makeInlineCopyButton(textToCopy, label = '') {
  return makeCopyButton(textToCopy, label, { inline: true });
}

const enPopover = make('div', 'en-orig-popover');
enPopover.hidden = true;
document.body.append(enPopover);
let enPopoverAnchor = null;
let enPopoverCurrentText = '';
let enPopoverHoldTimer = null;
let enPopoverFadeTimer = null;
let enPopoverToastTimer = null;
let enPopoverHovering = false;
let enPopoverSelecting = false;

function mountEnPopoverHost() {
  const openDialog = document.querySelector('dialog[open]');
  const targetParent = openDialog || document.body;
  if (enPopover.parentNode !== targetParent) targetParent.append(enPopover);
}

function placeEnPopover(anchor) {
  if (!anchor || enPopover.hidden) return;
  const anchorRect = anchor.getBoundingClientRect();
  if (!anchorRect.width && !anchorRect.height) {
    enPopover.hidden = true;
    return;
  }
  const margin = 8;
  const gap = 8;
  const rowBox = anchor.closest('.affix-row, .tooltip-source')?.getBoundingClientRect();
  const protectTop = rowBox ? Math.min(anchorRect.top, rowBox.top) : anchorRect.top;
  const protectBottom = rowBox ? Math.max(anchorRect.bottom, rowBox.bottom) : anchorRect.bottom;

  // Reset coordinates first so the previous position never constrains wrapping.
  enPopover.style.left = margin + 'px';
  enPopover.style.top = margin + 'px';

  let box = enPopover.getBoundingClientRect();
  let pw = Math.ceil(box.width);
  let left = Math.max(margin, Math.min(anchorRect.left, innerWidth - pw - margin));
  enPopover.style.left = Math.round(left) + 'px';

  // Re-measure after applying left so height reflects final line wrapping.
  box = enPopover.getBoundingClientRect();
  pw = Math.ceil(box.width);
  let ph = Math.ceil(box.height);
  if (left + pw > innerWidth - margin) {
    left = Math.max(margin, innerWidth - pw - margin);
    enPopover.style.left = Math.round(left) + 'px';
    box = enPopover.getBoundingClientRect();
    pw = Math.ceil(box.width);
    ph = Math.ceil(box.height);
  }

  let placement = 'top';
  let top;
  if (protectTop - ph - gap >= margin) {
    placement = 'top';
    top = protectTop - ph - gap;
  } else if (protectBottom + gap + ph <= innerHeight - margin) {
    placement = 'bottom';
    top = protectBottom + gap;
  } else if (anchorRect.right + gap + pw <= innerWidth - margin) {
    placement = 'right';
    left = anchorRect.right + gap;
    enPopover.style.left = Math.round(left) + 'px';
    ph = Math.ceil(enPopover.getBoundingClientRect().height);
    top = Math.max(margin, Math.min(protectTop, innerHeight - ph - margin));
  } else if (anchorRect.left - gap - pw >= margin) {
    placement = 'left';
    left = anchorRect.left - gap - pw;
    enPopover.style.left = Math.round(left) + 'px';
    ph = Math.ceil(enPopover.getBoundingClientRect().height);
    top = Math.max(margin, Math.min(protectTop, innerHeight - ph - margin));
  } else {
    const spaceAbove = protectTop - margin;
    const spaceBelow = innerHeight - margin - protectBottom;
    if (spaceAbove >= spaceBelow) {
      placement = 'top';
      top = Math.max(margin, protectTop - ph - gap);
    } else {
      placement = 'bottom';
      top = Math.min(innerHeight - ph - margin, protectBottom + gap);
    }
  }

  enPopover.dataset.placement = placement;
  enPopover.style.left = Math.round(left) + 'px';
  enPopover.style.top = Math.round(top) + 'px';
}

function cancelHideEnPopover() {
  clearTimeout(enPopoverHoldTimer);
  clearTimeout(enPopoverFadeTimer);
  enPopoverHoldTimer = null;
  enPopoverFadeTimer = null;
  enPopover.classList.remove('is-fading');
}

function scheduleHideEnPopover(holdMs = 180, fadeMs = 740) {
  if (enPopoverHovering || enPopoverSelecting || enPopover.hidden) return;
  if (enPopoverHoldTimer || enPopoverFadeTimer) return;
  enPopoverHoldTimer = setTimeout(() => {
    enPopoverHoldTimer = null;
    if (enPopoverHovering || enPopoverSelecting || enPopover.hidden) return;
    enPopover.classList.add('is-fading');
    enPopoverFadeTimer = setTimeout(() => {
      enPopoverFadeTimer = null;
      if (enPopoverHovering || enPopoverSelecting) {
        enPopover.classList.remove('is-fading');
        return;
      }
      hideEnPopover();
    }, fadeMs);
  }, holdMs);
}

function showEnPopover(anchor, text, { copied = false } = {}) {
  const termHelp = anchor?._termHelp || null;
  const dbUrl = anchor?.dataset?.dbUrl || '';
  if (!anchor || (!text && !termHelp && !dbUrl)) return;
  cancelHideEnPopover();
  clearTimeout(enPopoverToastTimer);
  enPopoverAnchor = anchor;
  enPopoverCurrentText = text || '';
  mountEnPopoverHost();
  enPopover.classList.toggle('is-copied', copied);
  enPopover.classList.toggle('is-rich', Boolean(termHelp));
  const termUi = TERM_POP_COPY[itemLang] ?? TERM_POP_COPY.tw;

  const makeCopyBar = () => {
    const row = make('div', termHelp ? 'en-orig-row' : 'en-orig-inline');
    if (text) {
      const badge = make('span', 'en-orig-badge', copied ? '✓' : 'EN');
      const content = make('span', 'en-orig-text', text);
      const copyBtn = make('button', 'en-orig-copy-btn' + (copied ? ' is-copied' : ''));
      copyBtn.type = 'button';
      const copyLabel = copied
        ? (itemLang === 'tw' ? '已複製' : itemLang === 'en' ? 'Copied' : '已复制')
        : (itemLang === 'tw' ? '複製' : itemLang === 'en' ? 'Copy' : '复制');
      copyBtn.append(copied ? makeCheckIcon() : makeCopyIcon(), make('span', '', copyLabel));
      copyBtn.addEventListener('click', async event => {
        event.stopPropagation();
        const ok = await copyTextToClipboard(text);
        if (ok) showEnPopoverCopied(anchor, text);
      });
      row.append(badge, content, copyBtn);
    }
    if (!termHelp && dbUrl) {
      const dbAnchor = make('a', 'en-orig-db-link', `${termUi.db} ↗`);
      dbAnchor.href = dbUrl;
      dbAnchor.target = '_blank';
      dbAnchor.rel = 'noopener noreferrer';
      dbAnchor.title = termUi.dbTip;
      dbAnchor.addEventListener('click', event => event.stopPropagation());
      row.append(dbAnchor);
    }
    return row;
  };

  if (termHelp) {
    const parts = [];
    const richBody = renderTermHelpContent(termHelp, { make, lang: itemLang });
    if (richBody) parts.push(richBody);
    if (text) parts.push(makeCopyBar());
    enPopover.replaceChildren(...parts);
  } else {
    const bar = makeCopyBar();
    enPopover.replaceChildren(...bar.childNodes);
  }
  enPopover.hidden = false;
  placeEnPopover(anchor);
}

function showEnPopoverCopied(anchor, text) {
  showEnPopover(anchor, text, { copied: true });
  enPopoverToastTimer = setTimeout(() => {
    if (enPopoverAnchor === anchor && !enPopoverHovering && !enPopoverSelecting) {
      enPopover.classList.remove('is-copied');
      scheduleHideEnPopover(80, 620);
    } else if (enPopoverAnchor === anchor) {
      showEnPopover(anchor, text, { copied: false });
    }
  }, 1200);
}

function hideEnPopover() {
  cancelHideEnPopover();
  clearTimeout(enPopoverToastTimer);
  enPopoverHovering = false;
  enPopoverSelecting = false;
  enPopoverAnchor = null;
  enPopoverCurrentText = '';
  enPopover.hidden = true;
}

enPopover.addEventListener('pointerenter', () => {
  enPopoverHovering = true;
  cancelHideEnPopover();
});
enPopover.addEventListener('pointerleave', () => {
  enPopoverHovering = false;
  if (!enPopoverSelecting) scheduleHideEnPopover(120, 680);
});
enPopover.addEventListener('pointerdown', event => {
  event.stopPropagation();
  enPopoverSelecting = true;
  cancelHideEnPopover();
});
document.addEventListener('pointerup', () => {
  if (!enPopoverSelecting) return;
  enPopoverSelecting = false;
  if (!enPopoverHovering) scheduleHideEnPopover(180, 680);
});

document.addEventListener('pointerover', event => {
  if (event.pointerType === 'touch') return;
  if (enPopover.contains(event.target)) {
    enPopoverHovering = true;
    cancelHideEnPopover();
    return;
  }
  const target = event.target?.closest?.('[data-en-original], [data-has-term-help="1"]');
  if (!target) {
    if (enPopoverAnchor && !enPopoverHovering && !enPopoverSelecting) scheduleHideEnPopover(180, 740);
    return;
  }
  const hasTermHelp = Boolean(target._termHelp);
  const enText = target.dataset.enOriginal?.trim() || '';
  if (!enText && !hasTermHelp) return;
  if (!hasTermHelp && itemLang === 'en' && target.dataset.enAlways !== '1') {
    if (!enPopoverHovering) scheduleHideEnPopover(80, 500);
    return;
  }
  cancelHideEnPopover();
  if (target === enPopoverAnchor && !enPopover.hidden && enPopoverCurrentText === enText) return;
  showEnPopover(target, enText);
});

document.addEventListener('pointerout', event => {
  if (!enPopoverAnchor) return;
  if (enPopover.contains(event.relatedTarget)) return;
  const related = event.relatedTarget?.closest?.('[data-en-original], [data-has-term-help="1"]');
  if (related === enPopoverAnchor) return;
  if (!related) scheduleHideEnPopover(180, 740);
});

document.addEventListener('scroll', () => {
  if (enPopoverAnchor && !enPopover.hidden) placeEnPopover(enPopoverAnchor);
}, true);

window.addEventListener('resize', () => {
  if (enPopoverAnchor && !enPopover.hidden) placeEnPopover(enPopoverAnchor);
});

document.addEventListener('close', () => hideEnPopover(), true);

function makeDbIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of [
    'M2 5.5A2.5 2.5 0 0 1 4.5 3H12v17H4.5A2.5 2.5 0 0 0 2 22V5.5Z',
    'M22 5.5A2.5 2.5 0 0 0 19.5 3H12v17h7.5a2.5 2.5 0 0 1 2.5 2V5.5Z',
  ]) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function makeTradeIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const [cx, cy] of [[8, 20], [18, 20]]) {
    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('cx', String(cx));
    circle.setAttribute('cy', String(cy));
    circle.setAttribute('r', '1.3');
    svg.append(circle);
  }
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M2.5 3h2.4l2.2 11a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 1.95-1.55L21 7H6');
  svg.append(path);
  return svg;
}

function makeCraftIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const p1 = document.createElementNS(ns, 'path');
  p1.setAttribute('d', 'M14.5 4.5 19.5 9.5 16.5 12.5 11.5 7.5Z');
  const p2 = document.createElementNS(ns, 'path');
  p2.setAttribute('d', 'M14 10 4.5 19.5');
  svg.append(p1, p2);
  return svg;
}

function makeCardCompareIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const r1 = document.createElementNS(ns, 'rect');
  r1.setAttribute('x', '3.5');
  r1.setAttribute('y', '4');
  r1.setAttribute('width', '11');
  r1.setAttribute('height', '15');
  r1.setAttribute('rx', '2');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', 'M8.5 19.5h9a2 2 0 0 0 2-2V7');
  svg.append(r1, p);
  return svg;
}

function makeWorkbenchButton(item, side, slotKey, text = '') {
  if (!build || !item?.baseName || !slotKey) return null;
  if (/^(?:Flask|Charm)\s+\d+$/i.test(slotKey)) return null;
  const label = itemLang === 'en' ? 'Card editor & DPS compare' : itemLang === 'tw' ? '裝備卡編輯與試穿對比' : '装备卡编辑与试穿对比';
  const btn = make('button', text ? 'db-link db-link-labeled workbench-link' : 'db-link workbench-link');
  btn.type = 'button';
  btn.title = label;
  btn.setAttribute('aria-label', label);
  btn.append(makeCardCompareIcon());
  if (text) btn.append(make('span', '', text));
  btn.addEventListener('click', event => {
    event.stopPropagation();
    hideTooltip();
    equipmentWorkbench.openForEquippedSlot(slotKey, side === 'reference' ? item : null);
  });
  return btn;
}

function makeCraftButton(item, text = '') {
  if (!craftingEnabled || !item?.baseName) return null;
  const ui = currentUi();
  const btn = make('button', text ? 'db-link db-link-labeled craft-link' : 'db-link craft-link');
  btn.type = 'button';
  btn.title = ui.craftTip || '模拟通货制作';
  btn.setAttribute('aria-label', ui.craftTip || '模拟通货制作');
  btn.append(makeCraftIcon());
  if (text) btn.append(make('span', '', text));
  btn.addEventListener('click', event => {
    event.stopPropagation();
    hideTooltip();
    openCraftingForItem(item);
  });
  return btn;
}

function isTradeableGem(gem) {
  return Boolean(
    gem
    && !gem.fromItem
    && !gem.fromNode
    && !/SkillGem(?:Ascendancy|PlayerDefault|Innate)/i.test(gem.gemId ?? '')
    && !(!gem.gemId && gem.skillId)
    && (gem.nameSpec || gem.name || gem.names?.en)
  );
}

function makePassiveTradeButton(node, side, text = '') {
  if (!node?.tradeOptionIds?.length) return null;
  const isKeystone = Boolean(node.isKeystone || node.tradeOptionIds.some(id => id.startsWith('explicit.stat_2422708892|')));
  const tip = itemLang === 'en'
    ? (isKeystone ? 'Search From Nothing Jewel on Trade2' : 'Search Anointed Amulet on Trade2')
    : itemLang === 'tw'
      ? (isKeystone ? '在官方市集搜尋無中生有珠寶' : '在官方市集搜尋塗油項鍊')
      : (isKeystone ? '在官方市集搜索无中生有宝珠' : '在官方市集搜索涂油项链');
  const btn = make('button', text ? 'db-link db-link-labeled trade-link' : 'db-link trade-link');
  btn.type = 'button';
  btn.title = tip;
  btn.setAttribute('aria-label', tip);
  btn.append(makeTradeIcon());
  if (text) btn.append(make('span', '', text));
  btn.addEventListener('click', event => {
    event.stopPropagation();
    hideTooltip();
    tradeModal.openForPassive(node, { side: side || 'current' });
  });
  return btn;
}

function makeGemTradeButton(gem, side, text = '') {
  if (!isTradeableGem(gem)) return null;
  const ui = currentUi();
  const btn = make('button', text ? 'db-link db-link-labeled trade-link' : 'db-link trade-link');
  btn.type = 'button';
  btn.title = ui.tradeTip || '在官方市集搜索';
  btn.setAttribute('aria-label', ui.tradeTip || '在官方市集搜索');
  btn.append(makeTradeIcon());
  if (text) btn.append(make('span', '', text));
  btn.addEventListener('click', event => {
    event.stopPropagation();
    hideTooltip();
    tradeModal.openForGem(gem, { side: side || 'current' });
  });
  return btn;
}

function makeTradeButton(item, side, slotKey, text = '') {
  if (!item) return null;
  const ui = currentUi();
  const btn = make('button', text ? 'db-link db-link-labeled trade-link' : 'db-link trade-link');
  btn.type = 'button';
  btn.title = ui.tradeTip || '在官方市集搜索';
  btn.setAttribute('aria-label', ui.tradeTip || '在官方市集搜索');
  btn.append(makeTradeIcon());
  if (text) btn.append(make('span', '', text));
  btn.addEventListener('click', event => {
    event.stopPropagation();
    hideTooltip();
    tradeModal.openForItem(item, { side: side || 'current', slotKey: slotKey || null });
  });
  return btn;
}

function makeDbLink(url, label, text = '') {
  if (!url || !url.startsWith('https://poe2db.tw/')) return null;
  const link = make('a', text ? 'db-link db-link-labeled' : 'db-link');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.title = label || '在流放编年史查看';
  link.setAttribute('aria-label', label || '在流放编年史查看');
  link.append(makeDbIcon());
  if (text) link.append(make('span', '', text));
  link.addEventListener('click', event => event.stopPropagation());
  return link;
}

function renderAffixRow(entry) {
  const ui = currentUi();
  const row = make('div', 'affix-row');
  const body = make('div', 'affix-body');
  const badges = [];
  if (entry.tierNote || entry.tier) {
    const tierText = entry.tierNote ?? ('T' + entry.tier);
    const badge = make('span', 'affix-tier', tierText);
    badge.dataset.tierTone = entry.tier === 1 || entry.tierNote ? 'top' : entry.tier <= 3 ? 'high' : 'mid';
    if (entry.tierCount) badge.title = ui.tierTotal(tierText, entry.tierCount, entry.ilvlReq);
    badges.push(badge);
  }
  const tagKeys = entry.tagKeys ?? [];
  const tags = pickLang(entry.tagsByLang, entry.tags) ?? [];
  for (const [index, tag] of tags.entries()) {
    const chip = make('span', 'affix-tag', affixTagLabel(tag, tagKeys[index], entry.origin, itemLang));
    chip.dataset.tagKey = tagKeys[index] ?? '';
    chip.dataset.tag = tag;
    badges.push(chip);
  }
  if (badges.length) {
    const badgeWrap = make('span', 'affix-badges');
    badgeWrap.append(...badges);
    body.append(badgeWrap);
  }
  const textWrap = make('span', 'affix-text');
  const lines = pickLang(entry.linesByLang, entry.lines) ?? [entry.text];
  const enLines = entry.linesByLang?.en ?? entry.lines ?? (entry.text ? [entry.text] : []);
  const enJoined = enLines.filter(Boolean).join(' / ');
  const shownJoined = lines.filter(Boolean).join(' / ');
  if (enJoined && enJoined !== shownJoined) {
    textWrap.dataset.enOriginal = enJoined;
    textWrap.dataset.enCopyable = '1';
  }
  for (const [index, line] of lines.entries()) {
    if (index) textWrap.append(make('br'));
    textWrap.append(document.createTextNode(line));
  }
  body.append(textWrap);
  if (entry.rangeText) {
    const isMax = entry.rollPct === 100;
    const rangeLabel = isMax ? `(${entry.rangeText} · ${ui.maxRoll})` : `(${entry.rangeText})`;
    const rangeChip = make('span', 'affix-range' + (isMax ? ' is-max-roll' : ''), rangeLabel);
    if (entry.rollPct != null) rangeChip.title = ui.rollTip(entry.rollPct);
    body.append(rangeChip);
  }
  row.append(body);
  const url = pickDbUrl(entry.dbUrls, entry.dbUrl);
  if (url) textWrap.dataset.dbUrl = url;
  if (entry.termHelp) {
    textWrap._termHelp = entry.termHelp;
    textWrap.dataset.hasTermHelp = '1';
    textWrap.classList.add('has-term-help');
  }
  const labelParts = [ui.viewOnDb];
  if (entry.origin?.names) labelParts.push(pickLang(entry.origin.names));
  if (entry.tierNote || entry.tier) labelParts.push(entry.tierNote ?? ('T' + entry.tier));
  if (entry.ilvlReq > 1) labelParts.push('iLvl ' + entry.ilvlReq);
  if (entry.modId) labelParts.push(entry.modId);
  const dbLink = makeDbLink(url, labelParts.join(' · '));
  if (dbLink) row.append(dbLink);
  return row;
}

function renderAffixGroups(affixData) {
  const groups = affixData?.groups;
  if (!groups) return [];
  const ui = currentUi();
  const sections = [];
  const implicitKeys = new Set((groups.implicits ?? []).flatMap(item => item.tagKeys ?? []));
  const implicitTitle = implicitKeys.has('rune') || implicitKeys.has('bonded')
    ? (implicitKeys.has('implicit') ? ui.implicitsRune : ui.runesOnly)
    : implicitKeys.has('anoint') ? ui.anointImplicits
    : ui.implicits;
  const defs = [
    ['implicits', implicitTitle, 'implicit'],
    ['prefixes', `${ui.prefix} (${groups.prefixes?.length ?? 0})`, 'prefix'],
    ['suffixes', `${ui.suffix} (${groups.suffixes?.length ?? 0})`, 'suffix'],
    ['others', affixData.isUnique ? ui.uniqueMods : ui.otherMods, 'other'],
  ];
  for (const [key, title, tone] of defs) {
    const list = groups[key];
    if (!list?.length) continue;
    const section = make('section', 'affix-group');
    section.dataset.group = tone;
    section.append(make('h4', 'affix-group-title', title));
    for (const entry of list) section.append(renderAffixRow(entry));
    sections.push(section);
  }
  return sections;
}

function showTooltip(details, x, y) {
  highlightSource();
  const ui = currentUi();
  tooltip.classList.toggle('stat-tooltip', Boolean(details.sections));
  tooltip.classList.toggle('item-tooltip', Boolean(details.affixData));
  tooltip.classList.toggle('scrollable', Boolean(pinned));
  tooltip.classList.toggle('is-pinned', Boolean(pinned));
  tooltip.classList.remove('is-dragging');
  tooltipDragState = null;
  tooltipDragged = false;
  const head = make('div', 'tooltip-head');
  if (pinned) head.title = '按住标题栏可拖动位置';
  const titleWrap = make('div', 'tooltip-title-wrap');
  if (pinned) {
    const grip = make('span', 'tooltip-drag-grip', '⋮⋮');
    grip.setAttribute('aria-hidden', 'true');
    titleWrap.append(grip);
  }
  const titleEl = make('h3', '', details.title);
  if (details.titleEn && details.titleEn !== details.title) {
    titleEl.dataset.enOriginal = details.titleEn;
    titleEl.dataset.enCopyable = '1';
  }
  titleWrap.append(titleEl);
  if (details.copyEnText) {
    const copyBtn = makeInlineCopyButton(details.copyEnText);
    if (copyBtn) titleWrap.append(copyBtn);
  }
  head.append(titleWrap);
  const headActions = make('div', 'tooltip-head-actions');
  if (details.tradeItem) {
    const wbBtn = makeWorkbenchButton(details.tradeItem, details.tradeSide || 'current', details.tradeSlotKey || null);
    if (wbBtn) headActions.append(wbBtn);
    const tradeBtn = makeTradeButton(details.tradeItem, details.tradeSide || 'current', details.tradeSlotKey || null);
    if (tradeBtn) headActions.append(tradeBtn);
    const craftBtn = makeCraftButton(details.tradeItem);
    if (craftBtn) headActions.append(craftBtn);
  } else if (details.tradeGem) {
    const tradeBtn = makeGemTradeButton(details.tradeGem, details.tradeSide || 'current');
    if (tradeBtn) headActions.append(tradeBtn);
  } else if (details.tradePassive) {
    const tradeBtn = makePassiveTradeButton(details.tradePassive, details.tradeSide || 'current');
    if (tradeBtn) headActions.append(tradeBtn);
  }
  const titleUrl = pickDbUrl(details.dbUrls, details.dbUrl);
  const titleDbLink = makeDbLink(titleUrl, details.dbLabel || (`${ui.viewOnDb} ${details.title}`));
  if (titleDbLink) headActions.append(titleDbLink);
  if (pinned) {
    const closeBtn = make('button', 'tooltip-close-btn', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', '关闭');
    closeBtn.title = '关闭 (Esc)';
    closeBtn.addEventListener('click', event => {
      event.stopPropagation();
      hideTooltip();
    });
    headActions.append(closeBtn);
  }
  if (headActions.childNodes.length) head.append(headActions);
  tooltip.replaceChildren(head);
  if (details.subtitleParts?.length) {
    const subEl = make('p', 'detail');
    details.subtitleParts.filter(Boolean).forEach((part, idx) => {
      if (idx) subEl.append(document.createTextNode(' · '));
      if (typeof part === 'object' && part.text) {
        if (part.en && part.en !== part.text) {
          const wrap = make('span', 'name-copy-wrap');
          const span = make('span', 'en-orig-target', part.text);
          span.dataset.enOriginal = part.en;
          span.dataset.enCopyable = '1';
          wrap.append(span);
          const copyBtn = makeInlineCopyButton(part.en);
          if (copyBtn) wrap.append(copyBtn);
          subEl.append(wrap);
        } else {
          subEl.append(make('span', '', part.text));
        }
      } else {
        subEl.append(document.createTextNode(String(part)));
      }
    });
    tooltip.append(subEl);
  } else if (details.subtitle) {
    tooltip.append(make('p', 'detail', details.subtitle));
  }
  if (details.properties?.length) {
    tooltip.append(make('hr'));
    for (const prop of details.properties) {
      if (prop && typeof prop === 'object' && prop.text) {
        const p = make('p', 'properties');
        if (prop.prefix) p.append(document.createTextNode(prop.prefix + ' '));
        if (prop.en && prop.en !== prop.text) {
          const wrap = make('span', 'name-copy-wrap');
          const valSpan = make('span', 'en-orig-target', prop.text);
          valSpan.dataset.enOriginal = prop.en;
          valSpan.dataset.enCopyable = '1';
          wrap.append(valSpan);
          const copyBtn = makeInlineCopyButton(prop.en);
          if (copyBtn) wrap.append(copyBtn);
          p.append(wrap);
        } else {
          p.append(make('span', '', prop.text));
        }
        tooltip.append(p);
      } else {
        tooltip.append(make('p', 'properties', prop));
      }
    }
  }
  const affixSections = renderAffixGroups(details.affixData);
  if (affixSections.length) {
    tooltip.append(...affixSections);
  } else if (details.mods?.length) {
    tooltip.append(make('hr'));
    details.mods.forEach((line, idx) => {
      const p = make('p', 'mods', line);
      const enLine = details.modsEn?.[idx];
      if (enLine && enLine !== line) {
        p.dataset.enOriginal = enLine;
        p.dataset.enCopyable = '1';
      }
      tooltip.append(p);
    });
  }
  for (const section of details.sections ?? []) {
    const group = make('section', 'tooltip-section');
    if (section.tone) group.dataset.sourceTone = section.tone;
    group.append(make('h4', '', section.title));
    const listWrap = make('div', 'tooltip-section-rows');
    const buildSourceRow = entry => {
      const row = make('div', 'tooltip-source' + (entry.onFocus ? ' is-focusable' : ''));
      const labelCell = make('span', 'tooltip-source-label');
      if (entry.badge) {
        const pill = make('span', 'source-slot-badge', entry.badge);
        if (section.tone) pill.dataset.sourceTone = section.tone;
        labelCell.append(pill);
      }
      if (entry.tierLabel) {
        const tierBadge = make('span', 'affix-tier', entry.tierLabel);
        tierBadge.dataset.tierTone = entry.tierTone || 'mid';
        labelCell.append(tierBadge);
      }
      for (const [ti, tag] of (entry.tags ?? []).entries()) {
        const chip = make('span', 'affix-tag', tag);
        chip.dataset.tagKey = entry.tagKeys?.[ti] ?? '';
        labelCell.append(chip);
      }
      if (entry.labelEn && entry.labelEn !== entry.label) {
        const wrap = make('span', 'name-copy-wrap');
        const lblSpan = make('span', 'en-orig-target', entry.label);
        lblSpan.dataset.enOriginal = entry.labelEn;
        lblSpan.dataset.enCopyable = '1';
        wrap.append(lblSpan);
        const copyBtn = makeInlineCopyButton(entry.labelEn);
        if (copyBtn) wrap.append(copyBtn);
        labelCell.append(wrap);
      } else {
        labelCell.append(document.createTextNode(entry.label));
      }
      row.append(labelCell);

      const rightCell = make('span', 'tooltip-source-right');
      if (entry.basisTag) rightCell.append(make('span', 'tooltip-basis-tag', entry.basisTag));
      if (entry.value) rightCell.append(make('strong', '', entry.value));
      const rowActions = make('span', 'tooltip-source-actions');
      if (entry.tradeItem) {
        const wBtn = makeWorkbenchButton(entry.tradeItem, entry.tradeSide || 'current', entry.tradeSlotKey || null);
        if (wBtn) rowActions.append(wBtn);
        const tBtn = makeTradeButton(entry.tradeItem, entry.tradeSide || 'current', entry.tradeSlotKey || null);
        if (tBtn) rowActions.append(tBtn);
        const cBtn = makeCraftButton(entry.tradeItem);
        if (cBtn) rowActions.append(cBtn);
      } else if (entry.tradePassive) {
        const pBtn = makePassiveTradeButton(entry.tradePassive, entry.tradeSide || 'current');
        if (pBtn) rowActions.append(pBtn);
      }
      if (entry.dbUrl) {
        const dbBtn = makeDbLink(entry.dbUrl, `${ui.viewOnDb} ${entry.label}`);
        if (dbBtn) rowActions.append(dbBtn);
      }
      if (rowActions.childNodes.length) rightCell.append(rowActions);
      if (rightCell.childNodes.length) row.append(rightCell);

      if (entry.note) {
        const noteEl = make('small', 'tooltip-source-note');
        const noteText = make('span', '', entry.note);
        if (entry.noteEn && entry.noteEn !== entry.note) {
          noteText.dataset.enOriginal = entry.noteEn;
          noteText.dataset.enCopyable = '1';
        }
        noteEl.append(noteText);
        row.append(noteEl);
      }
      if (entry.onFocus) {
        row.addEventListener('click', event => {
          if (event.target.closest('a, button')) return;
          event.stopPropagation();
          entry.onFocus();
        });
      }
      linkTooltipSource(row, entry, entry.equipmentPanel || details.equipmentPanel);
      return row;
    };

    const limit = Number(section.defaultLimit) || 0;
    const total = section.entries.length;
    const initialCount = limit > 0 && total > limit ? limit : total;
    for (let i = 0; i < initialCount; i++) listWrap.append(buildSourceRow(section.entries[i]));
    group.append(listWrap);

    if (limit > 0 && total > limit) {
      let expanded = false;
      const moreCount = total - limit;
      const expandText = typeof section.expandLabel === 'function' ? section.expandLabel(moreCount) : `展开其余 ${moreCount} 条 ▾`;
      const collapseText = section.collapseLabel || '收起 ▴';
      const expandBtn = make('button', 'tooltip-expand-btn', expandText);
      expandBtn.type = 'button';
      expandBtn.setAttribute('aria-expanded', 'false');
      expandBtn.addEventListener('click', event => {
        event.stopPropagation();
        expanded = !expanded;
        expandBtn.setAttribute('aria-expanded', String(expanded));
        expandBtn.textContent = expanded ? collapseText : expandText;
        listWrap.replaceChildren(...section.entries.slice(0, expanded ? total : limit).map(buildSourceRow));
        if (pinned) clampTooltipIntoViewport();
      });
      group.append(expandBtn);
    }
    tooltip.append(group);
  }
  if (details.affixData || titleUrl || pinned) {
    const foot = make('div', 'tooltip-pin-hint');
    const hintText = pinned
      ? ((details.affixData || titleUrl) ? ui.pinnedHint : '按住标题栏可拖动 · 点击空白处或 Esc 关闭')
      : ui.pinHint;
    foot.append(make('span', '', hintText));
    if (pinned && details.affixData?.slug && !details.affixData.isUnique) {
      const btn = make('button', 'slug-refresh-btn', ui.refreshSlug);
      btn.type = 'button';
      btn.addEventListener('click', async event => {
        event.stopPropagation();
        btn.disabled = true;
        btn.textContent = ui.refreshingSlug;
        try {
          await refreshL10nSlug(details.affixData.slug);
        } catch (error) {
          notice(error.message);
          btn.disabled = false;
          btn.textContent = ui.refreshSlug;
        }
      });
      foot.append(btn);
    }
    tooltip.append(foot);
  }
  tooltip.hidden = false;
  tooltip.scrollTop = 0;
  placeTooltip(x, y, details.alignLeft);
}

let pinnedKey = null;
let lastTooltipPos = { x: 0, y: 0 };

function hideTooltip() {
  highlightSource();
  pinned = null;
  pinnedKey = null;
  tooltipDragState = null;
  tooltipDragged = false;
  tooltip.classList.remove('is-pinned', 'is-dragging');
  tooltip.hidden = true;
  hideEnPopover();
}

function describeOnHover(button, details) {
  button.setAttribute('aria-describedby', 'tooltip');
  const locate = () => {
    const box = button.getBoundingClientRect();
    const x = details.alignLeft ? box.left : box.right;
    const y = box.top;
    lastTooltipPos = { x, y };
    showTooltip(details, x, y);
  };
  button.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'touch' && !pinned) {
      lastTooltipPos = { x: event.clientX, y: event.clientY };
      showTooltip(details, event.clientX, event.clientY);
    }
  });
  button.addEventListener('pointermove', event => {
    if (!pinned && !tooltip.hidden) {
      lastTooltipPos = { x: event.clientX, y: event.clientY };
      placeTooltip(event.clientX, event.clientY, details.alignLeft);
    }
  });
  button.addEventListener('pointerleave', () => { if (!pinned) hideTooltip(); });
  button.addEventListener('focus', () => { if (!pinned) locate(); });
  button.addEventListener('blur', () => { if (pinned !== button) hideTooltip(); });
  button.addEventListener('click', event => {
    event.stopPropagation();
    if (pinned === button) hideTooltip();
    else {
      pinned = button;
      pinnedKey = details.pinKey ?? null;
      locate();
    }
  });
}

function art(names, className, fallback) {
  const container = make('span', className);
  const glyph = make('span', 'gear-glyph', fallback);
  container.append(glyph);
  const candidates = [...new Set(names.map(v => String(v ?? '').trim()).filter(Boolean))];
  if (!candidates.length) return container;
  const image = make('img');
  image.alt = '';
  image.decoding = 'async';
  image.hidden = true;
  image.addEventListener('load', () => { glyph.hidden = true; image.hidden = false; });
  image.addEventListener('error', () => image.remove());
  image.src = '/api/icon?v=2&name=' + encodeURIComponent(candidates.join('|'));
  container.append(image);
  return container;
}

const gearSlots = [
  ['Weapon 1', '主手', 'mainhand'], ['Weapon 2', '副手', 'offhand'],
  ['Helmet', '头盔', 'helmet'], ['Body Armour', '胸甲', 'body'],
  ['Amulet', '项链', 'amulet'], ['Ring 1', '戒指 I', 'ring1'],
  ['Ring 2', '戒指 II', 'ring2'], ['Ring 3', '戒指 III', 'ring3'],
  ['Belt', '腰带', 'belt'],
  ['Gloves', '手套', 'gloves'], ['Boots', '鞋履', 'boots'],
];
function localProperty(line, runeNames = null) {
  const index = line.indexOf(':');
  const name = line.slice(0, index);
  const val = line.slice(index + 1).trim();
  const labels = currentUi().prop;
  if (name === 'Rune' && runeNames?.[val]) {
    const loc = pickLang(runeNames[val], val);
    return { prefix: labels[name] || name, text: loc, en: val };
  }
  return labels[name] ? labels[name] + ' ' + val : line;
}

function makeGear(item, label, area, slotKey, isReference = false) {
  const tile = make('button', 'gear-tile ' + area);
  tile.type = 'button';
  if (!item) {
    tile.disabled = true;
    tile.classList.add('empty');
    tile.append(art([], 'gear-art', '◇'), make('span', 'gear-label', label));
    return tile;
  }
  const ui = currentUi();
  const name = itemTitle(item);
  const base = itemBase(item);
  const iconNames = item.rarity === 'UNIQUE' ? [item.title, item.baseName] : [item.baseName || item.name];
  tile.dataset.rarity = item.rarity;
  tile.dataset.slotKey = slotKey;
  tile.dataset.itemId = item.id;
  tile.setAttribute('aria-label', label + ' · ' + name);
  tile.append(art(iconNames, 'gear-art', label.slice(0, 1)), make('span', 'gear-label', label));
  const affixCounts = !item.affixData?.isUnique && (item.affixData?.prefixCount || item.affixData?.suffixCount)
    ? `${item.affixData.prefixCount}${ui.prefixShort} ${item.affixData.suffixCount}${ui.suffixShort}` : '';
  const enTitle = item.names?.en || item.title || item.name || item.baseName || '';
  const enBase = item.bases?.en || item.baseName || '';
  const copyEnText = item.rarity === 'UNIQUE' ? (enTitle || enBase) : (enBase || enTitle);
  describeOnHover(tile, {
    title: name,
    titleEn: enTitle,
    copyEnText,
    subtitleParts: [
      ui.rarity[item.rarity],
      base ? { text: base, en: enBase } : null,
      affixCounts,
      item.corrupted ? ui.corrupted : '',
    ],
    properties: item.properties.map(line => localProperty(line, item.runeNames)),
    mods: item.mods,
    affixData: item.affixData,
    dbUrls: item.affixData?.dbUrls,
    dbUrl: item.affixData?.dbUrl,
    dbLabel: `${ui.viewOnDb} ${item.rarity === 'UNIQUE' ? name : (base || name)}`,
    tradeItem: item,
    tradeSide: isReference ? 'reference' : 'current',
    tradeSlotKey: slotKey,
  });
  return tile;
}

function renderEquipment(data = build, isReference = false) {
  hideTooltip();
  const set = isReference ? referenceWeaponSet : weaponSet;
  const slots = new Map(data.equipment.slots.map(slot => [slot.name, slot]));
  const items = new Map(data.equipment.items.map(item => [item.id, item]));
  const hasRing3 = Boolean(
    slots.get('Ring 3')?.selItemId
    || slots.get('Ring 3')?.shown === true
    || slots.get('Ring 3')?.active === true
    || /ritualist|仪式师|儀式師/i.test(String(data?.summary?.build?.ascendClassName ?? data?.tree?.ascendClassName ?? ''))
  );
  const gear = gearSlots
    .filter(([name]) => name !== 'Ring 3' || hasRing3)
    .map(([name, label, area]) => {
      const lookup = name.startsWith('Weapon ') && set === 2 ? name + ' Swap' : name;
      return makeGear(items.get(slots.get(lookup)?.selItemId), label, area, lookup, isReference);
    });
  $(isReference ? 'reference-grid' : 'gear-grid').replaceChildren(...gear);
  const extras = [...slots.values()].filter(slot => slot.isFlask || /^Charm \d+$/i.test(slot.name));
  const supplementary = extras.map(slot => makeGear(items.get(slot.selItemId),
    slot.name.replace(/^Flask /i, '药剂 ').replace(/^Charm /i, '护符 '), '', slot.name, isReference));
  $(isReference ? 'reference-accessories' : 'accessories').replaceChildren(...supplementary);
  const prefix = isReference ? 'ref-' : '';
  for (const [id, index] of [['set-one', 1], ['set-two', 2]]) {
    $(prefix + id).classList.toggle('active', set === index);
    $(prefix + id).setAttribute('aria-pressed', String(set === index));
  }
}

const attributes = [['力量', 'Str'], ['敏捷', 'Dex'], ['智慧', 'Int']];
const statGroups = [
  ['基础属性', [['生命', 'Life'], ['能量护盾', 'EnergyShield'], ['魔力', 'Mana'], ['精魂', 'Spirit']]],
  ['防御', [['护甲', 'Armour'], ['格挡率', 'EffectiveBlockChance', true], ['有效生命池', 'TotalEHP']]],
  ['抗性', [['火焰', 'FireResist', true], ['冰冷', 'ColdResist', true], ['闪电', 'LightningResist', true], ['混沌', 'ChaosResist', true]]],
  ['伤害', [['当前技能每秒伤害', 'CombinedDPS']]],
];

function statValue(value, percent) {
  return display(value) + (percent && Number.isFinite(value) ? '%' : '');
}

function sourceValue(entry) {
  const value = entry.number;
  if (!Number.isFinite(value)) return entry.text ?? '';
  const signed = signedNumber.format(value);
  if (entry.kind === 'points') return signed + ' 个百分点';
  if (entry.kind === 'cap') return signed + '% 上限';
  if (entry.kind === 'increased' || entry.kind === 'more') {
    const label = value < 0 ? '降低 ' : '提高 ';
    return (entry.kind === 'more' ? '额外' : '') + label + display(Math.abs(value)) + '%';
  }
  return signed;
}

function sourceTotals(entries) {
  const totals = new Map();
  const multipliers = [];
  for (const entry of entries) {
    if (!Number.isFinite(entry.number)) continue;
    if (entry.kind === 'more') multipliers.push(sourceValue(entry));
    else totals.set(entry.kind, (totals.get(entry.kind) ?? 0) + entry.number);
  }
  return [...totals].map(([kind, number]) => sourceValue({ kind, number })).concat(multipliers).join(' · ');
}

function sourceFormula(line) {
  const phrases = {
    'base': '基础值', 'increased/reduced': '提高与降低', 'more/less': '额外倍率',
    'average hit': '平均击中伤害', 'average damage': '平均伤害', 'hit rate': '每秒命中次数',
    'cast rate': '施法速率', 'attack rate': '攻击速率', 'crit chance': '暴击率',
    'damage from non-crits': '非暴击伤害', 'damage from crits': '暴击伤害',
    'source damage from non-crits': '非暴击基础伤害', 'source damage from crits': '暴击基础伤害',
    'portion of instances created by non-crits': '非暴击占比', 'portion of instances created by crits': '暴击占比',
    'ailment deals 20% per second': '异常每秒 20% 基础伤害', 'ailment magnitude effect': '异常幅度倍率',
    'base damage per second': '基础每秒伤害', 'effective dps modifier from enemy debuffs': '敌人减益有效倍率',
    'ailment dps range': '异常伤害区间', 'trigger speed': '触发速率',
    'base mana cost': '基础魔力消耗', 'cost multiplier': '消耗倍率',
    'more/less cost': '额外消耗倍率', 'mana cost efficiency': '魔力消耗效率',
    'movement speed modifier': '移动速度倍率', 'effective movement speed modifier': '有效移动速度倍率',
    'total average number of hits you can take': '平均可承受击中次数',
    'total incoming damage': '每次计入的来袭伤害', 'total damage you can take': '有效生命池',
  };
  return String(line ?? '')
    .replace(/\(([^()]+)\)/g, (whole, word) => {
      const hit = phrases[word.trim().toLowerCase()];
      return hit ? '（' + hit + '）' : whole;
    })
    .replace(/^Damage from Non-crits:/i, '非暴击贡献：')
    .replace(/^Damage from Crits:/i, '暴击贡献：')
    .replace(/^Total base DPS per Ignite:/i, '单次点燃基础每秒伤害：')
    .replace(/^Average DPS for all Ignites:/i, '点燃平均每秒伤害：')
    .replace(/^Total base DPS per Bleed:/i, '单次流血基础每秒伤害：')
    .replace(/^Average DPS for all Bleeds:/i, '流血平均每秒伤害：')
    .replace(/^Total base DPS per Poison:/i, '单次中毒基础每秒伤害：')
    .replace(/^Average DPS for all Poisons:/i, '中毒平均每秒伤害：')
    .replace(/^DPS Range:/i, '伤害区间：')
    .replace(/\bof Maximum ailment DPS\b/i, '最高异常伤害占比')
    .replace(/\bper second\b/gi, '每秒')
    .replace(/^Base:/i, '基础值 ').replace(/^Min:/i, '下限 ').replace(/^Max:/i, '上限 ').replace(/^Total:/i, '合计 ');
}

const FORMULA_GROUP_BADGES = {
  TotalDPS: '击中 DPS',
  TotalDotDPS: '持续 DPS',
  IgniteDPS: '点燃 DPS',
  BleedDPS: '流血 DPS',
  PoisonDPS: '中毒 DPS',
  ImpaleDPS: '穿刺 DPS',
  AverageHit: '平均击中',
  Speed: '速度',
  PreEffectiveCritChance: '暴击率',
  CritMultiplier: '暴击倍率',
  HitChance: '命中率',
};

function formatFormulaGroupEntry(group) {
  const badge = FORMULA_GROUP_BADGES[group.key] || group.label || group.key;
  const lines = (group.lines ?? []).map(l => String(l ?? '').trim()).filter(Boolean);
  const pickResult = list => {
    const idx = list.findLastIndex(line => line.startsWith('='));
    if (idx < 0) return { expr: list, value: '' };
    const raw = list[idx].replace(/^=\s*/, '');
    const m = raw.match(/^([+-]?\d[\d,]*(?:\.\d+)?%?)(.*)$/);
    const val = m ? m[1] : raw;
    const suffix = m && m[2]?.trim() ? ' ' + sourceFormula(m[2].trim()) : '';
    return { expr: list.slice(0, idx), value: val, suffix };
  };
  if (lines.length <= 6) {
    const { expr, value, suffix } = pickResult(lines);
    const label = expr.map(sourceFormula).join(' ');
    const note = suffix ? suffix.trim() : undefined;
    return { badge, label: label || sourceFormula(lines.join(' ')), value, note };
  }
  const avgIdx = lines.findLastIndex(line => /^Average DPS/i.test(line));
  const block = avgIdx >= 0 ? lines.slice(avgIdx + 1) : lines;
  const stopIdx = block.findIndex(line => /^DPS Range:/i.test(line) || /% of Maximum ailment DPS/i.test(line));
  const coreBlock = stopIdx >= 0 ? block.slice(0, stopIdx) : block;
  const { expr, value } = pickResult(coreBlock);
  const notes = [];
  const maxLine = lines.find(line => /% of Maximum ailment DPS/i.test(line));
  if (maxLine) notes.push(sourceFormula(maxLine));
  const rangeIdx = lines.findIndex(line => /^DPS Range:/i.test(line));
  if (rangeIdx >= 0 && lines[rangeIdx + 1]) {
    notes.push('区间 ' + sourceFormula(lines[rangeIdx + 1]));
  }
  const nonCritIdx = lines.findIndex(line => /^非暴击伤害由来|^Non-crit/i.test(line));
  if (nonCritIdx >= 0) {
    const res = lines.slice(nonCritIdx + 1, nonCritIdx + 5).find(l => l.startsWith('='));
    if (res) notes.push('非暴击源 ' + res.replace(/^=\s*/, ''));
  }
  const critIdx = lines.findIndex(line => /^暴击伤害由来|^Crit\s/i.test(line));
  if (critIdx >= 0) {
    const res = lines.slice(critIdx + 1, critIdx + 5).find(l => l.startsWith('='));
    if (res) notes.push('暴击源 ' + res.replace(/^=\s*/, ''));
  }
  return {
    badge,
    label: expr.map(sourceFormula).join(' ') || sourceFormula(lines[0]),
    value,
    note: notes.length ? notes.join(' · ') : undefined,
  };
}

const RESIST_KEYS = new Set(['FireResist', 'ColdResist', 'LightningResist', 'ChaosResist']);

function resistOverCap(data, key) {
  if (!RESIST_KEYS.has(key)) return null;
  const raw = data?.summary?.defence?.[key + 'OverCap'] ?? data?.summary?.coreStats?.[key + 'OverCap'];
  return Number.isFinite(raw) && raw > 0 ? raw : null;
}

function panelDetails(data, key) {
  const section = numericSection(data?.summary?.coreStats, key);
  return [...(section ? [section] : []), ...diagnosticSections(data, key, itemLang)];
}

function renderModelLimit(warnings = []) {
  const box = $('model-limit');
  const options = { make, describeOnHover, lang: itemLang };
  const buttons = [diagnosticButton(build, '当前配装', options)];
  if (comparing && reference) buttons.push(diagnosticButton(reference, '参照配装', options));
  box.replaceChildren(...buttons.filter(Boolean), ...warnings.map(text => make('div', '', text)));
  box.hidden = !box.childElementCount;
}

function statButton(data, label, key, percent, isReference = false) {
  const value = data?.summary.coreStats?.[key];
  const text = statValue(value, percent);
  if (!Number.isFinite(value)) return document.createTextNode(text);
  const overCap = resistOverCap(data, key);
  const overText = overCap !== null ? `+${display(overCap)}%` : '';
  const totalText = overCap !== null ? `${display(value + overCap)}%` : '';
  const side = isReference ? '参照配装' : '当前配装';
  const button = make('button', 'stat-value' + (percent && value < 0 ? ' negative' : ''), overCap !== null ? '' : text);
  if (overCap !== null) {
    const overSpan = make('span', 'stat-overcap', `(${overText})`);
    overSpan.title = `溢出 ${overText} · 总计 ${totalText}`;
    button.append(overSpan, text);
  }
  button.type = 'button';
  button.setAttribute('aria-label', side + ' ' + label + ' ' + text + (overCap !== null ? `（溢出 ${overText}）` : '') + '，查看来源');
  const source = data.statSources?.stats?.[key];
  const sections = panelDetails(data, key);
  const makeEntry = entry => ({
    badge: pickLang(entry.slotByLang, entry.slot) || '',
    label: pickLang(entry.labelByLang, entry.label) || '',
    labelEn: entry.labelByLang?.en || '',
    value: sourceValue(entry),
    note: Number.isFinite(entry.applied) && entry.applied !== entry.number ? '计入倍率后 ' + display(entry.applied) : entry.detail,
    slotKey: entry.slotKey,
    itemId: entry.itemId,
  });
  const groupRelated = list => {
    const merged = new Map();
    for (const entry of list ?? []) {
      const badge = pickLang(entry.slotByLang, entry.slot) || '';
      const label = pickLang(entry.labelByLang, entry.label) || '';
      const identity = entry.slotKey ?? ([badge, label].filter(Boolean).join(' · ') || label);
      if (!merged.has(identity)) {
        merged.set(identity, {
          badge,
          label,
          labelEn: entry.labelByLang?.en || '',
          slotKey: entry.slotKey,
          itemId: entry.itemId,
          factors: new Set(),
        });
      }
      merged.get(identity).factors.add(entry.factor + ' ' + sourceValue(entry));
    }
    return [...merged.values()].map(({ factors, ...entry }) => ({ ...entry, note: [...factors].join(' · ') }));
  };
  if (source) {
    const directBuckets = [
      ['equipment', '穿戴装备', 'equipment'],
      ['jewels', '天赋宝珠', 'jewel'],
      ['accessories', '药剂与护符', 'accessory'],
      ['skills', '技能与光环', 'skill'],
      ['conversion', '机制转化', 'conversion'],
    ];
    let hasDirect = false;
    for (const [bucketKey, heading, tone] of directBuckets) {
      const list = source[bucketKey];
      if (!list?.length) continue;
      hasDirect = true;
      const totals = sourceTotals(list);
      const shares = sourceShares(list);
      const countText = list.length > 1 ? ` (${list.length})` : '';
      sections.push({
        title: heading + countText + (totals ? ' · ' + totals : '') + (shares.length ? ' · 组内占比' : ''),
        tone,
        entries: list.map((entry, i) => ({ ...makeEntry(entry), basisTag: shares[i] })),
      });
    }
    const hasFormula = Boolean(source.formulaGroups?.length || source.formula?.length);
    if (!hasDirect && source.relatedGroups) {
      const relatedDefs = [
        ['equipment', '穿戴装备', 'equipment'],
        ['jewels', '天赋宝珠', 'jewel'],
        ['accessories', '药剂与护符', 'accessory'],
        ['skills', '技能与光环', 'skill'],
        ['conversion', '机制转化', 'conversion'],
      ];
      let hasRelated = false;
      for (const [bucketKey, heading, tone] of relatedDefs) {
        const grouped = groupRelated(source.relatedGroups[bucketKey]);
        if (!grouped.length) continue;
        hasRelated = true;
        sections.push({
          title: `${heading} (${grouped.length})`,
          tone,
          entries: grouped,
        });
      }
      if (!hasRelated && (key === 'CombinedDPS' || key === 'TotalEHP')) {
        if (key === 'CombinedDPS' && hasFormula) {
          sections.push({ title: '来源说明', tone: 'other', entries: [{ label: 'PoB2 伤害栏按公式汇总计算，各装备与天赋的增伤词条可在「词条总览」查看。' }] });
        } else {
          sections.push({ title: '来源明细', tone: 'other', entries: [{ label: '引擎未列出可单独归因的来源。' }] });
        }
      }
    } else if (!hasDirect && (key === 'CombinedDPS' || key === 'TotalEHP')) {
      if (key === 'CombinedDPS' && hasFormula) {
        sections.push({ title: '来源说明', tone: 'other', entries: [{ label: 'PoB2 伤害栏按公式汇总计算，各装备与天赋的增伤词条可在「词条总览」查看。' }] });
      } else {
        sections.push({ title: '来源明细', tone: 'other', entries: [{ label: '引擎未列出可单独归因的来源。' }] });
      }
    }
    const tree = sourceTotals(source.tree);
    if (tree) sections.push({ title: '天赋树', tone: 'tree', entries: [{ label: '已生效的天赋', value: tree }] });
    if (source.other?.length) {
      sections.push({ title: '基础与配置', tone: 'other', entries: source.other.map(makeEntry) });
    }
    if (source.formulaGroups?.length) {
      sections.push({
        title: '引擎计算公式',
        tone: 'formula',
        entries: source.formulaGroups.map(formatFormulaGroupEntry),
        defaultLimit: 4,
      });
    } else if (source.formula?.length) {
      sections.push({ title: '引擎计算', tone: 'formula', entries: source.formula.map(line => ({ label: sourceFormula(line) })) });
    }
    if (!sections.length) sections.push({ title: '引擎计算', tone: 'formula', entries: [{ label: '本项为 ' + text + '。' }] });
  } else {
    sections.push({ title: '来源', tone: 'other', entries: [{ label: '本次引擎未返回来源明细。' }] });
  }
  const set = weaponSetOf(data);
  const subParts = [side];
  if (key === 'CombinedDPS') {
    const main = mainSkillInfo(data);
    if (main.label) subParts.push(main.label);
    if (main.skill?.branches > 1) subParts.push('分支 ' + main.skill.branch + '/' + main.skill.branches);
  }
  if (overCap !== null) subParts.push(`溢出 ${overText} · 总计 ${totalText}`);
  if (set) subParts.push('按武器组 ' + (set === 2 ? 'II' : 'I') + ' 计算');
  describeOnHover(button, {
    title: label + ' · ' + text,
    subtitle: subParts.join(' · '),
    sections,
    equipmentPanel: isReference ? $('reference-panel') : $('gear-grid').closest('.gear-panel'),
    alignLeft: isReference,
  });
  return button;
}

function mainSkillInfo(data) {
  const skill = activeSkills(data).find(s => s.main);
  const group = data?.skills?.groups?.find(group => group.isMain);
  const names = skill?.names ?? (group?.skills?.length ? null : group?.displayNames);
  return {
    label: pickLang(names, group?.skills?.length ? '' : group?.displayLabelZh || group?.displayLabel),
    en: names?.en || '',
    skill,
  };
}

function renderComparisonStats() {
  const currentStats = build.summary.coreStats ?? {};
  const referenceStats = reference?.summary.coreStats ?? {};
  const table = make('table', 'comparison-stats');
  table.setAttribute('aria-label', '当前和参照配装的角色属性');
  const headings = table.createTHead().insertRow();
  for (const [label, cls] of [['属性', 'col-stat'], ['当前', 'col-current'], ['参照', 'col-reference'], ['差值', 'col-delta']]) {
    const header = make('th', cls, label);
    header.scope = 'col';
    headings.append(header);
  }
  const current = mainSkillInfo(build);
  const otherSkill = mainSkillInfo(reference);
  const currentSkill = current.label;
  const referenceSkill = otherSkill.label;
  const sameSkill = Boolean(current.en && current.en === otherSkill.en && current.skill?.branch === otherSkill.skill?.branch);
  const limited = build.slotGate?.required || reference?.slotGate?.required;
  for (const [index, [title, rows]] of statGroups.entries()) {
    const body = table.createTBody();
    const heading = make('th', 'stat-group-title', title);
    heading.scope = 'rowgroup';
    heading.colSpan = 4;
    body.insertRow().append(heading);
    for (const [label, key, percent] of index === 0 ? [...attributes, ...rows] : rows) {
      const current = currentStats[key];
      const other = referenceStats[key];
      const row = body.insertRow();
      row.dataset.statKey = key;
      if (STAT_TONE[key]) row.dataset.statTone = STAT_TONE[key];
      if (key === 'CombinedDPS') row.classList.add('is-dps-row');
      const name = make('th', '', key === 'CombinedDPS' ? '技能每秒伤害' : label);
      name.scope = 'row';
      const canCompare = Number.isFinite(current) && Number.isFinite(other) &&
        (key !== 'CombinedDPS' || (sameSkill && !limited));
      const delta = canCompare ? current - other : null;
      const diffText = canCompare ? signedNumber.format(delta) + (percent ? ' 点' : '') : '—';
      const difference = make('td', delta > 0 ? 'stat-higher' : delta < 0 ? 'stat-lower' : 'stat-neutral');
      if (canCompare && delta !== 0) {
        difference.append(make('span', 'stat-delta-pill', diffText));
      } else {
        difference.textContent = diffText;
      }
      if (percent && canCompare) difference.title = '百分点';
      const currentCell = make('td');
      const referenceCell = make('td');
      currentCell.append(statButton(build, name.textContent, key, percent));
      referenceCell.append(statButton(reference, name.textContent, key, percent, true));
      row.append(name, currentCell, referenceCell, difference);
    }
  }
  $('stats').replaceChildren(table);
  $('stat-context').textContent = '差值为当前减参照，百分比属性以百分点计';
  const warnings = [];
  if (reference && !sameSkill) {
    warnings.push('当前主技能为' + (currentSkill ?? '未识别') + '，参照主技能为' + (referenceSkill ?? '未识别') + '。');
  }
  if (reference && (limited || !sameSkill)) warnings.push('伤害栏显示各自的面板值。');
  renderModelLimit(warnings);
}

function renderStats() {
  if (pinned?.closest?.('#stats, #model-limit')) hideTooltip();
  renderModifierPanel();
  if (statsMode === 'campaign') renderCampaignRewards();
  if (comparing) return renderComparisonStats();
  $('stats').replaceChildren(...statGroups.map(([title, rows], index) => {
    const group = make('section', 'stats-section');
    group.append(make('h3', '', title));
    if (index === 0) {
      const row = make('div', 'stat-row');
      const values = make('strong');
      for (const [i, [label, key]] of attributes.entries()) {
        if (i) values.append(' / ');
        values.append(statButton(build, label, key));
      }
      row.append(make('span', '', '力量 / 敏捷 / 智慧'), values);
      group.append(row);
    }
    for (const [label, key, percent] of rows) {
      const row = make('div', key === 'CombinedDPS' ? 'stat-row is-dps-hero' : 'stat-row');
      row.dataset.statKey = key;
      if (STAT_TONE[key]) row.dataset.statTone = STAT_TONE[key];
      const numeric = make('strong');
      numeric.append(statButton(build, label, key, percent));
      row.append(make('span', 'stat-label', label), numeric);
      group.append(row);
    }
    return group;
  }));
  const selected = mainSkillInfo(build);
  const statCtx = $('stat-context');
  if (selected.label) {
    if (selected.en && selected.en !== selected.label) {
      const wrap = make('span', 'name-copy-wrap');
      const nameSpan = make('span', '', selected.label);
      nameSpan.dataset.enOriginal = selected.en;
      nameSpan.dataset.enCopyable = '1';
      wrap.append(nameSpan);
      const copyBtn = makeInlineCopyButton(selected.en);
      if (copyBtn) wrap.append(copyBtn);
      statCtx.replaceChildren(document.createTextNode('本机 PoB2 · '), wrap);
    } else {
      statCtx.textContent = '本机 PoB2 · ' + selected.label;
    }
  } else {
    statCtx.textContent = '本机 PoB2 计算';
  }
  if (selected.skill) {
    const s = selected.skill;
    const branch = s.branches > 1 ? ' · 分支 ' + s.branch + '/' + s.branches : '';
    statCtx.append(make('span', 'skill-origin', '武器组 ' + weaponSetOf(build) + ' · 第 ' + s.group + ' 组 · 主动技能 ' + s.index + branch));
  }
  renderModelLimit();
}

function renderSkillCards(data, container, { tiled = false } = {}) {
  const allGroups = data?.skills?.groups ?? [];
  const groups = tiled ? allGroups.filter(group => group.gems?.length || group.skills?.length) : allGroups;
  const bindings = new Map((data?.skills?.skillWeaponSets ?? []).map(binding => [binding.index, binding]));
  if (tiled && !groups.length) {
    container.replaceChildren(make('p', 'skill-tiles-empty', data ? '没有可展示的技能。' : '导入参照配装后显示技能石。'));
    return 0;
  }
  container.replaceChildren(...groups.map(group => {
    const binding = bindings.get(group.index);
    const active = tiled ? groupActiveGems(group, binding) : null;
    let label = pickLang(group.displayNames, group.displayLabelZh || group.displayLabel);
    if (active && !group.label && [...active.values()].some(entry => entry.copies > 1)) {
      const names = [...active.keys()].map(gem => pickLang(gem.names, gem.nameZh || gem.nameSpec || gem.name)).filter(Boolean);
      label = [...new Set(names)].join('、') || label;
    }
    const name = (tiled ? passiveText(label) : label) || '技能组 ' + group.index;
    const row = make('article', 'skill-card' + (group.isMain ? ' is-main' : ''));
    const heading = make('div', 'skill-heading');
    const nameWrap = make('div', 'skill-heading-name');
    const titleEl = make('h3', '', name);
    const enGroupName = group.displayNames?.en || group.displayLabel || '';
    if (enGroupName && enGroupName !== name) {
      titleEl.dataset.enOriginal = enGroupName;
      titleEl.dataset.enCopyable = '1';
    }
    nameWrap.append(titleEl);
    if (enGroupName && enGroupName !== name) {
      const copyBtn = makeInlineCopyButton(enGroupName);
      if (copyBtn) nameWrap.append(copyBtn);
    }
    heading.append(nameWrap);
    if (group.isMain) heading.append(make('span', 'skill-state', '面板主技能'));
    else if (group.enabled === false) heading.append(make('span', 'skill-state muted', '已关闭'));
    row.append(heading);
    if (tiled) {
      const weapon = groupWeaponPresentation(group, binding);
      row.dataset.weaponSet = weapon.tone;
      row.append(make('span', 'skill-tiles-weapon', weapon.label));
    }
    const gems = make('div', 'gem-row');
    for (const gem of group.gems ?? []) {
      const entry = active?.get(gem);
      if (active && !gem.support && !entry) continue;
      const label = pickLang(gem.names, gem.nameZh || gem.nameSpec || gem.name) || name;
      const button = make('button', 'gem' + (gem.support ? '' : ' is-active') + (gem.enabled === false ? ' muted' : ''));
      button.type = 'button';
      button.setAttribute('aria-label', label);
      button.append(art(gemIconNames(gem, group.displayLabel), 'gear-art', gem.support ? '辅' : '技'));
      const copies = entry?.copies > 1 ? entry.copies : null;
      if (copies) button.append(make('small', 'gem-count', '×' + copies));
      const supportMods = (gem.supportEffects ?? [])
        .map((eff, i) => eff ? pickLang(eff.textByLang, gem.supportStats?.[i]) : gem.supportStats?.[i])
        .filter(Boolean);
      const gemEn = gem.names?.en || gem.nameSpec || gem.name || '';
      const supportModsEn = (gem.supportEffects ?? [])
        .map((eff, i) => eff?.textByLang?.en || gem.supportStats?.[i])
        .filter(Boolean);
      describeOnHover(button, {
        title: label,
        titleEn: gemEn,
        copyEnText: gemEn,
        subtitle: gem.support ? '辅助技能' : '主动技能',
        dbUrls: gem.dbUrls,
        tradeGem: isTradeableGem(gem) ? gem : null,
        tradeSide: data === reference ? 'reference' : 'current',
        properties: ['等级 ' + display(gem.level), '品质 ' + display(gem.quality) + '%',
          gem.reqLevel ? '需求等级 ' + gem.reqLevel : '', gem.enabled === false ? '已关闭' : '',
          gem.fromNode ? '由天赋授予' : gem.fromItem ? '由装备授予' : '', copies ? 'PoB2 记录数 ' + copies : ''].filter(Boolean),
        mods: supportMods.length ? supportMods : (gem.supportDescription ? [gem.supportDescription] : []),
        modsEn: supportModsEn.length ? supportModsEn : undefined,
      });
      gems.append(button);
    }
    row.append(gems);
    return row;
  }));
  return groups.length;
}

function renderSkills() {
  $('skill-count').textContent = renderSkillCards(build, $('skill-grid')) + ' 组';
}

function renderSkillTiles() {
  if (renderedSkillTiles && renderedSkillTiles.current === build && renderedSkillTiles.reference === reference) return;
  for (const [id, data] of [['current', build], ['reference', reference]]) {
    const prefix = 'skill-tiles-' + id;
    const count = renderSkillCards(data, $(prefix), { tiled: true });
    $(prefix + '-count').textContent = data ? count + ' 组' : '';
  }
  renderedSkillTiles = { current: build, reference };
}

function renderSkillComparisonArea() {
  renderSkillComparison($('skill-comparison-grid'), build, reference, { make, art, describeOnHover, getLang: () => itemLang, makeGemTradeButton, makeInlineCopyButton });
  if (tiledSkills) renderSkillTiles();
}

function showSkillView(tiled) {
  tiledSkills = tiled;
  hideTooltip();
  $('skill-comparison-grid').hidden = tiled;
  $('skill-tiles').hidden = !tiled;
  $('skill-comparison-hint').textContent = tiled ? '悬停宝石查看等级和品质' : '点击技能查看详情，悬停宝石或差值定位来源';
  for (const [id, selected] of [['skill-view-list', !tiled], ['skill-view-tiles', tiled]]) {
    $(id).classList.toggle('active', selected);
    $(id).setAttribute('aria-pressed', String(selected));
  }
  if (tiled) renderSkillTiles();
}

let tradeWishlist = null;
const tradeModal = setupTradeModal({
  api,
  make,
  getLang: () => itemLang,
  onNotice: notice,
  makeInlineCopyButton,
  onWishlistChange: (wishlist, _item, opts) => tradeWishlist?.applyState(wishlist, opts),
});
tradeWishlist = setupTradeWishlist({
  api,
  make,
  getLang: () => itemLang,
  onNotice: notice,
  makeInlineCopyButton,
  onOpenBlank: () => tradeModal.openBlank({ category: '' }),
  onEditItem: item => tradeModal.openFromSpec(item.spec, { wishlistId: item.id, label: item.customLabel ? item.label : '' }),
  onOpenWorkbench: wlItem => equipmentWorkbench.openForWishlistItem(wlItem),
});
tradeWishlist.load();
const passiveTree = setupPassiveTree({
  $, make, art, showTooltip, hideTooltip,
  pinTooltip: (key, details, x, y) => {
    pinned = key;
    showTooltip(details, x, y);
  },
  isTooltipPinned: () => Boolean(pinned),
  makeDbLink,
  makePassiveTradeButton,
  makeInlineCopyButton,
  pickDbUrl,
  getLang: () => itemLang,
});
const craftPlanner = craftingEnabled ? setupCraftPlannerUI({
  $, api, make,
  getLang: () => itemLang,
  getBuild: () => build,
  getReference: () => reference,
  onNotice: notice,
}) : null;
function openCraftingForItem(item) {
  if (!craftPlanner) return;
  showPage('crafting');
  craftPlanner.openForItem(item);
}
const equipmentWorkbench = setupEquipmentWorkbench({
  make, art, api,
  getBuild: () => build,
  getHistoryId: () => build?.slot === 'guide' ? historyState.activeCurrentId : null,
  getLang: () => itemLang,
  onNotice: notice,
  makeInlineCopyButton, makeDbLink, describeOnHover, hideTooltip,
  tooltipEl: tooltip,
  onOpenTradeForCard: (item, slotKey) => {
    showPage('build');
    tradeModal.openForItem(item, { side: 'current', slotKey: slotKey || null });
  },
});
function compareGameItem(record) {
  if (!build) return notice('请先导入当前角色配装，再对比游戏装备。');
  equipmentWorkbench.openForHistoryRecord(record);
}
const gameItemHistory = setupGameItemHistory({
  $, make, api, makeInlineCopyButton, makeDbLink,
  getLang: () => itemLang,
  onNotice: notice,
  onTrade: item => {
    showPage('build');
    tradeModal.openForItem(item);
  },
  onCraft: openCraftingForItem,
  onCompare: compareGameItem,
});
const jewelComparison = setupJewelComparison($('jewel-comparison-grid'), {
  make, art, makeDbLink, makeTradeButton, makeCraftButton, makeWorkbenchButton, makeInlineCopyButton, localProperty, describeOnHover, hideTooltip,
  getLang: () => itemLang,
  getUi: currentUi,
  getItemTitle: itemTitle,
  getItemBase: itemBase,
  pickDbUrl,
  openTradeSearch: (item, side, slotKey) => tradeModal.openForItem(item, { side, slotKey }),
  canFocusNode: passiveTree.canFocusNode, focusNode: passiveTree.focusNode,
});

const modifierPanel = setupModifierPanel({
  $, make,
  panelDetails: (isRef, key) => panelDetails(isRef ? reference : build, key),
  getLang: () => itemLang,
  describeOnHover,
  hideTooltip,
  getPinnedKey: () => pinnedKey,
  refreshPinnedTooltip: (key, details) => {
    if (pinnedKey !== key) return;
    showTooltip(details, lastTooltipPos.x, lastTooltipPos.y);
  },
  clearSourceHighlight: () => highlightSource(),
  highlightEquipment: (slotKey, itemId) => highlightSource(slotKey ? { slotKey, itemId } : null),
  focusNode: passiveTree.focusNode,
  canFocusNode: passiveTree.canFocusNode,
  pickDbUrl,
  makeInlineCopyButton,
  getItemById: (itemId, isRef) => {
    const src = isRef ? reference : build;
    return src?.equipment?.items?.find(it => Number(it.id) === Number(itemId)) ?? null;
  },
  getEquipmentPanel: isRef => isRef ? $('reference-panel') : $('gear-grid').closest('.gear-panel'),
  onAddUpgradeGoal: (row, info) => {
    openUpgradePlanner({
      mode: 'build',
      entry: 'row_goal',
      prefillGoal: {
        metricKey: row.rowKey,
        curValue: plannerRowValue(info?.curRow) ?? 0,
        mode: 'delta',
        delta: 20,
      },
    });
  },
});

const upgradePlanner = setupUpgradePlanner({
  $, api, make, art,
  getLang: () => itemLang,
  getBuild: () => build,
  getReference: () => reference,
  getWeaponSet: () => weaponSet,
  getReferenceWeaponSet: () => referenceWeaponSet,
  getModifierSources: () => modifierPanel.getActiveSources(),
  projectLedgerRow, shouldIncludeFilteredRow, canCompareLedgerRow,
  describeOnHover,
  hideTooltip,
  highlightSource,
  onOpenTradeSpec: (spec, opts) => tradeModal.openFromSpec(spec, opts),
  onWishlistUpdated: (wishlist, opts) => tradeWishlist?.applyState(wishlist, opts),
  onNotice: notice,
  onClose: () => showUpgradePlannerView(false),
  onWorkspaceRender: (workspace, state) => {
    if (!upgradePlannerOpen || !build) return;
    if (!workspace.children[1]) {
      modifierPanel.setPlanningOverlay(null);
      $('planner-pool-content').replaceChildren(...workspace.childNodes);
      return;
    }
    const [gear, panel] = workspace.children;
    gear.querySelector('.upg-workspace-gear-grid')?.remove();
    gear.querySelector('h3')?.remove();
    $('planner-gear-extra').replaceChildren(...gear.childNodes);

    const leftList = modifierPanel.getListElement();
    const previousScroll = leftList?.scrollTop ?? 0;
    const overlay = upgradePlanner.getPlanningOverlay();
    if (overlay) overlay.onSyncMiddleRow = key => modifierPanel.syncPlanningRow(key);
    modifierPanel.setPlanningOverlay(overlay);
    modifierPanel.render(build, reference, false, weaponSet, referenceWeaponSet);

    const poolContent = $('planner-pool-content');
    poolContent.hidden = false;
    const hintText = itemLang === 'en'
      ? 'Values align by modifier. Target is the new total, and Gain is the change from the current total.'
      : itemLang === 'tw'
        ? '左右數值依詞條對齊。計畫值填換裝後總值，提升值填相對目前值的變化量。'
        : '左右数值按词条对齐。计划值填换装后总值，提升值填相对当前值的变化量。';
    const hint = make('p', 'planner-pool-hint', hintText);
    const unmodeled = panel.querySelector('.upg-pool-unmodeled');
    const solve = panel.querySelector('.upg-workspace-solve');
    const cancel = panel.querySelector('.upg-cancel-btn');
    const pausedGoals = panel.querySelector('.upg-paused-goals');
    const options = panel.querySelector('.upg-workspace-options');
    const review = panel.querySelector('.upg-workspace-review');
    const actions = make('div', 'planner-pool-actions');
    actions.append(...[solve, cancel].filter(Boolean));
    poolContent.replaceChildren(
      hint,
      ...[unmodeled, pausedGoals, options, review].filter(Boolean),
      actions,
    );

    if (leftList && !leftList.dataset.plannerScrollBound) {
      leftList.dataset.plannerScrollBound = '1';
      let scrollIdleTimer = 0;
      leftList.addEventListener('scroll', () => {
        if (!document.body.classList.contains('is-upgrade-planning')) return;
        leftList.classList.add('is-scrolling');
        clearTimeout(scrollIdleTimer);
        scrollIdleTimer = setTimeout(() => leftList.classList.remove('is-scrolling'), 700);
      }, { passive: true });
    }
    if (leftList) leftList.scrollTop = previousScroll;

    $('modifier-summary-bar').textContent = '深金「面板值」不受过滤影响 · 点击总锁保底全额，展开「+」可按来源额度设置允许降低下限';
    $('gear-hint').textContent = `✓ 已加入提升计算器 · ${state.selectedIds.length} 件`;
    const selected = new Set(state.selectedIds);
    for (const tile of $('gear-grid').querySelectorAll('.gear-tile')) {
      const pos = state.positions.find(entry => entry.slotKey === tile.dataset.slotKey);
      const active = Boolean(pos && selected.has(pos.positionId));
      tile.classList.toggle('planner-selected', active);
      tile.setAttribute('aria-pressed', String(active));
      tile.querySelector('.planner-check')?.remove();
      if (active) {
        const check = make('span', 'planner-check', '✓');
        check.setAttribute('aria-hidden', 'true');
        tile.append(check);
      }
    }
    for (const button of $('modifier-source-toggles').querySelectorAll('button[data-source]')) {
      const active = Boolean(state.sourceMask[button.dataset.source]);
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  },
});

function showUpgradePlannerView(open, opts = {}) {
  upgradePlannerOpen = Boolean(open);
  const inPlace = upgradePlannerOpen && Boolean(build) && opts.mode !== 'manual';
  if (upgradePlannerOpen) showPage('build');
  hideTooltip();
  document.querySelector('.overview').hidden = (upgradePlannerOpen && !inPlace) || activePage !== 'build';
  document.body.classList.toggle('is-upgrade-planning', inPlace);
  $('dashboard').classList.toggle('is-upgrade-planning', inPlace);
  $('planner-gear-extra').hidden = !inPlace;
  $('planner-pool-content').hidden = !inPlace;
  $('modifier-source-toggles').querySelector('[data-source="tree"]').hidden = inPlace;
  if (upgradePlannerOpen) {
    $('empty').hidden = true;
    $('viewer').hidden = !inPlace;
    if (inPlace) {
      if (comparing) showView(false);
      showStatsMode('modifiers');
      $('modifier-search').placeholder = '搜索或添加词条…';
      $('modifier-search').setAttribute('aria-label', '搜索或添加词条');
      $('dashboard').after($('upgrade-planner-page'));
      $('open-upgrade-planner').textContent = '退出规划';
      $('gear-hint').textContent = '点击装备或珠宝加入提升计算器';
      $('planner-pool-content').hidden = false;
      const loadingText = itemLang === 'en' ? 'Loading build modifiers…' : itemLang === 'tw' ? '正在讀取配裝詞條…' : '正在读取配装词条…';
      $('planner-pool-content').replaceChildren(make('p', 'planner-pool-hint', loadingText));
    }
    upgradePlanner?.open({ ...opts, search: $('modifier-search').value });
  } else {
    $('planner-pool-content').hidden = true;
    modifierPanel?.setPlanningOverlay(null);
    $('upgrade-planner-page').hidden = true;
    $('viewer').before($('upgrade-planner-page'));
    $('open-upgrade-planner').textContent = '规划提升';
    $('modifier-search').setAttribute('aria-label', '筛选词条');
    $('gear-hint').textContent = '悬停或点击图标查看详细参数';
    $('planner-gear-extra').replaceChildren();
    for (const tile of $('gear-grid').querySelectorAll('.gear-tile')) {
      tile.classList.remove('planner-selected');
      tile.removeAttribute('aria-pressed');
      tile.querySelector('.planner-check')?.remove();
    }
    const panelSources = modifierPanel.getActiveSources();
    for (const button of $('modifier-source-toggles').querySelectorAll('button[data-source]')) {
      const active = Boolean(panelSources[button.dataset.source]);
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }
    if (build) {
      $('modifier-search').dispatchEvent(new Event('input', { bubbles: true }));
      renderModifierPanel();
    }
    if (activePage === 'build') {
      $('empty').hidden = Boolean(build);
      $('viewer').hidden = !build;
    }
  }
}

$('gear-grid').addEventListener('click', event => {
  if (!document.body.classList.contains('is-upgrade-planning')) return;
  const tile = event.target.closest('.gear-tile[data-slot-key]');
  if (!tile) return;
  event.preventDefault(); event.stopImmediatePropagation();
  upgradePlanner.togglePosition(tile.dataset.slotKey);
}, true);
$('modifier-source-toggles').addEventListener('click', event => {
  if (!document.body.classList.contains('is-upgrade-planning')) return;
  const button = event.target.closest('button[data-source]');
  if (!button || button.dataset.source === 'tree') return;
  event.preventDefault(); event.stopImmediatePropagation();
  const enabled = button.getAttribute('aria-pressed') !== 'true';
  const other = $('modifier-source-toggles').querySelector(`button[data-source="${button.dataset.source === 'equipment' ? 'jewel' : 'equipment'}"]`);
  if (!enabled && other?.getAttribute('aria-pressed') !== 'true') {
    notice('请至少保留装备或珠宝来源。');
    return;
  }
  upgradePlanner.setSource(button.dataset.source, enabled);
}, true);
$('modifier-panel').addEventListener('input', event => {
  if (!document.body.classList.contains('is-upgrade-planning') || event.target !== $('modifier-search')) return;
  event.stopImmediatePropagation();
  upgradePlanner.setSearch(event.target.value);
}, true);

function openUpgradePlanner(opts = {}) {
  showUpgradePlannerView(true, opts);
}

function renderModifierPanel() {
  if (!build || !modifierPanel || document.body.classList.contains('is-upgrade-planning')) return;
  modifierPanel.render(build, reference, comparing, weaponSet, referenceWeaponSet);
}

function renderCampaignRewards() {
  const canCompare = Boolean(comparing && reference);
  const useReference = canCompare && campaignReference;
  $('campaign-role').hidden = !canCompare;
  for (const [id, active] of [['campaign-current', !useReference], ['campaign-reference', useReference]]) {
    $(id).classList.toggle('active', active);
    $(id).setAttribute('aria-pressed', String(active));
  }
  renderCampaignRewardsPanel($('campaign-panel'), make, {
    assessment: (useReference ? reference : build)?.campaignRewards,
  });
}

function showStatsMode(mode) {
  statsMode = mode;
  hideTooltip();
  $('stats').hidden = statsMode !== 'attributes';
  $('modifier-panel').hidden = statsMode !== 'modifiers';
  $('campaign-panel').hidden = statsMode !== 'campaign';
  $('stat-context').hidden = statsMode === 'campaign';
  for (const key of ['attributes', 'modifiers', 'campaign']) {
    const button = $(`stats-mode-${key}`);
    const active = statsMode === key;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  if (statsMode === 'modifiers') renderModifierPanel();
  if (statsMode === 'campaign') renderCampaignRewards();
  triggerEntrance(
    statsMode === 'attributes' ? $('stats') : statsMode === 'modifiers' ? $('modifier-panel') : $('campaign-panel'),
    'is-tab-entering',
  );
}

function renderTree(force = false) {
  const shownReference = comparing ? reference : null;
  const jewels = [socketedJewels(build), socketedJewels(shownReference)];
  passiveTree.render(build?.tree, shownReference?.tree, comparing, jewels, force);
  jewelComparison.render(build, shownReference, comparing, jewels, force);
}

function defaultWeaponSetFor(data) {
  const set = Number(data?.modifierLedger?.context?.weaponSet)
    || Number(data?.statSources?.weaponSet)
    || Number(data?.summary?.weaponSetState?.activeWeaponSet)
    || (data?.summary?.weaponSetState?.useSecondWeaponSet ? 2 : 1);
  return set === 2 ? 2 : 1;
}

function render(data) {
  if (!data.historyId && build?.historyId && data.slot === build.slot) data.historyId = build.historyId;
  build = data;
  weaponSet = defaultWeaponSetFor(data);
  const info = data.summary.build;
  const entry = data.historyId ? historyState.entries.find(e => e.id === data.historyId) : null;
  const titleText = info.ascendClassNameZh || info.classNameZh || info.ascendClassName || info.className || '当前配装';
  const titleEn = info.ascendClassName || info.className || '';
  const profileTitleEl = $('profile-title');
  if (titleEn && titleEn !== titleText) {
    const wrap = make('span', 'name-copy-wrap');
    const titleSpan = make('span', '', titleText);
    titleSpan.dataset.enOriginal = titleEn;
    titleSpan.dataset.enCopyable = '1';
    wrap.append(titleSpan);
    const copyBtn = makeInlineCopyButton(titleEn);
    if (copyBtn) wrap.append(copyBtn);
    profileTitleEl.replaceChildren(wrap);
  } else {
    profileTitleEl.textContent = titleText;
  }
  $('profile-info').textContent = entry?.label ? '本地 PoB2 · ' + entry.label : '本地 PoB2 · 配装详情';
  const noteEl = $('profile-note');
  const noteParts = [];
  if (info.level) noteParts.push(document.createTextNode(info.level + ' 级'));
  const classText = info.classNameZh || info.className || '';
  if (classText && classText !== titleText) {
    const classEn = info.className || '';
    if (classEn && classEn !== classText) {
      const wrap = make('span', 'name-copy-wrap');
      const clsSpan = make('span', '', classText);
      clsSpan.dataset.enOriginal = classEn;
      clsSpan.dataset.enCopyable = '1';
      wrap.append(clsSpan);
      const copyBtn = makeInlineCopyButton(classEn);
      if (copyBtn) wrap.append(copyBtn);
      noteParts.push(wrap);
    } else {
      noteParts.push(document.createTextNode(classText));
    }
  }
  if (data.summary.gamePatch) noteParts.push(document.createTextNode('游戏数据 ' + data.summary.gamePatch));
  noteEl.replaceChildren(...noteParts.flatMap((part, idx) => idx ? [document.createTextNode(' · '), part] : [part]));
  $('empty').hidden = true;
  $('viewer').hidden = activePage !== 'build' || (upgradePlannerOpen && !document.body.classList.contains('is-upgrade-planning'));
  $('view-switch').hidden = false;
  if ($('open-equip-workbench')) $('open-equip-workbench').hidden = false;
  renderEquipment();
  renderStats();
  renderSkills();
  if (comparing) renderSkillComparisonArea();
  renderTree();
  syncHistoryControls();
  upgradePlanner?.onContextChanged();
  craftPlanner?.syncBuildItems();
}

function renderReference(data) {
  if (!data.historyId && reference?.historyId && data.slot === reference.slot) data.historyId = reference.historyId;
  reference = data;
  referenceWeaponSet = defaultWeaponSetFor(data);
  const { build: info } = data.summary;
  const ascendancy = info.ascendClassName && info.ascendClassName !== 'None' && (info.ascendClassNameZh || info.ascendClassName);
  const name = ascendancy || info.classNameZh || info.className;
  const entry = data.historyId ? historyState.entries.find(e => e.id === data.historyId) : null;
  $('reference-character').textContent = entry?.label || [name, info.level && info.level + ' 级'].filter(Boolean).join(' · ');
  $('reference-character').hidden = false;
  $('reference-prompt').hidden = true;
  $('reference-equipment').hidden = false;
  $('replace-reference').hidden = false;
  renderEquipment(reference, true);
  if (comparing) {
    renderStats();
    renderSkillComparisonArea();
    renderTree();
  }
  syncHistoryControls();
  upgradePlanner?.onContextChanged();
  craftPlanner?.syncBuildItems();
}

function formatSavedTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function historyOptionLabel(entry) {
  const parts = [entry.label];
  if (entry.level && !entry.label.includes(entry.level + ' 级') && !entry.label.includes(entry.level + '级')) {
    parts.push(entry.level + ' 级');
  }
  return parts.join(' · ');
}

function populateSelectWithHistory(select, { role, includeSlots = [] }) {
  const entries = historyState.entries ?? [];
  const currentGroup = entries.filter(entry => entry.category !== 'reference');
  const refGroup = entries.filter(entry => entry.category === 'reference');
  const nodes = [];
  if (role === 'reference') {
    const placeholder = new Option(entries.length ? '选择历史参照配装…' : '暂无历史配装', '');
    placeholder.disabled = Boolean(reference);
    nodes.push(placeholder);
  }
  const addGroup = (label, list) => {
    if (!list.length) return;
    const group = document.createElement('optgroup');
    group.label = label;
    for (const entry of list) {
      group.append(new Option(historyOptionLabel(entry), 'h:' + entry.id));
    }
    nodes.push(group);
  };
  if (role === 'reference') {
    addGroup('参照配装', refGroup);
    addGroup('我的角色', currentGroup);
  } else {
    addGroup('我的角色', currentGroup);
    addGroup('参照配装', refGroup);
  }
  if (includeSlots.length) {
    const extraSlots = includeSlots.filter(slot => slot.id !== 'guide' || !entries.length);
    if (extraSlots.length) {
      const group = document.createElement('optgroup');
      group.label = 'PoB2 引擎槽位';
      for (const slot of extraSlots) {
        group.append(new Option([slot.name, slot.level && slot.level + ' 级', slot.id].filter(Boolean).join(' · '), 's:' + slot.id));
      }
      nodes.push(group);
    }
  }
  select.replaceChildren(...nodes);
}

function syncHistoryControls() {
  const entries = historyState.entries ?? [];
  $('nav-history-count').textContent = entries.length;
  $('nav-history-count').hidden = entries.length === 0;
  $('pick-reference-history').hidden = entries.length === 0;

  const currentSelect = $('slot-select');
  populateSelectWithHistory(currentSelect, { role: 'current', includeSlots: lastEngineSlots });
  $('slot-field').hidden = currentSelect.options.length === 0;
  const activeCurrentValue = build?.historyId
    ? 'h:' + build.historyId
    : (historyState.activeCurrentId && entries.some(e => e.id === historyState.activeCurrentId)
      ? 'h:' + historyState.activeCurrentId
      : (build?.slot ? 's:' + build.slot : ''));
  if (activeCurrentValue && [...currentSelect.options].some(opt => opt.value === activeCurrentValue)) {
    currentSelect.value = activeCurrentValue;
  }

  const refSelect = $('reference-select');
  populateSelectWithHistory(refSelect, { role: 'reference' });
  refSelect.hidden = entries.length === 0;
  const activeRefValue = reference?.historyId
    ? 'h:' + reference.historyId
    : (reference && historyState.activeReferenceId ? 'h:' + historyState.activeReferenceId : '');
  if (activeRefValue && [...refSelect.options].some(opt => opt.value === activeRefValue)) {
    refSelect.value = activeRefValue;
  } else if (!reference) {
    refSelect.value = '';
  }

  if (build?.historyId) {
    const activeEntry = entries.find(e => e.id === build.historyId);
    $('profile-info').textContent = activeEntry?.label ? '本地 PoB2 · ' + activeEntry.label : '本地 PoB2 · 配装详情';
  }
  if (reference?.historyId) {
    const refEntry = entries.find(e => e.id === reference.historyId);
    if (refEntry?.label) $('reference-character').textContent = refEntry.label;
  }

  if (historyDialog.open) renderHistoryList();
}

function setHistoryState(next) {
  if (!next || !Array.isArray(next.entries)) return;
  historyState = next;
  syncHistoryControls();
}

function renderHistoryList() {
  const container = $('history-list');
  const entries = historyState.entries ?? [];
  const keyword = historySearch.trim().toLowerCase();
  const filtered = entries.filter(entry => {
    if (historyFilter === 'current' && entry.category === 'reference') return false;
    if (historyFilter === 'reference' && entry.category !== 'reference') return false;
    if (!keyword) return true;
    const hay = [
      entry.label, entry.ascendClassNameZh, entry.ascendClassName,
      entry.classNameZh, entry.className, entry.mainSkillZh, entry.mainSkill, entry.sourceLabel,
    ].filter(Boolean).join(' ').toLowerCase();
    return hay.includes(keyword);
  });

  if (!filtered.length) {
    const emptyText = entries.length
      ? '没有匹配当前筛选条件的配装记录。'
      : '还没有保存过配装。导入角色或参照配装后会自动记录在这里，随时一键切换。';
    container.replaceChildren(make('p', 'history-empty', emptyText));
    return;
  }

  const activeCurrent = build?.historyId ?? historyState.activeCurrentId;
  const activeRef = reference?.historyId ?? (reference ? historyState.activeReferenceId : null);

  container.replaceChildren(...filtered.map(entry => {
    const card = make('article', 'history-card');
    const isCurrent = Boolean(build && activeCurrent === entry.id);
    const isRef = Boolean(reference && activeRef === entry.id);
    if (isCurrent) card.classList.add('is-active-current');
    if (isRef) card.classList.add('is-active-ref');

    const top = make('div', 'history-card-head');
    if (historyRenamingId === entry.id) {
      const form = make('form', 'history-rename-form');
      const input = make('input', 'history-rename-input');
      input.type = 'text';
      input.maxLength = 60;
      input.value = entry.label;
      const saveBtn = make('button', 'button primary history-mini-btn', '保存');
      saveBtn.type = 'submit';
      const cancelBtn = make('button', 'button history-mini-btn', '取消');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', () => {
        historyRenamingId = null;
        renderHistoryList();
      });
      form.addEventListener('submit', async event => {
        event.preventDefault();
        const nextLabel = input.value.trim();
        if (!nextLabel) return;
        historyRenamingId = null;
        await mutateHistory('/api/history/update', { id: entry.id, label: nextLabel });
      });
      form.append(input, saveBtn, cancelBtn);
      top.append(form);
      queueMicrotask(() => { input.focus(); input.select(); });
    } else {
      const titleWrap = make('div', 'history-card-title');
      titleWrap.append(make('strong', '', entry.label));
      const catBtn = make('button', 'history-badge history-cat-toggle', entry.category === 'reference' ? '参照' : '角色');
      catBtn.type = 'button';
      catBtn.dataset.cat = entry.category === 'reference' ? 'reference' : 'current';
      catBtn.title = '点击切换「角色 / 参照」分类标签';
      catBtn.disabled = historyBusy;
      catBtn.addEventListener('click', () => {
        const nextCat = entry.category === 'reference' ? 'current' : 'reference';
        mutateHistory('/api/history/update', { id: entry.id, category: nextCat });
      });
      titleWrap.append(catBtn);
      if (isCurrent) titleWrap.append(make('span', 'history-badge is-current', '当前使用'));
      if (isRef) titleWrap.append(make('span', 'history-badge is-ref', '参照使用'));
      top.append(titleWrap);
    }

    const ascend = entry.ascendClassName && entry.ascendClassName !== 'None'
      ? (entry.ascendClassNameZh || entry.ascendClassName)
      : (entry.classNameZh || entry.className);
    const meta = make('p', 'history-card-meta', [
      ascend,
      entry.level ? entry.level + ' 级' : '',
      entry.mainSkillZh || entry.mainSkill,
      entry.gamePatch ? 'v' + entry.gamePatch : '',
    ].filter(Boolean).join(' · '));

    const sub = make('p', 'history-card-sub', [
      entry.sourceLabel,
      formatSavedTime(entry.lastUsedAt || entry.savedAt),
    ].filter(Boolean).join(' · '));

    const actions = make('div', 'history-card-actions');
    const useCurrentBtn = make('button', 'button history-mini-btn' + (isCurrent ? '' : ' primary'), isCurrent ? '已是当前' : '设为当前');
    useCurrentBtn.type = 'button';
    useCurrentBtn.disabled = historyBusy || isCurrent;
    useCurrentBtn.addEventListener('click', async () => {
      await loadHistoryBuild(entry.id, 'current');
      if (historyDialog.open) historyDialog.close();
    });

    const useRefBtn = make('button', 'button history-mini-btn', isRef ? '已是参照' : '设为参照');
    useRefBtn.type = 'button';
    useRefBtn.disabled = historyBusy || isRef;
    useRefBtn.addEventListener('click', async () => {
      await loadHistoryBuild(entry.id, 'reference', { switchToCompare: true });
      if (historyDialog.open) historyDialog.close();
    });

    const renameBtn = make('button', 'button history-mini-btn', '重命名');
    renameBtn.type = 'button';
    renameBtn.disabled = historyBusy;
    renameBtn.addEventListener('click', () => {
      historyConfirmDeleteId = null;
      historyRenamingId = entry.id;
      renderHistoryList();
    });

    const confirming = historyConfirmDeleteId === entry.id;
    const delBtn = make('button', 'button history-mini-btn history-del-btn' + (confirming ? ' is-confirm' : ''), confirming ? '确认删除' : '删除');
    delBtn.type = 'button';
    delBtn.disabled = historyBusy;
    delBtn.addEventListener('click', async () => {
      if (!confirming) {
        historyConfirmDeleteId = entry.id;
        renderHistoryList();
        return;
      }
      historyConfirmDeleteId = null;
      await mutateHistory('/api/history/delete', { id: entry.id });
    });

    actions.append(useCurrentBtn, useRefBtn, renameBtn, delBtn);
    card.append(top, meta, sub, actions);
    return card;
  }));
}

async function mutateHistory(path, payload) {
  const err = $('history-error');
  err.hidden = true;
  historyBusy = true;
  renderHistoryList();
  try {
    const next = await api(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    setHistoryState(next);
  } catch (error) {
    err.textContent = error.message;
    err.hidden = false;
  } finally {
    historyBusy = false;
    renderHistoryList();
  }
}

async function loadHistoryBuild(id, role = 'current', { switchToCompare = false } = {}) {
  if (!id || historyBusy) return;
  historyBusy = true;
  if (historyDialog.open) renderHistoryList();
  const statusMsg = role === 'reference' ? '正在切换参照配装…' : '正在切换当前配装…';
  notice(statusMsg);
  if (role === 'reference') {
    $('reference-notice').textContent = statusMsg;
    $('reference-notice').hidden = false;
  }
  try {
    const data = await api('/api/history/load', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, role }),
    });
    if (data.history) setHistoryState(data.history);
    if (role === 'reference') {
      renderReference(data);
      $('reference-notice').hidden = true;
      if (switchToCompare && !comparing) showView(true);
    } else {
      render(data);
    }
    syncHistoryControls();
    notice('');
  } catch (error) {
    notice(error.message);
    if (role === 'reference') {
      $('reference-notice').textContent = error.message;
      $('reference-notice').hidden = false;
    }
    syncHistoryControls();
  } finally {
    historyBusy = false;
    if (historyDialog.open) renderHistoryList();
  }
}

function openHistoryDialog(initialFilter) {
  hideTooltip();
  if (initialFilter) historyFilter = initialFilter;
  historyRenamingId = null;
  historyConfirmDeleteId = null;
  $('history-error').hidden = true;
  for (const btn of $('history-filter').querySelectorAll('button[data-filter]')) {
    const active = btn.dataset.filter === historyFilter;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  renderHistoryList();
  historyDialog.showModal();
}

function readReference() {
  if (reference || referenceRequest) return;
  if (!referenceSlot) {
    const savedRefId = historyState.activeReferenceId;
    if (savedRefId && historyState.entries.some(e => e.id === savedRefId)) {
      loadHistoryBuild(savedRefId, 'reference');
    }
    return;
  }
  const message = $('reference-notice');
  message.textContent = '正在读取参照配装…';
  message.hidden = false;
  referenceRequest = api('/api/build?slot=' + encodeURIComponent(referenceSlot))
    .then(data => { if (!reference) { renderReference(data); message.hidden = true; } })
    .catch(error => { message.textContent = error.message; })
    .finally(() => { referenceRequest = null; });
}

function showView(compare) {
  comparing = compare;
  if (!compare) campaignReference = false;
  $('dashboard').classList.toggle('is-comparing', compare);
  $('gear-heading').textContent = compare ? '当前装备' : '装备';
  $('reference-panel').hidden = !compare;
  $('current-skills').hidden = compare;
  $('skill-comparison').hidden = !compare;
  for (const [id, selected] of [['show-current', !compare], ['show-comparison', compare]]) {
    $(id).classList.toggle('active', selected);
    $(id).setAttribute('aria-pressed', String(selected));
  }
  hideTooltip();
  renderStats();
  if (compare) {
    renderSkillComparisonArea();
    readReference();
  }
  renderTree();
}

async function fetchBuild(slot) {
  notice('正在读取装备、技能和天赋…');
  try {
    render(await api('/api/build?slot=' + encodeURIComponent(slot)));
    notice('');
  } catch (error) {
    notice(error.message);
  }
}

async function refreshImportedData({ force = false, manual = false, allowNinjaRefresh = false, roles = null } = {}) {
  const button = manual ? $('refresh-role-info') : null;
  if (button) {
    button.disabled = true;
    button.textContent = '正在更新…';
    notice(roles?.length === 1 && roles[0] === 'current'
      ? '正在重新读取当前角色的忍者网装备信息…'
      : '正在重新读取当前与参照角色的在线装备信息…');
  }

  try {
    const result = await api('/api/data/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ force, after: force ? null : lastImportedDataRefresh, allowNinjaRefresh, roles }),
    });
    if (!result?.refreshedAt) {
      if (manual) notice('当前没有可刷新的角色信息，请先导入当前或参照配装。');
      return;
    }
    if (!manual && result.refreshedAt === lastImportedDataRefresh) return;
    lastImportedDataRefresh = result.refreshedAt;
    for (const item of result.items ?? []) {
      if (item.build?.history) setHistoryState(item.build.history);
      if (item.role === 'reference') renderReference(item.build);
      else render(item.build);
    }
    if (result.wishlist) tradeWishlist?.applyState(result.wishlist);
    if (manual) {
      const currentCount = (result.items ?? []).filter(item => item.role === 'current').length;
      const referenceCount = (result.items ?? []).filter(item => item.role === 'reference').length;
      const roleErrors = (result.errors ?? []).filter(item => item.role !== 'wishlist');
      const details = roleErrors[0]?.message ? ` ${roleErrors[0].message}` : '';
      if (currentCount || referenceCount) {
        const changedCount = (result.items ?? []).filter(item => item.equipmentChanged === true).length;
        const unchangedCount = (result.items ?? []).filter(item => item.equipmentChanged === false).length;
        const detection = allowNinjaRefresh
          ? changedCount
            ? `检测到 ${changedCount} 个角色的装备发生变化。`
            : unchangedCount === currentCount + referenceCount
              ? '已读取忍者网当前导出的配装，装备与本地记录一致。若刚换装备，请确认个人页「最后获取」时间已更新。'
              : '本次读取已完成，旧装备基准不完整，之后的刷新会继续检测变化。'
          : '';
        const skipped = result.skippedCount ? `，跳过 ${result.skippedCount} 个无在线来源的配装` : '';
        const failed = roleErrors.length ? `，失败 ${roleErrors.length} 项。${details}` : '';
        notice(`${detection || `角色信息已读取：当前 ${currentCount} 个，参照 ${referenceCount} 个。`}${skipped}${failed}`);
      } else if (roleErrors.length) {
        notice(`角色信息更新失败：${roleErrors.length} 项。${details}`);
      } else if (result.needsManualRefreshCount) {
        notice('这份配装的来源链接缺少角色信息。请绑定忍者网个人角色详情页。');
      } else if (result.skippedCount) {
        notice('没有可重读的在线角色来源。本地文件或分享码配装请重新导入以刷新装备信息。');
      } else {
        notice('没有设置当前或参照角色，请先导入配装。');
      }
    } else if (result.errors?.length) {
      notice(`后台刷新完成，${result.errors.length} 项更新失败。`);
    }
  } catch (error) {
    if (manual) notice(`角色信息更新失败：${error.message}`);
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = '刷新角色信息';
    }
  }
}

function activeCurrentHistoryEntry() {
  const id = build?.historyId ?? historyState.activeCurrentId;
  return historyState.entries.find(entry => entry.id === id) ?? null;
}

function prepareRoleRefreshDialog(character = null) {
  const profileUrl = character?.profileUrl;
  const hasSource = Boolean(profileUrl);
  $('role-refresh-error').hidden = true;
  $('role-refresh-error').textContent = '';
  $('role-refresh-source').value = profileUrl || '';
  $('role-refresh-source-wrap').hidden = hasSource;
  $('role-refresh-bind-open').hidden = hasSource;
  $('role-refresh-check').hidden = !hasSource;
  const openLink = $('role-refresh-open-link');
  openLink.href = profileUrl || '#';
  openLink.hidden = !hasSource;
  $('role-refresh-status').textContent = hasSource
    ? '若已在忍者网刷新过角色，可直接点击「同步装备」；如需前往刷新，请先点击「打开忍者网个人角色页」，登录对应账号后点右上角「Refresh character」，等「Last fetched」更新后再回来同步。'
    : '粘贴忍者网个人角色详情页或公开构筑详情页的链接。绑定后会每 10 分钟读取忍者网已有的最新配装，也可手动同步。';
  if (!roleRefreshDialog.open) roleRefreshDialog.showModal();
}

function startRoleRefresh() {
  const entry = activeCurrentHistoryEntry();
  const character = poeNinjaCharacter(entry?.sourceUrl);
  if (character) {
    prepareRoleRefreshDialog(character);
    return;
  }
  if (!entry?.sourceUrl || isPoeNinjaUrl(entry.sourceUrl)) {
    prepareRoleRefreshDialog();
    return;
  }
  refreshImportedData({ force: true, manual: true });
}

async function bindNinjaSourceAndOpen() {
  const input = $('role-refresh-source');
  const error = $('role-refresh-error');
  const character = poeNinjaCharacter(input.value.trim());
  if (!character) {
    error.textContent = '请粘贴忍者网个人角色详情页或公开构筑详情页的完整链接。';
    error.hidden = false;
    return;
  }

  const bindButton = $('role-refresh-bind-open');
  bindButton.disabled = true;
  error.hidden = true;
  $('role-refresh-status').textContent = '正在保存忍者网刷新来源…';
  try {
    const result = await api('/api/history/source', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'current', sourceUrl: character.profileUrl }),
    });
    if (result.history) setHistoryState(result.history);
    if (build && result.historyId) build.historyId = result.historyId;
    prepareRoleRefreshDialog(character);
  } catch (bindError) {
    error.textContent = bindError.message;
    error.hidden = false;
    $('role-refresh-status').textContent = '无法保存刷新来源。当前角色快照未被替换。';
  } finally {
    bindButton.disabled = false;
  }
}

function checkRefreshedNinjaBuild() {
  roleRefreshDialog.close();
  refreshImportedData({ force: true, manual: true, allowNinjaRefresh: true, roles: ['current'] });
}

function renderConnectionStatus(state) {
  const ready = Boolean(state?.installed && state.engine);
  let text = '本地服务不可用';
  if (state) text = ready ? '本地引擎就绪' : (state.installed ? '引擎待初始化' : '未找到 pob4agents2');
  const button = $('connection');
  button.classList.toggle('ready', ready);
  button.title = text;
  button.setAttribute('aria-label', `${text} · 环境配置`);
  $('connection-text').textContent = text;
}

async function refresh() {
  try {
    const state = await api('/api/status');
    referenceSlot = state.reference?.id;
    lastEngineSlots = state.slots ?? [];
    if (state.history) historyState = state.history;
    renderConnectionStatus(state);
    syncHistoryControls();
    if (!state.engine) notice(state.setupMessage ?? 'PoB2 引擎未就绪。请在本机检查安装。');
    return state;
  } catch {
    renderConnectionStatus(null);
    notice('无法连接本机服务，请重新启动配装查看器。');
    return null;
  }
}

function openImport(role) {
  if ($('submit').disabled) return;
  hideTooltip();
  if (role !== importRole) {
    $('source').value = '';
    $('build-file').value = '';
    $('build-label').value = '';
    $('file-name').hidden = true;
  }
  importRole = role;
  $('import-title').textContent = role === 'reference' ? '导入参照配装' : '导入配装';
  $('import-error').hidden = true;
  dialog.showModal();
  $('source').focus();
}

$('open-import').addEventListener('click', () => openImport('current'));
$('open-equip-workbench')?.addEventListener('click', () => equipmentWorkbench.openStandalone());
$('add-jewel')?.addEventListener('click', () => equipmentWorkbench.openForNewJewel());
$('refresh-role-info').addEventListener('click', startRoleRefresh);
$('role-refresh-bind-open').addEventListener('click', bindNinjaSourceAndOpen);
$('role-refresh-check').addEventListener('click', checkRefreshedNinjaBuild);
$('role-refresh-close').addEventListener('click', () => roleRefreshDialog.close());
$('role-refresh-close-icon').addEventListener('click', () => roleRefreshDialog.close());
$('empty-import').addEventListener('click', () => openImport('current'));
$('open-reference').addEventListener('click', () => openImport('reference'));
$('replace-reference').addEventListener('click', () => openImport('reference'));
$('pick-reference-history').addEventListener('click', () => openHistoryDialog('reference'));
$('close-history').addEventListener('click', () => historyDialog.close());
$('history-import-current').addEventListener('click', () => { historyDialog.close(); openImport('current'); });
$('history-import-ref').addEventListener('click', () => { historyDialog.close(); openImport('reference'); });
for (const btn of $('history-filter').querySelectorAll('button[data-filter]')) {
  btn.addEventListener('click', () => {
    historyFilter = btn.dataset.filter;
    for (const item of $('history-filter').querySelectorAll('button[data-filter]')) {
      const active = item.dataset.filter === historyFilter;
      item.classList.toggle('active', active);
      item.setAttribute('aria-pressed', String(active));
    }
    renderHistoryList();
  });
}
$('history-search').addEventListener('input', event => {
  historySearch = event.target.value;
  renderHistoryList();
});
$('close-dialog').addEventListener('click', () => dialog.close());
$('show-current').addEventListener('click', () => showView(false));
$('show-comparison').addEventListener('click', () => showView(true));
$('skill-view-list').addEventListener('click', () => showSkillView(false));
$('skill-view-tiles').addEventListener('click', () => showSkillView(true));
$('stats-mode-attributes').addEventListener('click', () => showStatsMode('attributes'));
$('stats-mode-modifiers').addEventListener('click', () => showStatsMode('modifiers'));
$('stats-mode-campaign').addEventListener('click', () => showStatsMode('campaign'));
for (const id of ['campaign-only-pending', 'campaign-only-choices']) {
  $(id).addEventListener('change', () => {
    renderCampaignRewards();
    $('campaign-panel').querySelector('.campaign-chapters').scrollTop = 0;
  });
}
$('campaign-current').addEventListener('click', () => { campaignReference = false; renderCampaignRewards(); });
$('campaign-reference').addEventListener('click', () => { campaignReference = true; renderCampaignRewards(); });
$('set-one').addEventListener('click', () => { weaponSet = 1; renderEquipment(); if (upgradePlannerOpen) upgradePlanner.setWeaponSet(1); else renderModifierPanel(); });
$('set-two').addEventListener('click', () => { weaponSet = 2; renderEquipment(); if (upgradePlannerOpen) upgradePlanner.setWeaponSet(2); else renderModifierPanel(); });
$('ref-set-one').addEventListener('click', () => { referenceWeaponSet = 1; renderEquipment(reference, true); renderModifierPanel(); });
$('ref-set-two').addEventListener('click', () => { referenceWeaponSet = 2; renderEquipment(reference, true); renderModifierPanel(); });
$('slot-select').addEventListener('change', event => {
  const val = event.target.value;
  if (val.startsWith('h:')) loadHistoryBuild(val.slice(2), 'current');
  else if (val.startsWith('s:')) fetchBuild(val.slice(2));
});
$('reference-select').addEventListener('change', event => {
  const val = event.target.value;
  if (val.startsWith('h:')) loadHistoryBuild(val.slice(2), 'reference');
});
$('build-file').addEventListener('change', event => {
  const file = event.target.files[0];
  $('file-name').hidden = !file;
  $('file-name').textContent = file?.name ?? '';
  if (file) $('source').value = '';
});
$('source').addEventListener('input', () => {
  if ($('source').value) {
    $('build-file').value = '';
    $('file-name').hidden = true;
  }
});
$('import-form').addEventListener('submit', async event => {
  event.preventDefault();
  if ($('submit').disabled) return;
  const file = $('build-file').files[0];
  const role = importRole;
  const errorLabel = $('import-error');
  $('submit').disabled = true;
  $('submit').textContent = '正在导入…';
  errorLabel.hidden = true;
  try {
    if (file?.size > 1_900_000) throw new Error('配装文件超过 2 MB。');
    const source = file ? await file.text() : $('source').value;
    const label = $('build-label').value.trim();
    const data = await api('/api/import', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source, role, label, fileName: file?.name }),
    });
    if (data.history) setHistoryState(data.history);
    if (role === 'reference') {
      renderReference(data);
      showView(true);
    } else render(data);
    $('source').value = '';
    $('build-file').value = '';
    $('build-label').value = '';
    $('file-name').hidden = true;
    notice('');
    await refresh();
    dialog.close();
  } catch (error) {
    errorLabel.textContent = error.message;
    errorLabel.hidden = false;
  } finally {
    $('submit').disabled = false;
    $('submit').textContent = '载入配装';
  }
});

document.addEventListener('click', () => {
  if (suppressNextTooltipDocClick) {
    suppressNextTooltipDocClick = false;
    return;
  }
  hideTooltip();
});
tooltip.addEventListener('click', event => event.stopPropagation());
tooltip.addEventListener('pointerdown', event => {
  if (!pinned || event.button !== 0) return;
  const head = event.target.closest('.tooltip-head');
  if (!head || event.target.closest('a, button, input, select, textarea')) return;
  const rect = tooltip.getBoundingClientRect();
  tooltipDragState = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    startLeft: rect.left,
    startTop: rect.top,
    moved: false,
  };
  tooltip.setPointerCapture?.(event.pointerId);
});
tooltip.addEventListener('pointermove', event => {
  if (!tooltipDragState || event.pointerId !== tooltipDragState.pointerId) return;
  const dx = event.clientX - tooltipDragState.startX;
  const dy = event.clientY - tooltipDragState.startY;
  if (!tooltipDragState.moved && Math.hypot(dx, dy) > 3) {
    tooltipDragState.moved = true;
    tooltipDragged = true;
    tooltip.classList.add('is-dragging');
    hideEnPopover();
  }
  if (!tooltipDragState.moved) return;
  const margin = 10;
  const box = tooltip.getBoundingClientRect();
  const maxLeft = Math.max(margin, innerWidth - box.width - margin);
  const maxTop = Math.max(margin, innerHeight - box.height - margin);
  tooltip.style.left = Math.max(margin, Math.min(tooltipDragState.startLeft + dx, maxLeft)) + 'px';
  tooltip.style.top = Math.max(margin, Math.min(tooltipDragState.startTop + dy, maxTop)) + 'px';
});
const finishTooltipDrag = event => {
  if (!tooltipDragState || event.pointerId !== tooltipDragState.pointerId) return;
  const moved = tooltipDragState.moved;
  tooltip.releasePointerCapture?.(event.pointerId);
  tooltip.classList.remove('is-dragging');
  tooltipDragState = null;
  if (moved) {
    suppressNextTooltipDocClick = true;
    setTimeout(() => { suppressNextTooltipDocClick = false; }, 0);
  }
};
tooltip.addEventListener('pointerup', finishTooltipDrag);
tooltip.addEventListener('pointercancel', finishTooltipDrag);
document.addEventListener('keydown', event => { if (event.key === 'Escape') hideTooltip(); });
window.addEventListener('scroll', () => { if (!pinned) hideTooltip(); }, { passive: true });
window.addEventListener('resize', () => { if (pinned && !tooltip.hidden) clampTooltipIntoViewport(); });

function applyItemLang(lang, rerender = true) {
  if (!['tw', 'cn', 'en'].includes(lang)) return;
  itemLang = lang;
  try { localStorage.setItem('poe2_item_lang', lang); } catch { /* ignore */ }
  for (const button of $('lang-switch').querySelectorAll('button[data-lang]')) {
    const active = button.dataset.lang === lang;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  if (!rerender) return;
  hideTooltip();
  renderedSkillTiles = null;
  if (build) {
    renderEquipment(build, false);
    if (reference) renderEquipment(reference, true);
    renderStats();
    renderSkills();
    if (comparing) renderSkillComparisonArea();
    renderTree(true);
  }
  tradeModal.rerenderLang();
  tradeWishlist?.rerenderLang();
  upgradePlanner?.rerenderLang();
  craftPlanner?.rerenderLang();
  gameItemHistory.rerenderLang();
  encyclopedia.rerenderLang();
}

async function refreshL10nSlug(slug) {
  notice(`正在从流放编年史刷新 ${slug} 词缀…`);
  const info = await api('/api/l10n/update', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'slug', slug }),
  });
  await reloadActiveBuildsAfterUpdate();
  notice(`已从流放编年史刷新 ${slug} 词缀库（${info.patch ?? ''}）。`);
}

for (const button of $('lang-switch').querySelectorAll('button[data-lang]')) {
  button.addEventListener('click', () => applyItemLang(button.dataset.lang, true));
}
applyItemLang(itemLang, false);

function setSetupFeedback(text = '') {
  const el = $('setup-feedback');
  el.textContent = text;
  el.hidden = !text;
}

function kvRow(label, value) {
  const item = make('div', 'setup-kv-item');
  item.append(make('span', '', label), make('strong', '', value || '—'));
  return item;
}

function setBadge(id, text, tone) {
  const el = $(id);
  el.textContent = text;
  el.className = 'setup-badge' + (tone ? ' ' + tone : '');
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  return (bytes / 1024).toFixed(1) + ' KB';
}

const updatePollTimers = new Map();
let lastServerStamp = null;
let lastAppVersion = null;
let latestUpdateCheck = null;
let latestPobUpdateCheck = null;
let updateCheckPromise = null;
const UNIFIED_UPDATE_QUEUE_KEY = 'poe2-web-unified-update-queue';
let unifiedUpdateStarting = false;

function renderUpdateRow(pkg) {
  const t = pkg.target;
  const desktop = t === 'app' && latestUpdateCheck?.packages?.desktop;
  if (t === 'app') {
    const detail = $('upd-desktop');
    detail.hidden = !desktop;
    if (desktop) detail.textContent = `Windows 桌面程序 ${desktop.localVersion ? 'v' + desktop.localVersion : '版本未知'} · ${desktop.message}`;
    if (desktop?.state === 'outdated' && pkg.state === 'clear') {
      pkg = { ...pkg, state: 'outdated', message: '本体已更新，桌面程序待升级。' };
    }
  }
  const row = document.querySelector(`.update-item[data-target="${t}"]`);
  if (row) row.dataset.state = pkg.state || 'unknown';

  const badgeId = `upd-badge-${t}`;
  if (pkg.state === 'clear') setBadge(badgeId, 'Clear · 已最新', 'is-ok');
  else if (pkg.state === 'outdated') setBadge(badgeId, '有新版本可更新', 'is-warn');
  else if (pkg.state === 'blocked') setBadge(badgeId, '需要先更新本体', 'is-warn');
  else if (pkg.securityError) setBadge(badgeId, '签名校验失败', 'is-err');
  else setBadge(badgeId, '未获取远端版本', '');

  const verEl = $(`upd-ver-${t}`);
  const localExtra = t === 'app'
    ? (pkg.localSource === 'overlay' ? '（热更新层）' : (pkg.localCommit ? ` (${pkg.localCommit})` : ''))
    : (t === 'l10n' && pkg.localSha ? ` (${pkg.localSha})` : (pkg.localDetail ? `（${pkg.localDetail}）` : ''));
  const remoteText = pkg.remoteVersion
    ? `v${pkg.remoteVersion}${pkg.remoteCommit ? ` (${pkg.remoteCommit})` : (pkg.remoteSha ? ` (${pkg.remoteSha})` : (pkg.remoteDetail ? `（${pkg.remoteDetail}）` : ''))}`
    : '未获取到';

  const localSpan = make('span', '');
  localSpan.append('当前版本：', make('b', '', `v${pkg.localVersion || '未知'}${localExtra}`));
  const remoteSpan = make('span', '');
  const remoteVal = make('b', 'ver-remote ' + (pkg.state === 'clear' ? 'is-clear' : (['outdated', 'blocked'].includes(pkg.state) ? 'is-outdated' : '')), remoteText);
  remoteSpan.append('Git 远端版本：', remoteVal);
  verEl.replaceChildren(localSpan, remoteSpan);

  $(`upd-note-${t}`).textContent = pkg.message || '';
  if (pkg.releaseUrl) $(`upd-link-${t}`).href = pkg.releaseUrl;

  const btn = $(`upd-btn-${t}`);
  const running = updatePollTimers.has(t) || (t === 'app' && readUnifiedUpdateQueue()?.current === 'desktop');
  if (!running) {
    btn.disabled = !pkg.canAutoUpdate;
    if (t === 'app') btn.textContent = desktop?.state === 'outdated' ? '更新并重启桌面程序' : pkg.state === 'outdated' ? '更新并自动加载' : '重新安装本体';
    else if (t === 'l10n') btn.textContent = pkg.state === 'outdated' ? '更新并自动加载' : '同步/更新词库';
    else btn.textContent = pkg.state === 'outdated' ? '更新并自动加载' : '更新资源包';
    btn.title = desktop?.canAutoUpdate ? '核验安装包后自动覆盖安装并重启桌面程序'
      : pkg.canAutoUpdate ? '验签和文件校验通过后自动加载新版本' : (pkg.securityError || '远端签名发布包暂不可用');
  }
}

function renderUpdateProgress(target, job) {
  if (target === 'desktop') target = 'app';
  const box = $(`upd-prog-${target}`);
  const bar = $(`upd-bar-${target}`);
  const msg = $(`upd-msg-${target}`);
  const pct = $(`upd-pct-${target}`);
  if (!box || !job) return;
  box.hidden = false;
  const percent = Math.max(0, Math.min(100, Number(job.percent ?? 0)));
  bar.style.width = percent + '%';
  bar.classList.toggle('is-reloading', job.status === 'reloading');
  bar.classList.toggle('is-error', job.status === 'error');
  const sizePart = job.receivedBytes > 0 && (target !== 'app' || job.phase === 'download')
    ? (job.totalBytes ? ` (${formatBytes(job.receivedBytes)} / ${formatBytes(job.totalBytes)})` : ` (${formatBytes(job.receivedBytes)})`)
    : '';
  msg.textContent = (job.message || '处理中…') + sizePart;
  pct.textContent = job.status === 'error' ? '失败' : `${percent}%`;
}

async function reloadActiveBuildsAfterUpdate() {
  hideTooltip();
  if (build?.slot) await fetchBuild(build.slot);
  if (reference?.slot) {
    const freshRef = await api('/api/build?slot=' + encodeURIComponent(reference.slot));
    renderReference(freshRef);
  }
}

function setTradeUpdateButtons(busy) {
  for (const id of ['trade-data-rebuild', 'trade-data-sync']) $(id).disabled = busy;
}

let tradeDataCheckSeq = 0;
let tradeDataCheckingRemote = false;

let pobVersionsChecking = false;
let pobUpdatePolling = false;
let pobUpdateStarting = false;

function setPobUpdateBusy(busy) {
  for (const id of ['setup-update-pob', 'setup-check-pob', 'setup-pick-dir', 'setup-save-dir', 'setup-reset-dir']) $(id).disabled = busy;
  const installed = setupData?.pob?.installed;
  $('setup-update-pob').textContent = busy ? '正在安装 / 更新…' : installed ? '一键更新' : '选择目录并安装';
  $('setup-update-pob').title = installed ? '自动更新工具并补齐或更新 PoB2 引擎' : '选择 pob4agents2 和 PoB2 引擎的安装位置';
}

async function pollPobUpdate() {
  if (pobUpdatePolling) return;
  pobUpdatePolling = true;
  setPobUpdateBusy(true);
  let completed = false;
  try {
    let job;
    do {
      ({ job } = await api('/api/pob/update'));
      if (!job) break;
      renderUpdateProgress('pob', job);
      if (job.status === 'running') await new Promise(resolve => setTimeout(resolve, 1000));
    } while (job.status === 'running');
    if (job?.status === 'done') {
      completed = true;
      await Promise.all([reloadActiveBuildsAfterUpdate(), loadSetupOverview(), loadTradeDataStatus()]);
      notice('');
      setSetupFeedback(job.message);
    } else if (job?.status === 'error') {
      if (readUnifiedUpdateQueue()) writeUnifiedUpdateQueue(null);
      await loadSetupOverview();
      setSetupFeedback(job.message);
    }
  } catch (error) {
    if (readUnifiedUpdateQueue()) writeUnifiedUpdateQueue(null);
    renderUpdateProgress('pob', { status: 'error', message: `${error.message}，可重新检测并继续查看更新进度。` });
  } finally {
    pobUpdatePolling = false;
    setPobUpdateBusy(false);
    await loadPobVersions();
    if (completed) {
      const queue = readUnifiedUpdateQueue();
      if (queue?.current === 'pob') {
        queue.current = null;
        writeUnifiedUpdateQueue(queue);
      }
      if (queue) setTimeout(continueUnifiedUpdateQueue, 0);
    }
  }
}

async function updatePob({ startOnly = false } = {}) {
  if (pobUpdatePolling || pobUpdateStarting || setupBusy) return;
  pobUpdateStarting = true;
  setPobUpdateBusy(true);
  try {
    const cached = await api('/api/pob/update');
    let job = cached.job;
    if (job?.status !== 'running') {
      const setup = setupData ?? await loadSetupOverview();
      if (!setup) {
        if (readUnifiedUpdateQueue()?.current === 'pob') writeUnifiedUpdateQueue(null);
        return;
      }
      let installParent;
      if (!setup.pob?.installed) {
        setSetupFeedback('请选择 pob4agents2 与 PoB2 引擎的安装位置。');
        const picked = await api('/api/setup/pick-folder', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ initialDir: setup.pob?.installDir, install: true }),
        });
        if (picked.cancelled || !picked.path) {
          if (readUnifiedUpdateQueue()?.current === 'pob') writeUnifiedUpdateQueue(null);
          setSetupFeedback('已取消 PoB2 安装。');
          return;
        }
        installParent = picked.path;
      }
      ({ job } = await api('/api/pob/update', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ installParent }),
      }));
    }
    renderUpdateProgress('pob', job);
    if (startOnly) void pollPobUpdate();
    else await pollPobUpdate();
  } catch (error) {
    if (readUnifiedUpdateQueue()) writeUnifiedUpdateQueue(null);
    setSetupFeedback(error.message);
  } finally {
    pobUpdateStarting = false;
    setPobUpdateBusy(pobUpdatePolling);
  }
}

function renderPobVersions(versions) {
  const labels = { clear: '已最新', outdated: '可更新', newer: '本机版本较新', unknown: '未获取远端版本' };
  $('setup-pob-versions').replaceChildren(...[['tool', 'pob4agents2'], ['engine', 'PoB2 引擎']].map(([key, label]) => {
    const item = versions[key] || {};
    const state = !item.localVersion && item.remoteVersion ? '待安装' : labels[item.state] || labels.unknown;
    const target = key === 'engine' ? '正式版' : '远端';
    return kvRow(`${label} 版本检测`, `本机 ${item.localVersion || '未检测到'} · ${target} ${item.remoteVersion || '未获取'} · ${state}`);
  }));
}

async function loadPobVersions() {
  if (pobVersionsChecking || pobUpdatePolling) return;
  pobVersionsChecking = true;
  const button = $('setup-check-pob');
  button.disabled = true;
  button.textContent = '正在检测…';
  try {
    const { job } = await api('/api/pob/update');
    if (job) renderUpdateProgress('pob', job);
    if (job?.status === 'running') {
      pollPobUpdate();
      return;
    }
    latestPobUpdateCheck = await api('/api/pob/versions?remote=1');
    renderPobVersions(latestPobUpdateCheck);
    updateNavigationBadge();
  } catch (error) {
    $('setup-pob-versions').replaceChildren(kvRow('版本检测', error.message));
  } finally {
    pobVersionsChecking = false;
    button.disabled = pobUpdatePolling;
    button.textContent = '检测工具与引擎新版';
  }
}

async function loadTradeDataStatus(remote = false) {
  if (tradeDataCheckingRemote) return;
  const seq = ++tradeDataCheckSeq;
  const btn = $('trade-data-check');
  if (remote) {
    tradeDataCheckingRemote = true;
    btn.disabled = true;
  }
  const time = value => value ? new Date(value).toLocaleString() : '—';
  try {
    const result = await api(`/api/trade/data/status${remote ? '?remote=1' : ''}`);
    if (seq !== tradeDataCheckSeq) return;
    const { pob2, engine, poe2db, market, links, release } = result;
    const sampleDiffs = poe2db?.samples?.filter(sample => sample.state === 'different').length || 0;
    const sampleCount = poe2db?.samples?.filter(sample => sample.state !== 'unavailable').length || 0;
    const marketDiff = market?.remote;
    const retainedNote = poe2db?.retainedClasses?.length ? ` · ${poe2db.retainedClasses.join('、')} 沿用旧词池` : '';
    const marketCheck = marketDiff ? ` · 上游新增 ${marketDiff.added}、移除 ${marketDiff.removed}、变更 ${marketDiff.changed}` : ' · 上游暂未取到';
    const pobDetails = [pob2.engine?.localVersion ? `引擎 ${pob2.engine.localVersion}` : null,
      engine ? `${time(engine.updatedAt)} · ${engine.usedByLinks ? '与关联表一致' : '本机引擎可用于重建'}` : null].filter(Boolean);
    if (remote) renderPobVersions(pob2);
    $('trade-data-status').replaceChildren(
      kvRow('PoB2', pobDetails.join(' · ') || '未检测到本机引擎'),
      kvRow('编年史', poe2db ? `${poe2db.patch || '版本未知'} · ${time(poe2db.updatedAt)}${retainedNote}${remote ? ` · 上游 ${poe2db.upstreamPatch || '未知'}${sampleCount ? ` · 抽查 ${sampleCount} 类，${sampleDiffs} 类有变化` : ''}` : ''}` : '未加载词池'),
      kvRow('官方市集词条', market ? `${market.version || '版本未知'} · ${market.count} 条 · ${time(market.updatedAt)} · ${market.source || '来源未知'}${remote ? marketCheck : ''}` : '未加载'),
      kvRow('已核验关联', links ? `${links.coverage.linked} / ${links.coverage.total} 条 · ${links.compatible ? '已生效' : '需重建'} · ${time(links.createdAt)}` : '尚未生成'),
      ...(release ? [kvRow('远端词库包', release.message)] : []),
    );
  } catch (error) {
    if (seq === tradeDataCheckSeq) $('trade-data-status').replaceChildren(kvRow('版本检查', error.message));
  } finally {
    if (remote) tradeDataCheckingRemote = false;
    if (seq === tradeDataCheckSeq) btn.disabled = false;
  }
}

async function waitForBackendReload(targetVersion) {
  const prevStamp = lastServerStamp;
  const prevVersion = lastAppVersion;
  const startedAt = Date.now();
  while (Date.now() - startedAt < 25_000) {
    await new Promise(r => setTimeout(r, 450));
    try {
      const res = await fetch('/api/status', { cache: 'no-store' });
      if (!res.ok) continue;
      const st = await res.json();
      if (st?.service === 'pob2-guide' && (
        (prevStamp && st.serverStamp && st.serverStamp !== prevStamp)
        || (targetVersion && st.appVersion && st.appVersion === targetVersion && st.appVersion !== prevVersion)
        || (Date.now() - startedAt > 2500 && st.runningOverlay)
      )) {
        renderUpdateProgress('app', {
          status: 'done',
          percent: 100,
          message: `新版本 v${st.appVersion || targetVersion || ''} 已启动，正在自动刷新页面…`,
        });
        setSetupFeedback(`程序本体已自动切换至 v${st.appVersion || targetVersion || ''}，正在刷新界面…`);
        setTimeout(() => location.reload(), 550);
        return;
      }
    } catch {
      // Server is restarting; keep polling until it returns
    }
  }
  renderUpdateProgress('app', {
    status: 'error',
    percent: 100,
    message: '自动重连超时，请手动刷新页面或从托盘重新打开查看器。',
  });
}

async function pollUpdateJob(target) {
  try {
    const { job } = await api('/api/updates/progress?target=' + encodeURIComponent(target));
    if (!job || !updatePollTimers.has(target)) return;
    renderUpdateProgress(target, job);

    if (target === 'l10n' && activePage === 'build') {
      notice(`汉化词库更新进度 ${job.percent ?? 0}%：${job.message || ''}`);
    }

    if (job.status === 'reloading') {
      clearInterval(updatePollTimers.get(target));
      updatePollTimers.delete(target);
      if (target === 'app') {
        const queue = readUnifiedUpdateQueue();
        if (queue?.current === 'app') {
          queue.awaitingAppRestart = true;
          writeUnifiedUpdateQueue(queue);
        }
      }
      await waitForBackendReload(job.result?.version);
      return;
    }

    if (job.status === 'done') {
      clearInterval(updatePollTimers.get(target));
      updatePollTimers.delete(target);
      const btn = $(`upd-btn-${target}`);
      if (btn) { btn.disabled = false; btn.textContent = '再次更新'; }
      if (target === 'l10n') {
        setTradeUpdateButtons(false);
        tradeModal.invalidateMeta();
        await Promise.all([loadTradeDataStatus(), tradeWishlist.load()]);
      }
      await reloadActiveBuildsAfterUpdate();
      await checkRemoteUpdatesUI({ silent: true });
      const doneText = job.message || '更新完成并已自动加载新版本。';
      setSetupFeedback(doneText);
      if (activePage === 'build') notice(doneText);
      const queue = readUnifiedUpdateQueue();
      if (queue?.current === target) {
        queue.current = null;
        writeUnifiedUpdateQueue(queue);
      }
      if (queue) await continueUnifiedUpdateQueue();
      return;
    }

    if (job.status === 'error') {
      clearInterval(updatePollTimers.get(target));
      updatePollTimers.delete(target);
      const btn = $(`upd-btn-${target}`);
      if (btn) { btn.disabled = false; btn.textContent = '重试更新'; }
      if (target === 'l10n') setTradeUpdateButtons(false);
      if (readUnifiedUpdateQueue()) writeUnifiedUpdateQueue(null);
      setSetupFeedback(job.error || '更新失败。');
      if (activePage === 'build') notice(job.error || '更新失败。');
    }
  } catch {
    // Transient network error while server restarts
  }
}

async function startPackageUpdate(target, mode = 'release', { unified = false } = {}) {
  if (updatePollTimers.has(target)) return;
  const btn = $(`upd-btn-${target}`);
  if (btn) {
    btn.disabled = true;
    btn.textContent = '更新中…';
  }
  if (target === 'l10n') setTradeUpdateButtons(true);
  renderUpdateProgress(target, { status: 'running', percent: 2, message: '正在发起更新任务…' });
  try {
    const { job } = await api('/api/updates/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target, mode }),
    });
    renderUpdateProgress(target, job);
    const timer = setInterval(() => pollUpdateJob(target), 260);
    updatePollTimers.set(target, timer);
    pollUpdateJob(target);
  } catch (error) {
    if (unified && readUnifiedUpdateQueue()) writeUnifiedUpdateQueue(null);
    renderUpdateProgress(target, { status: 'error', percent: 0, message: error.message });
    if (btn) { btn.disabled = false; btn.textContent = '重试更新'; }
    if (target === 'l10n') setTradeUpdateButtons(false);
    setSetupFeedback(error.message);
    if (activePage === 'build') notice(error.message);
  }
}

function checkRemoteUpdatesUI(options = {}) {
  if (updateCheckPromise) return updateCheckPromise;
  updateCheckPromise = runRemoteUpdatesCheck(options).finally(() => {
    updateCheckPromise = null;
  });
  return updateCheckPromise;
}

async function runRemoteUpdatesCheck({ silent = false } = {}) {
  const btn = $('setup-check-updates');
  btn.disabled = true;
  btn.textContent = '检测中…';
  if (!silent) setBadge('setup-updates-badge', '正在连接 Git…', '');
  try {
    const [data, pobVersions] = await Promise.all([
      api('/api/updates/check'),
      api('/api/pob/versions?remote=1').catch(() => null),
    ]);
    latestUpdateCheck = data;
    latestPobUpdateCheck = pobVersions;
    renderPobVersions(pobVersions ?? {});
    const pkgs = data.packages ?? {};
    for (const key of ['app', 'l10n', 'assets']) {
      if (pkgs[key]) renderUpdateRow(pkgs[key]);
    }
    const list = [pkgs.app, pkgs.desktop, pkgs.l10n, pkgs.assets].filter(p => p && p.state !== 'manual');
    const hasOutdated = list.some(p => p.state === 'outdated' || p.state === 'blocked')
      || hasAvailableUpdates(null, latestPobUpdateCheck);
    const allClear = list.length > 0 && list.every(p => p.state === 'clear')
      && ['tool', 'engine'].every(key => ['clear', 'newer'].includes(pobVersions?.[key]?.state));
    if (hasOutdated) setBadge('setup-updates-badge', '发现可更新组件', 'is-warn');
    else if (allClear) setBadge('setup-updates-badge', '已是最新版本', 'is-ok');
    else setBadge('setup-updates-badge', '部分组件版本待确认', '');
    updateNavigationBadge();
    return { ...data, pob2: pobVersions };
  } catch (error) {
    setBadge('setup-updates-badge', '检测失败', 'is-err');
    if (!silent) setSetupFeedback(error.message);
    return null;
  } finally {
    btn.disabled = false;
    btn.textContent = '检查 Git 版本';
  }
}

function updateNavigationBadge() {
  const hasUpdate = hasAvailableUpdates(latestUpdateCheck, latestPobUpdateCheck);
  const badge = $('nav-update-badge');
  const button = $('nav-updates');
  badge.hidden = !hasUpdate;
  button.setAttribute('aria-label', hasUpdate ? '版本更新，有可用更新' : '版本更新');
  button.title = hasUpdate ? '版本更新：检测到可用更新' : '版本更新';
}

function readUnifiedUpdateQueue() {
  try {
    const queue = JSON.parse(localStorage.getItem(UNIFIED_UPDATE_QUEUE_KEY) || 'null');
    return queue && Array.isArray(queue.remaining) ? queue : null;
  } catch {
    return null;
  }
}

function writeUnifiedUpdateQueue(queue) {
  if (!queue) localStorage.removeItem(UNIFIED_UPDATE_QUEUE_KEY);
  else localStorage.setItem(UNIFIED_UPDATE_QUEUE_KEY, JSON.stringify(queue));
  const button = $('unified-update-start');
  if (button) {
    button.disabled = Boolean(queue) || unifiedUpdateStarting;
    button.textContent = queue ? '正在按顺序更新…' : '一键更新所选组件';
  }
}

function compareVersion(left, right) {
  const a = String(left ?? '').split('.').map(part => Number.parseInt(part, 10) || 0);
  const b = String(right ?? '').split('.').map(part => Number.parseInt(part, 10) || 0);
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    if ((a[index] || 0) !== (b[index] || 0)) return (a[index] || 0) - (b[index] || 0);
  }
  return 0;
}

// Older app releases persisted only "app". Insert the desktop step once the
// signed web update is running, before any pending data or engine downloads.
function queueDesktopAfterApp(queue, status) {
  if (status?.desktop?.mode !== 'installed' || !status.desktop.version
    || compareVersion(status.appVersion, status.desktop.version) <= 0) return;
  queue.appVersion = status.appVersion;
  if (!queue.remaining.includes('desktop')) queue.remaining.unshift('desktop');
}

async function updateDesktopInQueue(queue, resume = false) {
  const btn = $('upd-btn-app');
  btn.disabled = true;
  btn.textContent = '正在更新桌面程序…';
  const deadline = Date.now() + 8 * 60_000;
  let lastSeen = Date.now();
  try {
    if (!resume) {
      const { job } = await api('/api/updates/start', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'desktop' }),
      });
      renderUpdateProgress('desktop', job);
    }
    while (Date.now() < deadline) {
      let state;
      try {
        const response = await fetch('/api/updates/progress?target=desktop', {
          cache: 'no-store', signal: AbortSignal.timeout(4000),
        });
        if (response.ok) state = await response.json();
      } catch { /* NSIS is restarting the tray and its local service. */ }
      if (state) {
        lastSeen = Date.now();
        if (state.job?.status === 'error') throw new Error(state.job.error || state.job.message);
        if (state.job) renderUpdateProgress('desktop', state.job);
        else {
          if (state.desktop?.mode !== 'installed' || !state.desktop.version || !state.appVersion
            || compareVersion(state.desktop.version, queue.appVersion) < 0 || compareVersion(state.appVersion, queue.appVersion) < 0) {
            throw new Error('重启后桌面程序或本体未达到目标版本，请重新检查更新。');
          }
          if (!state.nativeCapture) throw new Error('桌面程序已更新，装备自动读取尚未接通，请从托盘重启服务。');
          queue.current = null;
          queue.desktopVersion = state.desktop.version;
          writeUnifiedUpdateQueue(queue);
          location.reload();
          return;
        }
      } else if (Date.now() - lastSeen > 120_000) break;
      await new Promise(resolve => setTimeout(resolve, 750));
    }
    throw new Error('等待桌面程序重启超时，请检查安装窗口，或从托盘重新打开查看器。');
  } catch (error) {
    writeUnifiedUpdateQueue(null);
    btn.disabled = false;
    btn.textContent = '重试桌面更新';
    $('unified-update-start').disabled = false;
    renderUpdateProgress('desktop', { status: 'error', message: error.message });
    setSetupFeedback(error.message);
  }
}

async function continueUnifiedUpdateQueue() {
  if (unifiedUpdateStarting) return;
  const queue = readUnifiedUpdateQueue();
  if (!queue) return;
  if (queue.current) return;
  if (!queue.remaining.length) {
    writeUnifiedUpdateQueue(null);
    const deferred = queue.deferred?.length ? ` 未更新：${queue.deferred.join(' ')}` : '';
    const desktop = queue.desktopVersion ? `桌面程序 v${queue.desktopVersion} 已重启，装备自动读取已接通。` : '';
    setSetupFeedback(`所选组件已完成更新。${desktop}${deferred}`);
    await Promise.all([loadSetupOverview({ clearFeedback: false }), loadPobVersions(), loadTradeDataStatus(), checkRemoteUpdatesUI({ silent: true })]);
    return;
  }

  const target = queue.remaining.shift();
  queue.current = target;
  queue.awaitingAppRestart = false;
  writeUnifiedUpdateQueue(queue);
  unifiedUpdateStarting = true;
  $('unified-update-start').disabled = true;
  setSetupFeedback(`正在按依赖顺序更新 ${({ app: '程序本体', desktop: 'Windows 桌面程序，安装后托盘将自动重启', l10n: '汉化词库', assets: '静态资源', pob: 'pob4agents2 与 PoB2' })[target]}…`);
  try {
    if (target === 'desktop') await updateDesktopInQueue(queue);
    else if (target === 'pob') await updatePob({ startOnly: true });
    else await startPackageUpdate(target, 'release', { unified: true });
  } finally {
    unifiedUpdateStarting = false;
    const activeQueue = readUnifiedUpdateQueue();
    if (activeQueue) $('unified-update-start').disabled = true;
    else $('unified-update-start').disabled = false;
  }
}

async function startUnifiedUpdate({ appOnly = false } = {}) {
  if (unifiedUpdateStarting || readUnifiedUpdateQueue()) return;
  if (updatePollTimers.size || pobUpdatePolling || pobUpdateStarting || setupBusy) {
    setSetupFeedback('请等待当前更新任务完成，再启动统一更新。');
    return;
  }
  unifiedUpdateStarting = true;
  const button = $('unified-update-start');
  button.disabled = true;
  button.textContent = '正在检测所选组件…';
  try {
    const checked = await checkRemoteUpdatesUI({ silent: true });
    if (!checked) throw new Error('无法获取远端更新清单，请检查网络后重试。');
    const selected = target => appOnly ? target === 'app' : $(`update-select-${target}`).checked;
    const packages = checked.packages ?? {};
    const app = packages.app;
    const appSelected = selected('app');
    const appNeedsUpdate = app?.state === 'outdated';
    const hasSelectedData = ['l10n', 'assets'].some(selected);
    const shouldQueueApp = appNeedsUpdate && (appSelected || hasSelectedData);
    const queue = [];
    const blocked = [];

    if (shouldQueueApp) queue.push('app');
    else if (appSelected && packages.desktop?.canAutoUpdate) queue.push('desktop');
    else if (appOnly && app?.canAutoUpdate) queue.push('app');
    for (const target of ['l10n', 'assets']) {
      if (!selected(target)) continue;
      const pkg = packages[target];
      if (pkg?.state === 'outdated') queue.push(target);
      else if (pkg?.state === 'blocked') {
        if (shouldQueueApp && app?.remoteVersion && pkg.requiresAppVersion
          && compareVersion(app.remoteVersion, pkg.requiresAppVersion) >= 0) queue.push(target);
        else blocked.push(pkg.message || `${pkg.label}需要先更新程序本体。`);
      }
    }

    if (selected('pob')) {
      const localPob = (setupData ?? await loadSetupOverview())?.pob ?? {};
      if (!localPob.installed && localPob.offlineInstall) queue.push('pob');
      else {
        const pobVersions = checked.pob2;
        if (hasPobUpdate(pobVersions)) queue.push('pob');
        else if (!pobVersions?.engine?.remoteVersion || !pobVersions?.tool?.remoteVersion) {
          blocked.push('工具或引擎的正式版本暂未确认，请稍后重新检测。');
        }
      }
    }

    if (!queue.length) {
      writeUnifiedUpdateQueue(null);
      setSetupFeedback(blocked.length ? blocked.join(' ') : '所选组件均已是最新版本。');
      return;
    }
    writeUnifiedUpdateQueue({ remaining: queue, deferred: blocked, current: null, awaitingAppRestart: false,
      appVersion: app?.remoteVersion || null, appCommit: app?.remoteCommit || null, startedAt: new Date().toISOString() });
  } catch (error) {
    writeUnifiedUpdateQueue(null);
    setSetupFeedback(error.message);
  } finally {
    unifiedUpdateStarting = false;
    const queue = readUnifiedUpdateQueue();
    button.disabled = Boolean(queue);
    button.textContent = queue ? '正在按顺序更新…' : '一键更新所选组件';
  }
  await continueUnifiedUpdateQueue();
}

async function resumeUnifiedUpdateQueue() {
  let queue = readUnifiedUpdateQueue();
  if (!queue) return;
  if (queue.current === 'app') {
    const overview = await loadSetupOverview({ clearFeedback: false });
    const localApp = overview?.packages?.app;
    const comparison = compareVersion(localApp?.version, queue.appVersion);
    const reachedTarget = queue.appVersion && (comparison > 0
      || (comparison === 0 && (!queue.appCommit || localApp?.commit === queue.appCommit)));
    if (reachedTarget) {
      queue.current = null;
      queue.awaitingAppRestart = false;
      queueDesktopAfterApp(queue, overview.status);
      writeUnifiedUpdateQueue(queue);
      setSetupFeedback('程序本体已更新，继续安装其余所选组件…');
    } else if (queue.awaitingAppRestart) {
      writeUnifiedUpdateQueue(null);
      setSetupFeedback('本体重启后仍未达到目标版本，其余组件暂未更新。请重新检查版本后重试。');
      return;
    } else {
      await startPackageUpdate('app', 'release', { unified: true });
      return;
    }
  } else if (queue.current === 'desktop') {
    await updateDesktopInQueue(queue, true);
    return;
  } else if (queue.current) {
    if (queue.current === 'pob') await updatePob({ startOnly: true });
    else await startPackageUpdate(queue.current, 'release', { unified: true });
    return;
  }
  await continueUnifiedUpdateQueue();
}

function showPage(page) {
  if (page === 'crafting' && !craftingEnabled) return;
  if (page === activePage) return;
  activePage = page;
  const isBuild = page === 'build';
  if (!isBuild && upgradePlannerOpen) upgradePlanner.close();
  hideTooltip();
  for (const button of $('app-nav').querySelectorAll('[data-page]')) {
    if (button.dataset.page === page) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  $('open-import').hidden = !isBuild;
  $('setup-page').hidden = !['setup', 'updates'].includes(page);
  $('encyclopedia-page').hidden = page !== 'encyclopedia';
  encyclopedia.setVisible(page === 'encyclopedia');
  $('game-items-page').hidden = page !== 'game-items';
  gameItemHistory.setVisible(page === 'game-items');
  $('crafting-page').hidden = page !== 'crafting';
  craftPlanner?.setVisible(page === 'crafting');
  const overviewEl = document.querySelector('.overview');
  overviewEl.hidden = !isBuild || upgradePlannerOpen;
  $('empty').hidden = !isBuild || Boolean(build) || upgradePlannerOpen;
  $('viewer').hidden = !isBuild || !build || upgradePlannerOpen;
  window.scrollTo(0, 0);
  if (isBuild) {
    if (!overviewEl.hidden) triggerEntrance(overviewEl, 'is-page-entering');
    triggerEntrance(build ? $('viewer') : $('empty'), 'is-page-entering');
    return;
  }
  if (page === 'encyclopedia') {
    triggerEntrance($('encyclopedia-page'), 'is-page-entering');
    return;
  }
  if (page === 'game-items') {
    triggerEntrance($('game-items-page'), 'is-page-entering');
    return;
  }
  if (page === 'crafting') {
    triggerEntrance($('crafting-page'), 'is-page-entering');
    return;
  }

  $('setup-heading').textContent = page === 'updates' ? '版本更新' : '环境配置';
  for (const section of $('setup-page').querySelectorAll('[data-show-on-page]')) {
    section.hidden = section.dataset.showOnPage !== page;
  }
  triggerEntrance($('setup-page'), 'is-page-entering');
  loadSetupOverview({ clearFeedback: false });
  if (page === 'updates') {
    loadTradeDataStatus();
    if (!$('setup-check-updates').disabled) checkRemoteUpdatesUI({ silent: true });
  } else {
    loadPobVersions();
    loadCredits({ refresh: false });
  }
}

async function loadCredits({ refresh = false } = {}) {
  const body = $('setup-credits-body');
  const badge = $('setup-credits-badge');
  const btn = $('setup-credits-refresh');
  if (!body) return;
  if (btn) btn.disabled = true;
  if (refresh && badge) {
    badge.textContent = '同步中';
    badge.className = 'setup-badge';
  }
  try {
    const data = await api(refresh ? '/api/credits?refresh=1' : '/api/credits');
    renderCreditsCard(body, data, { badgeEl: badge });
  } catch (error) {
    if (badge) {
      badge.textContent = '加载失败';
      badge.className = 'setup-badge is-err';
      badge.title = error?.message || '';
    }
    if (!body.childNodes.length) {
      body.replaceChildren(make('div', 'credits-empty-hint', `暂时无法读取致谢名单：${error?.message || '未知错误'}`));
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

function renderPobInstallations(pob) {
  const ready = Boolean(pob.installed && pob.engine);
  const options = ready ? [] : pob.detectedTools ?? [];
  const standalone = pob.standalone ?? [];
  const rows = options.map(tool => {
    const row = kvRow(tool.paired ? '已发现工具和配套引擎' : '已发现 pob4agents2 工具', tool.dir);
    const apply = make('button', 'button primary', '使用此安装');
    apply.type = 'button';
    apply.addEventListener('click', () => savePobDirectory(tool.dir));
    row.append(apply);
    return row;
  });
  for (const item of standalone) rows.push(kvRow('独立版 PoB2 · v' + item.version, item.dir));
  $('setup-pob-found').replaceChildren(...rows);
  if (options.length) {
    setBadge('setup-pob-badge', '发现已有安装', 'is-warn');
    $('setup-summary').textContent = '找到本机已有的 pob4agents2。核对目录后点击「使用此安装」，即可检查并接入现有引擎。';
  } else if (!pob.installed && standalone.length) {
    setBadge('setup-pob-badge', '已找到独立版 PoB2', 'is-warn');
    $('setup-summary').textContent = '独立版 PoB2 可继续使用。请点击「选择目录并安装」补齐计算所需的 pob4agents2 和配套引擎，原安装与配装文件会保留。';
  }
}

function renderSetupOverview(data) {
  setupData = data;
  const pob = data.pob ?? {};
  setPobUpdateBusy(pobUpdatePolling || pobUpdateStarting);
  const pkgs = data.packages ?? {};
  const ready = Boolean(pob.installed && pob.engine);

  if (data.status?.serverStamp) lastServerStamp = data.status.serverStamp;
  if (data.status?.appVersion) lastAppVersion = data.status.appVersion;

  $('setup-summary').textContent = ready
    ? '本地引擎已就绪，可在此更改 pob4agents2 安装目录。'
    : (pob.installed
      ? '已找到 pob4agents2，可使用下方的安装按钮补齐 PoB2 引擎。'
      : pob.offlineInstall
        ? '点击「选择目录并安装」，将全量包内置的工具与 PoB2 引擎安装到所选位置。'
        : '点击「选择目录并安装」，下载工具与 PoB2 引擎到所选位置，也可选择已有安装。');

  if (ready) setBadge('setup-pob-badge', '引擎已就绪', 'is-ok');
  else if (pob.installed) setBadge('setup-pob-badge', '引擎待初始化', 'is-warn');
  else setBadge('setup-pob-badge', '未找到目录', 'is-err');

  renderPobInstallations(pob);
  $('setup-pob-kv').replaceChildren(
    kvRow('pob4agents2 工具版本', pob.toolVersion || pob.version || '未检测到'),
    kvRow('PoB2 计算引擎版本', pob.engineVersion || '未检测到'),
    kvRow('检测方式', pob.configuredDir ? '手动指定目录（与托盘同步）' : '自动探测'),
    kvRow('可执行文件', pob.exe || '未找到 pob2.exe'),
    kvRow('运行数据目录', pob.runtimeDir || '—'),
    ...(!pob.installed && pob.offlineInstall ? [kvRow('安装来源', '全量安装包内置文件')] : []),
  );
  if (document.activeElement !== $('setup-pob-input')) {
    $('setup-pob-input').value = pob.configuredDir || '';
  }
  const hasBootstrap = Boolean(pob.bootstrapCommand);
  $('setup-bootstrap-box').hidden = !hasBootstrap;
  if (hasBootstrap) $('setup-bootstrap-cmd').textContent = pob.bootstrapCommand;
  if (pob.guideUrl) $('setup-guide-link').href = pob.guideUrl;

  if (!latestUpdateCheck) {
    if (pkgs.app) $('upd-ver-app').textContent = `当前版本：v${pkgs.app.version} · Git 版本：检测中…`;
    if (pkgs.l10n) $('upd-ver-l10n').textContent = `当前版本：v${pkgs.l10n.version}（${pkgs.l10n.slugCount} 类） · Git 版本：检测中…`;
    if (pkgs.assets) $('upd-ver-assets').textContent = `当前版本：v${pkgs.assets.version}（${pkgs.assets.artCount} 条图标） · Git 版本：检测中…`;
  }
  if (data.updateJobs) {
    for (const [target, job] of Object.entries(data.updateJobs)) {
      if (job) renderUpdateProgress(target, job);
    }
  }

  $('setup-env-kv').replaceChildren(
    kvRow('运行模式', data.hostMode === 'desktop' ? 'Windows 桌面托盘壳' : '独立本地服务'),
    ...(data.status?.desktop ? [kvRow('桌面程序版本', data.status.desktop.version || '未确认'),
      kvRow('游戏装备自动读取', data.status.nativeCapture ? '已接通' : '未接通')] : []),
    kvRow('服务地址', data.origin || location.origin),
    kvRow('网络代理（自动接管）', data.proxy ? `${data.proxy}（已启用）` : '直连（未检测到系统代理）'),
    kvRow('本地数据目录', data.dataDir || '—'),
    kvRow('配装库已保存角色', `${data.history?.count ?? 0} 份`),
  );

  const adapters = Array.isArray(data.agents) ? data.agents : [];
  $('setup-agent-list').replaceChildren(...adapters.map(agent => {
    const card = make('div', 'setup-agent-item');
    const top = make('div', 'setup-agent-top');
    const badge = make('span', 'setup-badge ' + (agent.directDispatchReady ? 'is-ok' : 'is-warn'),
      agent.directDispatchReady ? '可直连' : '工区兜底');
    top.append(make('strong', '', agent.displayName), badge);
    const meta = make('div', 'setup-agent-meta',
      `当前通道：${agent.recommendedTransport} · 支持：${(agent.transports ?? []).join(' / ')}`);
    card.append(top, meta);
    if (agent.envKeys?.length) {
      card.append(make('div', 'setup-agent-env', `直连配置项：${agent.envKeys.join(', ')}`));
    }
    return card;
  }));
}

async function loadSetupOverview({ clearFeedback = true, rescan = false } = {}) {
  if (clearFeedback) setSetupFeedback('');
  try {
    const data = await api(rescan ? '/api/setup?refresh=1' : '/api/setup');
    renderSetupOverview(data);
    if (data.status) {
      referenceSlot = data.status.reference?.id;
      lastEngineSlots = data.status.slots ?? [];
      if (data.status.history) historyState = data.status.history;
      renderConnectionStatus(data.status);
      syncHistoryControls();
    }
    return data;
  } catch (error) {
    setSetupFeedback(error.message);
    return null;
  }
}

async function savePobDirectory(dirValue) {
  if (setupBusy) return;
  setupBusy = true;
  setSetupFeedback(dirValue ? '正在校验并应用 pob4agents2 目录…' : '正在恢复自动查找…');
  for (const id of ['setup-pick-dir', 'setup-save-dir', 'setup-reset-dir']) $(id).disabled = true;
  try {
    const data = await api('/api/setup/pob-dir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir: dirValue }),
    });
    renderSetupOverview(data);
    const st = data.status;
    if (st) {
      referenceSlot = st.reference?.id;
      lastEngineSlots = st.slots ?? [];
      if (st.history) historyState = st.history;
      renderConnectionStatus(st);
      syncHistoryControls();
    }
    if (data.pob?.installed && data.pob?.engine) {
      setSetupFeedback(`已生效！检测到 PoB2 ${data.pob.version || ''}，正在准备配装数据…`);
      notice('');
      if (!build) {
        const activeSlot = st?.slots?.find(s => s.id === 'guide') ?? st?.slots?.[0];
        if (activeSlot) {
          await fetchBuild(activeSlot.id);
        } else if (st?.history?.entries?.length) {
          const resumeId = st.history.activeCurrentId && st.history.entries.some(e => e.id === st.history.activeCurrentId)
            ? st.history.activeCurrentId
            : st.history.entries[0].id;
          await loadHistoryBuild(resumeId, 'current');
        }
      }
      setSetupFeedback(`配置已保存并与桌面托盘同步（${data.pob.exe}）。点击左侧「角色配装」即可开始使用。`);
    } else if (data.pob?.installed) {
      setSetupFeedback('目录已保存，点击「一键更新」即可自动补齐 PoB2 引擎。');
    } else {
      setSetupFeedback('已恢复自动查找。可以选择目录安装，或应用已有的目录。');
    }
  } catch (error) {
    setSetupFeedback(error.message);
  } finally {
    setupBusy = false;
    for (const id of ['setup-pick-dir', 'setup-save-dir', 'setup-reset-dir']) $(id).disabled = false;
  }
}

const navRail = $('nav-rail');
const navToggle = $('nav-toggle');
const navBackdrop = $('nav-backdrop');
let hasSelectedPage = false;

function isNavOverlay() {
  return navBackdrop.getClientRects().length > 0;
}

function setNavOpen(open) {
  document.body.classList.toggle('nav-expanded', open);
  if (open) {
    if (isNavOverlay()) tradeWishlist?.setOpen(false);
    hideTooltip();
  }
  navToggle.setAttribute('aria-expanded', String(open));
  const label = open ? '收起菜单' : '展开菜单';
  navToggle.setAttribute('aria-label', label);
  navToggle.title = label;
}

navToggle.addEventListener('click', () => setNavOpen(!document.body.classList.contains('nav-expanded')));
navBackdrop.addEventListener('click', () => {
  setNavOpen(false);
  navToggle.focus();
});
document.addEventListener('focusin', event => {
  if (isNavOverlay() && !navRail.contains(event.target)) setNavOpen(false);
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || !isNavOverlay()) return;
  event.preventDefault();
  setNavOpen(false);
  navToggle.focus();
});
function selectPage(page) {
  hasSelectedPage = true;
  if (isNavOverlay()) setNavOpen(false);
  showPage(page);
}

for (const button of $('app-nav').querySelectorAll('[data-page]')) {
  button.addEventListener('click', () => selectPage(button.dataset.page));
}
$('connection').addEventListener('click', () => selectPage('setup'));
$('open-history').addEventListener('click', () => {
  selectPage('build');
  openHistoryDialog();
});
$('empty-planner')?.addEventListener('click', () => openUpgradePlanner({ mode: 'manual' }));
$('open-upgrade-planner')?.addEventListener('click', () => {
  if (upgradePlannerOpen) upgradePlanner.close();
  else openUpgradePlanner({ mode: build ? 'build' : 'manual', entry: 'toolbar' });
});
$('setup-refresh').addEventListener('click', async () => {
  setSetupFeedback('正在重新检测本机环境…');
  const [overview] = await Promise.all([loadSetupOverview({ clearFeedback: false, rescan: true }), loadPobVersions(), loadCredits({ refresh: true })]);
  if (overview) setSetupFeedback('检测完成。');
});
$('setup-credits-refresh')?.addEventListener('click', () => loadCredits({ refresh: true }));
$('setup-check-updates').addEventListener('click', () => checkRemoteUpdatesUI({ silent: false }));
$('unified-update-start').addEventListener('click', () => startUnifiedUpdate());
$('setup-check-pob').addEventListener('click', () => loadPobVersions());
$('setup-update-pob').addEventListener('click', () => updatePob());
$('trade-data-check').addEventListener('click', () => loadTradeDataStatus(true));
$('trade-data-rebuild').addEventListener('click', () => startPackageUpdate('l10n', 'local'));
$('trade-data-sync').addEventListener('click', () => startPackageUpdate('l10n', 'upstream'));
for (const target of ['app', 'l10n', 'assets']) {
  $(`upd-btn-${target}`).addEventListener('click', () => target === 'app' ? startUnifiedUpdate({ appOnly: true }) : startPackageUpdate(target));
}
$('setup-pick-dir').addEventListener('click', async () => {
  if (setupBusy) return;
  setupBusy = true;
  $('setup-pick-dir').disabled = true;
  setSetupFeedback('正在打开系统目录选择窗口…');
  try {
    const picked = await api('/api/setup/pick-folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initialDir: $('setup-pob-input').value.trim() }),
    });
    setupBusy = false;
    $('setup-pick-dir').disabled = false;
    if (picked.cancelled || !picked.path) {
      setSetupFeedback('已取消选择目录。');
      return;
    }
    $('setup-pob-input').value = picked.path;
    await savePobDirectory(picked.path);
  } catch (error) {
    setupBusy = false;
    $('setup-pick-dir').disabled = false;
    setSetupFeedback(error.message);
  }
});
$('setup-save-dir').addEventListener('click', () => savePobDirectory($('setup-pob-input').value.trim()));
$('setup-reset-dir').addEventListener('click', () => savePobDirectory(''));
$('setup-copy-bootstrap').addEventListener('click', async () => {
  const cmd = $('setup-bootstrap-cmd').textContent;
  try {
    await navigator.clipboard.writeText(cmd);
    setSetupFeedback('初始化命令已复制到剪贴板，请在 PowerShell 粘贴执行。');
  } catch {
    setSetupFeedback('无法自动复制，请手动选中上方命令复制。');
  }
});
const siteHeaderEl = $('site-header');
let headerScrolled = false;
function syncScrolledHeader() {
  if (!siteHeaderEl) return;
  const y = window.scrollY || document.documentElement.scrollTop || 0;
  const next = headerScrolled ? y > 24 : y > 64;
  if (next === headerScrolled) return;
  headerScrolled = next;
  siteHeaderEl.classList.toggle('is-scrolled', next);
}
window.addEventListener('scroll', syncScrolledHeader, { passive: true });
syncScrolledHeader();
let pendingComparison = '';
const state = await refresh();
if (state?.serverStamp) lastServerStamp = state.serverStamp;
if (state?.appVersion) lastAppVersion = state.appVersion;
{
  const startupParams = new URLSearchParams(window.location.search);
  const startupPage = startupParams.get('page');
  const startupRecordId = startupParams.get('recordId')?.trim() || '';
  if (startupPage === 'game-items' || startupRecordId) {
    hasSelectedPage = true;
    showPage('game-items');
    if (startupRecordId) gameItemHistory.focusRecord?.(startupRecordId);
    if (startupParams.get('action') === 'compare') pendingComparison = startupRecordId;
    window.history?.replaceState?.(null, '', window.location.pathname + window.location.hash);
    if (startupRecordId && startupParams.get('action') === 'trade') {
      try {
        const record = await api('/api/game-items/history/' + encodeURIComponent(startupRecordId));
        if (record.source === 'game-clipboard' && record.item?.baseName && record.item.tradeable !== false) {
          await tradeModal.openForItem(record.item, { openOfficial: true });
        }
      } catch (error) { console.warn('Unable to open captured item on Trade2', error.message); }
    }
  }
}
if (!hasSelectedPage) {
  if (readUnifiedUpdateQueue()) showPage('updates');
  else if (!state?.installed || !state?.engine) showPage('setup');
}
if (state?.installed && state?.engine) {
  const activeSlot = state?.slots.find(slot => slot.id === 'guide') ?? state?.slots.find(slot => slot.id === 'main') ?? state?.slots[0];
  if (activeSlot) {
    await fetchBuild(activeSlot.id);
  } else if (state?.history?.entries?.length) {
    const resumeId = state.history.activeCurrentId && state.history.entries.some(e => e.id === state.history.activeCurrentId)
      ? state.history.activeCurrentId
      : state.history.entries[0].id;
    await loadHistoryBuild(resumeId, 'current');
  }
}

if (pendingComparison) {
  try { compareGameItem(await api('/api/game-items/history/' + encodeURIComponent(pendingComparison))); }
  catch (error) { notice(error.message); }
}
setTimeout(refreshImportedData, 5000);
setInterval(refreshImportedData, 10 * 60_000);
setTimeout(() => checkRemoteUpdatesUI({ silent: true }), 1200);
setInterval(() => checkRemoteUpdatesUI({ silent: true }), 30 * 60_000);
resumeUnifiedUpdateQueue();
