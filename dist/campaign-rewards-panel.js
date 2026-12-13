import { CAMPAIGN_VERSION, campaignChapters, campaignTotals } from './campaign-rewards.js';

export function renderCampaignRewardsPanel(root, make, { entry, hints = {}, onCheck }) {
  const checks = entry?.campaignChecks?.[CAMPAIGN_VERSION] ?? {};
  const totals = campaignTotals(checks);
  const status = root.querySelector('.campaign-status');
  status.textContent = entry
    ? '按游戏里的领奖情况核对。配装配置只供参考，待核对表示无法从导入确认。'
    : '从配装库载入一个角色后即可保存核对进度。';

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
  progress.textContent = `已领取 ${totals.claimed} 项 · 未领取 ${totals.missing} 项 · 待核对 ${totals.unknown} 项`;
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
    heading.append(make('strong', '', `第 ${act} 章`), make('span', '', `${rewards.length - remaining.length} / ${rewards.length} 项已领取`));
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
      if (hints[reward.id]) {
        detail.append(make('span', 'campaign-hint', hints[reward.id] === 'on' ? 'PoB 配装已启用' : 'PoB 配装未启用'));
      }
      const control = make('select', 'campaign-check');
      control.setAttribute('aria-label', `核对${reward.name}`);
      const options = [
        ['', '待核对'], ['missing', '未领取'], ['claimed', reward.choices ? '已领取（选项未记录）' : '已领取'],
        ...(reward.choices ?? []).map(choice => [choice.id, choice.label]),
      ];
      for (const [optionValue, label] of options) {
        const option = make('option', '', label);
        option.value = optionValue;
        control.append(option);
      }
      control.value = state;
      control.disabled = !entry;
      control.addEventListener('change', async () => {
        control.disabled = true;
        try {
          await onCheck(entry.id, reward.id, control.value);
        } catch (error) {
          control.value = state;
          root.querySelector('.campaign-status').textContent = error.message;
        } finally {
          control.disabled = false;
        }
      });
      row.append(detail, control);
      group.append(row);
    }
    return [group];
  });
  chapterList.replaceChildren(...(chapterNodes.length ? chapterNodes : [make('p', '', '所有剧情奖励均已标记为领取。')]));
}
