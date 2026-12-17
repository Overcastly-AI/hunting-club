import { openMapInsets } from '@huntclub/design';
import { Camera, Map } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useClubGround, useClubMapPacks } from '../../club/ClubProvider';
import { DEFAULT_LAYER_CHOICES, propertyNamePlaces } from '@huntclub/shared';

import { DEFAULT_BASEMAP_LAYER } from '../../map/basemaps';
import { useMapStyle } from '../../map/useMapStyle';
import { ZoneNames, ZonesLayer } from '../../map/components/ZonesLayer';
import { FLAT_NORTH_UP, MAP_CHROME_OFF, MapLayers } from '../../map/components/MapLayers';
import { PropertyLineLayer } from '../../map/components/PropertyLineLayer';
import { clubMapLayers, PROPERTY_FIT_PAD, propertyBounds } from '../../map/clubGround';
import { createMapDataStore, useMapData } from '../../map/dataSource';
import { useFramedBounds } from '../../map/useFramedBounds';
import { usePlacedLabels } from '../../map/usePlacedLabels';
import { connectMapData, nodePosition } from '../../map/meshMapData';
import { initialViewOf } from '../../map/resetCamera';
import type { MapData } from '../../map/types';
import { useMapOpening } from '../../map/useMapOpening';
import { appAway } from '../../notifications/away';
import { useIncomingAlerts } from '../../safety/hooks';
import type { BoardRadio } from '../BoardRadio';
import { boardFramePoints } from '../boardFrame';

/** The open map with no chrome over it: only the fit's pad from each edge (openMapInsets). */
const ROOM = openMapInsets(null, { top: 0, pad: PROPERTY_FIT_PAD });

/**
 * The board's map, drawn as the Map tab draws the club (the same layers, offline from the club's
 * map packs): every property's line with its name and acreage, the zones and their names, the open stands, everyone out and
 * help/overdue pins. Framed on the club's ground and everyone on it (boardFramePoints), inside
 * the safe area, so nobody sits under the system bars or off the edge.
 */
export function BoardMap({ radio, now }: { radio: BoardRadio | null; now: number }) {
  const data = useBoardMapData(radio);
  const alerts = useIncomingAlerts();
  const ground = useClubGround();
  const clubPacks = clubMapLayers(useClubMapPacks(), DEFAULT_BASEMAP_LAYER);
  const { style: mapStyle, onLight } = useMapStyle(DEFAULT_LAYER_CHOICES, clubPacks);

  const zones = ground?.zones;
  const properties = ground?.properties;
  // The properties' and zones' names placed by the shared rule, so none is drawn over another.
  const named = useMemo(
    () => [...(zones ?? []), ...propertyNamePlaces(properties ?? [])],
    [properties, zones],
  );
  const placed = usePlacedLabels(data, now, named);

  const { bounds, padding, opening } = useBoardFrame({ radio, data, alerts, ground, clubPacks });

  return (
    <Map
      testID="board-map"
      style={styles.map}
      mapStyle={mapStyle}
      {...MAP_CHROME_OFF}
      {...FLAT_NORTH_UP}
      onLayout={placed.onLayout}
      onRegionDidChange={placed.onRegionDidChange}
    >
      {bounds ? (
        <Camera bounds={bounds} padding={padding} duration={1000} />
      ) : (
        <Camera initialViewState={initialViewOf(opening, padding)} />
      )}
      {zones ? <ZonesLayer zones={zones} onLight={onLight} /> : null}
      {properties?.length ? (
        <PropertyLineLayer id="club-line" shapes={properties.map((p) => p.boundary)} />
      ) : null}
      <ZoneNames labels={placed.zones} />
      <MapLayers
        data={data}
        alerts={alerts}
        now={now}
        standLabels={placed.stands}
        hunterLabels={placed.hunters}
      />
    </Map>
  );
}

/** Everyone out and the open stands, from what the board's radio hears (connectMapData). */
function useBoardMapData(radio: BoardRadio | null): MapData {
  const store = useMemo(() => createMapDataStore(), []);
  useEffect(
    () =>
      radio ? connectMapData(radio, store, radio.names, Date.now, { away: appAway }) : undefined,
    [radio, store],
  );
  // Open stands come from the same rule as the list beside the map (openClubStands).
  return useMapData(store);
}

/**
 * Where the board's camera looks: the club's ground and everyone on it, inside the safe area; or,
 * with nobody and nothing to frame yet, where every map opens (the phone's last place or region).
 */
function useBoardFrame({
  radio,
  data,
  alerts,
  ground,
  clubPacks,
}: {
  radio: BoardRadio | null;
  data: MapData;
  alerts: ReturnType<typeof useIncomingAlerts>;
  ground: ReturnType<typeof useClubGround>;
  clubPacks: ReturnType<typeof clubMapLayers>;
}) {
  const insets = useSafeAreaInsets();
  const self = radio?.client.nodes.get(radio.client.myNodeNum);
  const bounds = useFramedBounds(
    boardFramePoints({
      property: propertyBounds({
        properties: ground?.properties,
        zones: ground?.zones,
        packs: clubPacks.base,
        stands: radio?.stands,
      }),
      hunters: data.hunters.map((h) => h.position),
      pins: alerts.flatMap((a) => (a.pin ? [a.pin] : [])),
      clubhouse: self ? nodePosition(self) : undefined,
    }),
  );
  const opening = useMapOpening();
  const padding = useMemo(
    () => ({
      top: insets.top + ROOM.top,
      right: ROOM.right,
      bottom: insets.bottom + ROOM.bottom,
      left: insets.left + ROOM.left,
    }),
    [insets.top, insets.bottom, insets.left],
  );
  return { bounds, padding, opening };
}

const styles = StyleSheet.create({ map: { flex: 1 } });
