import { createPublicKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { releaseKeyId, releaseManifestBytes, RELEASE_PUBLIC_KEY } from '../release-signatures.mjs';

export function readReleasePrivateKey() {
  const path = process.env.POE2_RELEASE_PRIVATE_KEY?.trim()
    || (process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'poe2_Web', 'release-signing', 'private-key.pem'));
  if (!path) throw new Error('请用 POE2_RELEASE_PRIVATE_KEY 指定本机发布私钥路径。');
  const key = readFileSync(path, 'utf8');
  const publicKey = createPublicKey(key).export({ type: 'spki', format: 'pem' });
  if (publicKey !== RELEASE_PUBLIC_KEY) throw new Error('发布私钥与客户端内置公钥不匹配。');
  return key;
}

export function signReleaseManifest(manifest, privateKey) {
  const publicKey = createPublicKey(privateKey).export({ type: 'spki', format: 'pem' });
  const { signature, ...payload } = manifest;
  return { ...payload, signature: {
    algorithm: 'Ed25519',
    keyId: releaseKeyId(publicKey),
    value: sign(null, releaseManifestBytes(payload), privateKey).toString('base64'),
  } };
}
