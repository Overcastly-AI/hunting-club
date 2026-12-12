import { TILE_ZOOM_OFFSET, TILT, type MapStyle } from '@huntclub/shared';
import { useLatest } from '@huntclub/shared/useLatest';
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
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

interface GroundProps {
  /** The style, a new one only when it changed (ClubMap makes it with useMemo). */
  style: MapStyle;
  view: View;
  threeD: ThreeD;
  motionMs: number;
  onMoved: (view: View) => void;
  onLanded: () => void;
  /** The map once it is up (null once it is gone), for what rides on it (ClubMarkers). */
  onMap: (map: GroundMap | null) => void;
}

/** The ground's handles: its box, the map in it, the style it was last given, the latest props. */
interface GroundRefs {
  box: RefObject<HTMLDivElement | null>;
  map: RefObject<GroundMap | null>;
  drawn: RefObject<MapStyle | null>;
  latest: RefObject<GroundProps>;
}

/** Mounts MapLibre in the box once it has loaded, and removes it when the ground goes. */
function useGroundMount({ box, map, drawn, latest }: GroundRefs) {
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
      // eslint-disable-next-line react-hooks/exhaustive-deps -- `latest` holds props, not a node: the latest onMap hears the map is gone
      latest.current.onMap(null);
    };
  }, [box, map, drawn, latest]);
}

/** Tilts the map when 3D turns on; landing, eases it flat and says so once it has landed. */
function useGroundTilt(threeD: ThreeD, { map, latest }: GroundRefs) {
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
  }, [threeD, map, latest]);
}

/**
 * MapLibre's picture of the ground (engine.ts, loaded on first use; at once once it has loaded).
 * Flat, it moves with the view and every gesture is the ground's around it (ClubMap). Tilted
 * (`threeD`), it tilts over `motionMs`, takes the gestures itself and tells the view where it
 * came to rest (`onMoved`), and eases to a view asked for; back flat, it says so once it has
 * landed (`onLanded`). Until MapLibre has loaded (and where it cannot), the map's plain ground
 * shows.
 */
export function Ground(props: GroundProps) {
  const refs: GroundRefs = {
    box: useRef<HTMLDivElement>(null),
    map: useRef<GroundMap | null>(null),
    drawn: useRef<MapStyle | null>(null),
    latest: useLatest(props),
  };
  const { map, drawn, latest } = refs;
  useGroundMount(refs);
  useEffect(() => {
    if (!map.current || drawn.current === props.style) return;
    drawn.current = props.style;
    map.current.setStyle(props.style);
  }, [map, drawn, props.style]);
  const { threeD } = props;
  useGroundTilt(threeD, refs);
  const { lon, lat, zoom } = props.view;
  useLayoutEffect(() => {
    const { view, threeD: now, motionMs } = latest.current;
    if (now === 'off') map.current?.jumpTo(groundCamera(view));
    else map.current?.easeTo(groundCamera(view), motionMs && TILT.moveMs);
  }, [map, latest, lon, lat, zoom]);
  return (
    <div
      ref={refs.box}
      data-slot={MAP_SLOTS.basemap}
      data-tilted={threeD === 'off' ? undefined : threeD}
      className="absolute inset-0"
    />
  );
}
