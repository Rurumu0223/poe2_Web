import { activeSkills, weaponSetOf } from './equipment-context.js';

const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
const fmt = n => number.format(n);
const finite = Number.isFinite;
const share = (n, total) => total > 0 && n >= 0 && n <= total ? fmt(100 * n / total) + '%' : '';
const attributes = { Intelligence: '智慧', Strength: '力量', Dexterity: '敏捷' };

export function warningText(value, skills, lang = 'cn') {
  const text = typeof value === 'string' ? value : value?.messageZh || value?.message || value?.text || '';
  if (lang === 'en') return text;
  return text.replace(/^You do not meet the (Intelligence|Strength|Dexterity) requirement of (.+?)[.]?$/, (_, attr, name) => {
    const label = skills.find(s => s.names.en === name)?.names[lang] || name;
    return label + '的' + attributes[attr] + (lang === 'tw' ? '需求未滿足。' : '需求未满足。');
  });
}

const related = {
  CombinedDPS: /dps|damage|offen[cs]e|伤害|输出|傷害/i,
  TotalEHP: /ehp|defen[cs]e|surviv|maximumhit|mitigation|生存|防御|防禦/i,
  Mana: /mana|魔力/i, Spirit: /spirit|精魂/i, EnergyShield: /energy.?shield|能量护盾/i,
  Life: /life|生命/i, Armour: /armour|护甲/i, EffectiveBlockChance: /block|格挡/i,
};

function mechanismEntries(items, key) {
  return items.filter(entry => !key || entry.dimensions?.some(d => d === key || related[key]?.test(d)))
    .map(entry => {
      const [label, ...notes] = entry.text.split(' · ');
      const badge = [entry.slot, entry.weaponSet && '武器组 ' + entry.weaponSet].filter(Boolean).join(' · ');
      return { label, badge, note: notes.join(' · ') };
    });
}

export function diagnosticSections(build, key, lang = 'cn') {
  const gate = build?.slotGate;
  const sections = [];
  const core = gate?.core ?? (gate?.reasons ?? []).map(text => ({ text }));
  const reasons = mechanismEntries(core, key);
  const missing = (gate?.coreCount || 0) - core.length;
  if (gate?.required && !key && (missing > 0 || !core.length)) {
    reasons.push({ label: missing > 0 ? '另有 ' + missing + ' 项未返回明细。' : 'PoB2 未返回具体机制名称。' });
  }
  if (gate?.required === null && !key) {
    sections.push({ title: '机制检查未完成', tone: 'limit', entries: [{ label: '本次没有取得诊断结果，无法确认计算覆盖范围。' }] });
  }
  if (reasons.length) sections.push({ title: '核心机制未完整模拟', tone: 'limit', entries: reasons, defaultLimit: 3 });
  const others = mechanismEntries(gate?.impactful ?? [], key);
  if (others.length) sections.push({ title: '其他可能影响计算的效果 · ' + others.length + ' 项', tone: 'other', entries: others, defaultLimit: 3 });
  const warnings = build?.summary?.warnings;
  if (Array.isArray(warnings) && warnings.length) {
    const skills = activeSkills(build);
    const text = [...new Set(warnings.map(w => warningText(w, skills, lang)).filter(Boolean))];
    const entries = text.filter(line => !key || ({ Int: /智慧|Intelligence/i, Dex: /敏捷|Dexterity/i, Str: /力量|Strength/i,
      Spirit: /精魂|spirit/i, Mana: /魔力|mana/i, CombinedDPS: /需求|requirement|skill|技能/i })[key]?.test(line))
      .map(label => ({ label }));
    if (entries.length) sections.push({ title: 'PoB2 提醒', tone: 'limit', entries, defaultLimit: 3 });
  }
  return sections;
}

export function diagnosticButton(build, side, { make, describeOnHover, lang = 'cn' }) {
  const sections = diagnosticSections(build, null, lang);
  if (!sections.length) return null;
  const gate = build.slotGate;
  const count = gate?.coreCount || gate?.reasons?.length;
  const headline = gate?.required ? (count ? count + ' 项核心机制未完整模拟' : '部分核心机制未完整模拟')
    : gate?.required === null ? '机制检查未完成' : '有 ' + sections.reduce((n, s) => n + s.entries.length, 0) + ' 项计算提醒';
  const button = make('button', 'pob-info', side + ' · ' + headline);
  button.type = 'button';
  button.append(make('span', '', '查看详情'));
  const details = { title: side + ' · PoB2 计算说明', subtitle: '武器组 ' + weaponSetOf(build) + ' · 点击固定后可滚动查看', sections };
  if (describeOnHover) describeOnHover(button, details);
  else button.title = sections.flatMap(s => s.entries.map(e => [e.label, e.note].filter(Boolean).join(' · '))).join('\n');
  return button;
}

export function numericSection(stats, key) {
  if (!stats || !finite(stats[key])) return null;
  const entries = [];
  let title = '';
  const add = (label, value, suffix = '', basisTag = '') => {
    if (finite(value)) entries.push({ label, value: fmt(value) + suffix, basisTag });
  };
  if (key === 'CombinedDPS') {
    title = '每秒伤害构成';
    const { CombinedDPS: total, TotalDPS: hit, TotalDotDPS: dot } = stats;
    const exact = total > 0 && hit >= 0 && dot >= 0 && finite(hit) && finite(dot)
      && Math.abs(hit + dot - total) < Math.max(1e-7, total * 1e-8);
    if (exact) title += ' · 占技能总伤害';
    add('命中', hit, '', exact ? share(hit, total) : '');
    add('持续', dot, '', exact ? share(dot, total) : '');
    add('平均伤害', stats.AverageDamage);
    add('攻击或施法速度', stats.Speed, ' 次/秒');
    add('命中率', stats.HitChance, '%');
    add('暴击率', stats.CritChance, '%');
    add('暴击倍率', stats.CritMultiplier, ' 倍');
    add('每次魔力消耗', stats.ManaCost);
  } else if (key === 'TotalEHP' || key.endsWith('Resist')) {
    title = '可承受的单次最大伤害';
    for (const [type, label] of Object.entries({ Physical: '物理', Fire: '火焰', Cold: '冰冷', Lightning: '闪电', Chaos: '混沌' })) {
      if (key === 'TotalEHP' || key === type + 'Resist') add(label, stats[type + 'MaximumHitTaken']);
    }
  } else if (['Life', 'Mana', 'Spirit'].includes(key)) {
    title = '资源使用';
    const total = stats[key], free = stats[key + 'Unreserved'];
    if (finite(free)) {
      add(free < 0 ? '不足' : '未保留', Math.abs(free), '', share(free, total));
      if (free <= total) add('已保留', total - free, '', share(total - free, total));
    }
    add('每秒恢复', stats[key + 'RegenRecovery']);
    if (key === 'Mana') add('当前技能每次消耗', stats.ManaCost);
  }
  return entries.length ? { title, tone: 'formula', entries } : null;
}

// Only compare positive additive values within one bucket. "More" is multiplicative.
export function sourceShares(entries) {
  if (entries.length < 2 || !['flat', 'points', 'increased'].includes(entries[0].kind)
      || !entries.every(e => e.kind === entries[0].kind && finite(e.number) && e.number >= 0)) return [];
  const total = entries.reduce((sum, e) => sum + e.number, 0);
  return total > 0 ? entries.map(e => share(e.number, total)) : [];
}
