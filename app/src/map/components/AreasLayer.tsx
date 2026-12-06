import { AREA_LABEL_SPACING, areaOutline } from '@huntclub/design';
import { edgeDashes } from '@huntclub/shared';
import {
  GeoJSONSource,
  Layer,
  Marker,
  type FilterSpecification,
} from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';
import { Pressable } from 'react-native';

import { sizes, useMapPicture } from '../../theme';
import type { AreaLabel, LabelledArea } from '../mapLabels';
import { MapLabel } from './MapLabel';

/**
 * The dashes a map shows at its zoom (`edgeDashes`): those laid for it. A filter, not a layer per
 * zoom, so the dashes are one layer over the halo.
 */
const DASHES_AT_ZOOM: FilterSpecification = [
  'all',
  ['>=', ['zoom'], ['get', 'minZoom']],
  ['<', ['zoom'], ['get', 'maxZoom']],
];

/** How the dashes are laid (`areaOutline`). */
const DASHES = { dash: areaOutline.dash, gap: areaOutline.gap, zooms: areaOutline.dashZooms };

/**
 * The club's areas (docs/DESIGN.md "Map chrome" 7, `areaOutline`): each outline one 2 px dashed
 * line in the area colour over a wider light halo and a light wash of the colour, the same in
 * both themes like the other map symbols; on the light Topo basemap the halo is drawn whole. The
 * Map tab (every member), the clubhouse board and the club map editor draw it. The dashes are
 * geometry (shared `edgeDashes`) drawn by a plain line layer: on Android's software GL neither a
 * `line-dasharray` nor symbol icons draw anything, while a plain line does. `opacity` (the Map
 * layers sheet's Low, Medium or Full) fades the wash, the halo and the dashes together.
 */
export function AreasLayer({
  areas,
  onLight,
  id = 'club-areas',
  opacity = 1,
}: {
  areas: readonly LabelledArea[];
  onLight: boolean;
  /** The layer's id: one per map. */
  id?: string;
  /** The hunter's chosen opacity for club areas (shared `overlayOpacity`). */
  opacity?: number;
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
  const dashes = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: edgeDashes(
        areas.map((area) => area.boundary),
        DASHES,
      ),
    }),
    [areas],
  );
  const picture = useMapPicture().area;
  if (shapes.features.length === 0) return null;
  const { halo } = areaOutline;
  const { color } = picture;
  return (
    <>
      <GeoJSONSource id={id} data={shapes}>
        <Layer
          id={`${id}-wash`}
          type="fill"
          paint={{ 'fill-color': color, 'fill-opacity': areaOutline.fillOpacity * opacity }}
        />
        <Layer
          id={`${id}-halo`}
          type="line"
          layout={{ 'line-join': 'round' }}
          paint={{
            'line-color': picture.halo,
            'line-width': halo.width,
            'line-opacity': (onLight ? areaOutline.onLight.haloOpacity : halo.opacity) * opacity,
          }}
        />
      </GeoJSONSource>
      {/* Mounted after the outlines' source, so the dashes stack over the halo. */}
      <GeoJSONSource id={`${id}-dashes`} data={dashes}>
        <Layer
          id={`${id}-dashes`}
          type="line"
          filter={DASHES_AT_ZOOM}
          layout={{ 'line-cap': 'butt', 'line-join': 'round' }}
          paint={{
            'line-color': color,
            'line-width': areaOutline.width,
            ...(opacity < 1 ? { 'line-opacity': opacity } : {}),
          }}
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
