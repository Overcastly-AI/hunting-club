// MapLibre GL JS, the only module that imports it (engine.ts loads it on first use). Its
// stylesheet is bundled (style-src 'self'), its worker is our own file (worker-src 'self'), and
// the club's map packs and the contours are read through our pmtiles protocol (packProtocol.ts).
// Tiles, glyphs, the vector TileJSON and the contours come from our tile host
// (MAP_TILE_ORIGINS, which the CSP's connect-src and img-src allow).
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import {
  addProtocol,
  Map as MapLibreMap,
  Marker,
  setWorkerUrl,
  type StyleSpecification,
} from 'maplibre-gl';
import { isClubPackSource, MAP_MAX_ZOOM, TILT, type MapStyle } from '@huntclub/shared';
import type { GroundCamera, MountGround } from './engine';
import { PACK_PROTOCOL, packProtocol } from './packProtocol';

setWorkerUrl(workerUrl);
addProtocol(PACK_PROTOCOL, packProtocol());

/** The shared style as MapLibre's own type (it is plain style-spec JSON). */
const spec = (style: unknown) => style as StyleSpecification;

/**
 * MapLibre's own element, filling the ground's box: its stylesheet makes the map's container
 * `position: relative` (over the box's own `absolute`, collapsing it to no height), and it adds
 * classes React would wipe when the box's own change.
 */
function createMap(container: HTMLElement, style: MapStyle, camera: GroundCamera) {
  const element = document.createElement('div');
  element.className = 'size-full';
  container.append(element);
  const map = new MapLibreMap({
    container: element,
    style: spec(style),
    center: camera.center,
    zoom: camera.zoom,
    // Flat, ClubMap takes every gesture and moves it (`jumpTo`); the footer carries the credit.
    interactive: false,
    attributionControl: false,
    // Below the plan's own deepest zoom, MapLibre over-zooms the deepest tiles.
    maxZoom: MAP_MAX_ZOOM,
    // The tilt's pitch is past MapLibre's own limit of 60, where its fog starts (TILT).
    maxPitch: TILT.maxPitch,
  });
  // A club pack's tiles fail while its archive cannot be read: the protocol reports that
  // (onPackUnreadable) and the map says so and draws without the pack, so it is not logged
  // again here. Any other error is logged, as MapLibre logs it with no listener.
  map.on('error', (event: { error: unknown; sourceId?: string }) => {
    // eslint-disable-next-line no-console -- MapLibre's own log, kept; web has no error reporter
    if (!event.sourceId || !isClubPackSource(event.sourceId)) console.error(event.error);
  });
  // Every tile of the view loaded (MAP_SLOTS.basemap's `data-idle`), for the browser checks.
  map.on('idle', () => {
    container.dataset.idle = '';
  });
  return { element, map };
}

/** Turns on or off the gestures a tilted map takes itself (the flat map's are ClubMap's). */
function gestureSwitch(map: MapLibreMap) {
  const handlers = [
    map.dragPan,
    map.scrollZoom,
    map.dragRotate,
    map.keyboard,
    map.doubleClickZoom,
    map.touchZoomRotate,
    map.touchPitch,
  ];
  return (on: boolean) => {
    for (const handler of handlers) {
      if (on) handler.enable();
      else handler.disable();
    }
    // Made without its own handlers, the canvas is out of the tab order and has no grab cursor;
    // flat, the ground around it is the map screen readers and the keys reach (ClubMap).
    const canvas = map.getCanvas();
    canvas.tabIndex = on ? 0 : -1;
    if (on) canvas.removeAttribute('aria-hidden');
    else canvas.setAttribute('aria-hidden', 'true');
    map.getCanvasContainer().classList.toggle('maplibregl-interactive', on);
  };
}

/** Whether the map already looks at `camera` (easing there again would only jiggle it). */
function looksAt(map: MapLibreMap, camera: GroundCamera) {
  const c = map.getCenter();
  return (
    Math.abs(c.lng - camera.center[0]) < 1e-7 &&
    Math.abs(c.lat - camera.center[1]) < 1e-7 &&
    Math.abs(map.getZoom() - camera.zoom) < 1e-4
  );
}

export const mountGround: MountGround = (container, style, camera) => {
  const { element, map } = createMap(container, style, camera);
  const takeGestures = gestureSwitch(map);
  takeGestures(false);
  return {
    setStyle: (next) => {
      delete container.dataset.idle;
      map.setStyle(spec(next));
    },
    jumpTo: (next) => map.jumpTo(next),
    easeTo: (next, durationMs) => {
      if (!looksAt(map, next)) map.easeTo({ ...next, duration: durationMs });
    },
    tilt: (pitch, durationMs) =>
      new Promise((done) => {
        if (pitch > 0) takeGestures(true);
        map.once('moveend', () => {
          if (pitch === 0) takeGestures(false);
          done();
        });
        map.easeTo({ pitch, ...(pitch === 0 ? { bearing: 0 } : {}), duration: durationMs });
      }),
    onMoveEnd: (listener) => {
      map.on('moveend', () => {
        const { lng, lat } = map.getCenter();
        listener({ center: [lng, lat], zoom: map.getZoom() });
      });
    },
    project: (lngLat) => {
      const { x, y } = map.project(lngLat);
      return [x, y];
    },
    addMarker: (element, lngLat) => {
      const marker = new Marker({ element, anchor: 'center' }).setLngLat(lngLat).addTo(map);
      return {
        moveTo: (at) => void marker.setLngLat(at),
        remove: () => void marker.remove(),
      };
    },
    resize: () => map.resize(),
    remove: () => {
      map.remove();
      element.remove();
    },
  };
};
