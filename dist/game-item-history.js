import { renderGameItemCard } from './game-item-card.js';

const SPECIAL_KEY_LABELS = Object.freeze({
  Space: 'Space',
  Enter: 'Enter',
  NumpadEnter: 'NumEnter',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
  Comma: ',',
  Period: '.',
  Slash: '/',
  CapsLock: 'CapsLock',
  ScrollLock: 'ScrollLock',
  NumLock: 'NumLock',
  Pause: 'Pause',
  PrintScreen: 'PrtSc',
  ContextMenu: 'Menu',
});

function modifierLabels(event) {
  const mods = [];
  if (event?.ctrlKey) mods.push('Ctrl');
  if (event?.altKey) mods.push('Alt');
  if (event?.shiftKey) mods.push('Shift');
  if (event?.metaKey) mods.push('Win');
  return mods;
}

function normalizeShortcutMainKey(event) {
  const rawCode = String(event?.code || '');
  if (/^(?:Key[A-Z]|Digit[0-9])$/.test(rawCode)) {
    const token = rawCode.replace(/^(?:Key|Digit)/, '');
    return { code: token, label: token };
  }
  if (/^F(?:[1-9]|1[0-9]|2[0-4])$/.test(rawCode)) {
    return { code: rawCode, label: rawCode };
  }
  if (Object.hasOwn(SPECIAL_KEY_LABELS, rawCode)) {
    return { code: rawCode, label: SPECIAL_KEY_LABELS[rawCode] };
  }
  if (rawCode.startsWith('Numpad')) {
    const tail = rawCode.slice(6);
    const label = tail ? `Num${tail}` : rawCode;
    return { code: rawCode, label };
  }
  const rawKey = String(event?.key || '');
  if (rawKey === ' ') return { code: 'Space', label: 'Space' };
  const label = rawKey.length === 1 ? rawKey.toUpperCase() : (rawKey || rawCode || '?');
  return { code: label, label };
}

export function classifyShortcutKeyEvent(event, ui = {}) {
  const key = String(event?.key || '');
  if (key === 'Escape' || key === 'Tab') {
    return { kind: 'cancel', keys: [key], value: null, reason: '' };
  }
  const mods = modifierLabels(event);
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(key)) {
    const reason = event?.metaKey
      ? (ui.keyErrWin || '')
      : (event?.shiftKey ? (ui.keyErrShift || '') : '');
    const self = { Control: 'Ctrl', Alt: 'Alt', Shift: 'Shift', Meta: 'Win' }[key];
    const keys = mods.length ? mods : [self];
    return { kind: 'modifier', keys, value: null, reason };
  }
  const { code, label } = normalizeShortcutMainKey(event);
  const keys = [...mods, label];
  if (event?.metaKey) {
    return { kind: 'invalid', keys, value: null, reason: ui.keyErrWin || '' };
  }
  if (event?.shiftKey) {
    return { kind: 'invalid', keys, value: null, reason: ui.keyErrShift || '' };
  }
  if (code === 'C') {
    return { kind: 'invalid', keys, value: null, reason: ui.keyErrC || '' };
  }
  if (code === 'F12') {
    return { kind: 'invalid', keys, value: null, reason: ui.keyErrF12 || '' };
  }
  if (/^F(?:[1-9]|10|11)$/.test(code)) {
    const value = (event?.ctrlKey ? 'Ctrl+' : '') + (event?.altKey ? 'Alt+' : '') + code;
    return { kind: 'valid', keys, value, reason: '' };
  }
  if (/^[A-BD-Z0-9]$/.test(code)) {
    if (event?.ctrlKey || event?.altKey) {
      const value = (event?.ctrlKey ? 'Ctrl+' : '') + (event?.altKey ? 'Alt+' : '') + code;
      return { kind: 'valid', keys, value, reason: '' };
    }
    const reason = typeof ui.keyErrBare === 'function' ? ui.keyErrBare(code) : '';
    return { kind: 'invalid', keys, value: null, reason };
  }
  const reason = typeof ui.keyErrUnsupported === 'function' ? ui.keyErrUnsupported(label) : '';
  return { kind: 'invalid', keys, value: null, reason };
}

export function setupGameItemHistory({ $, make, api, makeInlineCopyButton, makeDbLink, getLang, onTrade, onCraft, onCompare, onNotice }) {
  const root = $('game-items-page');
  const countBadge = $('nav-game-item-count');
  if (!root) return { setVisible() {}, rerenderLang() {} };
  let visible = false;
  let timer = null;
  let entries = [];
  let captureMode = 'manual';
  let hotkey = null;
  let savingKey = false;
  let recordingKey = false;
  let hotkeyModalEl = null;
  let hotkeyStageRefs = null;
  let showingInvalidKey = false;
  let handledKeyEvents = new WeakSet();
  let busy = false;
  let requestSeq = 0;
  let lastRenderSig = '';
  let focusedRecordId = null;
  let focusTimer = null;
  let pendingScrollRecordId = null;

  const copy = {
    tw: {
      keyLabel: '快速辨識', keyEdit: '修改快捷鍵', keyReset: '恢復預設', keyOff: '停用', keyDisabled: '已停用',
      keyPrompt: '按下新組合鍵 · Esc 取消', keyHint: '可用 F1–F11 或 Ctrl / Alt 加字母、數字（保留 C）。僅在遊戲前景生效。自動暫存並還原支援的剪貼簿內容。按住頂欄拖動，Esc 關閉。',
      keyModalTitle: '錄製快速辨識快捷鍵', keyCurrent: '目前設定', keyWaiting: '請按下你想設定的按鍵組合…', keyHolding: '繼續按下主按鍵…', keyCancel: '取消 (Esc)',
      keyRules: '支援：F1–F11（可單按或搭配 Ctrl / Alt），或 Ctrl / Alt + 字母 / 數字（保留 C，不支援 Shift / Win）。',
      keyErrC: '無法使用 C 鍵：快速辨識會在遊戲中送出 Ctrl+Alt+C 觸發複製；按住實體 C 會與原生複製衝突並中斷觸發。請改用 Alt+V、Alt+Q、Ctrl+D 或 F1–F11。',
      keyErrShift: '無法使用 Shift 組合：按住實體 Shift 會把送出的 Ctrl+Alt+C 變成 Ctrl+Alt+Shift+C，遊戲會忽略此按鍵。請移除 Shift 後重試。',
      keyErrWin: '無法使用 Win 鍵：Windows 系統保留 Win 組合鍵，無法穩定攔截作為遊戲快捷鍵。',
      keyErrF12: '無法使用 F12：Windows 系統將 F12 保留給偵錯器，請改用 F1–F11。',
      keyErrBare: k => `無法單獨使用「${k}」：單按字母或數字會影響遊戲內技能與聊天輸入。請搭配 Alt 或 Ctrl（例如 Alt+${k}、Ctrl+${k}），或改用 F1–F11。`,
      keyErrUnsupported: k => `不支援「${k}」：僅支援 F1–F11，或 Ctrl / Alt 搭配字母（C 除外）或數字鍵。`,
      title: '遊戲裝備', subtitle: '把遊戲複製的裝備文字轉成可用的裝備快照。資料只保存在本機。',
      desktop: '桌面版會在背景監聽遊戲複製。遊戲中將游標移到裝備上按 Ctrl+C，高級複製可用 Ctrl+Alt+C。',
      manual: '瀏覽器版請先在遊戲中複製裝備，再點「從剪貼簿讀取」。',
      paste: '從剪貼簿讀取', refresh: '刷新歷史', clear: '清空歷史', empty: '還沒有讀取過裝備。',
      processing: '正在解析…', status: n => `已保存 ${n} 條裝備紀錄`,
      level: '物等', prefixShort: n => `前 ${n}`, suffixShort: n => `後 ${n}`,
      sockets: '插槽', req: '需求', maxRoll: '滿',
      implicit: '基底與隱式', implicitsRune: '基底與符文', runesOnly: '符文與附魔', anointImplicits: '塗油與基底',
      prefix: '前綴', suffix: '後綴', uniqueMods: '傳奇詞綴', other: '其他詞條', unknown: '原文待核',
      toTrade: '市集搜尋', toCraft: '通貨製作', remove: '移除紀錄', raw: '查看遊戲複製原文',
      viewOnDb: '在流放編年史查看',
      tierTip: (t, n, lv) => `${t}${n ? ` / 共 ${n} 階` : ''}${lv > 1 ? ` · 需求物等 ${lv}` : ''}`,
      rollTip: p => `當前 Roll 位置 ${p}%`,
      confirming: '確認清空全部裝備歷史？', clipboardError: '讀取剪貼簿失敗，請檢查瀏覽器權限。',
      rarity: { NORMAL: '普通', MAGIC: '魔法', RARE: '稀有', UNIQUE: '傳奇' },
      flags: { fractured: '含破裂詞', corrupted: '已汙染', mirrored: '已複製', sanctified: '已聖化', unidentified: '未鑑定' },
      capture: '自動讀取已接通', manualStatus: '可用手動剪貼簿讀取', captured: '已讀取並保存遊戲裝備。',
      missingBase: '底材未能匹配，請保留原文並核對名稱。', actionsDisabled: '底材未匹配，暫不能跳轉。',
      craftUnsupported: '此底材暫不支援通貨製作，可使用市集搜尋。',
      prop: {
        Armour: '護甲', Armor: '護甲', Evasion: '閃避', 'Energy Shield': '能量護盾',
        'Runic Ward': '符文護衛', Spirit: '精魂', 'Physical Damage': '物理傷害',
        'Critical Strike Chance': '暴擊率', 'Attacks per Second': '每秒攻擊次數',
        'Block Chance': '格擋率', Radius: '範圍', 'Limited to': '上限',
        'Charm Slots': '護符欄位', Requirements: '需求',
      },
      reqWord: { level: '等級', str: '力量', dex: '敏捷', int: '智慧', augmented: '含詞綴', unmet: '未達需求' },
    },
    cn: {
      keyLabel: '快捷识别', keyEdit: '修改快捷键', keyReset: '恢复默认', keyOff: '停用', keyDisabled: '已停用',
      keyPrompt: '按下新组合键 · Esc 取消', keyHint: '可用 F1–F11 或 Ctrl / Alt 加字母、数字（保留 C）。仅在游戏前台生效。自动暂存并恢复支持的剪贴板内容。按住顶栏拖动，Esc 关闭。',
      keyModalTitle: '录制快捷识别快捷键', keyCurrent: '当前设置', keyWaiting: '请按下你想设置的按键组合…', keyHolding: '继续按下主按键…', keyCancel: '取消 (Esc)',
      keyRules: '支持：F1–F11（可单按或搭配 Ctrl / Alt），或 Ctrl / Alt + 字母 / 数字（保留 C，不支持 Shift / Win）。',
      keyErrC: '无法使用 C 键：快捷识别会在游戏中发送 Ctrl+Alt+C 触发复制；按住物理 C 会与原生复制冲突并中止触发。请改用 Alt+V、Alt+Q、Ctrl+D 或 F1–F11。',
      keyErrShift: '无法使用 Shift 组合：按住物理 Shift 会把发送的 Ctrl+Alt+C 变成 Ctrl+Alt+Shift+C，游戏会忽略该按键。请松开 Shift 后重试。',
      keyErrWin: '无法使用 Win 键：Windows 系统保留 Win 组合键，无法稳定注册为游戏快捷键。',
      keyErrF12: '无法使用 F12：Windows 系统将 F12 保留给调试器，请改用 F1–F11。',
      keyErrBare: k => `无法单独使用「${k}」：单按字母或数字会影响游戏内技能与聊天输入。请搭配 Alt 或 Ctrl（例如 Alt+${k}、Ctrl+${k}），或改用 F1–F11。`,
      keyErrUnsupported: k => `不支持「${k}」：仅支持 F1–F11，或 Ctrl / Alt 搭配字母（C 除外）或数字键。`,
      title: '游戏装备', subtitle: '把游戏复制的装备文本转成可用的装备快照。数据只保存在本机。',
      desktop: '桌面版会在后台监听游戏复制。在游戏中将鼠标移到装备上按 Ctrl+C，高级复制可用 Ctrl+Alt+C。',
      manual: '浏览器版请先在游戏中复制装备，再点“从剪贴板读取”。',
      paste: '从剪贴板读取', refresh: '刷新历史', clear: '清空历史', empty: '还没有读取过装备。',
      processing: '正在解析…', status: n => `已保存 ${n} 条装备记录`,
      level: '物等', prefixShort: n => `前 ${n}`, suffixShort: n => `后 ${n}`,
      sockets: '插槽', req: '需求', maxRoll: '满',
      implicit: '基底与隐式', implicitsRune: '基底与符文', runesOnly: '符文与附魔', anointImplicits: '涂灌与基底',
      prefix: '前缀', suffix: '后缀', uniqueMods: '传奇词缀', other: '其他词条', unknown: '原文待核',
      toTrade: '市集搜索', toCraft: '通货制作', remove: '移除记录', raw: '查看游戏复制原文',
      viewOnDb: '在流放编年史查看',
      tierTip: (t, n, lv) => `${t}${n ? ` / 共 ${n} 阶` : ''}${lv > 1 ? ` · 需求物等 ${lv}` : ''}`,
      rollTip: p => `当前 Roll 位置 ${p}%`,
      confirming: '确认清空全部装备历史？', clipboardError: '读取剪贴板失败，请检查浏览器权限。',
      rarity: { NORMAL: '普通', MAGIC: '魔法', RARE: '稀有', UNIQUE: '传奇' },
      flags: { fractured: '含破裂词', corrupted: '已污染', mirrored: '已复制', sanctified: '已圣化', unidentified: '未鉴定' },
      capture: '自动读取已接通', manualStatus: '可用手动剪贴板读取', captured: '已读取并保存游戏装备。',
      missingBase: '底材未能匹配，请保留原文并核对名称。', actionsDisabled: '底材未匹配，暂不能跳转。',
      craftUnsupported: '此底材暂不支持通货制作，可使用市集搜索。',
      prop: {
        Armour: '护甲', Armor: '护甲', Evasion: '闪避', 'Energy Shield': '能量护盾',
        'Runic Ward': '符文护卫', Spirit: '精魂', 'Physical Damage': '物理伤害',
        'Critical Strike Chance': '暴击率', 'Attacks per Second': '每秒攻击次数',
        'Block Chance': '格挡率', Radius: '范围', 'Limited to': '上限',
        'Charm Slots': '咒符槽位', Requirements: '需求',
      },
      reqWord: { level: '等级', str: '力量', dex: '敏捷', int: '智慧', augmented: '含词缀', unmet: '未达需求' },
    },
    en: {
      keyLabel: 'Quick capture', keyEdit: 'Change shortcut', keyReset: 'Reset', keyOff: 'Disable', keyDisabled: 'Disabled',
      keyPrompt: 'Press shortcut · Esc to cancel', keyHint: 'Use F1–F11 or Ctrl / Alt with a letter or digit (except C). In-game only. Restores supported clipboard contents. Drag the title bar to move. Esc closes the card.',
      keyModalTitle: 'Record Quick Capture Shortcut', keyCurrent: 'Current', keyWaiting: 'Press the key combination you want to use…', keyHolding: 'Now press a main key…', keyCancel: 'Cancel (Esc)',
      keyRules: 'Supported: F1–F11 (alone or with Ctrl / Alt), or Ctrl / Alt + letter / digit (C is reserved; Shift / Win are not supported).',
      keyErrC: 'Cannot use C: quick capture sends Ctrl+Alt+C to copy items in game. Holding physical C collides with native copy and aborts the trigger. Try Alt+V, Alt+Q, Ctrl+D, or F1–F11.',
      keyErrShift: 'Cannot use Shift: holding physical Shift turns the synthesized Ctrl+Alt+C into Ctrl+Alt+Shift+C, which PoE2 ignores. Release Shift and try again.',
      keyErrWin: 'Cannot use Win: Windows reserves Win key combinations, so they cannot be reliably registered for in-game capture.',
      keyErrF12: 'Cannot use F12: Windows reserves F12 for the system debugger. Try F1–F11 instead.',
      keyErrBare: k => `Cannot use bare "${k}": unmodified letters or digits interfere with in-game skills and chat. Combine with Alt or Ctrl (e.g. Alt+${k} or Ctrl+${k}), or use F1–F11.`,
      keyErrUnsupported: k => `"${k}" is not supported: use F1–F11, or Ctrl / Alt with a letter (except C) or digit.`,
      title: 'Game Items', subtitle: 'Turn copied in-game item text into local item snapshots. Data stays on this device.',
      desktop: 'The desktop app listens for game copies in the background. Hover an item and press Ctrl+C, or Ctrl+Alt+C for advanced copy.',
      manual: 'In browser mode, copy an item in game, then choose Read Clipboard.',
      paste: 'Read Clipboard', refresh: 'Refresh History', clear: 'Clear History', empty: 'No captured items yet.',
      processing: 'Parsing…', status: n => `${n} item record(s) saved`,
      level: 'iLvl', prefixShort: n => `P${n}`, suffixShort: n => `S${n}`,
      sockets: 'Sockets', req: 'Req', maxRoll: 'Max',
      implicit: 'Implicits', implicitsRune: 'Implicits & Runes', runesOnly: 'Runes & Enchants', anointImplicits: 'Anoint & Implicits',
      prefix: 'Prefixes', suffix: 'Suffixes', uniqueMods: 'Unique Mods', other: 'Other Mods', unknown: 'Needs review',
      toTrade: 'Search Trade', toCraft: 'Craft Item', remove: 'Remove record', raw: 'Show copied game text',
      viewOnDb: 'View on PoE2DB',
      tierTip: (t, n, lv) => `${t}${n ? ` / ${n} tiers` : ''}${lv > 1 ? ` · iLvl ${lv}` : ''}`,
      rollTip: p => `Roll position ${p}%`,
      confirming: 'Clear all captured item history?', clipboardError: 'Clipboard read failed. Check browser permissions.',
      rarity: { NORMAL: 'Normal', MAGIC: 'Magic', RARE: 'Rare', UNIQUE: 'Unique' },
      flags: { fractured: 'Fractured', corrupted: 'Corrupted', mirrored: 'Mirrored', sanctified: 'Sanctified', unidentified: 'Unidentified' },
      capture: 'Automatic capture connected', manualStatus: 'Manual clipboard import available', captured: 'Game item captured and saved.',
      missingBase: 'Base did not match. Keep the original text and review the name.', actionsDisabled: 'Cannot open tools until the base is matched.',
      craftUnsupported: 'Currency crafting is not yet supported for this base; use Search Trade instead.',
      prop: {},
      reqWord: { level: 'Lv', str: 'Str', dex: 'Dex', int: 'Int', augmented: '', unmet: 'unmet' },
    },
  };

  const lang = () => getLang?.() ?? 'tw';
  const t = () => copy[lang()] ?? copy.tw;

  function renderRecord(record) {
    const ui = t();
    const item = record.item;
    const trade = make('button', 'button', ui.toTrade);
    trade.type = 'button';
    trade.disabled = !item?.baseName || item?.tradeable === false;
    trade.title = trade.disabled ? ui.actionsDisabled : '';
    trade.addEventListener('click', () => item && onTrade?.(item));
    const canCraft = Boolean(item?.baseName)
      && item?.craftable !== false
      && !/^(?:Time-Lost\s+|Timeless\s+Jewel$|Diamond$)/i.test(String(item?.baseName ?? ''));
    const craft = make('button', 'button primary', ui.toCraft);
    craft.type = 'button';
    craft.disabled = !canCraft;
    craft.title = !item?.baseName ? ui.actionsDisabled : !canCraft ? ui.craftUnsupported : '';
    craft.addEventListener('click', () => item && canCraft && onCraft?.(item));
    const compare = make('button', 'button', { tw: '對比與試穿', cn: '对比与试穿', en: 'Compare & simulate' }[lang()]);
    compare.type = 'button';
    compare.disabled = !item?.baseName;
    compare.addEventListener('click', () => onCompare?.(record));
    return renderGameItemCard(record, {
      make,
      lang: lang(),
      makeInlineCopyButton,
      makeDbLink,
      onRemove: removeRecord,
      actions: onCompare ? [trade, compare, craft] : [trade, craft],
      showRaw: true,
    });
  }

  function computeRenderSig() {
    if (recordingKey) return lastRenderSig;
    return JSON.stringify([lang(), captureMode, hotkey, busy, entries.map(e =>
      [e.id, e.parserVersion, e.capturedAt, e.item?.importInfo?.mappingVersion, e.warnings])]);
  }

  function detachShortcutListeners() {
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('keydown', handleShortcutKeydown, true);
      window.removeEventListener('keyup', handleShortcutKeyup, true);
    }
  }

  function removeModalElement() {
    const el = hotkeyModalEl;
    hotkeyModalEl = null;
    hotkeyStageRefs = null;
    if (!el) return;
    if (typeof el.remove === 'function') el.remove();
    else if (Array.isArray(root.children)) {
      const idx = root.children.indexOf(el);
      if (idx >= 0) root.children.splice(idx, 1);
    }
  }

  function closeShortcutModal() {
    recordingKey = false;
    showingInvalidKey = false;
    detachShortcutListeners();
    removeModalElement();
  }

  function updateModalStage({ keys = [], status = 'waiting', prompt = '', reason = '' } = {}) {
    if (!hotkeyStageRefs) return;
    const { stage, keysWrap, promptEl, reasonEl } = hotkeyStageRefs;
    stage.className = `game-item-hotkey-stage is-${status}`;
    if (stage.style && status === 'invalid') {
      stage.style.animation = 'none';
      void stage.offsetWidth;
      stage.style.animation = '';
    }
    if (keys.length) {
      const nodes = [];
      keys.forEach((label, idx) => {
        if (idx > 0) nodes.push(make('span', 'game-item-hotkey-plus', '+'));
        nodes.push(make('kbd', 'game-item-hotkey-cap', label));
      });
      keysWrap.replaceChildren(...nodes);
    } else {
      keysWrap.replaceChildren(make('span', 'game-item-hotkey-empty', '—'));
    }
    promptEl.textContent = prompt;
    reasonEl.textContent = reason;
    reasonEl.hidden = !reason;
  }

  function handleShortcutKeydown(event) {
    if (!recordingKey) return;
    if (event && typeof event === 'object') {
      if (handledKeyEvents.has(event)) return;
      handledKeyEvents.add(event);
    }
    event?.preventDefault?.();
    event?.stopPropagation?.();
    if (event?.repeat) return;
    const ui = t();
    const res = classifyShortcutKeyEvent(event, ui);
    if (res.kind === 'cancel') {
      closeShortcutModal();
      return;
    }
    if (res.kind === 'modifier') {
      showingInvalidKey = false;
      updateModalStage({
        keys: res.keys,
        status: res.reason ? 'invalid' : 'holding',
        prompt: res.reason ? ui.keyWaiting : ui.keyHolding,
        reason: res.reason,
      });
      return;
    }
    if (res.kind === 'invalid') {
      showingInvalidKey = true;
      updateModalStage({
        keys: res.keys,
        status: 'invalid',
        prompt: ui.keyWaiting,
        reason: res.reason,
      });
      return;
    }
    showingInvalidKey = false;
    return saveKey(res.value);
  }

  function handleShortcutKeyup(event) {
    if (!recordingKey || showingInvalidKey) return;
    if (['Escape', 'Tab'].includes(event?.key)) return;
    const ui = t();
    const mods = modifierLabels(event);
    if (!mods.length) {
      updateModalStage({ keys: [], status: 'waiting', prompt: ui.keyWaiting, reason: '' });
      return;
    }
    const reason = event?.metaKey ? ui.keyErrWin : (event?.shiftKey ? ui.keyErrShift : '');
    updateModalStage({
      keys: mods,
      status: reason ? 'invalid' : 'holding',
      prompt: reason ? ui.keyWaiting : ui.keyHolding,
      reason,
    });
  }

  function openShortcutModal() {
    closeShortcutModal();
    const ui = t();
    recordingKey = true;
    showingInvalidKey = false;

    const overlay = make('div', 'game-item-hotkey-overlay');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', ui.keyModalTitle);
    overlay.addEventListener('click', event => {
      if (event?.target === overlay) closeShortcutModal();
    });

    const modal = make('div', 'game-item-hotkey-modal');
    const head = make('div', 'game-item-hotkey-head');
    head.append(make('h3', '', ui.keyModalTitle));
    const closeIcon = make('button', 'button icon-button game-item-hotkey-close', '×');
    closeIcon.type = 'button';
    closeIcon.setAttribute('aria-label', ui.keyCancel);
    closeIcon.addEventListener('click', closeShortcutModal);
    head.append(closeIcon);

    const currentRow = make('div', 'game-item-hotkey-current');
    currentRow.append(
      make('span', '', ui.keyCurrent),
      make('kbd', '', hotkey === 'off' ? ui.keyDisabled : hotkey),
    );

    const stage = make('div', 'game-item-hotkey-stage is-waiting');
    const keysWrap = make('div', 'game-item-hotkey-keys');
    const promptEl = make('p', 'game-item-hotkey-prompt', '');
    stage.append(keysWrap, promptEl);

    const reasonEl = make('div', 'game-item-hotkey-reason');
    reasonEl.setAttribute('role', 'alert');
    reasonEl.hidden = true;

    const rulesEl = make('p', 'game-item-hotkey-rules', ui.keyRules);

    const foot = make('div', 'game-item-hotkey-foot');
    const cancelBtn = make('button', 'button', ui.keyCancel);
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', closeShortcutModal);
    foot.append(cancelBtn);

    modal.append(head, currentRow, stage, reasonEl, rulesEl, foot);
    overlay.append(modal);
    root.append(overlay);
    hotkeyModalEl = overlay;
    hotkeyStageRefs = { stage, keysWrap, promptEl, reasonEl };
    updateModalStage({ keys: [], status: 'waiting', prompt: ui.keyWaiting, reason: '' });

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('keydown', handleShortcutKeydown, true);
      window.addEventListener('keyup', handleShortcutKeyup, true);
    }
  }

  async function saveKey(value) {
    if (savingKey) return;
    closeShortcutModal();
    savingKey = true;
    ++requestSeq;
    render({ force: true });
    try {
      const status = await api('/api/game-items/hotkey', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hotkey: value }),
      });
      hotkey = status.hotkey;
    } catch (error) { onNotice?.(error.message); }
    finally {
      savingKey = false;
      render({ force: true });
    }
  }

  function renderShortcut(info, ui) {
    const bar = make('div', 'game-item-shortcut');
    bar.append(make('strong', '', ui.keyLabel), make('kbd', '', hotkey === 'off' ? ui.keyDisabled : hotkey));
    function button(label, handler) {
      const el = make('button', 'button', label);
      el.type = 'button';
      el.disabled = savingKey;
      el.addEventListener('click', handler);
      bar.append(el);
      return el;
    }
    const edit = button(ui.keyEdit, () => {
      openShortcutModal();
    });
    edit.addEventListener('keydown', handleShortcutKeydown);
    if (hotkey !== 'Ctrl+Alt+F9') button(ui.keyReset, () => saveKey('Ctrl+Alt+F9'));
    if (hotkey !== 'off') button(ui.keyOff, () => saveKey('off'));
    info.append(bar, make('small', 'game-item-shortcut-hint', ui.keyHint));
  }

  function render({ force = false } = {}) {
    if (!root) return;
    if (force) closeShortcutModal();
    const sig = computeRenderSig();
    if (!force && sig === lastRenderSig) return;
    lastRenderSig = sig;
    const ui = t();

    const header = make('div', 'game-item-page-head');
    const title = make('div', 'game-item-page-title');
    title.append(make('h1', '', ui.title), make('p', '', ui.subtitle));
    const actions = make('div', 'game-item-page-actions');
    const paste = make('button', 'button primary', busy ? ui.processing : ui.paste);
    paste.type = 'button';
    paste.disabled = busy;
    paste.addEventListener('click', importClipboard);
    const refresh = make('button', 'button', ui.refresh);
    refresh.type = 'button';
    refresh.disabled = busy;
    refresh.addEventListener('click', () => loadHistory());
    const clear = make('button', 'button', ui.clear);
    clear.type = 'button';
    clear.disabled = busy || !entries.length;
    clear.addEventListener('click', clearHistory);
    actions.append(paste, refresh, clear);
    header.append(title, actions);

    const info = make('div', 'panel game-item-capture-info');
    info.append(make('p', '', captureMode === 'desktop' ? ui.desktop : ui.manual));
    info.append(make('small', 'game-item-capture-status', captureMode === 'desktop' ? ui.capture : ui.manualStatus));
    if (captureMode === 'desktop' && hotkey) renderShortcut(info, ui);
    const listHead = make('div', 'game-item-history-heading');
    listHead.append(make('h2', '', ui.status(entries.length)));
    const list = make('div', 'game-item-history-list');
    let scrollTarget = null;
    if (!entries.length) list.append(make('div', 'panel game-item-empty', ui.empty));
    else {
      for (const record of entries) {
        const card = renderRecord(record);
        if (focusedRecordId && record.id === focusedRecordId) {
          card.classList?.add('is-focused-from-overlay');
          if (pendingScrollRecordId === record.id) {
            pendingScrollRecordId = null;
            scrollTarget = card;
          }
        }
        list.append(card);
      }
    }
    root.replaceChildren(header, info, listHead, list);
    scrollTarget?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    if (countBadge) {
      countBadge.textContent = entries.length ? String(entries.length) : '';
      countBadge.hidden = !entries.length;
    }
  }

  async function loadHistory({ quiet = false } = {}) {
    if (savingKey) return;
    const seq = ++requestSeq;
    try {
      const [history, status] = await Promise.all([
        api('/api/game-items/history'),
        api('/api/game-items/status').catch(() => null),
      ]);
      if (seq !== requestSeq) return;
      entries = Array.isArray(history.items) ? history.items : [];
      captureMode = status?.nativeCapture ? 'desktop' : 'manual';
      const changed = hotkey !== (status?.hotkey ?? null);
      hotkey = status?.hotkey ?? null;
      render({ force: !quiet || changed });
    } catch (error) {
      if (!quiet && seq === requestSeq) onNotice?.(error.message || '读取游戏装备历史失败。');
    }
  }

  async function importClipboard() {
    if (busy) return;
    if (!navigator.clipboard?.readText) {
      onNotice?.(t().clipboardError);
      return;
    }
    busy = true;
    render({ force: true });
    try {
      const text = await navigator.clipboard.readText();
      const record = await api('/api/game-items/import', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, source: 'manual' }),
      });
      entries = [record, ...entries.filter(row => row.id !== record.id)].slice(0, 100);
      onNotice?.(t().captured);
    } catch (error) {
      onNotice?.(error.message || t().clipboardError);
    } finally {
      busy = false;
      render({ force: true });
    }
  }

  async function removeRecord(id) {
    try {
      await api(`/api/game-items/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
      entries = entries.filter(row => row.id !== id);
      render({ force: true });
    } catch (error) { onNotice?.(error.message || '移除装备历史失败。'); }
  }

  async function clearHistory() {
    if (!entries.length || !globalThis.confirm?.(t().confirming)) return;
    try {
      await api('/api/game-items/history', { method: 'DELETE' });
      entries = [];
      render({ force: true });
    } catch (error) { onNotice?.(error.message || '清空装备历史失败。'); }
  }

  function setVisible(next) {
    visible = Boolean(next);
    if (timer) clearInterval(timer);
    timer = null;
    if (!visible) closeShortcutModal();
    if (visible) {
      loadHistory();
      timer = setInterval(() => loadHistory({ quiet: true }), 2500);
      timer.unref?.();
    }
  }

  function scheduleClearFocus() {
    if (focusTimer) clearTimeout(focusTimer);
    focusTimer = setTimeout(() => {
      focusTimer = null;
      if (!focusedRecordId) return;
      focusedRecordId = null;
      pendingScrollRecordId = null;
      root.querySelector?.('.is-focused-from-overlay')?.classList.remove('is-focused-from-overlay');
    }, 2600);
    focusTimer.unref?.();
  }

  async function focusRecord(id) {
    const targetId = String(id ?? '').trim();
    if (!targetId) return false;
    focusedRecordId = targetId;
    pendingScrollRecordId = targetId;
    if (!entries.some(row => row.id === targetId)) {
      await loadHistory();
    } else {
      render({ force: true });
    }
    const found = entries.some(row => row.id === targetId);
    if (found) scheduleClearFocus();
    else {
      focusedRecordId = null;
      pendingScrollRecordId = null;
    }
    return found;
  }

  render({ force: true });
  loadHistory({ quiet: true });
  return { setVisible, rerenderLang: () => render({ force: true }), focusRecord };
}
