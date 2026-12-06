// The one engine the web draws its maps with: MapLibre GL JS (maplibre.ts), loaded on first use in
// a chunk of its own, drawing the shared style catalog (@huntclub/shared mapStyle) the app draws
// too, with the club's areas and property line as layers of the style (clubLayers.ts) and its
// stands and names as markers pinned to their places, flat and tilted alike. Flat, the map's own
// handlers are off: ClubMap takes the gestures on the ground and moves it with `jumpTo`, so the
// editors drawn over it (their corners and handles) never drift from the picture. Tilted to 3D
// (`tilt`), MapLibre takes the gestures itself. Tests swap maplibre.ts for a fake
// (src/testing/fakeGround.ts) as jsdom has no WebGL.
import type { MapStyle } from '@huntclub/shared';

/** Where the ground is looked at: [lon, lat] and MapLibre's (512 px based) zoom. */
export interface GroundCamera {
  center: [number, number];
  zoom: number;
}

/** A ground drawn into its container. */
export interface GroundMap {
  /** Draws another style (a changed layer, theme or pack), keeping what both share. */
  setStyle(style: MapStyle): void;
  jumpTo(camera: GroundCamera): void;
  /** Eases to a camera over `durationMs` (tilted: the buttons, Fit property, a place found). */
  easeTo(camera: GroundCamera, durationMs: number): void;
  /**
   * Tilts to `pitch` degrees over `durationMs`: above 0 the map takes its own gestures (drag,
   * wheel, pinch, rotate, the keys); at 0 it turns back to north up, then gives them back.
   * Resolves once it is there.
   */
  tilt(pitch: number, durationMs: number): Promise<void>;
  /** Called with the camera each time the map comes to rest after a move of its own. */
  onMoveEnd(listener: (camera: GroundCamera) => void): void;
  /** Where a place ([lon, lat]) is on the map now, in px (on the terrain when tilted). */
  project(at: [number, number]): [number, number];
  /**
   * Pins an element to a place on the ground (on the terrain when tilted): `moveTo` moves it to
   * another place, `remove` lifts it.
   */
  addMarker(element: HTMLElement, at: [number, number]): GroundMarker;
  /** The container changed size. */
  resize(): void;
  remove(): void;
}

/** An element pinned to a place on the ground (`addMarker`). */
export interface GroundMarker {
  moveTo(at: [number, number]): void;
  remove(): void;
}

export type MountGround = (
  container: HTMLElement,
  style: MapStyle,
  camera: GroundCamera,
) => GroundMap;

let engine: Promise<MountGround> | null = null;
let loaded: MountGround | null = null;

/** MapLibre, loaded once for the page (its worker and stylesheet are our own files). */
export function loadGround(): Promise<MountGround> {
  engine ??= import('./maplibre').then((m) => (loaded = m.mountGround));
  return engine;
}

/** MapLibre once it has loaded (a map opened after that draws at once), else null. */
export const loadedGround = (): MountGround | null => loaded;
