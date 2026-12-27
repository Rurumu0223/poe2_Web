import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CRAFT_OPERATIONS } from '../../craft-rules.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = file => readFileSync(join(root, file), 'utf8');
const files = (directory, pattern) => readdirSync(join(root, directory), { withFileTypes: true })
  .filter(entry => entry.isFile() && pattern.test(entry.name))
  .map(entry => directory ? directory + '/' + entry.name : entry.name);

// Scope this check to the current handbook. Historical design notes have their own baselines.
const pages = ['README.md', 'AGENTS.md', 'docs/README.md', 'docs/architecture.md', 'docs/data-rules.md',
  'docs/product-decisions.md', 'docs/interfaces.md', 'docs/maintenance.md', 'docs/crafting-currency-design.md',
  ...files('docs/modules', /\.md$/)];
const links = new Set();
const missing = [];
for (const page of pages) {
  const content = read(page);
  for (const [, href] of content.matchAll(/\[[^\]\n]*\]\(([^)\n]+)\)/g)) {
    if (/^(?:https?:|#)/.test(href)) continue;
    const path = resolve(root, dirname(page), decodeURI(href.split('#')[0]));
    links.add(path);
    if (!existsSync(path)) missing.push([page, href]);
  }
}
assert.deepEqual(missing, [], 'Local links with no target');
console.log(pages.length, 'pages,', links.size, 'distinct local link targets');

// Compare the explicit local HTTP routes in server.mjs with the endpoint table.
const server = read('server.mjs');
const expected = [...server.matchAll(/request\.method === '(GET|POST|DELETE)' && url\.pathname === '(\/api\/[^']+)'/g)]
  .map(([, method, route]) => method + ' ' + route);
for (const [, name, matcher] of server.matchAll(/const (\w+) = url\.pathname\.match\(\/\^(.+?)\$\/i?\)/g)) {
  const method = server.match(new RegExp("request\\.method === '(GET|POST|DELETE)' && " + name + "\\b"))?.[1];
  assert.ok(method, 'Check method for ' + name);
  const route = matcher.replaceAll('\\/', '/').replace(/\/\([^)]+\)$/, '/:id').replace(/\(ana_[^)]+\)/, ':id');
  expected.push(method + ' ' + route);
}
assert.ok(server.includes("request.method === 'POST' && url.pathname.startsWith('/api/crafting/')"));
expected.push(...CRAFT_OPERATIONS.map(operation => 'POST /api/crafting/' + operation));
const documented = [...read('docs/interfaces.md').matchAll(/^\| `((?:GET|POST|DELETE) \/api\/[^`]+)` \|/gm)]
  .map(match => match[1]);
assert.deepEqual(documented.sort(), expected.sort(), 'Route table differs from server.mjs');
console.log(expected.length, 'documented routes');

const sources = [
  ...files('', /\.mjs$/), ...files('agents', /\.mjs$/), ...files('agents/adapters', /\.mjs$/),
  ...files('dist', /\.(js|html|css)$/), ...files('scripts', /\.mjs$/),
  ...files('desktop/src-tauri/src', /\.rs$/), ...files('tests', /\.test\.mjs$/),
];
const unlinked = sources.filter(file => !links.has(resolve(root, file)));
console.log(sources.length - unlinked.length, 'of', sources.length, 'source and test files linked');
if (unlinked.length) console.log('No direct handbook link yet', unlinked);
