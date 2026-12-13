import assert from 'node:assert/strict';
import test from 'node:test';
import { poeNinjaCharacter } from '../dist/poe-ninja-character.js';
import { fetchPoeNinjaCharacterCode } from '../poe-ninja.mjs';

const characterName = encodeURIComponent('测试角色');
const profile = `https://poe.ninja/poe2/profile/Example-1234/season/character/${characterName}`;
const builds = `https://poe.ninja/poe2/builds/season/character/Example-1234/${characterName}`;
const exportUrl = `https://poe.ninja/poe2/pob/raw/profile/code/Example-1234/season/${characterName}`;

test('public builds and personal profile links resolve to the same current PoB2 export', () => {
  const expected = { profileUrl: profile, exportUrl };
  assert.deepEqual(poeNinjaCharacter(profile), expected);
  assert.deepEqual(poeNinjaCharacter(builds + '?timemachine=week-1'), expected);
  assert.deepEqual(poeNinjaCharacter(profile.replace(characterName, '测试角色')), expected);
  for (const unsupported of [
    'https://poe.ninja/poe2/builds/season/', 'https://poe.ninja/poe2/profile/Example-1234',
    'https://poe.ninja.example.com/poe2/profile/Example-1234/season/character/test',
    profile.replace(characterName, 'test%2Fother'),
  ]) assert.equal(poeNinjaCharacter(unsupported), null);
});

test('character refresh uses the current export without authentication and reports unavailable data', async () => {
  const character = poeNinjaCharacter(profile);
  const requests = new Set();
  const fetchCurrent = async (url, options) => {
    const requested = new URL(url);
    assert.equal(requested.origin + requested.pathname, exportUrl);
    assert.match(requested.searchParams.get('refresh'), /^[a-f0-9-]{36}$/);
    assert(!requests.has(url));
    requests.add(url);
    assert.deepEqual(options.headers, { Accept: 'text/plain', 'Cache-Control': 'no-cache' });
    return { ok: true, body: Buffer.from('eNExample_Code-123=\n') };
  };
  const code = await fetchPoeNinjaCharacterCode(character, fetchCurrent);
  assert.equal(code, 'eNExample_Code-123=');
  await fetchPoeNinjaCharacterCode(character, fetchCurrent);
  assert.equal(requests.size, 2);
  await assert.rejects(fetchPoeNinjaCharacterCode(character, async () => ({ ok: false, status: 403 })), /HTTP 403/);
  await assert.rejects(fetchPoeNinjaCharacterCode(character, async () => ({
    ok: true, body: Buffer.from('<html>Unavailable</html>'),
  })), /分享码无效/);
});
