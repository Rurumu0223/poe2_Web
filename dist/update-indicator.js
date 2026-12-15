export function hasAvailableUpdates(packageCheck, pobCheck) {
  const packages = Object.values(packageCheck?.packages ?? {});
  const hasPackageUpdate = packages.some(item => item.state === 'outdated' || item.state === 'blocked');
  const hasPobUpdate = ['tool', 'engine'].some(key => {
    const item = pobCheck?.[key];
    return item?.state === 'outdated' || (!item?.localVersion && Boolean(item?.remoteVersion));
  });

  return hasPackageUpdate || hasPobUpdate;
}
