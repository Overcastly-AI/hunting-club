import { DEFAULT_LAYER_CHOICES, type LayerChoices } from '@huntclub/shared';
import { Marker } from '@maplibre/maplibre-react-native';

import { HelpMarker } from '../../safety/components/HelpMarker';
import type { IncomingAlert } from '../../safety/alerts';
import { sizes } from '../../theme';
import type { LabelSide, StandLabelSide } from '../mapLabels';
import type { MapData } from '../types';
import { HunterMarker } from './HunterMarker';
import { MARKER_ANCHOR, markerAnchor } from './MarkerHitArea';
import { OpenStandMarker } from './OpenStandMarker';

/** A stand or hunter whose name shows on the left is anchored by its right end. */
const LEFT_LABEL_ANCHOR = markerAnchor(sizes.minTapTarget, 'left');

/** A stand's anchor for where its name goes (`markerAnchor`); an icon only, by its centre. */
const STAND_ANCHORS = {
  right: MARKER_ANCHOR,
  full: MARKER_ANCHOR,
  none: MARKER_ANCHOR,
  left: LEFT_LABEL_ANCHOR,
  below: markerAnchor(sizes.minTapTarget, 'below'),
  above: markerAnchor(sizes.minTapTarget, 'above'),
} as const;

/** MapLibre's own logo, attribution, compass and scale bar are off; the app draws its own. */
export const MAP_CHROME_OFF = {
  attribution: false,
  logo: false,
  compass: false,
  scaleBar: false,
} as const;

/**
 * A map that stays north up and flat: every map but the Map tab. They have no compass and no
 * reset, so fingers must never leave them turned or tilted, and their pure screen maths
 * (groundPoint, placed labels) assumes a flat map. Only the Map tab turns and tilts (MapCompass).
 */
export const FLAT_NORTH_UP = {
  touchRotate: false,
  touchPitch: false,
} as const;

type Props = {
  data: Pick<MapData, 'hunters' | 'openStands'>;
  alerts: readonly IncomingAlert[];
  now: number;
  /** Which layers the hunter has switched on (Map layers sheet). */
  layers?: LayerChoices['on'];
  /** No stands: the chat’s strip of map (its hunters still have their names, as placed). */
  compact?: boolean;
  /**
   * The Map tab: the stands that show their name and on which side (`mapLabels`); the rest are
   * icons. Unset elsewhere, where every stand has its name and status.
   */
  standLabels?: ReadonlyMap<string, StandLabelSide>;
  /** A tap on a stand (the Map tab shows its name). */
  onStandPress?: (id: string) => void;
  /** The stand the hunter tapped: its 2 px primary ring. */
  selectedStand?: string | null;
  /**
   * The hunters whose label shows and on which side (`mapLabels`: placed with the stands' and
   * zones' names so none overlap); the rest are rings only. Unset: every hunter has a label on
   * the right.
   */
  hunterLabels?: ReadonlyMap<string, LabelSide>;
};

/**
 * Open stands, other hunters and help/overdue pins: the shared layers of the Map tab, the
 * chat and Check In strips, and the clubhouse board. Help and overdue pins are never hidden.
 */
export function MapLayers({
  data,
  alerts,
  now,
  layers = DEFAULT_LAYER_CHOICES.on,
  compact,
  standLabels,
  onStandPress,
  selectedStand = null,
  hunterLabels,
}: Props) {
  return (
    <>
      {layers.stands && !compact
        ? data.openStands.map((stand) => {
            const label = standLabels ? (standLabels.get(stand.id) ?? 'none') : 'full';
            return (
              <Marker
                key={stand.id}
                id={`stand-${stand.id}`}
                lngLat={[stand.position.lon, stand.position.lat]}
                {...STAND_ANCHORS[label]}
              >
                <OpenStandMarker
                  stand={stand}
                  label={label}
                  selected={stand.id === selectedStand}
                  {...(onStandPress ? { onPress: () => onStandPress(stand.id) } : {})}
                />
              </Marker>
            );
          })
        : null}
      {layers.hunters ? (
        <HunterMarkers hunters={data.hunters} now={now} hunterLabels={hunterLabels} />
      ) : null}
      {alerts.map((alert) => (
        <HelpMarker key={alert.key} alert={alert} now={now} />
      ))}
    </>
  );
}

/** The other hunters' markers, each labelled on its side (`hunterLabels`) or a ring only. */
function HunterMarkers({
  hunters,
  now,
  hunterLabels,
}: Pick<Props, 'now' | 'hunterLabels'> & { hunters: Props['data']['hunters'] }) {
  return hunters.map((hunter) => {
    const side = hunterLabels ? hunterLabels.get(hunter.id) : 'right';
    return (
      <Marker
        key={hunter.id}
        id={`hunter-${hunter.id}`}
        lngLat={[hunter.position.lon, hunter.position.lat]}
        {...(side === 'left' ? LEFT_LABEL_ANCHOR : MARKER_ANCHOR)}
      >
        <HunterMarker hunter={hunter} now={now} compact={!side} labelSide={side ?? 'right'} />
      </Marker>
    );
  });
}
