import { activeSkills, replacementSlots, swapBlock, weaponSetOf } from './equipment-context.js';
import { renderGameItemCard } from './game-item-card.js';
import { diagnosticButton, numericSection, warningText } from './pob-details.js';

export function differentRows(item, other) {
  const changed = new Set();
  const signature = row => JSON.stringify([row.linesByLang?.en ?? row.lines ?? row.text, row.values, row.sourceFlags]);
  for (const [group, rows] of Object.entries(item?.affixData?.groups ?? {})) {
    const rest = (other?.affixData?.groups?.[group] ?? []).map(signature);
    for (const row of rows) {
      const index = rest.indexOf(signature(row));
      if (index === -1) changed.add(row);
      else rest.splice(index, 1);
    }
  }
  return changed;
}

const metrics = {
  CombinedDPS: ['技能每秒伤害','技能每秒傷害'], TotalDPS: ['命中','命中'], TotalDotDPS: ['持续','持續'],
  Life: ['生命','生命'], EnergyShield: ['能量护盾','能量護盾'], TotalEHP: ['有效生命池','有效生命池'],
  Mana: ['魔力','魔力'], Spirit: ['精魂','精魂'], SpiritUnreserved: ['未保留精魂','未保留精魂'],
  Armour: ['护甲','護甲'], Evasion: ['闪避','閃避'], EffectiveBlockChance: ['格挡','格擋'],
  FireResist: ['火焰抗性','火焰抗性'], ColdResist: ['冰冷抗性','冰冷抗性'], LightningResist: ['闪电抗性','閃電抗性'],
  ChaosResist: ['混沌抗性','混沌抗性'], Str: ['力量','力量'], Dex: ['敏捷','敏捷'], Int: ['智慧','智慧'],
};

export function showEquipmentComparison({ record, getBuild, lang, make, api, makeInlineCopyButton, makeDbLink, describeOnHover, hideTooltip }) {
  const build = getBuild();
  const t = (cn, tw, en) => lang === 'en' ? en : lang === 'tw' ? tw : cn;
  const fmt = n => Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '—';
  const signed = n => (n > 0 ? '+' : '') + fmt(n);
  const dialog = make('dialog', 'equip-compare');
  dialog.setAttribute('aria-labelledby', 'equip-compare-title');
  const header = make('div', 'dialog-title');
  const title = make('h2', '', t('装备对比与试穿','裝備對比與試穿','Compare equipment'));
  title.id = 'equip-compare-title';
  const close = make('button', 'button icon-button', '×');
  close.setAttribute('aria-label', t('关闭','關閉','Close'));
  close.onclick = () => dialog.close();
  header.append(title, close);
  const slots = replacementSlots(build, record.item);
  const skills = activeSkills(build);
  const primary = skills.find(s => s.main);
  const stats = build.summary.coreStats ?? {};
  const summary = make('div', 'equip-baseline', [
    t('原面板','原面板','Original'), t('武器组 ','武器組 ','Weapon set ') + weaponSetOf(build),
    primary?.names[lang], 'DPS ' + fmt(stats.CombinedDPS), t('生命 ','生命 ','Life ') + fmt(stats.Life),
    t('有效生命 ','有效生命 ','EHP ') + fmt(stats.TotalEHP),
  ].filter(Boolean).join('  ·  '));
  const controls = make('div', 'equip-controls');
  const selector = label => {
    const wrap = make('label', '', label);
    const select = make('select');
    wrap.append(select);
    controls.append(wrap);
    return select;
  };
  const position = selector(t('替换位置','替換位置','Slot'));
  for (const slot of slots) position.add(new Option(lang === 'en' ? slot.name : slot.label, slot.name));
  position.disabled = slots.length < 2;
  const skillSelect = selector(t('试算主动技能','試算主動技能','Active skill'));
  for (const s of skills.filter(s => s.enabled || s.main)) {
    const option = new Option('#' + s.key + '  ' + s.names[lang] + (s.level ? ' · Lv' + s.level : '') +
      (s.main ? t('（当前）','（目前）',' (current)') : ''), s.key);
    option.selected = s.main;
    option.disabled = !s.enabled;
    skillSelect.add(option);
  }
  skillSelect.disabled = build.slotGate?.required !== false;
  const start = make('button', 'button primary');
  const ready = t('试算换装','試算換裝','Simulate');
  controls.append(start);
  const cards = make('div', 'equip-pair');
  const reason = make('div', 'model-limit');
  const out = make('div', 'equip-output');
  out.setAttribute('aria-live', 'polite');
  const hint = make('small', '', t('标线突出两侧不同的词条。试算沿用原配置，结果不会写入角色。','標線突出兩側不同的詞綴。試算沿用原配置，結果不會寫入角色。','Marked modifiers differ. Simulation uses your original configuration without saving changes.'));
  const showCard = (label, source, other) => {
    const pane = make('section');
    pane.append(make('h3', '', label));
    const item = source.item;
    pane.append(item ? renderGameItemCard(source, { lang, make, makeInlineCopyButton, makeDbLink,
      showRaw: false, changedRows: differentRows(item, other) }) : make('p', 'notice', t('空栏位','空欄位','Empty slot')));
    cards.append(pane);
  };
  function showResult(result) {
    const table = make('table', 'comparison-stats');
    const head = table.createTHead().insertRow();
    for (const label of [t('属性','屬性','Stat'), t('原装备','原裝備','Before'), t('换装后','換裝後','After'), t('变化','變化','Change')]) {
      head.append(make('th', '', label));
    }
    const body = table.createTBody();
    const unchanged = [];
    for (const row of result.rows) {
      const tr = body.insertRow();
      if (row.key !== 'CombinedDPS' && row.delta === 0) {
        tr.hidden = true;
        unchanged.push(tr);
      }
      const suffix = /Resist|Chance/.test(row.key) ? '%' : '';
      let delta = signed(row.delta) + (suffix ? t(' 点',' 點',' pp') : '');
      if (row.key === 'CombinedDPS' && row.before > 0) delta += ' (' + signed(row.delta / row.before * 100) + '%)';
      const metric = metrics[row.key] ?? [];
      const label = t(metric[0], metric[1], row.key);
      const cell = (phase, side) => {
        const td = make('td');
        const value = fmt(row[phase]) + suffix;
        const section = numericSection(result[phase + 'Stats'], row.key);
        if (section && describeOnHover) {
          const button = make('button', 'stat-value', value);
          button.type = 'button';
          describeOnHover(button, { title: side + ' · ' + label + ' ' + value,
            subtitle: skillSelect.selectedOptions[0].text, sections: [section], alignLeft: phase === 'after' });
          td.append(button);
        } else td.textContent = value;
        return td;
      };
      tr.append(make('th', '', label), cell('before', t('原装备','原裝備','Before')), cell('after', t('换装后','換裝後','After')),
        make('td', row.delta > 0 ? 'stat-higher' : row.delta < 0 ? 'stat-lower' : '', delta));
    }
    out.replaceChildren(make('h3', '', skillSelect.selectedOptions[0].text + ' · ' + position.selectedOptions[0].text));
    for (const warning of result.warnings ?? []) {
      out.append(make('p', 'notice', warningText(warning, skills, lang)));
    }
    out.append(table);
    if (unchanged.length) {
      const more = make('button', 'button');
      const setExpanded = expanded => {
        for (const row of unchanged) row.hidden = !expanded;
        more.setAttribute('aria-expanded', String(expanded));
        more.textContent = (expanded ? t('收起未变化属性','收起未變化屬性','Hide unchanged') :
          t('展开未变化属性','展開未變化屬性','Show unchanged')) + ' (' + unchanged.length + ')';
      };
      more.onclick = () => setExpanded(unchanged[0].hidden);
      setExpanded(false);
      out.append(more);
    }
  }
  let seq = 0;
  function refresh() {
    seq++;
    hideTooltip?.();
    out.replaceChildren();
    const slot = slots.find(s => s.name === position.value);
    const skill = skills.find(s => s.key === skillSelect.value);
    const block = swapBlock(build, record, slot, skill);
    start.textContent = ready;
    start.disabled = Boolean(block);
    const info = diagnosticButton(build, '当前配装', { make, describeOnHover, lang });
    reason.replaceChildren();
    if (block) reason.append(make('div', '', block));
    if (info) reason.append(info);
    reason.hidden = !reason.childElementCount;
    cards.replaceChildren();
    showCard(t('当前装备','目前裝備','Equipped'), { item: slot?.equipped }, record.item);
    showCard(t('候选装备','候選裝備','Candidate'), record, slot?.equipped);
  }
  position.onchange = skillSelect.onchange = refresh;
  start.onclick = async () => {
    if (start.disabled) return;
    const id = ++seq;
    const stale = t('配装已更新，请重新打开对比。','配裝已更新，請重新開啟對比。','Build changed. Reopen comparison.');
    start.disabled = true;
    start.textContent = t('计算中…','計算中…','Calculating…');
    out.replaceChildren();
    try {
      if (getBuild() !== build) throw new Error(stale);
      const result = await api('/api/game-items/simulate', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recordId: record.id, slot: build.slot, revision: build.slotRevision,
          position: position.value, skill: skillSelect.value }) });
      if (id !== seq || !dialog.open) return;
      if (getBuild() !== build || result.position !== position.value || result.skill !== skillSelect.value) throw new Error(stale);
      showResult(result);
    } catch (error) {
      if (id === seq) out.replaceChildren(make('p', 'notice', error.message));
    } finally {
      if (id === seq) { start.disabled = false; start.textContent = ready; }
    }
  };
  dialog.addEventListener('close', () => { seq++; dialog.remove(); }, { once: true });
  dialog.append(header, summary, controls, reason, out, hint, cards);
  document.body.append(dialog);
  refresh();
  dialog.showModal();
  return dialog;
}
