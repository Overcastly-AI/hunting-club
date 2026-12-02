import { AREA_LABEL_SPACING, areaOutline } from '@huntclub/design';
import { GeoJSONSource, Layer, Marker } from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';
import { Pressable } from 'react-native';

import { sizes } from '../../theme';
import type { AreaLabel, LabelledArea } from '../mapLabels';
import { MapLabel } from './MapLabel';

/** The dash in line widths (MapLibre's unit), from the shared outline's px. */
const DASH = areaOutline.dash.map((px) => px / areaOutline.width);

/**
 * The club's areas, as the web's plan draws them (docs/DESIGN.md "Dotted club areas",
 * `areaOutline`): each outline dotted in the map's text colour over a faint wash of it, the same
 * in both themes like the other map symbols; on the light Topo basemap in the map's dark halo
 * colour, so it reads on paper. The Map tab (every member) and the club map editor draw it.
 */
export function AreasLayer({
  areas,
  onLight,
  id = 'club-areas',
}: {
  areas: readonly LabelledArea[];
  onLight: boolean;
  /** The layer's id: one per map. */
  id?: string;
}) {
  const shapes = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: areas.map((area) => ({
        type: 'Feature' as const,
        properties: { name: area.name },
        geometry: area.boundary as unknown as GeoJSON.Geometry,
      })),
    }),
    [areas],
  );
  if (shapes.features.length === 0) return null;
  const color = onLight ? areaOutline.onLight.color : areaOutline.color;
  return (
    <GeoJSONSource id={id} data={shapes}>
      <Layer
        id={`${id}-wash`}
        type="fill"
        paint={{ 'fill-color': color, 'fill-opacity': areaOutline.fillOpacity }}
      />
      <Layer
        id={`${id}-line`}
        type="line"
        layout={{ 'line-cap': 'round', 'line-join': 'round' }}
        paint={{ 'line-color': color, 'line-width': areaOutline.width, 'line-dasharray': DASH }}
      />
    </GeoJSONSource>
  );
}

/**
 * The areas' names (`mapLabels`): each centred inside its area's north edge, or moved off a stand
 * it would cover. On the Map tab names take no taps, so a tap there reaches the map or the stand
 * under it. In the club map editor (`onPress`, admins only) a name is a 48 px button that opens
 * its area, spoken as `spoken(id)` (its full name, not the cut one).
 */
export function AreaNames({
  labels,
  onPress,
  spoken,
}: {
  labels: readonly AreaLabel[];
  onPress?: (id: string) => void;
  spoken?: (id: string) => string;
}) {
  return (
    <>
      {labels.map((label) => {
        const name = (
          <MapLabel
            testID="area-label"
            text={label.text}
            pointerEvents="none"
            letterSpacing={AREA_LABEL_SPACING}
          />
        );
        return (
          <Marker
            key={label.id}
            id={`area-name-${label.id}`}
            lngLat={[label.position.lon, label.position.lat]}
            anchor="center"
            offset={[0, label.dy]}
          >
            {onPress ? (
              <Pressable
                testID="area-button"
                accessibilityRole="button"
                accessibilityLabel={spoken ? spoken(label.id) : label.text}
                onPress={() => onPress(label.id)}
                style={{
                  minHeight: sizes.minTapTarget,
                  minWidth: sizes.minTapTarget,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {name}
              </Pressable>
            ) : (
              name
            )}
          </Marker>
        );
      })}
    </>
  );
}
