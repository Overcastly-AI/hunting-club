import { mapChrome } from '@huntclub/design';
import { type GroundMap } from './engine';
import { MAP_SLOTS } from './slots';
import { type LocationFix } from './useLocate';
import { GroundMarker } from './GroundMarker';

export const { you: YOU_DOT } = mapChrome.markers;

/**
 * Where Find me found you (UI review 2026-12-08: the map moved but showed no one there): the
 * orange dot in its `ring` (the map style's `MapPicture.youRing`, white in the field themes, so
 * it reads apart from orange contours: UI review 2026-12-09), as the app draws you, inside a ring
 * as wide as the fix may be off, drawn to the map's scale (never inside the dot's halo) with a
 * 1 px edge. Tokens only; a picture for the eye (Find me's button is what a screen reader reaches).
 */
export function YouDot(props: {
  map: GroundMap;
  fix: LocationFix;
  metresPerPx: number;
  ring: string;
}) {
  const { dot, border, halo, accuracy } = YOU_DOT;
  const ring = Math.max(dot / 2 + halo, (props.fix.accuracy || 0) / props.metresPerPx);
  return (
    <GroundMarker map={props.map} at={[props.fix.lon, props.fix.lat]} hidden>
      <g data-slot={MAP_SLOTS.you} data-accuracy={Math.round(props.fix.accuracy)}>
        <circle
          data-slot={MAP_SLOTS.youAccuracyCasing}
          r={ring.toFixed(1)}
          fill="none"
          stroke={props.ring}
          strokeWidth={accuracy.casing}
        />
        <circle
          data-slot={MAP_SLOTS.youAccuracy}
          r={ring.toFixed(1)}
          className="fill-primary stroke-primary"
          fillOpacity={accuracy.fill}
          strokeOpacity={accuracy.edge}
          strokeWidth={accuracy.width}
        />
        <circle
          data-slot={MAP_SLOTS.youDot}
          r={dot / 2}
          className="fill-primary"
          stroke={props.ring}
          strokeWidth={border}
        />
      </g>
    </GroundMarker>
  );
}
