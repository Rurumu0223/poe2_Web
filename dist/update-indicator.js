export function hasPobUpdate(check) {
  // A missing component needs a confirmed target before online installation.
  // An already installed component can stay put while its channel is offline.
  const components = [check?.tool, check?.engine].filter(Boolean);
  if (components.some(item => item.state === 'unknown' && !item.localVersion && !item.remoteVersion)) return false;
  return components.some(item => item.state === 'outdated' || (!item.localVersion && Boolean(item.remoteVersion)));
}

export function hasAvailableUpdates(packageCheck, pobCheck) {
  const packages = Object.values(packageCheck?.packages ?? {});
  const hasPackageUpdate = packages.some(item => item.state === 'outdated' || item.state === 'blocked');
  return hasPackageUpdate || hasPobUpdate(pobCheck);
}
