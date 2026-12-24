import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const sides = ['prefix', 'suffix'];
const triggers = {
  add: ['add'], upgrade: ['add'], replace: ['remove', 'add'], remove: ['remove'],
  rebuild: ['remove', 'add'], desecrate: ['remove', 'add'], reveal: ['add'],
  fracture: ['lock'], divine: ['reroll'], corrupt: ['state'], double: ['state'],
};
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const label = value => typeof value === 'string' && value.trim().length > 0;
const validList = (list, check) => Array.isArray(list) && list.length && list.every(check) && new Set(list).size === list.length;
function expect(value, name) {
  if (!value) throw new Error('制作关系无效 ' + name);
}
function keys(row, fields, name) {
  expect(record(row) && Object.keys(row).every(k => fields.includes(k)), name);
}
const inRange = (n, max) => Number.isSafeInteger(n) && n > 0 && n <= max;
function validateAction(row, source = false) {
  const name = row?.id ?? row?.pool ?? 'action';
  const extra = source ? ['pool'] : ['id', 'cn', 'tw', 'en', 'group', 'categories', 'minLevel', 'maxLevel', 'count', 'removeCount', 'add', 'remove'];
  keys(row, ['kind', 'rarity', 'tags', 'to', ...extra], name);
  expect(label(row.kind) && Object.hasOwn(triggers, row.kind) && validList(row.rarity, x => ['normal', 'magic', 'rare'].includes(x)), name);
  expect(validList(row.tags, label), name);
  if (source) {
    expect(['upgrade', 'replace'].includes(row.kind) && label(row.pool)
      && !['normal', 'desecrated'].includes(row.pool), name);
    if (row.kind === 'upgrade') expect(row.to === 'rare', name);
  } else {
    expect(label(row.id) && label(row.cn) && row.kind !== 'upgrade', name);
    if ('categories' in row) expect(validList(row.categories, label), name);
    expect(row.kind === 'reveal' ? row.group === 'reveal' : !('group' in row), name);
    for (const key of ['en', 'tw']) if (key in row) expect(label(row[key]), name);
    if ('add' in row) expect(['add', 'replace', 'rebuild'].includes(row.kind) && sides.includes(row.add), name);
    if ('remove' in row) expect(['remove', 'replace'].includes(row.kind) && sides.includes(row.remove), name);
    if ('count' in row) expect(['add', 'rebuild'].includes(row.kind) && inRange(row.count, 6), name);
    if ('removeCount' in row) expect(row.kind === 'remove' && inRange(row.removeCount, 2), name);
    if (row.kind === 'rebuild') expect(row.count && row.to, name);
    if ('minLevel' in row) expect(['add', 'replace', 'rebuild', 'desecrate'].includes(row.kind) && inRange(row.minLevel, 100), name);
    if ('maxLevel' in row) expect(inRange(row.maxLevel, 100), name);
  }
  if ('to' in row) expect(['magic', 'rare'].includes(row.to) && ['add', 'upgrade', 'rebuild'].includes(row.kind)
    && !(row.to === 'magic' && row.rarity.includes('rare')), name);
}
const adjust = {
  add: ['add', 'side'], remove: ['remove', 'side'], addCount: ['add', 'count'],
  removeCount: ['remove', 'count'], lowest: ['remove', 'lowest_level'],
  desecrated: ['remove', 'desecrated_only'], implicitOnly: ['reroll', 'implicit_only'],
  revealRerolls: ['reveal', 'reroll_options'],
  revealGuaranteedPool: ['reveal', 'guaranteed_pool'],
};
function validateAuxiliary(row, definitions) {
  const id = row?.id;
  keys(row, ['id', 'cn', 'tw', 'en', 'requires', 'effect', 'stackWith', 'categories'], id);
  expect(label(id) && label(row.cn) && label(row.requires), id);
  keys(row.effect, Object.keys(adjust), id);
  expect(Object.keys(row.effect).length, id);
  const actions = definitions.filter(a => a.tags.includes(row.requires));
  expect(actions.length, id + ' 缺少适用主动作');
  for (const [k, v] of Object.entries(row.effect)) {
    const [op, mode] = adjust[k];
    expect(mode === 'side' ? sides.includes(v) : mode === 'count' ? v === 2
      : mode === 'reroll_options' ? v === 1 : mode === 'guaranteed_pool'
        ? ['amanamu', 'kurgal', 'ulaman'].includes(v) : v === true, id);
    for (const action of actions) {
      if (op === 'reveal') {
        expect(action.kind === 'reveal' && (!row.categories || row.categories.some(category => action.categories?.includes(category))), id);
        continue;
      }
      expect(triggers[action.kind].includes(op), id);
      if (op === 'remove') expect(['remove', 'replace'].includes(action.kind), id);
      if (op === 'add') expect(action.kind === 'add' || (mode === 'side' &&
        (action.kind === 'desecrate' || (action.kind === 'replace' && !action.pool))), id);
      if (k === 'addCount') expect(!action.count, id);
      if (k === 'removeCount') expect(action.kind === 'remove' && !action.removeCount, id);
      if (action[op] && mode === 'side') expect(action[op] === v, id);
    }
  }
  if ('categories' in row) expect(validList(row.categories, label)
    && row.categories.every(category => actions.some(action => action.categories?.includes(category))), id);
  for (const key of ['en', 'tw']) if (key in row) expect(label(row[key]), id);
  if ('stackWith' in row) expect(validList(row.stackWith, label), id);
}
function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

// Trusted application data only. The HTTP body can name a material, never supply a rule.
export function compileRelations(input) {
  const config = structuredClone(input);
  keys(config, ['schema', 'primary', 'sources', 'auxiliary', 'flags'], 'schema');
  expect(config.schema === 1 && Array.isArray(config.primary) && Array.isArray(config.sources)
    && Array.isArray(config.auxiliary) && record(config.flags), 'schema');
  config.primary.forEach(a => validateAction(a));
  config.sources.forEach(a => validateAction(a, true));
  expect(validList(config.sources.map(a => a.pool), label), '来源池重复');
  const definitions = [...config.primary, ...config.sources];
  config.auxiliary.forEach(a => validateAuxiliary(a, definitions));
  const ids = [...config.primary, ...config.auxiliary].map(a => a.id);
  expect(validList(ids, label), '材料编号重复');
  for (const [id, flags] of Object.entries(config.flags)) {
    keys(flags, ['mark', 'crafted', 'fractured'], id);
    expect(Object.keys(flags).length && Object.values(flags).every(f => f === true)
      && !(flags.mark && (flags.fractured || flags.crafted)), id);
  }
  const auxiliaries = Object.fromEntries(config.auxiliary.map(row => [row.id, row]));
  for (const row of config.auxiliary) for (const id of row.stackWith ?? []) {
    const other = auxiliaries[id];
    expect(id !== row.id && other && other.stackWith?.includes(row.id)
      && Object.keys(row.effect).every(k => !Object.hasOwn(other.effect, k)), row.id + ' 组合');
  }
  const revision = createHash('sha256').update(JSON.stringify(config)).digest('hex');
  return freeze({ ...config, auxiliaries, revision });
}
export const relations = compileRelations(JSON.parse(readFileSync(new URL('./scripts/craft-relations.json', import.meta.url))));
export const selectedOmens = sel => sel.omens ?? (sel.omen == null ? [] : [sel.omen]);
export const compatible = (aux, act) => act.tags.includes(aux.requires)
  && (!aux.categories?.length || aux.categories.some(category => act.categories?.includes(category)));
export const stackable = (a, b) => Boolean(a?.stackWith?.includes(b?.id));
const names = row => ({ cn: row.cn, ...(row.tw ? { tw: row.tw } : {}), en: row.en ?? row.id.replaceAll('_', ' ') });

export function omenCatalog(actions, registry = relations) {
  return registry.auxiliary.map(row => ({
    id: row.id, names: names(row), role: 'auxiliary', group: 'omen', effect: row.effect, requires: row.requires,
    scopeTags: Object.keys(row.effect).map(k => 'adjust:' + adjust[k].join(':')),
    actionIds: actions.filter(act => compatible(row, act)).map(act => act.id),
    exclusiveWith: registry.auxiliary.filter(other => other !== row && !stackable(row, other)).map(o => o.id),
  }));
}

function effectTypes(act) {
  const effects = {};
  if (triggers[act.kind].includes('add')) {
    effects.add = act.results ? 'directed' : act.kind === 'desecrate' ? 'placeholder'
      : act.kind === 'reveal' ? 'reveal' : 'normal';
  }
  if (act.kind === 'replace' && !act.results) effects.add = 'replacement';
  if (['replace', 'remove'].includes(act.kind)) effects.remove = 'random';
  if (act.kind === 'rebuild') effects.remove = 'all';
  if (act.kind === 'desecrate') effects.remove = 'conditional';
  if (act.kind === 'reveal') effects.remove = 'placeholder';
  if (act.kind === 'fracture') effects.lock = { target: 'one_random_modifier' };
  if (act.kind === 'divine') effects.reroll = { target: 'numeric_values' };
  if (act.kind === 'corrupt' || act.kind === 'double') {
    effects.state = { change: act.kind === 'corrupt' ? 'corruption' : 'destruction_branch' };
  }
  return effects;
}

export function craftActions(catalog, registry = catalog.registry ?? relations) {
  const cat = catalog.base?.cat ?? catalog.bases[0]?.cat ?? '';
  const actions = [];
  for (const source of catalog.directed.values()) {
    const spec = registry.sources.find(s => s.pool === source.pool);
    expect(spec && !Object.hasOwn(registry.auxiliaries, source.id), source.id);
    actions.push({ ...source, ...spec });
  }
  for (const row of registry.primary) {
    if (row.categories && !row.categories.some(c => cat === c || cat.startsWith(c + '.'))) continue;
    const { cn, tw, en, categories, ...spec } = row;
    actions.push({ group: 'currency', ...spec, categories: row.categories, names: names(row) });
  }
  expect(new Set(actions.map(a => a.id)).size === actions.length, '来源与主通货重名');
  return actions.map(act => {
    const effects = effectTypes(act);
    const scopeTags = [];
    for (const op of triggers[act.kind]) {
      if (op === 'add' || op === 'remove') {
        const allowed = act[op] ? [act[op]] : op === 'add' && act.results
          ? sides.filter(side => act.results.some(row => row.affixType === side)) : sides;
        for (const side of allowed) scopeTags.push(op + ':' + side);
      } else scopeTags.push(op);
    }
    return { ...act, role: act.kind === 'reveal' ? 'step' : 'primary', effects, scopeTags,
      ...(act.to ? { stateChanges: { rarity: act.to } } : {}),
      ...(act.results?.some(row => row.mark) ? { createsMark: true } : {}),
      ...(act.results?.some(row => row.fractured && row.crafted) ? { createsCraftedFracture: true } : {}),
    };
  });
}

const placeholder = side => ({
  id: 'unrevealed-' + side, affixType: side, families: [], ranges: [], pool: 'unrevealed',
  templates: { en: side === 'prefix' ? 'Desecrated Prefix' : 'Desecrated Suffix',
    cn: side === 'prefix' ? '未揭示亵渎前缀' : '未揭示亵渎后缀' },
  categoryIds: ['other'], mark: false, crafted: false, fractured: false, evidence: 'unrevealed',
});

const placeholders = ['prefix', 'suffix'].map(placeholder);

// A source describes where to look. Slot and group rules are evaluated later,
// after each possible removal. In particular the two sides need not match.
export function additionPool(act, catalog) {
  const pool = sourcePool(act, catalog);
  return act.add ? pool.filter(row => row.affixType === act.add) : pool;
}

export function outcomeWithinScope(row, item, act, { addSide, inheritedSide, inheritedMinLevel }) {
  if ((addSide && row.affixType !== addSide) || (inheritedSide && row.affixType !== inheritedSide)) return false;
  // Directed outcomes have their own evidence. An unrevealed slot carries
  // the currency's minimum level forward to the reveal step.
  if (act.results || act.kind === 'desecrate') return true;
  return (item.itemLevel == null || row.level <= item.itemLevel)
    && (row.level ?? 0) >= (act.minLevel ?? 1)
    && (act.kind !== 'reveal' || row.level >= inheritedMinLevel);
}

function sourcePool(act, catalog) {
  switch (act.effects.add) {
    case 'normal': return catalog.normal;
    case 'directed': return act.results;
    case 'replacement': return act.results ?? catalog.normal;
    case 'placeholder': return placeholders;
    case 'reveal': return [...catalog.normal, ...catalog.exclusive];
    default: return [];
  }
}
