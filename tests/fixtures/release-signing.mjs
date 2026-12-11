import { generateKeyPairSync } from 'node:crypto';
import { signReleaseManifest } from '../../scripts/release-signing.mjs';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
export const testReleasePublicKey = publicKey.export({ type: 'spki', format: 'pem' });
export const signTestRelease = manifest => signReleaseManifest(manifest, privateKey);
