// Each instance occupies one slot, plus one place in each applicable group.
// Groups overlap. Never union them transitively or count a composite twice.
export function affixGroups(mod, limits = []) {
  const families = new Set(mod.families ?? []);
  const groups = [...families].map(key => ({ kind: 'family', key, limit: 1 }));
  if (mod.pobGroup) groups.push({ kind: 'pob', key: mod.pobGroup, limit: 1 });
  if (mod.crafted) groups.push({ kind: 'crafted', key: 'crafted', limit: 1 });
  // Only trusted catalog rules can introduce additional shared quotas.
  const seenQuotas = new Set();
  for (const { key, families: members, limit } of limits) {
    if (!seenQuotas.has(key) && members.some(f => families.has(f))) {
      groups.push({ kind: 'quota', key, limit });
      seenQuotas.add(key);
    }
  }
  return groups;
}

export function validateGroupLimits(rules, { families, inputSha256 } = {}) {
  if (!Array.isArray(rules)) throw new TypeError('词组规则须为数组');
  const keys = new Set();
  for (const rule of rules) {
    const { key, limit, families: members, source } = rule ?? {};
    if (typeof key !== 'string' || !key || keys.has(key)
      || !Number.isSafeInteger(limit) || limit < 1
      || !Array.isArray(members) || members.length <= limit
      || new Set(members).size !== members.length
      || !members.every(f => typeof f === 'string' && f && (!families || families.has(f)))
      || !source || typeof source.file !== 'string' || typeof source.reference !== 'string' || !source.reference
      || typeof source.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(source.sha256)
      || (inputSha256 && inputSha256[source.file] !== source.sha256)) {
      throw new TypeError('词组上限缺少当前 PoB 来源或成员校验 ' + (key ?? 'unknown'));
    }
    keys.add(key);
  }
  return rules;
}

export function validateGroupLimitIndex(index, { classes, inputSha256 } = {}) {
  if (!index || typeof index !== 'object' || Array.isArray(index) || !classes) {
    throw new TypeError('groupLimits 须为带词库来源的底材分类映射');
  }
  for (const [slug, rules] of Object.entries(index)) {
    const pools = classes[slug];
    if (!Object.hasOwn(classes, slug) || !pools || Array.isArray(pools)) throw new TypeError('词组规则底材分类无效 ' + slug);
    const families = new Set(Object.values(pools).flatMap(pool =>
      (Array.isArray(pool) ? pool : []).flatMap(row => row.families ?? row.f ?? [])));
    validateGroupLimits(rules, { families, inputSha256 });
  }
  return index;
}

export function groupConflicts(existing, row, capacity, limits = []) {
  const side = row.affixType;
  const occupied = existing.filter(m => m.affixType === side);
  const conflicts = [];
  if (occupied.length >= capacity[side]) conflicts.push({
    kind: 'slot', key: side, limit: capacity[side], instanceIds: occupied.map(m => m.instanceId),
  });
  const wanted = affixGroups(row, limits);
  for (const group of wanted) {
    const members = existing.filter(m => {
      switch (group.kind) {
        case 'family': return m.families.includes(group.key);
        case 'pob': return m.pobGroup === group.key;
        case 'crafted': return m.crafted;
        case 'quota': return affixGroups(m, limits).some(g => g.kind === 'quota' && g.key === group.key);
      }
    });
    if (members.length >= group.limit) conflicts.push({ ...group, instanceIds: members.map(m => m.instanceId) });
  }
  return conflicts;
}
