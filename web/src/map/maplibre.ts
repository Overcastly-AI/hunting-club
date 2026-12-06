// MapLibre GL JS, the only module that imports it (engine.ts loads it on first use). Its
// stylesheet is bundled (style-src 'self'), its worker is our own file (worker-src 'self'), and
// the club's map packs are read through our pmtiles protocol (packProtocol.ts). Tiles, glyphs
// and the vector TileJSON come straight from the catalog's hosts (MAP_TILE_ORIGINS, which the
// CSP's connect-src and img-src allow).
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import {
  addProtocol,
  Map as MapLibreMap,
  setWorkerUrl,
  type StyleSpecification,
} from 'maplibre-gl';
import { MAP_MAX_ZOOM } from '@huntclub/shared';
import type { MountGround } from './engine';
import { PACK_PROTOCOL, packProtocol } from './packProtocol';

setWorkerUrl(workerUrl);
addProtocol(PACK_PROTOCOL, packProtocol());

/** The shared style as MapLibre's own type (it is plain style-spec JSON). */
const spec = (style: unknown) => style as StyleSpecification;

export const mountGround: MountGround = (container, style, camera) => {
  const map = new MapLibreMap({
    container,
    style: spec(style),
    center: camera.center,
    zoom: camera.zoom,
    // The SVG over it takes every gesture and moves it (ClubMap); the footer carries the credit.
    interactive: false,
    attributionControl: false,
    // Below the plan's own deepest zoom, MapLibre over-zooms the deepest tiles.
    maxZoom: MAP_MAX_ZOOM,
  });
  // Every tile of the view loaded (MAP_SLOTS.basemap's `data-idle`), for the browser checks.
  map.on('idle', () => {
    container.dataset.idle = '';
  });
  return {
    setStyle: (next) => {
      delete container.dataset.idle;
      map.setStyle(spec(next));
    },
    jumpTo: (next) => map.jumpTo(next),
    resize: () => map.resize(),
    remove: () => map.remove(),
  };
};
