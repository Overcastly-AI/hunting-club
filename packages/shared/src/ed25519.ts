/**
 * Ed25519 signature verification (RFC 8032 §5.1.7) and the SHA-512 it needs (FIPS 180-4), in
 * plain TypeScript with BigInt, so it runs on Hermes, which has neither WebCrypto Ed25519 nor
 * node:crypto. Verify only: signing stays on the server with node:crypto (entitlementSigner.ts).
 * It handles public data only (a token, its signature, a public key), so it need not be constant
 * time. Checked against node:crypto in __tests__/ed25519.test.ts.
 */

const MASK64 = (1n << 64n) - 1n;

/** The first `count` primes. */
function primes(count: number): bigint[] {
  const found: number[] = [];
  for (let n = 2; found.length < count; n++) {
    if (found.every((p) => p * p > n || n % p !== 0)) found.push(n);
  }
  return found.map(BigInt);
}

/** floor(n^(1/k)) by Newton's method, from above. */
function integerRoot(n: bigint, k: bigint): bigint {
  let x = 1n << (BigInt(n.toString(2).length) / k + 1n);
  for (;;) {
    const y = ((k - 1n) * x + n / x ** (k - 1n)) / k;
    if (y >= x) return x;
    x = y;
  }
}

/** The first 64 bits of the fractional part of each prime's k-th root (the SHA-512 constants). */
const rootBits = (count: number, k: bigint) =>
  primes(count).map((p) => integerRoot(p << (64n * k), k) & MASK64);

const SHA512_K = rootBits(80, 3n);
const SHA512_H = rootBits(8, 2n);

const rotr = (x: bigint, n: bigint) => ((x >> n) | (x << (64n - n))) & MASK64;

function readWord(bytes: Uint8Array, at: number): bigint {
  let word = 0n;
  for (let i = 0; i < 8; i++) word = (word << 8n) | BigInt(bytes[at + i]!);
  return word;
}

/** The message padded: 0x80, zeros, then the bit length as a 128-bit big-endian number. */
function sha512Padded(message: Uint8Array): Uint8Array {
  const length = Math.ceil((message.length + 17) / 128) * 128;
  const padded = new Uint8Array(length);
  padded.set(message);
  padded[message.length] = 0x80;
  let bits = BigInt(message.length) * 8n;
  for (let i = length - 1; bits > 0n; i--, bits >>= 8n) padded[i] = Number(bits & 0xffn);
  return padded;
}

/** The message schedule of the 128-byte block at `block`, into `w`. */
function sha512Schedule(w: bigint[], padded: Uint8Array, block: number): void {
  for (let t = 0; t < 16; t++) w[t] = readWord(padded, block + t * 8);
  for (let t = 16; t < 80; t++) {
    const a = w[t - 15]!;
    const b = w[t - 2]!;
    const s0 = rotr(a, 1n) ^ rotr(a, 8n) ^ (a >> 7n);
    const s1 = rotr(b, 19n) ^ rotr(b, 61n) ^ (b >> 6n);
    w[t] = (w[t - 16]! + s0 + w[t - 7]! + s1) & MASK64;
  }
}

/** One block's 80 rounds over the schedule `w`, added into the hash `h`. */
function sha512Rounds(h: bigint[], w: readonly bigint[]): void {
  let [a, b, c, d, e, f, g, hh] = h as [
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
  ];
  for (let t = 0; t < 80; t++) {
    const sum1 = rotr(e, 14n) ^ rotr(e, 18n) ^ rotr(e, 41n);
    const choice = (e & f) ^ (~e & MASK64 & g);
    const t1 = (hh + sum1 + choice + SHA512_K[t]! + w[t]!) & MASK64;
    const sum0 = rotr(a, 28n) ^ rotr(a, 34n) ^ rotr(a, 39n);
    const majority = (a & b) ^ (a & c) ^ (b & c);
    const t2 = (sum0 + majority) & MASK64;
    hh = g;
    g = f;
    f = e;
    e = (d + t1) & MASK64;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) & MASK64;
  }
  [a, b, c, d, e, f, g, hh].forEach((v, i) => (h[i] = (h[i]! + v) & MASK64));
}

export function sha512(message: Uint8Array): Uint8Array {
  const padded = sha512Padded(message);
  const h = [...SHA512_H];
  const w: bigint[] = new Array<bigint>(80);
  for (let block = 0; block < padded.length; block += 128) {
    sha512Schedule(w, padded, block);
    sha512Rounds(h, w);
  }
  const out = new Uint8Array(64);
  h.forEach((word, i) => {
    for (let j = 0; j < 8; j++) out[i * 8 + j] = Number((word >> BigInt(56 - j * 8)) & 0xffn);
  });
  return out;
}

// Curve25519 in twisted Edwards form (RFC 8032 §5.1).
const P = 2n ** 255n - 19n;
/** The order of the base point. */
const L = 2n ** 252n + 27742317777372353535851937790883648493n;

const mod = (a: bigint, m = P) => {
  const r = a % m;
  return r >= 0n ? r : r + m;
};

function pow(base: bigint, exponent: bigint): bigint {
  let result = 1n;
  let b = mod(base);
  for (let e = exponent; e > 0n; e >>= 1n) {
    if (e & 1n) result = (result * b) % P;
    b = (b * b) % P;
  }
  return result;
}

const inverse = (a: bigint) => pow(a, P - 2n);
const D = mod(-121665n * inverse(121666n));
const SQRT_M1 = pow(2n, (P - 1n) / 4n);

/** Extended coordinates (X, Y, Z, T) with x = X/Z, y = Y/Z, x·y = T/Z. */
type Point = readonly [bigint, bigint, bigint, bigint];
const IDENTITY: Point = [0n, 1n, 1n, 0n];

/** Unified addition (RFC 8032 §5.1.4); complete on this curve, so it also doubles. */
function add([x1, y1, z1, t1]: Point, [x2, y2, z2, t2]: Point): Point {
  const a = mod((y1 - x1) * (y2 - x2));
  const b = mod((y1 + x1) * (y2 + x2));
  const c = mod(t1 * 2n * D * t2);
  const d = mod(z1 * 2n * z2);
  const e = b - a;
  const f = d - c;
  const g = d + c;
  const h = b + a;
  return [mod(e * f), mod(g * h), mod(f * g), mod(e * h)];
}

function multiply(point: Point, scalar: bigint): Point {
  let result = IDENTITY;
  let addend = point;
  for (let k = scalar; k > 0n; k >>= 1n) {
    if (k & 1n) result = add(result, addend);
    addend = add(addend, addend);
  }
  return result;
}

const negate = ([x, y, z, t]: Point): Point => [mod(-x), y, z, mod(-t)];

function littleEndian(bytes: Uint8Array): bigint {
  let n = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(bytes[i]!);
  return n;
}

function encodePoint([x, y, z]: Point): Uint8Array {
  const zInv = inverse(z);
  const ax = mod(x * zInv);
  let ay = mod(y * zInv);
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++, ay >>= 8n) out[i] = Number(ay & 0xffn);
  if (ax & 1n) out[31]! |= 0x80;
  return out;
}

/** RFC 8032 §5.1.3; null for bytes that are not a point (or not in canonical form). */
function decodePoint(bytes: Uint8Array): Point | null {
  if (bytes.length !== 32) return null;
  const copy = Uint8Array.from(bytes);
  const sign = copy[31]! >> 7;
  copy[31]! &= 0x7f;
  const y = littleEndian(copy);
  if (y >= P) return null;
  const y2 = mod(y * y);
  const u = mod(y2 - 1n);
  const v = mod(D * y2 + 1n);
  const v3 = mod(v * v * v);
  let x = mod(u * v3 * pow(u * v3 * v3 * v, (P - 5n) / 8n));
  const vx2 = mod(v * x * x);
  if (vx2 !== u) {
    if (vx2 !== mod(-u)) return null;
    x = mod(x * SQRT_M1);
  }
  if (x === 0n && sign === 1) return null;
  if (Number(x & 1n) !== sign) x = P - x;
  return [x, y, 1n, mod(x * y)];
}

const BASE = decodePoint(
  Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? 0x58 : 0x66)), // y = 4/5, x even
)!;

/** Whether `signature` is `publicKey`'s Ed25519 signature of `message` (cofactorless check). */
export function ed25519Verify(
  signature: Uint8Array,
  message: Uint8Array,
  publicKey: Uint8Array,
): boolean {
  if (signature.length !== 64) return false;
  const a = decodePoint(publicKey);
  const rBytes = signature.subarray(0, 32);
  if (!a || !decodePoint(rBytes)) return false;
  const s = littleEndian(signature.subarray(32));
  if (s >= L) return false;
  const hashed = new Uint8Array(64 + message.length);
  hashed.set(rBytes);
  hashed.set(publicKey, 32);
  hashed.set(message, 64);
  const k = mod(littleEndian(sha512(hashed)), L);
  // [S]B - [k]A must be R exactly (its encoding is canonical: decodePoint checked).
  const r = encodePoint(add(multiply(BASE, s), negate(multiply(a, k))));
  return r.every((byte, i) => byte === rBytes[i]);
}
