import { CAMPAIGN_VERSION, campaignChapters, campaignTotals } from './campaign-rewards.js';

export function renderCampaignRewardsPanel(root, make, { assessment }) {
  const checks = assessment?.version === CAMPAIGN_VERSION ? assessment.checks ?? {} : {};
  const totals = campaignTotals(checks);
  const status = root.querySelector('.campaign-status');
  status.textContent = assessment
    ? '已按当前导入配装自动核对，刷新角色后自动重算。「未启用」表示配装未计入该奖励，可回游戏检查。武器组天赋点等未随配装导出的记录显示「数据未提供」。'
    : '导入角色后自动核对剧情奖励。';

  const value = stat => `${totals.checked[stat] ? totals.confirmed[stat] : '—'} / ${totals.maximum[stat]}`;
  const metric = (label, number) => {
    const cell = make('div', 'campaign-metric');
    cell.append(make('span', '', label), make('strong', '', number));
    return cell;
  };
  const stats = root.querySelector('.campaign-summary');
  stats.replaceChildren(
    metric('武器组天赋点', value('points')),
    metric('剧情精魂', value('spirit')),
    metric('固定抗性奖励', `${totals.confirmedResistances} / ${totals.fixedResistances} 项`),
  );

  const resistances = root.querySelector('.campaign-resistances');
  resistances.replaceChildren(...[['fire', '火焰'], ['cold', '冰冷'], ['lightning', '闪电']].map(([stat, label]) => {
    const optional = totals.optional[stat] ? ` · 文身 +${totals.optional[stat]}%` : '';
    const confirmed = totals.checked[stat] ? `+${totals.confirmed[stat]}%` : '—';
    return make('span', '', `${label} ${confirmed} / +${totals.maximum[stat]}%${optional}`);
  }));

  const progress = root.querySelector('.campaign-progress');
  progress.textContent = `已启用 ${totals.claimed} 项 · 未启用 ${totals.missing} 项 · 数据未提供 ${totals.unknown} 项`;
  const onlyPending = root.querySelector('.campaign-pending').checked;
  const chapterList = root.querySelector('.campaign-chapters');
  const previousOpen = new Map([...chapterList.querySelectorAll('details')].map(el => [el.dataset.act, el.open]));
  const chapterNodes = campaignChapters.flatMap(({ act, rewards }) => {
    const remaining = rewards.filter(reward => !checks[reward.id] || checks[reward.id] === 'missing');
    const displayed = onlyPending ? remaining : rewards;
    if (!displayed.length) return [];
    const group = make('details', 'campaign-chapter');
    group.dataset.act = String(act);
    group.open = previousOpen.get(group.dataset.act) ?? true;
    const heading = make('summary', '');
    heading.append(make('strong', '', `第 ${act} 章`), make('span', '', `${rewards.length - remaining.length} / ${rewards.length} 项已启用`));
    group.append(heading);
    for (const reward of displayed) {
      const state = checks[reward.id] ?? '';
      const chosen = reward.choices?.find(choice => choice.id === state);
      const row = make('div', 'campaign-reward');
      row.dataset.state = state === 'missing' ? 'missing' : state === 'claimed' || chosen ? 'claimed' : 'unknown';
      const detail = make('div', 'campaign-reward-detail');
      const title = make('strong', '', reward.name);
      const effect = reward.effect ?? `+${reward.amount} 武器组天赋点`;
      detail.append(title, make('span', 'campaign-task', `${reward.area} · ${reward.task}`),
        make('span', 'campaign-effect', chosen?.label ?? effect));
      const labels = { missing: '未启用', claimed: '已启用', unknown: '数据未提供' };
      const control = make('span', 'campaign-check', labels[row.dataset.state]);
      row.append(detail, control);
      group.append(row);
    }
    return [group];
  });
  chapterList.replaceChildren(...(chapterNodes.length ? chapterNodes : [make('p', '', '所有剧情奖励均已在导入配装中启用。')]));
}
