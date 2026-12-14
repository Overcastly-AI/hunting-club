/** Plain fixtures for the club-data tests (world.ts re-exports them): clocks, shapes, refusals. */
import {
  DAY_MS,
  type ClubApiError,
  HOSTED_ARCHIVES,
  hostedArchivePackKey,
  mapPackKey,
  propertyLinePolygon,
  type Polygon,
} from '@huntclub/shared';
import type { PackFileStore } from '../packFiles';

/** The test userHash key (production's is an SSM SecureString). */
export const EVENT_USER_KEY = new Uint8Array(32).fill(9);

export const DYNAMODB_ENDPOINT = process.env.DYNAMODB_ENDPOINT ?? 'http://localhost:8000';

/** A test clock: starts at the real time and only moves when told to. */
export class TestClock {
  private ms = Date.now();
  now = () => new Date(this.ms);
  advance(ms: number) {
    this.ms += ms;
  }
  /** ISO timestamp `days` from now (negative = past). */
  inDays(days: number) {
    return new Date(this.ms + days * DAY_MS).toISOString();
  }
}

export const POLYGON: Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [-90, 40],
      [-90, 40.01],
      [-89.99, 40.01],
      [-90, 40],
    ],
  ],
};

/** A square property line from (west, south), `side` degrees across (clear of POLYGON). */
export const box = (west: number, south: number, side = 0.01): Polygon =>
  propertyLinePolygon([
    [west, south],
    [west + side, south],
    [west + side, south + side],
    [west, south + side],
  ]);

export const keyOf = (hexByte: string) => Uint8Array.from(Buffer.from(hexByte.repeat(32), 'hex'));

/** Asserts a club-data call fails with this error code. */
export async function expectCode(promise: Promise<unknown>, code: ClubApiError) {
  await expect(promise).rejects.toMatchObject({ name: 'ClubDataError', code });
}

/** How a write was refused (its code and words), or undefined when it was not. */
export const refusal = (promise: Promise<unknown>) =>
  promise.then(
    () => undefined,
    (e: { code: string; message: string }) => ({ code: e.code, message: e.message }),
  );

/** The pack bucket in memory, as S3 lists (by prefix) and deletes (a gone key is no error). */
export class MemoryPackFiles implements PackFileStore {
  readonly keys = new Set<string>();
  /** Every delete request, in order (a store with nothing to delete is never asked). */
  readonly deletes: string[][] = [];
  async list(prefix: string) {
    return [...this.keys].filter((key) => key.startsWith(prefix)).sort();
  }
  async delete(keys: readonly string[]) {
    this.deletes.push([...keys]);
    for (const key of keys) this.keys.delete(key);
  }
  /** The files the builder writes for a pack: its archive and its extracts beside it. */
  storePack(clubId: string, packId: string): string[] {
    const archive = mapPackKey(clubId, packId);
    const files = [archive, ...HOSTED_ARCHIVES.map((a) => hostedArchivePackKey(archive, a))];
    for (const key of files) this.keys.add(key);
    return files;
  }
}

/** Display name = username; initials = first two letters, upper-cased. */
export function profile(name: string) {
  return { displayName: name, initials: name.slice(0, 2).toUpperCase() };
}
