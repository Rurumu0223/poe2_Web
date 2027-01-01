// Shared Character-Panel-style simulation delta & 1-on-1 affix diff UI module.
// Strictly reads stat rows and labels dynamically so upstream backend stat additions
// automatically render with proper grouping, semantic tone, suffix, and delta polarity.

const NUMBER_FMT = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
const SIGNED_FMT = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const PCT_FMT = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });

const EXACT_TONE = Object.freeze({
  CombinedDPS: 'dps',
  TotalDPS: 'dps',
  TotalDotDPS: 'dps',
  AverageDamage: 'dps',
  Speed: 'dps',
  CritChance: 'dps',
  CritMultiplier: 'dps',
  HitChance: 'dps',
  TotalEHP: 'ehp',
  Life: 'life',
  LifeUnreserved: 'life',
  LifeRegenRecovery: 'life',
  EnergyShield: 'es',
  Mana: 'mana',
  ManaUnreserved: 'mana',
  ManaRegenRecovery: 'mana',
  ManaCost: 'mana',
  Spirit: 'spirit',
  SpiritUnreserved: 'spirit',
  Armour: 'defence',
  EffectiveBlockChance: 'defence',
  DeflectionRating: 'defence',
  DeflectChance: 'defence',
  PhysicalMaximumHitTaken: 'defence',
  Evasion: 'evasion',
  EvadeChance: 'evasion',
  FireResist: 'fire',
  FireMaximumHitTaken: 'fire',
  ColdResist: 'cold',
  ColdMaximumHitTaken: 'cold',
  LightningResist: 'lightning',
  LightningMaximumHitTaken: 'lightning',
  ChaosResist: 'chaos',
  ChaosMaximumHitTaken: 'chaos',
  Str: 'life',
  Dex: 'evasion',
  Int: 'es',
});

const CATEGORY_ORDER = [
  ['maxHit', ['一击上限', '一擊上限', 'Max Hit Taken']],
  ['resources', ['核心资源', '核心資源', 'Resources']],
  ['defence', ['防御与抗性', '防禦與抗性', 'Defence & Resists']],
  ['offence', ['输出明细', '輸出明細', 'Offence Breakdown']],
  ['attributes', ['基础属性', '基礎屬性', 'Attributes']],
  ['other', ['其他属性', '其他屬性', 'Other Stats']],
];

const EXACT_CATEGORY = Object.freeze({
  CombinedDPS: 'hero',
  TotalEHP: 'hero',
  PhysicalMaximumHitTaken: 'maxHit',
  FireMaximumHitTaken: 'maxHit',
  ColdMaximumHitTaken: 'maxHit',
  LightningMaximumHitTaken: 'maxHit',
  ChaosMaximumHitTaken: 'maxHit',
  Life: 'resources',
  LifeUnreserved: 'resources',
  LifeRegenRecovery: 'resources',
  EnergyShield: 'resources',
  Mana: 'resources',
  ManaUnreserved: 'resources',
  ManaRegenRecovery: 'resources',
  Spirit: 'resources',
  SpiritUnreserved: 'resources',
  Armour: 'defence',
  Evasion: 'defence',
  EvadeChance: 'defence',
  EffectiveBlockChance: 'defence',
  DeflectionRating: 'defence',
  DeflectChance: 'defence',
  FireResist: 'defence',
  ColdResist: 'defence',
  LightningResist: 'defence',
  ChaosResist: 'defence',
  TotalDPS: 'offence',
  TotalDotDPS: 'offence',
  AverageDamage: 'offence',
  Speed: 'offence',
  CritChance: 'offence',
  CritMultiplier: 'offence',
  HitChance: 'offence',
  ManaCost: 'offence',
  Str: 'attributes',
  Dex: 'attributes',
  Int: 'attributes',
});

const BUCKET_LABELS = Object.freeze({
  implicits: ['基底/符文', '基底/符文', 'Implicit'],
  prefixes: ['前缀', '前綴', 'Prefix'],
  suffixes: ['后缀', '後綴', 'Suffix'],
  others: ['传奇/其他', '傳奇/其他', 'Other'],
});

const EXPLICIT_BUCKETS = new Set(['prefixes', 'suffixes', 'others']);
const NUMERIC_TOKEN_RE = /([+-]?\d+(?:\.\d+)?)/g;
const RESIST_KEYS = new Set(['FireResist', 'ColdResist', 'LightningResist', 'ChaosResist']);

const CHAR_PANEL_LABELS = Object.freeze({
  CombinedDPS: ['当前技能每秒伤害', '目前技能每秒傷害', 'Combined DPS'],
  FireResist: ['火焰', '火焰', 'Fire'],
  ColdResist: ['冰冷', '冰冷', 'Cold'],
  LightningResist: ['闪电', '閃電', 'Lightning'],
  ChaosResist: ['混沌', '混沌', 'Chaos'],
  PhysicalMaximumHitTaken: ['物理', '物理', 'Physical'],
  FireMaximumHitTaken: ['火焰', '火焰', 'Fire'],
  ColdMaximumHitTaken: ['冰冷', '冰冷', 'Cold'],
  LightningMaximumHitTaken: ['闪电', '閃電', 'Lightning'],
  ChaosMaximumHitTaken: ['混沌', '混沌', 'Chaos'],
  Str: ['力量', '力量', 'Str'],
  Dex: ['敏捷', '敏捷', 'Dex'],
  Int: ['智慧', '智慧', 'Int'],
});

export function resistOverCapForPhase(key, phase, row, result, build) {
  if (!RESIST_KEYS.has(key)) return null;
  const fromResult = result?.[phase + 'Stats']?.[key + 'OverCap'];
  if (Number.isFinite(fromResult)) return fromResult > 0 ? fromResult : null;
  // A flat capped value (e.g. 75% → 75%) says nothing about excess resistance.
  if (phase === 'after' && result?.afterStats) return null;
  if (phase === 'before' || isNearZero(row?.delta)) {
    const fromBuild = build?.summary?.defence?.[key + 'OverCap'] ?? build?.summary?.coreStats?.[key + 'OverCap'];
    if (Number.isFinite(fromBuild) && fromBuild > 0) return fromBuild;
  }
  return null;
}

function charLabelForKey(key, statLabels, lang) {
  const tuple = CHAR_PANEL_LABELS[key] || statLabels?.[key] || [key, key, key];
  return tr(lang, tuple[0], tuple[1], tuple[2] || key);
}

function makeStatValueNode({ row, phase, sideLabel, label, suffix, result, build, numericSection, describeOnHover, selectedSkillLabel, alignLeft, make }) {
  const raw = row[phase];
  const valueText = fmtNum(raw) + suffix;
  const isNegative = suffix === '%' && Number.isFinite(raw) && raw < 0;
  const overCap = resistOverCapForPhase(row.key, phase, row, result, build);
  const overText = overCap !== null ? `+${fmtNum(overCap)}%` : '';
  const totalText = overCap !== null ? `${fmtNum(raw + overCap)}%` : '';
  const sec = numericSection ? numericSection(result?.[phase + 'Stats'], row.key) : null;
  if (sec && describeOnHover) {
    const btn = make('button', 'stat-value' + (isNegative ? ' negative' : ''), overCap !== null ? '' : valueText);
    btn.type = 'button';
    if (overCap !== null) {
      const overSpan = make('span', 'stat-overcap', `(${overText})`);
      overSpan.title = tr(null, `溢出 ${overText} · 总计 ${totalText}`, `溢出 ${overText} · 總計 ${totalText}`, `Overcap ${overText} · Total ${totalText}`);
      btn.append(overSpan, valueText);
    }
    describeOnHover(btn, {
      title: `${sideLabel} · ${label} ${valueText}`,
      subtitle: [selectedSkillLabel, overCap !== null ? `溢出 ${overText} · 总计 ${totalText}` : ''].filter(Boolean).join(' · '),
      sections: [sec],
      alignLeft: Boolean(alignLeft),
    });
    return btn;
  }
  const span = make('span', isNegative ? 'negative' : '', overCap !== null ? '' : valueText);
  if (overCap !== null) {
    const overSpan = make('span', 'stat-overcap', `(${overText})`);
    overSpan.title = `${overText} / ${totalText}`;
    span.append(overSpan, valueText);
  }
  return span;
}

function tr(lang, cn, tw, en) {
  return lang === 'en' ? en : lang === 'tw' ? tw : cn;
}

function fmtNum(value) {
  return Number.isFinite(value) ? NUMBER_FMT.format(value) : '—';
}

function fmtSigned(value) {
  return Number.isFinite(value) ? SIGNED_FMT.format(value) : '—';
}

function pickLocal(map, lang, fallback = '') {
  return map?.[lang] || map?.tw || map?.cn || map?.en || fallback;
}

function cleanText(raw = '') {
  return String(raw ?? '')
    .replace(/\^x[\da-f]{6}|\^\d/gi, '')
    .replace(/^(?:\{[^{}]+\}\s*)+/, '')
    .replace(/\s*\(Local\)\s*$/i, '')
    .replace(/[^\S\n]+/g, ' ')
    .trim();
}

function normalizeTemplateAndNumbers(text = '') {
  const cleaned = cleanText(text);
  if (!cleaned) return { templateKey: '', values: [] };
  const values = [];
  const template = cleaned.replace(NUMERIC_TOKEN_RE, match => {
    const num = Number(match);
    if (!Number.isFinite(num)) return match;
    values.push(num);
    return match.startsWith('+') ? '+#' : '#';
  });
  const templateKey = template.toLowerCase().replace(/\s+/g, ' ').trim();
  return { templateKey, values };
}

function renderTemplateWithValues(template, values, lang) {
  let idx = 0;
  return String(template ?? '').replace(/\+?#/g, token => {
    const hasPlus = token.startsWith('+');
    const raw = idx < values.length ? values[idx] : null;
    idx += 1;
    if (!Number.isFinite(raw)) return token;
    const formatted = fmtNum(raw);
    if (hasPlus && raw >= 0) return `+${formatted}`;
    return formatted;
  });
}

function formatModValuePair(beforeVal, afterVal, lang) {
  if (!Number.isFinite(beforeVal) || !Number.isFinite(afterVal)) return '';
  return `${fmtNum(beforeVal)} → ${fmtNum(afterVal)}`;
}

function isNearZero(value) {
  return !Number.isFinite(value) || Math.abs(value) < 1e-6;
}

export function statToneForKey(key) {
  const k = String(key ?? '');
  if (EXACT_TONE[k]) return EXACT_TONE[k];
  if (/Fire/i.test(k)) return 'fire';
  if (/Cold/i.test(k)) return 'cold';
  if (/Lightning/i.test(k)) return 'lightning';
  if (/Chaos/i.test(k)) return 'chaos';
  if (/DPS|Damage|Crit|Speed|HitChance/i.test(k)) return 'dps';
  if (/EHP/i.test(k)) return 'ehp';
  if (/Life/i.test(k)) return 'life';
  if (/EnergyShield|\bES\b/i.test(k)) return 'es';
  if (/Mana/i.test(k)) return 'mana';
  if (/Spirit/i.test(k)) return 'spirit';
  if (/Evad|Evasion|Dex/i.test(k)) return 'evasion';
  if (/Armour|Block|Deflect|Physical/i.test(k)) return 'defence';
  if (/Str/i.test(k)) return 'life';
  if (/Int/i.test(k)) return 'es';
  return 'defence';
}

export function statCategoryForKey(key) {
  const k = String(key ?? '');
  if (EXACT_CATEGORY[k]) return EXACT_CATEGORY[k];
  if (k.endsWith('MaximumHitTaken')) return 'maxHit';
  if (/Life|EnergyShield|Mana|Spirit/i.test(k) && !/Cost/i.test(k)) return 'resources';
  if (/Armour|Evasion|Evade|Block|Deflect|Resist/i.test(k)) return 'defence';
  if (/DPS|Damage|Speed|Crit|HitChance|ManaCost/i.test(k)) return 'offence';
  if (/^(Str|Dex|Int)$/i.test(k)) return 'attributes';
  return 'other';
}

export function formatStatDelta(row, lang = 'tw') {
  const key = String(row?.key ?? '');
  const before = Number(row?.before);
  const delta = Number(row?.delta);
  const suffix = /Resist|Chance/.test(key) ? '%' : key === 'CritMultiplier' ? '×' : '';
  const isLowerBetter = key === 'ManaCost';
  const flat = isNearZero(delta);
  const direction = flat ? 'flat' : ((delta > 0) !== isLowerBetter ? 'up' : 'down');
  const showPct = Number.isFinite(before) && before > 0 && !flat
    && (key === 'CombinedDPS' || key === 'TotalEHP' || key.endsWith('MaximumHitTaken'));

  let deltaText = flat
    ? '0' + (suffix === '%' ? tr(lang, ' 点', ' 點', ' pp') : suffix)
    : fmtSigned(delta) + (suffix === '%' ? tr(lang, ' 点', ' 點', ' pp') : suffix);
  const pct = showPct ? (delta / before) * 100 : null;
  const pctText = pct !== null ? `${PCT_FMT.format(pct)}%` : '';
  if (pctText) deltaText += ` (${pctText})`;

  return {
    suffix,
    isLowerBetter,
    direction,
    deltaText,
    absText: flat ? '0' : fmtSigned(delta) + (suffix === '%' ? tr(lang, ' 点', ' 點', ' pp') : suffix),
    pctText,
  };
}

export function summarizeSimRows(rows = []) {
  let up = 0;
  let down = 0;
  let flat = 0;
  for (const row of rows) {
    const { direction } = formatStatDelta(row);
    if (direction === 'up') up += 1;
    else if (direction === 'down') down += 1;
    else flat += 1;
  }
  return { up, down, flat, changed: up + down, total: rows.length };
}

function makeStatValueCell({ row, phase, sideLabel, label, suffix, result, numericSection, describeOnHover, selectedSkillLabel, alignLeft, make }) {
  const td = make('td', phase === 'before' ? 'edp-val-before' : 'edp-val-after');
  const value = fmtNum(row[phase]) + suffix;
  const sec = numericSection ? numericSection(result?.[phase + 'Stats'], row.key) : null;
  if (sec && describeOnHover) {
    const btn = make('button', 'stat-value', value);
    btn.type = 'button';
    describeOnHover(btn, {
      title: `${sideLabel} · ${label} ${value}`,
      subtitle: selectedSkillLabel || '',
      sections: [sec],
      alignLeft: Boolean(alignLeft),
    });
    td.append(btn);
  } else {
    td.textContent = value;
  }
  return td;
}

export function renderSimStrip({ result, make, lang = 'tw', onOpenPanel = null }) {
  const wrap = make('div', 'edp-strip');
  if (!result) {
    wrap.classList.add('is-idle');
    return wrap;
  }
  const rowMap = new Map((result.rows ?? []).map(r => [r.key, r]));
  const kpiDefs = [
    ['CombinedDPS', tr(lang, '技能每秒伤害', '技能每秒傷害', 'DPS')],
    ['TotalEHP', tr(lang, '有效生命池', '有效生命池', 'EHP')],
    ['Life', tr(lang, '生命', '生命', 'Life')],
    ['EnergyShield', tr(lang, '能量护盾', '能量護盾', 'ES')],
  ];
  const grid = make('div', 'edp-strip-kpis');
  for (const [key, label] of kpiDefs) {
    const row = rowMap.get(key);
    if (!row) continue;
    const tone = statToneForKey(key);
    const meta = formatStatDelta(row, lang);
    const chip = make('div', 'edp-kpi-chip');
    chip.dataset.statTone = tone;
    chip.dataset.change = meta.direction;

    const head = make('div', 'edp-kpi-head');
    head.append(make('span', 'edp-kpi-label', label));
    const pill = make('span', `edp-delta-pill is-${meta.direction}`, meta.direction === 'flat' ? '0' : (meta.pctText ? `${meta.absText} · ${meta.pctText}` : meta.absText));
    head.append(pill);

    const vals = make('div', 'edp-kpi-vals');
    vals.append(
      make('span', 'edp-kpi-before', fmtNum(row.before)),
      make('span', 'edp-kpi-arrow', '→'),
      make('strong', 'edp-kpi-after', fmtNum(row.after)),
    );
    chip.append(head, vals);
    grid.append(chip);
  }
  wrap.append(grid);

  const summary = summarizeSimRows(result.rows ?? []);
  const metaSide = make('div', 'edp-strip-meta');
  const counts = make('div', 'edp-strip-counts');
  if (summary.up > 0) counts.append(make('span', 'edp-count-pill is-up', `↑ ${summary.up}`));
  if (summary.down > 0) counts.append(make('span', 'edp-count-pill is-down', `↓ ${summary.down}`));
  if (summary.changed === 0) counts.append(make('span', 'edp-count-pill is-flat', tr(lang, '无数值变动', '無數值變動', 'No change')));
  const warnCount = (result.warnings?.length ?? 0) + (result.redTextAcknowledged && result.unmodeledMechanisms?.length ? 1 : 0);
  if (warnCount > 0) {
    counts.append(make('span', 'edp-count-pill is-warn', tr(lang, `提示 ${warnCount}`, `提示 ${warnCount}`, `${warnCount} note`)));
  }
  metaSide.append(counts);

  if (typeof onOpenPanel === 'function') {
    const openBtn = make('button', 'button edp-strip-open', tr(lang, '完整面板 →', '完整面板 →', 'Full panel →'));
    openBtn.type = 'button';
    openBtn.addEventListener('click', onOpenPanel);
    metaSide.append(openBtn);
  }
  wrap.append(metaSide);
  return wrap;
}

export function renderSimDiffPanel({
  result,
  statLabels = {},
  make,
  lang = 'tw',
  beforeLabel = null,
  afterLabel = null,
  selectedSkillLabel = '',
  skills = [],
  warningText = null,
  numericSection = null,
  describeOnHover = null,
  alignTooltipLeft = true,
  affixDiffSummary = null,
  onJumpToAffix = null,
  build = null,
  skill = null,
  weaponSet = null,
  diagnosticButton = null,
}) {
  const root = make('div', 'edp-panel edp-char-panel');
  if (!result) return root;

  const bLabel = beforeLabel || tr(lang, '原装备', '原裝備', 'Before');
  const aLabel = afterLabel || tr(lang, '换装后', '換裝後', 'After');

  // Character-panel context header (skill name + weapon set / group / branch)
  const skillName = skill?.names?.[lang] || skill?.names?.en || selectedSkillLabel || '';
  if (skillName) {
    const ctx = make('div', 'edp-char-header');
    ctx.append(make('div', 'edp-char-ctx-main', `${tr(lang, '本机 PoB2', '本機 PoB2', 'Local PoB2')} · ${skillName}`));
    if (skill) {
      const branch = skill.branches > 1 ? ` · ${tr(lang, '分支', '分支', 'Branch')} ${skill.branch}/${skill.branches}` : '';
      const ws = weaponSet || 1;
      ctx.append(make('span', 'skill-origin', tr(
        lang,
        `武器组 ${ws} · 第 ${skill.group} 组 · 主动技能 ${skill.index}${branch}`,
        `武器組 ${ws} · 第 ${skill.group} 組 · 主動技能 ${skill.index}${branch}`,
        `Weapon set ${ws} · Group ${skill.group} · Active ${skill.index}${branch}`,
      )));
    }
    root.append(ctx);
  }

  // Amber diagnostic box matching Character Panel
  if (build && typeof diagnosticButton === 'function') {
    const diagBtn = diagnosticButton(build, tr(lang, '当前配装', '目前配裝', 'Current'), { make, describeOnHover, lang });
    if (diagBtn) {
      const diagBox = make('div', 'model-limit edp-diag-box');
      diagBox.append(diagBtn);
      root.append(diagBox);
    }
  }

  if (result.redTextAcknowledged && result.unmodeledMechanisms?.length) {
    const disc = make('div', 'ewb-disclaimer edp-note');
    disc.append(make('strong', '', tr(lang, '口径说明：', '口徑說明：', 'Note: ')));
    const names = result.unmodeledMechanisms.map(x => String(x).split(' · ')[0]).join(lang === 'en' ? ', ' : '、');
    disc.append(tr(
      lang,
      `以下机制未计入本次 PoB2 试算：${names}。`,
      `以下機制未計入本次 PoB2 試算：${names}。`,
      `Excluded from this simulation: ${names}.`,
    ));
    root.append(disc);
  }

  for (const w of result.warnings ?? []) {
    const text = typeof warningText === 'function' ? warningText(w, skills, lang) : String(w?.message || w?.text || w || '');
    if (text) root.append(make('p', 'ewb-warn-line edp-note', text));
  }

  const rows = Array.isArray(result.rows) ? result.rows : [];
  const rowMap = new Map(rows.map(r => [r.key, r]));
  const summary = summarizeSimRows(rows);

  // Summary + mode switch toolbar
  const toolbar = make('div', 'edp-toolbar');
  const badges = make('div', 'edp-summary-badges');
  badges.append(
    make('span', 'edp-count-pill is-up', tr(lang, `↑ ${summary.up} 提升`, `↑ ${summary.up} 提升`, `↑ ${summary.up}`)),
    make('span', 'edp-count-pill is-down', tr(lang, `↓ ${summary.down} 下降`, `↓ ${summary.down} 下降`, `↓ ${summary.down}`)),
  );
  if (summary.flat > 0) {
    badges.append(make('span', 'edp-count-pill is-flat', tr(lang, `= ${summary.flat} 未变`, `= ${summary.flat} 未變`, `= ${summary.flat}`)));
  }

  const filterSeg = make('div', 'segmented edp-filter-tabs');
  const btnPanel = make('button', 'active', tr(lang, '角色面板', '角色面板', 'Panel'));
  btnPanel.type = 'button';
  const btnChanged = make('button', '', tr(lang, `仅看变动 (${summary.changed})`, `僅看變動 (${summary.changed})`, `Changed (${summary.changed})`));
  btnChanged.type = 'button';
  filterSeg.append(btnPanel, btnChanged);
  toolbar.append(badges, filterSeg);
  root.append(toolbar);

  const trackedRows = [];
  const trackedSections = [];
  const trackedSubDetails = [];
  const usedKeys = new Set();

  const renderCharStatRow = (row, { extraCls = '', alwaysShow = false, heroMode = false } = {}) => {
    usedKeys.add(row.key);
    const meta = formatStatDelta(row, lang);
    const tone = statToneForKey(row.key);
    const label = charLabelForKey(row.key, statLabels, lang);
    const rowEl = make('div', `stat-row edp-char-row${extraCls ? ' ' + extraCls : ''}${heroMode ? ' is-dps-hero' : ''}`);
    rowEl.dataset.statKey = row.key;
    rowEl.dataset.stat = row.key;
    rowEl.dataset.statTone = tone;
    rowEl.dataset.change = meta.direction;

    const labelEl = make('span', 'stat-label', label);
    const valsWrap = make('div', 'edp-char-vals');
    const afterStrong = make('strong', 'edp-after-val');
    afterStrong.append(makeStatValueNode({
      row, phase: 'after', sideLabel: aLabel, label, suffix: meta.suffix,
      result, build, numericSection, describeOnHover, selectedSkillLabel: skillName,
      alignLeft: alignTooltipLeft, make,
    }));

    if (meta.direction !== 'flat') {
      const beforeSpan = make('span', 'edp-before-val');
      beforeSpan.append(makeStatValueNode({
        row, phase: 'before', sideLabel: bLabel, label, suffix: meta.suffix,
        result, build, numericSection, describeOnHover, selectedSkillLabel: skillName,
        alignLeft: false, make,
      }));
      valsWrap.append(
        beforeSpan,
        make('span', 'edp-kpi-arrow', '→'),
        afterStrong,
        make('span', `stat-delta-pill edp-delta-pill is-${meta.direction}`, meta.deltaText),
      );
    } else {
      valsWrap.append(afterStrong);
    }
    rowEl.append(labelEl, valsWrap);
    trackedRows.push({ el: rowEl, isFlat: meta.direction === 'flat', alwaysShow });
    return rowEl;
  };

  const makeSection = (titleText) => {
    const sec = make('section', 'stats-section edp-char-section');
    sec.append(make('h3', '', titleText));
    return sec;
  };

  const registerSection = (sec, rowEls, subDetails = null) => {
    trackedSections.push({ sec, rowEls, subDetails });
    if (subDetails) trackedSubDetails.push(subDetails);
    return sec;
  };

  const appendGroupedSection = (titleText, primaryKeys, extraKeys = [], { showExtraWhenPositive = false, alwaysShowKeys = new Set() } = {}) => {
    const sec = makeSection(titleText);
    const secRowEls = [];
    for (const key of primaryKeys) {
      const row = rowMap.get(key);
      if (!row) continue;
      const el = renderCharStatRow(row, { alwaysShow: alwaysShowKeys.has(key) });
      sec.append(el);
      secRowEls.push(el);
    }
    const extraChanged = [];
    const extraUnchanged = [];
    for (const key of extraKeys) {
      const row = rowMap.get(key);
      if (!row) continue;
      const meta = formatStatDelta(row, lang);
      if (meta.direction !== 'flat' || (showExtraWhenPositive && Number(row.after) > 0)) {
        const el = renderCharStatRow(row, { alwaysShow: alwaysShowKeys.has(key) });
        sec.append(el);
        secRowEls.push(el);
        extraChanged.push(el);
      } else {
        extraUnchanged.push(row);
      }
    }
    let subDet = null;
    if (extraUnchanged.length) {
      subDet = make('details', 'edp-sub-details');
      subDet.append(make('summary', '', tr(lang, `更多明细 (${extraUnchanged.length})`, `更多明細 (${extraUnchanged.length})`, `More details (${extraUnchanged.length})`)));
      for (const row of extraUnchanged) {
        const el = renderCharStatRow(row);
        subDet.append(el);
        secRowEls.push(el);
      }
      sec.append(subDet);
    }
    if (secRowEls.length) {
      root.append(registerSection(sec, secRowEls, subDet));
    }
  };

  // Section 1: 基础属性 (combined Str/Dex/Int + Life/ES/Mana/Spirit + collapsible secondary)
  {
    const sec = makeSection(tr(lang, '基础属性', '基礎屬性', 'Core Attributes'));
    const secRowEls = [];
    const attrKeys = ['Str', 'Dex', 'Int'];
    const presentAttrs = attrKeys.map(k => rowMap.get(k)).filter(Boolean);
    if (presentAttrs.length) {
      presentAttrs.forEach(r => usedKeys.add(r.key));
      const changedAttrs = presentAttrs.filter(r => !isNearZero(r.delta));
      const attrRow = make('div', 'stat-row edp-char-row edp-attr-row');
      if (changedAttrs.length) attrRow.dataset.change = 'mixed';
      const labelText = presentAttrs.map(r => charLabelForKey(r.key, statLabels, lang)).join(' / ');
      const valuesEl = make('strong', 'edp-attr-values');
      presentAttrs.forEach((r, idx) => {
        if (idx) valuesEl.append(' / ');
        const meta = formatStatDelta(r, lang);
        const nodeWrap = make('span', `edp-attr-val${meta.direction !== 'flat' ? ' is-' + meta.direction : ''}`);
        nodeWrap.dataset.statTone = statToneForKey(r.key);
        nodeWrap.append(makeStatValueNode({
          row: r, phase: 'after', sideLabel: aLabel, label: charLabelForKey(r.key, statLabels, lang),
          suffix: '', result, build, numericSection, describeOnHover, selectedSkillLabel: skillName,
          alignLeft: alignTooltipLeft, make,
        }));
        valuesEl.append(nodeWrap);
      });
      attrRow.append(make('span', 'stat-label', labelText), valuesEl);
      sec.append(attrRow);
      secRowEls.push(attrRow);
      trackedRows.push({ el: attrRow, isFlat: changedAttrs.length === 0, alwaysShow: false });

      if (changedAttrs.length) {
        const deltaStrip = make('div', 'edp-attr-deltas');
        for (const r of changedAttrs) {
          const meta = formatStatDelta(r, lang);
          const chip = make('span', `edp-attr-chip is-${meta.direction}`);
          chip.dataset.statTone = statToneForKey(r.key);
          chip.append(
            make('span', 'edp-attr-chip-label', charLabelForKey(r.key, statLabels, lang)),
            make('span', 'edp-kpi-before', fmtNum(r.before)),
            make('span', 'edp-kpi-arrow', '→'),
            make('strong', '', fmtNum(r.after)),
            make('span', `stat-delta-pill edp-delta-pill is-${meta.direction}`, meta.deltaText),
          );
          deltaStrip.append(chip);
        }
        sec.append(deltaStrip);
        secRowEls.push(deltaStrip);
        trackedRows.push({ el: deltaStrip, isFlat: false, alwaysShow: false });
      }
    }

    const coreResKeys = ['Life', 'EnergyShield', 'Mana', 'Spirit'];
    const extraResKeys = ['LifeUnreserved', 'ManaUnreserved', 'SpiritUnreserved', 'LifeRegenRecovery', 'ManaRegenRecovery'];
    for (const key of coreResKeys) {
      const row = rowMap.get(key);
      if (!row) continue;
      const el = renderCharStatRow(row);
      sec.append(el);
      secRowEls.push(el);
    }
    const extraUnchanged = [];
    for (const key of extraResKeys) {
      const row = rowMap.get(key);
      if (!row) continue;
      if (!isNearZero(row.delta)) {
        const el = renderCharStatRow(row);
        sec.append(el);
        secRowEls.push(el);
      } else {
        extraUnchanged.push(row);
      }
    }
    let subDet = null;
    if (extraUnchanged.length) {
      subDet = make('details', 'edp-sub-details');
      subDet.append(make('summary', '', tr(lang, `资源细节 (${extraUnchanged.length})`, `資源細節 (${extraUnchanged.length})`, `Resource details (${extraUnchanged.length})`)));
      for (const row of extraUnchanged) {
        const el = renderCharStatRow(row);
        subDet.append(el);
        secRowEls.push(el);
      }
      sec.append(subDet);
    }
    if (secRowEls.length) root.append(registerSection(sec, secRowEls, subDet));
  }

  // Section 2: 防御 (Armour, Evasion*, EffectiveBlockChance, TotalEHP)
  appendGroupedSection(
    tr(lang, '防御', '防禦', 'Defence'),
    ['Armour', 'EffectiveBlockChance', 'TotalEHP'],
    ['Evasion', 'EvadeChance', 'DeflectionRating', 'DeflectChance'],
    { showExtraWhenPositive: true, alwaysShowKeys: new Set(['TotalEHP']) },
  );

  // Section 3: 抗性 (Fire, Cold, Lightning, Chaos — with overcap tags & negative red styling)
  appendGroupedSection(
    tr(lang, '抗性', '抗性', 'Resistances'),
    ['FireResist', 'ColdResist', 'LightningResist', 'ChaosResist'],
  );

  // Section 4: 伤害 (CombinedDPS hero pill card + offence breakdown)
  {
    const sec = makeSection(tr(lang, '伤害', '傷害', 'Damage'));
    const secRowEls = [];
    const dpsRow = rowMap.get('CombinedDPS');
    if (dpsRow) {
      const el = renderCharStatRow(dpsRow, { heroMode: true, alwaysShow: true });
      sec.append(el);
      secRowEls.push(el);
    }
    const offKeys = ['TotalDPS', 'TotalDotDPS', 'AverageDamage', 'Speed', 'CritChance', 'CritMultiplier', 'HitChance', 'ManaCost'];
    const offUnchanged = [];
    for (const key of offKeys) {
      const row = rowMap.get(key);
      if (!row) continue;
      if (!isNearZero(row.delta)) {
        const el = renderCharStatRow(row);
        sec.append(el);
        secRowEls.push(el);
      } else {
        offUnchanged.push(row);
      }
    }
    let subDet = null;
    if (offUnchanged.length) {
      subDet = make('details', 'edp-sub-details');
      subDet.append(make('summary', '', tr(lang, `输出明细 (${offUnchanged.length})`, `輸出明細 (${offUnchanged.length})`, `Offence details (${offUnchanged.length})`)));
      for (const row of offUnchanged) {
        const el = renderCharStatRow(row);
        subDet.append(el);
        secRowEls.push(el);
      }
      sec.append(subDet);
    }
    if (secRowEls.length) root.append(registerSection(sec, secRowEls, subDet));
  }

  // Section 5: 一击上限 (Physical, Fire, Cold, Lightning, Chaos)
  appendGroupedSection(
    tr(lang, '一击上限', '一擊上限', 'Max Hit Taken'),
    ['PhysicalMaximumHitTaken', 'FireMaximumHitTaken', 'ColdMaximumHitTaken', 'LightningMaximumHitTaken', 'ChaosMaximumHitTaken'],
  );

  // Section 6: Dynamic catch-all for any future stat keys added by backend
  const remaining = rows.filter(r => !usedKeys.has(r.key));
  if (remaining.length) {
    const sec = makeSection(tr(lang, '其他属性', '其他屬性', 'Other Stats'));
    const secRowEls = remaining.map(row => {
      const el = renderCharStatRow(row);
      sec.append(el);
      return el;
    });
    root.append(registerSection(sec, secRowEls));
  }

  const applyMode = changedOnly => {
    btnPanel.classList.toggle('active', !changedOnly);
    btnChanged.classList.toggle('active', changedOnly);
    for (const { el, isFlat, alwaysShow } of trackedRows) {
      el.hidden = changedOnly && isFlat && !alwaysShow;
    }
    for (const subDet of trackedSubDetails) {
      subDet.hidden = changedOnly;
    }
    for (const { sec, rowEls } of trackedSections) {
      const hasVisible = rowEls.some(el => !el.hidden && !el.closest('.edp-sub-details[hidden]'));
      sec.hidden = changedOnly && !hasVisible;
    }
  };
  btnPanel.addEventListener('click', () => applyMode(false));
  btnChanged.addEventListener('click', () => applyMode(true));
  applyMode(false);

  if (affixDiffSummary && (affixDiffSummary.totalDiff > 0 || affixDiffSummary.same > 0)) {
    const foot = make('div', 'edp-crosslink');
    const parts = [];
    if (affixDiffSummary.changed) parts.push(tr(lang, `~${affixDiffSummary.changed} 数值变动`, `~${affixDiffSummary.changed} 數值變動`, `~${affixDiffSummary.changed} changed`));
    if (affixDiffSummary.added) parts.push(tr(lang, `+${affixDiffSummary.added} 新增`, `+${affixDiffSummary.added} 新增`, `+${affixDiffSummary.added} added`));
    if (affixDiffSummary.removed) parts.push(tr(lang, `-${affixDiffSummary.removed} 失去`, `-${affixDiffSummary.removed} 失去`, `-${affixDiffSummary.removed} removed`));
    foot.append(make('span', '', tr(lang, '词条差距：', '詞綴差距：', 'Affix diff: ') + (parts.length ? parts.join(' · ') : tr(lang, '词条一致', '詞綴一致', 'Identical'))));
    if (typeof onJumpToAffix === 'function') {
      const btn = make('button', 'button edp-crosslink-btn', tr(lang, '查看词条对比 →', '查看詞綴對比 →', 'Affix diff →'));
      btn.type = 'button';
      btn.addEventListener('click', onJumpToAffix);
      foot.append(btn);
    }
    root.append(foot);
  }

  return root;
}

// ---------------------------------------------------------------------------
// 1-on-1 Equipment Affix Diff (supports item-vs-item and item-vs-card)
// ---------------------------------------------------------------------------

function extractMetaFromSource(source, lang) {
  if (!source) return null;
  const isCard = Array.isArray(source.prefixes) && Array.isArray(source.suffixes);
  const props = Array.isArray(source.properties) ? source.properties : [];
  const parseProp = labelRe => {
    for (const raw of props) {
      const m = String(raw ?? '').match(labelRe);
      if (m) return m[1].trim();
    }
    return '';
  };
  const parseNumProp = labelRe => {
    const raw = parseProp(labelRe).replace(/,/g, '');
    const m = raw.match(/([+-]?\d+(?:\.\d+)?)/);
    return m ? Number(m[1]) : null;
  };
  const formatSockets = rawSockets => {
    if (!rawSockets) return '';
    if (Array.isArray(rawSockets)) {
      return rawSockets.map(s => (typeof s === 'string' ? s.trim() : String(s?.attr || s?.color || 'S').trim())).filter(Boolean).join(' ');
    }
    return String(rawSockets).replace(/^Sockets:\s*/i, '').trim();
  };

  const baseEn = String(isCard ? source.baseName : (source.bases?.en || source.baseName || '')).trim();
  const baseLoc = String(isCard
    ? (source.baseLocalized || source.baseName || '')
    : (pickLocal(source.bases, lang, source.baseNameZh || baseEn))).trim();

  const ilvl = Number.isFinite(source.itemLevel) ? Number(source.itemLevel) : parseNumProp(/^Item\s*Level:\s*(\d+)/i);
  const quality = Number.isFinite(source.quality) ? Number(source.quality) : parseNumProp(/^Quality:\s*\+?(\d+)/i);
  const sockets = formatSockets(source.sockets || parseProp(/^Sockets:\s*(.+)$/i));

  const defences = {};
  if (!isCard) {
    const defDefs = [
      ['armour', tr(lang, '护甲', '護甲', 'Armour'), /^(?:Armour|Armor):\s*(.+)$/i],
      ['evasion', tr(lang, '闪避', '閃避', 'Evasion'), /^Evasion(?: Rating)?:\s*(.+)$/i],
      ['es', tr(lang, '能量护盾', '能量護盾', 'Energy Shield'), /^Energy Shield:\s*(.+)$/i],
      ['ward', tr(lang, '符文护卫', '符文護衛', 'Runic Ward'), /^Runic Ward:\s*(.+)$/i],
      ['block', tr(lang, '格挡率', '格擋率', 'Block Chance'), /^Block Chance:\s*(.+)$/i],
      ['spirit', tr(lang, '精魂', '精魂', 'Spirit'), /^Spirit:\s*(.+)$/i],
    ];
    for (const [k, label, re] of defDefs) {
      const val = parseNumProp(re);
      if (Number.isFinite(val)) defences[k] = { label, value: val, suffix: k === 'block' ? '%' : '' };
    }
  }

  return { isCard, baseEn, baseLoc, ilvl, quality, sockets, defences };
}

function normalizeModsFromSource(source, lang) {
  if (!source) return [];
  const mods = [];
  const isCard = Array.isArray(source.prefixes) && Array.isArray(source.suffixes);

  if (isCard) {
    for (const bucket of ['implicits', 'prefixes', 'suffixes', 'others']) {
      for (const m of source[bucket] ?? []) {
        if (!m || m.enabled === false) continue;
        const tplEnRaw = String(m.templateEn ?? '').trim();
        const tplLocRaw = String(m.templateLoc || tplEnRaw).trim();
        if (!tplEnRaw) continue;
        const enNorm = normalizeTemplateAndNumbers(tplEnRaw);
        const locNorm = normalizeTemplateAndNumbers(tplLocRaw);
        const rawVals = Array.isArray(m.values) ? m.values : [];
        let valIdx = 0;
        const values = [];
        tplEnRaw.replace(/\+?#/g, () => {
          const raw = valIdx < rawVals.length ? rawVals[valIdx] : '';
          valIdx += 1;
          const num = raw === '' || raw == null ? NaN : Number(raw);
          values.push(Number.isFinite(num) ? num : NaN);
          return '#';
        });
        const finalValues = values.length ? values : enNorm.values;
        const hasBlank = finalValues.some(v => !Number.isFinite(v));
        const displayTpl = locNorm.templateKey ? cleanText(tplLocRaw) : cleanText(tplEnRaw);
        const displayText = hasBlank ? displayTpl : renderTemplateWithValues(
          cleanText(tplLocRaw).replace(NUMERIC_TOKEN_RE, tok => (tok.startsWith('+') ? '+#' : '#')),
          finalValues,
          lang,
        );
        const optionSuffix = m.optionText ? ` [${m.optionText}]` : '';
        mods.push({
          bucket,
          templateKey: enNorm.templateKey + optionSuffix.toLowerCase(),
          values: finalValues,
          displayTemplate: displayTpl,
          displayText: (displayText || displayTpl) + optionSuffix,
          tier: m.tier ?? null,
          sourceFlags: Array.isArray(m.sourceFlags) ? [...m.sourceFlags] : [],
          tagChips: Array.isArray(m.tagChips) ? m.tagChips : [],
          modId: m.id ?? null,
        });
      }
    }
    return mods;
  }

  // Item object (PoB2 equipped item or history record item)
  const groups = source.affixData?.groups;
  if (groups) {
    for (const bucket of ['implicits', 'prefixes', 'suffixes', 'others']) {
      for (const row of groups[bucket] ?? []) {
        const enLines = Array.isArray(row?.linesByLang?.en) && row.linesByLang.en.length
          ? row.linesByLang.en
          : Array.isArray(row?.lines) && row.lines.length
            ? row.lines
            : row?.text ? [row.text] : [];
        const locLines = Array.isArray(row?.linesByLang?.[lang]) && row.linesByLang[lang].length
          ? row.linesByLang[lang]
          : Array.isArray(row?.linesByLang?.tw) && row.linesByLang.tw.length
            ? row.linesByLang.tw
            : Array.isArray(row?.linesByLang?.cn) && row.linesByLang.cn.length
              ? row.linesByLang.cn
              : enLines;
        const enText = enLines.map(cleanText).filter(Boolean).join('\n');
        const locText = locLines.map(cleanText).filter(Boolean).join('\n') || enText;
        if (!enText) continue;
        const enNorm = normalizeTemplateAndNumbers(enText);
        const tierRaw = row?.clipboard?.tier ?? row?.tier ?? null;
        const sourceFlags = Array.isArray(row?.sourceFlags) ? [...row.sourceFlags] : [];
        for (const f of row?.tagKeys ?? []) {
          if (['fractured', 'desecrated', 'crafted', 'enchant', 'rune'].includes(f) && !sourceFlags.includes(f)) {
            sourceFlags.push(f);
          }
        }
        mods.push({
          bucket,
          templateKey: enNorm.templateKey,
          values: enNorm.values,
          displayTemplate: locText,
          displayText: locText,
          tier: Number.isFinite(tierRaw) ? Number(tierRaw) : (row?.tierNote || null),
          sourceFlags,
          tagChips: [],
          modId: null,
        });
      }
    }
    return mods;
  }

  for (const line of source.mods ?? []) {
    const cleaned = cleanText(line);
    if (!cleaned || /^(?:corrupted|mirrored|已腐化|已污染|已複製|已复制)$/i.test(cleaned)) continue;
    const norm = normalizeTemplateAndNumbers(cleaned);
    mods.push({
      bucket: 'others',
      templateKey: norm.templateKey,
      values: norm.values,
      displayTemplate: cleaned,
      displayText: cleaned,
      tier: null,
      sourceFlags: [],
      tagChips: [],
      modId: null,
    });
  }
  return mods;
}

function sameValues(a, b) {
  if (a.length !== b.length) return false;
  return a.every((v, i) => {
    if (!Number.isFinite(v) || !Number.isFinite(b[i])) return false;
    return Math.abs(v - b[i]) < 1e-6;
  });
}

function computeDeltas(beforeVals, afterVals) {
  if (beforeVals.length !== afterVals.length) return null;
  const deltas = [];
  for (let i = 0; i < beforeVals.length; i++) {
    const b = beforeVals[i];
    const a = afterVals[i];
    if (!Number.isFinite(b) || !Number.isFinite(a)) return null;
    deltas.push(a - b);
  }
  return deltas;
}

function formatDeltaSummary(beforeVals, afterVals, deltas) {
  if (!deltas?.length) return '';
  if (deltas.length === 1) return fmtSigned(deltas[0]);
  return deltas.map(d => (isNearZero(d) ? '0' : fmtSigned(d))).join(' / ');
}

function formatValuesSummary(vals) {
  if (!vals?.length) return '';
  return vals.map(v => (Number.isFinite(v) ? fmtNum(v) : '?')).join(' / ');
}

function bestValueDistance(a, b) {
  if (a.length !== b.length || !a.length) return Infinity;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) return Infinity;
    sum += Math.abs(a[i] - b[i]);
  }
  return sum;
}

export function computeEquipmentAffixDiff(equippedItem, candidateOrCard, lang = 'tw') {
  const beforeMods = normalizeModsFromSource(equippedItem, lang);
  const afterMods = normalizeModsFromSource(candidateOrCard, lang);
  const isEmptySlot = !equippedItem;

  const metaDiffs = [];
  if (equippedItem && candidateOrCard) {
    const bm = extractMetaFromSource(equippedItem, lang);
    const am = extractMetaFromSource(candidateOrCard, lang);
    if (bm && am) {
      if (bm.baseEn && am.baseEn && bm.baseEn.toLowerCase() !== am.baseEn.toLowerCase()) {
        metaDiffs.push({
          key: 'base',
          label: tr(lang, '底材', '底材', 'Base'),
          before: bm.baseLoc || bm.baseEn,
          after: am.baseLoc || am.baseEn,
          delta: '',
          direction: 'changed',
        });
      }
      if (Number.isFinite(bm.quality) && Number.isFinite(am.quality) && bm.quality !== am.quality) {
        const d = am.quality - bm.quality;
        metaDiffs.push({
          key: 'quality',
          label: tr(lang, '品质', '品質', 'Quality'),
          before: `${bm.quality}%`,
          after: `${am.quality}%`,
          delta: `${fmtSigned(d)}%`,
          direction: d > 0 ? 'up' : 'down',
        });
      }
      if (bm.sockets !== am.sockets && (bm.sockets || am.sockets)) {
        metaDiffs.push({
          key: 'sockets',
          label: tr(lang, '插槽', '插槽', 'Sockets'),
          before: bm.sockets || tr(lang, '无', '無', 'None'),
          after: am.sockets || tr(lang, '无', '無', 'None'),
          delta: '',
          direction: 'changed',
        });
      }
      if (Number.isFinite(bm.ilvl) && Number.isFinite(am.ilvl) && bm.ilvl !== am.ilvl) {
        const d = am.ilvl - bm.ilvl;
        metaDiffs.push({
          key: 'ilvl',
          label: tr(lang, '物等', '物等', 'iLvl'),
          before: String(bm.ilvl),
          after: String(am.ilvl),
          delta: fmtSigned(d),
          direction: d > 0 ? 'up' : 'down',
        });
      }
      // Local defense properties when comparing item-vs-item
      if (!bm.isCard && !am.isCard) {
        const defKeys = new Set([...Object.keys(bm.defences), ...Object.keys(am.defences)]);
        for (const dk of defKeys) {
          const bd = bm.defences[dk];
          const ad = am.defences[dk];
          const bv = bd?.value ?? 0;
          const av = ad?.value ?? 0;
          if (Math.abs(av - bv) < 1e-6) continue;
          const suffix = (ad || bd).suffix || '';
          const d = av - bv;
          metaDiffs.push({
            key: `def_${dk}`,
            label: (ad || bd).label,
            before: fmtNum(bv) + suffix,
            after: fmtNum(av) + suffix,
            delta: fmtSigned(d) + suffix,
            direction: d > 0 ? 'up' : 'down',
          });
        }
      }
    }
  }

  const usedBefore = new Set();
  const usedAfter = new Set();
  const same = [];
  const changed = [];
  const candidateModStates = new Map();

  const pairExact = (bIdx, aIdx) => {
    usedBefore.add(bIdx);
    usedAfter.add(aIdx);
    const b = beforeMods[bIdx];
    const a = afterMods[aIdx];
    same.push({ bucket: a.bucket, before: b, after: a });
    if (a.modId) candidateModStates.set(a.modId, { state: 'same', beforeValues: b.values, deltas: null, deltaText: '' });
  };

  const pairChanged = (bIdx, aIdx) => {
    usedBefore.add(bIdx);
    usedAfter.add(aIdx);
    const b = beforeMods[bIdx];
    const a = afterMods[aIdx];
    const deltas = computeDeltas(b.values, a.values);
    const deltaText = formatDeltaSummary(b.values, a.values, deltas);
    const beforeValuesText = formatValuesSummary(b.values);
    const afterValuesText = formatValuesSummary(a.values);
    const direction = deltas?.length
      ? (deltas.every(d => d >= 0) && deltas.some(d => d > 0) ? 'up'
        : deltas.every(d => d <= 0) && deltas.some(d => d < 0) ? 'down' : 'mixed')
      : 'mixed';
    changed.push({
      bucket: a.bucket,
      before: b,
      after: a,
      beforeValues: b.values,
      afterValues: a.values,
      beforeValuesText,
      afterValuesText,
      deltas,
      deltaText,
      direction,
    });
    if (a.modId) {
      candidateModStates.set(a.modId, {
        state: 'changed',
        beforeValues: b.values,
        beforeValuesText,
        deltas,
        deltaText,
        direction,
      });
    }
  };

  // Pass 1: exact match within same bucket
  for (let ai = 0; ai < afterMods.length; ai++) {
    const a = afterMods[ai];
    const bi = beforeMods.findIndex((b, idx) => !usedBefore.has(idx) && b.bucket === a.bucket && b.templateKey === a.templateKey && sameValues(b.values, a.values));
    if (bi >= 0) pairExact(bi, ai);
  }
  // Pass 1b: exact match across explicit buckets (handles prefix/suffix bucket drift)
  for (let ai = 0; ai < afterMods.length; ai++) {
    if (usedAfter.has(ai)) continue;
    const a = afterMods[ai];
    if (!EXPLICIT_BUCKETS.has(a.bucket)) continue;
    const bi = beforeMods.findIndex((b, idx) => !usedBefore.has(idx) && EXPLICIT_BUCKETS.has(b.bucket) && b.templateKey === a.templateKey && sameValues(b.values, a.values));
    if (bi >= 0) pairExact(bi, ai);
  }

  // Pass 2: same template, different values (closest value pair first, same bucket preferred)
  const runChangedPass = crossBucket => {
    for (let ai = 0; ai < afterMods.length; ai++) {
      if (usedAfter.has(ai)) continue;
      const a = afterMods[ai];
      if (crossBucket && !EXPLICIT_BUCKETS.has(a.bucket)) continue;
      let bestBi = -1;
      let bestDist = Infinity;
      for (let bi = 0; bi < beforeMods.length; bi++) {
        if (usedBefore.has(bi)) continue;
        const b = beforeMods[bi];
        const bucketOk = crossBucket ? EXPLICIT_BUCKETS.has(b.bucket) : b.bucket === a.bucket;
        if (!bucketOk || b.templateKey !== a.templateKey) continue;
        const dist = bestValueDistance(b.values, a.values);
        if (bestBi < 0 || dist < bestDist) {
          bestBi = bi;
          bestDist = dist;
        }
      }
      if (bestBi >= 0) pairChanged(bestBi, ai);
    }
  };
  runChangedPass(false);
  runChangedPass(true);

  const added = [];
  for (let ai = 0; ai < afterMods.length; ai++) {
    if (usedAfter.has(ai)) continue;
    const a = afterMods[ai];
    added.push({ bucket: a.bucket, mod: a });
    if (a.modId) candidateModStates.set(a.modId, { state: 'added', beforeValues: null, deltas: null, deltaText: '' });
  }

  const removed = [];
  for (let bi = 0; bi < beforeMods.length; bi++) {
    if (usedBefore.has(bi)) continue;
    const b = beforeMods[bi];
    removed.push({ bucket: b.bucket, mod: b });
  }

  return {
    isEmptySlot,
    metaDiffs,
    changed,
    added,
    removed,
    same,
    candidateModStates,
    counts: {
      changed: changed.length,
      added: added.length,
      removed: removed.length,
      same: same.length,
      totalDiff: changed.length + added.length + removed.length + metaDiffs.length,
    },
  };
}

function bucketLabel(bucket, lang) {
  const tuple = BUCKET_LABELS[bucket] || BUCKET_LABELS.others;
  return tr(lang, tuple[0], tuple[1], tuple[2]);
}

function formatTierChip(tier) {
  if (tier == null || tier === '') return '';
  return typeof tier === 'number' ? `T${tier}` : String(tier);
}

export function renderAffixDiffPanel({
  diff,
  make,
  lang = 'tw',
  beforeTitle = '',
  afterTitle = '',
  compact = false,
  simSummary = null,
  onJumpToPanel = null,
}) {
  const root = make('div', 'edp-affix-panel' + (compact ? ' is-compact' : ''));
  if (!diff) return root;

  // Header summary chips
  const summaryBar = make('div', 'edp-affix-summary');
  summaryBar.append(
    make('span', 'edp-count-pill is-changed', tr(lang, `~ ${diff.counts.changed} 变动`, `~ ${diff.counts.changed} 變動`, `~ ${diff.counts.changed}`)),
    make('span', 'edp-count-pill is-up', tr(lang, `+ ${diff.counts.added} 新增`, `+ ${diff.counts.added} 新增`, `+ ${diff.counts.added}`)),
    make('span', 'edp-count-pill is-down', tr(lang, `- ${diff.counts.removed} 失去`, `- ${diff.counts.removed} 失去`, `- ${diff.counts.removed}`)),
    make('span', 'edp-count-pill is-flat', tr(lang, `= ${diff.counts.same} 相同`, `= ${diff.counts.same} 相同`, `= ${diff.counts.same}`)),
  );
  root.append(summaryBar);

  if (diff.isEmptySlot) {
    root.append(make('div', 'edp-affix-note', tr(lang, '当前栏位为空，右侧全部词条均为新增增益。', '目前欄位為空，右側全部詞綴均為新增增益。', 'Current slot is empty. All candidate mods are additions.')));
  } else if (diff.counts.totalDiff === 0) {
    root.append(make('div', 'edp-affix-note', tr(lang, '两侧装备的词条与数值完全一致。', '兩側裝備的詞綴與數值完全一致。', 'Both items have identical modifiers and values.')));
  }

  // Base / meta / local defence diffs
  if (diff.metaDiffs.length) {
    const metaSec = make('section', 'edp-affix-section');
    metaSec.append(make('h4', '', tr(lang, '基础与属性差距', '基礎與屬性差距', 'Base & Meta Diff')));
    const metaGrid = make('div', 'edp-meta-diff-grid');
    for (const m of diff.metaDiffs) {
      const chip = make('div', `edp-meta-diff-row is-${m.direction}`);
      chip.append(make('span', 'edp-meta-diff-label', m.label));
      const vals = make('span', 'edp-meta-diff-vals');
      vals.append(
        make('span', 'edp-kpi-before', m.before),
        make('span', 'edp-kpi-arrow', '→'),
        make('strong', '', m.after),
      );
      chip.append(vals);
      if (m.delta) {
        chip.append(make('span', `stat-delta-pill edp-delta-pill is-${m.direction}`, m.delta));
      }
      metaGrid.append(chip);
    }
    metaSec.append(metaGrid);
    root.append(metaSec);
  }

  const mkRowBadges = (bucket, tier, signText, signCls) => {
    const badges = make('div', 'edp-affix-badges');
    if (signText) badges.append(make('span', `edp-affix-sign ${signCls}`, signText));
    badges.append(make('span', `edp-affix-bucket is-${bucket}`, bucketLabel(bucket, lang)));
    const tLabel = formatTierChip(tier);
    if (tLabel) badges.append(make('span', 'affix-tier', tLabel));
    return badges;
  };

  // Section 1: Changed values
  if (diff.changed.length) {
    const sec = make('section', 'edp-affix-section');
    sec.append(make('h4', '', tr(lang, `数值变动 (${diff.changed.length})`, `數值變動 (${diff.changed.length})`, `Changed (${diff.changed.length})`)));
    const list = make('div', 'edp-affix-list');
    for (const entry of diff.changed) {
      const row = make('div', `edp-affix-row is-changed is-dir-${entry.direction}`);
      const top = make('div', 'edp-affix-row-top');
      top.append(mkRowBadges(entry.bucket, entry.after.tier, '~', 'is-changed'));
      if (entry.deltaText) {
        const pillCls = entry.direction === 'up' ? 'is-up' : entry.direction === 'down' ? 'is-down' : 'is-changed';
        top.append(make('span', `stat-delta-pill edp-delta-pill ${pillCls}`, entry.deltaText));
      }
      const text = make('div', 'edp-affix-text', entry.after.displayText);
      const valLine = make('div', 'edp-affix-values');
      if (beforeTitle) valLine.append(make('span', 'edp-affix-side', beforeTitle));
      valLine.append(
        make('span', 'edp-kpi-before', entry.beforeValuesText || formatValuesSummary(entry.beforeValues)),
        make('span', 'edp-kpi-arrow', '→'),
      );
      if (afterTitle) valLine.append(make('span', 'edp-affix-side', afterTitle));
      valLine.append(make('strong', 'edp-affix-after-val', entry.afterValuesText || formatValuesSummary(entry.afterValues)));
      row.append(top, text, valLine);
      list.append(row);
    }
    sec.append(list);
    root.append(sec);
  }

  // Section 2: Added
  if (diff.added.length) {
    const sec = make('section', 'edp-affix-section');
    sec.append(make('h4', '', tr(lang, `换装新增 (${diff.added.length})`, `換裝新增 (${diff.added.length})`, `Added (${diff.added.length})`)));
    const list = make('div', 'edp-affix-list');
    for (const entry of diff.added) {
      const row = make('div', 'edp-affix-row is-added');
      const top = make('div', 'edp-affix-row-top');
      top.append(mkRowBadges(entry.bucket, entry.mod.tier, '+', 'is-up'));
      const text = make('div', 'edp-affix-text', entry.mod.displayText);
      row.append(top, text);
      list.append(row);
    }
    sec.append(list);
    root.append(sec);
  }

  // Section 3: Removed
  if (diff.removed.length) {
    const sec = make('section', 'edp-affix-section');
    sec.append(make('h4', '', tr(lang, `换装失去 (${diff.removed.length})`, `換裝失去 (${diff.removed.length})`, `Removed (${diff.removed.length})`)));
    const list = make('div', 'edp-affix-list');
    for (const entry of diff.removed) {
      const row = make('div', 'edp-affix-row is-removed');
      const top = make('div', 'edp-affix-row-top');
      top.append(mkRowBadges(entry.bucket, entry.mod.tier, '−', 'is-down'));
      const text = make('div', 'edp-affix-text', entry.mod.displayText);
      row.append(top, text);
      list.append(row);
    }
    sec.append(list);
    root.append(sec);
  }

  // Section 4: Same (collapsible)
  if (diff.same.length) {
    const det = make('details', 'edp-affix-same');
    det.append(make('summary', '', tr(lang, `相同保留 (${diff.same.length})`, `相同保留 (${diff.same.length})`, `Unchanged (${diff.same.length})`)));
    const list = make('div', 'edp-affix-list');
    for (const entry of diff.same) {
      const row = make('div', 'edp-affix-row is-same');
      const top = make('div', 'edp-affix-row-top');
      top.append(mkRowBadges(entry.bucket, entry.after.tier, '=', 'is-flat'));
      const text = make('div', 'edp-affix-text', entry.after.displayText);
      row.append(top, text);
      list.append(row);
    }
    det.append(list);
    root.append(det);
  }

  if (simSummary && typeof onJumpToPanel === 'function') {
    const foot = make('div', 'edp-crosslink');
    foot.append(make('span', '', tr(
      lang,
      `面板试算：↑ ${simSummary.up} 提升 · ↓ ${simSummary.down} 下降`,
      `面板試算：↑ ${simSummary.up} 提升 · ↓ ${simSummary.down} 下降`,
      `Panel sim: ↑ ${simSummary.up} · ↓ ${simSummary.down}`,
    )));
    const btn = make('button', 'button edp-crosslink-btn', tr(lang, '查看面板变化 →', '查看面板變化 →', 'Panel diff →'));
    btn.type = 'button';
    btn.addEventListener('click', onJumpToPanel);
    foot.append(btn);
    root.append(foot);
  }

  return root;
}
