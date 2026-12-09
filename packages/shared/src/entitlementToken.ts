/**
 * The signed entitlement token (docs/SPEC.md "Clubs and subscriptions" step 5): the club API
 * signs a club's entitlement with Ed25519 (entitlementSigner.ts, the key in SSM), and phones
 * keep the token and check its signature on the phone, so club features work offline and an edit
 * to the phone's stored data cannot open them.
 *
 * Token: `<claims>.<signature>`, both base64url without padding. The claims are ASCII JSON
 * (EntitlementClaimsSchema); the signature is over the `<claims>` text as sent.
 */
import { z } from 'zod';
import { base64UrlDecode, base64UrlEncode } from './base64url';
import { ed25519Verify } from './ed25519';
import { idSchema, timestampSchema } from './fields';

export const EntitlementClaimsSchema = z.object({
  v: z.literal(1),
  /** The signing key's public key (base64url, 32 bytes): a phone trusts only its own list. */
  key: z.string(),
  clubId: idSchema,
  /** Club features are open until this moment (paid through plus grace). */
  featuresUntil: timestampSchema,
  issuedAt: timestampSchema,
});
export type EntitlementClaims = z.infer<typeof EntitlementClaimsSchema>;

/** The claims are ASCII (ids, ISO times, base64url), so one byte per character. */
const asciiBytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0) & 0xff);
const asciiText = (bytes: Uint8Array) => String.fromCharCode(...bytes);

/** The `<claims>` part of a token: the text the signature covers. */
export const entitlementClaimsText = (claims: EntitlementClaims): string =>
  base64UrlEncode(asciiBytes(JSON.stringify(EntitlementClaimsSchema.parse(claims))));

/** Joins claims text and a signature (over asciiBytes of the text) into a token. */
export const entitlementToken = (claimsText: string, signature: Uint8Array): string =>
  `${claimsText}.${base64UrlEncode(signature)}`;

/** The bytes a token's signature covers. */
export const entitlementSignedBytes = asciiBytes;

/**
 * The token's claims when it is signed by one of `trustedKeys` and is for `clubId`; else null
 * (malformed, another club's, an unknown key, a bad signature). Expiry is not checked here: club
 * features are open while `featuresUntil` is ahead (hasClubFeatures).
 */
export function verifyEntitlementToken(
  token: string,
  clubId: string,
  trustedKeys: readonly string[],
): EntitlementClaims | null {
  const [claimsText, signatureText, extra] = token.split('.');
  if (!claimsText || !signatureText || extra !== undefined) return null;
  try {
    const parsed = EntitlementClaimsSchema.safeParse(
      JSON.parse(asciiText(base64UrlDecode(claimsText))),
    );
    if (!parsed.success) return null;
    const claims = parsed.data;
    if (claims.clubId !== clubId || !trustedKeys.includes(claims.key)) return null;
    const signed = ed25519Verify(
      base64UrlDecode(signatureText),
      asciiBytes(claimsText),
      base64UrlDecode(claims.key),
    );
    return signed ? claims : null;
  } catch {
    return null;
  }
}
