import { SHORT_MEDIA } from '@huntclub/design';
import {
  pluralize,
  polygonBounds,
  polygonRings,
  ringsLabelPoint,
  type MapPack,
  type Property,
  type Stand,
  type Zone,
} from '@huntclub/shared';
import { useMediaQuery } from '@huntclub/ui/hooks/use-media-query';
import type { ClubApi } from '../api/types';
import { useClubBasemap } from '../map/basemap';
import { ClubMap } from '../map/ClubMap';
import { restPadding } from '../map/clubMapLayout';
import { hotPlaces, type PlaceKind, type PlaceLinks, type PlaceRef } from './placeLinks';
import { MY_CLUB } from './placesTable';
import type { Links } from './usePlaceRows';

/** Where a place is on the map: a stand's spot, or where its zone's name goes (a row hovered). */
function placePoint(
  ref: PlaceRef,
  stands: readonly Stand[],
  zones: readonly Zone[],
): [number, number] | null {
  if (ref.kind === 'stand') {
    const stand = stands.find((s) => s.id === ref.id);
    return stand ? [stand.lon, stand.lat] : null;
  }
  const zone = zones.find((a) => a.id === ref.id);
  return zone ? ringsLabelPoint(polygonRings(zone.boundary)) : null;
}

/**
 * Where the map goes for the row focused: a zone's row selected fits the map to the zone; a
 * stand's centres it; a row hovered brings its place into view only when it is off the map.
 */
function mapFocus(
  links: PlaceLinks,
  stands: readonly Stand[],
  zones: readonly Zone[],
  pad: number,
) {
  const focus = links.focus;
  const focusKey = focus && `${focus.ref.kind}:${focus.ref.id}:${focus.seq}`;
  const fitZone =
    focus?.centre && focus.ref.kind === 'zone' ? zones.find((a) => a.id === focus.ref.id) : null;
  const focusAt = focus && !fitZone ? placePoint(focus.ref, stands, zones) : null;
  return {
    fit: fitZone && focusKey ? { key: focusKey, bounds: polygonBounds(fitZone.boundary) } : null,
    focus:
      focus && focusAt && focusKey
        ? { key: focusKey, at: focusAt, top: pad, ifHidden: !focus.centre }
        : null,
  };
}

export function PlacesMap(
  props: Links & {
    stands: readonly Stand[];
    zones: readonly Zone[];
    packs: readonly MapPack[];
    properties: readonly Property[];
    searchAddress: ClubApi['searchAddress'];
  },
) {
  const { stands, zones, links, dispatch } = props;
  // The same picture as My club's map: the layers chosen there, over the pack.
  const { layers, setLayers, packs, saved } = useClubBasemap(props.packs);
  const hot = hotPlaces(links);
  const selected = links.selected?.kind === 'stand' ? links.selected.id : null;
  const ref = (kind: PlaceKind, id: string): PlaceRef => ({ kind, id });
  // The property fills the map; on a phone on its side, as closely as My club's map at rest.
  const pad = restPadding(useMediaQuery(SHORT_MEDIA));
  return (
    <ClubMap
      className="h-full"
      properties={props.properties.filter((p) => p.active !== false)}
      zones={zones}
      stands={stands}
      layers={layers}
      onLayersChange={setLayers}
      savedBasemaps={saved}
      packs={packs}
      interactive
      searchAddress={props.searchAddress}
      label={`Map of the club: ${pluralize(zones.length, 'zone')} and ${pluralize(stands.length, 'stand')}. Pick a stand or a zone name to find it in the tables.`}
      empty={{
        title: 'Nothing to draw yet',
        line: `Place stands and draw zones on the ${MY_CLUB} map or in the app.`,
      }}
      selectedStandId={selected}
      hotStandId={hot.stand}
      hotZoneId={hot.zone}
      onStandSelect={(s) => dispatch({ type: 'select', ref: ref('stand', s.id), from: 'map' })}
      onStandHover={(s) => dispatch({ type: 'hover', ref: s && ref('stand', s.id), from: 'map' })}
      onZoneSelect={(a) => dispatch({ type: 'select', ref: ref('zone', a.id), from: 'map' })}
      onZoneHover={(a) => dispatch({ type: 'hover', ref: a && ref('zone', a.id), from: 'map' })}
      insets={{ top: pad, right: pad, bottom: pad, left: pad }}
      {...mapFocus(links, stands, zones, pad)}
    />
  );
}
