export function affixTagLabel(tag, key, origin, lang) {
  if (!origin || origin.kind !== key) return tag;
  const name = origin.names?.[lang] || origin.names?.en;
  if (origin.candidates?.length) {
    return tag + ' · ' + origin.candidates.map(names => names[lang] || names.en).join(' / ');
  }
  if (origin.evidence === 'inferred') {
    const hint = lang === 'en' ? 'Possible ' : '可能来自';
    return (lang === 'tw' ? '可能來自' : hint) + (name || tag);
  }
  if (!name) return tag;
  if (key === 'rune') return name;
  return tag + ' · ' + name;
}
