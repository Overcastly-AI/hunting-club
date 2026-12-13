/**
 * Remembers keys seen recently so repeated packets can be dropped.
 *
 * Used twice by MeshClient:
 * - mesh level, keyed by `(from, packet id)`: drops relay rebroadcasts and
 *   packets the radio replays after a reconnect;
 * - app level, keyed by `(sender, message id)`: drops app-port messages
 *   that were re-sent under a new packet id (for example Ask for a Hand
 *   retries).
 *
 * Entries expire after `ttlMs`; at most `maxEntries` are kept (oldest
 * evicted first). When the clock steps back (a phone's time corrected), every
 * entry moves back with it, so each keeps its age: none looks newer than now
 * and stays a "repeat" until the clock catches up.
 */
export class DedupCache {
  private readonly seen = new Map<string, number>();
  private lastNow = -Infinity;

  constructor(private readonly opts: { ttlMs: number; maxEntries: number; now?: () => number }) {}

  private now(): number {
    const now = this.opts.now ? this.opts.now() : Date.now();
    if (now < this.lastNow) {
      const back = this.lastNow - now;
      // Setting an existing key keeps the Map's oldest-first order.
      for (const [key, at] of this.seen) this.seen.set(key, at - back);
    }
    this.lastNow = now;
    return now;
  }

  /** Returns true the first time a key is seen (within the TTL), false for repeats. */
  checkAndAdd(key: string): boolean {
    const now = this.now();
    const at = this.seen.get(key);
    if (at !== undefined && now - at < this.opts.ttlMs) {
      return false;
    }
    // Re-insert so Map order stays oldest-first.
    this.seen.delete(key);
    this.seen.set(key, now);
    this.prune(now);
    return true;
  }

  has(key: string): boolean {
    const at = this.seen.get(key);
    return at !== undefined && this.now() - at < this.opts.ttlMs;
  }

  get size(): number {
    return this.seen.size;
  }

  clear(): void {
    this.seen.clear();
  }

  private prune(now: number): void {
    for (const [key, at] of this.seen) {
      if (this.seen.size <= this.opts.maxEntries && now - at < this.opts.ttlMs) break;
      this.seen.delete(key);
    }
  }
}

export const packetKey = (from: number, id: number): string => `${from >>> 0}:${id >>> 0}`;
