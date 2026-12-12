import { TILE_ZOOM_OFFSET, TILT, type MapStyle } from '@huntclub/shared';
import { useEffect, useLayoutEffect, useRef } from 'react';
import {
  loadedGround,
  loadGround,
  type GroundCamera,
  type GroundMap,
  type MountGround,
} from './engine';
import { type View } from './plan';
import { MAP_SLOTS } from './slots';

/** MapLibre's zoom is a level under the plan's tile zoom (512 px tiles, not 256). */
const groundCamera = (view: View): GroundCamera => ({
  center: [view.lon, view.lat],
  zoom: view.zoom - TILE_ZOOM_OFFSET,
});

/** The plan's view of where MapLibre looks (a tilted map moved by its own gestures). */
const planView = (camera: GroundCamera): View => ({
  lon: camera.center[0],
  lat: camera.center[1],
  zoom: camera.zoom + TILE_ZOOM_OFFSET,
});

/** 3D: flat, tilted, or easing back to flat (MapLibre still drawing the club until it lands). */
export type ThreeD = 'off' | 'on' | 'landing';

/**
 * MapLibre's picture of the ground (engine.ts, loaded on first use; at once once it has loaded).
 * Flat, it moves with the view and every gesture is the ground's around it (ClubMap). Tilted
 * (`threeD`), it tilts over `motionMs`, takes the gestures itself and tells the view where it
 * came to rest (`onMoved`), and eases to a view asked for; back flat, it says so once it has
 * landed (`onLanded`). Until MapLibre has loaded (and where it cannot), the map's plain ground
 * shows.
 */
export function Ground(props: {
  /** The style, a new one only when it changed (ClubMap makes it with useMemo). */
  style: MapStyle;
  view: View;
  threeD: ThreeD;
  motionMs: number;
  onMoved: (view: View) => void;
  onLanded: () => void;
  /** The map once it is up (null once it is gone), for what rides on it (ClubMarkers). */
  onMap: (map: GroundMap | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<GroundMap | null>(null);
  // The style the map was last given.
  const drawn = useRef<MapStyle | null>(null);
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    let live = true;
    const up = (mount: MountGround) => {
      if (!live || !box.current) return;
      const { style, view } = latest.current;
      const ground = mount(box.current, style, groundCamera(view));
      drawn.current = style;
      ground.onMoveEnd((camera) => {
        if (latest.current.threeD === 'on') latest.current.onMoved(planView(camera));
      });
      map.current = ground;
      latest.current.onMap(ground);
    };
    const ready = loadedGround();
    if (ready) up(ready);
    else loadGround().then(up, () => undefined);
    return () => {
      live = false;
      map.current?.remove();
      map.current = null;
      drawn.current = null;
      latest.current.onMap(null);
    };
  }, []);
  useEffect(() => {
    if (!map.current || drawn.current === props.style) return;
    drawn.current = props.style;
    map.current.setStyle(props.style);
  }, [props.style]);
  const { threeD } = props;
  useEffect(() => {
    const { motionMs, onLanded } = latest.current;
    if (threeD === 'on') void map.current?.tilt(TILT.pitch, motionMs);
    if (threeD !== 'landing') return;
    if (!map.current) return onLanded();
    let live = true;
    void map.current.tilt(0, motionMs).then(() => {
      if (live) latest.current.onLanded();
    });
    return () => {
      live = false;
    };
  }, [threeD]);
  const { lon, lat, zoom } = props.view;
  useLayoutEffect(() => {
    const { view, threeD: now, motionMs } = latest.current;
    if (now === 'off') map.current?.jumpTo(groundCamera(view));
    else map.current?.easeTo(groundCamera(view), motionMs && TILT.moveMs);
  }, [lon, lat, zoom]);
  return (
    <div
      ref={box}
      data-slot={MAP_SLOTS.basemap}
      data-tilted={threeD === 'off' ? undefined : threeD}
      className="absolute inset-0"
    />
  );
}
