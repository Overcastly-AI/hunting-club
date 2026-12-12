import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { type GroundMap, type GroundMarker as GroundMarkerHandle } from './engine';
import { MAP_SLOTS } from './slots';

/**
 * Something drawn at a place on the map: an SVG whose (0, 0) MapLibre keeps at `at` ([lon, lat])
 * as the map moves (on the terrain when tilted). It lets every tap through but on its targets;
 * `hidden` (no targets in it): a part of the picture, out of the screen reader's way.
 */
export function GroundMarker(props: {
  map: GroundMap;
  at: [number, number];
  hidden?: boolean;
  children: ReactNode;
}) {
  const [element] = useState(() => {
    const div = document.createElement('div');
    div.dataset.slot = MAP_SLOTS.groundMarker;
    div.className = 'size-0';
    return div;
  });
  const [lon, lat] = props.at;
  const marker = useRef<GroundMarkerHandle | null>(null);
  useEffect(() => {
    const pinned = props.map.addMarker(element, [lon, lat]);
    marker.current = pinned;
    return () => {
      pinned.remove();
      marker.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- adds the marker once per map; the next effect moves it, so a move never re-adds it
  }, [props.map, element]);
  useEffect(() => marker.current?.moveTo([lon, lat]), [lon, lat]);
  return createPortal(
    <svg
      className="pointer-events-none absolute top-0 left-0 block overflow-visible"
      width={1}
      height={1}
      aria-hidden={props.hidden || undefined}
    >
      {props.children}
    </svg>,
    element,
  );
}
