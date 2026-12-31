import { benefitDisplay, collectTreeNodes, nodeDetails, passiveBenefitRows, passivePointCounts, treeVersion } from './passive-data.js';
import { jewelIconNames, jewelMods, jewelName } from './jewel-compare.js';
import { searchPassiveNodes } from './passive-search.js';
import { onThemeChange, readCanvasTheme } from './theme.js';

let canvasTheme = readCanvasTheme();
const sideLabels = ['当前', '参照'];
const cap = (value, low, high) => Math.max(low, Math.min(high, value));
const edgeKey = (from, to) => Math.min(from, to) + '/' + Math.max(from, to);
const allocationMask = mode => mode === 1 ? 1 : mode === 2 ? 2 : 3;

export function passiveTreeRouteVisibility(view = 'all') {
  if (view === 'current') return [true, false];
  if (view === 'reference') return [false, true];
  return [true, true];
}

function bounds(nodes) {
  const xs = nodes.map(node => node.x);
  const ys = nodes.map(node => node.y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function separateAscendancy(current, reference) {
  if (!current?.ascendancyStart || !reference?.ascendancyStart || current.ascendancyStart === reference.ascendancyStart) return 0;
  const currentNodes = current.nodes.filter(node => node.ascendancy);
  const referenceNodes = reference.nodes.filter(node => node.ascendancy);
  if (!currentNodes.length || !referenceNodes.length) return 0;
  const [left, top, right, bottom] = bounds(currentNodes);
  const [refLeft, refTop, refRight, refBottom] = bounds(referenceNodes);
  if (left > refRight || refLeft > right || top > refBottom || refTop > bottom) return 0;
  return right - refLeft + 260;
}

function makeGraph(trees, allocations) {
  const nodeMap = new Map();
  const byEdge = new Map();
  const offset = separateAscendancy(...trees);
  for (const [side, tree] of trees.entries()) {
    if (!tree) continue;
    const allowedModes = id => {
      if (id === tree.classStart || id === tree.ascendancyStart) return 3;
      const node = allocations[side].get(id);
      return node ? allocationMask(node.weaponMode) : 0;
    };
    for (const node of tree.nodes) {
      if (nodeMap.has(node.id)) continue;
      nodeMap.set(node.id, side === 1 && node.ascendancy && offset ? { ...node, x: node.x + offset } : node);
    }
    for (const [from, to, orbitX, orbitY] of tree.edges ?? []) {
      const start = nodeMap.get(from);
      const end = nodeMap.get(to);
      if (!start || !end) continue;
      const key = edgeKey(from, to);
      if (!byEdge.has(key)) {
        const x = side === 1 && start.ascendancy && end.ascendancy ? orbitX + offset : orbitX;
        byEdge.set(key, { key, start, end, orbit: orbitFor(start, end, x, orbitY), modes: [0, 0] });
      }
      byEdge.get(key).modes[side] = allowedModes(from) & allowedModes(to);
    }
  }
  return { nodes: [...nodeMap.values()], nodeMap, edges: [...byEdge.values()] };
}

function orbitFor(start, end, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const radius = Math.hypot(start.x - x, start.y - y);
  if (!radius || Math.abs(radius - Math.hypot(end.x - x, end.y - y)) > 3) return null;
  const angle = Math.atan2(start.y - y, start.x - x);
  const target = Math.atan2(end.y - y, end.x - x);
  const sweep = Math.atan2(Math.sin(target - angle), Math.cos(target - angle));
  return { x, y, radius, angle, sweep, padding: radius * (1 - Math.cos(sweep / 2)) };
}

function routesFromRoots(edges, side, roots, mode) {
  const adjacent = new Map();
  for (const edge of edges) {
    if (!(edge.modes[side] & mode)) continue;
    for (const [from, to] of [[edge.start.id, edge.end.id], [edge.end.id, edge.start.id]]) {
      if (!adjacent.has(from)) adjacent.set(from, []);
      adjacent.get(from).push({ to, edge });
    }
  }
  const queue = roots.filter(id => adjacent.has(id));
  const parents = new Map(queue.map(id => [id, null]));
  for (const from of queue) {
    for (const { to, edge } of adjacent.get(from)) {
      if (parents.has(to)) continue;
      parents.set(to, { from, edge });
      queue.push(to);
    }
  }
  return parents;
}

function routeTo(id, parents) {
  if (!parents.has(id)) return null;
  const route = [];
  for (let parent = parents.get(id); parent; parent = parents.get(parent.from)) route.push(parent.edge);
  return route;
}

export function setupPassiveTree({ $, make, art, showTooltip, pinTooltip, hideTooltip, isTooltipPinned, makeDbLink, makePassiveTradeButton, makeInlineCopyButton, pickDbUrl, getLang }) {
  const canvas = $('tree-canvas');
  const context = canvas.getContext('2d');
  const treeSearchInput = $('tree-search-input');
  const treeSearchResults = $('tree-search-results');
  const treeSearchStatus = $('tree-search-status');
  const treeSearchNav = $('tree-search-nav');
  const treeSearchPrev = $('tree-search-prev');
  const treeSearchNext = $('tree-search-next');
  const rewardMark = new Path2D('M0 -1 L.29 -.29 L1 0 L.29 .29 L0 1 L-.29 .29 L-1 0 L-.29 -.29 Z');
  const loadedImages = new Map();
  const jewelImages = new Map();
  const camera = { x: 0, y: 0, zoom: 1, fit: 1, overview: false };
  let trees = [];
  let graphTrees = [];
  let allocations = [new Map(), new Map()];
  let graph = { nodes: [], nodeMap: new Map(), edges: [] };
  let jewelSockets = new Map();
  let membership = new Map();
  let images = [];
  let drawFrame = 0;
  let drag;
  let comparing = false;
  let comparable = false;
  let differentOnly = false;
  let routeView = 'all';
  let benefitScope = 'all';
  let pinnedBenefit;
  let shownRow;
  let selectedNode;
  let routeParents = [[], []];
  let highlightedNodes = [new Set(), new Set()];
  let highlightedEdges = [new Set(), new Set()];
  let treeSearchEntries = [];
  let treeSearchMatches = [];
  let matchedQuery = '';
  let treeSearchOpen = false;

  function setTreeSearchOpen(open) {
    treeSearchOpen = Boolean(open) && treeSearchMatches.length > 0;
    if (treeSearchResults) treeSearchResults.hidden = !treeSearchOpen;
    if (treeSearchInput) treeSearchInput.setAttribute('aria-expanded', String(treeSearchOpen));
  }

  function preferredSearchSide(entry) {
    const preferred = routeView === 'reference' ? 1 : 0;
    return entry.sides.includes(preferred) ? preferred : entry.sides[0];
  }

  function stepTreeSearch(delta) {
    if (!treeSearchMatches.length) return;
    const currentIndex = treeSearchMatches.findIndex(entry => entry.id === selectedNode?.id);
    const nextIndex = currentIndex < 0
      ? (delta < 0 ? treeSearchMatches.length - 1 : 0)
      : (currentIndex + delta + treeSearchMatches.length) % treeSearchMatches.length;
    const target = treeSearchMatches[nextIndex];
    if (!target) return;
    setTreeSearchOpen(false);
    focusNode(target.id, preferredSearchSide(target));
    treeSearchInput.focus({ preventScroll: true });
  }

  function treeSearchCopy() {
    const lang = getLang?.() ?? 'tw';
    if (lang === 'en') return {
      label: 'Search passives', placeholder: 'Search English, Simplified, Traditional, or pinyin…',
      inputLabel: 'Search passive skill names', resultsLabel: 'Passive skill search results',
      empty: 'Load a passive tree to search', nodes: count => `${count} nodes in this tree`,
      matches: count => `${count} matches`, limited: (shown, count) => `Showing ${shown} of ${count}. Add more letters to narrow the results.`,
      none: 'No matching passive skills',
      prev: 'Previous matching passive (Shift+Enter)', next: 'Next matching passive (Enter)',
    };
    if (lang === 'cn') return {
      label: '搜索天赋', placeholder: '输入英文、简体、繁体或拼音…',
      inputLabel: '搜索天赋名称', resultsLabel: '天赋搜索结果',
      empty: '载入天赋盘后可搜索', nodes: count => `当前盘共 ${count} 个天赋`,
      matches: count => `匹配 ${count} 条`, limited: (shown, count) => `共 ${count} 条，显示前 ${shown} 条，可继续输入缩小范围。`,
      none: '没有匹配的天赋',
      prev: '上一个匹配天赋 (Shift+Enter)', next: '下一个匹配天赋 (Enter)',
    };
    return {
      label: '搜尋天賦', placeholder: '輸入英文、簡體、繁體或拼音…',
      inputLabel: '搜尋天賦名稱', resultsLabel: '天賦搜尋結果',
      empty: '載入天賦盤後可搜尋', nodes: count => `目前天賦盤共 ${count} 個節點`,
      matches: count => `符合 ${count} 項`, limited: (shown, count) => `共 ${count} 項，顯示前 ${shown} 項，可繼續輸入縮小範圍。`,
      none: '沒有符合的天賦',
      prev: '上一個符合天賦 (Shift+Enter)', next: '下一個符合天賦 (Enter)',
    };
  }

  function rebuildTreeSearchIndex() {
    const entries = [];
    const nodeMaps = trees.map(tree => new Map((tree?.nodes ?? []).map(node => [node.id, node])));
    for (const node of graph.nodes) {
      const sides = [0, 1].filter(side => canFocusNode(node.id, side));
      if (!sides.length) continue;
      const names = {};
      for (const lang of ['en', 'cn', 'tw']) {
        const candidates = sides.map(side => {
          const treeNode = nodeMaps[side].get(node.id);
          const detailTree = Object.create(trees[side]);
          detailTree.nodes = { find: predicate => treeNode && predicate(treeNode) ? treeNode : undefined };
          return nodeDetails(detailTree, node, node.id, lang).name;
        }).filter(Boolean);
        const unique = [...new Set(candidates)];
        if (unique.length) names[lang] = unique.join(' / ');
      }
      entries.push({ id: node.id, node, names, sides });
    }
    treeSearchEntries = entries;
    matchedQuery = '';
    treeSearchMatches = [];
  }

  function renderTreeSearch() {
    if (!treeSearchInput || !treeSearchResults || !treeSearchStatus) return;
    const copy = treeSearchCopy();
    treeSearchInput.placeholder = copy.placeholder;
    treeSearchInput.setAttribute('aria-label', copy.inputLabel);
    $('tree-search-label').textContent = copy.label;
    treeSearchResults.setAttribute('aria-label', copy.resultsLabel);
    treeSearchInput.disabled = treeSearchEntries.length === 0;
    treeSearchResults.replaceChildren();

    if (treeSearchPrev) {
      treeSearchPrev.title = copy.prev;
      treeSearchPrev.setAttribute('aria-label', copy.prev);
    }
    if (treeSearchNext) {
      treeSearchNext.title = copy.next;
      treeSearchNext.setAttribute('aria-label', copy.next);
    }
    const query = treeSearchInput.value;
    if (!query.trim()) {
      matchedQuery = '';
      treeSearchMatches = [];
      setTreeSearchOpen(false);
      if (treeSearchNav) treeSearchNav.hidden = true;
      treeSearchStatus.textContent = treeSearchEntries.length ? copy.nodes(treeSearchEntries.length) : copy.empty;
      return;
    }

    // Limit only the rendered list. Navigation covers the entire ranked result.
    if (matchedQuery !== query) {
      treeSearchMatches = searchPassiveNodes(treeSearchEntries, query, Infinity).items;
      matchedQuery = query;
    }
    const count = treeSearchMatches.length;
    const selectedIdx = treeSearchMatches.findIndex(entry => entry.id === selectedNode?.id);
    const pageSize = 40;
    const start = Math.floor(Math.max(0, selectedIdx) / pageSize) * pageSize;
    const items = treeSearchMatches.slice(start, start + pageSize);
    if (treeSearchNav) treeSearchNav.hidden = count <= 1;
    if (selectedIdx >= 0) {
      treeSearchStatus.textContent = `${selectedIdx + 1} / ${count}`;
    } else {
      treeSearchStatus.textContent = count > items.length ? copy.limited(items.length, count) : copy.matches(count);
    }
    setTreeSearchOpen(treeSearchOpen);
    if (!items.length) {
      treeSearchStatus.textContent = copy.none;
      return;
    }

    const lang = getLang?.() ?? 'tw';
    for (const entry of items) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tree-search-result';
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', String(selectedNode?.id === entry.id));
      button.dataset.nodeId = String(entry.id);
      const labels = [
        ['English', entry.names.en], ['简体', entry.names.cn], ['繁體', entry.names.tw],
      ].filter(([, value]) => Boolean(value));
      const primary = entry.names[lang] || entry.names.en || labels[0]?.[1] || String(entry.id);
      const accessible = labels.map(([label, value]) => `${label}: ${value}`).join(', ');
      button.setAttribute('aria-label', `${accessible}, node ${entry.id}`);
      const name = document.createElement('strong');
      name.className = 'tree-search-result-name';
      name.textContent = primary;
      button.append(name);
      const aliases = [...new Set(labels.map(([, value]) => value).filter(value => value !== primary))];
      if (aliases.length) {
        const secondary = document.createElement('span');
        secondary.className = 'tree-search-result-aliases';
        secondary.textContent = aliases.join(' · ');
        button.append(secondary);
      }
      const id = document.createElement('span');
      id.className = 'tree-search-result-id';
      id.textContent = '#' + entry.id;
      button.append(id);
      button.addEventListener('click', () => {
        setTreeSearchOpen(false);
        focusNode(entry.id, preferredSearchSide(entry));
        treeSearchInput.focus({ preventScroll: true });
      });
      button.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          setTreeSearchOpen(false);
          treeSearchInput.focus({ preventScroll: true });
          return;
        }
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        const buttons = [...treeSearchResults.querySelectorAll('.tree-search-result')];
        const index = buttons.indexOf(button);
        buttons[(index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length]?.focus();
      });
      treeSearchResults.append(button);
    }
  }

  function transform(node) {
    return [node.x * camera.zoom + camera.x, node.y * camera.zoom + camera.y];
  }

  function appendEdge(path, edge, x, y, tx, ty) {
    path.moveTo(x, y);
    if (edge.orbit) {
      const { radius, angle, sweep } = edge.orbit;
      const [cx, cy] = transform(edge.orbit);
      path.arc(cx, cy, radius * camera.zoom, angle, angle + sweep, sweep < 0);
    } else path.lineTo(tx, ty);
  }

  function stroke(path, color, width, dash) {
    context.strokeStyle = color;
    context.lineWidth = width;
    if (dash) context.setLineDash(dash);
    context.stroke(path);
    if (dash) context.setLineDash([]);
  }

  function drawEdges(width, height, quietAlpha) {
    const inactive = new Path2D();
    const routes = canvasTheme.routeColors.map(colors => colors.map(() => new Path2D()));
    const accents = canvasTheme.routeColors.map(colors => colors.map(() => new Path2D()));
    const routeNodes = new Set();
    const visibleSides = passiveTreeRouteVisibility(routeView);
    for (const edge of graph.edges) {
      const [x, y] = transform(edge.start);
      const [tx, ty] = transform(edge.end);
      const padding = 5 + (edge.orbit?.padding ?? 0) * camera.zoom;
      if (Math.max(x, tx) < -padding || Math.max(y, ty) < -padding ||
        Math.min(x, tx) > width + padding || Math.min(y, ty) > height + padding) continue;
      const [left, right] = edge.modes;
      const highlightedCurrent = visibleSides[0] && highlightedEdges[0].has(edge.key);
      const highlightedReference = visibleSides[1] && highlightedEdges[1].has(edge.key);
      if (highlightedCurrent || highlightedReference) {
        routeNodes.add(edge.start.id);
        routeNodes.add(edge.end.id);
      }
      if (!left && !right) appendEdge(inactive, edge, x, y, tx, ty);
      for (const side of [0, 1]) {
        if (!visibleSides[side]) continue;
        const mask = edge.modes[side];
        if (!mask) continue;
        const mode = mask === 3 ? 0 : mask;
        appendEdge(routes[side][mode], edge, x, y, tx, ty);
        if (highlightedEdges[side].has(edge.key)) appendEdge(accents[side][mode], edge, x, y, tx, ty);
      }
    }
    const widthCurrent = comparing ? cap(camera.zoom * 37, 4.2, 6) : cap(camera.zoom * 24, 1.6, 3.5);
    const widthReference = widthCurrent / 2;
    const widths = [widthCurrent, widthReference];
    const accentWidths = [widthCurrent + 1.2, widthReference + .6];
    const referenceDash = [widthCurrent * 1.25, widthCurrent * .9];
    context.save();
    context.globalAlpha = quietAlpha;
    stroke(inactive, canvasTheme.edgeIdle, cap(camera.zoom * 15, .6, 1.7));
    routes.forEach((paths, side) => {
      paths.forEach((path, mode) => {
        const dash = side === 1 ? referenceDash : undefined;
        stroke(path, canvasTheme.routeColors[side][mode], widths[side], dash);
        context.save();
        context.globalAlpha = 1;
        context.shadowBlur = side === 0 ? 8 : 3;
        context.shadowColor = canvasTheme.highlightColors[side][mode];
        stroke(accents[side][mode], canvasTheme.highlightColors[side][mode], accentWidths[side], dash);
        context.restore();
      });
    });
    context.restore();
    return routeNodes;
  }

  function nodeSides(id) {
    return membership.get(id);
  }

  function nodeSideForView(id) {
    const sides = nodeSides(id) ?? [false, false];
    const preferred = routeView === 'reference' ? 1 : 0;
    if (sides[preferred]) return preferred;
    if (sides[1 - preferred]) return 1 - preferred;
    return preferred;
  }

  function nodeColor(id, side, highlighted = false) {
    const mode = allocations[side].get(id)?.weaponMode ?? 0;
    const palette = highlighted ? canvasTheme.highlightColors : canvasTheme.routeColors;
    return palette[side][mode] ?? palette[side][0];
  }

  function nodeRadius(node, active) {
    if (jewelSockets.has(node.id)) return cap(camera.zoom * 71, 6, 22);
    if (node.isQuestReward) return cap(camera.zoom * 57, 3, 18);
    const size = node.major ? 76 : node.notable ? 57 : 39;
    return cap(camera.zoom * size, active ? 1.8 : 1.15, 23);
  }

  function drawNode(node, x, y, radius, [left, right]) {
    const lit = left || right;
    const [atlas, sx, sy, sw, sh] = node.icon ?? [];
    const image = images[atlas];
    const showIcon = radius >= 2.35 && image?.complete && image.naturalWidth;
    const color = left ? nodeColor(node.id, 0) : right ? nodeColor(node.id, 1) : canvasTheme.nodeIdle;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fillStyle = showIcon || node.isQuestReward ? canvasTheme.nodeFill : color;
    context.fill();
    if (showIcon) {
      context.save();
      context.clip();
      if (!lit) context.globalAlpha *= .72;
      context.drawImage(image, sx, sy, sw, sh, x - radius, y - radius, radius * 2, radius * 2);
      context.restore();
    } else if (node.isQuestReward) {
      context.save();
      context.translate(x, y);
      context.scale(radius * .8, radius * .8);
      context.fillStyle = color;
      context.fill(rewardMark);
      context.restore();
    }
    if (showIcon || node.isQuestReward || lit) stroke(contextPath(x, y, radius), lit ? color : canvasTheme.nodeRing, lit ? 1.5 : .65,
      right && !left ? [3, 2] : undefined);
    if (left && right) stroke(contextPath(x, y, radius, -Math.PI / 2, Math.PI / 2), nodeColor(node.id, 1), 1.8, [3, 2]);
  }

  function contextPath(x, y, radius, from = 0, to = Math.PI * 2) {
    const path = new Path2D();
    path.arc(x, y, radius, from, to);
    return path;
  }

  function loadJewel(item) {
    const names = jewelIconNames(item);
    const key = JSON.stringify(names);
    if (!jewelImages.has(key)) {
      const image = art(names, 'gear-art', '').querySelector('img');
      image?.addEventListener('load', drawSoon, { once: true });
      jewelImages.set(key, image);
    }
    return jewelImages.get(key);
  }

  function drawJewelSocket(entries, x, y, radius, id) {
    const shared = Boolean(entries[0] && entries[1]);
    const frame = contextPath(x, y, radius);
    context.fillStyle = canvasTheme.nodeFill;
    context.fill(frame);
    context.save();
    context.clip(contextPath(x, y, radius - 1));
    for (const [side, entry] of entries.entries()) {
      if (!entry) continue;
      const center = x + (shared ? (side === 0 ? -.45 : .45) * radius : 0);
      const size = radius * (shared ? .9 : 1.62);
      const { image, item } = entry;
      if (image?.complete && image.naturalWidth) {
        const scale = size / Math.max(image.naturalWidth, image.naturalHeight);
        const width = image.naturalWidth * scale;
        const height = image.naturalHeight * scale;
        context.drawImage(image, center - width / 2, y - height / 2, width, height);
      } else {
        const half = size * .36;
        context.beginPath();
        context.moveTo(center, y - half);
        context.lineTo(center + half, y);
        context.lineTo(center, y + half);
        context.lineTo(center - half, y);
        context.closePath();
        context.fillStyle = canvasTheme.jewelColors[item.rarity] ?? canvasTheme.jewelOther;
        context.fill();
      }
    }
    context.restore();
    stroke(frame, nodeColor(id, entries[0] ? 0 : 1), 1.7, entries[0] ? undefined : [3, 2]);
    if (shared) stroke(contextPath(x, y, radius, -Math.PI / 2, Math.PI / 2), nodeColor(id, 1), 1.7, [3, 2]);
  }

  function draw(time) {
    drawFrame = 0;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const ratio = devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (graphTrees.some(tree => tree?.ascendancyStart)) {
      const backdrop = contextPath(camera.x, camera.y, 1470 * camera.zoom);
      context.fillStyle = canvasTheme.backdropFill;
      context.fill(backdrop);
      stroke(backdrop, canvasTheme.backdropStroke, 1);
    }
    const visibleSides = passiveTreeRouteVisibility(routeView);
    const activeHighlights = highlightedNodes.map((ids, side) => visibleSides[side] ? ids : new Set());
    const quietAlpha = activeHighlights.some(ids => ids.size) ? .56 : 1;
    const routeNodes = drawEdges(width, height, quietAlpha);
    const flashAlpha = selectedNode ? cap((selectedNode.flashUntil - time) / 350, 0, 1) : 0;
    const flashingNode = flashAlpha > 0 && visibleSides[selectedNode?.side ?? 0] ? selectedNode : null;
    const highlighted = [];
    const sockets = [];
    for (const node of graph.nodes) {
      const sides = nodeSides(node.id).map((allocated, side) => allocated && visibleSides[side]);
      const [x, y] = transform(node);
      const radius = nodeRadius(node, sides.some(Boolean));
      if (x < -radius - 9 || y < -radius - 9 || x > width + radius + 9 || y > height + radius + 9) continue;
      const emphasized = flashingNode?.id === node.id || activeHighlights.some(ids => ids.has(node.id));
      const opacity = emphasized || routeNodes.has(node.id) ? 1 : quietAlpha;
      const socket = jewelSockets.get(node.id);
      if (socket) sockets.push({ socket, x, y, radius, opacity, id: node.id });
      else {
        context.globalAlpha = opacity;
        drawNode(node, x, y, radius, sides);
      }
      if (emphasized) highlighted.push({ node, x, y, radius });
    }
    for (const { socket, x, y, radius, opacity, id } of sockets) {
      context.globalAlpha = opacity;
      drawJewelSocket(socket.map((entry, side) => visibleSides[side] ? entry : null), x, y, radius, id);
    }
    context.globalAlpha = 1;
    for (const { node, x, y, radius } of highlighted) {
      const sides = activeHighlights.map(ids => ids.has(node.id));
      context.save();
      context.shadowBlur = 10;
      sides.forEach((on, side) => {
        if (!on) return;
        const color = nodeColor(node.id, side, true);
        context.shadowColor = color;
        stroke(contextPath(x, y, radius + 4 + (sides.every(Boolean) ? side * 3 : 0)), color, 2, side === 1 ? [4, 3] : undefined);
      });
      if (flashingNode?.id === node.id) {
        const color = nodeColor(node.id, flashingNode.side, true);
        context.globalAlpha = flashAlpha;
        context.shadowColor = color;
        stroke(contextPath(x, y, radius + (sides.some(Boolean) ? 10 : 6)), color, 2.8);
      }
      context.restore();
    }
    if (flashingNode) drawSoon();
  }

  function drawSoon() {
    if (!drawFrame) drawFrame = requestAnimationFrame(draw);
  }
  onThemeChange(() => {
    canvasTheme = readCanvasTheme();
    drawSoon();
  });

  function centerAt(x, y, zoom) {
    camera.zoom = zoom;
    camera.x = canvas.clientWidth / 2 - x * zoom;
    camera.y = canvas.clientHeight / 2 - y * zoom;
    drawSoon();
  }

  function fitTo(nodes, maxZoom) {
    const [left, top, right, bottom] = bounds(nodes);
    const fit = Math.min((canvas.clientWidth - 54) / Math.max(1, right - left),
      (canvas.clientHeight - 54) / Math.max(1, bottom - top));
    centerAt((left + right) / 2, (top + bottom) / 2, Math.min(fit, maxZoom));
  }

  function reset(overview = false, keepFocus = false) {
    camera.overview = overview;
    if (!keepFocus && selectedNode) {
      selectedNode = null;
      canvas.removeAttribute('aria-description');
      renderTreeSearch();
    }
    if (!graph.nodes.length || canvas.clientWidth < 55 || canvas.clientHeight < 55) return drawSoon();
    const [left, top, right, bottom] = bounds(graph.nodes);
    camera.fit = Math.min((canvas.clientWidth - 24) / Math.max(1, right - left),
      (canvas.clientHeight - 24) / Math.max(1, bottom - top));
    const node = keepFocus && graph.nodeMap.get(selectedNode?.id);
    if (node) {
      centerAt(node.x, node.y, Math.max(camera.zoom, .14));
      return;
    }
    selectedNode = null;
    canvas.removeAttribute('aria-description');
    const start = graph.nodeMap.get(graphTrees[0]?.classStart ?? graphTrees[1]?.classStart);
    const visibleSides = passiveTreeRouteVisibility(routeView);
    const allocated = comparing ? graph.nodes.filter(node => nodeSides(node.id).some((on, side) => on && visibleSides[side])) : [];
    if (overview) fitTo(graph.nodes, .65);
    else if (allocated.length > 1) fitTo(allocated, .25);
    else if (!start) fitTo(graph.nodes, .65);
    else centerAt(start.x * .35, start.y * .35, Math.min(canvas.clientWidth / 3500, canvas.clientHeight / 4950));
    hideTooltip();
  }

  function canFocusNode(id, side) {
    return Boolean(graphTrees[side] && graph.nodeMap.has(id));
  }

  function focusNode(id, side) {
    if (!canFocusNode(id, side)) return;
    const node = graph.nodeMap.get(id);
    selectedNode = { id, side, flashUntil: performance.now() + 1600 };
    renderTreeSearch();
    clearPreview();
    camera.overview = false;
    centerAt(node.x, node.y, Math.max(camera.zoom, .16));
    canvas.setAttribute('aria-description', '已定位到' + sideLabels[side] + '天赋 ' + nodeDetails(trees[side], node).name);
    const box = canvas.getBoundingClientRect();
    const midpoint = box.top + box.height / 2;
    if (midpoint < 0 || midpoint > innerHeight) canvas.scrollIntoView({ block: 'nearest' });
  }

  function zoom(factor, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
    if (!graph.nodes.length) return;
    const next = cap(factor * camera.zoom, camera.fit * .65, .65);
    camera.x = x - (x - camera.x) * next / camera.zoom;
    camera.y = y - (y - camera.y) * next / camera.zoom;
    camera.zoom = next;
    hideTooltip();
    drawSoon();
  }

  function highlight(sources = [[], []], routes = 'none') {
    highlightedNodes = sources.map((entries, side) => new Set(graphTrees[side]
      ? entries.map(source => source.node.id).filter(id => graph.nodeMap.has(id)) : []));
    highlightedEdges = highlightedNodes.map((ids, side) => {
      const lit = new Set();
      if (routes === 'none') return lit;
      const differences = routes === 'differences';
      for (const id of ids) {
        const paths = routeParents[side].map(parents => routeTo(id, parents)).filter(Boolean);
        if (!paths.length) {
          for (const edge of graph.edges) {
            if (edge.modes[side] && (!differences || !edge.modes[1 - side]) &&
                (edge.start.id === id || edge.end.id === id)) lit.add(edge.key);
          }
          continue;
        }
        const route = paths.reduce((best, path) => path.length < best.length ? path : best);
        for (const edge of route) {
          if (differences && edge.modes[1 - side]) break;
          lit.add(edge.key);
        }
      }
      return lit;
    });
    drawSoon();
  }

  function clearPreview() {
    if (!pinnedBenefit) highlight();
  }

  function sourceButton(source, side) {
    const name = source.node.name;
    const button = make('button', 'tree-source-button', name);
    button.type = 'button';
    button.dataset.nodeId = String(source.node.id);
    button.dataset.weaponMode = String(source.node.weaponMode);
    if (source.node.rawName && source.node.rawName !== name) {
      button.dataset.enOriginal = source.node.rawName;
    }
    button.append(make('small', '', source.text));
    button.disabled = !graphTrees[side] || !graph.nodeMap.has(source.node.id);
    const preview = () => {
      if (!pinnedBenefit) highlight(side === 0 ? [[source], []] : [[], [source]]);
    };
    button.addEventListener('pointerenter', preview);
    button.addEventListener('pointerleave', clearPreview);
    button.addEventListener('focus', preview);
    button.addEventListener('blur', clearPreview);
    button.addEventListener('click', () => focusNode(source.node.id, side));

    const dbUrls = source.node.dbUrls ?? null;
    const tradeOptionIds = source.node.tradeOptionIds ?? null;
    const dbUrl = dbUrls && pickDbUrl ? pickDbUrl(dbUrls) : null;
    const actions = [];
    if (tradeOptionIds?.length && makePassiveTradeButton) {
      const tBtn = makePassiveTradeButton({
        id: source.node.id,
        treeVersion: source.node.treeVersion,
        isRenamedOverride: source.node.isRenamedOverride,
        name: source.node.rawName || source.node.name,
        names: source.node.names ?? null,
        poe2dbSlug: source.node.poe2dbSlug ?? null,
        tradeOptionIds,
        isKeystone: Boolean(source.node.isKeystone),
      }, side === 0 ? 'current' : 'reference');
      if (tBtn) actions.push(tBtn);
    }
    if (dbUrl && makeDbLink) {
      const link = makeDbLink(dbUrl, `在流放编年史查看 ${name}`);
      if (link) actions.push(link);
    }
    const copyBtn = source.node.rawName && source.node.rawName !== name ? makeInlineCopyButton?.(source.node.rawName) : null;
    if (!actions.length && !copyBtn) return button;
    const row = make('div', 'tree-source-row');
    row.append(button);
    if (copyBtn) row.append(copyBtn);
    if (actions.length) {
      const actionWrap = make('div', 'tree-source-actions');
      actionWrap.append(...actions);
      row.append(actionWrap);
    }
    return row;
  }

  function showSources(row) {
    if (shownRow === row) return;
    shownRow = row;
    const sources = $('tree-source-list');
    const heading = $('tree-sources-heading');
    heading.hidden = !row;
    if (!row) {
      sources.replaceChildren(make('p', 'tree-muted', '悬停词条查看来源，点选来源可定位天赋。'));
      return;
    }
    heading.textContent = row.name;
    sources.replaceChildren(...row.sources.slice(0, comparing ? 2 : 1).map((entries, side) => {
      const group = make('div', 'tree-source-side');
      group.dataset.side = side;
      group.append(make('strong', '', sideLabels[side]));
      if (!entries.length) group.append(make('p', 'tree-muted', trees[side] ? '—' : '暂无天赋数据'));
      for (const source of entries) group.append(sourceButton(source, side));
      return group;
    }));
    sources.scrollTop = 0;
  }

  function showBenefit({ row, sources, routes }) {
    showSources(row);
    highlight(sources, routes);
  }

  function pinBenefit(benefit) {
    pinnedBenefit?.button.setAttribute('aria-pressed', 'false');
    pinnedBenefit?.button.closest('tr').classList.remove('tree-stat-selected');
    pinnedBenefit = benefit;
    if (!benefit) return clearPreview();
    benefit.button.setAttribute('aria-pressed', 'true');
    benefit.button.closest('tr').classList.add('tree-stat-selected');
    showBenefit(benefit);
  }

  function tableButton(label, row, { side = null, className = '', equal = false } = {}) {
    const button = make('button', 'tree-stat-button ' + className, label);
    button.type = 'button';
    button.setAttribute('aria-pressed', 'false');
    if (className) button.setAttribute('aria-label', row.name + ' ' + (side === null ? '差值' : sideLabels[side]) + ' ' + label);
    const isDelta = className === 'tree-delta-value';
    let sources = side === null ? row.sources : row.sources.map((entries, index) => index === side ? entries : []);
    if (isDelta && !equal && comparable) {
      sources = sources.map((entries, index) => entries.filter(source => !row.sources[1 - index].some(other =>
        source.node.id === other.node.id && source.value === other.value && source.node.weaponMode === other.node.weaponMode)));
    }
    let routes = 'none';
    if (isDelta && !equal && graphTrees.every(Boolean)) routes = 'differences';
    else if (comparing && className && side !== null) routes = 'full';
    const benefit = { button, row, sources, routes };
    const preview = () => {
      if (!pinnedBenefit) showBenefit(benefit);
    };
    button.addEventListener('pointerenter', preview);
    button.addEventListener('pointerleave', clearPreview);
    button.addEventListener('focus', preview);
    button.addEventListener('blur', clearPreview);
    button.addEventListener('click', () => pinBenefit(pinnedBenefit === benefit ? null : benefit));
    return button;
  }

  let renderedLang;
  function renderPointSummary() {
    const table = make('table', 'tree-point-table');
    const head = table.createTHead().insertRow();
    const reset = make('button', 'tree-scope-button', '全部分类');
    reset.type = 'button';
    reset.setAttribute('aria-pressed', String(benefitScope === 'all'));
    reset.addEventListener('click', () => { benefitScope = 'all'; renderBenefits(); });
    const title = make('th', '');
    title.append(reset);
    head.append(title);
    for (const label of comparing ? sideLabels : ['点数']) head.append(make('th', '', label));
    const counts = trees.map((tree, side) => passivePointCounts(tree, allocations[side]));
    const body = table.createTBody();
    for (const [scope, label] of [['common', '共用天赋'], ['weapon1', '武器组 1'], ['weapon2', '武器组 2'], ['ascendancy', '升华']]) {
      const row = body.insertRow();
      row.dataset.scope = scope;
      const cell = make('th', '');
      cell.scope = 'row';
      const button = make('button', 'tree-scope-button', label);
      button.type = 'button';
      button.dataset.scope = scope;
      button.setAttribute('aria-pressed', String(benefitScope === scope));
      button.title = '点击筛选此类收益，再次点击显示全部分类';
      button.addEventListener('click', () => { benefitScope = benefitScope === scope ? 'all' : scope; renderBenefits(); });
      cell.append(button);
      row.append(cell);
      for (const [side, tree] of trees.slice(0, comparing ? 2 : 1).entries()) {
        row.insertCell().textContent = tree ? counts[side][scope] : '—';
      }
    }
    $('tree-point-summary').replaceChildren(table);
  }

  function renderBenefits() {
    const lang = getLang?.() ?? 'tw';
    pinnedBenefit = null;
    shownRow = undefined;
    showSources(null);
    highlight();
    renderPointSummary();
    const rows = passiveBenefitRows(...allocations, { differences: comparing && differentOnly, comparable, lang })
      .filter(row => benefitScope === 'all' || (row.ascendancy ? benefitScope === 'ascendancy'
        : benefitScope === (row.weaponMode ? `weapon${row.weaponMode}` : 'common')));
    const panel = $('tree-benefits');
    if (!rows.length) {
      panel.replaceChildren(make('p', 'tree-muted tree-benefit-empty', benefitScope !== 'all' ? '此分类没有可汇总的天赋词条。'
        : differentOnly ? '双方加点没有不同的收益词条。' : '当前配装没有可汇总的天赋词条。'));
      return;
    }
    const table = make('table', 'tree-benefit-table');
    const head = table.createTHead().insertRow();
    for (const text of comparing ? ['词条', '当前', '参照', '差值'] : ['词条', '收益']) {
      const heading = make('th', '', text);
      heading.scope = 'col';
      head.append(heading);
    }
    let group;
    let body;
    for (const row of rows) {
      if (group !== row.group) {
        body = table.createTBody();
        group = row.group;
        const label = make('th', 'tree-stat-group', group);
        label.colSpan = head.cells.length;
        label.scope = 'rowgroup';
        body.insertRow().append(label);
      }
      const line = body.insertRow();
      line.dataset.weaponMode = String(row.weaponMode);
      const name = make('th', 'tree-stat-name');
      name.scope = 'row';
      name.append(tableButton(row.name, row, { side: comparing ? null : 0 }));
      line.append(name);
      const values = benefitDisplay(row);
      line.insertCell().append(tableButton(trees[0] ? values.sides[0] : '—', row, { side: 0, className: 'tree-current-value' }));
      if (comparing) {
        line.insertCell().append(tableButton(trees[1] ? values.sides[1] : '—', row, { side: 1, className: 'tree-reference-value' }));
        line.insertCell().append(tableButton(trees[0] && trees[1] ? values.delta : '—', row, { className: 'tree-delta-value', equal: values.equal }));
      }
    }
    panel.replaceChildren(table);
    panel.scrollTop = 0;
  }

  function changeMode(value) {
    differentOnly = value;
    for (const [id, pressed] of [['tree-all', !value], ['tree-different', value]]) {
      $(id).classList.toggle('active', pressed);
      $(id).setAttribute('aria-pressed', String(pressed));
    }
    $('tree-benefit-note').textContent = value ? '只汇总双方加点或配置不同的节点。'
      : '按分类汇总天赋词条，武器组收益分别列出。差值为当前减参照。';
    renderBenefits();
  }

  function syncRouteControls() {
    const visibleSides = passiveTreeRouteVisibility(routeView);
    for (const [view, id] of [['current', 'tree-route-current'], ['reference', 'tree-route-reference'], ['all', 'tree-route-all']]) {
      const selected = routeView === view;
      $(id).classList.toggle('active', selected);
      $(id).setAttribute('aria-pressed', String(selected));
    }
    $('tree-route-modes').hidden = !(comparing && graphTrees[0] && graphTrees[1]);
    $('tree-current-key').hidden = !(comparing && graphTrees[0] && visibleSides[0]);
    $('tree-reference-key').hidden = !(graphTrees[1] && visibleSides[1]);
    $('tree-shared-key').hidden = !(visibleSides[0] && visibleSides[1]
      && graph.edges.some(({ modes }) => modes[0] && modes[1]));
  }

  function changeRouteView(value) {
    if (!['current', 'reference', 'all'].includes(value)) return;
    routeView = value;
    syncRouteControls();
    pinnedBenefit = null;
    showSources(null);
    highlight();
    reset(camera.overview);
  }

  function render(current, reference, compare, socketed, force = false) {
    const lang = getLang?.() ?? 'tw';
    const next = [current, compare ? reference : null];
    if (!force && trees[0] === next[0] && trees[1] === next[1] && comparing === compare && renderedLang === lang) return;
    const treesChanged = trees[0] !== next[0] || trees[1] !== next[1];
    if (treesChanged) {
      benefitScope = 'all';
      routeView = 'all';
    }
    renderedLang = lang;
    trees = next;
    comparing = compare;
    comparable = Boolean(current && next[1] && treeVersion(current) && treeVersion(current) === treeVersion(next[1]));
    allocations = trees.map(tree => collectTreeNodes(tree, lang));
    const [a, b] = trees.map(tree => tree?.nodes?.length ? tree : null);
    const sameLayout = comparable && JSON.stringify(a?.atlases) === JSON.stringify(b?.atlases);
    graphTrees = [a, a && !sameLayout ? null : b];
    graph = makeGraph(graphTrees, allocations);
    rebuildTreeSearchIndex();
    renderTreeSearch();
    jewelSockets = new Map();
    for (const [side, jewels] of socketed.entries()) {
      for (const jewel of jewels ?? []) {
        if (!canFocusNode(jewel.nodeId, side)) continue;
        if (!jewelSockets.has(jewel.nodeId)) jewelSockets.set(jewel.nodeId, [null, null]);
        jewelSockets.get(jewel.nodeId)[side] = { ...jewel, image: loadJewel(jewel.item) };
      }
    }
    membership = new Map(graph.nodes.map(({ id }) => [id, graphTrees.map((tree, side) => Boolean(tree &&
      (allocations[side].has(id) || tree.classStart === id || tree.ascendancyStart === id)))]));
    routeParents = graphTrees.map((tree, side) => [1, 2].map(mode =>
      routesFromRoots(graph.edges, side, [tree?.classStart, tree?.ascendancyStart], mode)));
    images = (graphTrees.find(Boolean)?.atlases ?? []).map(url => {
      if (!loadedImages.has(url)) {
        const image = new Image();
        image.addEventListener('load', drawSoon, { once: true });
        image.src = url;
        loadedImages.set(url, image);
      }
      return loadedImages.get(url);
    });
    $('tree-empty').hidden = graph.nodes.length > 0;
    $('tree-common-key').hidden = !graphTrees.some(Boolean);
    for (const mode of [1, 2]) {
      $('tree-weapon' + mode + '-key').hidden = !allocations.some(nodes => [...nodes.values()].some(node => node.weaponMode === mode));
    }
    $('tree-reset').textContent = compare ? '聚焦加点' : '聚焦职业';
    $('tree-modes').hidden = !(compare && current && next[1]);
    const pointCount = tree => (tree.points?.used ?? '—') + ' 天赋点 · ' + (tree.points?.ascUsed ?? '—') + ' 升华点';
    $('tree-summary').textContent = compare
      ? [current ? '当前 ' + pointCount(current) : '当前天赋未读取',
        next[1] ? '参照 ' + pointCount(next[1]) : '导入参照后显示第二条路线',
        next[1] && !graphTrees[1] ? '参照路线无法叠加（坐标或版本不兼容）' : ''].filter(Boolean).join(' ｜ ')
      : current ? pointCount(current) + ' · 可拖动查看' : '未读取到天赋数据';
    syncRouteControls();
    changeMode(compare && current && next[1] ? differentOnly : false);
    if (!compare) $('tree-benefit-note').textContent = '武器组 1 为红色、武器组 2 为绿色，共用天赋为金色。点击分类筛选收益。';
    reset();
  }

  function nearNode(event) {
    let nearest;
    let minimum = Infinity;
    for (const node of graph.nodes) {
      const [x, y] = transform(node);
      const distance = Math.hypot(event.offsetX - x, event.offsetY - y);
      const radius = nodeRadius(node, nodeSides(node.id).some(Boolean));
      if (distance <= Math.max(5, radius + 2) && distance < minimum) {
        minimum = distance;
        nearest = node;
      }
    }
    return nearest;
  }

  function inspect(node, event, { pin = false } = {}) {
    if (!node) {
      if (!isTooltipPinned?.()) hideTooltip();
      return;
    }
    const renderTip = pin && pinTooltip ? (d, x, y) => pinTooltip(`tree-node:${node.id}`, d, x, y) : showTooltip;
    const socket = jewelSockets.get(node.id);
    if (socket) {
      const lang = getLang?.() ?? 'tw';
      const pTag = lang === 'en' ? 'P' : '前';
      const sTag = lang === 'en' ? 'S' : lang === 'tw' ? '後' : '后';
      const maxWord = lang === 'en' ? 'Max' : lang === 'tw' ? '滿' : '满';
      const formatSocketMods = item => {
        const groups = item.affixData?.groups;
        if (!groups) return jewelMods(item).map(label => ({ label }));
        const rows = [];
        const push = (list, prefix) => {
          for (const entry of list ?? []) {
            const localTags = entry.tagsByLang?.[lang] ?? entry.tags ?? [];
            const tags = [prefix, entry.tierNote ?? (entry.tier ? 'T' + entry.tier : null), ...localTags].filter(Boolean);
            const lines = entry.linesByLang?.[lang] ?? entry.lines ?? [entry.text];
            const value = entry.rangeText ? `(${entry.rangeText}${entry.rollPct === 100 ? '·' + maxWord : ''})` : '';
            rows.push({ label: (tags.length ? `[${tags.join('·')}] ` : '') + lines.join(' / '), value });
          }
        };
        push(groups.implicits, '');
        push(groups.prefixes, pTag);
        push(groups.suffixes, sTag);
        push(groups.others, '');
        return rows.length ? rows : jewelMods(item).map(label => ({ label }));
      };
      return renderTip({
        title: '天赋宝珠',
        sections: socket.flatMap((jewel, side) => jewel && passiveTreeRouteVisibility(routeView)[side] ? [{
          title: sideLabels[side] + ' · ' + (jewel.item.names?.[lang] ?? jewelName(jewel.item)),
          entries: formatSocketMods(jewel.item),
        }] : []),
      }, event.clientX, event.clientY);
    }
    const [left, right] = nodeSides(node.id);
    const side = nodeSideForView(node.id);
    const lang = getLang?.() ?? 'tw';
    const main = nodeDetails(trees[side], node, node.id, lang);
    const other = routeView === 'all' && left && right ? nodeDetails(trees[1], node, node.id, lang) : null;
    const changes = other && (String(main.stats) !== String(other.stats) || main.weaponMode !== other.weaponMode
      || main.rawName !== other.rawName || main.jewelNodeId !== other.jewelNodeId);
    const jewelOrigin = (details, index) => {
      if (!details.originalName) return '';
      const item = jewelSockets.get(details.jewelNodeId)?.[index]?.item;
      const label = lang === 'en' ? 'Timeless Jewel' : lang === 'tw' ? '永恆珠寶' : '永恒珠宝';
      const source = item ? item.names?.[lang] || jewelName(item) : label;
      return ' · ' + source + ' · ' + details.originalName + ' → ' + details.name;
    };
    const scopeName = details => details.isQuestReward ? (lang === 'en' ? 'Quest reward' : lang === 'tw' ? '劇情獎勵' : '剧情奖励')
      : details.ascendancy ? '升华' : ['共用天赋', '武器组 1', '武器组 2'][details.weaponMode];
    const displayStats = details => lang === 'en' ? details.stats : (details.translated.length ? details.translated : details.stats);
    const tradePassive = main.tradeOptionIds?.length ? {
      id: node.id,
      treeVersion: main.treeVersion,
      isRenamedOverride: main.isRenamedOverride,
      name: main.rawName,
      names: main.names,
      poe2dbSlug: main.poe2dbSlug,
      tradeOptionIds: main.tradeOptionIds,
      isKeystone: main.isKeystone,
    } : null;
    renderTip({
      title: main.name,
      titleEn: main.rawName,
      copyEnText: main.rawName,
      subtitle: (left && right ? '双方均已分配' : left ? '当前配装已分配' : right ? '参照配装已分配' : '可查看节点')
        + (left || right || main.isQuestReward ? ' · ' + scopeName(main) : '')
        + (changes ? '' : jewelOrigin(main, side)),
      dbUrls: main.dbUrls,
      tradePassive,
      tradeSide: side === 0 ? 'current' : 'reference',
      mods: changes ? ['当前 · ' + scopeName(main) + jewelOrigin(main, side) + ' · ' + displayStats(main).join(' / '),
        '参照 · ' + scopeName(other) + jewelOrigin(other, 1) + ' · ' + displayStats(other).join(' / ')]
        : displayStats(main),
      modsEn: changes ? undefined : main.stats,
    }, event.clientX, event.clientY);
  }

  new ResizeObserver(() => reset(camera.overview, true)).observe(canvas);
  $('tree-all').addEventListener('click', () => changeMode(false));
  $('tree-different').addEventListener('click', () => changeMode(true));
  for (const button of $('tree-route-modes').querySelectorAll('[data-tree-route-view]')) {
    button.addEventListener('click', () => changeRouteView(button.dataset.treeRouteView));
  }
  $('tree-out').addEventListener('click', () => zoom(.78));
  $('tree-in').addEventListener('click', () => zoom(1.28));
  $('tree-reset').addEventListener('click', () => reset());
  $('tree-overview').addEventListener('click', () => reset(true));
  treeSearchInput.addEventListener('input', () => {
    treeSearchOpen = true;
    renderTreeSearch();
  });
  treeSearchInput.addEventListener('click', () => {
    if (!treeSearchInput.value.trim() || !treeSearchMatches.length) return;
    setTreeSearchOpen(true);
    const active = treeSearchResults.querySelector('.tree-search-result[aria-selected="true"]');
    active?.scrollIntoView?.({ block: 'nearest' });
  });
  treeSearchInput.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      if (treeSearchOpen) {
        event.preventDefault();
        setTreeSearchOpen(false);
        return;
      }
      if (!treeSearchInput.value) return;
      treeSearchInput.value = '';
      renderTreeSearch();
      return;
    }
    if (event.key === 'ArrowDown') {
      if (!treeSearchMatches.length) return;
      event.preventDefault();
      if (!treeSearchOpen) setTreeSearchOpen(true);
      const target = treeSearchResults.querySelector('.tree-search-result[aria-selected="true"]')
        || treeSearchResults.querySelector('.tree-search-result');
      target?.focus();
    } else if (event.key === 'Enter') {
      if (!treeSearchMatches.length) return;
      event.preventDefault();
      stepTreeSearch(event.shiftKey ? -1 : 1);
    }
  });
  for (const [btn, delta] of [[treeSearchPrev, -1], [treeSearchNext, 1]]) {
    if (!btn) continue;
    btn.addEventListener('pointerdown', event => { event.stopPropagation(); });
    btn.addEventListener('mousedown', event => { event.preventDefault(); event.stopPropagation(); });
    btn.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      stepTreeSearch(delta);
    });
  }
  document.addEventListener('pointerdown', event => {
    if (!treeSearchOpen) return;
    const box = treeSearchInput.closest?.('.tree-search-box');
    const nav = treeSearchNav;
    if (box?.contains?.(event.target) || nav?.contains?.(event.target)) return;
    setTreeSearchOpen(false);
  });
  canvas.addEventListener('wheel', event => {
    if (!graph.nodes.length) return;
    event.preventDefault();
    zoom(event.deltaY < 0 ? 1.22 : .82, event.offsetX, event.offsetY);
  }, { passive: false });
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || !graph.nodes.length) return;
    drag = { x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
    hideTooltip();
  });
  canvas.addEventListener('pointermove', event => {
    if (!event.isPrimary) return;
    if (!drag) {
      if (event.pointerType !== 'touch' && !isTooltipPinned?.()) inspect(nearNode(event), event);
      return;
    }
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    camera.x += dx;
    camera.y += dy;
    drag = { x: event.clientX, y: event.clientY, moved: true };
    drawSoon();
  });
  canvas.addEventListener('pointerup', event => {
    if (!event.isPrimary || !drag) return;
    if (!drag.moved) {
      const node = nearNode(event);
      if (node) {
        const socket = jewelSockets.get(node.id);
        let side = nodeSideForView(node.id);
        if (socket && routeView === 'all') side = socket[1] && (!socket[0] || event.offsetX >= transform(node)[0]) ? 1 : 0;
        focusNode(node.id, side);
        inspect(node, event, { pin: true });
      } else {
        hideTooltip();
      }
    }
    drag = null;
  });
  canvas.addEventListener('pointercancel', event => { if (event.isPrimary) drag = null; });
  canvas.addEventListener('pointerleave', event => { if (event.pointerType !== 'touch' && !isTooltipPinned?.()) hideTooltip(); });
  canvas.addEventListener('click', event => event.stopPropagation());
  return { render, canFocusNode, focusNode };
}
