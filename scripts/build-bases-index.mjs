import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const pobRoot = process.env.POB2_INSTALL_ROOT || resolve(rootDir, '..', 'pob4agents2');
const outPath = join(rootDir, 'l10n', 'bases-index.json.gz');

const SKIP_FILES = new Set(['fishing.lua', 'incursionlimb.lua', 'traptool.lua']);
const VARIANT_PREFIX = /^(?:Runeforged|Runemastered|Advanced|Expert)\s+/i;

const TYPE_TO_CATEGORY = {
  Helmet: 'armour.helmet',
  'Body Armour': 'armour.chest',
  Gloves: 'armour.gloves',
  Boots: 'armour.boots',
  Shield: 'armour.shield',
  'Crest Shield': 'armour.shield',
  'Tower Shield': 'armour.shield',
  Targe: 'armour.shield',
  Focus: 'armour.focus',
  Buckler: 'armour.buckler',
  Quiver: 'armour.quiver',
  Amulet: 'accessory.amulet',
  Ring: 'accessory.ring',
  Belt: 'accessory.belt',
  Wand: 'weapon.wand',
  Staff: 'weapon.staff',
  Quarterstaff: 'weapon.warstaff',
  Sceptre: 'weapon.sceptre',
  Bow: 'weapon.bow',
  Crossbow: 'weapon.crossbow',
  Spear: 'weapon.spear',
  'One Hand Mace': 'weapon.onemace',
  'Two Hand Mace': 'weapon.twomace',
  'One Hand Sword': 'weapon.onesword',
  'Two Hand Sword': 'weapon.twosword',
  'One Hand Axe': 'weapon.oneaxe',
  'Two Hand Axe': 'weapon.twoaxe',
  Dagger: 'weapon.dagger',
  Claw: 'weapon.claw',
  Flail: 'weapon.flail',
  Talisman: 'weapon.talisman',
  Jewel: 'jewel',
  Flask: 'flask',
  Charm: 'charm',
};

const SUBTYPE_NORMALIZE = {
  Armour: 'str',
  Evasion: 'dex',
  'Energy Shield': 'int',
  'Armour/Evasion': 'str_dex',
  'Armour/Energy Shield': 'str_int',
  'Evasion/Energy Shield': 'dex_int',
  'Armour/Evasion/Energy Shield': 'str_dex_int',
  Life: 'life',
  Mana: 'mana',
  Warstaff: 'default',
};

const ARMOUR_SLUG_PREFIX = {
  'armour.helmet': 'Helmets',
  'armour.chest': 'Body_Armours',
  'armour.gloves': 'Gloves',
  'armour.boots': 'Boots',
  'armour.shield': 'Shields',
};

const SIMPLE_CAT_SLUG = {
  'armour.focus': 'Foci',
  'armour.buckler': 'Bucklers',
  'armour.quiver': 'Quivers',
  'accessory.amulet': 'Amulets',
  'accessory.ring': 'Rings',
  'accessory.belt': 'Belts',
  'weapon.wand': 'Wands',
  'weapon.staff': 'Staves',
  'weapon.warstaff': 'Quarterstaves',
  'weapon.sceptre': 'Sceptres',
  'weapon.bow': 'Bows',
  'weapon.crossbow': 'Crossbows',
  'weapon.spear': 'Spears',
  'weapon.onemace': 'One_Hand_Maces',
  'weapon.twomace': 'Two_Hand_Maces',
  'weapon.onesword': 'One_Hand_Swords',
  'weapon.twosword': 'Two_Hand_Swords',
  'weapon.oneaxe': 'One_Hand_Axes',
  'weapon.twoaxe': 'Two_Hand_Axes',
  'weapon.dagger': 'Daggers',
  'weapon.claw': 'Claws',
  'weapon.flail': 'Flails',
  'weapon.talisman': 'Talismans',
  charm: 'Charms',
};

function loadJsonEntries(filePath) {
  if (!existsSync(filePath)) return {};
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    return parsed?.entries ?? parsed ?? {};
  } catch {
    return {};
  }
}

function numField(block, key) {
  const m = block.match(new RegExp(`\\b${key}\\s*=\\s*(\\d+(?:\\.\\d+)?)`));
  return m ? Number(m[1]) : null;
}

function resolveBaseCategory(rawType, rawSub, name, tags) {
  if (rawType === 'Staff' && rawSub === 'Warstaff') return 'weapon.warstaff';
  if (rawType === 'Shield' && (rawSub === 'Evasion' || /\bbuckler\b/i.test(tags) || /Buckler/i.test(name))) {
    return 'armour.buckler';
  }
  return TYPE_TO_CATEGORY[rawType] || null;
}

function resolveSlug(category, subType, name) {
  if (ARMOUR_SLUG_PREFIX[category] && subType && subType !== 'default') {
    return `${ARMOUR_SLUG_PREFIX[category]}_${subType}`;
  }
  if (category === 'jewel') {
    if (/Sapphire/i.test(name)) return 'Sapphire';
    if (/Emerald/i.test(name)) return 'Emerald';
    if (/Ruby/i.test(name)) return 'Ruby';
    if (/Diamond/i.test(name)) return 'Diamond';
    return null;
  }
  if (category === 'flask') {
    return subType === 'mana' ? 'Mana_Flasks' : 'Life_Flasks';
  }
  return SIMPLE_CAT_SLUG[category] || null;
}

export function buildBasesIndex({ engineDir, modsBytes }) {
  const mods = modsBytes && JSON.parse(gunzipSync(modsBytes));
  const labels = mods?.reviewedBaseNames?.patch === mods?.patch ? mods?.reviewedBaseNames?.names : null;
  const basesDir = join(engineDir, 'PoE2', 'Data', 'Bases');
  if (!existsSync(basesDir)) {
    throw new Error(`找不到 PoB2 底材目录：${basesDir}`);
  }
  const twItems = loadJsonEntries(join(engineDir, 'Data', 'poe2', 'zh-rTW', 'items.json'));
  const cnItems = loadJsonEntries(join(engineDir, 'Data', 'poe2', 'zh-rCN', 'items.json'));

  const bases = [];
  const seen = new Set();

  for (const file of readdirSync(basesDir).filter(f => f.endsWith('.lua') && !SKIP_FILES.has(f)).sort()) {
    const txt = readFileSync(join(basesDir, file), 'utf8');
    for (const match of txt.matchAll(/itemBases\["([^"]+)"\]\s*=\s*\{([\s\S]*?)\r?\n\}/g)) {
      const body = match[2];
      const name = (body.match(/^\s*name\s*=\s*"([^"]+)"/m)?.[1] || match[1]).trim();
      if (!name || seen.has(name) || VARIANT_PREFIX.test(name)) continue;
      if (/\b(?:demigods|not_for_sale|unobtainable)\s*=\s*true\b/i.test(body)) continue;

      const rawType = body.match(/type\s*=\s*"([^"]+)"/)?.[1] || '';
      const rawSub = body.match(/subType\s*=\s*"([^"]+)"/)?.[1] || '';
      const tags = body.match(/tags\s*=\s*\{([^}]*)\}/)?.[1] || '';
      const category = resolveBaseCategory(rawType, rawSub, name, tags);
      if (!category) continue;

      let subType = SUBTYPE_NORMALIZE[rawSub] || 'default';
      if (category === 'armour.buckler') subType = 'dex';
      if (category === 'armour.focus') subType = 'int';

      const armourBlock = body.match(/armour\s*=\s*\{([^}]*)\}/)?.[1] || '';
      const weaponBlock = body.match(/weapon\s*=\s*\{([^}]*)\}/)?.[1] || '';
      const reqBlock = body.match(/^\s*req\s*=\s*\{([^}]*)\}/m)?.[1];
      const implicitRaw = body.match(/implicit\s*=\s*"([^"]+)"/)?.[1] || null;
      const implicit = implicitRaw ? implicitRaw.replace(/\\n/g, ' / ') : null;

      const ar = numField(armourBlock, 'Armour');
      const ev = numField(armourBlock, 'Evasion');
      const es = numField(armourBlock, 'EnergyShield');
      const blk = numField(armourBlock, 'BlockChance');
      const pmin = numField(weaponBlock, 'PhysicalMin');
      const pmax = numField(weaponBlock, 'PhysicalMax');
      const aps = numField(weaponBlock, 'AttackRateBase');
      const crit = numField(weaponBlock, 'CritChanceBase');
      const lvl = numField(reqBlock ?? '', 'level') ?? 0;
      const spirit = numField(body, 'spirit');

      // Refine armour subType if missing subType string in Lua
      if (ARMOUR_SLUG_PREFIX[category] && subType === 'default') {
        const parts = [];
        if (ar) parts.push('str');
        if (ev) parts.push('dex');
        if (es) parts.push('int');
        if (parts.length) subType = parts.join('_');
      }

      const slug = resolveSlug(category, subType, name);
      const record = {
        n: name,
        tw: labels?.[name]?.tw || twItems[name] || name,
        cn: labels?.[name]?.cn || cnItems[name] || twItems[name] || name,
        cat: category,
        sub: subType,
        slug,
        lvl,
      };
      if (reqBlock != null) {
        record.req = {};
        for (const attribute of ['str', 'dex', 'int']) {
          const value = numField(reqBlock, attribute);
          if (value > 0) record.req[attribute] = value;
        }
      }
      if (ar) record.ar = ar;
      if (ev) record.ev = ev;
      if (es) record.es = es;
      if (blk) record.blk = blk;
      if (spirit) record.sp = spirit;
      if (pmin && pmax) record.dmg = `${pmin}-${pmax}`;
      if (aps) record.aps = aps;
      if (crit) record.crit = crit;
      if (implicit) record.imp = implicit;

      seen.add(name);
      bases.push(record);
    }
  }

  bases.sort((a, b) => {
    if (a.cat !== b.cat) return a.cat.localeCompare(b.cat);
    if (a.sub !== b.sub) return a.sub.localeCompare(b.sub);
    const lvlDiff = (b.lvl ?? 0) - (a.lvl ?? 0);
    if (lvlDiff !== 0) return lvlDiff;
    const defA = (a.es ?? 0) + (a.ev ?? 0) + (a.ar ?? 0);
    const defB = (b.es ?? 0) + (b.ev ?? 0) + (b.ar ?? 0);
    if (defB !== defA) return defB - defA;
    return a.n.localeCompare(b.n);
  });
  if (!bases.length) throw new Error('PoB2 底材数据为空。');

  const payload = {
    schema: 1,
    indexVersion: '1.0.0',
    generatedAt: new Date().toISOString(),
    source: 'pob4agents2 PoE2/Data/Bases',
    baseCount: bases.length,
    bases,
  };

  const gz = gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 9 });
  return { bytes: gz, count: bases.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const engineDir = process.env.POB2_ENGINE_DIR || join(pobRoot, 'runtime', 'engine');
  const mods = join(rootDir, 'l10n', 'poe2db-mods.json.gz');
  const { bytes, count } = buildBasesIndex({ engineDir, modsBytes: existsSync(mods) ? readFileSync(mods) : null });
  writeFileSync(outPath, bytes);
  console.log('Generated:', outPath, `(${count} bases, ${(bytes.length / 1024).toFixed(1)} KB)`);
}
