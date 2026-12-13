import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchWithGithubFallback, githubRequestCandidates } from '../update-sources.mjs';

test('GitHub URLs use the domestic proxy first and keep a direct fallback', () => {
  assert.deepEqual(githubRequestCandidates('https://api.github.com/repos/example/project/releases/latest'), [
    { url: 'https://gh-proxy.com/https://api.github.com/repos/example/project/releases/latest', source: 'domestic-mirror' },
    { url: 'https://api.github.com/repos/example/project/releases/latest', source: 'github' },
  ]);
});

test('proxy URLs are unwrapped for direct fallback without duplicating their scheme', () => {
  assert.deepEqual(githubRequestCandidates('https://gh-proxy.com/https://raw.githubusercontent.com/example/project/main/data.json'), [
    { url: 'https://gh-proxy.com/https://raw.githubusercontent.com/example/project/main/data.json', source: 'domestic-mirror' },
    { url: 'https://raw.githubusercontent.com/example/project/main/data.json', source: 'github' },
  ]);
});

test('mirror requests omit GitHub authorization and direct fallback retains it', async () => {
  const requests = [];
  const result = await fetchWithGithubFallback(async (url, options) => {
    requests.push({ url, headers: options.headers });
    return requests.length === 1
      ? { ok: false, status: 503, body: Buffer.alloc(0) }
      : { ok: true, status: 200, body: Buffer.from('ok') };
  }, 'https://github.com/example/project/releases/latest/download/file.zip', {
    headers: { Authorization: 'Bearer private-token', Accept: 'application/octet-stream' },
  });

  assert.equal(result.source, 'github');
  assert.equal(requests[0].url, 'https://gh-proxy.com/https://github.com/example/project/releases/latest/download/file.zip');
  assert.equal(requests[0].headers.Authorization, undefined);
  assert.equal(requests[1].headers.Authorization, 'Bearer private-token');
});

test('custom hosts never receive GitHub authorization headers', async () => {
  let receivedHeaders;
  await fetchWithGithubFallback(async (_url, options) => {
    receivedHeaders = options.headers;
    return { ok: true, status: 200, body: Buffer.from('ok') };
  }, 'https://mirror.example.com/releases/app.zip', {
    headers: { Authorization: 'Bearer private-token' },
  });

  assert.equal(receivedHeaders.Authorization, undefined);
});

test('legacy mirror-base configuration with an https suffix remains compatible', t => {
  const previous = process.env.POE2_GITHUB_MIRROR_BASE_URL;
  process.env.POE2_GITHUB_MIRROR_BASE_URL = 'https://gh-proxy.com/https://';
  t.after(() => {
    if (previous === undefined) delete process.env.POE2_GITHUB_MIRROR_BASE_URL;
    else process.env.POE2_GITHUB_MIRROR_BASE_URL = previous;
  });

  assert.equal(githubRequestCandidates('https://github.com/example/project/releases/latest')[0].url,
    'https://gh-proxy.com/https://github.com/example/project/releases/latest');
});
