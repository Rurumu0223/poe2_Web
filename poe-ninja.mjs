import { randomUUID } from 'node:crypto';
import { smartFetch } from './net-fetch.mjs';

export async function fetchPoeNinjaCharacterCode(character, fetchRemote = smartFetch) {
  const url = new URL(character.exportUrl);
  // The export CDN can serve an older character even with a no-cache header.
  url.searchParams.set('refresh', randomUUID());
  const response = await fetchRemote(url.href, {
    timeoutMs: 10000, retries: 0, headers: { Accept: 'text/plain', 'Cache-Control': 'no-cache' },
  });
  if (!response.ok) {
    throw new Error(`忍者网未提供此角色的公开配装（HTTP ${response.status}）。请在个人角色页确认角色可公开查看，并检查「最后获取」时间。`);
  }
  const code = response.body.toString('utf8').trim();
  if (code.length > 2_000_000 || !/^eN[A-Za-z0-9_+/-]+={0,2}$/.test(code)) {
    throw new Error('忍者网返回的 PoB2 分享码无效，已保留本地配装。');
  }
  return code;
}
