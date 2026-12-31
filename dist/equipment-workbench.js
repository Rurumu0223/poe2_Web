import { activeSkills, allEquipSlots, emptyJewelSlots, gatePreference, replacementSlots, weaponSetOf } from './equipment-context.js';
import {
  cardFromEquippedItem,
  cardFromHistoryRecord,
  cardFromWishlistItem,
  changedEquippedRows,
  countPlaceholders,
  createModFromSearchHit,
  inferCategoryFromSlotOrItem,
  isCandidateCompatibleWithSlot,
  renderModLineLocalized,
  validateAndSynthesizePobItem,
} from './equipment-card-model.js';
import { renderGameItemCard } from './game-item-card.js';
import { diagnosticButton, numericSection, warningText } from './pob-details.js';
import { gemIconNames } from './skill-compare.js';

const STAT_LABELS = {
  CombinedDPS: ['技能每秒伤害', '技能每秒傷害', 'Combined DPS'],
  TotalDPS: ['命中 DPS', '命中 DPS', 'Hit DPS'],
  TotalDotDPS: ['持续 DPS', '持續 DPS', 'DoT DPS'],
  Life: ['生命', '生命', 'Life'],
  EnergyShield: ['能量护盾', '能量護盾', 'Energy Shield'],
  TotalEHP: ['有效生命池', '有效生命池', 'Total EHP'],
  Mana: ['魔力', '魔力', 'Mana'],
  Spirit: ['精魂', '精魂', 'Spirit'],
  SpiritUnreserved: ['未保留精魂', '未保留精魂', 'Unreserved Spirit'],
  Armour: ['护甲', '護甲', 'Armour'],
  Evasion: ['闪避', '閃避', 'Evasion'],
  EffectiveBlockChance: ['格挡率', '格擋率', 'Block Chance'],
  FireResist: ['火焰抗性', '火焰抗性', 'Fire Resist'],
  ColdResist: ['冰冷抗性', '冰冷抗性', 'Cold Resist'],
  LightningResist: ['闪电抗性', '閃電抗性', 'Lightning Resist'],
  ChaosResist: ['混沌抗性', '混沌抗性', 'Chaos Resist'],
  Str: ['力量', '力量', 'Strength'],
  Dex: ['敏捷', '敏捷', 'Dexterity'],
  Int: ['智慧', '智慧', 'Intelligence'],
};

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
    const gearSlots = slots.filter(s => !s.isJewel);
    const jewelSlots = slots.filter(s => s.isJewel);
    refs.slotStrip.replaceChildren();

    const addGroup = (heading, list) => {
      if (!list.length) return;
      const wrap = make('div', 'ewb-slot-group');
      wrap.append(make('div', 'ewb-slot-group-label', heading));
      const grid = make('div', 'ewb-slot-grid');
      for (const slot of list) {
        const btn = make('button', 'ewb-slot-tile' + (slot.name === activeSlotName ? ' is-active' : '') + (!slot.equipped ? ' is-empty' : ''));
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
        grid.append(btn);
      }
      wrap.append(grid);
      refs.slotStrip.append(wrap);
    };

    addGroup(t('穿戴装备', '穿戴裝備', 'Equipped Gear'), gearSlots);
    addGroup(t('天赋宝珠', '天賦寶珠', 'Socketed Jewels'), jewelSlots);
    const free = emptyJewelSlots(currentBuild());
    const add = make('button', 'button ewb-add-jewel', t('＋ 添加珠宝', '＋ 新增珠寶', '+ Add jewel') + ' · ' +
      t('空孔 ', '空孔 ', 'Free sockets ') + free.length);
    add.type = 'button';
    add.disabled = !free.length;
    add.addEventListener('click', () => {
      const target = emptyJewelSlots(currentBuild())[0];
      if (target) selectSlot(target);
    });
    refs.slotStrip.append(add);
    if (!free.length) refs.slotStrip.append(make('small', 'ewb-field-hint', noSocket()));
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
      return;
    }
    if (!slot?.equipped) {
      refs.equippedCardWrap.append(make('div', 'ewb-empty-note', t('该栏位当前为空，可直接在中栏编辑并试算。', '該欄位目前為空，可直接在中欄編輯並試算。', 'This slot is empty. Edit the card to simulate equipping it.')));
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
    refs.simOutput.replaceChildren();
    if (!lastResult) {
      if (addingJewel) {
        refs.simOutput.append(make('div', 'ewb-sim-placeholder', activeSlotObj()
          ? t('选择或编辑珠宝，查看加入空孔后的面板变化。', '選擇或編輯珠寶，查看加入空孔後的面板變化。', 'Select or edit a jewel to preview its effect in this empty socket.')
          : noSocket()));
        return;
      }
      refs.simOutput.append(make('div', 'ewb-sim-placeholder', t(
        '点击「试算换装与 DPS」后在此显示原面板 vs 换装后差值（不会改写当前角色）。',
        '點擊「試算換裝與 DPS」後在此顯示原面板 vs 換裝後差值（不會改寫目前角色）。',
        'Click "Simulate DPS" to inspect before/after panel deltas without modifying your build.',
      )));
      return;
    }

    if (lastResult.redTextAcknowledged && lastResult.unmodeledMechanisms?.length) {
      const disc = make('div', 'ewb-disclaimer');
      disc.append(make('strong', '', t('口径说明：', '口徑說明：', 'Note: ')));
      disc.append(document.createTextNode(t(
        `以下机制未计入本次 PoB2 试算：${lastResult.unmodeledMechanisms.map(x => x.split(' · ')[0]).join('、')}。`,
        `以下機制未計入本次 PoB2 試算：${lastResult.unmodeledMechanisms.map(x => x.split(' · ')[0]).join('、')}。`,
        `Excluded from this simulation: ${lastResult.unmodeledMechanisms.map(x => x.split(' · ')[0]).join(', ')}.`,
      )));
      refs.simOutput.append(disc);
    }

    for (const w of lastResult.warnings ?? []) {
      refs.simOutput.append(make('p', 'ewb-warn-line', warningText(w, availableSkills(), lang())));
    }

    const rowMap = new Map((lastResult.rows ?? []).map(r => [r.key, r]));
    const kpiDefs = [
      ['CombinedDPS', t('技能每秒伤害', '技能每秒傷害', 'Combined DPS'), true],
      ['TotalEHP', t('有效生命池', '有效生命池', 'Total EHP'), false],
      ['Life', t('生命', '生命', 'Life'), false],
      ['EnergyShield', t('能量护盾', '能量護盾', 'ES'), false],
    ];
    const kpis = make('div', 'ewb-kpi-grid');
    for (const [key, label, showPct] of kpiDefs) {
      const row = rowMap.get(key);
      if (!row) continue;
      const card = make('div', 'ewb-kpi-card');
      const tone = row.delta > 0 ? 'up' : row.delta < 0 ? 'down' : 'flat';
      card.dataset.deltaTone = tone;
      card.append(make('span', 'ewb-kpi-label', label));
      const valText = formatSigned(row.delta) + (showPct && row.before > 0 ? ` (${formatSigned(row.delta / row.before * 100)}%)` : '');
      card.append(make('strong', 'ewb-kpi-delta', valText));
      card.append(make('small', 'ewb-kpi-sub', `${formatNum(row.before)} → ${formatNum(row.after)}`));
      kpis.append(card);
    }
    refs.simOutput.append(kpis);

    const table = make('table', 'comparison-stats ewb-diff-table');
    const head = table.createTHead().insertRow();
    const beforeLabel = addingJewel ? t('添加前', '新增前', 'Before') : t('原装备', '原裝備', 'Before');
    const afterLabel = addingJewel ? t('添加后', '新增後', 'After') : t('换装后', '換裝後', 'After');
    for (const label of [t('属性', '屬性', 'Stat'), beforeLabel, afterLabel, t('变化', '變化', 'Change')]) {
      head.append(make('th', '', label));
    }
    const body = table.createTBody();
    const unchanged = [];
    for (const row of lastResult.rows ?? []) {
      const tr = body.insertRow();
      if (row.key !== 'CombinedDPS' && row.delta === 0) {
        tr.hidden = true;
        unchanged.push(tr);
      }
      const suffix = /Resist|Chance/.test(row.key) ? '%' : '';
      let deltaText = formatSigned(row.delta) + (suffix ? t(' 点', ' 點', ' pp') : '');
      if (row.key === 'CombinedDPS' && row.before > 0) deltaText += ` (${formatSigned(row.delta / row.before * 100)}%)`;
      const labels = STAT_LABELS[row.key] || [row.key, row.key, row.key];
      const label = t(labels[0], labels[1], labels[2]);
      const cell = (phase, sideLabel) => {
        const td = make('td');
        const value = formatNum(row[phase]) + suffix;
        const sec = numericSection(lastResult[phase + 'Stats'], row.key);
        if (sec && describeOnHover) {
          const btn = make('button', 'stat-value', value);
          btn.type = 'button';
          describeOnHover(btn, {
            title: `${sideLabel} · ${label} ${value}`,
            subtitle: selectedSkillLabel(),
            sections: [sec],
            alignLeft: phase === 'after',
          });
          td.append(btn);
        } else {
          td.textContent = value;
        }
        return td;
      };
      tr.append(
        make('th', '', label),
        cell('before', beforeLabel),
        cell('after', afterLabel),
        make('td', row.delta > 0 ? 'stat-higher' : row.delta < 0 ? 'stat-lower' : '', deltaText),
      );
    }
    refs.simOutput.append(table);

    if (unchanged.length) {
      const toggle = make('button', 'button ewb-unchanged-toggle');
      toggle.type = 'button';
      const setExpanded = expanded => {
        for (const r of unchanged) r.hidden = !expanded;
        toggle.setAttribute('aria-expanded', String(expanded));
        toggle.textContent = (expanded
          ? t('收起未变化属性', '收起未變化屬性', 'Hide unchanged')
          : t('展开未变化属性', '展開未變化屬性', 'Show unchanged')) + ` (${unchanged.length})`;
      };
      toggle.addEventListener('click', () => setExpanded(unchanged[0].hidden));
      setExpanded(false);
      refs.simOutput.append(toggle);
    }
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
          : t('试算换装与 DPS', '試算換裝與 DPS', 'Simulate DPS');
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
    refs.sourceBadge.textContent = sourceBadges[currentCard.sourceKind] || sourceBadges.custom;
    refs.sourceBadge.dataset.sourceKind = currentCard.sourceKind || 'custom';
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
          const row = make('div', 'ewb-mod-row' + (mod.enabled === false ? ' is-disabled' : ''));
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
          if (mod.tier) {
            const tierBadge = make('span', 'affix-tier', typeof mod.tier === 'number' ? `T${mod.tier}` : String(mod.tier));
            tierBadge.dataset.tierTone = mod.tier === 1 ? 'top' : (Number(mod.tier) <= 3 ? 'high' : 'mid');
            topLine.append(tierBadge);
          }
          for (const flag of mod.sourceFlags ?? []) {
            const chip = make('span', 'affix-tag', flag);
            chip.dataset.tagKey = flag;
            topLine.append(chip);
          }
          const textEl = make('span', 'ewb-mod-text', renderModLineLocalized(mod));
          if (mod.templateEn && mod.templateEn !== mod.templateLoc) {
            textEl.dataset.enOriginal = mod.templateEn;
            textEl.dataset.enCopyable = '1';
          }
          topLine.append(textEl);
          main.append(topLine);

          const placeholderCount = countPlaceholders(mod.templateEn);
          if (placeholderCount > 0 && !mod.optionText) {
            const inputsRow = make('div', 'ewb-mod-values');
            if (mod.rangeText) inputsRow.append(make('span', 'ewb-mod-range', `(${mod.rangeText})`));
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
                markDirty();
              });
              inputsRow.append(input);
            }
            main.append(inputsRow);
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

          row.append(check, main, delBtn);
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
  }

  function renderEditor() {
    baseSeq++;
    affixSeq++;
    clearTimeout(baseSearchTimer);
    clearTimeout(affixSearchTimer);
    refs.baseDropdown.hidden = refs.affixDropdown.hidden = true;
    refs.affixSearchInput.value = '';
    renderCardMeta();
    renderModGroups();
    renderValidationAndPreview();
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
          if (item.category) currentCard.category = item.category;
        }
        markDirty();
        renderEditor();
      });
      refs.baseDropdown.append(btn);
    }
    refs.baseDropdown.hidden = false;
  }

  async function searchAffixes(q) {
    const seq = ++affixSeq;
    const query = String(q ?? '').trim();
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
    if (currentCard.baseName) {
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
      const badgeText = targetBucket === 'prefixes' ? t('前', '前', 'P')
        : targetBucket === 'suffixes' ? t('後', '後', 'S')
          : targetBucket === 'implicits' ? t('基', '基', 'I') : t('词', '詞', 'M');
      const badge = make('span', 'affix-tag', badgeText);
      badge.dataset.tagKey = targetBucket === 'prefixes' ? 'prefix' : targetBucket === 'suffixes' ? 'suffix' : 'implicit';
      const text = pickLocalText(hit.texts, lang(), hit.text || hit.id || '');
      addRow.append(badge, make('span', '', text));
      addRow.addEventListener('click', () => {
        const mod = createModFromSearchHit(hit, targetBucket, lang());
        currentCard[targetBucket].push(mod);
        affixResultsOpen = false;
        refs.affixDropdown.hidden = true;
        refs.affixSearchInput.value = '';
        markDirty();
        renderModGroups();
      });
      itemWrap.append(addRow);

      const tiers = hit.tierLadder?.tiers ?? hit.tiers ?? [];
      if (tiers.length) {
        const tierRow = make('div', 'ewb-affix-tier-row');
        for (const tr of tiers.slice(0, 6)) {
          const min = tr.values?.[0]?.min ?? tr.min;
          const max = tr.values?.[0]?.max ?? tr.max;
          const label = `T${tr.tier ?? ''}${min != null && max != null ? ` ${min}–${max}` : ''}`;
          const chip = make('button', 'ewb-tier-chip', label);
          chip.type = 'button';
          chip.addEventListener('click', () => {
            const preset = (tr.values ?? []).map(v => v?.max ?? v?.min ?? '');
            const mod = createModFromSearchHit(hit, targetBucket, lang(), preset.length ? preset : (max != null ? [max] : min != null ? [min] : null));
            mod.tier = tr.tier ?? null;
            mod.rangeText = min != null && max != null ? `${min}–${max}` : '';
            currentCard[targetBucket].push(mod);
            affixResultsOpen = false;
            refs.affixDropdown.hidden = true;
            refs.affixSearchInput.value = '';
            markDirty();
            renderModGroups();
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
    } catch (err) {
      if (seq !== simSeq) return;
      refs.simOutput.replaceChildren(make('p', 'notice', err.message || 'PoB2 试算失败。'));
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

    // Body 3-column grid
    const grid = make('div', 'ewb-grid');

    // Left Column: Worn gear strip + Equipped item + Gate + Results
    const leftCol = make('section', 'ewb-col ewb-col-left');
    refs.slotStrip = make('div', 'ewb-slot-strip');
    refs.gateBox = make('div', 'ewb-gate-box');
    refs.simBtnLeft = make('button', 'button primary ewb-sim-cta', t('试算换装与 DPS', '試算換裝與 DPS', 'Simulate DPS'));
    refs.simBtnLeft.type = 'button';
    refs.simBtnLeft.addEventListener('click', runSimulation);
    refs.simOutput = make('div', 'ewb-sim-output');
    refs.simOutput.setAttribute('aria-live', 'polite');

    const equippedHead = make('div', 'ewb-section-head');
    refs.equippedTitle = make('h3', '', t('当前穿戴', '目前穿戴', 'Currently equipped'));
    equippedHead.append(refs.equippedTitle);
    refs.equippedCardWrap = make('div', 'ewb-equipped-card-wrap');
    leftCol.append(refs.slotStrip, refs.gateBox, refs.simBtnLeft, refs.simOutput, equippedHead, refs.equippedCardWrap);

    // Center Column: Editable Equipment Card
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
    refs.simBtnTop = make('button', 'button primary ewb-mini-btn', t('试算换装与 DPS', '試算換裝與 DPS', 'Simulate DPS'));
    refs.simBtnTop.type = 'button';
    refs.simBtnTop.addEventListener('click', runSimulation);
    centerActions.append(importBtn, clearBtn, toTradeBtn, refs.simBtnTop);
    centerHead.append(centerTitleWrap, centerActions);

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

    const bField = make('div', 'ewb-field ewb-field-wide ewb-anchor');
    bField.append(make('span', '', t('底材 / 暗金名', '底材 / 暗金名', 'Base / Unique')));
    refs.baseInput = make('input');
    refs.baseInput.type = 'text';
    refs.baseInput.placeholder = t('输入简/繁/EN 搜索底材或暗金', '輸入簡/繁/EN 搜尋底材或暗金', 'Search base or unique name…');
    refs.baseInput.addEventListener('focus', () => {
      baseResultsOpen = true;
      searchBases(refs.baseInput.value);
    });
    refs.baseInput.addEventListener('input', () => {
      baseSeq++;
      refs.baseDropdown.hidden = true;
      refs.baseDropdown.replaceChildren();
      currentCard.baseName = '';
      currentCard.baseLocalized = '';
      refs.baseHint.textContent = t('请选择下拉列表中的底材', '請選擇下拉列表中的底材', 'Select a base from the list');
      baseResultsOpen = true;
      markDirty();
      clearTimeout(baseSearchTimer);
      baseSearchTimer = setTimeout(() => searchBases(refs.baseInput.value), 180);
    });
    refs.baseInput.addEventListener('blur', () => setTimeout(() => { baseResultsOpen = false; refs.baseDropdown.hidden = true; }, 160));
    refs.baseHint = make('small', 'ewb-field-hint');
    refs.baseDropdown = make('div', 'ewb-dropdown');
    refs.baseDropdown.hidden = true;
    bField.append(refs.baseInput, refs.baseHint, refs.baseDropdown);

    const tField = make('label', 'ewb-field');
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
      currentCard.itemLevel = refs.ilvlInput.value === '' ? null : Number(refs.ilvlInput.value);
      markDirty();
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

    // Affix search bar
    const affixBar = make('div', 'ewb-affix-bar ewb-anchor');
    const bucketSel = make('select', 'ewb-bucket-select');
    for (const [val, lbl] of [['auto', t('自动', '自動', 'Auto')], ['prefixes', t('前缀', '前綴', 'Prefix')], ['suffixes', t('后缀', '後綴', 'Suffix')], ['implicits', t('基底', '基底', 'Implicit')]]) {
      bucketSel.add(new Option(lbl, val));
    }
    bucketSel.addEventListener('change', () => {
      activeAffixBucket = bucketSel.value;
      if (refs.affixSearchInput.value.trim()) searchAffixes(refs.affixSearchInput.value);
    });
    refs.affixSearchInput = make('input');
    refs.affixSearchInput.type = 'search';
    refs.affixSearchInput.placeholder = t('搜索词缀并点选 T 阶加入卡片（简/繁/EN）…', '搜尋詞綴並點選 T 階加入卡片（簡/繁/EN）…', 'Search affixes & click a tier to add…');
    refs.affixSearchInput.addEventListener('input', () => {
      affixSeq++;
      refs.affixDropdown.hidden = true;
      refs.affixDropdown.replaceChildren();
      affixResultsOpen = true;
      clearTimeout(affixSearchTimer);
      affixSearchTimer = setTimeout(() => searchAffixes(refs.affixSearchInput.value), 180);
    });
    refs.affixSearchInput.addEventListener('focus', () => {
      if (refs.affixSearchInput.value.trim()) {
        affixResultsOpen = true;
        searchAffixes(refs.affixSearchInput.value);
      }
    });
    refs.affixDropdown = make('div', 'ewb-dropdown ewb-affix-dropdown');
    refs.affixDropdown.hidden = true;
    affixBar.append(bucketSel, refs.affixSearchInput, refs.affixDropdown);

    refs.validationBox = make('div', 'ewb-validation-box');
    refs.validationBox.hidden = true;
    refs.modGroupsWrap = make('div', 'ewb-mod-groups');

    const rawDetails = make('details', 'ewb-raw-details');
    rawDetails.append(make('summary', '', t('查看生成的 PoB2 英文装备文本', '查看生成的 PoB2 英文裝備文字', 'Preview generated PoB2 item text')));
    refs.rawPreview = make('pre', 'ewb-raw-pre');
    rawDetails.append(refs.rawPreview);

    centerCol.append(centerHead, metaForm, affixBar, refs.validationBox, refs.modGroupsWrap, rawDetails);

    // Right Column: Candidate Lists (History + Wishlist)
    const rightCol = make('section', 'ewb-col ewb-col-right');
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
    rightCol.append(rightHead, tabs, refs.candidateList);

    grid.append(leftCol, centerCol, rightCol);
    dialog.append(header, grid);

    dialog.addEventListener('click', event => {
      if (!event.target.closest('.ewb-affix-bar')) {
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
