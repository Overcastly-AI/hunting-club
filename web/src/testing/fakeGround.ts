// MapLibre's stand-in for jsdom, which has no WebGL (the setup file swaps src/map/maplibre.ts
// for it): each ground keeps the style and camera it was last given, and draws each of the
// style's layers as an empty element naming its id and source, so a test can read what the
// map would paint and where it looks. A tilt lands at once (its duration kept for the test).
// Markers are placed in the container (each naming where it is) and moved to where that place is
// on the map, as MapLibre moves them (a CSS translate), so what they hold renders where it shows.
import { TILE_ZOOM_OFFSET, type MapStyle } from '@huntclub/shared';
import { waitFor } from '@testing-library/react';
import { CLUB_LAYER_IDS } from '../map/clubLayers';
import type { GroundCamera, MountGround } from '../map/engine';
import { viewProjection } from '../map/plan';

/** The fallback size every map has in tests (jsdom lays nothing out). */
export const MAP_W = 960;
export const MAP_H = 640;

export interface FakeGround {
  container: HTMLElement;
  style: MapStyle;
  camera: GroundCamera;
  removed: boolean;
  /** The pitch it was last tilted to, and how long that tilt was asked to take, ms. */
  pitch: number;
  tiltMs: number | null;
  /** Ends a move of the map's own (a drag) at `camera`, as MapLibre's moveend does. */
  moveEnd(camera: GroundCamera): void;
  /** Where a place ([lon, lat]) is drawn on the map now, px (flat: the plan's projection). */
  project(at: [number, number]): [number, number];
}

/** Whether a source is the club's own drawing (clubLayers.ts), not the style's. */
export const isClubSource = (id: string) =>
  Object.values(CLUB_LAYER_IDS).some((club) => id === club || id === `${club}-dashes`);

/** Whether a layer draws the club's own drawing (clubLayers.ts), not the style's. */
export const isClubLayer = (layer: { source?: string }) =>
  layer.source !== undefined && isClubSource(layer.source);

/** The ids of a style's own layers (under the club's), bottom first. */
export const styleLayerIds = (style: MapStyle) =>
  style.layers.filter((layer) => !isClubLayer(layer)).map((layer) => layer.id);

/** Every ground mounted since the last `resetGrounds`, oldest first. */
export const grounds: FakeGround[] = [];

export const resetGrounds = () => {
  grounds.length = 0;
};

/** The newest ground still on the page. */
export const liveGround = (): FakeGround | undefined => grounds.filter((g) => !g.removed).at(-1);

/** The ground once MapLibre has loaded (it loads on first use, as the real one does). */
export async function groundLoaded(): Promise<FakeGround> {
  await waitFor(() => expect(liveGround()).toBeDefined());
  return liveGround()!;
}

/** The tile templates of a style's sources, by source id. */
export const styleTiles = (style: MapStyle): Record<string, string[]> =>
  Object.fromEntries(
    Object.entries(style.sources).map(([id, s]) => [
      id,
      [...((s.tiles as string[] | undefined) ?? []), ...(typeof s.url === 'string' ? [s.url] : [])],
    ]),
  );

/**
 * Flat, where a place is on the map: the plan's own projection at the camera, on the map's box as
 * a test lays it out (else the 960 by 640 every map falls back to).
 */
function projectOn(container: HTMLElement, camera: GroundCamera, [lon, lat]: [number, number]) {
  const box = container.getBoundingClientRect();
  return viewProjection(
    { lon: camera.center[0], lat: camera.center[1], zoom: camera.zoom + TILE_ZOOM_OFFSET },
    box.width || MAP_W,
    box.height || MAP_H,
  ).project(lon, lat);
}

/**
 * The ground's markers, each at its place ([lon, lat]): placed where `project` says that place is
 * now (a CSS translate, as MapLibre moves them), and placed again whenever the map moves.
 */
function fakeMarkers(container: HTMLElement, project: (at: [number, number]) => [number, number]) {
  const markers = new Map<HTMLElement, [number, number]>();
  const place = (element: HTMLElement, at: [number, number]) => {
    markers.set(element, at);
    const [x, y] = project(at);
    element.setAttribute('data-marker-at', at.join(','));
    element.style.transform = `translate(${x}px, ${y}px)`;
  };
  return {
    elements: () => markers.keys(),
    moved: () => {
      for (const [element, at] of markers) place(element, at);
    },
    add: (element: HTMLElement, at: [number, number]) => {
      place(element, at);
      container.append(element);
      return {
        moveTo: (next: [number, number]) => place(element, next),
        remove() {
          markers.delete(element);
          element.remove();
        },
      };
    },
  };
}

/** Draws the ground's style as one empty element per layer (its id and source), then its markers. */
function drawGround(ground: FakeGround, markers: Iterable<HTMLElement>) {
  ground.container.setAttribute('data-style', ground.style.name);
  ground.container.setAttribute('data-pitch', String(ground.pitch));
  ground.container.replaceChildren(
    ...ground.style.layers.map((layer) => {
      const element = document.createElement('i');
      element.setAttribute('data-layer', layer.id);
      if (layer.source) element.setAttribute('data-source', layer.source);
      return element;
    }),
    ...markers,
  );
}

export const mountGround: MountGround = (container, style, camera) => {
  const listeners: ((camera: GroundCamera) => void)[] = [];
  const project = (at: [number, number]) => projectOn(container, ground.camera, at);
  const markers = fakeMarkers(container, project);
  const ground: FakeGround = {
    project,
    container,
    style,
    camera,
    removed: false,
    pitch: 0,
    tiltMs: null,
    moveEnd(next) {
      ground.camera = next;
      markers.moved();
      for (const listener of listeners) listener(next);
    },
  };
  grounds.push(ground);
  const draw = () => drawGround(ground, markers.elements());
  const look = (next: GroundCamera) => {
    ground.camera = next;
    markers.moved();
  };
  draw();
  return {
    setStyle(next) {
      ground.style = next;
      draw();
    },
    jumpTo: look,
    easeTo: look,
    tilt(pitch, durationMs) {
      ground.pitch = pitch;
      ground.tiltMs = durationMs;
      draw();
      return Promise.resolve();
    },
    onMoveEnd(listener) {
      listeners.push(listener);
    },
    project,
    addMarker: markers.add,
    resize() {},
    remove() {
      ground.removed = true;
      container.replaceChildren();
    },
  };
};
