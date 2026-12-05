// How the club map loads its live tiles politely (shared TILE_FETCH_POLICY, the rule the map-pack
// builder keeps too): an export tile (contours, roads) is drawn by the USGS server on request, so
// at most `concurrency` of them load at once; a tile that fails is asked for again after a
// doubling wait, up to `retries` times, and then marked as not loaded rather than left as a hole
// that looks like ground. A browser sends its own user agent with an image; we cannot set one.
import { TILE_FETCH_POLICY } from '@huntclub/shared';

/** Hands out a few loading slots; a request waits for one, first come first served. */
export interface TileGate {
  /**
   * Calls `start` with a `release` once a slot is free (at once when one is). Returns a cancel
   * that drops a request still waiting, or releases the slot it holds.
   */
  request(start: (release: () => void) => void): () => void;
}

export function createTileGate(slots: number): TileGate {
  let busy = 0;
  const waiting: ((release: () => void) => void)[] = [];
  const grant = (start: (release: () => void) => void) => {
    busy++;
    let held = true;
    const release = () => {
      if (!held) return;
      held = false;
      busy--;
      const next = waiting.shift();
      if (next) grant(next);
    };
    start(release);
    return release;
  };
  return {
    request(start) {
      if (busy < slots) return grant(start);
      let release: (() => void) | null = null;
      const queued = (r: () => void) => {
        release = r;
        start(r);
      };
      waiting.push(queued);
      return () => {
        const at = waiting.indexOf(queued);
        if (at >= 0) waiting.splice(at, 1);
        else (release as (() => void) | null)?.();
      };
    },
  };
}

/** The export tiles' gate: one for the page, as they all come from one USGS host. */
export const exportTiles = createTileGate(TILE_FETCH_POLICY.concurrency);

/** How long to wait before asking again after the `attempt`th failure (0 first): doubling. */
export const retryDelay = (attempt: number): number => TILE_FETCH_POLICY.backoffMs * 2 ** attempt;

/** How many times a failed tile is asked for again before it shows as not loaded. */
export const TILE_RETRIES = TILE_FETCH_POLICY.retries;
