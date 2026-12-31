function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
}

export function avatarFallbackChar(name) {
  const trimmed = String(name ?? '').trim();
  if (!trimmed) return '?';
  const chars = Array.from(trimmed);
  return (chars[0] || '?').toUpperCase();
}

function createChevronSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'credits-chevron');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'm6 9 6 6 6-6');
  svg.append(path);
  return svg;
}

function syncSourceBadge(badgeEl, payload) {
  if (!badgeEl) return;
  const source = payload?.source;
  if (source === 'github') {
    badgeEl.textContent = 'Git 已同步';
    badgeEl.className = 'setup-badge is-ok';
    badgeEl.title = payload.remoteUrl ? `来源：${payload.remoteUrl}` : '';
  } else if (source === 'cache-fallback') {
    badgeEl.textContent = '本地缓存';
    badgeEl.className = 'setup-badge is-warn';
    badgeEl.title = payload.error ? `远端暂不可用：${payload.error}` : '使用最近一次同步缓存';
  } else if (source === 'local-bundled') {
    badgeEl.textContent = '内置名单';
    badgeEl.className = 'setup-badge';
    badgeEl.title = payload.error ? `远端暂不可用，回退至随包名单（${payload.error}）` : '使用随包内置名单';
  } else {
    badgeEl.textContent = '加载中';
    badgeEl.className = 'setup-badge';
    badgeEl.title = '';
  }
}

export function resolveAvatarSrc(member) {
  if (!member || typeof member !== 'object') return '';
  const rawUrl = typeof member.avatarUrl === 'string' ? member.avatarUrl.trim() : '';
  if (rawUrl.startsWith('/')) return rawUrl;
  const qq = typeof member.qq === 'string' ? member.qq.trim() : String(member.qq ?? '').trim();
  const isQqDigits = /^\d{5,15}$/.test(qq);
  const isQlogo = /^https?:\/\/(?:q\d?\.qlogo\.cn)\//i.test(rawUrl);
  if (isQqDigits && (!rawUrl || isQlogo)) {
    return `/api/credits/avatar?qq=${encodeURIComponent(qq)}`;
  }
  if (/^https?:\/\//i.test(rawUrl)) {
    return `/api/credits/avatar?url=${encodeURIComponent(rawUrl)}`;
  }
  return '';
}

function buildMemberNode(member) {
  const isLink = Boolean(member.url);
  const card = createEl(isLink ? 'a' : 'div', 'credits-member-card');
  if (isLink) {
    card.href = member.url;
    card.target = '_blank';
    card.rel = 'noopener noreferrer';
  }

  const avatarBox = createEl('div', 'credits-avatar');
  const fallback = createEl('span', 'credits-avatar-fallback', avatarFallbackChar(member.name));
  avatarBox.append(fallback);

  const avatarSrc = resolveAvatarSrc(member);
  if (avatarSrc) {
    const img = document.createElement('img');
    img.src = avatarSrc;
    img.alt = `${member.name} 头像`;
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    fallback.hidden = true;
    img.addEventListener('error', () => {
      img.hidden = true;
      fallback.hidden = false;
    });
    img.addEventListener('load', () => {
      img.hidden = false;
      fallback.hidden = true;
    });
    avatarBox.append(img);
  }

  const info = createEl('div', 'credits-member-info');
  if (member.role) {
    info.append(createEl('span', 'credits-member-role', member.role));
  }
  info.append(createEl('strong', 'credits-member-name', member.name));
  card.append(avatarBox, info);
  return card;
}

export function renderCreditsCard(container, payload, { badgeEl } = {}) {
  if (!container) return;
  syncSourceBadge(badgeEl, payload);

  const children = [];
  if (payload?.description) {
    children.push(createEl('p', 'credits-desc', payload.description));
  }

  if (Array.isArray(payload?.links) && payload.links.length > 0) {
    const linksWrap = createEl('div', 'credits-links');
    for (const link of payload.links) {
      if (!link?.label || !link?.url) continue;
      const a = createEl('a', 'credits-link', link.label);
      a.href = link.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      linksWrap.append(a);
    }
    if (linksWrap.childNodes.length > 0) children.push(linksWrap);
  }

  const groups = Array.isArray(payload?.groups) ? payload.groups : [];
  let totalMembers = 0;

  for (const group of groups) {
    const members = Array.isArray(group?.members) ? group.members : [];
    if (!members.length) continue;
    totalMembers += members.length;

    if (group.layout === 'scroll' || group.collapsible) {
      const details = createEl('details', 'credits-collapsible');
      if (group.defaultOpen) details.open = true;

      const summary = createEl('summary', 'credits-collapsible-head');
      const titleWrap = createEl('span', 'credits-collapsible-title');
      titleWrap.append(
        createEl('span', '', group.title),
        createEl('span', 'credits-count-pill', `${members.length} 人`),
      );
      summary.append(titleWrap, createChevronSvg());

      const box = createEl('div', 'credits-scroll-box');
      const list = createEl('div', 'credits-scroll-list');
      list.setAttribute('role', 'list');
      list.setAttribute('aria-label', group.title);
      for (const member of members) {
        const node = buildMemberNode(member);
        node.setAttribute('role', 'listitem');
        list.append(node);
      }
      box.append(list);
      details.append(summary, box);
      children.push(details);
    } else {
      const section = createEl('section', 'credits-group');
      section.append(createEl('h4', 'credits-group-title', group.title));
      const grid = createEl('div', 'credits-grid');
      const cols = Math.max(1, Math.min(4, Number(group.columns) || 3));
      grid.style?.setProperty?.('--credits-cols', String(cols));
      grid.dataset.columns = String(cols);
      for (const member of members) {
        grid.append(buildMemberNode(member));
      }
      section.append(grid);
      children.push(section);
    }
  }

  if (totalMembers === 0) {
    children.push(
      createEl(
        'div',
        'credits-empty-hint',
        '人员名单暂未录入。在 GitHub 仓库的 credits.json 中添加成员（name、qq、role）后，客户端将自动同步展示，无需重新打包发版。',
      ),
    );
  }

  container.replaceChildren(...children);
}
