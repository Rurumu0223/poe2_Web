import { createHash, verify } from 'node:crypto';

export const RELEASE_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAJNEXfKvDAoYs91LceNYbdPpL2DkIDZqbu2zzkvA9HAM=
-----END PUBLIC KEY-----
`;

export function releaseKeyId(publicKey) {
  return createHash('sha256').update(publicKey).digest('hex').slice(0, 16);
}

function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

export function releaseManifestBytes(manifest) {
  const { signature, ...payload } = manifest;
  return Buffer.from(canonicalJson(payload));
}

export function verifyReleaseManifest(manifest, publicKey = RELEASE_PUBLIC_KEY) {
  try {
    const { signature } = manifest;
    return signature?.algorithm === 'Ed25519'
      && signature.keyId === releaseKeyId(publicKey)
      && verify(null, releaseManifestBytes(manifest), publicKey, Buffer.from(signature.value, 'base64'));
  } catch {
    return false;
  }
}
