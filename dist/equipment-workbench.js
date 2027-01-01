import { equipmentStatLabels as STAT_LABELS, activeSkills, allEquipSlots, emptyJewelSlots, gatePreference, replacementSlots, weaponSetOf } from './equipment-context.js';
import {
  cardFromEquippedItem,
  cardFromHistoryRecord,
  cardFromWishlistItem,
  changedEquippedRows,
  countPlaceholders,
  createModFromCurrencyResult,
  createModFromSearchHit,
  equipmentRollTiers,
  resolveEquipmentRoll,
  inferCategoryFromSlotOrItem,
  isCandidateCompatibleWithSlot,
  renderModLineLocalized,
  resolveAffixSlugForCard,
  validateAndSynthesizePobItem,
  validateCurrencyScopeForCard,
} from './equipment-card-model.js';
import { renderGameItemCard } from './game-item-card.js';
import {
  computeEquipmentAffixDiff,
  renderAffixDiffPanel,
  renderSimDiffPanel,
  renderSimStrip,
  summarizeSimRows,
} from './equipment-diff-panel.js';
import { diagnosticButton, numericSection, warningText } from './pob-details.js';
import { gemIconNames } from './skill-compare.js';

const MOD_BUCKETS = [
  ['implicits', '基底 / 隐式与符文', '基底 / 隱式與符文', 'Implicits & Runes', 'implicit'],
  ['prefixes', '前缀', '前綴', 'Prefixes', 'prefix'],
  ['suffixes', '后缀', '後綴', 'Suffixes', 'suffix'],
  ['others', '传奇 / 其他词缀', '傳奇 / 其他詞綴', 'Unique / Other Mods', 'other'],
];

const RARITY_OPTIONS = [
  ['RARE', '稀有', '稀有', 'Rare'],
  ['UNIQUE', '传奇', '傳奇', 'Unique'],
  ['MAGIC', '魔法', '魔法', 'Magic'],
  ['NORMAL', '普通', '普通', 'Normal'],
];

const SLOT_SHORT_LABELS = {
  'Weapon 1': '主手',
  'Weapon 2': '副手',
  Helmet: '头盔',
  'Body Armour': '胸甲',
  Amulet: '项链',
  'Ring 1': '戒 I',
  'Ring 2': '戒 II',
  'Ring 3': '戒 III',
  Belt: '腰带',
  Gloves: '手套',
  Boots: '鞋履',
};

function shortSlotLabel(slot) {
  if (slot.isJewel) return slot.socketIndex ? `珠 #${slot.socketIndex}` : '宝珠';
  const base = slot.baseSlot || slot.name.replace(/ Swap$| Set \d+$/, '');
  return SLOT_SHORT_LABELS[base] || slot.label || base;
}

function formatNum(n) {
  return Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '—';
}

function formatSigned(n) {
  return Number.isFinite(n) ? `${n > 0 ? '+' : ''}${formatNum(n)}` : '—';
}

function pickLocalText(map, lang, fallback = '') {
  return map?.[lang] || map?.tw || map?.cn || map?.en || fallback;
}

function emptyCard(category = '', rarity = 'RARE') {
  return {
    sourceKind: 'custom',
    sourceId: null,
    originalRaw: '',
    dirty: true,
    category,
    rarity,
    title: 'Custom Item',
    titleLocalized: '自定义装备',
    baseName: '',
    baseLocalized: '',
    itemLevel: null,
    quality: null,
    sockets: '',
    runes: [],
    corrupted: false,
    implicits: [],
    prefixes: [],
    suffixes: [],
    others: [],
  };
}

function buildTradeItemFromCard(card) {
  const synth = validateAndSynthesizePobItem(card);
  const properties = [];
  if (Number.isFinite(card.itemLevel)) properties.push(`Item Level: ${card.itemLevel}`);
  if (Number.isFinite(card.quality)) properties.push(`Quality: ${card.quality}`);
  if (card.sockets) properties.push(`Sockets: ${card.sockets}`);
  for (const r of card.runes ?? []) properties.push(`Rune: ${r}`);
  const mods = [];
  for (const bucket of ['implicits', 'prefixes', 'suffixes', 'others']) {
    for (const mod of card[bucket] ?? []) {
      if (!mod.enabled) continue;
      mods.push(renderModLineLocalized(mod));
    }
  }
  return {
    name: card.title || card.baseName || 'Custom Item',
    title: card.title || card.baseName || '',
    baseName: card.baseName || '',
    rarity: card.rarity || 'RARE',
    category: card.category || '',
    corrupted: Boolean(card.corrupted),
    properties,
    mods,
    raw: synth.ok ? synth.itemText : '',
  };
}

export function setupEquipmentWorkbench({
  make,
  art,
  api,
  getBuild,
  getHistoryId,
  getLang,
  onNotice,
  makeInlineCopyButton,
  makeDbLink,
  describeOnHover,
  hideTooltip,
  tooltipEl,
  onOpenTradeForCard,
}) {
  let dialog = null;
  let activeSlotName = '';
  let activeSkillKey = '';
  let currentCard = emptyCard();
  let ackGateChecked = false;
  let openedBuild = null;
  let preference = null;
  let addingJewel = false;
  const noSocket = () => t('没有已解锁的空珠宝孔。请先在配装中解锁或腾出一个孔。', '沒有已解鎖的空珠寶孔。請先在配裝中解鎖或騰出一個孔。', 'No unlocked empty jewel socket. Allocate or free one in your build first.');
  let lastResult = null;
  let simBusy = false;
  let simSeq = 0;

  let candidateTab = 'history'; // 'history' | 'wishlist'
  let rightPanelTab = 'candidates'; // 'panel' | 'affix' | 'candidates'
  let lastAffixDiff = null;
  let filterSameSlot = true;
  let historyItems = [];
  let wishlistItems = [];
  let selectedCandidateKey = '';
  let candidatesLoading = false;

  let baseSearchTimer = null;
  let baseSeq = 0;
  let affixSeq = 0;
  let affixSearchTimer = null;
  let baseResultsOpen = false;
  let affixResultsOpen = false;
  let skillMenuOpen = false;
  let activeAffixBucket = 'auto';
  let addModMode = 'affix'; // 'affix' | 'currency'
  let poolOnlyAffix = true;
  let activeCurrencySubKind = '';
  let slotOnlyCurrency = true;
  let currencyCatalogCache = null;
  let currencyCatalogPromise = null;
  const currencyDetailCache = new Map();
  const baseSlugCache = new Map();
  let currencySeq = 0;
  let selectedCurrencyId = '';

  function effectiveCardIlvl() {
    const n = Number(currentCard?.itemLevel);
    return Number.isFinite(n) && n >= 1 ? Math.min(100, Math.trunc(n)) : 82;
  }

  const refs = {};

  const lang = () => getLang?.() || 'tw';
  const t = (cn, tw, en) => {
    const l = lang();
    return l === 'en' ? en : l === 'tw' ? tw : cn;
  };

  function currentBuild() {
    return getBuild?.() || null;
  }

  function currentSlots() {
    return allEquipSlots(currentBuild());
  }

  function activeSlotObj() {
    const slots = currentSlots();
    return slots.find(s => s.name === activeSlotName) || null;
  }

  function availableSkills() {
    return activeSkills(currentBuild());
  }

  function activeSkillObj() {
    const skills = availableSkills();
    return skills.find(s => s.key === activeSkillKey) || skills.find(s => s.main) || skills.find(s => s.enabled) || null;
  }

  function markDirty() {
    currentCard.dirty = true;
    invalidateResult();
    renderValidationAndPreview();
    renderEquippedPreview();
  }

  function setRightPanelTab(tab) {
    rightPanelTab = tab;
    if (!refs.rightTabPanel) return;
    refs.rightTabPanel.classList.toggle('active', tab === 'panel');
    refs.rightTabAffix.classList.toggle('active', tab === 'affix');
    refs.rightTabCandidates.classList.toggle('active', tab === 'candidates');
    refs.simPanelWrap.hidden = tab !== 'panel';
    refs.affixDiffWrap.hidden = tab !== 'affix';
    refs.candidatesWrap.hidden = tab !== 'candidates';
  }

  function syncInlineModDiffMarkers() {
    if (!refs.modGroupsWrap) return;
    const states = lastAffixDiff?.candidateModStates;
    const isEmpty = Boolean(lastAffixDiff?.isEmptySlot);
    for (const row of refs.modGroupsWrap.querySelectorAll('.ewb-mod-row[data-mod-id]')) {
      const modId = row.dataset.modId;
      const info = states?.get(modId);
      const chip = row.querySelector('.ewb-mod-diff-chip');
      if (!info || isEmpty || info.state === 'same') {
        delete row.dataset.diffState;
        if (chip) {
          chip.hidden = true;
          chip.textContent = '';
          delete chip.dataset.diffState;
        }
        continue;
      }
      row.dataset.diffState = info.state;
      if (chip) {
        if (info.state === 'added') {
          chip.textContent = t('新增', '新增', 'New');
          chip.dataset.diffState = 'added';
          chip.hidden = false;
        } else if (info.state === 'changed') {
          const prev = info.beforeValuesText || '';
          const delta = info.deltaText || '';
          chip.textContent = [prev ? `${t('原', '原', 'was')} ${prev}` : '', delta].filter(Boolean).join(' · ') || t('变动', '變動', 'Changed');
          chip.dataset.diffState = info.direction === 'up' ? 'up' : info.direction === 'down' ? 'down' : 'changed';
          chip.hidden = false;
        }
      }
    }
  }

  function renderAffixDiff() {
    if (!refs.affixDiffWrap) return;
    const slot = activeSlotObj();
    const equipped = addingJewel ? null : slot?.equipped;
    lastAffixDiff = computeEquipmentAffixDiff(equipped, currentCard, lang());
    const simSummary = lastResult ? summarizeSimRows(lastResult.rows ?? []) : null;
    refs.affixDiffWrap.replaceChildren(renderAffixDiffPanel({
      diff: lastAffixDiff,
      make,
      lang: lang(),
      beforeTitle: t('原', '原', 'Old'),
      afterTitle: t('新', '新', 'New'),
      compact: true,
      simSummary,
      onJumpToPanel: () => setRightPanelTab('panel'),
    }));
    if (refs.rightTabAffixBadge) {
      const count = lastAffixDiff.counts.totalDiff;
      refs.rightTabAffixBadge.textContent = count > 0 ? String(count) : '';
      refs.rightTabAffixBadge.hidden = count === 0;
    }
    syncInlineModDiffMarkers();
  }

  function invalidateResult() {
    simSeq += 1;
    simBusy = false;
    lastResult = null;
    if (refs.simOutput) renderSimOutput();
  }

  function displayableSkills() {
    const all = availableSkills().filter(sk => sk.enabled || sk.main);
    const gemBacked = all.filter(sk => sk.isGemBacked || sk.main);
    const pool = gemBacked.length ? gemBacked : all;
    const seen = new Set();
    const deduped = [];
    for (const sk of pool) {
      const id = `${sk.group}:${sk.gem?.gemId || sk.gem?.nameSpec || sk.names?.en || sk.key}`;
      if (sk.main) {
        if (!seen.has(id)) {
          seen.add(id);
          deduped.push(sk);
        } else {
          const idx = deduped.findIndex(x => `${x.group}:${x.gem?.gemId || x.gem?.nameSpec || x.names?.en || x.key}` === id);
          if (idx >= 0) deduped[idx] = sk;
        }
        continue;
      }
      if (seen.has(id)) continue;
      seen.add(id);
      deduped.push(sk);
    }
    return deduped.sort((a, b) => {
      if (a.main !== b.main) return a.main ? -1 : 1;
      if (Boolean(a.fromItem) !== Boolean(b.fromItem)) return a.fromItem ? 1 : -1;
      return (a.group - b.group) || (a.index - b.index);
    });
  }

  function selectedSkillLabel() {
    const sk = activeSkillObj();
    if (!sk) return '';
    const name = sk.names?.[lang()] || sk.names?.en || sk.key;
    return `${name}${sk.level ? ` · Lv${sk.level}` : ''}${sk.main ? t('（主技能）', '（主技能）', ' (main)') : ''}`;
  }

  function setSkillMenuOpen(open) {
    skillMenuOpen = Boolean(open);
    if (refs.skillMenu) refs.skillMenu.hidden = !skillMenuOpen;
    if (refs.skillTrigger) refs.skillTrigger.setAttribute('aria-expanded', String(skillMenuOpen));
  }

  function skillDisplayName(sk) {
    if (!sk) return '';
    const l = lang();
    return sk.gem?.names?.[l] || sk.names?.[l] || sk.gem?.nameZh || sk.names?.en || sk.key;
  }

  function renderSkillPicker() {
    if (!refs.skillTrigger || !refs.skillMenu) return;
    const l = lang();
    const list = displayableSkills();
    const active = activeSkillObj() || list[0] || null;
    refs.skillTrigger.replaceChildren();
    if (active) {
      const iconSource = active.gem || { name: active.names?.en || '' };
      const fallback = active.groupLabel?.en || active.names?.en || '';
      refs.skillTrigger.append(art(gemIconNames(iconSource, fallback), 'ewb-skill-art is-sm', '技'));
      refs.skillTrigger.append(make('span', 'ewb-skill-trigger-name', skillDisplayName(active)));
      if (active.level) refs.skillTrigger.append(make('span', 'ewb-skill-pill', `Lv${active.level}`));
      if (active.main) refs.skillTrigger.append(make('span', 'ewb-skill-pill is-main', t('主', '主', 'Main')));
    } else {
      refs.skillTrigger.append(make('span', 'ewb-skill-trigger-name', t('无可用技能', '無可用技能', 'No skill')));
    }
    refs.skillTrigger.append(make('span', 'ewb-skill-caret', '▾'));
    refs.skillTrigger.disabled = !list.length;

    refs.skillMenu.replaceChildren();
    for (const sk of list) {
      const opt = make('button', 'ewb-skill-option' + (sk.key === activeSkillKey ? ' is-selected' : ''));
      opt.type = 'button';
      opt.setAttribute('role', 'option');
      opt.setAttribute('aria-selected', String(sk.key === activeSkillKey));
      opt.disabled = !sk.enabled;

      const iconSource = sk.gem || { name: sk.names?.en || '' };
      const fallback = sk.groupLabel?.en || sk.names?.en || '';
      opt.append(art(gemIconNames(iconSource, fallback), 'ewb-skill-art', '技'));

      const meta = make('div', 'ewb-skill-meta');
      const top = make('div', 'ewb-skill-top');
      top.append(make('strong', '', skillDisplayName(sk)));
      if (sk.level) top.append(make('span', 'ewb-skill-pill', `Lv${sk.level}`));
      if (sk.main) top.append(make('span', 'ewb-skill-pill is-main', t('主技能', '主技能', 'Main')));
      else if (sk.fromItem) top.append(make('span', 'ewb-skill-pill is-item', t('装备授予', '裝備授予', 'Item')));
      meta.append(top);

      const groupText = sk.groupLabel?.[l] || sk.groupLabel?.en || '';
      const showGroup = groupText && groupText !== skillDisplayName(sk);
      const sups = Array.isArray(sk.supports) ? sk.supports : [];
      if (showGroup || sups.length) {
        const sub = make('div', 'ewb-skill-sub');
        if (showGroup) sub.append(make('span', 'ewb-skill-group-name', groupText));
        if (sups.length) {
          const supRow = make('span', 'ewb-skill-sup-row');
          for (const sup of sups.slice(0, 5)) {
            const supArt = art(gemIconNames(sup), 'ewb-skill-sup-art', '辅');
            supArt.title = sup.names?.[l] || sup.nameZh || sup.nameSpec || sup.name || '';
            supRow.append(supArt);
          }
          if (sups.length > 5) supRow.append(make('span', 'ewb-skill-sup-more', `+${sups.length - 5}`));
          sub.append(supRow);
        }
        meta.append(sub);
      }

      opt.append(meta);
      opt.addEventListener('click', () => {
        if (!sk.enabled) return;
        activeSkillKey = sk.key;
        setSkillMenuOpen(false);
        invalidateResult();
        renderSkillPicker();
        renderValidationAndPreview();
      });
      refs.skillMenu.append(opt);
    }
  }

  function renderHeader() {
    const build = currentBuild();
    if (!build) return;
    const stats = build.summary?.coreStats ?? {};
    const skills = availableSkills();
    const main = skills.find(s => s.main);
    const set = weaponSetOf(build);
    refs.baseline.textContent = [
      `${t('武器组', '武器組', 'Weapon set')} ${set === 2 ? 'II' : 'I'}`,
      main?.names?.[lang()] || '',
      `DPS ${formatNum(stats.CombinedDPS)}`,
      `${t('生命', '生命', 'Life')} ${formatNum(stats.Life)}`,
      `${t('有效生命', '有效生命', 'EHP')} ${formatNum(stats.TotalEHP)}`,
    ].filter(Boolean).join(' · ');

    setSkillMenuOpen(false);
    renderSkillPicker();
  }

  function selectSlot(slot) {
    const category = slot.category || inferCategoryFromSlotOrItem(slot.name, slot.equipped);
    addingJewel = slot.isJewel && !slot.equipped;
    activeSlotName = slot.name;
    // Retain an independent candidate, never the item worn in the previous position.
    if (!isCandidateCompatibleWithSlot(currentCard.category, slot.name, slot.equipped, currentBuild())
        || currentCard.sourceKind === 'equipped' && currentCard.slotKey !== slot.name) {
      currentCard = slot.equipped ? cardFromEquippedItem(slot.equipped, slot.name, lang()) : emptyCard(category);
      selectedCandidateKey = '';
    }
    invalidateResult();
    renderSlotStrip();
    renderEquippedPreview();
    renderCandidates();
    renderEditor();
  }

  function renderSlotStrip() {
    const slots = currentSlots();
    refs.slotStrip.replaceChildren();
    const row = make('div', 'ewb-slot-row');
    for (const slot of slots) {
      const btn = make('button', 'ewb-slot-tile' + (slot.name === activeSlotName ? ' is-active' : '') + (!slot.equipped ? ' is-empty' : '') + (slot.isJewel ? ' is-jewel' : ''));
      btn.type = 'button';
      btn.dataset.slotName = slot.name;
      if (slot.equipped?.rarity) btn.dataset.rarity = slot.equipped.rarity;
      const label = shortSlotLabel(slot);
      btn.title = `${slot.label}${slot.equipped ? ' · ' + (slot.equipped.names?.[lang()] || slot.equipped.title || slot.equipped.baseName) : ' · 空栏位'}`;
      const iconNames = slot.equipped
        ? (slot.equipped.rarity === 'UNIQUE' ? [slot.equipped.title, slot.equipped.baseName] : [slot.equipped.baseName || slot.equipped.name])
        : [];
      btn.append(art(iconNames, 'ewb-slot-art', slot.isJewel ? '珠' : label.slice(0, 1)));
      btn.append(make('span', 'ewb-slot-name', label));
      btn.addEventListener('click', () => {
        if (activeSlotName === slot.name) return;
        selectSlot(slot);
      });
      row.append(btn);
    }
    const free = emptyJewelSlots(currentBuild());
    const add = make('button', 'button ewb-add-jewel', t('＋ 珠宝', '＋ 珠寶', '+ Jewel') + (free.length ? ` (${free.length})` : ''));
    add.type = 'button';
    add.title = free.length ? t('向已解锁的空天赋孔添加珠宝', '向已解鎖的空天賦孔新增珠寶', 'Add jewel to an empty allocated socket') : noSocket();
    add.disabled = !free.length;
    add.addEventListener('click', () => {
      const target = emptyJewelSlots(currentBuild())[0];
      if (target) selectSlot(target);
    });
    row.append(add);
    refs.slotStrip.append(row);
  }

  function renderEquippedPreview() {
    const slot = activeSlotObj();
    refs.importBtn.disabled = !slot?.equipped;
    refs.equippedTitle.textContent = slot
      ? `${t('当前槽位', '目前欄位', 'Current slot')} · ${slot.label}`
      : t('当前槽位', '目前欄位', 'Current slot');
    refs.equippedCardWrap.replaceChildren();
    if (addingJewel) {
      refs.equippedTitle.textContent = slot ? t('新增珠宝', '新增珠寶', 'Add jewel') + ' · ' + slot.label : '';
      if (slot) refs.equippedCardWrap.append(make('div', 'ewb-empty-note', t('仅试算此空孔的增益，保留全部已镶嵌珠宝。', '僅試算此空孔的增益，保留全部已鑲嵌珠寶。', 'Uses only this empty socket and keeps all equipped jewels.')));
      renderAffixDiff();
      return;
    }
    if (!slot?.equipped) {
      refs.equippedCardWrap.append(make('div', 'ewb-empty-note', t('该栏位当前为空，可直接在中栏编辑并试算。', '該欄位目前為空，可直接在中欄編輯並試算。', 'This slot is empty. Edit the card to simulate equipping it.')));
      renderAffixDiff();
      return;
    }
    const changedRows = changedEquippedRows(slot.equipped, currentCard);
    const cardEl = renderGameItemCard({ item: slot.equipped }, {
      lang: lang(),
      make,
      makeInlineCopyButton,
      makeDbLink,
      showRaw: false,
      changedRows: changedRows.size ? changedRows : null,
    });
    refs.equippedCardWrap.append(cardEl);
    renderAffixDiff();
  }

  function renderGateBox() {
    const build = currentBuild();
    const gate = build?.slotGate;
    refs.gateBox.replaceChildren();
    if (!gate?.required) {
      refs.gateBox.hidden = true;
      return;
    }
    refs.gateBox.hidden = false;
    const head = make('div', 'ewb-gate-head');
    head.append(make('strong', '', t(
      `检测到 ${gate.coreCount || gate.reasons?.length || 0} 项核心机制未完整模拟`,
      `偵測到 ${gate.coreCount || gate.reasons?.length || 0} 項核心機制未完整模擬`,
      `${gate.coreCount || gate.reasons?.length || 0} core mechanic(s) not fully simulated`,
    )));
    const detailBtn = diagnosticButton(build, t('当前配装', '目前配裝', 'Current'), { make, describeOnHover, lang: lang() });
    if (detailBtn) head.append(detailBtn);
    refs.gateBox.append(head);

    if (gate.reasons?.length) {
      const list = make('ul', 'ewb-gate-list');
      for (const r of gate.reasons.slice(0, 4)) list.append(make('li', '', r));
      refs.gateBox.append(list);
    }

    const label = make('label', 'ewb-gate-ack');
    const cb = make('input');
    cb.type = 'checkbox';
    cb.checked = ackGateChecked;
    cb.disabled = !gate.gateKey;
    cb.addEventListener('change', () => {
      ackGateChecked = cb.checked;
      if (preference) {
        try {
          if (cb.checked) localStorage.setItem(preference.key, preference.value);
          else localStorage.removeItem(preference.key);
        } catch { /* Private browsing can restrict storage. Keep the session choice. */ }
      }
      invalidateResult();
      renderValidationAndPreview();
    });
    label.append(
      cb,
      make('span', '', gate.gateKey
        ? t('我已知晓上述未完整模拟机制，按 PoB2 当前已模拟口径试算（不改动原配装）', '我已知曉上述未完整模擬機制，按 PoB2 目前已模擬口徑試算（不改動原配裝）', 'I acknowledge these unmodeled mechanics and want to simulate using current PoB2 rules')
        : t('引擎未返回门禁确认码，请重新加载角色后再试。', '引擎未回傳門禁確認碼，請重新載入角色後再試。', 'Missing gate confirmation key. Reload the build to try again.')),
    );
    refs.gateBox.append(label);
    if (preference) refs.gateBox.append(make('small', '', t('此浏览器记住本配装的选择。机制变更后需重新确认。', '此瀏覽器記住本配裝的選擇。機制變更後需重新確認。', 'Remembered for this build in this browser until the mechanics change.')));
  }

  function renderSimOutput() {
    if (refs.rightTabPanelBadge) {
      if (lastResult) {
        const s = summarizeSimRows(lastResult.rows ?? []);
        refs.rightTabPanelBadge.textContent = String(s.changed);
        refs.rightTabPanelBadge.hidden = s.changed === 0;
      } else {
        refs.rightTabPanelBadge.textContent = '';
        refs.rightTabPanelBadge.hidden = true;
      }
    }

    if (refs.simOutput) {
      refs.simOutput.replaceChildren();
      if (!lastResult) {
        refs.simOutput.append(make('div', 'ewb-sim-placeholder', addingJewel
          ? (activeSlotObj()
            ? t('选择或编辑珠宝，点击「试算添加珠宝」查看 DPS、有效生命池与属性变化。', '選擇或編輯珠寶，點擊「試算新增珠寶」查看 DPS、有效生命池與屬性變化。', 'Select or edit a jewel, then click Simulate to preview panel changes.')
            : noSocket())
          : t(
            '点击「试算换装与面板」查看 DPS、有效生命池、一击上限与词条差距。原配装保持不变。',
            '點擊「試算換裝與面板」查看 DPS、有效生命池、一擊上限與詞綴差距。原配裝保持不變。',
            'Click "Simulate swap" to inspect Character-Panel-style deltas and affix differences.',
          )));
      } else {
        refs.simOutput.append(renderSimStrip({
          result: lastResult,
          make,
          lang: lang(),
          onOpenPanel: () => setRightPanelTab('panel'),
        }));
      }
    }

    if (refs.simPanelWrap) {
      refs.simPanelWrap.replaceChildren();
      if (!lastResult) {
        const empty = make('div', 'ewb-sim-placeholder ewb-panel-empty');
        empty.append(make('strong', '', t('尚未运行试算', '尚未執行試算', 'No simulation yet')));
        empty.append(make('span', '', addingJewel
          ? t('点击上方「试算添加珠宝」后，此处将以角色面板风格分类展示所有变动。', '點擊上方「試算新增珠寶」後，此處將以角色面板風格分類展示所有變動。', 'Click Simulate above to see Character-Panel-style deltas here.')
          : t('点击上方「试算换装与面板」后，此处将以角色面板风格分类展示所有变动。', '點擊上方「試算換裝與面板」後，此處將以角色面板風格分類展示所有變動。', 'Click Simulate above to see Character-Panel-style deltas here.')));
        refs.simPanelWrap.append(empty);
      } else {
        const beforeLabel = addingJewel ? t('添加前', '新增前', 'Before') : t('原装备', '原裝備', 'Before');
        const afterLabel = addingJewel ? t('添加后', '新增後', 'After') : t('换装后', '換裝後', 'After');
        refs.simPanelWrap.append(renderSimDiffPanel({
          result: lastResult,
          statLabels: STAT_LABELS,
          make,
          lang: lang(),
          beforeLabel,
          afterLabel,
          selectedSkillLabel: selectedSkillLabel(),
          skills: availableSkills(),
          warningText,
          numericSection,
          describeOnHover,
          alignTooltipLeft: false,
          affixDiffSummary: lastAffixDiff?.counts || null,
          onJumpToAffix: () => setRightPanelTab('affix'),
          build: currentBuild(),
          skill: activeSkillObj(),
          weaponSet: weaponSetOf(currentBuild()),
          diagnosticButton,
        }));
      }
    }
    if (refs.affixDiffWrap && lastResult) renderAffixDiff();
  }

  function renderValidationAndPreview() {
    const synth = validateAndSynthesizePobItem(currentCard);
    const build = currentBuild();
    const slot = activeSlotObj();
    const skill = activeSkillObj();
    const gate = build?.slotGate;

    const problems = [...(synth.errors ?? [])];
    if (currentBuild() !== openedBuild) problems.push(t('配装已更改，请重新打开工作台。', '配裝已變更，請重新開啟工作台。', 'Build changed. Reopen the workbench.'));
    if (!slot && addingJewel) problems.push(noSocket());
    else if (!slot) problems.push(t('没有可用的目标栏位。', '沒有可用的目標欄位。', 'No target slot selected.'));
    else if (addingJewel && (!slot.isJewel || slot.equipped)) problems.push(noSocket());
    else if (currentCard.category && !replacementSlots(build, currentCard).some(s => s.name === slot.name)) {
      problems.push(t('装备类别与当前栏位不匹配。', '裝備類別與目前欄位不符。', 'Item category does not match this slot.'));
    }
    if (gate?.required == null || !Number.isInteger(build?.slotRevision)) problems.push(t('请重新加载角色以核实配装。', '請重新載入角色以核對配裝。', 'Reload the build before simulating.'));
    if (currentCard.importBlock) problems.push(currentCard.importBlock);
    if (!skill?.enabled) problems.push(t('没有可用的主动技能。', '沒有可用的主動技能。', 'No active skill selected.'));
    if (skill?.fromItem) problems.push(t('装备自带技能可能随换装失效，请切换主动技能宝石。', '裝備自帶技能可能隨換裝失效，請切換主動技能寶石。', 'Item-granted skill cannot be used as simulation baseline.'));
    if (gate?.required && (!ackGateChecked || !gate.gateKey)) {
      problems.push(t('请先在左侧勾选确认未完整模拟的核心机制后再试算。', '請先在左側勾選確認未完整模擬的核心機制後再試算。', 'Acknowledge the unmodeled core mechanics on the left before simulating.'));
    }

    if (refs.baseInput) {
      refs.baseInput.classList.toggle('is-missing', Boolean(synth.missingBase));
    }

    refs.validationBox.replaceChildren();
    if (problems.length) {
      refs.validationBox.hidden = false;
      for (const msg of problems) refs.validationBox.append(make('div', '', `• ${msg}`));
    } else {
      refs.validationBox.hidden = true;
    }

    const canSimulate = !simBusy && problems.length === 0 && synth.ok;
    for (const btn of [refs.simBtnTop, refs.simBtnLeft]) {
      if (!btn) continue;
      btn.disabled = !canSimulate;
      btn.textContent = simBusy
        ? t('试算中…', '試算中…', 'Simulating…')
        : addingJewel ? t('试算添加珠宝', '試算新增珠寶', 'Simulate adding jewel')
          : slot?.isJewel ? t('试算替换珠宝', '試算替換珠寶', 'Simulate replacing jewel')
          : t('试算换装与面板', '試算換裝與面板', 'Simulate swap');
    }

    refs.rawPreview.textContent = synth.ok
      ? synth.itemText
      : t('（补全底材与缺失数值后自动生成 PoB2 装备文本）', '（補全底材與缺失數值後自動生成 PoB2 裝備文本）', '(Complete base item and missing values to preview PoB2 item text)');
    return canSimulate;
  }

  function renderCardMeta() {
    refs.raritySelect.value = currentCard.rarity || 'RARE';
    refs.titleInput.value = currentCard.title || '';
    refs.baseInput.value = currentCard.baseName || '';
    refs.baseHint.textContent = currentCard.baseLocalized && currentCard.baseLocalized !== currentCard.baseName
      ? currentCard.baseLocalized
      : (currentCard.baseName ? '' : t('请选择底材（支持简/繁/EN 搜索）', '請選擇底材（支援簡/繁/EN 搜尋）', 'Select a base item'));
    refs.ilvlInput.value = currentCard.itemLevel != null ? String(currentCard.itemLevel) : '';
    refs.qualityInput.value = currentCard.quality != null ? String(currentCard.quality) : '';
    refs.socketsInput.value = currentCard.sockets || '';
    refs.corruptedCheck.checked = Boolean(currentCard.corrupted);

    const sourceBadges = {
      equipped: t('当前穿戴副本', '目前穿戴副本', 'From equipped'),
      reference: t('参考角色装备', '參考角色裝備', 'Reference equipment'),
      history: t('游戏装备导入', '遊戲裝備匯入', 'From history'),
      wishlist: t('预购清单反推', '預購清單反推', 'From wishlist'),
      custom: t('自定义装备卡', '自訂裝備卡', 'Custom card'),
    };
    if (refs.editCard) {
      refs.editCard.dataset.rarity = String(currentCard.rarity || 'RARE').toLowerCase();
    }
    if (refs.editCardArt) {
      const iconNames = currentCard.rarity === 'UNIQUE'
        ? [currentCard.title, currentCard.baseName]
        : [currentCard.baseName || currentCard.title];
      refs.editCardArt.replaceChildren(art(iconNames, 'ewb-card-art-inner', '◇'));
    }
    if (refs.editCardTitle) {
      refs.editCardTitle.textContent = currentCard.titleLocalized || currentCard.title || currentCard.baseLocalized || currentCard.baseName || t('自定义装备', '自訂裝備', 'Custom Item');
    }
    if (refs.editCardSub) {
      const rOpt = RARITY_OPTIONS.find(r => r[0] === (currentCard.rarity || 'RARE'));
      const rLabel = rOpt ? t(rOpt[1], rOpt[2], rOpt[3]) : '';
      const pCount = (currentCard.prefixes ?? []).filter(m => m.enabled !== false).length;
      const sCount = (currentCard.suffixes ?? []).filter(m => m.enabled !== false).length;
      refs.editCardSub.textContent = [
        rLabel,
        currentCard.baseLocalized || currentCard.baseName,
        `${pCount}${t('前', '前', 'P')} ${sCount}${t('后', '後', 'S')}`,
      ].filter(Boolean).join(' · ');
    }
    refs.sourceBadge.textContent = sourceBadges[currentCard.sourceKind] || sourceBadges.custom;
    refs.sourceBadge.dataset.sourceKind = currentCard.sourceKind || 'custom';
  }

  function localizeFlagFallback(flag) {
    const map = {
      fractured: t('破裂', '破裂', 'Fractured'),
      desecrated: t('亵渎', '褻瀆', 'Desecrated'),
      crafted: t('工艺', '工藝', 'Crafted'),
      enchant: t('附魔', '附魔', 'Enchant'),
      rune: t('符文', '符文', 'Rune'),
      alloy: t('合金', '合金', 'Alloy'),
      essence: t('精华', '精髓', 'Essence'),
      implicit: t('基底', '基底', 'Implicit'),
    };
    return map[flag] || flag;
  }

  function hybridLabelForBucket(bucket) {
    if (bucket === 'prefixes') return t('复合前缀', '複合前綴', 'Hybrid Prefix');
    if (bucket === 'suffixes') return t('复合后缀', '複合後綴', 'Hybrid Suffix');
    return t('复合词缀', '複合詞綴', 'Hybrid');
  }

  function renderModGroups() {
    refs.modGroupsWrap.replaceChildren();
    let totalCount = 0;
    for (const [bucketKey, cnTitle, twTitle, enTitle, tone] of MOD_BUCKETS) {
      const list = currentCard[bucketKey] ?? [];
      if (!list.length && bucketKey === 'others') continue;
      totalCount += list.length;

      const sec = make('section', `ewb-mod-group is-${tone}`);
      const head = make('div', 'ewb-mod-group-head');
      head.append(make('h4', '', `${t(cnTitle, twTitle, enTitle)} (${list.length})`));
      sec.append(head);

      if (!list.length) {
        sec.append(make('div', 'ewb-mod-empty', t('暂无词缀，可从上方搜索添加。', '暫無詞綴，可從上方搜尋新增。', 'No modifiers yet. Search above to add.')));
      } else {
        for (const [idx, mod] of list.entries()) {
          const row = make('div', 'ewb-mod-row' + (mod.enabled === false ? ' is-disabled' : '') + (mod.pending ? ' is-pending' : ''));
          if (mod.id) row.dataset.modId = mod.id;
          const check = make('input', 'ewb-mod-check');
          check.type = 'checkbox';
          check.checked = mod.enabled !== false;
          check.title = t('启用/停用此词缀', '啟用/停用此詞綴', 'Toggle modifier');
          check.addEventListener('change', () => {
            mod.enabled = check.checked;
            row.classList.toggle('is-disabled', !mod.enabled);
            markDirty();
          });

          const main = make('div', 'ewb-mod-main');
          const topLine = make('div', 'ewb-mod-top');
          const tierBadge = make('span', 'affix-tier');
          topLine.append(tierBadge);
          if (mod.isHybrid) {
            const hyb = make('span', 'affix-tag is-hybrid', hybridLabelForBucket(bucketKey));
            hyb.dataset.tagKey = 'hybrid';
            topLine.append(hyb);
          }
          if (mod.pending) {
            const pb = make('span', 'affix-tag is-warn', t('待核', '待核', 'Pending'));
            if (mod.pendingReason) pb.title = mod.pendingReason;
            topLine.append(pb);
          }
          const chips = Array.isArray(mod.tagChips) && mod.tagChips.length
            ? mod.tagChips
            : (mod.sourceFlags ?? []).map(flag => ({ key: flag, label: localizeFlagFallback(flag) }));
          for (const chipData of chips) {
            if (!chipData?.label) continue;
            const chip = make('span', 'affix-tag', chipData.label);
            chip.dataset.tagKey = chipData.key || '';
            if (chipData.key === 'fractured') chip.classList.add('is-fractured');
            if (chipData.key === 'desecrated') chip.classList.add('is-desecrated');
            if (chipData.key === 'alloy' || chipData.key === 'essence') chip.classList.add('is-pool-alloy');
            if (chipData.key === 'crafted') chip.classList.add('is-pool-crafted');
            topLine.append(chip);
          }
          const renderedText = renderModLineLocalized(mod);
          const textLines = renderedText.split('\n').filter(Boolean);
          const textEl = make('span', 'ewb-mod-text', textLines.length <= 1 ? renderedText : '');
          if (textLines.length > 1) {
            textLines.forEach((ln, li) => {
              if (li) textEl.append(make('br'));
              textEl.append(document.createTextNode(ln));
            });
          }
          if (mod.templateEn && mod.templateEn !== mod.templateLoc) {
            textEl.dataset.enOriginal = mod.templateEn.replace(/\n/g, ' / ');
            textEl.dataset.enCopyable = '1';
          }
          topLine.append(textEl);
          const diffChip = make('span', 'ewb-mod-diff-chip');
          diffChip.hidden = true;
          topLine.append(diffChip);
          main.append(topLine);
          if (mod.pending) {
            main.append(make('div', 'ewb-mod-pending-note', mod.pendingReason || t(
              '该词条尚缺少 PoB2 核实结果，停用或移除后方可试算。',
              '該詞綴尚缺少 PoB2 核實結果，停用或移除後方可試算。',
              'Pending PoB2 verification; disable or remove before simulating.',
            )));
          }

          const valuesCell = make('div', 'ewb-mod-values');
          const placeholderCount = countPlaceholders(mod.templateEn);
          if (placeholderCount > 0 && !mod.optionText) {
            const range = make('span', 'ewb-mod-range');
            valuesCell.append(range);
            for (let vi = 0; vi < placeholderCount; vi++) {
              const input = make('input', 'ewb-num-input');
              input.type = 'number';
              input.step = 'any';
              const curVal = mod.values?.[vi] ?? '';
              input.value = curVal === '' ? '' : String(curVal);
              input.placeholder = t('填写数值', '填寫數值', 'Value');
              input.classList.toggle('is-missing', input.value.trim() === '' || !Number.isFinite(Number(input.value)));
              input.addEventListener('input', () => {
                if (!Array.isArray(mod.values)) mod.values = [];
                mod.values[vi] = input.value;
                const invalid = input.value.trim() === '' || !Number.isFinite(Number(input.value));
                input.classList.toggle('is-missing', invalid);
                textEl.textContent = renderModLineLocalized(mod);
                refreshRoll();
                markDirty();
              });
              valuesCell.append(input);
            }
            function refreshRoll() {
              const roll = resolveEquipmentRoll(mod);
              const warning = {
                above: t('超上限', '超上限', 'Above max'),
                below: t('低于下限', '低於下限', 'Below min'),
                outside: t('无匹配阶级', '無匹配階級', 'No matching tier'),
              }[roll.status];
              const tier = roll.tier;
              tierBadge.hidden = !tier && !warning;
              tierBadge.textContent = warning || (typeof tier === 'number' ? 'T' + tier : tier || '');
              tierBadge.dataset.tierTone = tier === 1 ? 'top' : (Number(tier) <= 3 ? 'high' : 'mid');
              row.classList.toggle('is-out-of-range', Boolean(warning));
              range.textContent = roll.rangeText ? '(' + roll.rangeText + ')' : '';
              range.hidden = !roll.rangeText;
              range.title = warning ? t('超出已知范围，仍可按输入值试算', '超出已知範圍，仍可按輸入值試算', 'Outside known rolls. Simulation uses the entered value.') : '';
            }
            refreshRoll();
          } else {
            tierBadge.hidden = !mod.tier;
            tierBadge.textContent = typeof mod.tier === 'number' ? 'T' + mod.tier : mod.tier || '';
          }

          const delBtn = make('button', 'ewb-mod-del', '×');
          delBtn.type = 'button';
          delBtn.title = t('移除词缀', '移除詞綴', 'Remove modifier');
          delBtn.setAttribute('aria-label', delBtn.title);
          delBtn.addEventListener('click', () => {
            list.splice(idx, 1);
            markDirty();
            renderModGroups();
          });

          row.append(check, main, valuesCell, delBtn);
          sec.append(row);
        }
      }
      refs.modGroupsWrap.append(sec);
    }

    if (!totalCount && currentCard.sourceKind === 'wishlist') {
      refs.modGroupsWrap.append(make('div', 'ewb-empty-note', t(
        '该预购条目未设置词缀条件，请在上方搜索并添加词缀。',
        '該預購條目未設定詞綴條件，請在上方搜尋並新增詞綴。',
        'This wishlist filter has no stat conditions. Search above to add mods.',
      )));
    }
    renderAffixDiff();
  }

  function renderEditor() {
    baseSeq++;
    affixSeq++;
    currencySeq++;
    selectedCurrencyId = '';
    clearTimeout(baseSearchTimer);
    clearTimeout(affixSearchTimer);
    refs.baseDropdown.hidden = refs.affixDropdown.hidden = true;
    refs.affixSearchInput.value = '';
    renderCardMeta();
    renderModGroups();
    renderValidationAndPreview();
    if (addModMode === 'currency' && currencyCatalogCache) {
      renderCurrencyCategoryPills(currencyCatalogCache, resolveAffixSlugForCard(currentCard, currencyCatalogCache.gearSlugs));
    }
  }

  function selectCandidate(card, key) {
    const slot = activeSlotObj();
    const build = currentBuild();
    const fits = s => isCandidateCompatibleWithSlot(card.category, s.name, s.equipped, build);
    if (!slot || !fits(slot)) {
      addingJewel = card.category === 'jewel';
      const target = addingJewel ? emptyJewelSlots(build)[0] : currentSlots().find(fits);
      activeSlotName = target?.name || '';
      renderSlotStrip();
    }
    selectedCandidateKey = key;
    currentCard = card;
    invalidateResult();
    renderEditor();
    renderEquippedPreview();
    renderCandidates();
  }

  function renderCandidates() {
    const slot = activeSlotObj();
    const build = currentBuild();
    const l = lang();

    const matches = category => !filterSameSlot || (slot
      ? isCandidateCompatibleWithSlot(category, slot.name, slot.equipped, build)
      : !addingJewel || category === 'jewel');
    const compatHistory = historyItems.filter(rec => matches(rec.item?.category));
    const compatWishlist = wishlistItems.filter(it => {
      if (it.spec?.isGem || it.rarity === 'gem' || String(it.spec?.category || '').startsWith('gem')) return false;
      return matches(it.spec?.category);
    });

    refs.tabHistory.textContent = `${t('游戏装备', '遊戲裝備', 'History')} (${compatHistory.length})`;
    refs.tabWishlist.textContent = `${t('市集清单', '市集清單', 'Wishlist')} (${compatWishlist.length})`;
    if (refs.rightTabCandidatesBadge) {
      const totalCand = compatHistory.length + compatWishlist.length;
      refs.rightTabCandidatesBadge.textContent = totalCand > 0 ? String(totalCand) : '';
      refs.rightTabCandidatesBadge.hidden = totalCand === 0;
    }
    refs.tabHistory.classList.toggle('active', candidateTab === 'history');
    refs.tabWishlist.classList.toggle('active', candidateTab === 'wishlist');

    refs.candidateList.replaceChildren();
    if (candidatesLoading) {
      refs.candidateList.append(make('div', 'ewb-empty-note', t('正在读取候选清单…', '正在讀取候選清單…', 'Loading candidates…')));
      return;
    }

    if (candidateTab === 'history') {
      if (!compatHistory.length) {
        refs.candidateList.append(make('div', 'ewb-empty-note', t('没有匹配当前部位的游戏装备记录。', '沒有符合目前部位的遊戲裝備紀錄。', 'No matching game item history records.')));
        return;
      }
      for (const rec of compatHistory) {
        const item = rec.item ?? {};
        const key = `history:${rec.id}`;
        const btn = make('button', 'ewb-cand-card' + (selectedCandidateKey === key ? ' is-selected' : ''));
        btn.type = 'button';
        if (item.rarity) btn.dataset.rarity = String(item.rarity).toLowerCase();
        const name = pickLocalText(item.names, l, item.title || item.baseName || '—');
        const base = pickLocalText(item.bases, l, item.baseName || '');
        const head = make('div', 'ewb-cand-head');
        const iconNames = item.rarity === 'UNIQUE' ? [item.title, item.baseName] : [item.baseName || item.name];
        head.append(art(iconNames, 'ewb-cand-art', '◇'));
        const meta = make('div', 'ewb-cand-meta');
        meta.append(make('strong', '', name));
        if (base && base !== name) meta.append(make('small', '', base));
        head.append(meta);
        btn.append(head);

        const modLines = [];
        for (const g of ['prefixes', 'suffixes', 'others']) {
          for (const row of item.affixData?.groups?.[g] ?? []) {
            const loc = pickLocalText(row.linesByLang, l, row.lines?.[0] || row.text || '');
            if (Array.isArray(loc) ? loc[0] : loc) modLines.push(Array.isArray(loc) ? loc[0] : loc);
          }
        }
        if (modLines.length) {
          const preview = make('div', 'ewb-cand-mods');
          for (const line of modLines.slice(0, 3)) preview.append(make('div', '', line));
          if (modLines.length > 3) preview.append(make('div', 'ewb-cand-more', `+${modLines.length - 3}`));
          btn.append(preview);
        }
        btn.addEventListener('click', () => selectCandidate(cardFromHistoryRecord(rec, lang()), key));
        refs.candidateList.append(btn);
      }
      return;
    }

    if (!compatWishlist.length) {
      refs.candidateList.append(make('div', 'ewb-empty-note', t('没有匹配当前部位的市集预购条目。', '沒有符合目前部位的市集預購條目。', 'No matching wishlist items.')));
      return;
    }
    for (const wl of compatWishlist) {
      const key = `wishlist:${wl.id}`;
      const btn = make('button', 'ewb-cand-card' + (selectedCandidateKey === key ? ' is-selected' : ''));
      btn.type = 'button';
      btn.dataset.rarity = String(wl.rarity || (wl.spec?.isUnique ? 'unique' : 'rare')).toLowerCase();
      const head = make('div', 'ewb-cand-head');
      const iconNames = [wl.iconName, wl.fallbackIconName].filter(Boolean);
      head.append(art(iconNames, 'ewb-cand-art', '◇'));
      const meta = make('div', 'ewb-cand-meta');
      meta.append(make('strong', '', wl.label || wl.spec?.baseName || '—'));
      meta.append(make('small', '', wl.spec?.baseName || t('未指定底材', '未指定底材', 'No base selected')));
      head.append(meta);
      btn.append(head);

      const stats = wl.compiled?.appliedSummary?.stats ?? wl.spec?.stats ?? [];
      if (stats.length) {
        const preview = make('div', 'ewb-cand-mods');
        for (const s of stats.slice(0, 3)) {
          const txt = s.texts?.[l] || s.texts?.en || s.text || s.id;
          const b = [];
          if (s.min != null) b.push(`≥${s.min}`);
          if (s.max != null) b.push(`≤${s.max}`);
          preview.append(make('div', '', `${txt}${b.length ? ` (${b.join(', ')})` : ''}`));
        }
        if (stats.length > 3) preview.append(make('div', 'ewb-cand-more', `+${stats.length - 3}`));
        btn.append(preview);
      }
      btn.addEventListener('click', () => selectCandidate(cardFromWishlistItem(wl, lang()), key));
      refs.candidateList.append(btn);
    }
  }

  async function loadCandidates() {
    candidatesLoading = true;
    renderCandidates();
    const [histRes, wlRes] = await Promise.all([
      api('/api/game-items/history').catch(() => ({ entries: [] })),
      api('/api/trade/wishlist?lang=' + encodeURIComponent(lang())).catch(() => ({ items: [] })),
    ]);
    historyItems = Array.isArray(histRes?.items) ? histRes.items : (Array.isArray(histRes?.entries) ? histRes.entries : []);
    wishlistItems = Array.isArray(wlRes?.items) ? wlRes.items : [];
    candidatesLoading = false;
    renderCandidates();
  }

  async function searchBases(q) {
    const seq = ++baseSeq;
    const isUnique = currentCard.rarity === 'UNIQUE';
    const category = currentCard.category || activeSlotObj()?.category || '';
    const params = new URLSearchParams({ q: String(q ?? '').trim() });
    if (category) params.set('category', category);
    try {
      if (isUnique) {
        params.set('limit', '20');
        const res = await api('/api/trade/uniques/search?' + params.toString());
        if (seq !== baseSeq) return;
        renderBaseDropdown(res?.items ?? [], true);
      } else {
        const res = await api('/api/trade/bases?' + params.toString());
        if (seq !== baseSeq) return;
        renderBaseDropdown((res?.items ?? res?.bases ?? []).slice(0, 24), false);
      }
    } catch {
      if (seq === baseSeq) refs.baseDropdown.hidden = true;
    }
  }

  function renderBaseDropdown(items, isUnique) {
    refs.baseDropdown.replaceChildren();
    if (!items.length || !baseResultsOpen) {
      refs.baseDropdown.hidden = true;
      return;
    }
    for (const item of items) {
      const btn = make('button', 'ewb-dropdown-item');
      btn.type = 'button';
      const enName = isUnique ? (item.name || item.title) : (item.baseName || item.name || item.id);
      const locName = isUnique
        ? pickLocalText(item.names, lang(), enName)
        : pickLocalText(item.labels || item.names, lang(), enName);
      btn.append(make('strong', '', locName || enName));
      if (locName && enName && locName !== enName) btn.append(make('small', '', enName));
      btn.addEventListener('click', async () => {
        baseResultsOpen = false;
        refs.baseDropdown.hidden = true;
        if (isUnique) {
          const seq = ++baseSeq;
          const card = currentCard;
          card.importBlock = '正在加载暗金词条…';
          markDirty();
          try {
            const detail = await api('/api/trade/uniques/detail?name=' + encodeURIComponent(enName));
            if (seq !== baseSeq || card !== currentCard) return;
            currentCard = emptyCard(detail.category || item.category || card.category, 'UNIQUE');
            currentCard.title = enName;
            currentCard.titleLocalized = locName;
            currentCard.baseName = detail.baseName || item.baseName;
            currentCard.baseLocalized = pickLocalText(item.bases, lang(), currentCard.baseName);
            for (const stat of detail.stats ?? []) {
              const bucket = stat.domain === 'implicit' ? 'implicits' : 'others';
              currentCard[bucket].push(createModFromSearchHit(stat, bucket, lang(), stat.actualValues));
            }
            if (!detail.stats?.length) currentCard.importBlock = '暗金词条未收录，请从游戏装备导入完整珠宝或装备。';
          } catch {
            if (seq !== baseSeq || card !== currentCard) return;
            card.importBlock = '暗金词条加载失败，请重新选择。';
          }
        } else {
          currentCard.baseName = enName;
          currentCard.baseLocalized = locName;
          currentCard.affixSlug = item.slug || item.affixSlug || '';
          if (item.category) currentCard.category = item.category;
        }
        markDirty();
        renderEditor();
      });
      refs.baseDropdown.append(btn);
    }
    refs.baseDropdown.hidden = false;
  }

  const CURRENCY_SUBKIND_ORDER = ['essence', 'alloy', 'bone', 'currency', 'reveal', 'omen'];
  const CURRENCY_SUBKIND_LABELS = {
    essence: ['精华', '精髓', 'Essence'],
    alloy: ['合金', '合金', 'Alloy'],
    bone: ['亵渎骸骨', '褻瀆骸骨', 'Desecrated Bone'],
    currency: ['基础通货', '基礎通貨', 'Currency'],
    reveal: ['亵渎揭示', '褻瀆揭示', 'Desecrate Reveal'],
    omen: ['预兆', '預兆', 'Omen'],
  };

  function currencySubKindLabel(subKind) {
    const arr = CURRENCY_SUBKIND_LABELS[subKind] || CURRENCY_SUBKIND_LABELS.currency;
    return t(arr[0], arr[1], arr[2]);
  }

  function isCurrencyApplicable(cur, slug) {
    if (!slug) return true;
    if (!Array.isArray(cur?.applicableSlugs) || !cur.applicableSlugs.length) return true;
    return cur.applicableSlugs.includes(slug);
  }

  function currencySlotLabel(slug, gearSlugs = []) {
    const found = gearSlugs.find(s => s?.slug === slug);
    if (found?.names) return pickLocalText(found.names, lang(), slug);
    return String(slug || '').replaceAll('_', ' ');
  }

  function currencyStatLines(statsByLang, l) {
    const raw = statsByLang?.[l] ?? statsByLang?.tw ?? statsByLang?.cn ?? statsByLang?.en ?? '';
    if (Array.isArray(raw)) return raw.map(s => String(s ?? '').trim()).filter(Boolean);
    return String(raw ?? '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  }

  async function ensureCurrencyCatalog() {
    if (currencyCatalogCache) return currencyCatalogCache;
    if (currencyCatalogPromise) return currencyCatalogPromise;
    currencyCatalogPromise = (async () => {
      const first = await api('/api/encyclopedia?type=currency&limit=100&offset=0');
      const items = Array.isArray(first?.items) ? [...first.items] : [];
      const total = Number(first?.count) || items.length;
      if (total > items.length) {
        const offsets = [];
        for (let off = items.length; off < total; off += 100) offsets.push(off);
        const pages = await Promise.all(
          offsets.map(off => api(`/api/encyclopedia?type=currency&limit=100&offset=${off}`)),
        );
        for (const p of pages) {
          if (Array.isArray(p?.items)) items.push(...p.items);
        }
      }
      currencyCatalogCache = {
        items,
        subKinds: Array.isArray(first?.subKinds) ? first.subKinds : [],
        gearSlugs: Array.isArray(first?.gearSlugs) ? first.gearSlugs : [],
      };
      return currencyCatalogCache;
    })();
    try {
      return await currencyCatalogPromise;
    } finally {
      currencyCatalogPromise = null;
    }
  }

  function renderCurrencyCategoryPills(catalog, slug) {
    if (!refs.currencyCats) return;
    refs.currencyCats.replaceChildren();
    const baseItems = slotOnlyCurrency && slug
      ? catalog.items.filter(cur => isCurrencyApplicable(cur, slug))
      : catalog.items;
    const counts = new Map();
    for (const cur of baseItems) {
      counts.set(cur.subKind, (counts.get(cur.subKind) || 0) + 1);
    }

    const addPill = (id, label, count) => {
      const btn = make('button', 'ewb-cur-cat-pill' + (activeCurrencySubKind === id ? ' is-active' : ''));
      btn.type = 'button';
      if (id) btn.dataset.subkind = id;
      btn.setAttribute('aria-pressed', String(activeCurrencySubKind === id));
      btn.append(make('span', '', label));
      btn.append(make('span', 'ewb-cur-cat-count', String(count)));
      btn.addEventListener('click', event => {
        event.stopPropagation();
        activeCurrencySubKind = id;
        selectedCurrencyId = '';
        affixResultsOpen = true;
        renderCurrencyCategoryPills(catalog, slug);
        filterAndRenderCurrencies(refs.affixSearchInput.value, catalog);
      });
      refs.currencyCats.append(btn);
    };

    addPill('', t('全部', '全部', 'All'), baseItems.length);
    for (const subId of CURRENCY_SUBKIND_ORDER) {
      const cnt = counts.get(subId) || 0;
      if (!cnt && activeCurrencySubKind !== subId) continue;
      addPill(subId, currencySubKindLabel(subId), cnt);
    }
  }

  function filterAndRenderCurrencies(q, catalog) {
    const l = lang();
    const slug = resolveAffixSlugForCard(currentCard, catalog.gearSlugs);
    const terms = String(q ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    const orderIdx = id => {
      const i = CURRENCY_SUBKIND_ORDER.indexOf(id);
      return i >= 0 ? i : 99;
    };

    const filtered = catalog.items.filter(cur => {
      if (activeCurrencySubKind && cur.subKind !== activeCurrencySubKind) return false;
      if (slotOnlyCurrency && slug && !isCurrencyApplicable(cur, slug)) return false;
      if (!terms.length) return true;
      const hay = [
        cur.names?.cn,
        cur.names?.tw,
        cur.names?.en,
        cur.matId,
        cur.subKindLabels?.cn,
        cur.subKindLabels?.tw,
        cur.subKindLabels?.en,
        ...currencyStatLines(cur.statsByLang, l),
      ].filter(Boolean).join(' ').toLowerCase();
      return terms.every(term => hay.includes(term));
    });

    filtered.sort((a, b) => {
      const appA = isCurrencyApplicable(a, slug) ? 0 : 1;
      const appB = isCurrencyApplicable(b, slug) ? 0 : 1;
      if (appA !== appB) return appA - appB;
      const ordDiff = orderIdx(a.subKind) - orderIdx(b.subKind);
      if (ordDiff !== 0) return ordDiff;
      const na = pickLocalText(a.names, l, a.id || '');
      const nb = pickLocalText(b.names, l, b.id || '');
      return na.localeCompare(nb);
    });

    renderCurrencyDropdown(filtered, catalog, slug);
  }

  async function searchAffixes(q) {
    const seq = ++affixSeq;
    const query = String(q ?? '').trim();
    if (addModMode === 'currency') {
      return searchCurrencies(query);
    }
    refs.affixDropdown.classList.remove('is-currency');
    if (!query) {
      refs.affixDropdown.hidden = true;
      return;
    }
    const category = currentCard.category || activeSlotObj()?.category || '';
    const params = new URLSearchParams({
      q: query,
      limit: '18',
      includeAffixes: '1',
    });
    if (category) params.set('category', category);
    if (currentCard.baseName && poolOnlyAffix) {
      params.set('baseName', currentCard.baseName);
      params.set('limitBaseType', '1');
      params.set('availableOnly', '1');
    }
    if (activeAffixBucket === 'prefixes') params.set('affixType', 'prefix');
    if (activeAffixBucket === 'suffixes') params.set('affixType', 'suffix');
    try {
      const res = await api('/api/trade/stats/search?' + params.toString());
      if (seq !== affixSeq) return;
      renderAffixDropdown(res?.options ?? res?.items ?? []);
    } catch {
      if (seq === affixSeq) refs.affixDropdown.hidden = true;
    }
  }

  async function ensureCardAffixSlug(catalog) {
    const direct = resolveAffixSlugForCard(currentCard, catalog?.gearSlugs ?? []);
    if (direct) return direct;
    const baseName = String(currentCard?.baseName ?? '').trim();
    if (!baseName) return '';
    const category = String(currentCard?.category ?? '').trim();
    const cacheKey = `${category}|${baseName.toLowerCase()}`;
    if (baseSlugCache.has(cacheKey)) {
      const cachedSlug = baseSlugCache.get(cacheKey);
      if (cachedSlug) currentCard.affixSlug = cachedSlug;
      return cachedSlug;
    }
    try {
      const params = new URLSearchParams({ q: baseName });
      if (category) params.set('category', category);
      const res = await api('/api/trade/bases?' + params.toString());
      const items = Array.isArray(res?.items) ? res.items : (Array.isArray(res?.bases) ? res.bases : []);
      const lower = baseName.toLowerCase();
      const exact = items.find(b => String(b?.baseName || b?.name || '').trim().toLowerCase() === lower && b?.slug);
      const resolved = exact?.slug ? String(exact.slug) : '';
      baseSlugCache.set(cacheKey, resolved);
      if (resolved && String(currentCard?.baseName ?? '').trim().toLowerCase() === lower) {
        currentCard.affixSlug = resolved;
      }
      return resolved;
    } catch {
      return '';
    }
  }

  async function searchCurrencies(q) {
    const seq = ++currencySeq;
    refs.affixDropdown.classList.add('is-currency');
    if (!currencyCatalogCache) {
      refs.affixDropdown.replaceChildren(make('div', 'ewb-mod-empty', t('正在读取通货分类目录…', '正在讀取通貨分類目錄…', 'Loading currency catalog…')));
      refs.affixDropdown.hidden = !affixResultsOpen;
    }
    try {
      const catalog = await ensureCurrencyCatalog();
      if (seq !== currencySeq || addModMode !== 'currency') return;
      const slug = await ensureCardAffixSlug(catalog);
      if (seq !== currencySeq || addModMode !== 'currency') return;
      renderCurrencyCategoryPills(catalog, slug);
      filterAndRenderCurrencies(q, catalog);
    } catch {
      if (seq === currencySeq) {
        refs.affixDropdown.replaceChildren(make('div', 'ewb-mod-empty', t('读取通货目录失败。', '讀取通貨目錄失敗。', 'Failed to load currency catalog.')));
        refs.affixDropdown.hidden = !affixResultsOpen;
      }
    }
  }

  function addModFromCurrencyAndClose(mod) {
    currentCard[mod.bucket].push(mod);
    affixResultsOpen = false;
    selectedCurrencyId = '';
    refs.affixDropdown.hidden = true;
    refs.affixSearchInput.value = '';
    markDirty();
    renderModGroups();
    renderCardMeta();
  }

  function renderCurrencyOutcomeRow(resItem, cur, curName, extra = {}) {
    const l = lang();
    const mod = createModFromCurrencyResult(resItem, {
      subKind: cur.subKind,
      pool: resItem.pool || extra.pool || cur.subKind,
      names: cur.names,
      label: curName,
    }, l);
    const row = make('button', 'ewb-cur-outcome-btn');
    row.type = 'button';
    const badges = make('span', 'ewb-cur-outcome-badges');
    const posBadge = make('span', 'affix-tag', mod.bucket === 'prefixes' ? t('前', '前', 'P') : mod.bucket === 'suffixes' ? t('後', '後', 'S') : t('词', '詞', 'M'));
    posBadge.dataset.tagKey = mod.bucket === 'prefixes' ? 'prefix' : mod.bucket === 'suffixes' ? 'suffix' : 'implicit';
    badges.append(posBadge);
    if (resItem.tier != null) {
      const tBadge = make('span', 'affix-tier', `T${resItem.tier}`);
      tBadge.dataset.tierTone = resItem.tier === 1 ? 'top' : (Number(resItem.tier) <= 3 ? 'high' : 'mid');
      badges.append(tBadge);
    }
    if (resItem.pool === 'desecrated') {
      const dBadge = make('span', 'affix-tag is-desecrated', t('亵渎', '褻瀆', 'Desec.'));
      badges.append(dBadge);
    }
    if (mod.isHybrid) {
      const hb = make('span', 'affix-tag is-hybrid', hybridLabelForBucket(mod.bucket));
      hb.dataset.tagKey = 'hybrid';
      badges.append(hb);
    }
    if (resItem.status === 'pending' || resItem.pending) {
      const pb = make('span', 'affix-tag is-warn', t('待核', '待核', 'Pending'));
      if (typeof resItem.pending === 'string' && resItem.pending.trim()) {
        pb.title = resItem.pending.trim();
        row.title = resItem.pending.trim();
      }
      badges.append(pb);
    }
    const rawPreview = renderModLineLocalized(mod).replace(/\n/g, ' / ');
    const txt = make('span', 'ewb-cur-outcome-text', mod.rangeText ? `${rawPreview} (${mod.rangeText})` : rawPreview);
    const metaRight = make('span', 'ewb-cur-outcome-right');
    if (Number.isFinite(resItem.totalShare) && resItem.totalShare > 0) {
      const pct = resItem.totalShare * 100;
      metaRight.append(make('span', 'ewb-cur-weight', `${pct < 0.1 ? pct.toFixed(2) : pct.toFixed(1)}%`));
    }
    metaRight.append(make('span', 'ewb-cur-add-pill', extra.isRef ? t('＋ 参考加入', '＋ 參考加入', '+ Add') : t('＋ 加入', '＋ 加入', '+ Add')));
    row.append(badges, txt, metaRight);
    row.addEventListener('click', event => {
      event.stopPropagation();
      if (extra.expectedSlug != null) {
        const liveSlug = resolveAffixSlugForCard(currentCard, extra.gearSlugs ?? currencyCatalogCache?.gearSlugs ?? []);
        const liveIlvl = effectiveCardIlvl();
        if (!extra.expectedSlug || liveSlug !== extra.expectedSlug || liveIlvl !== extra.expectedIlvl) {
          currencySeq++;
          selectedCurrencyId = '';
          searchCurrencies(refs.affixSearchInput.value);
          return;
        }
      }
      addModFromCurrencyAndClose(mod);
    });
    return row;
  }

  function renderPoolOutcomes(outcomeBox, cur, curName, scope, extra = {}) {
    const l = lang();
    const isBlocked = scope.status === 'blocked';
    if (isBlocked) {
      const warn = make('div', 'ewb-cur-warn', t(
        `当前物等 ${scope.requestedIlvl} 超出该通货上限 ${scope.maxLevel}（不可直接使用）。以下展示物等 ${scope.maxLevel} 的参考词池：`,
        `目前物等 ${scope.requestedIlvl} 超出該通貨上限 ${scope.maxLevel}（不可直接使用）。以下展示物等 ${scope.maxLevel} 的參考詞池：`,
        `Item level ${scope.requestedIlvl} exceeds max ${scope.maxLevel}. Showing reference pool at iLvl ${scope.maxLevel}:`,
      ));
      outcomeBox.append(warn);
    }

    const activePool = isBlocked ? (scope.referencePool ?? {}) : scope;
    const exclusiveRows = Array.isArray(activePool.exclusiveRows) ? activePool.exclusiveRows : [];
    const normalRows = Array.isArray(activePool.rows) ? activePool.rows : [];
    const allRows = [...exclusiveRows, ...normalRows];

    if (!allRows.length) {
      outcomeBox.append(make('div', 'ewb-cur-info', t('当前部位和物等下没有可选词条。', '目前部位和物等下沒有可選詞綴。', 'No matching mods in pool for this slot and iLvl.')));
      return;
    }

    const toolbar = make('div', 'ewb-cur-pool-bar');
    const sideRow = make('div', 'ewb-cur-pool-sides');
    const poolSearch = make('input', 'ewb-cur-pool-filter');
    poolSearch.type = 'search';
    poolSearch.placeholder = t('筛选词池内词缀（简/繁/EN）…', '篩選詞池內詞綴（簡/繁/EN）…', 'Filter pool mods…');
    poolSearch.addEventListener('click', event => event.stopPropagation());

    const notes = [];
    if (exclusiveRows.length) notes.push(t(`含 ${exclusiveRows.length} 条专属亵渎`, `含 ${exclusiveRows.length} 條專屬褻瀆`, `${exclusiveRows.length} exclusive`));
    if (scope.minLevel > 1) notes.push(t(`最低词缀等级 ≥ ${scope.minLevel}`, `最低詞綴等級 ≥ ${scope.minLevel}`, `min lvl ${scope.minLevel}`));
    if (scope.forcedSide) notes.push(scope.forcedSide === 'prefix' ? t('仅限前缀', '僅限前綴', 'Prefix only') : t('仅限后缀', '僅限後綴', 'Suffix only'));
    const noteEl = notes.length ? make('span', 'ewb-cur-pool-note', notes.join(' · ')) : null;

    const listEl = make('div', 'ewb-cur-pool-list');
    let sideFilter = scope.forcedSide || '';
    let showLimit = 24;

    const renderList = () => {
      sideRow.replaceChildren();
      const preCount = allRows.filter(r => r.affixType === 'prefix').length;
      const sufCount = allRows.filter(r => r.affixType === 'suffix').length;
      const sideDefs = [
        ['', t(`全部 ${allRows.length}`, `全部 ${allRows.length}`, `All ${allRows.length}`)],
        ['prefix', t(`前缀 ${preCount}`, `前綴 ${preCount}`, `P ${preCount}`)],
        ['suffix', t(`后缀 ${sufCount}`, `後綴 ${sufCount}`, `S ${sufCount}`)],
      ];
      for (const [val, lbl] of sideDefs) {
        if (val && !allRows.some(r => r.affixType === val)) continue;
        const b = make('button', 'ewb-cur-side-pill' + (sideFilter === val ? ' is-active' : ''), lbl);
        b.type = 'button';
        b.addEventListener('click', event => {
          event.stopPropagation();
          sideFilter = val;
          showLimit = 24;
          renderList();
        });
        sideRow.append(b);
      }

      const qTerms = poolSearch.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const matched = allRows.filter(row => {
        if (sideFilter && row.affixType !== sideFilter) return false;
        if (!qTerms.length) return true;
        const hay = [
          row.templates?.cn,
          row.templates?.tw,
          row.templates?.en,
          row.pobGroup,
          ...(row.families ?? []),
        ].filter(Boolean).join(' ').toLowerCase();
        return qTerms.every(term => hay.includes(term));
      });

      listEl.replaceChildren();
      if (!matched.length) {
        listEl.append(make('div', 'ewb-mod-empty', t('没有匹配的词池词条。', '沒有符合的詞池詞綴。', 'No matching pool mods.')));
        return;
      }
      for (const row of matched.slice(0, showLimit)) {
        listEl.append(renderCurrencyOutcomeRow(row, cur, curName, {
          isRef: isBlocked,
          expectedSlug: extra.expectedSlug,
          expectedIlvl: extra.expectedIlvl,
          gearSlugs: extra.gearSlugs,
        }));
      }
      if (matched.length > showLimit) {
        const moreBtn = make('button', 'button ewb-cur-more-btn', t(
          `展开更多 (+${matched.length - showLimit})`,
          `展開更多 (+${matched.length - showLimit})`,
          `Show more (+${matched.length - showLimit})`,
        ));
        moreBtn.type = 'button';
        moreBtn.addEventListener('click', event => {
          event.stopPropagation();
          showLimit += 36;
          renderList();
        });
        listEl.append(moreBtn);
      }
    };

    poolSearch.addEventListener('input', event => {
      event.stopPropagation();
      showLimit = 24;
      renderList();
    });

    toolbar.append(sideRow, poolSearch);
    if (noteEl) toolbar.append(noteEl);
    outcomeBox.append(toolbar, listEl);
    renderList();
  }

  function renderCurrencyDropdown(items, catalog, slug) {
    refs.affixDropdown.replaceChildren();
    if (!affixResultsOpen) {
      refs.affixDropdown.hidden = true;
      return;
    }
    const l = lang();
    const ilvl = effectiveCardIlvl();
    const gearSlugs = catalog?.gearSlugs ?? [];
    const unresolvedMultiSlug = !slug && (() => {
      const cat = String(currentCard?.category ?? '').trim();
      if (!cat) return true;
      return gearSlugs.filter(s => s?.cat === cat && s?.slug).length !== 1;
    })();

    if (unresolvedMultiSlug) {
      refs.affixDropdown.append(make('div', 'ewb-cur-warn', t(
        '当前底材尚未匹配到具体子类型词池（如护甲 / 闪避 / 护盾胸甲），请先在上方选择具体底材后再查看定向或随机词池。',
        '目前底材尚未匹配到具體子類型詞池（如護甲 / 閃避 / 護盾胸甲），請先在上方選擇具體底材後再查看定向或隨機詞池。',
        'This base has not resolved to a specific affix pool yet. Select a concrete base above before adding pool/directed currency mods.',
      )));
    }

    if (!items.length) {
      const emptyBox = make('div', 'ewb-cur-info');
      emptyBox.append(make('div', '', slotOnlyCurrency && slug
        ? t('当前部位和筛选条件下没有匹配的通货。', '目前部位和篩選條件下沒有符合的通貨。', 'No currencies match this slot and filter.')
        : t('没有匹配的通货。', '沒有符合的通貨。', 'No matching currencies.')));
      if (slotOnlyCurrency && slug) {
        const showAllBtn = make('button', 'button ewb-mini-btn', t('显示全部通货', '顯示全部通貨', 'Show all currencies'));
        showAllBtn.type = 'button';
        showAllBtn.addEventListener('click', event => {
          event.stopPropagation();
          slotOnlyCurrency = false;
          if (refs.slotOnlyCurCb) refs.slotOnlyCurCb.checked = false;
          renderCurrencyCategoryPills(catalog, slug);
          filterAndRenderCurrencies(refs.affixSearchInput.value, catalog);
        });
        emptyBox.append(showAllBtn);
      }
      refs.affixDropdown.append(emptyBox);
      refs.affixDropdown.hidden = false;
      return;
    }

    for (const cur of items) {
      const applicable = isCurrencyApplicable(cur, slug);
      const isExpanded = selectedCurrencyId === cur.id;
      const wrap = make('div', 'ewb-cur-hit' + (isExpanded ? ' is-expanded' : '') + (!applicable ? ' is-ineligible' : ''));
      const head = make('button', 'ewb-cur-hit-main');
      head.type = 'button';
      if (cur.artMode === 'reveal') {
        head.append(make('span', 'ewb-cur-art is-reveal', t('揭', '揭', 'R')));
      } else {
        const iconNames = [cur.iconName, cur.names?.en].filter(Boolean);
        head.append(art(iconNames, 'ewb-cur-art', '通'));
      }
      const body = make('div', 'ewb-cur-hit-body');
      const meta = make('div', 'ewb-cur-meta');
      const name = pickLocalText(cur.names, l, cur.id || '');
      meta.append(make('strong', '', name));

      const catBadge = make('span', 'affix-tag ewb-cur-subkind', currencySubKindLabel(cur.subKind));
      catBadge.dataset.subkind = cur.subKind;
      meta.append(catBadge);

      const poolMode = cur.rules?.poolMode;
      const modeHint = !slug && poolMode !== 'state_only'
        ? t('需先选底材', '需先選底材', 'Pick base')
        : !applicable
          ? t('不适用此部位', '不適用此部位', 'Wrong slot')
          : poolMode === 'directed'
            ? t('定向', '定向', 'Directed')
            : (poolMode === 'normal' || poolMode === 'normal_and_desecrated' || poolMode === 'desecrated_only')
              ? t('词池', '詞池', 'Pool')
              : cur.subKind === 'omen'
                ? t('辅助', '輔助', 'Omen')
                : t('状态', '狀態', 'State');
      const modeBadge = make('span', 'ewb-cur-mode-pill' + ((!applicable || (!slug && poolMode !== 'state_only')) ? ' is-muted' : poolMode === 'directed' ? ' is-directed' : ''), modeHint);
      meta.append(modeBadge);
      body.append(meta);

      const desc = currencyStatLines(cur.statsByLang, l)[0] || '';
      if (desc) body.append(make('div', 'ewb-cur-desc', desc));

      const chev = make('span', 'ewb-cur-chev', isExpanded ? '▾' : '▸');
      head.append(body, chev);

      const outcomeBox = make('div', 'ewb-cur-outcomes');
      outcomeBox.hidden = true;

      const renderUnresolvedPoolWarning = () => {
        outcomeBox.replaceChildren(make('div', 'ewb-cur-warn', t(
          '无法确定当前底材的词缀池（避免错误套用其他部位词池）。请先在上方选择具体底材。',
          '無法確定目前底材的詞綴池（避免錯誤套用其他部位詞池）。請先在上方選擇具體底材。',
          'Cannot determine the affix pool for this base. Select a concrete base item above first.',
        )));
        if (cur.subKind === 'omen') {
          const lines = currencyStatLines(cur.statsByLang, l);
          if (lines.length) {
            const info = make('div', 'ewb-cur-info');
            info.append(make('strong', '', t('辅助预兆说明', '輔助預兆說明', 'Omen effect')));
            for (const ln of lines.slice(0, 4)) info.append(make('div', '', ln));
            outcomeBox.append(info);
          }
        }
      };

      const loadOutcomes = async () => {
        outcomeBox.hidden = false;
        const reqSeq = currencySeq;
        const reqIlvl = effectiveCardIlvl();
        const isPureState = cur.rules?.poolMode === 'state_only';
        if (!slug && !isPureState) {
          renderUnresolvedPoolWarning();
          return;
        }
        outcomeBox.replaceChildren(make('div', 'ewb-mod-empty', t('正在读取当前部位可用词条…', '正在讀取目前部位可用詞綴…', 'Loading outcomes for this slot…')));
        try {
          const cacheKey = `${cur.id}|${slug}|${reqIlvl}`;
          let detail = currencyDetailCache.get(cacheKey);
          if (!detail) {
            const qp = new URLSearchParams({ id: cur.id, ilvl: String(reqIlvl) });
            if (slug) qp.set('slug', slug);
            detail = await api('/api/encyclopedia/entry?' + qp.toString());
            currencyDetailCache.set(cacheKey, detail);
          }
          if (selectedCurrencyId !== cur.id || reqSeq !== currencySeq || effectiveCardIlvl() !== reqIlvl) return;
          const scope = detail?.craftScope;
          outcomeBox.replaceChildren();

          const scopeCheck = validateCurrencyScopeForCard(scope, slug);
          if (!scopeCheck.ok) {
            if (scopeCheck.reason === 'unresolved_base') {
              renderUnresolvedPoolWarning();
              return;
            }
            const appSlugs = scopeCheck.applicableSlugs ?? [];
            const box = make('div', 'ewb-cur-info');
            box.append(make('div', '', t(
              '该通货不适用于当前装备部位。',
              '該通貨不適用於目前裝備部位。',
              'This currency does not apply to the current gear slot.',
            )));
            if (appSlugs.length) {
              const chipRow = make('div', 'ewb-cur-slot-chips');
              for (const s of appSlugs.slice(0, 6)) {
                chipRow.append(make('span', 'affix-tag is-muted', currencySlotLabel(s, gearSlugs)));
              }
              if (appSlugs.length > 6) chipRow.append(make('span', 'affix-tag is-muted', `+${appSlugs.length - 6}`));
              box.append(chipRow);
            }
            outcomeBox.append(box);
            return;
          }

          if (scope?.mode === 'directed') {
            const results = scope?.selectedResults ?? [];
            if (!results.length) {
              outcomeBox.append(make('div', 'ewb-cur-info', t(
                '该通货在当前部位暂无已核实的定向词条。',
                '該通貨在目前部位暫無已核實的定向詞綴。',
                'No verified deterministic outcomes for this slot.',
              )));
              return;
            }
            for (const resItem of results) {
              outcomeBox.append(renderCurrencyOutcomeRow(resItem, cur, name, {
                pool: scope.pool || cur.subKind,
                expectedSlug: scopeCheck.selectedSlug,
                expectedIlvl: reqIlvl,
                gearSlugs,
              }));
            }
            return;
          }

          if (scope?.mode === 'pool') {
            renderPoolOutcomes(outcomeBox, cur, name, scope, {
              expectedSlug: scopeCheck.selectedSlug,
              expectedIlvl: reqIlvl,
              gearSlugs,
            });
            return;
          }

          // Case C: state_only / auxiliary omen
          const lines = currencyStatLines(scope?.summaryByLang ?? cur.statsByLang, l);
          const info = make('div', 'ewb-cur-info');
          info.append(make('strong', '', cur.subKind === 'omen'
            ? t('辅助预兆（不直接新增词缀）', '輔助預兆（不直接新增詞綴）', 'Auxiliary Omen (does not directly add a mod)')
            : t('状态 / 数值类通货（不直接新增词缀）', '狀態 / 數值類通貨（不直接新增詞綴）', 'State / utility currency (does not directly add a mod)')));
          for (const ln of lines.slice(0, 4)) {
            info.append(make('div', '', ln));
          }
          outcomeBox.append(info);
        } catch {
          if (selectedCurrencyId === cur.id) {
            outcomeBox.replaceChildren(make('div', 'ewb-cur-warn', t('读取通货词条失败。', '讀取通貨詞綴失敗。', 'Failed to load currency outcomes.')));
          }
        }
      };

      head.addEventListener('click', event => {
        event.stopPropagation();
        if (selectedCurrencyId === cur.id && !outcomeBox.hidden) {
          selectedCurrencyId = '';
          wrap.classList.remove('is-expanded');
          chev.textContent = '▸';
          outcomeBox.hidden = true;
          return;
        }
        // Collapse previously expanded item cleanly
        for (const prev of refs.affixDropdown.querySelectorAll('.ewb-cur-hit.is-expanded')) {
          prev.classList.remove('is-expanded');
          const pc = prev.querySelector('.ewb-cur-chev');
          if (pc) pc.textContent = '▸';
          const po = prev.querySelector('.ewb-cur-outcomes');
          if (po) po.hidden = true;
        }
        selectedCurrencyId = cur.id;
        wrap.classList.add('is-expanded');
        chev.textContent = '▾';
        loadOutcomes();
      });

      wrap.append(head, outcomeBox);
      refs.affixDropdown.append(wrap);
      if (isExpanded) loadOutcomes();
    }
    refs.affixDropdown.hidden = false;
  }

  function renderAffixDropdown(options) {
    refs.affixDropdown.replaceChildren();
    if (!options.length || !affixResultsOpen) {
      refs.affixDropdown.hidden = true;
      return;
    }
    for (const hit of options) {
      const itemWrap = make('div', 'ewb-affix-hit');
      const addRow = make('button', 'ewb-affix-hit-main');
      addRow.type = 'button';
      const group = hit.affixType || hit.slotInfo?.affixType || hit.tierLadder?.affixType || hit.group || '';
      const targetBucket = activeAffixBucket !== 'auto'
        ? activeAffixBucket
        : (group === 'prefix' ? 'prefixes' : group === 'suffix' ? 'suffixes' : (hit.domain === 'implicit' ? 'implicits' : 'others'));
      const isHybridHit = Boolean((hit.parts?.length ?? 0) > 1 || hit.isHybrid);
      const badgeText = targetBucket === 'prefixes' ? t('前', '前', 'P')
        : targetBucket === 'suffixes' ? t('後', '後', 'S')
          : targetBucket === 'implicits' ? t('基', '基', 'I') : t('词', '詞', 'M');
      const badge = make('span', 'affix-tag', badgeText);
      badge.dataset.tagKey = targetBucket === 'prefixes' ? 'prefix' : targetBucket === 'suffixes' ? 'suffix' : 'implicit';
      addRow.append(badge);
      if (isHybridHit) {
        const hyb = make('span', 'affix-tag is-hybrid', hybridLabelForBucket(targetBucket));
        hyb.dataset.tagKey = 'hybrid';
        addRow.append(hyb);
      }
      const text = isHybridHit && hit.parts?.length
        ? hit.parts.map(p => pickLocalText(p.texts, lang(), p.text || '')).filter(Boolean).join(' / ')
        : pickLocalText(hit.texts, lang(), hit.text || hit.id || '');
      addRow.append(make('span', '', text));
      addRow.addEventListener('click', () => {
        const mod = createModFromSearchHit(hit, targetBucket, lang());
        currentCard[targetBucket].push(mod);
        affixResultsOpen = false;
        refs.affixDropdown.hidden = true;
        refs.affixSearchInput.value = '';
        markDirty();
        renderModGroups();
        renderCardMeta();
      });
      itemWrap.append(addRow);

      const tiers = equipmentRollTiers(hit);
      if (tiers.length) {
        const tierRow = make('div', 'ewb-affix-tier-row');
        for (const tr of tiers) {
          const range = tr.ranges.map(([lo, hi]) => lo === hi ? String(lo) : lo + '–' + hi).join(' / ');
          const chip = make('button', 'ewb-tier-chip', 'T' + tr.tier + ' ' + range);
          chip.type = 'button';
          chip.addEventListener('click', () => {
            const preset = tr.ranges.map(([, max]) => max);
            const mod = createModFromSearchHit(hit, targetBucket, lang(), preset);
            mod.tier = tr.tier;
            mod.rangeText = range;
            currentCard[targetBucket].push(mod);
            affixResultsOpen = false;
            refs.affixDropdown.hidden = true;
            refs.affixSearchInput.value = '';
            markDirty();
            renderModGroups();
            renderCardMeta();
          });
          tierRow.append(chip);
        }
        itemWrap.append(tierRow);
      }
      refs.affixDropdown.append(itemWrap);
    }
    refs.affixDropdown.hidden = false;
  }

  async function runSimulation() {
    if (!renderValidationAndPreview()) return;
    const build = currentBuild();
    const slot = activeSlotObj();
    const skill = activeSkillObj();
    const synth = validateAndSynthesizePobItem(currentCard);
    if (!build || !slot || !skill?.enabled || !synth.ok) {
      renderValidationAndPreview();
      return;
    }
    const ackGateKey = build.slotGate?.required && ackGateChecked && build.slotGate?.gateKey
      ? build.slotGate.gateKey
      : undefined;

    simBusy = true;
    const seq = ++simSeq;
    renderValidationAndPreview();
    refs.simOutput.replaceChildren(make('div', 'ewb-sim-placeholder', t('正在调用 PoB2 引擎无损试算…', '正在呼叫 PoB2 引擎無損試算…', 'Running PoB2 what-if simulation…')));
    if (refs.simPanelWrap) {
      refs.simPanelWrap.replaceChildren(make('div', 'ewb-sim-placeholder', t('正在调用 PoB2 引擎无损试算…', '正在呼叫 PoB2 引擎無損試算…', 'Running PoB2 what-if simulation…')));
    }
    try {
      const payload = {
        slot: build.slot,
        revision: build.slotRevision,
        position: slot.name,
        ...(slot.isJewel ? { mode: addingJewel ? 'add-jewel' : 'replace-jewel' } : {}),
        skill: skill.key,
        itemText: synth.itemText,
        category: currentCard.category || slot.category || inferCategoryFromSlotOrItem(slot.name, slot.equipped),
        baseName: currentCard.baseName,
        rarity: currentCard.rarity,
        ...(ackGateKey ? { ackGateKey } : {}),
      };
      if (currentCard.sourceKind === 'history' && !currentCard.dirty && currentCard.sourceId) {
        delete payload.itemText;
        payload.recordId = currentCard.sourceId;
      }
      const result = await api('/api/equipment/simulate-card', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (seq !== simSeq || !dialog?.open) return;
      if (build !== currentBuild() || result.position !== slot.name || result.skill !== skill.key) {
        throw new Error(t('配装或技能已变更，请重新打开工作台。', '配裝或技能已變更，請重新開啟工作台。', 'Build or skill changed. Reopen the workbench.'));
      }
      lastResult = result;
      renderSimOutput();
      setRightPanelTab('panel');
    } catch (err) {
      if (seq !== simSeq) return;
      const msg = err.message || 'PoB2 试算失败。';
      refs.simOutput.replaceChildren(make('p', 'notice', msg));
      if (refs.simPanelWrap) refs.simPanelWrap.replaceChildren(make('p', 'notice', msg));
      setRightPanelTab('panel');
    } finally {
      if (seq === simSeq) {
        simBusy = false;
        renderValidationAndPreview();
      }
    }
  }

  function ensureDialog() {
    if (dialog) return dialog;
    dialog = make('dialog', 'equip-workbench');
    dialog.setAttribute('aria-labelledby', 'ewb-title');

    // Header
    const header = make('div', 'ewb-header');
    const titleBox = make('div', 'ewb-header-main');
    const title = make('h2', '', t('装备卡编辑与 PoB2 试穿', '裝備卡編輯與 PoB2 試穿', 'Equipment Card Workbench'));
    title.id = 'ewb-title';
    refs.baseline = make('p', 'ewb-baseline');
    titleBox.append(title, refs.baseline);

    const headerControls = make('div', 'ewb-header-controls');
    const skillLabel = make('div', 'ewb-skill-field');
    skillLabel.append(make('span', '', t('试算技能', '試算技能', 'Skill')));
    const picker = make('div', 'ewb-skill-picker');
    refs.skillTrigger = make('button', 'ewb-skill-trigger');
    refs.skillTrigger.type = 'button';
    refs.skillTrigger.setAttribute('aria-haspopup', 'listbox');
    refs.skillTrigger.setAttribute('aria-expanded', 'false');
    refs.skillTrigger.addEventListener('click', event => {
      event.stopPropagation();
      setSkillMenuOpen(!skillMenuOpen);
    });
    refs.skillMenu = make('div', 'ewb-skill-menu');
    refs.skillMenu.setAttribute('role', 'listbox');
    refs.skillMenu.hidden = true;
    picker.append(refs.skillTrigger, refs.skillMenu);
    skillLabel.append(picker);

    const closeBtn = make('button', 'button icon-button', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', t('关闭', '關閉', 'Close'));
    closeBtn.addEventListener('click', () => dialog.close());
    headerControls.append(skillLabel, closeBtn);
    header.append(titleBox, headerControls);

    // Top Strip: Compact horizontal slot bar + Gate + Primary Simulate button
    const topStrip = make('div', 'ewb-top-strip');
    refs.slotStrip = make('div', 'ewb-slot-strip');
    const topRight = make('div', 'ewb-top-right');
    refs.gateBox = make('div', 'ewb-gate-box');
    refs.simBtnLeft = make('button', 'button primary ewb-sim-cta', t('试算换装与面板', '試算換裝與面板', 'Simulate swap'));
    refs.simBtnLeft.type = 'button';
    refs.simBtnLeft.addEventListener('click', runSimulation);
    topRight.append(refs.gateBox, refs.simBtnLeft);
    topStrip.append(refs.slotStrip, topRight);

    // Compact 1-row simulation KPI strip directly above the cards
    refs.simOutput = make('div', 'ewb-sim-strip');
    refs.simOutput.setAttribute('aria-live', 'polite');

    // Body 3-column grid: Left (Worn Card) | Center (Editable Card) | Right (Candidates)
    const grid = make('div', 'ewb-grid');

    // Left Column: Currently Equipped Card
    const leftCol = make('section', 'ewb-col ewb-col-left');
    const equippedHead = make('div', 'ewb-section-head');
    refs.equippedTitle = make('h3', '', t('当前穿戴', '目前穿戴', 'Currently equipped'));
    equippedHead.append(refs.equippedTitle);
    refs.equippedCardWrap = make('div', 'ewb-equipped-card-wrap');
    leftCol.append(equippedHead, refs.equippedCardWrap);

    // Center Column: Editable Equipment Card (styled as an authentic PoE2 item card)
    const centerCol = make('section', 'ewb-col ewb-col-center');
    const centerHead = make('div', 'ewb-section-head');
    const centerTitleWrap = make('div', 'ewb-title-inline');
    centerTitleWrap.append(make('h3', '', t('自定义装备卡', '自訂裝備卡', 'Editable Card')));
    refs.sourceBadge = make('span', 'ewb-source-badge');
    centerTitleWrap.append(refs.sourceBadge);

    const centerActions = make('div', 'ewb-card-actions');
    const importBtn = make('button', 'button ewb-mini-btn', t('从当前导入', '從目前匯入', 'Copy equipped'));
    refs.importBtn = importBtn;
    importBtn.type = 'button';
    importBtn.addEventListener('click', () => {
      const slot = activeSlotObj();
      if (!slot?.equipped) return onNotice?.(t('当前栏位为空。', '目前欄位為空。', 'Current slot is empty.'));
      currentCard = cardFromEquippedItem(slot.equipped, slot.name, lang());
      selectedCandidateKey = '';
      invalidateResult();
      renderEditor();
      renderEquippedPreview();
    });
    const clearBtn = make('button', 'button ewb-mini-btn', t('清空词条', '清空詞綴', 'Clear mods'));
    clearBtn.type = 'button';
    clearBtn.addEventListener('click', () => {
      currentCard.implicits = [];
      currentCard.prefixes = [];
      currentCard.suffixes = [];
      currentCard.others = [];
      markDirty();
      renderModGroups();
      renderCardMeta();
    });
    const toTradeBtn = make('button', 'button ewb-mini-btn', t('转入市集 ↗', '轉入市集 ↗', 'To Trade ↗'));
    toTradeBtn.type = 'button';
    toTradeBtn.addEventListener('click', () => {
      if (!onOpenTradeForCard) return;
      const item = buildTradeItemFromCard(currentCard);
      const slotName = activeSlotName;
      dialog.close();
      onOpenTradeForCard(item, slotName);
    });
    refs.simBtnTop = make('button', 'button primary ewb-mini-btn', t('试算', '試算', 'Sim'));
    refs.simBtnTop.type = 'button';
    refs.simBtnTop.addEventListener('click', runSimulation);
    centerActions.append(importBtn, clearBtn, toTradeBtn, refs.simBtnTop);
    centerHead.append(centerTitleWrap);

    refs.editCard = make('article', 'panel ewb-edit-card');
    const editCardHead = make('div', 'ewb-edit-card-head');
    refs.editCardArt = make('div', 'ewb-card-art');
    const editCardMetaHead = make('div', 'ewb-edit-card-head-main');
    refs.editCardTitle = make('strong', 'ewb-edit-card-title', '');
    refs.editCardSub = make('small', 'ewb-edit-card-sub', '');
    editCardMetaHead.append(refs.editCardTitle, refs.editCardSub);
    editCardHead.append(refs.editCardArt, editCardMetaHead);

    // Metadata editor
    const metaForm = make('div', 'ewb-meta-form');
    const rField = make('label', 'ewb-field');
    rField.append(make('span', '', t('稀有度', '稀有度', 'Rarity')));
    refs.raritySelect = make('select');
    for (const [val, cn, tw, en] of RARITY_OPTIONS) refs.raritySelect.add(new Option(t(cn, tw, en), val));
    refs.raritySelect.addEventListener('change', () => {
      baseSeq++;
      if (currentCard.rarity === 'UNIQUE' || refs.raritySelect.value === 'UNIQUE') {
        currentCard = emptyCard(currentCard.category, refs.raritySelect.value);
        selectedCandidateKey = '';
        renderEditor();
      }
      currentCard.rarity = refs.raritySelect.value;
      markDirty();
    });
    rField.append(refs.raritySelect);

    const bField = make('div', 'ewb-field ewb-field-base ewb-anchor');
    const bHead = make('div', 'ewb-field-head');
    bHead.append(make('span', '', t('底材 / 暗金名', '底材 / 暗金名', 'Base / Unique')));
    refs.baseHint = make('small', 'ewb-field-hint');
    bHead.append(refs.baseHint);
    refs.baseInput = make('input');
    refs.baseInput.type = 'text';
    refs.baseInput.placeholder = t('输入简/繁/EN 搜索底材或暗金', '輸入簡/繁/EN 搜尋底材或暗金', 'Search base or unique name…');
    refs.baseInput.addEventListener('focus', () => {
      baseResultsOpen = true;
      searchBases(refs.baseInput.value);
    });
    refs.baseInput.addEventListener('input', () => {
      baseSeq++;
      currencySeq++;
      selectedCurrencyId = '';
      refs.baseDropdown.hidden = true;
      refs.baseDropdown.replaceChildren();
      currentCard.baseName = '';
      currentCard.baseLocalized = '';
      currentCard.affixSlug = '';
      refs.baseHint.textContent = t('请选择下拉列表中的底材', '請選擇下拉列表中的底材', 'Select a base from the list');
      baseResultsOpen = true;
      markDirty();
      clearTimeout(baseSearchTimer);
      baseSearchTimer = setTimeout(() => searchBases(refs.baseInput.value), 180);
    });
    refs.baseInput.addEventListener('blur', () => setTimeout(() => { baseResultsOpen = false; refs.baseDropdown.hidden = true; }, 160));
    refs.baseDropdown = make('div', 'ewb-dropdown');
    refs.baseDropdown.hidden = true;
    bField.append(bHead, refs.baseInput, refs.baseDropdown);

    const tField = make('label', 'ewb-field ewb-field-title');
    tField.append(make('span', '', t('名称（可选）', '名稱（可選）', 'Name (opt)')));
    refs.titleInput = make('input');
    refs.titleInput.type = 'text';
    refs.titleInput.addEventListener('input', () => { currentCard.title = refs.titleInput.value; markDirty(); });
    tField.append(refs.titleInput);

    const ilvlField = make('label', 'ewb-field ewb-field-sm');
    ilvlField.append(make('span', '', t('物等', '物等', 'iLvl')));
    refs.ilvlInput = make('input');
    refs.ilvlInput.type = 'number';
    refs.ilvlInput.addEventListener('input', () => {
      const raw = refs.ilvlInput.value.trim();
      currentCard.itemLevel = raw === '' ? null : Number(raw);
      currencySeq++;
      markDirty();
      if (addModMode === 'currency') {
        if (affixResultsOpen && currencyCatalogCache) {
          filterAndRenderCurrencies(refs.affixSearchInput.value, currencyCatalogCache);
        } else {
          selectedCurrencyId = '';
          refs.affixDropdown.replaceChildren();
        }
      }
    });
    ilvlField.append(refs.ilvlInput);

    const qField = make('label', 'ewb-field ewb-field-sm');
    qField.append(make('span', '', t('品质 %', '品質 %', 'Q %')));
    refs.qualityInput = make('input');
    refs.qualityInput.type = 'number';
    refs.qualityInput.addEventListener('input', () => {
      currentCard.quality = refs.qualityInput.value === '' ? null : Number(refs.qualityInput.value);
      markDirty();
    });
    qField.append(refs.qualityInput);

    const sField = make('label', 'ewb-field ewb-field-sm');
    sField.append(make('span', '', t('插槽', '插槽', 'Sockets')));
    refs.socketsInput = make('input');
    refs.socketsInput.type = 'text';
    refs.socketsInput.placeholder = 'S S';
    refs.socketsInput.addEventListener('input', () => {
      currentCard.sockets = refs.socketsInput.value;
      markDirty();
    });
    sField.append(refs.socketsInput);

    const cField = make('label', 'ewb-check-inline');
    refs.corruptedCheck = make('input');
    refs.corruptedCheck.type = 'checkbox';
    refs.corruptedCheck.addEventListener('change', () => {
      currentCard.corrupted = refs.corruptedCheck.checked;
      markDirty();
    });
    cField.append(refs.corruptedCheck, make('span', '', t('已污染', '已汙染', 'Corrupted')));

    metaForm.append(rField, bField, tField, ilvlField, qField, sField, cField);

    // Unified Affix + Currency search panel
    const addPanel = make('div', 'ewb-add-panel ewb-anchor');
    const addTop = make('div', 'ewb-add-top');
    const modeTabs = make('div', 'segmented ewb-add-tabs');
    const tabAffix = make('button', 'active', t('搜词条', '搜詞綴', 'Affixes'));
    tabAffix.type = 'button';
    const tabCur = make('button', '', t('搜通货', '搜通貨', 'Currency'));
    tabCur.type = 'button';
    const poolLabel = make('label', 'ewb-check-inline');
    const poolCb = make('input');
    poolCb.type = 'checkbox';
    poolCb.checked = poolOnlyAffix;
    poolCb.addEventListener('change', () => {
      poolOnlyAffix = poolCb.checked;
      if (addModMode === 'affix' && refs.affixSearchInput.value.trim()) searchAffixes(refs.affixSearchInput.value);
    });
    poolLabel.append(poolCb, make('span', '', t('仅限当前词池', '僅限目前詞池', 'Pool only')));
    const slotOnlyCurLabel = make('label', 'ewb-check-inline');
    const slotOnlyCurCb = make('input');
    slotOnlyCurCb.type = 'checkbox';
    slotOnlyCurCb.checked = slotOnlyCurrency;
    slotOnlyCurCb.addEventListener('change', event => {
      event.stopPropagation();
      slotOnlyCurrency = slotOnlyCurCb.checked;
      selectedCurrencyId = '';
      if (currencyCatalogCache) {
        const slug = resolveAffixSlugForCard(currentCard, currencyCatalogCache.gearSlugs);
        renderCurrencyCategoryPills(currencyCatalogCache, slug);
        filterAndRenderCurrencies(refs.affixSearchInput.value, currencyCatalogCache);
      } else {
        searchCurrencies(refs.affixSearchInput.value);
      }
    });
    slotOnlyCurLabel.append(slotOnlyCurCb, make('span', '', t('仅看当前部位可用', '僅看目前部位可用', 'Slot only')));
    slotOnlyCurLabel.hidden = true;
    refs.slotOnlyCurCb = slotOnlyCurCb;

    const bucketSel = make('select', 'ewb-bucket-select');
    for (const [val, lbl] of [['auto', t('自动', '自動', 'Auto')], ['prefixes', t('前缀', '前綴', 'Prefix')], ['suffixes', t('后缀', '後綴', 'Suffix')], ['implicits', t('基底', '基底', 'Implicit')]]) {
      bucketSel.add(new Option(lbl, val));
    }
    bucketSel.addEventListener('change', () => {
      activeAffixBucket = bucketSel.value;
      if (addModMode === 'affix' && refs.affixSearchInput.value.trim()) searchAffixes(refs.affixSearchInput.value);
    });
    refs.currencyCats = make('div', 'ewb-cur-cats');
    refs.currencyCats.hidden = true;
    const setAddMode = mode => {
      addModMode = mode;
      tabAffix.classList.toggle('active', mode === 'affix');
      tabCur.classList.toggle('active', mode === 'currency');
      bucketSel.hidden = mode !== 'affix';
      poolLabel.hidden = mode !== 'affix';
      slotOnlyCurLabel.hidden = mode !== 'currency';
      refs.currencyCats.hidden = mode !== 'currency';
      selectedCurrencyId = '';
      refs.affixSearchInput.placeholder = mode === 'affix'
        ? t('搜索词缀并点选 T 阶加入卡片（简/繁/EN）…', '搜尋詞綴並點選 T 階加入卡片（簡/繁/EN）…', 'Search affixes & click a tier to add…')
        : t('搜索精华 / 合金 / 亵渎骸骨 / 通货（简/繁/EN）…', '搜尋精髓 / 合金 / 褻瀆骸骨 / 通貨（簡/繁/EN）…', 'Search essences / alloys / bones / currency…');
      affixResultsOpen = true;
      searchAffixes(refs.affixSearchInput.value);
    };
    tabAffix.addEventListener('click', () => setAddMode('affix'));
    tabCur.addEventListener('click', () => setAddMode('currency'));
    modeTabs.append(tabAffix, tabCur);
    addTop.append(modeTabs, poolLabel, slotOnlyCurLabel);

    const affixBar = make('div', 'ewb-affix-bar');
    refs.affixSearchInput = make('input');
    refs.affixSearchInput.type = 'search';
    refs.affixSearchInput.placeholder = t('搜索词缀并点选 T 阶加入卡片（简/繁/EN）…', '搜尋詞綴並點選 T 階加入卡片（簡/繁/EN）…', 'Search affixes & click a tier to add…');
    refs.affixSearchInput.addEventListener('input', () => {
      affixSeq++;
      currencySeq++;
      affixResultsOpen = true;
      if (addModMode === 'currency' && currencyCatalogCache) {
        selectedCurrencyId = '';
        filterAndRenderCurrencies(refs.affixSearchInput.value, currencyCatalogCache);
        return;
      }
      refs.affixDropdown.hidden = true;
      refs.affixDropdown.replaceChildren();
      clearTimeout(affixSearchTimer);
      affixSearchTimer = setTimeout(() => searchAffixes(refs.affixSearchInput.value), 180);
    });
    refs.affixSearchInput.addEventListener('focus', () => {
      if (addModMode === 'currency' || refs.affixSearchInput.value.trim()) {
        affixResultsOpen = true;
        searchAffixes(refs.affixSearchInput.value);
      }
    });
    refs.affixDropdown = make('div', 'ewb-dropdown ewb-affix-dropdown');
    refs.affixDropdown.hidden = true;
    affixBar.append(bucketSel, refs.affixSearchInput);
    addPanel.append(addTop, refs.currencyCats, affixBar, refs.affixDropdown);

    refs.validationBox = make('div', 'ewb-validation-box');
    refs.validationBox.hidden = true;
    refs.modGroupsWrap = make('div', 'ewb-mod-groups');

    const rawDetails = make('details', 'ewb-raw-details');
    rawDetails.append(make('summary', '', t('查看生成的 PoB2 英文装备文本', '查看生成的 PoB2 英文裝備文字', 'Preview generated PoB2 item text')));
    refs.rawPreview = make('pre', 'ewb-raw-pre');
    rawDetails.append(refs.rawPreview);

    refs.editCard.append(editCardHead, centerActions, metaForm, addPanel, refs.validationBox, refs.modGroupsWrap, rawDetails);
    centerCol.append(centerHead, refs.editCard);

    // Right Column: Tabbed Panel Diff / Affix Diff / Candidates
    const rightCol = make('section', 'ewb-col ewb-col-right');
    const rightTabs = make('div', 'segmented ewb-right-tabs');
    const mkRightTab = (label, onClick) => {
      const btn = make('button', 'ewb-right-tab');
      btn.type = 'button';
      const txt = make('span', '', label);
      const badge = make('span', 'ewb-tab-badge');
      badge.hidden = true;
      btn.append(txt, badge);
      btn.addEventListener('click', onClick);
      return { btn, badge };
    };
    const panelTab = mkRightTab(t('面板变化', '面板變化', 'Panel'), () => setRightPanelTab('panel'));
    const affixTab = mkRightTab(t('词条对比', '詞綴對比', 'Affixes'), () => setRightPanelTab('affix'));
    const candTab = mkRightTab(t('候选清单', '候選清單', 'List'), () => setRightPanelTab('candidates'));
    refs.rightTabPanel = panelTab.btn;
    refs.rightTabPanelBadge = panelTab.badge;
    refs.rightTabAffix = affixTab.btn;
    refs.rightTabAffixBadge = affixTab.badge;
    refs.rightTabCandidates = candTab.btn;
    refs.rightTabCandidatesBadge = candTab.badge;
    rightTabs.append(panelTab.btn, affixTab.btn, candTab.btn);

    refs.simPanelWrap = make('div', 'ewb-right-pane ewb-sim-panel-wrap');
    refs.simPanelWrap.setAttribute('aria-live', 'polite');
    refs.affixDiffWrap = make('div', 'ewb-right-pane ewb-affix-diff-wrap');
    refs.candidatesWrap = make('div', 'ewb-right-pane ewb-candidates-wrap');

    const rightHead = make('div', 'ewb-section-head');
    rightHead.append(make('h3', '', t('同类候选清单', '同類候選清單', 'Candidates')));
    const filterLabel = make('label', 'ewb-check-inline');
    const filterCb = make('input');
    filterCb.type = 'checkbox';
    filterCb.checked = filterSameSlot;
    filterCb.addEventListener('change', () => {
      filterSameSlot = filterCb.checked;
      renderCandidates();
    });
    filterLabel.append(filterCb, make('span', '', t('仅看当前部位', '僅看目前部位', 'Same slot only')));
    rightHead.append(filterLabel);

    const tabs = make('div', 'segmented ewb-cand-tabs');
    refs.tabHistory = make('button', 'active', t('游戏装备', '遊戲裝備', 'History'));
    refs.tabHistory.type = 'button';
    refs.tabHistory.addEventListener('click', () => { candidateTab = 'history'; renderCandidates(); });
    refs.tabWishlist = make('button', '', t('市集清单', '市集清單', 'Wishlist'));
    refs.tabWishlist.type = 'button';
    refs.tabWishlist.addEventListener('click', () => { candidateTab = 'wishlist'; renderCandidates(); });
    tabs.append(refs.tabHistory, refs.tabWishlist);

    refs.candidateList = make('div', 'ewb-cand-list');
    refs.candidatesWrap.append(rightHead, tabs, refs.candidateList);
    rightCol.append(rightTabs, refs.simPanelWrap, refs.affixDiffWrap, refs.candidatesWrap);

    grid.append(leftCol, centerCol, rightCol);
    dialog.append(header, topStrip, refs.simOutput, grid);

    dialog.addEventListener('click', event => {
      if (!event.target.closest('.ewb-add-panel')) {
        affixResultsOpen = false;
        refs.affixDropdown.hidden = true;
      }
      if (!event.target.closest('.ewb-skill-picker')) {
        setSkillMenuOpen(false);
      }
    });
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape' && skillMenuOpen) {
        event.preventDefault();
        event.stopPropagation();
        setSkillMenuOpen(false);
        refs.skillTrigger?.focus();
      }
    });
    dialog.addEventListener('close', () => {
      simSeq += 1;
      baseSeq++;
      affixSeq++;
      simBusy = false;
      if (tooltipEl && tooltipEl.parentNode === dialog) {
        hideTooltip?.();
        document.body.append(tooltipEl);
      }
    });

    document.body.append(dialog);
    return dialog;
  }

  function openCommon({ slotName, card, candidateKey = '', tab = null }) {
    const build = currentBuild();
    if (!build) {
      onNotice?.(t('请先导入当前角色配装，再使用装备卡编辑与试穿。', '請先匯入目前角色配裝，再使用裝備卡編輯與試穿。', 'Import a build before opening the Equipment Card Workbench.'));
      return;
    }
    ensureDialog();
    hideTooltip?.();
    const slots = currentSlots();
    openedBuild = build;
    addingJewel = card?.category === 'jewel' && (Boolean(candidateKey) || !slots.find(s => s.name === slotName)?.equipped);
    const matched = addingJewel ? emptyJewelSlots(build)[0] : slots.find(s => s.name === slotName);
    activeSlotName = matched?.name || '';
    const skills = availableSkills();
    const main = skills.find(s => s.main && s.enabled) || skills.find(s => s.enabled);
    activeSkillKey = main?.key || '';
    preference = gatePreference(build, getHistoryId?.());
    ackGateChecked = false;
    try { ackGateChecked = Boolean(preference && localStorage.getItem(preference.key) === preference.value); } catch {}
    simBusy = false;
    simSeq++;
    lastResult = null;
    selectedCandidateKey = candidateKey;
    if (tab) candidateTab = tab;
    currentCard = card || (matched?.equipped ? cardFromEquippedItem(matched.equipped, matched.name, lang()) : emptyCard(matched?.category || ''));
    if (!currentCard.category && matched?.category) currentCard.category = matched.category;

    renderHeader();
    renderSlotStrip();
    renderEquippedPreview();
    renderGateBox();
    renderSimOutput();
    renderEditor();
    setRightPanelTab(candidateKey ? 'affix' : 'candidates');
    if (tooltipEl) dialog.append(tooltipEl);
    if (!dialog.open) dialog.showModal();
    loadCandidates();
  }

  return {
    openForNewJewel() {
      openCommon({ slotName: '', card: emptyCard('jewel'), tab: 'history' });
    },
    openStandalone() {
      const slots = currentSlots();
      const first = slots.find(s => s.equipped) || slots[0];
      openCommon({ slotName: first?.name || '', card: first?.equipped ? cardFromEquippedItem(first.equipped, first.name, lang()) : emptyCard(first?.category || '') });
    },
    openForEquippedSlot(slotKey, referenceItem = null) {
      const slots = currentSlots();
      if (referenceItem) {
        const card = cardFromEquippedItem(referenceItem, slotKey, lang());
        card.sourceKind = 'reference';
        const eligible = replacementSlots(currentBuild(), card);
        const target = eligible.find(s => s.name === slotKey) || eligible[0];
        openCommon({ slotName: target?.name || '', card, candidateKey: 'reference:' + slotKey });
        return;
      }
      const matched = slots.find(s => s.name === slotKey) || slots.find(s => s.baseSlot === slotKey);
      const card = matched?.equipped
        ? cardFromEquippedItem(matched.equipped, matched.name, lang())
        : emptyCard(matched?.category || inferCategoryFromSlotOrItem(slotKey));
      openCommon({ slotName: matched?.name || slotKey, card });
    },
    openForHistoryRecord(record) {
      const slots = currentSlots();
      const cat = record?.item?.category || inferCategoryFromSlotOrItem('', record?.item);
      const matched = slots.find(s => isCandidateCompatibleWithSlot(cat, s.name, s.equipped, currentBuild()));
      const card = cardFromHistoryRecord(record, lang());
      if (!card.category && cat) card.category = cat;
      openCommon({ slotName: matched?.name || '', card, candidateKey: `history:${record?.id}`, tab: 'history' });
    },
    openForWishlistItem(wlItem) {
      const slots = currentSlots();
      const cat = wlItem?.spec?.category || '';
      const matched = slots.find(s => isCandidateCompatibleWithSlot(cat, s.name, s.equipped, currentBuild()));
      const card = cardFromWishlistItem(wlItem, lang());
      openCommon({ slotName: matched?.name || '', card, candidateKey: `wishlist:${wlItem?.id}`, tab: 'wishlist' });
    },
  };
}
