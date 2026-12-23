import { foldSearchText } from '../search-fold.mjs';
import { PASSIVE_PINYIN_BY_CHAR, PASSIVE_PINYIN_BY_NAME } from './passive-search-data.js';

function compact(value) {
  return foldSearchText(value).replace(/[\s\p{P}\p{S}]/gu, '');
}

function romanization(value) {
  const normalized = foldSearchText(value);
  const phrase = PASSIVE_PINYIN_BY_NAME[normalized];
  if (phrase) return phrase;
  let full = '';
  let initials = '';
  for (const character of normalized) {
    const syllable = PASSIVE_PINYIN_BY_CHAR[character];
    if (syllable) {
      full += syllable[0];
      initials += syllable[1];
    } else if (/[a-z\d]/i.test(character)) {
      full += character.toLowerCase();
      initials += character.toLowerCase();
    }
  }
  return full ? [full, initials] : null;
}

export function searchPassiveNodes(entries, query, limit = 40) {
  const normalized = foldSearchText(query);
  const needle = compact(normalized);
  if (!needle) return { items: [], count: 0 };

  const matches = [];
  for (const entry of entries) {
    const names = [...new Set(Object.values(entry.names ?? {}).filter(Boolean))];
    let rank = Infinity;
    for (const name of names) {
      const text = compact(name);
      if (!text) continue;
      if (text === needle) rank = Math.min(rank, 0);
      else if (text.startsWith(needle)) rank = Math.min(rank, 1);
      else if (text.includes(needle)) rank = Math.min(rank, 4);
      const sounds = romanization(name);
      if (!sounds) continue;
      const [full, initials] = sounds;
      if (full === needle) rank = Math.min(rank, 2);
      else if (full.startsWith(needle)) rank = Math.min(rank, 3);
      else if (full.includes(needle)) rank = Math.min(rank, 5);
      else if (initials === needle || initials.startsWith(needle)) rank = Math.min(rank, 6);
      else if (initials.includes(needle)) rank = Math.min(rank, 7);
    }
    if (Number.isFinite(rank)) matches.push({ entry, rank });
  }

  matches.sort((a, b) => a.rank - b.rank
    || String(a.entry.names?.en ?? '').localeCompare(String(b.entry.names?.en ?? ''), 'en')
    || Number(a.entry.id) - Number(b.entry.id));
  return { items: matches.slice(0, Math.max(0, limit)).map(({ entry }) => entry), count: matches.length };
}
