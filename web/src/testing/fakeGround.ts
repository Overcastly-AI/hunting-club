// MapLibre's stand-in for jsdom, which has no WebGL (the setup file swaps src/map/maplibre.ts
// for it): each ground keeps the style and camera it was last given, and draws each of the
// style's layers as an empty element naming its id and source, so a test can read what the
// map would paint and where it looks. A tilt lands at once (its duration kept for the test),
// and markers are placed in the container (each naming where it is), so what they hold renders.
import type { MapStyle } from '@huntclub/shared';
import { waitFor } from '@testing-library/react';
import type { GroundCamera, MountGround } from '../map/engine';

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
}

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

export const mountGround: MountGround = (container, style, camera) => {
  const listeners: ((camera: GroundCamera) => void)[] = [];
  const ground: FakeGround = {
    container,
    style,
    camera,
    removed: false,
    pitch: 0,
    tiltMs: null,
    moveEnd(next) {
      ground.camera = next;
      for (const listener of listeners) listener(next);
    },
  };
  grounds.push(ground);
  const markers = new Set<HTMLElement>();
  const draw = () => {
    container.setAttribute('data-style', ground.style.name);
    container.setAttribute('data-pitch', String(ground.pitch));
    container.replaceChildren(
      ...ground.style.layers.map((layer) => {
        const element = document.createElement('i');
        element.setAttribute('data-layer', layer.id);
        if (layer.source) element.setAttribute('data-source', layer.source);
        return element;
      }),
      ...markers,
    );
  };
  draw();
  return {
    setStyle(next) {
      ground.style = next;
      draw();
    },
    jumpTo(next) {
      ground.camera = next;
    },
    easeTo(next) {
      ground.camera = next;
    },
    tilt(pitch, durationMs) {
      ground.pitch = pitch;
      ground.tiltMs = durationMs;
      draw();
      return Promise.resolve();
    },
    onMoveEnd(listener) {
      listeners.push(listener);
    },
    // A plain stand-in: 100,000 px a degree about the middle of a 960 x 640 map.
    project([lon, lat]) {
      const [x, y] = ground.camera.center;
      return [480 + (lon - x) * 1e5, 320 - (lat - y) * 1e5];
    },
    addMarker(element, at) {
      element.setAttribute('data-marker-at', at.join(','));
      markers.add(element);
      container.append(element);
      return {
        remove() {
          markers.delete(element);
          element.remove();
        },
      };
    },
    resize() {},
    remove() {
      ground.removed = true;
      container.replaceChildren();
    },
  };
};
