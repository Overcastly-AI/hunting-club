import { overlayOpacity, type ConditionsReadout, type LayerChoices } from '@huntclub/shared';
import type { ComponentProps } from 'react';

import type { ShapeItem } from '../../chat/model';
import type { PlanProperty, PlanZone } from '../../club/store';
import type { zoneOccupancy } from '../clubGround';
import { MapGround } from '../mapStyleTheme';
import type { MapLabels, splitPropertyNames } from '../mapLabels';
import { MapLayers } from './MapLayers';
import { PropertyLineLayer } from './PropertyLineLayer';
import { SharedShapesLayer } from './SharedShapesLayer';
import { YouMarker } from './YouMarker';
import { ZoneNames, ZonesLayer } from './ZonesLayer';

type Props = Pick<
  ComponentProps<typeof MapLayers>,
  'data' | 'alerts' | 'now' | 'onStandPress' | 'selectedStand'
> & {
  choices: LayerChoices;
  onLight: boolean;
  groundZones: readonly PlanZone[] | undefined;
  groundProperties: readonly PlanProperty[] | undefined;
  occupancy: ReturnType<typeof zoneOccupancy>;
  labels: MapLabels;
  placedNames: ReturnType<typeof splitPropertyNames>;
  onPropertyNamePress: (labelId: string) => void;
  propertyNameSpoken: (labelId: string) => string;
  overlayShapes: readonly ShapeItem[];
  you: { lat: number; lon: number } | null;
  accuracy: ComponentProps<typeof YouMarker>['accuracy'];
  readout: ConditionsReadout;
};

/** The Map tab's plates on the ground (stands, hunters, help, your dot) in the style's theme. */
export function MapScreenGround(props: Props) {
  const { choices, groundZones, groundProperties, placedNames, you } = props;
  const layers = choices.on;
  return (
    <MapGround>
      {layers.areas && groundZones ? (
        <ZonesLayer
          zones={groundZones}
          onLight={props.onLight}
          opacity={overlayOpacity(choices, 'areas')}
          occupied={props.occupancy.occupied}
        />
      ) : null}
      {groundProperties?.length ? (
        <PropertyLineLayer id="club-line" shapes={groundProperties.map((p) => p.boundary)} />
      ) : null}
      <ZoneNames labels={placedNames.zones} />
      <ZoneNames
        labels={placedNames.properties}
        onPress={props.onPropertyNamePress}
        spoken={props.propertyNameSpoken}
      />
      <MapLayers
        data={props.data}
        alerts={props.alerts}
        now={props.now}
        layers={layers}
        standLabels={props.labels.stands}
        hunterLabels={props.labels.hunters}
        onStandPress={props.onStandPress}
        selectedStand={props.selectedStand}
      />
      {props.overlayShapes.length ? (
        <SharedShapesLayer id="chat-shapes" shapes={props.overlayShapes} />
      ) : null}
      {/* No scent cone while the wind is calm or unknown, or with its layer off. */}
      {you ? (
        <YouMarker
          position={you}
          accuracy={props.accuracy}
          windFromDeg={layers.scent ? props.readout.wind.fromDeg : null}
        />
      ) : null}
    </MapGround>
  );
}
