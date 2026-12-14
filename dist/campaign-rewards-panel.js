import { CAMPAIGN_VERSION, campaignChapters, campaignTotals } from './campaign-rewards.js';

const unavailableReasons = {
  'unsupported-tree': '配装的天赋树版本与此剧情清单不同，暂无法对应。',
  'config-unavailable': '本次未能读取 PoB 任务配置，刷新角色后可重试。',
  'not-modeled': '此奖励暂无可对应的 PoB 独立任务字段。',
  'not-exported': '导入配装未提供此任务的配置记录。',
  'unknown-value': '导入配装中的奖励选项暂无法对应。',
};

export function renderCampaignRewardsPanel(root, make, { assessment }) {
  const checks = assessment?.version === CAMPAIGN_VERSION ? assessment.checks ?? {} : {};
  const totals = campaignTotals(checks);
  const status = root.querySelector('.campaign-status');
  status.textContent = assessment
    ? '依据导入配装中的 PoB 任务配置自动核对，刷新角色后重算。游戏内实际领取情况需要任务记录才能确认。汇总仅统计有配置依据的奖励，缺少记录的项目保留为未知。'
    : '导入角色后自动核对剧情奖励。';

  const value = stat => `${totals.checked[stat] ? totals.confirmed[stat] : '—'} / ${totals.maximum[stat]}`;
  const metric = (label, number, coverage) => {
    const cell = make('div', 'campaign-metric');
    cell.append(make('span', '', label), make('strong', '', number));
    cell.append(make('span', '', coverage));
    return cell;
  };
  const stats = root.querySelector('.campaign-summary');
  const allRewards = campaignChapters.flatMap(chapter => chapter.rewards);
  stats.replaceChildren(
    ...[['points', '武器组天赋点'], ['spirit', '剧情精魂']].map(([stat, label]) => {
      const count = allRewards.filter(reward => reward.stat === stat).length;
      return metric(label, value(stat), `${totals.checked[stat]} / ${count} 项有配置依据`);
    }),
    metric('固定抗性奖励', `${totals.confirmedResistances} / ${totals.fixedResistances} 项`,
      `${totals.checked.fire + totals.checked.cold + totals.checked.lightning} / ${totals.fixedResistances} 项有配置依据`),
  );

  const resistances = root.querySelector('.campaign-resistances');
  resistances.replaceChildren(...[['fire', '火焰'], ['cold', '冰冷'], ['lightning', '闪电']].map(([stat, label]) => {
    const optional = totals.optional[stat] ? ` · 文身 +${totals.optional[stat]}%` : '';
    const confirmed = totals.checked[stat] ? `+${totals.confirmed[stat]}%` : '—';
    return make('span', '', `${label} ${confirmed} / +${totals.maximum[stat]}%${optional}`);
  }));

  const progress = root.querySelector('.campaign-progress');
  progress.textContent = `配装已计入 ${totals.claimed} 项 · 配装未计入 ${totals.missing} 项 · 无法自动确认 ${totals.unknown} 项`;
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
    heading.append(make('strong', '', `第 ${act} 章`), make('span', '', `${rewards.length - remaining.length} / ${rewards.length} 项配装已计入`));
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
      const labels = { missing: '配装未计入', claimed: '配装已计入', unknown: '无法自动确认' };
      const control = make('span', 'campaign-check', labels[row.dataset.state]);
      if (row.dataset.state === 'unknown') {
        const reason = unavailableReasons[assessment?.unavailable?.[reward.id]] ?? '导入配装缺少可用于确认的任务记录。';
        detail.append(make('span', 'campaign-hint', reason));
      }
      control.title = row.dataset.state === 'missing'
        ? 'PoB 配置关闭了此奖励，游戏内领取状态待任务记录确认。'
        : '核对来源为当前导入配装中的 PoB 任务配置。';
      row.append(detail, control);
      group.append(row);
    }
    return [group];
  });
  chapterList.replaceChildren(...(chapterNodes.length ? chapterNodes : [make('p', '', '所有剧情奖励均已在导入配装中计入。')]));
}
