// MapLibre's stand-in for jsdom, which has no WebGL (the setup file swaps src/map/maplibre.ts
// for it): each ground keeps the style and camera it was last given, and draws each of the
// style's layers as an empty element naming its id and source, so a test can read what the
// map would paint and where it looks.
import type { MapStyle } from '@huntclub/shared';
import { waitFor } from '@testing-library/react';
import type { GroundCamera, MountGround } from '../map/engine';

export interface FakeGround {
  container: HTMLElement;
  style: MapStyle;
  camera: GroundCamera;
  removed: boolean;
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
  const ground: FakeGround = { container, style, camera, removed: false };
  grounds.push(ground);
  const draw = () => {
    container.setAttribute('data-style', ground.style.name);
    container.replaceChildren(
      ...ground.style.layers.map((layer) => {
        const element = document.createElement('i');
        element.setAttribute('data-layer', layer.id);
        if (layer.source) element.setAttribute('data-source', layer.source);
        return element;
      }),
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
    resize() {},
    remove() {
      ground.removed = true;
      container.replaceChildren();
    },
  };
};
