import { foldSearchText } from '../search-fold.mjs';

export function setupEncyclopedia({ $, make, api, getLang }) {
  let type = 'passive';
  let classes = [];
  let subKinds = [];
  let gearSlugs = [];
  let result;
  let selected;
  let request = 0;
  let detailRequest = 0;
  let timer;
  let visible = false;
  let loadingDetail = false;
  let curSlug = '';
  let curIlvl = '';
  let weightIlvl = '';
  let curPrimary = '';
  let curPool = 'normal';
  let curPoolView = 'tiers';
  let curSideFilter = 'all';
  let curModQuery = '';
  let curDirectedQuery = '';

  const namesText = names => [...new Set([names?.[getLang()], names?.cn, names?.tw, names?.en].filter(Boolean))].join(' · ');
  const pickName = names => names?.[getLang()] || names?.cn || names?.tw || names?.en || '';
  const sideName = side => ({ prefix: '前缀', suffix: '后缀', corrupted: '腐化', corruption_upgrade: '腐化强化' })[side] ?? '其他';
  const weightText = weight => weight == null ? '—' : weight.toLocaleString();
  const fmtPct = share => {
    if (!Number.isFinite(share) || share <= 0) return '0%';
    const pct = share * 100;
    return pct >= 10 ? pct.toFixed(1) + '%' : pct >= 1 ? pct.toFixed(2) + '%' : pct.toFixed(3) + '%';
  };
  const fmtRange = ranges => (ranges ?? []).map(r => (r[0] === r[1] ? String(r[0]) : `${r[0]}–${r[1]}`)).join(', ');

  function makeArtIcon(entry, size = 'sm') {
    const box = make('span', `enc-cur-icon enc-cur-icon-${size} is-${entry?.subKind || 'currency'}`);
    if (entry?.artMode === 'reveal' || entry?.subKind === 'reveal') {
      box.classList.add('is-reveal');
      box.textContent = '✦';
      return box;
    }
    const iconName = entry?.iconName || entry?.names?.en;
    if (!iconName) {
      box.textContent = '◈';
      return box;
    }
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.src = '/api/icon?v=2&name=' + encodeURIComponent(iconName);
    img.addEventListener('error', () => {
      img.remove();
      box.textContent = '◈';
    });
    box.append(img);
    return box;
  }

  function renderFilters() {
    $('encyclopedia-query').placeholder = type === 'weights' ? '输入部位、词条或组合，如 戒指 生命'
      : type === 'unique' ? '搜索暗金、分支或效果，如 法血 火抗、亲和 暴击'
      : type === 'affinity' ? '搜索苍白王谕的分支、标签或奖励'
      : '简体、繁体、English 名称均可搜索与混合输入';
    const selectedClass = $('encyclopedia-class').value;
    const selectedAscendancy = $('encyclopedia-ascendancy').value;
    const selectedSubKind = $('encyclopedia-subkind')?.value ?? '';
    $('encyclopedia-class').replaceChildren(new Option('全部职业', ''),
      ...classes.map(entry => new Option(namesText(entry.names), entry.id)));
    $('encyclopedia-class').value = selectedClass;
    const entries = classes.filter(entry => !selectedClass || String(entry.id) === selectedClass).flatMap(entry => entry.ascendancies);
    $('encyclopedia-ascendancy').replaceChildren(new Option('全部升华', ''),
      ...entries.map(entry => new Option(namesText(entry.names), entry.name)));
    $('encyclopedia-ascendancy').value = entries.some(entry => entry.name === selectedAscendancy) ? selectedAscendancy : '';
    if ($('encyclopedia-subkind')) {
      $('encyclopedia-subkind').replaceChildren(new Option(type === 'unique' ? '全部暗金' : '全部分类', ''),
        ...subKinds.map(sk => new Option(`${pickName(sk.names)} (${sk.count})`, sk.id)));
      $('encyclopedia-subkind').value = subKinds.some(sk => sk.id === selectedSubKind) ? selectedSubKind : '';
    }
    $('encyclopedia-class-field').hidden = type !== 'passive';
    $('encyclopedia-ascendancy-field').hidden = type !== 'passive';
    if ($('encyclopedia-subkind-field')) $('encyclopedia-subkind-field').hidden = !['currency', 'unique'].includes(type);
    $('encyclopedia-version').disabled = type !== 'passive';
  }

  function jumpToCurrency(id, overrides = {}) {
    const match = (result?.items ?? []).find(item => item.id === id);
    if (match) {
      select(match, overrides);
      return;
    }
    select({
      id,
      type: 'currency',
      subKind: 'currency',
      names: { cn: id.replace('currency:', ''), tw: id.replace('currency:', ''), en: id.replace('currency:', '').replaceAll('_', ' ') },
      kind: '通货道具',
    }, overrides);
  }

  function buildScopeToolbar(entry, scope, onFilterInput) {
    const lang = getLang();
    const toolbar = make('div', 'enc-cur-toolbar');

    const slotLabel = make('label', 'enc-cur-ctrl');
    slotLabel.append(make('span', '', '目标装备部位'));
    const slotSelect = make('select', 'enc-cur-select');
    slotSelect.id = 'enc-cur-slot';
    const slugById = new Map(gearSlugs.map(g => [g.slug, g]));
    for (const s of scope.applicableSlugs ?? []) {
      const meta = slugById.get(s);
      const label = meta ? pickName(meta.names) : s;
      slotSelect.append(new Option(label, s));
    }
    slotSelect.value = scope.selectedSlug || '';
    slotSelect.addEventListener('change', () => {
      curSlug = slotSelect.value;
      select(entry, { slug: curSlug, ilvl: curIlvl, primary: curPrimary });
    });
    slotLabel.append(slotSelect);
    if (entry.type === 'weights') {
      const source = make('label', 'enc-cur-ctrl');
      const selector = make('select', 'enc-cur-select');
      selector.id = 'enc-weight-source';
      for (const p of scope.pools) selector.append(new Option((pickName(p.names) || p.id) + ' (' + p.count + ')', p.id));
      selector.value = scope.selectedPool;
      selector.addEventListener('change', () => {
        curSideFilter = 'all';
        curPoolView = 'tiers';
        select(entry, { pool: selector.value });
      });
      source.append(make('span', '', '词条来源'), selector);
      toolbar.append(source);
    } else toolbar.append(slotLabel);

    if (scope.pairedPrimaryOptions?.length > 1) {
      const primLabel = make('label', 'enc-cur-ctrl');
      primLabel.append(make('span', '', '搭配主通货档位'));
      const primSelect = make('select', 'enc-cur-select');
      primSelect.id = 'enc-cur-primary';
      for (const p of scope.pairedPrimaryOptions) {
        const tierHint = p.minLevel > 1 ? ` (词缀 ≥ ${p.minLevel})`
          : p.maxLevel ? ` (物等 ≤ ${p.maxLevel})`
          : '';
        primSelect.append(new Option(`${pickName(p.names)}${tierHint}`, p.id));
      }
      primSelect.value = scope.pairedPrimary?.id || curPrimary || '';
      primSelect.addEventListener('change', () => {
        curPrimary = primSelect.value;
        select(entry, { slug: curSlug, ilvl: curIlvl, primary: curPrimary });
      });
      primLabel.append(primSelect);
      toolbar.append(primLabel);
    }

    if (scope.mode === 'pool') {
      const ilvlLabel = make('label', 'enc-cur-ctrl enc-cur-ctrl-ilvl');
      ilvlLabel.append(make('span', '', entry.type === 'weights' ? '物等上限（100 显示全部）' : '物品等级 (iLvl)'));
      const ilvlRow = make('div', 'enc-cur-ilvl-row');
      const ilvlInput = make('input', 'enc-cur-ilvl-input');
      ilvlInput.id = 'enc-cur-ilvl';
      ilvlInput.type = 'number';
      ilvlInput.min = '1';
      ilvlInput.max = '100';
      ilvlInput.value = String(scope.requestedIlvl ?? 82);
      const applyIlvl = () => {
        const fallback = entry.type === 'weights' ? 100 : 82;
        const nextVal = Math.min(100, Math.max(1, Number.parseInt(ilvlInput.value, 10) || fallback));
        ilvlInput.value = String(nextVal);
        if (nextVal !== scope.requestedIlvl) select(entry, { ilvl: String(nextVal) });
      };
      ilvlInput.addEventListener('change', applyIlvl);
      ilvlInput.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); applyIlvl(); } });
      ilvlRow.append(ilvlInput);
      if (scope.ineligibleIlvl) {
        ilvlRow.append(make('span', 'enc-cur-cap-badge', `物等上限 ≤ ${scope.maxLevel}（当前不可用）`));
      } else if (scope.minLevel > 1) {
        ilvlRow.append(make('span', 'enc-cur-min-badge', `词缀 ≥ ${scope.minLevel}`));
      }
      ilvlLabel.append(ilvlRow);
      toolbar.append(ilvlLabel);

      const viewWrap = make('div', 'enc-cur-ctrl');
      viewWrap.append(make('span', '', '展示方式'));
      const viewSeg = make('div', 'segmented enc-cur-seg');
      for (const [mode, txt] of [['tiers', '逐条 T 阶'], ['families', '按词族汇总']]) {
        const btn = make('button', mode === curPoolView ? 'active' : '', txt);
        btn.type = 'button';
        btn.setAttribute('aria-pressed', String(mode === curPoolView));
        btn.addEventListener('click', () => {
          curPoolView = mode;
          renderDetail(selected, loadingDetail);
        });
        viewSeg.append(btn);
      }
      viewWrap.append(viewSeg);
      if ((!scope.selectedPool || scope.selectedPool === 'normal') && scope.poolMode !== 'desecrated_only') toolbar.append(viewWrap);

      const sideWrap = make('div', 'enc-cur-ctrl');
      sideWrap.append(make('span', '', '位置筛选'));
      if (scope.forcedSide) {
        sideWrap.append(make('span', 'enc-cur-locked-side', scope.forcedSide === 'prefix' ? '预兆锁定新增侧：仅前缀' : '预兆锁定新增侧：仅后缀'));
      } else {
        const sideSeg = make('div', 'segmented enc-cur-seg');
        for (const [side, txt] of [['all', '全部'], ['prefix', '前缀'], ['suffix', '后缀']]) {
          const btn = make('button', side === curSideFilter ? 'active' : '', txt);
          btn.type = 'button';
          btn.setAttribute('aria-pressed', String(side === curSideFilter));
          btn.addEventListener('click', () => {
            curSideFilter = side;
            renderDetail(selected, loadingDetail);
          });
          sideSeg.append(btn);
        }
        sideWrap.append(sideSeg);
      }
      if (!scope.selectedPool || scope.rows.some(row => ['prefix','suffix'].includes(row.affixType))) toolbar.append(sideWrap);

      const filterLabel = make('label', 'enc-cur-ctrl enc-cur-ctrl-query');
      filterLabel.append(make('span', '', scope.summary.measured === false ? '筛选词缀或来源' : '筛选列表词缀（不改总权重分母）'));
      const qInput = make('input', 'enc-cur-query-input');
      qInput.type = 'search';
      qInput.placeholder = '输入词缀关键词、词族或 T1...';
      qInput.value = curModQuery;
      qInput.addEventListener('input', () => {
        curModQuery = qInput.value;
        if (onFilterInput) onFilterInput();
        else renderDetail(selected, loadingDetail);
      });
      filterLabel.append(qInput);
      toolbar.append(filterLabel);
    } else if (scope.mode === 'directed') {
      const filterLabel = make('label', 'enc-cur-ctrl enc-cur-ctrl-query');
      filterLabel.append(make('span', '', '筛选部位或词缀'));
      const qInput = make('input', 'enc-cur-query-input');
      qInput.type = 'search';
      qInput.placeholder = '输入部位名称或词缀效果...';
      qInput.value = curDirectedQuery;
      qInput.addEventListener('input', () => {
        curDirectedQuery = qInput.value;
        if (onFilterInput) onFilterInput();
        else renderDetail(selected, loadingDetail);
      });
      filterLabel.append(qInput);
      toolbar.append(filterLabel);
    }

    if (lang === 'en' && slotSelect.options.length && scope.selectedSlug) {
      slotSelect.title = scope.selectedSlug;
    }
    return toolbar;
  }

  function matchesFilter(row, forcedSide) {
    if (!forcedSide && curSideFilter !== 'all' && row.affixType !== curSideFilter) return false;
    const q = foldSearchText(curModQuery);
    if (!q) return true;
    const hay = foldSearchText([...Object.values(row.templates ?? {}), ...Object.values(row.sourceNames ?? {}),
      row.pobGroup, ...(row.families ?? [])].filter(Boolean).join(' '));
    return q.split(/\s+/).every(term => /^t\d+$/.test(term) ? row.tier === Number(term.slice(1)) : hay.includes(term));
  }

  function createPoolTable(poolData, { forcedSide = null, emptyText = '当前筛选条件下没有匹配词缀。' } = {}) {
    const wrap = make('div', 'enc-cur-table-wrap');
    const table = make('table', 'enc-cur-table');
    const thead = make('thead');
    const headRow = make('tr');
    const headers = curPoolView === 'families'
      ? ['位置', '词族代表词条', '可选 T 数', '物等范围', '权重合计', '全池占比', '同侧占比']
      : ['位置', '阶级 · 物等', '词缀效果与数值区间', '权重', '全池占比', '同侧占比'];
    for (const h of headers) headRow.append(make('th', '', h));
    thead.append(headRow);
    table.append(thead);

    const tbody = make('tbody');
    const fillRows = () => {
      tbody.replaceChildren();
      const sourceList = curPoolView === 'families' ? (poolData.familyRollup ?? []) : (poolData.rows ?? []);
      const list = sourceList.filter(row => matchesFilter(row, forcedSide));
      if (!list.length) {
        const tr = make('tr');
        const td = make('td', 'enc-cur-empty-td', emptyText);
        td.colSpan = headers.length;
        tr.append(td);
        tbody.append(tr);
        return;
      }
      for (const row of list) {
        const tr = make('tr');
        const sideTd = make('td');
        sideTd.append(make('span', `enc-cur-side is-${row.affixType}`, sideName(row.affixType)));
        if (row.pending) {
          const pending = make('span', 'enc-cur-pending-badge', '待核');
          pending.title = row.pending;
          sideTd.append(pending);
        }
        tr.append(sideTd);

        if (curPoolView === 'families') {
          const textTd = make('td', 'enc-cur-mod-cell');
          textTd.append(make('span', 'enc-cur-mod-tpl', pickName(row.templates)));
          if (row.pobGroup) textTd.append(make('small', 'enc-cur-mod-fam', row.pobGroup));
          const countTd = make('td', 'enc-cur-num', `${row.tierCount} 档` + (row.bestTier != null ? ` (最佳 T${row.bestTier})` : ''));
          const lvlTd = make('td', 'enc-cur-num', row.minLevel === row.maxLevel ? `L${row.minLevel}` : `L${row.minLevel}–${row.maxLevel}`);
          const wTd = make('td', 'enc-cur-num', weightText(row.weight));
          tr.append(textTd, countTd, lvlTd, wTd);
        } else {
          const tierTd = make('td', 'enc-cur-num');
          if (row.tier != null) tierTd.append(make('span', 'enc-cur-tier', `T${row.tier}`));
          tierTd.append(make('span', 'enc-cur-lvl', ` L${row.level}`));
          const textTd = make('td', 'enc-cur-mod-cell');
          textTd.append(make('span', 'enc-cur-mod-tpl', pickName(row.templates)));
          const fam = pickName(row.sourceNames) || row.pobGroup || row.families?.[0];
          if (fam) textTd.append(make('small', 'enc-cur-mod-fam', fam));
          const wTd = make('td', 'enc-cur-num', weightText(row.weight));
          if (row.unweighted) wTd.title = '来源记录值 ' + row.rawWeight + '，无可核实的随机权重';
          tr.append(tierTd, textTd, wTd);
        }

        for (const share of [row.totalShare, row.sideShare]) {
          if (share == null) { tr.append(make('td', 'enc-cur-num', '—')); continue; }
          const sTd = make('td', 'enc-cur-share-cell');
          const meter = make('div', 'enc-cur-meter');
          const fill = make('span', 'enc-cur-meter-fill');
          fill.style.width = `${Math.min(100, (share * 100 * 4)).toFixed(1)}%`;
          meter.append(fill);
          sTd.append(make('span', 'enc-cur-share-txt', fmtPct(share)), meter);
          tr.append(sTd);
        }
        tbody.append(tr);
      }
    };
    fillRows();
    table.append(tbody);
    wrap.append(table);
    return { wrap, fillRows };
  }

  function renderKpis(sum) {
    const kpis = make('div', 'enc-cur-kpis');
    const preShare = sum.totalWeight > 0 ? sum.prefixWeight / sum.totalWeight : 0;
    const sufShare = sum.totalWeight > 0 ? sum.suffixWeight / sum.totalWeight : 0;
    const kpiData = [
      ['词缀数', `${sum.totalCount} 条（${sum.familyCount} 类）`],
      ['全池总权重', weightText(sum.totalWeight)],
      ['前缀权重 · 占比', sum.measured === false ? sum.prefixCount + ' 条' : `${weightText(sum.prefixWeight)} · ${fmtPct(preShare)} (${sum.prefixCount} 条)`],
      ['后缀权重 · 占比', sum.measured === false ? sum.suffixCount + ' 条' : `${weightText(sum.suffixWeight)} · ${fmtPct(sufShare)} (${sum.suffixCount} 条)`],
    ];
    for (const [label, val] of kpiData) {
      const box = make('div', 'enc-cur-kpi');
      box.append(make('span', 'enc-cur-kpi-label', label), make('strong', 'enc-cur-kpi-val', val));
      kpis.append(box);
    }
    return kpis;
  }

  function renderExclusiveSection(exclusiveRows, defaultOpen, forcedSide) {
    const details = document.createElement('details');
    details.className = 'enc-cur-exclusive';
    details.open = Boolean(defaultOpen);
    const summaryEl = make('summary', 'enc-cur-exclusive-sum');
    details.append(summaryEl);
    const exWrap = make('div', 'enc-cur-table-wrap');
    const exTable = make('table', 'enc-cur-table');
    const exHead = make('thead');
    const exHr = make('tr');
    for (const h of ['位置', '物等', '专属词缀效果', '来源归属']) exHr.append(make('th', '', h));
    exHead.append(exHr);
    exTable.append(exHead);
    const exBody = make('tbody');
    const rows = exclusiveRows.map(row => {
      const tr = make('tr');
      const sideTd = make('td');
      sideTd.append(make('span', `enc-cur-side is-${row.affixType}`, sideName(row.affixType)));
      const lvlTd = make('td', 'enc-cur-num', `L${row.level}`);
      const modTd = make('td', 'enc-cur-mod-cell', pickName(row.templates));
      const evTd = make('td', '', row.pending ? '待核 · ' + row.pending : '亵渎专属');
      tr.append(sideTd, lvlTd, modTd, evTd);
      exBody.append(tr);
      return tr;
    });
    const fillRows = () => {
      let shown = 0;
      rows.forEach((tr, index) => {
        tr.hidden = !matchesFilter(exclusiveRows[index], forcedSide);
        if (!tr.hidden) shown++;
      });
      summaryEl.textContent = '专属亵渎词缀 · ' + shown + ' / ' + rows.length + ' 条（未提供权重，独立于普通词池）';
    };
    fillRows();
    exTable.append(exBody);
    exWrap.append(exTable);
    details.append(exWrap);
    return { details, fillRows };
  }

  function renderSlotWeights(entry, scope) {
    const details = make('details', 'enc-cur-exclusive enc-slot-weights');
    const slots = scope.slotWeights;
    const labels = new Map(gearSlugs.map(g => [g.slug, pickName(g.names)]));
    details.append(make('summary', 'enc-cur-exclusive-sum', '各部位新增权重对照 · ' + slots.length + ' 类装备'));
    const wrap = make('div', 'enc-cur-table-wrap');
    const table = make('table', 'enc-cur-table');
    const head = make('thead');
    const tr = make('tr');
    for (const text of ['部位 · 点击看明细', '前缀权重 / 条数', '后缀权重 / 条数', '总权重']) tr.append(make('th', '', text));
    head.append(tr);
    const body = make('tbody');
    for (const slot of slots) {
      const row = make('tr', slot.slug === scope.selectedSlug ? 'is-selected-slot' : '');
      const cell = make('td');
      const button = make('button', 'enc-cur-chip', labels.get(slot.slug) || slot.slug);
      button.type = 'button';
      button.addEventListener('click', () => select(entry, { slug: slot.slug, ilvl: curIlvl, primary: curPrimary }));
      cell.append(button);
      row.append(cell);
      for (const side of ['prefix','suffix']) row.append(make('td', 'enc-cur-num',
        weightText(slot[side + 'Weight']) + ' / ' + slot[side + 'Count']));
      row.append(make('td', 'enc-cur-num', slot.measured ? weightText(slot.totalWeight) : '未提供'));
      body.append(row);
    }
    table.append(head, body);
    wrap.append(table);
    details.append(wrap);
    return details;
  }

  function renderCurrencyPool(host, entry, scope) {
    const paired = scope.pairedPrimary;
    const pairedDesc = paired
      ? `当前参考词池：搭配 ${pickName(paired.names)}（${paired.minLevel > 1 ? `词缀 ≥ ${paired.minLevel}` : paired.maxLevel ? `物等 ≤ ${paired.maxLevel}` : '无品阶门槛'}）。`
      : '';
    const note = scope.summary.measured === false
      ? '此来源没有可核实的随机权重。仅列出词条与数量，横线表示占比未知或不适用。'
      : '全池与同侧占比按当前物等的参考权重计算。实际命中率还受装备空位、已有词缀和词族互斥影响。';
    host.append(make('p', 'enc-cur-notice', pairedDesc + note));
    if (scope.slotWeights?.length) host.append(renderSlotWeights(entry, scope));

    if (scope.removalConstraint) {
      const rc = scope.removalConstraint;
      const parts = [];
      if (rc.side) parts.push(`移除限定：仅移除${rc.side === 'prefix' ? '前缀' : '后缀'}`);
      if (rc.lowest) parts.push('移除规则：优先移除当前需求物等最低的显性词缀');
      if (rc.desecrated) parts.push('移除限定：仅移除亵渎词缀');
      if (rc.count > 1) parts.push(`移除数量：一次移除 ${rc.count} 条`);
      const additionNote = !scope.forcedSide && scope.poolMode !== 'desecrated_only' ? '。新增参考池仍包含前后缀。' : '';
      host.append(make('p', 'enc-cur-removal-banner', parts.join(' · ') + additionNote));
    }

    if (scope.status === 'blocked') {
      const ban = make('div', 'enc-cur-blocked-banner');
      ban.append(make('span', '', `当前物等不可用：${scope.blockedReason}，该通货在物等 ${scope.requestedIlvl} 的装备上无法执行。`));
      if (scope.maxLevel) {
        const fixBtn = make('button', 'button enc-cur-fix-ilvl', `切换至最高可用物等（${scope.maxLevel}）`);
        fixBtn.type = 'button';
        fixBtn.addEventListener('click', () => {
          curIlvl = String(scope.maxLevel);
          select(entry, { slug: scope.selectedSlug, ilvl: curIlvl, primary: curPrimary });
        });
        ban.append(fixBtn);
      }
      host.append(ban);
    }

    if (scope.poolMode !== 'desecrated_only') host.append(renderKpis(scope.summary));

    const emptyText = scope.status === 'blocked'
      ? `当前物等（${scope.requestedIlvl}）不可用（允许最高 ${scope.maxLevel}），无可抽取词缀。`
      : '当前筛选条件下没有匹配词缀。';
    const mainTable = createPoolTable(scope, { forcedSide: scope.forcedSide, emptyText });
    const refTable = scope.referencePool
      ? createPoolTable(scope.referencePool, { forcedSide: scope.forcedSide, emptyText: '无参考词缀。' })
      : null;

    const exclusive = scope.exclusiveRows?.length
      ? renderExclusiveSection(scope.exclusiveRows, scope.poolMode === 'desecrated_only', scope.forcedSide) : null;
    const refExclusive = scope.referencePool?.exclusiveRows?.length
      ? renderExclusiveSection(scope.referencePool.exclusiveRows, false, scope.forcedSide) : null;
    host.append(buildScopeToolbar(entry, scope, () => {
      mainTable.fillRows();
      if (refTable) refTable.fillRows();
      exclusive?.fillRows();
      refExclusive?.fillRows();
    }));
    if (scope.poolMode !== 'desecrated_only') host.append(mainTable.wrap);

    if (exclusive) host.append(exclusive.details);

    if (scope.referencePool && refTable) {
      const refDetails = document.createElement('details');
      refDetails.className = 'enc-cur-ref-pool';
      const refSum = scope.referencePool.summary;
      refDetails.append(
        make('summary', 'enc-cur-ref-sum',
          `物等 ${scope.referencePool.ilvl} 上限参考词池（${refSum.totalCount} 条 · 仅作参考，不代表物等 ${scope.requestedIlvl} 可用）`),
        renderKpis(refSum),
        refTable.wrap,
      );
      if (refExclusive) refDetails.append(refExclusive.details);
      host.append(refDetails);
    }
  }

  function renderDirectedScope(host, entry, scope) {
    const sum = scope.summary ?? {};
    const confirmedSlots = sum.confirmedSlotCount ?? sum.slotCount ?? 0;
    const confirmedOutcomes = sum.confirmedOutcomeCount ?? sum.outcomeCount ?? 0;
    const pendingOutcomes = sum.pendingOutcomeCount ?? 0;
    const summaryText = pendingOutcomes > 0
      ? `已确认适配 ${confirmedSlots} 类装备部位（${confirmedOutcomes} 条词缀），另有 ${pendingOutcomes} 条待核结果已单独标出且未计入已确认数。`
      : `已确认适配 ${confirmedSlots} 类装备部位，共 ${confirmedOutcomes} 条定向结果（按部位一一对应，不与普通词池竞争随机权重）。`;
    host.append(make('p', 'encyclopedia-hint', summaryText));

    const wrap = make('div', 'enc-cur-table-wrap');
    const table = make('table', 'enc-cur-table');
    const thead = make('thead');
    const hr = make('tr');
    for (const h of ['装备部位', '位置', '定向添加词缀', '需求物等', '生成方式']) hr.append(make('th', '', h));
    thead.append(hr);
    table.append(thead);

    const tbody = make('tbody');
    const fillRows = () => {
      tbody.replaceChildren();
      const q = curDirectedQuery.trim().toLowerCase();
      let count = 0;
      for (const slot of scope.slotMatrix ?? []) {
        const slotLabel = pickName(slot.slugNames) || slot.slug;
        for (const res of slot.results ?? []) {
          const modText = pickName(res.templates);
          const hay = `${slotLabel} ${slot.slug} ${modText} ${res.templates?.en ?? ''} ${res.templates?.cn ?? ''} ${res.pending ?? ''}`.toLowerCase();
          if (q && !q.split(/\s+/).every(term => hay.includes(term))) continue;
          count++;
          const tr = make('tr');
          const isPending = res.status === 'pending' || Boolean(res.pending);
          if (slot.slug === scope.selectedSlug) tr.classList.add('is-selected-slot');
          if (isPending) tr.classList.add('is-pending-row');
          const slotTd = make('td');
          slotTd.append(make('span', '', slotLabel));
          if (isPending) slotTd.append(make('span', 'enc-cur-pending-badge', '待核'));
          const sideTd = make('td');
          sideTd.append(make('span', `enc-cur-side is-${res.affixType}`, res.affixType === 'prefix' ? '前缀' : '后缀'));
          const modTd = make('td', 'enc-cur-mod-cell');
          modTd.append(make('span', 'enc-cur-mod-tpl', modText));
          if (isPending) modTd.append(make('small', 'enc-cur-mod-fam is-pending-note', `待核：${res.pending || '尚未交叉复核'}`));
          else if (res.mark) modTd.append(make('small', 'enc-cur-mod-fam', '深渊领主印记'));
          else if (res.ranges?.length) modTd.append(make('small', 'enc-cur-mod-fam', `区间: ${fmtRange(res.ranges)}`));
          const lvlTd = make('td', 'enc-cur-num', `L${res.level ?? 1}`);
          tr.append(slotTd, sideTd, modTd, lvlTd, make('td', 'enc-cur-num', isPending ? '待核' : '定向添加'));
          tbody.append(tr);
        }
      }
      if (!count) {
        const tr = make('tr');
        const td = make('td', 'enc-cur-empty-td', '没有匹配的部位或词缀。');
        td.colSpan = 5;
        tr.append(td);
        tbody.append(tr);
      }
    };
    host.append(buildScopeToolbar(entry, scope, fillRows));
    fillRows();
    table.append(tbody);
    wrap.append(table);
    host.append(wrap);
  }

  function renderCurrencyDetail(host, entry, loading) {
    const lang = getLang();
    const head = make('div', 'enc-cur-head');
    head.append(makeArtIcon(entry, 'lg'));

    const titleWrap = make('div', 'enc-cur-head-main');
    titleWrap.append(
      make('p', 'encyclopedia-kind', pickName(entry.subKindLabels) || entry.kind),
      make('h2', '', pickName(entry.names)),
      make('p', 'enc-cur-trilingual', namesText(entry.names)),
    );
    head.append(titleWrap);

    const links = make('div', 'enc-cur-head-links');
    const url = entry.dbUrls?.[lang] || entry.dbUrls?.cn || entry.dbUrls?.en;
    if (url) {
      const primaryLink = make('a', 'button encyclopedia-source', '在编年史查看');
      primaryLink.href = url;
      primaryLink.target = '_blank';
      primaryLink.rel = 'noopener noreferrer';
      links.append(primaryLink);
    }
    head.append(links);
    host.append(head);

    const rules = entry.rules ?? {};
    const pills = make('div', 'enc-cur-pills');
    const rarityTxt = { normal: '普通', magic: '魔法', rare: '稀有' };
    if (rules.rarity?.length) pills.append(make('span', 'enc-cur-pill', `要求稀有度：${rules.rarity.map(r => rarityTxt[r] || r).join(' / ')}`));
    if (rules.to) pills.append(make('span', 'enc-cur-pill is-accent', `升级为：${rarityTxt[rules.to] || rules.to}`));
    if (rules.minLevel > 1) pills.append(make('span', 'enc-cur-pill is-gold', `词缀等级 ≥ ${rules.minLevel}`));
    if (rules.maxLevel) pills.append(make('span', 'enc-cur-pill is-gold', `装备物等 ≤ ${rules.maxLevel}`));
    if (rules.effect?.add) pills.append(make('span', 'enc-cur-pill is-gold', rules.effect.add === 'prefix' ? '锁定前缀' : '锁定后缀'));
    if (rules.effect?.remove) pills.append(make('span', 'enc-cur-pill is-gold', rules.effect.remove === 'prefix' ? '移除限定前缀' : '移除限定后缀'));
    if (pills.children.length) host.append(pills);

    const statRaw = entry.statsByLang?.[lang] ?? entry.statsByLang?.cn ?? '';
    const statLines = Array.isArray(statRaw) ? statRaw : String(statRaw).split('\n').filter(Boolean);
    if (statLines.length) {
      const statUl = make('ul', 'encyclopedia-stats enc-cur-rules-list');
      for (const line of statLines) statUl.append(make('li', '', line));
      host.append(statUl);
    }

    if (entry.linkedOmens?.length || entry.linkedPrimaries?.length || entry.linkedDirectedCount > 0) {
      const cross = make('div', 'enc-cur-cross');
      if (entry.linkedOmens?.length) {
        const block = make('div', 'enc-cur-cross-group');
        block.append(make('span', 'enc-cur-cross-label', '可搭配预兆'));
        const row = make('div', 'enc-cur-chips');
        for (const o of entry.linkedOmens) {
          const btn = make('button', 'enc-cur-chip', pickName(o.names));
          btn.type = 'button';
          btn.addEventListener('click', () => jumpToCurrency(o.id, { primary: entry.id }));
          row.append(btn);
        }
        block.append(row);
        cross.append(block);
      }
      if (entry.linkedPrimaries?.length || entry.linkedDirectedCount > 0) {
        const block = make('div', 'enc-cur-cross-group');
        block.append(make('span', 'enc-cur-cross-label', '联动主通货'));
        const row = make('div', 'enc-cur-chips');
        for (const p of entry.linkedPrimaries ?? []) {
          const btn = make('button', 'enc-cur-chip', pickName(p.names));
          btn.type = 'button';
          btn.addEventListener('click', () => jumpToCurrency(p.id));
          row.append(btn);
        }
        if (entry.linkedDirectedCount > 0) {
          row.append(make('span', 'enc-cur-chip is-static', `+ ${entry.linkedDirectedCount} 种精髓 / 合金`));
        }
        block.append(row);
        cross.append(block);
      }
      host.append(cross);
    }

    if (loading && !entry.craftScope) {
      host.append(make('p', 'encyclopedia-hint', '正在计算部位词缀池与权重占比…'));
      return;
    }
    if (entry.detailMessage) {
      host.append(make('p', 'encyclopedia-hint', entry.detailMessage));
    }

    const scope = entry.craftScope;
    if (!scope) return;

    const scopeBox = make('section', 'enc-cur-scope');
    const scopeTitle = scope.mode === 'pool'
      ? '部位词条范围与权重占比'
      : scope.mode === 'directed'
        ? '各部位定向添加词缀对照'
        : '适用部位与状态操作说明';
    scopeBox.append(make('h3', 'enc-cur-scope-title', scopeTitle));
    if (scope.mode === 'pool') renderCurrencyPool(scopeBox, entry, scope);
    else if (scope.mode === 'directed') renderDirectedScope(scopeBox, entry, scope);
    else {
      scopeBox.append(make('p', 'encyclopedia-hint', '此通货属于装备状态 / 数值 / 锁定或移除类操作，不按独立权重词池抽取新词缀。'));
      if (scope.applicableSlugs?.length) {
        const slugById = new Map(gearSlugs.map(g => [g.slug, g]));
        const tags = make('div', 'enc-cur-chips');
        for (const s of scope.applicableSlugs) {
          const meta = slugById.get(s);
          tags.append(make('span', 'enc-cur-chip is-static', meta ? pickName(meta.names) : s));
        }
        scopeBox.append(tags);
      }
    }
    host.append(scopeBox);
  }

  function renderCard(column, card, lang, engine) {
    const text = (cn, tw, en) => ({ cn, tw, en })[lang];
    const group = (title, lines) => {
      if (!lines?.length) return;
      column.append(make('h4', 'enc-effect-title', title));
      const list = make('ul', 'encyclopedia-stats enc-effects');
      for (const line of lines) list.append(make('li', '', line));
      column.append(list);
    };
    const source = engine ? 'PoB2 ' + engine.version + ' · Lv. ' + engine.level : 'PoE2DB';
    column.append(make('small', 'enc-effect-source', source));
    const attributes = [...(card.properties ?? [])];
    if (engine) {
      for (const [value, label, unit] of [
        [engine.mana, text('魔力消耗', '魔力消耗', 'Mana cost'), ''],
        [engine.castTime, text('基础动作时间', '基礎動作時間', 'Base action time'), ' s'],
        [engine.cooldown, text('冷却', '冷卻', 'Cooldown'), ' s'],
        [engine.crit, text('暴击率', '暴擊率', 'Critical chance'), '%'],
      ]) if (value > 0) attributes.push(label + ' ' + value + unit);
    }
    if (attributes.length) column.append(make('p', 'enc-gem-properties', attributes.join(' · ')));
    for (const line of card.description ?? []) column.append(make('p', 'enc-gem-description', line));
    for (const section of card.sections) {
      group(section.title || text('具体效果', '具體效果', 'Effects'), section.effects);
    }
    const quality = engine ? ' 20%' : '';
    group(text('品质效果', '品質效果', 'Quality') + quality, card.quality);
    group(text('替代品质', '替代品質', 'Alternate quality') + quality, card.alternateQuality);
  }

  function renderDetail(entry, loading = false) {
    const host = $('encyclopedia-detail');
    host.replaceChildren();
    if (!entry) {
      const hints = { weights: '从左侧选择部位，查看各来源的词条、品阶和权重。也可以直接搜索「戒指 生命」。',
        affinity: '选择苍白王谕的亲和分支，查看对应标签和每档件数奖励。',
        unique: '按暗金或效果搜索，选择分支查看具体效果、触发条件和市集选项。',
        currency: '选择通货，查看各部位新增词条、权重和可搭配的预兆。' };
      host.append(make('p', 'encyclopedia-hint', hints[type] || '选择天赋或宝石，查看简繁英名称与具体效果。'));
      return;
    }
    if (entry.type === 'currency') {
      renderCurrencyDetail(host, entry, loading);
      return;
    }
    host.append(make('p', 'encyclopedia-kind', effectLabel(entry)), make('h2', '', entry.names[getLang()] || entry.names.en));
    if (entry.type === 'weights') {
      if (entry.detailMessage) host.append(make('p', 'encyclopedia-hint', entry.detailMessage));
      if (loading) host.append(make('p', 'encyclopedia-hint', '正在读取词条权重…'));
      if (entry.craftScope) {
        const box = make('section', 'enc-cur-scope');
        renderCurrencyPool(box, entry, entry.craftScope);
        host.append(box);
      }
      return;
    }
    if (entry.owner) {
      host.append(make('p', 'enc-cur-notice enc-affinity-note', pickName(entry.note)));
      if (entry.type === 'affinity') host.append(make('p', 'encyclopedia-hint', pickName({
        cn: '亲和分支名采用项目补译。', tw: '親和分支名稱採用專案補譯。', en: 'Chinese branch names are project translations.',
      })));
    }
    if (loading) host.append(make('p', 'encyclopedia-hint', '正在核对宝石效果与品质…'));
    const languages = [getLang(), ...['cn', 'tw', 'en'].filter(lang => lang !== getLang())];
    const labels = { cn: '简体中文', tw: '繁體中文', en: 'English' };
    const columns = make('div', 'encyclopedia-languages');
    for (const lang of languages) {
      const column = make('section', 'encyclopedia-language');
      column.append(make('h3', '', labels[lang]), make('p', 'encyclopedia-name', entry.names[lang] || entry.names.en));
      const db = entry.cardsByLang?.[lang];
      const offline = entry.engineCard?.cards?.[lang];
      if (entry.type === 'affinity') {
        column.append(make('span', 'enc-cur-pill is-accent', entry.tags[lang]));
        const list = make('ol', 'enc-affinity-rewards');
        entry.rewards.forEach((reward, i) => {
          const li = make('li');
          li.append(make('strong', '', (i + 1) + (lang === 'en' ? ' pc' : ' 件')), make('span', '', reward[lang]));
          list.append(li);
        });
        column.append(list);
      } else if (entry.owner) {
        column.append(make('p', 'encyclopedia-description', entry.description[lang]));
      } else if (db || offline) {
        const useDb = db?.sections.length || (db && !offline?.sections.length);
        const card = useDb ? db : offline;
        renderCard(column, card, lang, useDb ? null : entry.engineCard);
        if (lang !== 'en' && [...card.description, ...card.sections.flatMap(s => s.effects)].some(s => /^[a-z ]{6}/i.test(s))) {
          column.append(make('p', 'encyclopedia-hint', '部分说明暂无译文，沿用原文。'));
        }
      } else {
        const stats = make('ul', 'encyclopedia-stats');
        for (const line of entry.statsByLang?.[lang] ?? []) stats.append(make('li', '', line));
        column.append(stats);
        if (lang !== 'en' && entry.statsByLang?.[lang]?.some(line => entry.statsByLang.en?.includes(line) && /[a-z]{3}/i.test(line))) {
          column.append(make('p', 'encyclopedia-hint', '部分效果暂无译文，沿用原文。'));
        }
      }
      const url = entry.dbUrls?.[lang];
      if (url) {
        const link = make('a', 'button encyclopedia-source', '在编年史查看');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        column.append(link);
      }
      columns.append(column);
    }
    host.append(columns);
    if (entry.owner) {
      host.append(make('p', 'encyclopedia-hint', entry.tradeId
        ? namesText(entry.owner) + ' · Trade2 ' + entry.tradeId : pickName({
          cn: '当前市集映射未核对通过，仅供查阅。', tw: '目前市集對應未通過核對，僅供查閱。',
          en: 'The current market option is unverified. This entry is for reference only.',
        })));
      return;
    }
    if (entry.ascendancy) host.append(make('p', 'encyclopedia-hint', '所属升华 ' + namesText(classes.flatMap(c => c.ascendancies).find(a => a.name === entry.ascendancy)?.names)));
    if (entry.requirements?.length) host.append(make('p', 'encyclopedia-hint', '此天赋需要先解锁前置天赋 ' + entry.requirements.join('、')));
    if (entry.detailMessage) host.append(make('p', 'encyclopedia-hint', entry.detailMessage));
    if (entry.engineCard || Object.keys(entry.cardsByLang ?? {}).length) return;
    if (entry.description) {
      host.append(make('h3', '', 'PoB2 原文说明'), make('p', 'encyclopedia-description', entry.description));
    }
    const properties = [Number.isFinite(entry.maxLevel) && '最高等级 ' + entry.maxLevel,
      Number.isFinite(entry.manaCost) && '基础魔力消耗 ' + entry.manaCost,
      Number.isFinite(entry.castTime) && '基础施法时间 ' + entry.castTime + ' 秒'].filter(Boolean);
    if (properties.length) host.append(make('p', 'encyclopedia-hint', properties.join(' · ')));
    if (entry.qualityStats?.length) {
      host.append(make('h3', '', '品质效果原文'));
      const quality = make('ul', 'encyclopedia-stats');
      for (const line of entry.qualityStats) quality.append(make('li', '', line));
      host.append(quality);
    }
  }

  async function select(entry, overrides = {}) {
    if (overrides.slug !== undefined) curSlug = overrides.slug;
    if (overrides.ilvl !== undefined) {
      if (entry.type === 'weights') weightIlvl = overrides.ilvl;
      else curIlvl = overrides.ilvl;
    }
    if (overrides.primary !== undefined) curPrimary = overrides.primary;
    const isScopeRefresh = selected?.id === entry.id && Object.keys(overrides).length > 0;
    if (!isScopeRefresh) {
      curSideFilter = 'all';
      curPoolView = 'tiers';
      curPool = entry.match?.pool || 'normal';
      curModQuery = entry.match?.terms?.join(' ') || '';
      curDirectedQuery = '';
      curPrimary = overrides.primary ?? '';
      selected = entry;
    }
    if (overrides.pool) curPool = overrides.pool;
    const token = ++detailRequest;
    loadingDetail = entry.type !== 'passive' && !entry.owner;
    renderResults();
    renderDetail(selected, loadingDetail);
    if (!loadingDetail) return;
    try {
      const params = new URLSearchParams({ id: entry.id, version: '1_0' });
      if (entry.type === 'weights') {
        params.set('pool', curPool);
        if (weightIlvl) params.set('ilvl', weightIlvl);
      }
      if (entry.type === 'currency') {
        if (curSlug) params.set('slug', curSlug);
        if (curIlvl) params.set('ilvl', curIlvl);
        if (curPrimary) params.set('primary', curPrimary);
      }
      const detail = await api('/api/encyclopedia/entry?' + params);
      if (token !== detailRequest || !visible) return;
      loadingDetail = false;
      if (entry.type === 'currency' && detail.craftScope?.selectedSlug) curSlug = detail.craftScope.selectedSlug;
      if (detail.craftScope?.pairedPrimary?.id) curPrimary = detail.craftScope.pairedPrimary.id;
      selected = detail;
      renderDetail(detail);
    } catch (error) {
      if (token === detailRequest && visible) {
        loadingDetail = false;
        selected = { ...selected, craftScope: undefined, detailMessage: error.message };
        renderDetail(selected);
      }
    }
  }

  function effectLabel(entry) {
    if (!entry.owner) return entry.kind;
    return [pickName(entry.owner), pickName(entry.group.labels), pickName(entry.tags)].filter(Boolean).join(' · ');
  }

  function renderResults() {
    $('encyclopedia-results').replaceChildren(...(result?.items ?? []).map(entry => {
      const button = make('button', 'encyclopedia-result', '');
      button.type = 'button';
      button.classList.toggle('active', selected?.id === entry.id);
      button.classList.toggle('is-currency', entry.type === 'currency');
      button.setAttribute('aria-pressed', String(selected?.id === entry.id));
      if (entry.type === 'currency') {
        const textWrap = make('span', 'enc-cur-res-text');
        textWrap.append(
          make('strong', '', pickName(entry.names)),
          make('span', '', namesText(entry.names)),
          make('small', '', pickName(entry.subKindLabels) || entry.kind),
        );
        button.append(makeArtIcon(entry, 'sm'), textWrap);
      } else {
        button.append(make('strong', '', pickName(entry.names)), make('span', '', namesText(entry.names)),
          make('small', '', effectLabel(entry)));
        if (entry.owner && entry.description) button.append(make('span', 'enc-effect-summary', pickName(entry.description)));
      }
      button.addEventListener('click', () => select(entry));
      return button;
    }));
  }

  async function search(offset = 0) {
    clearTimeout(timer);
    const token = ++request;
    ++detailRequest;
    selected = null;
    result = null;
    loadingDetail = false;
    renderDetail(null);
    $('encyclopedia-status').textContent = '正在查询…';
    $('encyclopedia-results').setAttribute('aria-busy', 'true');
    $('encyclopedia-results').replaceChildren();
    $('encyclopedia-prev').disabled = true;
    $('encyclopedia-next').disabled = true;
    $('encyclopedia-range').textContent = '';
    const params = new URLSearchParams({
      query: $('encyclopedia-query').value,
      type,
      version: type === 'passive' ? $('encyclopedia-version').value : '1_0',
      classId: $('encyclopedia-class').value,
      ascendancy: $('encyclopedia-ascendancy').value,
      subKind: $('encyclopedia-subkind')?.value ?? '',
      offset,
      limit: 40,
    });
    try {
      const data = await api('/api/encyclopedia?' + params);
      if (token !== request || !visible) return;
      result = data;
      if (type === 'passive') classes = data.classes;
      if (data.subKinds?.length) subKinds = data.subKinds;
      if (data.gearSlugs?.length) gearSlugs = data.gearSlugs;
      renderFilters();
      renderResults();
      $('encyclopedia-status').textContent = data.count ? `找到 ${data.count} 条` : '没有匹配的名称';
      $('encyclopedia-range').textContent = data.count ? `${data.offset + 1}–${Math.min(data.offset + data.limit, data.count)} / ${data.count}` : '';
      $('encyclopedia-prev').disabled = !data.offset;
      $('encyclopedia-next').disabled = data.offset + data.limit >= data.count;
    } catch (error) {
      if (token === request && visible) $('encyclopedia-status').textContent = error.message;
    } finally {
      if (token === request) $('encyclopedia-results').removeAttribute('aria-busy');
    }
  }

  $('encyclopedia-search').addEventListener('submit', event => { event.preventDefault(); search(); });
  $('encyclopedia-query').addEventListener('input', () => {
    ++request;
    ++detailRequest;
    clearTimeout(timer);
    timer = setTimeout(() => search(), 180);
  });
  for (const id of ['encyclopedia-class', 'encyclopedia-ascendancy', 'encyclopedia-version', 'encyclopedia-subkind']) {
    const el = $(id);
    if (!el) continue;
    el.addEventListener('change', () => {
      if (id === 'encyclopedia-version') $('encyclopedia-ascendancy').value = '';
      renderFilters();
      search();
    });
  }
  for (const button of $('encyclopedia-types').querySelectorAll('[data-type]')) {
    button.addEventListener('click', () => {
      if (type !== button.dataset.type) {
        subKinds = [];
        if ($('encyclopedia-subkind')) $('encyclopedia-subkind').value = '';
      }
      type = button.dataset.type;
      for (const tab of $('encyclopedia-types').querySelectorAll('[data-type]')) {
        tab.classList.toggle('active', tab === button);
        tab.setAttribute('aria-pressed', String(tab === button));
      }
      renderFilters();
      search();
    });
  }
  $('encyclopedia-prev').addEventListener('click', () => search(Math.max(0, result.offset - result.limit)));
  $('encyclopedia-next').addEventListener('click', () => search(result.offset + result.limit));

  return {
    setVisible(value) {
      visible = value;
      clearTimeout(timer);
      if (value) search();
      else { ++request; ++detailRequest; }
    },
    rerenderLang() { if (visible) { renderFilters(); renderResults(); renderDetail(selected, loadingDetail); } },
  };
}
