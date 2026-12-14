export function setupEncyclopedia({ $, make, api, getLang }) {
  let type = 'passive';
  let classes = [];
  let result;
  let selected;
  let request = 0;
  let detailRequest = 0;
  let timer;
  let visible = false;
  let loadingDetail = false;

  const namesText = names => [...new Set([names?.[getLang()], names?.cn, names?.tw, names?.en].filter(Boolean))].join(' · ');

  function renderFilters() {
    const selectedClass = $('encyclopedia-class').value;
    const selectedAscendancy = $('encyclopedia-ascendancy').value;
    $('encyclopedia-class').replaceChildren(new Option('全部职业', ''),
      ...classes.map(entry => new Option(namesText(entry.names), entry.id)));
    $('encyclopedia-class').value = selectedClass;
    const entries = classes.filter(entry => !selectedClass || String(entry.id) === selectedClass).flatMap(entry => entry.ascendancies);
    $('encyclopedia-ascendancy').replaceChildren(new Option('全部升华', ''),
      ...entries.map(entry => new Option(namesText(entry.names), entry.name)));
    $('encyclopedia-ascendancy').value = entries.some(entry => entry.name === selectedAscendancy) ? selectedAscendancy : '';
    $('encyclopedia-class-field').hidden = type !== 'passive';
    $('encyclopedia-ascendancy-field').hidden = type !== 'passive';
    $('encyclopedia-version').disabled = type !== 'passive';
  }

  function renderDetail(entry, loading = false) {
    const host = $('encyclopedia-detail');
    host.replaceChildren();
    if (!entry) {
      host.append(make('p', 'encyclopedia-hint', '选择天赋或宝石，查看简繁英名称与效果。'));
      return;
    }
    host.append(make('p', 'encyclopedia-kind', entry.kind), make('h2', '', entry.names[getLang()] || entry.names.en));
    const languages = [getLang(), ...['cn', 'tw', 'en'].filter(lang => lang !== getLang())];
    const labels = { cn: '简体中文', tw: '繁體中文', en: 'English' };
    const columns = make('div', 'encyclopedia-languages');
    for (const lang of languages) {
      const column = make('section', 'encyclopedia-language');
      column.append(make('h3', '', labels[lang]), make('p', 'encyclopedia-name', entry.names[lang] || entry.names.en));
      const stats = make('ul', 'encyclopedia-stats');
      for (const line of entry.statsByLang?.[lang] ?? []) stats.append(make('li', '', line));
      column.append(stats);
      if (lang !== 'en' && entry.statsByLang?.[lang]?.some(line => entry.statsByLang.en?.includes(line) && /[a-z]{3}/i.test(line))) {
        column.append(make('p', 'encyclopedia-hint', '部分效果暂无译文，沿用原文。'));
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
    if (entry.ascendancy) host.append(make('p', 'encyclopedia-hint', '所属升华 ' + namesText(classes.flatMap(c => c.ascendancies).find(a => a.name === entry.ascendancy)?.names)));
    if (entry.requirements?.length) host.append(make('p', 'encyclopedia-hint', '此天赋需要先解锁前置天赋 ' + entry.requirements.join('、')));
    if (loading) host.append(make('p', 'encyclopedia-hint', '正在读取宝石详情…'));
    if (entry.detailMessage) host.append(make('p', 'encyclopedia-hint', entry.detailMessage));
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

  async function select(entry) {
    selected = entry;
    const token = ++detailRequest;
    loadingDetail = entry.type !== 'passive';
    renderResults();
    renderDetail(entry, entry.type !== 'passive');
    if (entry.type === 'passive') return;
    try {
      const params = new URLSearchParams({ id: entry.id, version: '1_0' });
      const detail = await api('/api/encyclopedia/entry?' + params);
      if (token !== detailRequest || !visible) return;
      loadingDetail = false;
      selected = detail;
      renderDetail(detail);
    } catch (error) {
      if (token === detailRequest && visible) {
        loadingDetail = false;
        selected = { ...entry, detailMessage: error.message };
        renderDetail(selected);
      }
    }
  }

  function renderResults() {
    $('encyclopedia-results').replaceChildren(...(result?.items ?? []).map(entry => {
      const button = make('button', 'encyclopedia-result', '');
      button.type = 'button';
      button.classList.toggle('active', selected?.id === entry.id);
      button.setAttribute('aria-pressed', String(selected?.id === entry.id));
      button.append(make('strong', '', entry.names[getLang()] || entry.names.en), make('span', '', namesText(entry.names)), make('small', '', entry.kind));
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
    const params = new URLSearchParams({ query: $('encyclopedia-query').value, type,
      version: type === 'passive' ? $('encyclopedia-version').value : '1_0',
      classId: $('encyclopedia-class').value, ascendancy: $('encyclopedia-ascendancy').value, offset, limit: 40 });
    try {
      const data = await api('/api/encyclopedia?' + params);
      if (token !== request || !visible) return;
      result = data;
      if (type === 'passive') classes = data.classes;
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
  for (const id of ['encyclopedia-class', 'encyclopedia-ascendancy', 'encyclopedia-version']) {
    $(id).addEventListener('change', () => {
      if (id === 'encyclopedia-version') $('encyclopedia-ascendancy').value = '';
      renderFilters();
      search();
    });
  }
  for (const button of $('encyclopedia-types').querySelectorAll('[data-type]')) {
    button.addEventListener('click', () => {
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
