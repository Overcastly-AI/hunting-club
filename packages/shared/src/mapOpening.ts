// Where every map opens (its first camera): the Map tab, the club map editor, drawing a shape in
// a direct message, the chat and Check In strips, the clubhouse board and the web admin's club
// map. One rule for all of them (owner, 2026-12-08: "When trying to draw polygons it defaults to
// the whole United States. It should be near my location."): pure, offline (everything it reads
// is on the phone or in the browser already) and the same on iOS, Android and the web.
import { latestSavedMap, type MapResetInput } from './mapReset';
import { TILE_ZOOM_OFFSET, type Bounds } from './maps';

type Place = { lat: number; lon: number };

/** A centre and how close: `tileZoom` for the web's plan, `mapZoom` for MapLibre (as placeView). */
type Near = { center: Place; tileZoom: number; mapZoom: number };

/** Where a map opens, best first. Never the whole country. */
export type MapOpening =
  /** The club's ground: its property line (else its map pack's box, else around its stands). */
  | { kind: 'ground'; bounds: Bounds }
  /** Your position now: location is allowed and the phone has a fix. */
  | { kind: 'you'; center: Place }
  /** Where this phone last had a fix (kept on the phone, never sent), a few miles across. */
  | ({ kind: 'lastKnown' } & Near)
  /** The area downloaded to this phone most recently. */
  | { kind: 'savedMap'; bounds: Bounds }
  /** Nothing known: the region of the phone's (or browser's) time zone, a few states across. */
  | ({ kind: 'region'; region: RegionId } & Near);

export type MapOpeningInput = MapResetInput & {
  /** Where this phone last had a fix (`lastKnownPlace`), or null with none ever. */
  lastKnown?: Place | null | undefined;
  /** The phone's or browser's IANA time zone (`deviceTimeZone`), for the regional default. */
  timeZone?: string | null | undefined;
  /**
   * `you`: your fix goes before the ground (the Map tab, where a hunter on the move sees
   * themselves first; its reset's order too). Unset: the ground first (a club map, a drawing
   * map: UI Director, 2026-12-06, a club opens on its property).
   */
  first?: 'ground' | 'you';
};

/** How close a map opens on where the phone last was: a few miles across (USGS tile zoom). */
export const LAST_KNOWN_TILE_ZOOM = 12;

const near = (center: Place, tileZoom: number): Near => ({
  center,
  tileZoom,
  mapZoom: tileZoom - TILE_ZOOM_OFFSET,
});

/**
 * Regional defaults for a map with nothing else to open on: each a few states across, centred on
 * hunting country in its time zone. `central` is also the default for a zone not listed.
 */
export const MAP_REGIONS = {
  eastern: { center: { lat: 37.6, lon: -80.4 }, tileZoom: 6 },
  central: { center: { lat: 38.6, lon: -91.5 }, tileZoom: 5.5 },
  mountain: { center: { lat: 41.5, lon: -108.5 }, tileZoom: 6 },
  arizona: { center: { lat: 34.3, lon: -111.7 }, tileZoom: 6.5 },
  pacific: { center: { lat: 41.5, lon: -121.5 }, tileZoom: 6 },
  alaska: { center: { lat: 61.6, lon: -149.4 }, tileZoom: 5.5 },
  hawaii: { center: { lat: 20.6, lon: -157.4 }, tileZoom: 6.5 },
  puertoRico: { center: { lat: 18.2, lon: -66.5 }, tileZoom: 8 },
} as const satisfies Record<string, { center: Place; tileZoom: number }>;

export type RegionId = keyof typeof MAP_REGIONS;

/** The US's IANA time zones, by region (prefix match: "America/Indiana/…" is eastern). */
const ZONE_REGIONS: readonly (readonly [prefix: string, region: RegionId])[] = [
  ['America/New_York', 'eastern'],
  ['America/Detroit', 'eastern'],
  ['America/Kentucky/', 'eastern'],
  ['America/Indiana/Knox', 'central'],
  ['America/Indiana/Tell_City', 'central'],
  ['America/Indiana/', 'eastern'],
  ['America/Chicago', 'central'],
  ['America/Menominee', 'central'],
  ['America/North_Dakota/', 'central'],
  ['America/Denver', 'mountain'],
  ['America/Boise', 'mountain'],
  ['America/Phoenix', 'arizona'],
  ['America/Los_Angeles', 'pacific'],
  ['America/Anchorage', 'alaska'],
  ['America/Juneau', 'alaska'],
  ['America/Sitka', 'alaska'],
  ['America/Metlakatla', 'alaska'],
  ['America/Yakutat', 'alaska'],
  ['America/Nome', 'alaska'],
  ['America/Adak', 'alaska'],
  ['Pacific/Honolulu', 'hawaii'],
  ['America/Puerto_Rico', 'puertoRico'],
  // Old names some phones still report.
  ['US/Eastern', 'eastern'],
  ['US/Central', 'central'],
  ['US/Mountain', 'mountain'],
  ['US/Arizona', 'arizona'],
  ['US/Pacific', 'pacific'],
  ['US/Alaska', 'alaska'],
  ['US/Hawaii', 'hawaii'],
];

/** The region a time zone falls in; `central` for one outside the US or unknown. */
export function regionOf(timeZone: string | null | undefined): RegionId {
  if (!timeZone) return 'central';
  return ZONE_REGIONS.find(([prefix]) => timeZone.startsWith(prefix))?.[1] ?? 'central';
}

/** The regional default view for a time zone (`MAP_REGIONS`). */
export function regionalView(timeZone: string | null | undefined): Near & { region: RegionId } {
  const region = regionOf(timeZone);
  const { center, tileZoom } = MAP_REGIONS[region];
  return { region, ...near(center, tileZoom) };
}

/**
 * This phone's or browser's IANA time zone (offline: it is the device's own setting), or null
 * where it cannot be read. The same call on Hermes (iOS and Android) and in browsers.
 */
export function deviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/**
 * Where a map opens: the club's ground (its property line, else its areas and stands), else
 * you (you first with `first: 'you'`), else where the phone last was, else the area downloaded
 * last, else the region of the phone's time zone. Never the whole country.
 */
export function mapOpening({
  ground,
  you,
  lastKnown,
  savedMaps,
  timeZone,
  first = 'ground',
}: MapOpeningInput): MapOpening {
  if (you && first === 'you') return { kind: 'you', center: you };
  if (ground) return { kind: 'ground', bounds: ground };
  if (you) return { kind: 'you', center: you };
  if (lastKnown) return { kind: 'lastKnown', ...near(lastKnown, LAST_KNOWN_TILE_ZOOM) };
  const saved = latestSavedMap(savedMaps);
  if (saved) return { kind: 'savedMap', bounds: saved };
  return { kind: 'region', ...regionalView(timeZone) };
}

/**
 * A stable key for an opening: a map moves to a new opening only when this changes (a better
 * place arriving), never on every render. Null for the regional default: it is where a map's own
 * view starts (its first camera), so there is nothing to move to.
 */
export function mapOpeningKey(opening: MapOpening): string | null {
  switch (opening.kind) {
    case 'ground':
    case 'savedMap':
      return `${opening.kind}:${opening.bounds.join(',')}`;
    case 'you':
      return 'you';
    case 'lastKnown':
      return `lastKnown:${opening.center.lat},${opening.center.lon}`;
    case 'region':
      return null;
  }
}

/**
 * A club map that only has its regional default (no ground, no fix, no last place, no saved area)
 * asks the admin to find their land (FIND_YOUR_LAND: search, or use my location) over it (UAT
 * 2026-12-05). The app's club map editor and the web admin's club map both ask it.
 */
export const asksToFindLand = (opening: MapOpening): boolean => opening.kind === 'region';

/**
 * Rounds a fix to about a kilometre before it is kept as the phone's last place: enough to open
 * a map near you, never a precise position (docs/SPEC.md: last-known positions only, no history).
 */
export const LAST_KNOWN_DECIMALS = 2;
export function roundLastKnown(at: Place): Place {
  const f = 10 ** LAST_KNOWN_DECIMALS;
  return { lat: Math.round(at.lat * f) / f, lon: Math.round(at.lon * f) / f };
}
