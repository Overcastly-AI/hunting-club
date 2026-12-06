// The one engine the web draws the map's ground with: MapLibre GL JS (maplibre.ts), loaded on
// first use in a chunk of its own, drawing the shared style catalog (@huntclub/shared mapStyle)
// the app draws too. It draws only the ground: the club's areas, property line, stands, names
// and every gesture stay on the SVG over it (ClubMap), which moves it with `jumpTo`, so the map's
// own handlers are off and the plan and the picture never drift apart. Tests swap maplibre.ts for
// a fake (src/testing/fakeGround.ts) as jsdom has no WebGL.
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
  /** The container changed size. */
  resize(): void;
  remove(): void;
}

export type MountGround = (
  container: HTMLElement,
  style: MapStyle,
  camera: GroundCamera,
) => GroundMap;

let engine: Promise<MountGround> | null = null;

/** MapLibre, loaded once for the page (its worker and stylesheet are our own files). */
export function loadGround(): Promise<MountGround> {
  engine ??= import('./maplibre').then((m) => m.mountGround);
  return engine;
}
