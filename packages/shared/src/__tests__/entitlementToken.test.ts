import { createHash, createPublicKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { CLOUD_ENVIRONMENTS, type CloudEnvironment } from '../cloud';
import { base64UrlDecode, base64UrlEncode } from '../base64url';
import { ed25519Verify, sha512 } from '../ed25519';
import { entitlementSigner, testEntitlementSigner } from '../entitlementSigner';
import { verifyEntitlementToken } from '../entitlementToken';

const CLUB = '0b0e7a36-3d55-4c3f-9a51-3c0c0f6a1d11';
const OTHER_CLUB = '5f1f4d8e-7c38-4b6e-8f0e-2b9a3d4c5e6f';
const UNTIL = '2027-03-01T00:00:00.000Z';
const NOW = new Date('2026-12-09T12:00:00.000Z');

const rawPublicKey = (key: ReturnType<typeof generateKeyPairSync>['publicKey']) =>
  base64UrlDecode(key.export({ format: 'jwk' }).x!);

describe('sha512', () => {
  it('matches node:crypto for every padding boundary', () => {
    for (const length of [0, 1, 3, 111, 112, 127, 128, 129, 239, 240, 300]) {
      const message = randomBytes(length);
      expect(Buffer.from(sha512(message)).toString('hex')).toBe(
        createHash('sha512').update(message).digest('hex'),
      );
    }
  });
});

describe('ed25519Verify', () => {
  it('accepts node:crypto signatures and nothing altered', () => {
    for (let i = 0; i < 8; i++) {
      const { publicKey, privateKey } = generateKeyPairSync('ed25519');
      const pub = rawPublicKey(publicKey);
      const message = randomBytes(i * 37);
      const signature = new Uint8Array(sign(null, message, privateKey));
      expect(ed25519Verify(signature, message, pub)).toBe(true);

      const flipped = Uint8Array.from(signature);
      flipped[i % 64]! ^= 1;
      expect(ed25519Verify(flipped, message, pub)).toBe(false);
      const otherMessage = Uint8Array.from([...message, 0]);
      expect(ed25519Verify(signature, otherMessage, pub)).toBe(false);
      const otherKey = rawPublicKey(generateKeyPairSync('ed25519').publicKey);
      expect(ed25519Verify(signature, message, otherKey)).toBe(false);
    }
  });

  it('passes RFC 8032 test 1 and refuses S at or above the group order', () => {
    const pub = Buffer.from(
      'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a',
      'hex',
    );
    const signature = Buffer.from(
      'e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e06522490155' +
        '5fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b',
      'hex',
    );
    expect(ed25519Verify(signature, new Uint8Array(), pub)).toBe(true);
    // S + L verifies the same equation, but RFC 8032 requires S < L (no malleability).
    const L = 2n ** 252n + 27742317777372353535851937790883648493n;
    let s = 0n;
    for (let i = 63; i >= 32; i--) s = (s << 8n) | BigInt(signature[i]!);
    const malleable = Uint8Array.from(signature);
    let big = s + L;
    for (let i = 32; i < 64; i++, big >>= 8n) malleable[i] = Number(big & 0xffn);
    expect(ed25519Verify(malleable, new Uint8Array(), pub)).toBe(false);
  });
});

describe('ed25519Verify', () => {
  it('refuses wrong lengths and bytes that are not a point', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const signature = new Uint8Array(sign(null, Buffer.from('x'), privateKey));
    const pub = rawPublicKey(publicKey);
    expect(ed25519Verify(signature.subarray(1), Buffer.from('x'), pub)).toBe(false);
    expect(ed25519Verify(signature, Buffer.from('x'), pub.subarray(1))).toBe(false);
    expect(ed25519Verify(signature, Buffer.from('x'), new Uint8Array(32).fill(0xff))).toBe(false);
  });
});

const { sign: signer, publicKey } = testEntitlementSigner();

const token = signer({ clubId: CLUB, status: 'active', featuresUntil: UNTIL }, NOW).token!;

describe('entitlement tokens', () => {
  it('verifies a token for its club from a trusted key', () => {
    expect(verifyEntitlementToken(token, CLUB, [publicKey])).toEqual({
      v: 1,
      key: publicKey,
      clubId: CLUB,
      featuresUntil: UNTIL,
      issuedAt: NOW.toISOString(),
    });
  });

  it('signs only an open entitlement', () => {
    expect(signer({ clubId: CLUB, status: 'canceled' }, NOW)).toEqual({
      clubId: CLUB,
      status: 'canceled',
    });
  });

  it('refuses another club, an untrusted key, edited claims and junk', () => {
    expect(verifyEntitlementToken(token, OTHER_CLUB, [publicKey])).toBeNull();
    expect(verifyEntitlementToken(token, CLUB, [])).toBeNull();
    expect(verifyEntitlementToken(token, CLUB, [testEntitlementSigner().publicKey])).toBeNull();

    // A phone's stored token with a later date written in: the signature no longer matches.
    const [claims, signature] = token.split('.') as [string, string];
    const json = Buffer.from(base64UrlDecode(claims)).toString('ascii');
    const later = base64UrlEncode(Buffer.from(json.replace(UNTIL, '2099-01-01T00:00:00.000Z')));
    expect(verifyEntitlementToken(`${later}.${signature}`, CLUB, [publicKey])).toBeNull();

    // Signed by an untrusted key that names a trusted one.
    const forger = testEntitlementSigner();
    const forged = forger.sign({ clubId: CLUB, featuresUntil: UNTIL }, NOW).token!;
    const forgedJson = Buffer.from(base64UrlDecode(forged.split('.')[0]!)).toString('ascii');
    const renamed = base64UrlEncode(Buffer.from(forgedJson.replace(forger.publicKey, publicKey)));
    expect(
      verifyEntitlementToken(`${renamed}.${forged.split('.')[1]}`, CLUB, [publicKey]),
    ).toBeNull();

    for (const junk of ['', '.', 'a.b', `${token}.x`, `${claims}.`, 'not base64!.x']) {
      expect(verifyEntitlementToken(junk, CLUB, [publicKey])).toBeNull();
    }
  });
});

describe('entitlement tokens', () => {
  it('signs with a PKCS#8 PEM key, as kept in SSM', () => {
    const { privateKey, publicKey: pub } = generateKeyPairSync('ed25519');
    const pem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
    const signed = entitlementSigner(pem)({ clubId: CLUB, featuresUntil: UNTIL }, NOW);
    expect(
      verifyEntitlementToken(signed.token!, CLUB, [pub.export({ format: 'jwk' }).x!]),
    ).not.toBeNull();
    const rsa = generateKeyPairSync('rsa', { modulusLength: 1024 }).privateKey;
    expect(() =>
      entitlementSigner(rsa.export({ format: 'pem', type: 'pkcs8' }).toString()),
    ).toThrow('not an Ed25519 private key');
  });
});

describe('the cloud environments’ entitlement keys', () => {
  it.each(Object.entries(CLOUD_ENVIRONMENTS))('%s trusts only Ed25519 public keys', (_, env) => {
    const keys = (env as CloudEnvironment).entitlementKeys ?? [];
    expect(keys.length).toBeGreaterThan(0);
    for (const x of keys) {
      expect(base64UrlDecode(x)).toHaveLength(32);
      const key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x }, format: 'jwk' });
      expect(key.asymmetricKeyType).toBe('ed25519');
    }
  });
});
