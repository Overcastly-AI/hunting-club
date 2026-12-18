/**
 * Signs club entitlements (entitlementToken.ts) with node:crypto Ed25519. Node only (the club
 * API Lambda, and tests standing in for it), so it is its own entry point
 * (`@huntclub/shared/entitlement-signer`) and never in the app's bundle. The private key is a
 * PKCS#8 PEM kept in SSM Parameter Store (SecureString); never log it.
 */
import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
  sign,
} from 'node:crypto';
import type { Entitlement } from './api/api';
import {
  entitlementClaimsText,
  entitlementSignedBytes,
  entitlementToken,
} from './entitlementToken';

/** Adds the signed token to an open entitlement; a closed one (no featuresUntil) needs none. */
export type EntitlementSigner = (entitlement: Entitlement, now: Date) => Entitlement;

function signerFor(privateKey: KeyObject): { sign: EntitlementSigner; publicKey: string } {
  if (privateKey.asymmetricKeyType !== 'ed25519') {
    throw new Error('the entitlement signing key is not an Ed25519 private key');
  }
  const publicKey = createPublicKey(privateKey).export({ format: 'jwk' }).x;
  if (!publicKey) throw new Error('the entitlement signing key has no public key');
  return {
    publicKey,
    sign: (entitlement, now) => {
      if (!entitlement.featuresUntil) return entitlement;
      const claims = entitlementClaimsText({
        v: 1,
        key: publicKey,
        clubId: entitlement.clubId,
        featuresUntil: entitlement.featuresUntil,
        issuedAt: now.toISOString(),
      });
      const signature = sign(null, entitlementSignedBytes(claims), privateKey);
      return { ...entitlement, token: entitlementToken(claims, signature) };
    },
  };
}

/** The signer for a PKCS#8 PEM Ed25519 private key (as kept in SSM). */
export const entitlementSigner = (privateKeyPem: string): EntitlementSigner =>
  signerFor(createPrivateKey(privateKeyPem)).sign;

/** Tests: a signer with a fresh key, and its public key to trust. */
export const testEntitlementSigner = () => signerFor(generateKeyPairSync('ed25519').privateKey);
