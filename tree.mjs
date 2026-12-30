import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { translatePassiveNode } from './l10n.mjs';
import { getVerifiedFourDomainLinks, PASSIVE_TREE_VERSIONS as treeAssetVersions } from './trade-affix-links.mjs';
import { activeAssetsDir } from './assets-store.mjs';
import { allocatedPassiveIds } from './dist/passive-data.js';
import { campaignRewardNodeIds } from './dist/campaign-rewards.js';

const cache = new Map();
const translatedNodeCache = new Map();
const officialExportCache = new Map();
const treeAtlasFiles = ['skills.webp', 'mastery-effect-active.webp', 'frame.webp'];
const campaignRewardNodeIdSet = new Set(campaignRewardNodeIds);
export const treeAtlases = treeAssetVersions.flatMap(version =>
  treeAtlasFiles.map(file => `/tree/${version}/${file}`));

function treeAtlasesFor(version) {
  return treeAssetVersions.includes(version)
    ? treeAtlasFiles.map(file => `/tree/${version}/${file}`)
    : [];
}

// Official tree exports are bundled per PoB tree version so node IDs and sprite frames stay aligned.

export function reloadTreeData() {
  officialExportCache.clear();
  cache.clear();
  translatedNodeCache.clear();
}

function iconFrame(node, atlases) {
  let atlas = 0;
  let image;
  if (node.isMastery) {
    atlas = 1;
    image = atlases.masteries['masteryEffectActive:' + node.activeEffectImage];
  } else if (node.isJewelSocket) {
    atlas = 2;
    image = atlases.frames['frame:JewelFrameUnallocated'];
  } else {
    const size = node.isKeystone ? 'keystone' : node.isNotable ? 'notable' : 'normal';
    for (const prefix of new Set([size, 'normal', 'notable', 'keystone'])) {
      image = atlases.skills[prefix + 'Active:' + node.icon];
      if (image) break;
    }
  }
  if (!image) return;
  const { x, y, w, h } = image.frame;
  return [atlas, x, y, w, h];
}

function officialTreeEdges(data, rawNodes) {
  if (Array.isArray(data.edges)) return data.edges;

  const edgeByKey = new Map();
  const connectionByKey = new Map();
  for (const node of rawNodes) {
    const from = Number(node.skill);
    if (!Number.isFinite(from)) continue;
    for (const connection of node.connections ?? []) {
      const to = Number(connection.to);
      if (!Number.isFinite(to)) continue;
      const key = `${Math.min(from, to)}/${Math.max(from, to)}`;
      connectionByKey.set(key, connection);
    }
  }

  for (const node of rawNodes) {
    const from = Number(node.skill);
    if (!Number.isFinite(from)) continue;
    for (const rawTarget of [...(node.out ?? []), ...(node.in ?? [])]) {
      const to = Number(rawTarget);
      if (!Number.isFinite(to)) continue;
      const key = `${Math.min(from, to)}/${Math.max(from, to)}`;
      if (edgeByKey.has(key)) continue;
      const connection = connectionByKey.get(key) ?? {};
      edgeByKey.set(key, { ...connection, from: Math.min(from, to), to: Math.max(from, to) });
    }
  }
  return [...edgeByKey.values()];
}

function identityKey(value) {
  return String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}

function treeIdentity(classes, nodes, tree) {
  const classId = tree.classId == null ? null : Number(tree.classId);
  const requestedClass = identityKey(tree.className);
  const requestedAscendancy = identityKey(tree.ascendClassName);
  const namedClass = classes.find(entry => requestedClass && identityKey(entry?.name) === requestedClass);
  const owner = classes.find(entry => entry?.ascendancies?.some(asc => requestedAscendancy
    && [asc.name, asc.id, asc.internalId].some(value => identityKey(value) === requestedAscendancy)));
  const classEntry = namedClass ?? owner ?? (Number.isInteger(classId) ? classes[classId] : null);
  const resolvedClassId = classEntry ? classes.indexOf(classEntry) : classId;
  const ascendancies = classEntry?.ascendancies ?? [];
  const ascendancy = ascendancies.find(asc => requestedAscendancy
    && [asc.name, asc.id, asc.internalId].some(value => identityKey(value) === requestedAscendancy))
    ?? ascendancies.find(asc => requestedAscendancy && nodes.some(node => node.isAscendancyStart
      && identityKey(node.name) === requestedAscendancy && node.ascendancyId === asc.id));
  return { classEntry, classId: resolvedClassId, ascendancy };
}

function buildOfficialTree(source, tree, version, { includeLocked = false, questRewards = [] } = {}) {
  const { data } = source;
  const allocated = new Set(allocatedPassiveIds(tree));
  const rawNodes = Object.values(data.nodes);
  const { classId, classEntry, ascendancy } = treeIdentity(data.classes, rawNodes, tree);
  if (tree.ascendClassName && !/^(none|无|無)$/i.test(tree.ascendClassName.trim()) && !ascendancy) return;
  const ascOverrideEntries = ascendancy?.overridePairs && typeof ascendancy.overridePairs === 'object' && !Array.isArray(ascendancy.overridePairs)
    ? Object.entries(ascendancy.overridePairs)
    : [];
  let layoutAscendancyId = ascendancy?.id ?? null;
  if (layoutAscendancyId && !rawNodes.some(node => node.ascendancyId === layoutAscendancyId && node.isAscendancyStart)) {
    const inferredBaseAscId = ascOverrideEntries
      .map(([baseId]) => data.nodes?.[String(baseId)]?.ascendancyId)
      .find(Boolean)
      ?? layoutAscendancyId.replace(/[a-z]+$/i, '');
    if (inferredBaseAscId && rawNodes.some(node => node.ascendancyId === inferredBaseAscId && node.isAscendancyStart)) {
      layoutAscendancyId = inferredBaseAscId;
    }
  }
  const starts = layoutAscendancyId
    ? rawNodes.filter(node => node.ascendancyId === layoutAscendancyId && node.isAscendancyStart)
    : [];
  const ascendancyStart = starts.find(node => allocated.has(node.skill)) ?? starts[0];
  const classStart = rawNodes.find(node => node.classStartIndex?.includes(classId))
    ?? data.nodes[ascendancyStart?.in?.[0]];
  const showAscendancy = Boolean(ascendancyStart && classStart);
  let dx = 0;
  let dy = 0;
  if (showAscendancy) {
    dx = -ascendancyStart.x - (ascendancy.offsetX ?? -classStart.x * .9);
    dy = -ascendancyStart.y - (ascendancy.offsetY ?? -classStart.y * .9);
  }
  const skillOverrides = data.skillOverrides ?? {};
  const overrideMap = {
    ...(classEntry?.overridePairs && !Array.isArray(classEntry.overridePairs) ? classEntry.overridePairs : {}),
    ...(ascendancy?.overridePairs && !Array.isArray(ascendancy.overridePairs) ? ascendancy.overridePairs : {}),
  };
  const isNodeUnlocked = node => {
    const uc = node.unlockConstraint;
    if (!uc) return true;
    if (allocated.has(node.skill)) return true;
    if (uc.ascendancy && uc.ascendancy !== ascendancy?.id && uc.ascendancy !== layoutAscendancyId) return false;
    if (includeLocked) return true;
    if (Array.isArray(uc.nodes) && uc.nodes.length) {
      return uc.nodes.every(reqId => allocated.has(Number(reqId)));
    }
    return true;
  };
  const nodes = rawNodes.filter(node => Number.isFinite(node.x)
    && (!node.ascendancyId || (showAscendancy && node.ascendancyId === layoutAscendancyId))
    && isNodeUnlocked(node))
    .map(node => {
      const isAscendancy = Boolean(node.ascendancyId);
      const ovId = overrideMap[String(node.skill)];
      const ov = ovId != null ? skillOverrides[String(ovId)] : null;
      const effectiveNode = ov ? {
        ...node,
        name: ov.name ?? node.name,
        stats: ov.stats ?? node.stats,
        icon: ov.icon ?? node.icon,
        isNotable: ov.isNotable ?? node.isNotable,
        isKeystone: ov.isKeystone ?? node.isKeystone,
      } : node;
      return {
        id: node.skill,
        x: node.x + (isAscendancy ? dx : 0),
        y: node.y + (isAscendancy ? dy : 0),
        name: effectiveNode.name,
        stats: effectiveNode.stats,
        ascendancy: isAscendancy ? (ascendancy?.id ?? node.ascendancyId) : undefined,
        icon: iconFrame(effectiveNode, source),
        notable: Boolean(effectiveNode.isKeystone || effectiveNode.isNotable || effectiveNode.isJewelSocket),
        major: Boolean(effectiveNode.isKeystone || effectiveNode.isMastery || effectiveNode.isAscendancyStart || effectiveNode.classStartIndex),
        ...(effectiveNode.isKeystone ? { isKeystone: true } : {}),
        ...(effectiveNode.isNotable ? { isNotable: true } : {}),
        ...(effectiveNode.isJewelSocket ? { isJewelSocket: true } : {}),
        ...(effectiveNode.isQuestReward || (version === '1_0' && effectiveNode.isFree
          && effectiveNode.id?.startsWith?.('QuestFlagRewardPassive') && campaignRewardNodeIdSet.has(node.skill)) ? { isQuestReward: true } : {}),
        ...(Array.isArray(effectiveNode.recipe) && effectiveNode.recipe.length ? { recipe: effectiveNode.recipe } : {}),
        ...(effectiveNode.unlockConstraint ? { unlockConstraint: effectiveNode.unlockConstraint } : {}),
      };
    });
  // PoB also allocates standalone campaign rewards. Keep their stats and positions
  // without discarding the official class overrides, icons and curved connections.
  nodes.push(...questRewards);
  const visible = new Set(nodes.map(node => node.id));
  if ([...allocated].some(id => !visible.has(id))) return;

  const edges = [];
  for (const edge of officialTreeEdges(data, rawNodes)) {
    const { from, to } = edge;
    if (!visible.has(from) || !visible.has(to)) continue;
    const start = data.nodes[from];
    const end = data.nodes[to];
    if (start.ascendancyId !== end.ascendancyId) {
      const isEntrance = showAscendancy && (from === classStart.skill && to === ascendancyStart.skill ||
        to === classStart.skill && from === ascendancyStart.skill);
      if (isEntrance) edges.push([from, to]);
      continue;
    }
    const orbit = Number.isFinite(edge.orbitX) && Number.isFinite(edge.orbitY)
      ? { x: edge.orbitX, y: edge.orbitY }
      : edge.orbit === 0 && start.group === end.group && start.orbit === end.orbit
        ? data.groups[start.group]
        : undefined;
    const offset = start.ascendancyId;
    edges.push(orbit
      ? [from, to, orbit.x + (offset ? dx : 0), orbit.y + (offset ? dy : 0)]
      : [from, to]);
  }
  return {
    nodes,
    edges,
    atlases: treeAtlasesFor(version),
    classStart: classStart?.skill,
    ascendancyStart: showAscendancy ? ascendancyStart.skill : undefined,
  };
}

function section(text, key, depth) {
  const indent = '\t'.repeat(depth);
  return text.match(new RegExp('^' + indent + key + '=\\{\\r?\\n([\\s\\S]*?)^' + indent + '\\},?\\r?$', 'm'))?.[1] ?? '';
}

function records(text, depth) {
  const indent = '\t'.repeat(depth);
  return text.matchAll(new RegExp('^' + indent + '\\[(\\d+)\\]=\\{\\r?\\n([\\s\\S]*?)^' + indent + '\\},?\\r?$', 'gm'));
}

function numberField(text, key, depth) {
  const match = text.match(new RegExp('^' + '\t'.repeat(depth) + key + '=(-?[\\d.]+(?:[eE][+-]?\\d+)?)', 'm'));
  return match ? Number(match[1]) : undefined;
}

function stringField(text, key, depth) {
  const value = text.match(new RegExp('^' + '\t'.repeat(depth) + key + '="((?:[^"\\\\]|\\\\.)*)"', 'm'))?.[1];
  return value?.replace(/\\(["\\])/g, '$1').replace(/\\n/g, '\n');
}

function numericList(text) {
  return [...text.matchAll(/\[(\d+)\]=(-?[\d.]+)/g)].reduce((values, [, index, value]) => {
    values[Number(index) - 1] = Number(value);
    return values;
  }, []);
}

async function parseTree(engineDir, version) {
  const text = await readFile(join(engineDir, 'PoE2', 'TreeData', version, 'tree.lua'), 'utf8');
  const radii = numericList(section(text, 'orbitRadii', 2));
  const angles = new Map([...records(section(text, 'orbitAnglesByOrbit', 2), 3)]
    .map(([, id, body]) => [Number(id) - 1, numericList(body)]));
  const groups = new Map([...records(section(text, 'groups', 1), 2)]
    .map(([, id, body]) => [Number(id), [numberField(body, 'x', 3), numberField(body, 'y', 3)]]));
  const nodes = [];
  const classes = [];
  for (const [, id, body] of records(section(text, 'classes', 1), 2)) {
    classes[Number(id)] = {
      name: stringField(body, 'name', 3),
      ascendancies: [...records(section(body, 'ascendancies', 3), 4)].map(([, , asc]) => ({
        name: stringField(asc, 'name', 5),
        id: stringField(asc, 'id', 5),
        internalId: stringField(asc, 'internalId', 5),
        replace: stringField(asc, 'replace', 5),
      })),
    };
  }

  for (const [, id, body] of records(section(text, 'nodes', 1), 2)) {
    const group = groups.get(numberField(body, 'group', 3));
    const orbit = numberField(body, 'orbit', 3);
    const angle = angles.get(orbit)?.[numberField(body, 'orbitIndex', 3)];
    if (!group?.every(Number.isFinite) || !Number.isFinite(angle) || !Number.isFinite(radii[orbit])) continue;
    const isKeystone = /^\t{3}isKeystone=true/m.test(body);
    const isNotable = /^\t{3}isNotable=true/m.test(body);
    const isJewelSocket = /^\t{3}isJewelSocket=true/m.test(body);
    const isMastery = /^\t{3}(?:isOnlyImage|isMastery)=true/m.test(body);
    const isQuestReward = /^\t{3}isQuestReward=true/m.test(body);
    nodes.push({
      id: Number(id),
      x: Math.round(group[0] + Math.sin(angle) * radii[orbit]),
      y: Math.round(group[1] - Math.cos(angle) * radii[orbit]),
      name: stringField(body, 'name', 3),
      iconPath: stringField(body, 'icon', 3)?.replace(/\.dds$/i, '.png'),
      ...(isKeystone ? { isKeystone } : {}),
      ...(isNotable ? { isNotable } : {}),
      ...(isJewelSocket ? { isJewelSocket } : {}),
      ...(isMastery ? { isMastery } : {}),
      ...(isQuestReward ? { isQuestReward } : {}),
      ascendancy: stringField(body, 'ascendancyName', 3),
      isAscendancyStart: /^\t{3}isAscendancyStart=true/m.test(body),
      classesStart: [...section(body, 'classesStart', 3).matchAll(/\[\d+\]="([^"]+)"/g)].map(match => match[1]),
      notable: isNotable || isKeystone || isJewelSocket,
      stats: [...section(body, 'stats', 3).matchAll(/\[\d+\]="((?:[^"\\]|\\.)*)"/g)]
        .map(match => match[1].replace(/\\(["\\])/g, '$1').replace(/\\n/g, '\n')),
      connections: [...section(body, 'connections', 3).matchAll(/^\t{5}id=(\d+),?/gm)].map(match => Number(match[1])),
    });
  }

  if (!nodes.length) throw new Error('无法读取此版本的天赋图坐标。');
  return { nodes, classes };
}

function engineNode({ iconPath, ...node }, official) {
  if (!official || node.isQuestReward) return node;
  // PoB uses DDS paths. Masteries use a separate background image, which
  // is safe to reuse only for the same node and artwork in this tree version.
  const original = official.data.nodes[node.id];
  const activeEffectImage = original?.icon === iconPath ? original?.activeEffectImage : undefined;
  const icon = iconFrame({ ...node, icon: iconPath, activeEffectImage }, official);
  return { ...node, icon, major: Boolean(node.isKeystone || node.isMastery || node.isAscendancyStart || node.classesStart.length) };
}

function buildEngineTree(source, tree, version, official) {
  const { classEntry, ascendancy } = treeIdentity(source.classes, [], tree);
  const classStart = source.nodes.find(node => node.classesStart.some(name =>
    identityKey(name) === identityKey(classEntry?.name || tree.className)));
  const selectedAscendancy = ascendancy?.name || tree.ascendClassName;
  const hasSelectedLayout = source.nodes.some(node => node.isAscendancyStart
    && identityKey(node.ascendancy) === identityKey(selectedAscendancy));
  const ascendancyName = hasSelectedLayout ? selectedAscendancy : ascendancy?.replace || selectedAscendancy;
  const ascendancyStart = source.nodes.find(node => node.isAscendancyStart
    && identityKey(node.ascendancy) === identityKey(ascendancyName));
  const dx = ascendancyStart && classStart ? classStart.x * .9 - ascendancyStart.x : 0;
  const dy = ascendancyStart && classStart ? classStart.y * .9 - ascendancyStart.y : 0;
  const nodes = source.nodes.filter(node => !node.ascendancy
    || identityKey(node.ascendancy) === identityKey(ascendancyName))
    .map(node => ({ ...engineNode(node, official), x: node.x + (node.ascendancy ? dx : 0), y: node.y + (node.ascendancy ? dy : 0) }));
  const byId = new Map(nodes.map(node => [node.id, node]));
  const edges = new Map();
  for (const node of nodes) {
    for (const id of node.connections) {
      if (!byId.has(id) || byId.get(id).ascendancy !== node.ascendancy) continue;
      const from = Math.min(node.id, id);
      const to = Math.max(node.id, id);
      edges.set(from + '/' + to, [from, to]);
    }
  }
  if (classStart && ascendancyStart) edges.set('entrance', [classStart.id, ascendancyStart.id]);
  return { nodes, edges: [...edges.values()], atlases: treeAtlasesFor(version),
    classStart: classStart?.id, ascendancyStart: ascendancyStart?.id };
}

function enrichTreeNodes(nodes, engineDir, installRoot, { baseRoot, dataDir, treeVersion } = {}) {
  if (!engineDir && !baseRoot && !dataDir) return nodes;
  const verifiedPassives = getVerifiedFourDomainLinks({ baseRoot, dataDir, treeVersion })?.passives ?? null;
  return nodes.map(node => {
    const rawVerified = verifiedPassives?.[String(node.id)] ?? null;
    const verified = rawVerified?.name && node.name
      && rawVerified.name.trim().toLowerCase() !== node.name.trim().toLowerCase() ? null : rawVerified;
    const cacheKey = JSON.stringify([engineDir, baseRoot, dataDir, node.id, node.name, node.stats, verified?.poe2dbSlug]);
    let l10n = translatedNodeCache.get(cacheKey);
    if (!l10n) {
      l10n = translatePassiveNode(engineDir, installRoot, node.name, node.stats, {
        rootDir: baseRoot,
        dataDir,
        verifiedSlug: verified?.poe2dbSlug ?? null,
      });
      translatedNodeCache.set(cacheKey, l10n);
    }
    const slug = verified?.poe2dbSlug || l10n.poe2dbSlug || undefined;
    return {
      ...node,
      treeVersion,
      names: l10n.names,
      statsByLang: l10n.statsByLang,
      ...(slug ? { poe2dbId: slug, poe2dbSlug: slug, dbUrls: l10n.dbUrls } : {}),
      ...(verified?.tradeOptionIds?.length ? { tradeOptionIds: verified.tradeOptionIds } : {}),
    };
  });
}

function enrichTreeMetadata(tree, engineDir, installRoot, { baseRoot, dataDir, treeVersion } = {}) {
  if (!tree || (!engineDir && !baseRoot && !dataDir)) return {};
  const verifiedPassives = getVerifiedFourDomainLinks({ baseRoot, dataDir, treeVersion })?.passives ?? null;
  const enrichMapEntry = (entry, idOverride) => {
    if (!entry) return entry;
    const rawName = entry.name || entry.nameZh;
    const rawStats = entry.stats ?? [];
    const nodeId = idOverride ?? entry.id ?? entry.nodeId ?? null;
    const rawVerified = nodeId != null && !entry.conqueredSocket ? verifiedPassives?.[String(nodeId)] : null;
    const isRenamedOverride = Boolean(
      rawVerified?.name && entry.name
      && String(entry.name).trim().toLowerCase() !== String(rawVerified.name).trim().toLowerCase(),
    );
    const verified = isRenamedOverride ? null : rawVerified;
    const l10n = translatePassiveNode(engineDir, installRoot, rawName, rawStats, {
      rootDir: baseRoot,
      dataDir,
      verifiedSlug: verified?.poe2dbSlug ?? null,
    });
    if (entry.nameZh && l10n.names.cn === l10n.names.en) l10n.names.cn = entry.nameZh;
    if (entry.statsZh?.length && l10n.statsByLang.cn.every((s, i) => s === l10n.statsByLang.en[i])) {
      l10n.statsByLang.cn = entry.statsZh;
    }
    const slug = verified?.poe2dbSlug || l10n.poe2dbSlug || undefined;
    return {
      ...entry,
      ...(entry.conqueredSocket ? { jewelNodeId: Number(entry.conqueredSocket) } : {}),
      treeVersion,
      tradeOptionIds: verified?.tradeOptionIds ?? null,
      ...(isRenamedOverride ? { poe2dbId: null, poe2dbSlug: null, dbUrls: null } : {}),
      names: l10n.names,
      statsByLang: l10n.statsByLang,
      ...(slug ? { poe2dbId: slug, poe2dbSlug: slug, dbUrls: l10n.dbUrls } : {}),
    };
  };
  const overrides = tree.overrides
    ? Object.fromEntries(Object.entries(tree.overrides).map(([id, entry]) => [id, enrichMapEntry(entry, id)]))
    : undefined;
  const ascendancyNotables = Array.isArray(tree.ascendancyNotables)
    ? tree.ascendancyNotables.map(entry => enrichMapEntry(entry))
    : undefined;
  const keystones = Array.isArray(tree.keystones)
    ? tree.keystones.map(entry => enrichMapEntry(entry))
    : undefined;
  return {
    ...(overrides ? { overrides } : {}),
    ...(ascendancyNotables ? { ascendancyNotables } : {}),
    ...(keystones ? { keystones } : {}),
  };
}

async function officialTreeSource(version, { baseRoot, dataDir } = {}) {
  const cachedDataPath = dataDir ? join(activeAssetsDir(dataDir), 'tree', version, 'data.json.gz') : null;
  const baseDataPath = baseRoot ? join(baseRoot, 'assets', 'tree', version, 'data.json.gz') : null;
  const chosenSource = (cachedDataPath && existsSync(cachedDataPath))
    ? cachedDataPath
    : (baseDataPath && existsSync(baseDataPath))
      ? baseDataPath
      : 'bundled-url';
  const exportKey = `${version}|${chosenSource}`;
  if (!officialExportCache.has(exportKey)) {
    const bundledData = new URL(`./assets/tree/${version}/data.json.gz`, import.meta.url);
    const loader = chosenSource !== 'bundled-url'
      ? readFile(chosenSource)
      : readFile(bundledData).catch(() => null);
    officialExportCache.set(
      exportKey,
      loader.then(bytes => bytes ? JSON.parse(gunzipSync(bytes)) : null).catch(() => null),
    );
  }
  return officialExportCache.get(exportKey);
}

export async function getPassiveCatalog(version, { engineDir, installRoot, baseRoot, dataDir } = {}) {
  if (!treeAssetVersions.includes(version)) throw new Error('天赋树版本无效。');
  const source = await officialTreeSource(version, { baseRoot, dataDir });
  if (!source) throw new Error('尚未安装此版本的天赋数据。');
  const variants = new Map();
  const classes = source.data.classes.map((entry, classId) => ({
    id: classId, name: entry.name,
    ascendancies: (entry.ascendancies ?? []).filter(asc => asc.name).map(asc => ({ id: asc.id, name: asc.name })),
  }));
  for (const entry of classes) {
    for (const ascendancy of [null, ...entry.ascendancies]) {
      const graph = buildOfficialTree(source, { classId: entry.id, className: entry.name,
        ascendClassName: ascendancy?.name, allocatedNodes: [] }, version, { includeLocked: true });
      for (const node of graph?.nodes ?? []) {
        if (!node.stats?.length) continue;
        const key = JSON.stringify([node.id, node.name, node.stats, node.ascendancy]);
        if (!variants.has(key)) variants.set(key, { ...node, classes: [], ascendancyName: ascendancy?.name });
        const variant = variants.get(key);
        if (!variant.classes.includes(entry.id)) variant.classes.push(entry.id);
      }
    }
  }
  return { version, classes, nodes: enrichTreeNodes([...variants.values()], engineDir, installRoot,
    { baseRoot, dataDir, treeVersion: version }) };
}

function engineTreeSource(engineDir, version) {
  const key = join(engineDir, version);
  if (!cache.has(key)) {
    cache.set(key, parseTree(engineDir, version).catch(error => {
      cache.delete(key);
      throw error;
    }));
  }
  return cache.get(key);
}

export async function getTree(engineDir, version, tree, { installRoot, baseRoot, dataDir } = {}) {
  if (!/^\d+_\d+(?:_\d+)?$/.test(version ?? '')) throw new Error('当前配装没有可用的天赋树版本。');
  const metaExtra = enrichTreeMetadata(tree, engineDir, installRoot, { baseRoot, dataDir, treeVersion: version });
  const source = await officialTreeSource(version, { baseRoot, dataDir });
  let questRewards = [];
  if (source && allocatedPassiveIds(tree).some(id => !source.data.nodes[id])) {
    const engine = await engineTreeSource(engineDir, version);
    questRewards = engine.nodes
      .filter(node => node.isQuestReward && !source.data.nodes[node.id] && !node.connections.length)
      .map(node => engineNode(node, source));
  }
  const graph = (source && buildOfficialTree(source, tree, version, { questRewards }))
    || buildEngineTree(await engineTreeSource(engineDir, version), tree, version, source);
  return {
    ...graph,
    nodes: enrichTreeNodes(graph.nodes, engineDir, installRoot, { baseRoot, dataDir, treeVersion: version }),
    ...metaExtra,
  };
}
