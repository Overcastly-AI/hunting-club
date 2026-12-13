import { ZONE_LABEL_SPACING } from '@huntclub/design';
import type { MapStyleLayer } from '@huntclub/shared';
import {
  ZONE_OCCUPIED_PROP,
  occupiedZoneLayer,
  zoneDashes,
  zoneLayers,
} from '@huntclub/shared/clubLayers';
import {
  GeoJSONSource,
  Layer,
  Marker,
  type FilterSpecification,
} from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';
import { Pressable } from 'react-native';

import { sizes } from '../../theme';
import { useStylePicture } from '../mapStyleTheme';
import type { ZoneLabel, LabelledZone } from '../mapLabels';
import { MapLabel } from './MapLabel';

/** A shared layer definition (`zoneLayers`, `propertyLineLayers`) as this MapLibre's Layer. */
export function StyleLayer({ layer }: { layer: MapStyleLayer }) {
  return (
    <Layer
      id={layer.id}
      type={layer.type}
      {...(layer.filter ? { filter: layer.filter as FilterSpecification } : {})}
      {...(layer.layout ? { layout: layer.layout } : {})}
      paint={layer.paint}
    />
  );
}

type ZonesLayerProps = {
  zones: readonly LabelledZone[];
  onLight: boolean;
  /** The layer's id: one per map. */
  id?: string;
  /** The hunter's chosen opacity for club zones (shared `overlayOpacity`). */
  opacity?: number;
  /** Zones (by id) with a hunter sharing zone only in them. */
  occupied?: ReadonlySet<string>;
};

/**
 * The club's zones (docs/DESIGN.md "Map chrome" 7): the shared `zoneLayers`, each outline one
 * 2 px dashed line in the zone colour over a wider light halo and a light wash of the colour,
 * the same in both themes like the other map symbols; on the light Topo basemap the halo is drawn
 * whole. The Map tab (every member), the clubhouse board and the club map editor draw it.
 * `opacity` (the Map layers sheet's Low, Medium or Full) fades the wash, the halo and the dashes
 * together. A zone with a hunter sharing zone only in it (`occupied`, by zone id) gets a stronger
 * wash (`occupiedZoneLayer`): Location privacy shows where they are without a dot.
 */
export function ZonesLayer({
  zones,
  onLight,
  id = 'club-zones',
  opacity = 1,
  occupied,
}: ZonesLayerProps) {
  const shapes = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: zones.map((zone) => ({
        type: 'Feature' as const,
        properties: { name: zone.name, [ZONE_OCCUPIED_PROP]: occupied?.has(zone.id) ?? false },
        geometry: zone.boundary,
      })),
    }),
    [zones, occupied],
  );
  const dashes = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: zoneDashes(zones.map((zone) => zone.boundary)),
    }),
    [zones],
  );
  const picture = useStylePicture().zone;
  if (shapes.features.length === 0) return null;
  const layers = zoneLayers(id, picture, { onLight, opacity });
  return (
    <>
      <GeoJSONSource id={id} data={shapes}>
        {layers.shapes.map((layer) => (
          <StyleLayer key={layer.id} layer={layer} />
        ))}
        {occupied?.size ? <StyleLayer layer={occupiedZoneLayer(id, picture, { opacity })} /> : null}
      </GeoJSONSource>
      {/* Mounted after the outlines' source, so the dashes stack over the halo. */}
      <GeoJSONSource id={`${id}-dashes`} data={dashes}>
        {layers.dashes.map((layer) => (
          <StyleLayer key={layer.id} layer={layer} />
        ))}
      </GeoJSONSource>
    </>
  );
}

type ZoneNamesProps = {
  labels: readonly ZoneLabel[];
  onPress?: (id: string) => void;
  spoken?: (id: string) => string;
};

/**
 * The zones' names (`mapLabels`): each centred inside its zone's north edge, or moved off a stand
 * it would cover. On the Map tab names take no taps, so a tap there reaches the map or the stand
 * under it. In the club map editor (`onPress`, admins only) a name is a 48 px button that opens
 * its zone, spoken as `spoken(id)` (its full name, not the cut one).
 */
export function ZoneNames({ labels, onPress, spoken }: ZoneNamesProps) {
  return (
    <>
      {labels.map((label) => {
        const name = (
          <MapLabel
            testID="zone-label"
            text={label.text}
            pointerEvents="none"
            letterSpacing={ZONE_LABEL_SPACING}
          />
        );
        return (
          <Marker
            key={label.id}
            id={`zone-name-${label.id}`}
            lngLat={[label.position.lon, label.position.lat]}
            anchor="center"
            offset={[0, label.dy]}
          >
            {onPress ? (
              <Pressable
                testID="zone-button"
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
