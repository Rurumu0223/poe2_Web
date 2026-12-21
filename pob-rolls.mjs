import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// PoB2 ItemTools.applyRange serialises a roll as a fraction of each
// interval. The fraction is independent of the stat's internal precision.
const interval = /([+-]?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g;
const scales = new Map();
const units = {
  two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, twelve: 12, fifteen: 15,
  twenty: 20, one_hundred: 100, one_thousand: 1000, ten_thousand: 10000,
};
const opposite = { increased: 'reduced', reduced: 'increased', less: 'more', more: 'less' };

function formatInfo(formats) {
  for (const format of formats) {
    const unit = format.replace(/_\ddp.*$/, '').replace(/_and_negate$/, '');
    const factor = units[unit.replace(/^divide_by_/, '')] ||
      (unit === 'per_minute_to_per_second' ? 60 : unit.startsWith('milliseconds_to_seconds') ? 1000
        : ['deciseconds_to_seconds', 'locations_to_metres', 'divide_by_twenty_then_double'].includes(unit) ? 10 : null);
    if (!factor) continue;
    const dp = format.match(/_(\d)dp/)?.[1];
    return { factor, digits: dp != null ? Number(dp) : Math.min(2, Math.floor(Math.log10(factor))) };
  }
  return { factor: 1, digits: 0 };
}

function scalability(engineDir) {
  if (scales.has(engineDir)) return scales.get(engineDir);
  const map = new Map();
  if (engineDir) {
    try {
      const source = readFileSync(join(engineDir, 'PoE2', 'Data', 'ModScalability.lua'), 'utf8');
      for (const [, key, body] of source.matchAll(/^\s*\["([^"]+)"\] = \{ (.+) \},/gm)) {
        const params = [...body.matchAll(/isScalable = (true|false)(?:, formats = \{ ([^}]*) \})?/g)]
          .map(([, scalable, formats]) => ({ scalable: scalable === 'true',
            ...formatInfo([...(formats || '').matchAll(/"([^"]+)"/g)].map(m => m[1])) }));
        if (params.length) map.set(key.replace(/\\n/g, ' ').toLowerCase(), params);
      }
    } catch { /* Older engines and offline imports may lack this table. */ }
  }
  scales.set(engineDir, map);
  return map;
}

export function clearRollCache() {
  scales.clear();
}

function fallback(text, token) {
  if (/(?:life|mana|energy shield) regeneration per second/i.test(text)) return { factor: 60, digits: 1 };
  if (/charges? per second/i.test(text)) return { factor: 60, digits: 2 };
  const digits = Math.min(2, Math.max(0, ...[...token.matchAll(/\.(\d+)/g)].map(m => m[1].length)));
  return { factor: 10 ** digits, digits };
}

const symmetric = value => Math.sign(value) * Math.round(Math.abs(value));
function formatRoll(value, info, multiplier) {
  let units = symmetric(value * info.factor);
  if (info.scalable && multiplier !== 1) units = Math.trunc(units * multiplier + 0.5);
  const power = 10 ** info.digits;
  return symmetric((units / info.factor) * power) / power;
}

export function resolvePoBRoll(text, tags, engineDir) {
  const ranges = [...text.matchAll(interval)];
  const scalar = Number(tags.match(/\{corruptedRange:([0-9.]+)\}/i)?.[1] ?? 1);
  const multiplier = Number.isFinite(scalar) && scalar > 0 ? scalar : 1;
  if (!ranges.length && multiplier === 1) return text;
  const ratios = tags.match(/\{range:([^}]+)\}/i)?.[1].split(',').map(s => s.trim() ? Number(s) : NaN);
  // Absent or incomplete data describes a template, not an observed roll.
  // PoB also serialises extrapolated legacy rolls outside [0, 1].
  if (ranges.length && (!ratios?.every(Number.isFinite) || (ratios.length !== 1 && ratios.length !== ranges.length))) return text;
  const table = scalability(engineDir);
  const key = text.replace(interval, '#').toLowerCase();
  const specific = table.get(key);
  const generic = specific ?? table.get(key.replace(/[+-]?\d+(?:\.\d+)?/g, '#'));
  let index = 0;
  let param = 0;
  const tokens = specific ? interval : /([+-]?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)|[+-]?\d+(?:\.\d+)?/g;
  const line = text.replace(tokens, (whole, sign, lo, hi) => {
    const info = generic?.[param++] ?? fallback(text, whole);
    if (lo == null && (!info.scalable || multiplier === 1)) return whole;
    const value = lo == null ? Number(whole)
      : (Number(lo) + (ratios[index++] ?? ratios[0]) * (Number(hi) - Number(lo))) * (sign === '-' ? -1 : 1);
    const roll = formatRoll(value, info, multiplier);
    if (!Number.isFinite(roll)) return whole;
    return (whole.startsWith('+') && roll > 0 ? '+' : '') + roll;
  });
  return line.replace(/-(\d+(?:\.\d+)?%) (increased|reduced|more|less)\b/g,
    (_, value, word) => value + ' ' + opposite[word]);
}
