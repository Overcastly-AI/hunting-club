import { openMapInsets } from '@huntclub/design';
import { Camera, Map } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ClubStand } from '../../checkin/placement';
import { useClubGround, useClubMapPacks } from '../../club/ClubProvider';
import { CONTINENTAL_US_VIEW, baseOf, basemapStyle, DEFAULT_BASEMAP } from '../../map/basemaps';
import { AreaNames, AreasLayer } from '../../map/components/AreasLayer';
import { MAP_CHROME_OFF, MapLayers } from '../../map/components/MapLayers';
import { PropertyLineLayer } from '../../map/components/PropertyLineLayer';
import {
  clubPackFor,
  openStandOnMap,
  PROPERTY_FIT_PAD,
  propertyBounds,
} from '../../map/clubGround';
import { createMapDataStore, useMapData } from '../../map/dataSource';
import { useFramedBounds } from '../../map/useFramedBounds';
import { usePlacedLabels } from '../../map/usePlacedLabels';
import { connectMapData, nodePosition } from '../../map/meshMapData';
import { useIncomingAlerts } from '../../safety/hooks';
import type { BoardRadio } from '../BoardRadio';
import { boardFramePoints } from '../boardFrame';

/** The open map with no chrome over it: only the fit's pad from each edge (openMapInsets). */
const ROOM = openMapInsets(null, { top: 0, pad: PROPERTY_FIT_PAD });

/**
 * The board's map, drawn as the Map tab draws the club (the same layers, offline from the club's
 * map pack): the property line, the areas and their names, the open stands, everyone out and
 * help/overdue pins. Framed on the club's ground and everyone on it (boardFramePoints), inside
 * the safe area, so nobody sits under the system bars or off the edge.
 */
export function BoardMap({
  radio,
  now,
  openStands,
}: {
  radio: BoardRadio | null;
  now: number;
  /** The club's stands nobody is in (buildBoard), as the list beside the map shows them. */
  openStands: readonly ClubStand[];
}) {
  const store = useMemo(() => createMapDataStore(), []);
  const mesh = useMapData(store);
  const alerts = useIncomingAlerts();
  const ground = useClubGround();
  const clubPack = clubPackFor(useClubMapPacks(), DEFAULT_BASEMAP);
  const mapStyle = useMemo(() => basemapStyle(DEFAULT_BASEMAP, clubPack), [clubPack]);
  const onLight = baseOf(DEFAULT_BASEMAP) === 'topo';
  const insets = useSafeAreaInsets();

  useEffect(() => (radio ? connectMapData(radio, store, radio.names) : undefined), [radio, store]);

  const standsOnMap = useMemo(() => openStands.map(openStandOnMap), [openStands]);
  const data = useMemo(() => ({ ...mesh, openStands: standsOnMap }), [mesh, standsOnMap]);
  const areas = ground?.areas;
  // The names placed by the shared rule, so none is drawn over another.
  const placed = usePlacedLabels(data, now, areas);

  const self = radio?.client.nodes.get(radio.client.myNodeNum);
  const bounds = useFramedBounds(
    boardFramePoints({
      property: propertyBounds({
        boundary: ground?.boundary,
        pack: clubPack,
        stands: radio?.stands,
      }),
      hunters: data.hunters.map((h) => h.position),
      pins: alerts.flatMap((a) => (a.pin ? [a.pin] : [])),
      clubhouse: self ? nodePosition(self) : undefined,
    }),
  );
  const padding = useMemo(
    () => ({
      top: insets.top + ROOM.top,
      right: ROOM.right,
      bottom: insets.bottom + ROOM.bottom,
      left: insets.left + ROOM.left,
    }),
    [insets.top, insets.bottom, insets.left],
  );

  return (
    <Map
      testID="board-map"
      style={styles.map}
      mapStyle={mapStyle}
      {...MAP_CHROME_OFF}
      onLayout={placed.onLayout}
      onRegionDidChange={placed.onRegionDidChange}
    >
      {bounds ? (
        <Camera bounds={bounds} padding={padding} duration={1000} />
      ) : (
        <Camera initialViewState={CONTINENTAL_US_VIEW} />
      )}
      {areas ? <AreasLayer areas={areas} onLight={onLight} /> : null}
      {ground?.boundary ? (
        <PropertyLineLayer id="club-line" shape={ground.boundary} onLight={onLight} />
      ) : null}
      <AreaNames labels={placed.areas} />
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

const styles = StyleSheet.create({ map: { flex: 1 } });
