import { connectEngine } from './engine-rpc.mjs';
import { translateGemName, translateSupportStat } from './l10n.mjs';
import { getVerifiedFourDomainLinks } from './trade-affix-links.mjs';

const supportCache = new Map();

function clean(text) {
  return text.replace(/\^x[\da-f]{6}|\^\d/gi, '').trim();
}

function displayedGems(lines) {
  const gems = new Map();
  const active = [];
  let section;
  for (const line of lines ?? []) {
    const text = clean(line.raw ?? line.text ?? '');
    const header = text.match(/^Active Skill #(\d+):$/);
    if (header) {
      section = { index: Number(header[1]), names: [] };
      active.push(section);
      continue;
    }
    if (text.endsWith(':')) section = undefined;
    if (!section) continue;
    const match = text.match(/^(.+?)\s+(\d+)(\+\d+)?\/(\d+)(\+\d+)?(?:\s+C([+-]\d+)?)?$/);
    if (!match) continue;
    const [, name, level, addedLevel, quality, addedQuality, corruptionLevel] = match;
    section.names.push(name);
    const key = [name, level, quality].join('/');
    const value = {
      effectiveLevel: Number(level) + Number(addedLevel ?? 0),
      effectiveQuality: Number(quality) + Number(addedQuality ?? 0),
      corrupted: /\sC(?:[+-]\d+)?$/.test(text),
      corruptionLevel: Number(corruptionLevel ?? 0),
    };
    if (!gems.has(key)) gems.set(key, value);
    else if (JSON.stringify(gems.get(key)) !== JSON.stringify(value)) gems.set(key, null);
  }
  return { gems, active };
}

function lookupSupport(gem, cli) {
  const name = gem.name || gem.nameSpec;
  if (!name || !gem.gemId) return Promise.resolve(null);
  if (!supportCache.has(gem.gemId)) {
    supportCache.set(gem.gemId, cli(['data', 'gem', name, '--limit', '16', '--fields', 'items'])
      .then(({ items }) => {
        const match = items?.find(item => item.gemId === gem.gemId);
        if (!match) return null;
        const tier = match.name.match(/\s(I|II|III|IV|V)$/)?.[1]
          ?? (items.some(item => [name + ' II', name + ' III'].includes(item.name)) ? 'I' : undefined);
        return { ...match, tier };
      })
      .catch(() => {
        supportCache.delete(gem.gemId);
        return null;
      }));
  }
  return supportCache.get(gem.gemId);
}

export async function getSkillSources(runtime, slot, skills, cli, { rootDir, dataDir = rootDir, engineDir, installRoot } = {}) {
  const rpc = await connectEngine(runtime, slot).catch(() => null);
  const groups = (skills.groups ?? []).filter(group => group.gems?.length);
  const gems = new Map(groups.flatMap(group => group.gems.filter(gem => gem.support && gem.gemId)
    .map(gem => [gem.gemId, gem])));
  const [tooltips, supports] = await Promise.all([
    Promise.all(groups.map(group => rpc?.('group_tooltip', { index: group.index }).catch(() => null))),
    Promise.all([...gems.values()].map(gem => lookupSupport(gem, cli))),
  ]);
  const supportById = new Map(supports.filter(Boolean).map(item => [item.gemId, item]));
  const verifiedGems = getVerifiedFourDomainLinks({ baseRoot: rootDir, dataDir })?.gems ?? null;
  return {
    ...skills,
    groups: (skills.groups ?? []).map(group => {
      const index = groups.indexOf(group);
      const displayed = displayedGems(tooltips[index]?.lines);
      const enrichedGems = (group.gems ?? []).map((gem, gemIdx) => {
        const match = [gem.nameSpec, gem.name].map(name => displayed.gems.get([name, gem.level, gem.quality].join('/')))
          .find(Boolean);
        const support = supportById.get(gem.gemId);
        const isGroupGrantedActive = Boolean((group.source || group.slot) && !gem.support && gemIdx === 0);
        const fromItem = Boolean(gem.fromItem || isGroupGrantedActive);
        const fromNode = Boolean(gem.fromNode || /SkillGemAscendancy/i.test(gem.gemId ?? ''));
        const isInnate = /SkillGem(?:PlayerDefault|Innate)/i.test(gem.gemId ?? '') || (!gem.gemId && Boolean(gem.skillId));
        const tradeable = Boolean(!fromItem && !fromNode && !isInnate);
        const verified = gem.gemId ? verifiedGems?.[gem.gemId] : null;
        const localized = translateGemName(rootDir, engineDir, installRoot, gem.name || gem.nameSpec, gem.nameZh, support?.tier, dataDir, {
          verifiedSlug: verified?.poe2dbSlug ?? null,
        });
        const supportStats = support?.stats;
        const supportEffects = supportStats?.length
          ? supportStats.map(line => translateSupportStat(engineDir, installRoot, line))
          : undefined;
        return {
          ...gem,
          ...match,
          ...(fromItem ? { fromItem: true } : {}),
          ...(fromNode ? { fromNode: true } : {}),
          names: localized.names,
          poe2dbSlug: verified?.poe2dbSlug || localized.slug || undefined,
          dbUrls: localized.dbUrls,
          ...(tradeable && verified?.tradeCategory ? { tradeCategory: verified.tradeCategory } : {}),
          ...(verified?.tradeOptionIds?.length ? { tradeOptionIds: verified.tradeOptionIds } : {}),
          supportStats,
          supportEffects,
          supportDescription: support?.description,
          supportTier: support?.tier,
        };
      });
      const firstActive = enrichedGems.find(g => !g.support);
      const displayNames = firstActive?.names
        ?? translateGemName(rootDir, engineDir, installRoot, group.displayLabel, group.displayLabelZh, undefined, dataDir).names;
      return {
        ...group,
        displayNames,
        supportBindings: displayed.active.length ? displayed.active : undefined,
        gems: enrichedGems,
      };
    }),
  };
}
