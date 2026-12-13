import { X } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { placeLabel } from '../map/labels';
import type { HunterPlace } from '../map/types';
import { makeUiStyles, spacing, uiText } from '../theme';
import { Button } from '../ui';

/** The title over the modes, before you check in. */
export const WHERE_ARE_YOU_HUNTING = 'Where are you hunting?';

/** Over the place while checked in. */
export const CHECKED_IN = 'Checked in';
/** The title while checked in at a spot or on the move. */
export const NOT_AT_A_STAND = 'Not at a stand';

/**
 * The header while checked in: the stand's (or zone's) real name; at a spot or on the move,
 * "Not at a stand" over the spot's name or On the move.
 */
export function checkedInHeading(place: HunterPlace): { title: string; detail: string | null } {
  return place.kind === 'stand' || place.kind === 'zone'
    ? { title: placeLabel(place), detail: null }
    : { title: NOT_AT_A_STAND, detail: placeLabel(place) };
}

/** The way back to the map from Check In. */
export const BACK_TO_MAP = 'Back to the map';

/** Check In's header: where you are checked in (else Where are you hunting?), and the way back. */
export function CheckInHeader({
  heading,
  onClose,
}: {
  heading: ReturnType<typeof checkedInHeading> | null;
  onClose: (() => void) | undefined;
}) {
  const styles = useStyles();
  return (
    <View style={styles.head}>
      {heading ? (
        <View accessible accessibilityRole="header" style={styles.headText}>
          <Text style={styles.overline}>{CHECKED_IN}</Text>
          <Text style={styles.title}>{heading.title}</Text>
          {heading.detail ? <Text style={styles.overline}>{heading.detail}</Text> : null}
        </View>
      ) : (
        <Text accessibilityRole="header" style={[styles.title, styles.headText]}>
          {WHERE_ARE_YOU_HUNTING}
        </Text>
      )}
      {onClose ? (
        <Button variant="ghost" size="icon" icon={X} label={BACK_TO_MAP} onPress={onClose} />
      ) : null}
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  headText: { flex: 1 },
  overline: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  title: { ...uiText('sheetTitle'), color: ui.colors.foreground },
}));
