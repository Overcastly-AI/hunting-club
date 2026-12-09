// The club plan's maths: a Web Mercator view of the ground (where it is centred and how far
// in), fitting the club's own geometry (property line, zones, stands) into a box of pixels,
// panning and zooming, and the scale bar. Mercator is what the USGS tiles are drawn in, so
// the plan lies exactly on them. Pure, so it is tested without a browser.
import {
  EARTH_CIRCUMFERENCE_METRES,
  mercatorLonLat,
  mercatorXY,
  clubGroundBounds,
  deviceTimeZone,
  FIND_ME_ZOOM,
  regionalView,
  pointsBounds,
  polygonRings,
  TILE_ZOOM_OFFSET,
  USGS_MAX_TILE_ZOOM,
  USGS_TILE_SIZE,
  type Bounds,
  type Ring,
} from '@huntclub/shared';

const FEET_PER_METRE = 3.28084;
const FEET_PER_MILE = 5280;

/** What the plan draws: the property lines, zones and stands, in [lon, lat]. */
export interface PlanGeometry {
  /** The club's property lines (every property's, or the one selected). */
  lines?: readonly { coordinates: unknown }[] | undefined;
  zones: readonly { boundary: { coordinates: unknown } }[];
  stands: readonly { lat: number; lon: number }[];
}

/** Space kept clear on each side, in px: plates float there over the map. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * Where the map looks: the ground at the middle of the box, and how far in, as a tile zoom
 * (fractional; at zoom z the world is 256 * 2^z px across, so one USGS tile is 256 px at a whole z).
 */
export interface View {
  lon: number;
  lat: number;
  zoom: number;
}

/**
 * Levels the map goes past the basemap's deepest cached tiles (USGS_MAX_TILE_ZOOM), drawing
 * them larger: enough to set a corner on a fence line, before the picture is only blur.
 */
const MAX_OVERZOOM = 3;

/**
 * How far out and in the map goes (every zoom, from the buttons, keys, wheel, pinch or double
 * tap, is clamped here): a few states across, down to a few levels past the basemap's deepest.
 */
export const VIEW_ZOOM = { min: 3, max: USGS_MAX_TILE_ZOOM + MAX_OVERZOOM } as const;

/**
 * Where a club with nothing drawn yet starts: the shared mapOpening's regional default for the
 * browser's time zone (a few states across, never the whole country), where Find your land asks.
 */
export const DEFAULT_VIEW: View = (() => {
  const { center, tileZoom } = regionalView(deviceTimeZone());
  return { lon: center.lon, lat: center.lat, zoom: tileZoom };
})();

/**
 * How far in Find me and "Use my location" go, in the plan's tile zoom: the shared Find me zoom
 * (MapLibre's, as the app's), so both fly to the same view.
 */
export const LOCATION_ZOOM = FIND_ME_ZOOM + TILE_ZOOM_OFFSET;

export interface Projection {
  /** [x, y] in px from the box's top left. */
  project: (lon: number, lat: number) => [number, number];
  /** The [lon, lat] under a point in px (the inverse of project). */
  unproject: (x: number, y: number) => [number, number];
  /** Metres on the ground per px, at the middle of the view. */
  metresPerPx: number;
  view: View;
}

/** Every point the plan draws, or none (a club with no property, zones or stands yet). */
export function planBounds(geometry: PlanGeometry): Bounds | null {
  return pointsBounds([
    ...(geometry.lines ?? []).flatMap((line) => polygonRings(line).flat()),
    ...geometry.zones.flatMap((a) => polygonRings(a.boundary).flat()),
    ...geometry.stands.map((s): [number, number] => [s.lon, s.lat]),
  ]);
}

/**
 * The club's ground a club map opens on and Fit property frames (the shared `clubGroundBounds`):
 * its property lines, else its zones and stands.
 */
export const groundBounds = (geometry: PlanGeometry): Bounds | null =>
  clubGroundBounds({
    lines: geometry.lines ?? [],
    zones: geometry.zones.map((a) => a.boundary),
    points: geometry.stands.map((s) => [s.lon, s.lat] as const),
  });

/** The middle of a box: where sunrise and sunset are worked out for the club. */
export const boundsCentre = ([west, south, east, north]: Bounds) => ({
  lat: (south + north) / 2,
  lon: (west + east) / 2,
});

/**
 * A lone stand (or stands on one spot) has no extent: show this much ground around it, in metres.
 * Anything with an extent (a zone, the property, stands apart) fits itself, down to VIEW_ZOOM.max,
 * so a 2 acre zone's corners spread over the open map.
 */
const MIN_SPAN_METRES = 400;

const worldPx = (zoom: number) => USGS_TILE_SIZE * 2 ** zoom;
const metresPerWorld = (lat: number) =>
  EARTH_CIRCUMFERENCE_METRES * Math.cos((lat * Math.PI) / 180);
const clampZoom = (zoom: number) => Math.min(VIEW_ZOOM.max, Math.max(VIEW_ZOOM.min, zoom));

/** The view's projection onto a `width` by `height` box (north up, the view's middle in the middle). */
export function viewProjection(view: View, width: number, height: number): Projection {
  const scale = worldPx(view.zoom);
  const [cx, cy] = mercatorXY(view.lon, view.lat);
  return {
    view,
    metresPerPx: metresPerWorld(view.lat) / scale,
    project: (lon, lat) => {
      const [x, y] = mercatorXY(lon, lat);
      return [width / 2 + (x - cx) * scale, height / 2 + (y - cy) * scale];
    },
    unproject: (x, y) =>
      mercatorLonLat(cx + (x - width / 2) / scale, cy + (y - height / 2) / scale),
  };
}

/**
 * The view that fits `bounds` into a `width` by `height` box, centred in the space the insets
 * leave (never closer in than VIEW_ZOOM.max).
 */
export function fitView(bounds: Bounds, width: number, height: number, insets: Insets): View {
  const [west, south, east, north] = bounds;
  const [x0, y0] = mercatorXY(west, north);
  const [x1, y1] = mercatorXY(east, south);
  const point = x1 - x0 <= 0 && y1 - y0 <= 0;
  const minSpan = point ? MIN_SPAN_METRES / metresPerWorld(boundsCentre(bounds).lat) : 0;
  // (A line of stands has no height: its length alone sets the zoom.)
  const spanX = Math.max(x1 - x0, minSpan, Number.MIN_VALUE);
  const spanY = Math.max(y1 - y0, minSpan, Number.MIN_VALUE);
  const roomX = Math.max(1, width - insets.left - insets.right);
  const roomY = Math.max(1, height - insets.top - insets.bottom);
  const zoom = Math.min(
    VIEW_ZOOM.max,
    Math.log2(Math.min(roomX / spanX, roomY / spanY) / USGS_TILE_SIZE),
  );
  const scale = worldPx(zoom);
  // The bounds' middle sits at the room's middle; the view is the box's middle.
  const roomMidX = insets.left + roomX / 2;
  const roomMidY = insets.top + roomY / 2;
  const [lon, lat] = mercatorLonLat(
    (x0 + x1) / 2 + (width / 2 - roomMidX) / scale,
    (y0 + y1) / 2 + (height / 2 - roomMidY) / scale,
  );
  return { lon, lat, zoom };
}

/** Fits `bounds` into the box (fitView), as a projection. */
export function fitPlan(bounds: Bounds, width: number, height: number, insets: Insets): Projection {
  return viewProjection(fitView(bounds, width, height, insets), width, height);
}

/** The view moved so the ground slides `dx`, `dy` px (a drag right moves the ground right). */
export function panView(view: View, dx: number, dy: number): View {
  const scale = worldPx(view.zoom);
  const [x, y] = mercatorXY(view.lon, view.lat);
  const [lon, lat] = mercatorLonLat(
    Math.min(1, Math.max(0, x - dx / scale)),
    Math.min(1, Math.max(0, y - dy / scale)),
  );
  return { ...view, lon, lat };
}

/** The view zoomed by `delta` levels, keeping the ground under `at` (px; default the middle) still. */
export function zoomView(
  view: View,
  delta: number,
  width: number,
  height: number,
  at: [number, number] = [width / 2, height / 2],
): View {
  const zoom = clampZoom(view.zoom + delta);
  const before = viewProjection(view, width, height).unproject(...at);
  const after = viewProjection({ ...view, zoom }, width, height).project(...before);
  return panView({ ...view, zoom }, at[0] - after[0], at[1] - after[1]);
}

/** Two fingers on the map, in px. */
export type Pinch = readonly [[number, number], [number, number]];

const midpoint = ([a, b]: Pinch): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const spread = ([a, b]: Pinch) => Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]));

/**
 * The view a pinch has made of `start`: zoomed by how far the fingers spread from `from` to
 * `to` (twice as far apart is one level in), about the ground under the fingers' midpoint,
 * which then follows the midpoint as it moves (two fingers pan too). Clamped like any zoom.
 */
export function pinchView(
  start: View,
  width: number,
  height: number,
  from: Pinch,
  to: Pinch,
): View {
  const at = midpoint(from);
  const next = midpoint(to);
  const zoomed = zoomView(start, Math.log2(spread(to) / spread(from)), width, height, at);
  return panView(zoomed, next[0] - at[0], next[1] - at[1]);
}

/** An SVG path for rings of [lon, lat] points. */
export function ringsPath(rings: readonly Ring[], projection: Projection): string {
  return rings
    .map(
      (ring) =>
        ring
          .map(([lon, lat], i) => {
            const [x, y] = projection.project(lon, lat);
            return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
          })
          .join(' ') + ' Z',
    )
    .join(' ');
}

/** The box rings of [lon, lat] points take on the map, px: "left top right bottom" (none: null). */
export function ringsBox(rings: readonly Ring[], projection: Projection): string | null {
  const points = rings.flat().map(([lon, lat]) => projection.project(lon, lat));
  if (!points.length) return null;
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
    .map((n) => n.toFixed(1))
    .join(' ');
}

/** Scale bar lengths a hunter reads at a glance, in feet (US clubs). */
const SCALE_STEPS_FEET = [
  50,
  100,
  200,
  500,
  1000,
  2000,
  FEET_PER_MILE / 2,
  FEET_PER_MILE,
  2 * FEET_PER_MILE,
  5 * FEET_PER_MILE,
];

export interface ScaleBar {
  /** Length on screen, in px. */
  px: number;
  /** Length on the ground, in metres (the grid's spacing too). */
  metres: number;
  /** "500 ft", "½ mi", "1 mi". */
  label: string;
}

const feetLabel = (feet: number) => {
  if (feet < FEET_PER_MILE / 2) return `${feet.toLocaleString('en-US')} ft`;
  if (feet === FEET_PER_MILE / 2) return '½ mi';
  return `${feet / FEET_PER_MILE} mi`;
};

/** The longest round length that fits in `maxPx`. */
export function scaleBar(metresPerPx: number, maxPx: number): ScaleBar {
  const fits = (feet: number) => feet / FEET_PER_METRE / metresPerPx <= maxPx;
  const feet = [...SCALE_STEPS_FEET].reverse().find(fits) ?? SCALE_STEPS_FEET[0]!;
  const metres = feet / FEET_PER_METRE;
  return { px: metres / metresPerPx, metres, label: feetLabel(feet) };
}
