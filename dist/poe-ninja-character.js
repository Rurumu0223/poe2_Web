export function isPoeNinjaUrl(value) {
  try {
    return ['poe.ninja', 'www.poe.ninja'].includes(new URL(value).hostname);
  } catch {
    return false;
  }
}

export function poeNinjaCharacter(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !['poe.ninja', 'www.poe.ninja'].includes(url.hostname)
      || url.username || url.password || url.port) return null;

    const parts = url.pathname.replace(/\/$/, '').slice(1).split('/');
    if (parts[0] !== 'poe2' || parts.length !== 6) return null;
    const profile = parts[1] === 'profile' && parts[4] === 'character';
    const builds = parts[1] === 'builds' && parts[3] === 'character';
    if (!profile && !builds) return null;

    const segments = (profile ? [parts[2], parts[3], parts[5]] : [parts[4], parts[2], parts[5]])
      .map(decodeURIComponent);
    if (segments.some(part => !part || part === '.' || part === '..' || /[\/\\\x00-\x1f\x7f]/.test(part))) return null;

    const [account, league, name] = segments.map(encodeURIComponent);
    return {
      profileUrl: `https://poe.ninja/poe2/profile/${account}/${league}/character/${name}`,
      exportUrl: `https://poe.ninja/poe2/pob/raw/profile/code/${account}/${league}/${name}`,
    };
  } catch {
    return null;
  }
}
