import { zoneOutline, mapChrome, mapPictures, type MapPicture } from '@huntclub/design';
import { MAP_SLOTS } from './slots';

/**
 * The property line's mark in SVG, from the tokens MapLibre draws the line with (the shared
 * `propertyLineLayers`): `map-line` solid over its whole dark `map-casing` (mapChrome.lines.property). The
 * map key's swatch, and the closed shape an editor is drawing over the map (DrawLayer), which
 * follows its corners as they are dragged.
 */
export function PropertyLine(props: { d: string }) {
  const line = mapChrome.lines.property;
  return (
    <g
      data-slot={MAP_SLOTS.propertyLine}
      className="[stroke-linecap:round] [stroke-linejoin:round]"
    >
      <path
        data-slot={MAP_SLOTS.propertyCasing}
        d={props.d}
        className="fill-none stroke-map-casing"
        strokeWidth={line.casing}
      />
      <path d={props.d} className="fill-none stroke-map-line" strokeWidth={line.width} />
    </g>
  );
}

/**
 * A club zone's mark in SVG (`zoneOutline`, the tokens MapLibre draws zones with, as the app
 * does): its edge one 2 px dashed line in the zone colour (`dash` on, `gap` off) over a wider
 * light halo (drawn whole on Topo's light paper) and a light wash of the colour. The map key's
 * swatch and a zone's row in Stands and zones.
 */
export function ZoneShape(props: { d: string; zone?: MapPicture['zone'] }) {
  const { halo } = zoneOutline;
  // Its colour and its band's: the map style's picture's (a key over Red light: its reds).
  const zone = props.zone ?? mapPictures.dark.zone;
  return (
    <g data-slot={MAP_SLOTS.zone} className="[stroke-linejoin:round]">
      <path
        data-slot={MAP_SLOTS.zoneHalo}
        d={props.d}
        className="fill-none group-data-light/map:[stroke-opacity:1]"
        stroke={zone.halo}
        strokeWidth={halo.width}
        strokeOpacity={halo.opacity}
      />
      <path
        data-slot={MAP_SLOTS.zoneEdge}
        d={props.d}
        fill={zone.color}
        fillOpacity={zoneOutline.fillOpacity}
        stroke={zone.color}
        strokeWidth={zoneOutline.width}
        strokeDasharray={`${zoneOutline.dash} ${zoneOutline.gap}`}
      />
    </g>
  );
}
