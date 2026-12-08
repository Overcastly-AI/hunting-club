import { UI_BORDER_WIDTH } from '@huntclub/design';
import type { LatLon } from '@huntclub/mesh';
import { STAND_IN_OCCUPIED_ZONE, STAND_TYPE_LABELS, hereNow } from '@huntclub/shared';
import { Text, View } from 'react-native';

import { StandSquare } from '../components/StandSquare';
import { distanceMeters, formatDistance } from '../map/geo';
import { OPEN_STAND } from '../map/labels';
import { makeUiStyles, tabularNums, uiText } from '../theme';
import { RadioGroup, RadioGroupItem } from '../ui';
import { sortStands, standTaken, type ClubStand } from './placement';

/** The heading over the list. */
export const STANDS_NEAREST_FIRST = 'Stands, nearest first';

/**
 * A stand's second line: "Ladder stand, available", or who is in it; under Zone only, a stand in
 * an occupied zone is taken with no name ("Taken: in an occupied zone").
 */
export function standDetail(stand: ClubStand): string {
  if (stand.occupiedBy) return hereNow([stand.occupiedBy]);
  if (stand.inOccupiedZone) return STAND_IN_OCCUPIED_ZONE;
  return stand.type ? `${STAND_TYPE_LABELS[stand.type]}, ${OPEN_STAND.toLowerCase()}` : OPEN_STAND;
}

type Props = {
  stands: readonly ClubStand[];
  /** Where you are, when the phone knows: sorts nearest first and shows how far. */
  here: LatLon | undefined;
  chosen: number | undefined;
  onChoose: (meshId: number) => void;
};

/**
 * The club's stands to check in at: open stands nearest first, taken ones last (you can't
 * pick those). Each row: the stand-type square, name and state, distance, and the radio.
 */
export function StandList({ stands, here, chosen, onChoose }: Props) {
  const styles = useStyles();
  return (
    <RadioGroup value={chosen} onValueChange={onChoose} style={styles.group}>
      {sortStands(stands, here).map((stand) => {
        const distance = here ? formatDistance(distanceMeters(here, stand.position)) : null;
        const detail = standDetail(stand);
        return (
          <View key={stand.meshId} style={styles.row}>
            <RadioGroupItem
              value={stand.meshId}
              label={stand.name}
              detail={detail}
              accessibilityLabel={`${stand.name}. ${detail}${distance ? `, ${distance} away` : ''}`}
              disabled={standTaken(stand)}
              leading={<StandSquare type={stand.type} />}
              trailing={distance ? <Text style={styles.distance}>{distance}</Text> : null}
            />
          </View>
        );
      })}
    </RadioGroup>
  );
}

const useStyles = makeUiStyles((ui) => ({
  // Rows touch, divided by hairlines.
  group: { gap: 0 },
  row: { borderTopWidth: UI_BORDER_WIDTH, borderColor: ui.colors.border },
  distance: { ...uiText('label'), ...tabularNums, color: ui.colors.foreground },
}));
