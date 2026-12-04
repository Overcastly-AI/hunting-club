import { AREA_LABEL_SPACING, areaOutline } from '@huntclub/design';
import {
  GeoJSONSource,
  Layer,
  Marker,
  type FilterSpecification,
} from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';
import { Pressable } from 'react-native';

import { sizes } from '../../theme';
import { areaDots } from '../areaDots';
import type { AreaLabel, LabelledArea } from '../mapLabels';
import { MapLabel } from './MapLabel';

/**
 * The dots a map shows at its zoom (`areaDots`): each from its own `minZoom`. A filter, not a
 * layer per zoom, so the dots are one layer over the casing.
 */
const DOTS_AT_ZOOM: FilterSpecification = ['>=', ['zoom'], ['get', 'minZoom']];

/**
 * The club's areas (docs/DESIGN.md "Dotted club areas", `areaOutline`): each outline dotted in the
 * map's text colour over a soft dark casing and a light wash of it, so it reads on the aerial at
 * the zoom the whole ground is framed at, the same in both themes like the other map symbols; on
 * the light Topo basemap dotted in the map's dark halo colour over a white casing, so it reads on
 * paper. The Map tab (every member), the clubhouse board and the club map editor draw it.
 * The dots are a circle layer over points laid along each edge (`areaDots`), above the casing:
 * on Android neither a `line-dasharray` line nor dot icons placed along the edge drew anything
 * (`areaOutline`), while a circle needs no texture, only the points.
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
  const dots = useMemo<GeoJSON.FeatureCollection>(
    () => ({ type: 'FeatureCollection', features: areaDots(areas.map((area) => area.boundary)) }),
    [areas],
  );
  if (shapes.features.length === 0) return null;
  const color = onLight ? areaOutline.onLight.color : areaOutline.color;
  const casing = onLight ? areaOutline.onLight.casingColor : areaOutline.casing.color;
  return (
    <>
      <GeoJSONSource id={id} data={shapes}>
        <Layer
          id={`${id}-wash`}
          type="fill"
          paint={{ 'fill-color': color, 'fill-opacity': areaOutline.fillOpacity }}
        />
        <Layer
          id={`${id}-casing`}
          type="line"
          layout={{ 'line-join': 'round' }}
          paint={{
            'line-color': casing,
            'line-width': areaOutline.casing.width,
            'line-opacity': areaOutline.casing.opacity,
          }}
        />
      </GeoJSONSource>
      {/* Mounted after the outlines' source, so the dots stack over the casing. */}
      <GeoJSONSource id={`${id}-dots`} data={dots}>
        <Layer
          id={`${id}-dots`}
          type="circle"
          filter={DOTS_AT_ZOOM}
          paint={{ 'circle-radius': areaOutline.width / 2, 'circle-color': color }}
        />
      </GeoJSONSource>
    </>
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
