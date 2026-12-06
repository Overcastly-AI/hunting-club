// Where the map's one reset control takes a hunter who got lost panning, zooming or turning the
// map. The one rule for it: pure, offline (everything it reads is on the phone already) and the
// same on iOS and Android. The camera always comes back north up and flat as well.
import type { Bounds } from './maps';

/** What the reset centres on, best first. */
export type MapResetTarget =
  /** Your position: location is allowed and the phone has a fix. */
  | { kind: 'you'; center: { lat: number; lon: number } }
  /** The club's ground: its property line (else its map pack's box, else around its stands). */
  | { kind: 'ground'; bounds: Bounds }
  /** The area downloaded to this phone most recently. */
  | { kind: 'savedMap'; bounds: Bounds }
  /** Nothing known: the map stays where it is, turned north up and flat. */
  | { kind: 'none' };

export type MapResetInput = {
  /** Your last fix, or null while location is off or no fix has come in. */
  you?: { lat: number; lon: number } | null | undefined;
  /** The club's ground as a box (the app's `propertyBounds`); none for a free party. */
  ground?: Bounds | null | undefined;
  /** The areas saved on this phone; a pack still downloading (no `downloadedAt`) never counts. */
  savedMaps?: readonly { bounds: Bounds; downloadedAt: number | null }[] | undefined;
};

/**
 * Where the reset goes: you, else the club's ground, else the last area downloaded, else nowhere
 * new. A free party has no ground of its own (no line, pack or stands), so it falls through to
 * its saved map.
 */
export function mapResetTarget({ you, ground, savedMaps }: MapResetInput): MapResetTarget {
  if (you) return { kind: 'you', center: you };
  if (ground) return { kind: 'ground', bounds: ground };
  let latest: { bounds: Bounds; downloadedAt: number } | undefined;
  for (const map of savedMaps ?? []) {
    if (map.downloadedAt !== null && (!latest || map.downloadedAt > latest.downloadedAt))
      latest = { bounds: map.bounds, downloadedAt: map.downloadedAt };
  }
  return latest ? { kind: 'savedMap', bounds: latest.bounds } : { kind: 'none' };
}

/**
 * Where a club map opens (the web admin's club map, the app's club map editor): on the club's
 * ground first, its property line or else its areas and stands, even with a fix elsewhere (UI
 * Director, 2026-12-06: a club opens on its property); with no ground, where the reset goes.
 */
export const clubMapOpening = (input: MapResetInput): MapResetTarget =>
  input.ground ? { kind: 'ground', bounds: input.ground } : mapResetTarget(input);

/** The camera a reset leaves the map at: north up and flat, whatever it centres on. */
export const MAP_RESET_CAMERA = { bearing: 0, pitch: 0 } as const;

/**
 * A club map with nowhere to open (no fix, no ground, no saved area) asks the admin to find
 * their land (FIND_YOUR_LAND: search, or use my location) instead of showing the whole US in
 * silence (UAT 2026-12-05). The app's club map editor and the web admin's club map both ask it.
 */
export const asksToFindLand = (target: MapResetTarget): boolean => target.kind === 'none';
