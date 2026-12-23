import { CAMPAIGN_VERSION, campaignChapters, campaignTotals, expeditionRewards } from './campaign-rewards.js';

const unavailableReasons = {
  'unsupported-tree': '配装的天赋树版本与此剧情清单不同，暂无法对应。',
  'config-unavailable': '本次未能读取 PoB 任务配置，刷新角色后可重试。',
  'not-modeled': '此奖励暂无可对应的 PoB 独立任务字段。',
  'not-exported': '导入配装未提供此任务的配置记录。',
  'unknown-value': '导入配装中的奖励选项暂无法对应。',
  'changed-node': '天赋节点的名称或效果与当前清单不同，暂不计入。',
  'partial-tree': '本次天赋分配记录不完整，暂时无法核对。',
  'unknown-variant': '已分配奖励节点，但无法确定选中了哪一项。',
  'conflicting-variant': '分支编号与天赋效果不一致，暂不计入。',
};

function choiceList(make, reward, chosen) {
  const list = make('ul', 'campaign-choices');
  list.setAttribute('aria-label', reward.name + ' · 任选一项');
  for (const option of reward.choices) {
    const active = option === chosen;
    const item = make('li', 'campaign-choice' + (active ? ' is-selected' : ''));
    item.dataset.choice = option.id;
    const mark = make('span', 'campaign-choice-mark', active ? '✓' : '○');
    mark.setAttribute('aria-hidden', 'true');
    item.append(mark, make('span', '', option.label));
    if (active) item.append(make('strong', '', '已选'));
    list.append(item);
  }
  return list;
}

export function renderCampaignRewardsPanel(root, make, { assessment }) {
  if (assessment?.version !== CAMPAIGN_VERSION) assessment = null;
  const checks = assessment?.checks ?? {};
  const totals = campaignTotals(checks);
  const status = root.querySelector('.campaign-status');
  status.textContent = assessment
    ? '按 PoB 天赋盘和任务配置核对。勾选表示配装已计入，游戏内是否完成仍以任务记录为准。专精书无法逐本核对。'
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
  const checkedResists = totals.checked.fire + totals.checked.cold + totals.checked.lightning;
  stats.replaceChildren(
    ...[['points', '武器组天赋点'], ['spirit', '剧情精魂']].map(([stat, label]) => {
      const count = allRewards.filter(reward => reward.stat === stat).length;
      return metric(label, value(stat), `${totals.checked[stat]} / ${count} 项可核对`);
    }),
    metric('固定抗性奖励', `${checkedResists ? totals.confirmedResistances : '—'} / ${totals.fixedResistances} 项`,
      `${checkedResists} / ${totals.fixedResistances} 项可核对`),
  );

  const resistances = root.querySelector('.campaign-resistances');
  resistances.replaceChildren(...[['fire', '火焰'], ['cold', '冰冷'], ['lightning', '闪电']].map(([stat, label]) => {
    const optional = totals.optional[stat] ? ` · 文身 +${totals.optional[stat]}%` : '';
    const confirmed = totals.checked[stat] ? `+${totals.confirmed[stat]}%` : '—';
    return make('span', '', `${label} ${confirmed} / +${totals.maximum[stat]}%${optional}`);
  }));

  const progress = root.querySelector('.campaign-progress');
  progress.textContent = `六章 · 已计入 ${totals.claimed} · 未计入 ${totals.missing} · 未知 ${totals.unknown}`;
  const onlyPending = root.querySelector('.campaign-pending').checked;
  const onlyChoices = root.querySelector('.campaign-choices-only').checked;
  const chapterList = root.querySelector('.campaign-chapters');
  const previousOpen = new Map([...chapterList.querySelectorAll('details')].map(el => [el.dataset.act, el.open]));
  const sections = [...campaignChapters, { act: 'expedition', rewards: expeditionRewards }];
  const chapterNodes = sections.flatMap(({ act, rewards: all }) => {
    const rewards = onlyChoices ? all.filter(reward => reward.choices) : all;
    const remaining = rewards.filter(reward => !checks[reward.id] || checks[reward.id] === 'missing');
    const displayed = onlyPending ? remaining : rewards;
    if (!displayed.length) return [];
    const group = make('details', 'campaign-chapter');
    group.dataset.act = String(act);
    group.open = previousOpen.get(group.dataset.act) ?? true;
    const heading = make('summary', '');
    const label = act === 'expedition' ? '死境探险 · 另计' : `第 ${act} 章`;
    heading.append(make('strong', '', label), make('span', '', `${rewards.length - remaining.length} / ${rewards.length} 项已计入`));
    group.append(heading);
    for (const reward of displayed) {
      const state = checks[reward.id] ?? '';
      const chosen = reward.choices?.find(choice => choice.id === state);
      const row = make('div', 'campaign-reward');
      row.dataset.reward = reward.id;
      const evidence = assessment?.evidence?.[reward.id];
      row.dataset.state = state === 'missing' ? 'missing' : state === 'claimed' || chosen ? 'claimed' : 'unknown';
      const detail = make('div', 'campaign-reward-detail');
      const title = make('strong', '', reward.name);
      const effect = reward.effect ?? `+${reward.amount} 武器组天赋点`;
      detail.append(title);
      if (reward.task) detail.append(make('span', 'campaign-task', `${reward.area} · ${reward.task}`));
      const choiceHint = reward.id === 'ancient-vows' ? '+1 护符栏位，另选一项' : `${reward.choices?.length} 选 1`;
      detail.append(make('span', 'campaign-effect', reward.choices ? choiceHint : effect));
      const labels = { missing: '未计入', claimed: '✓ 已计入', unknown: '无法确认' };
      const control = make('span', 'campaign-check', labels[row.dataset.state]);
      if (row.dataset.state === 'unknown') {
        const reason = unavailableReasons[assessment?.unavailable?.[reward.id]] ?? '导入配装缺少可用于确认的任务记录。';
        if (reward.stat !== 'points') detail.append(make('span', 'campaign-hint', reason));
      }
      if (evidence) {
        const fromTree = evidence.source === 'tree';
        const source = make('small', '', fromTree ? '天赋盘' : 'PoB 配置');
        if (fromTree) source.title = '天赋节点 ' + evidence.nodeId + (evidence.variantId ? ' · 分支 ' + evidence.variantId : '');
        control.append(source);
        if (evidence.configDiffers) detail.append(make('span', 'campaign-hint', '与旧配置不同，按天赋盘显示。'));
      }
      row.append(detail, control);
      if (reward.choices) row.append(choiceList(make, reward, chosen));
      group.append(row);
    }
    return [group];
  });
  const empty = onlyChoices ? '所有多选一奖励均已识别。' : '所有剧情奖励均已在导入配装中计入。';
  chapterList.replaceChildren(...(chapterNodes.length ? chapterNodes : [make('p', '', empty)]));
}
