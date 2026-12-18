import { UI_BORDER_WIDTH } from '@huntclub/design';
import { describeAge, describeUpdated, positionAge, UNKNOWN_VALUE } from '@huntclub/shared';
import { ShieldCheck, UserRound } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { sunsetPlus } from '../checkin/overdueNote';
import { ReadoutCells, type ReadoutCell } from '../components/ReadoutCells';
import { makeUiStyles, spacing, uiText } from '../theme';
import { Badge } from '../ui';
import { clubCopy } from './copy';
import type { LocalClub } from './store';

const copy = clubCopy.section;

type Props = {
  club: LocalClub;
  /** Synced and still on the roster: its members and info are this phone's to show. */
  synced: boolean;
  featuresOn: boolean;
  now: number;
};

/**
 * The Club tab's identity header (Design, 2026-12-17), above the settings list: the club's name
 * with your role, whether its features are on, then what the phone has saved of it as readouts:
 * when its overdue alert goes out and when its info was last updated here (its members are the
 * Members row's). Never its radio region or keys: those are in Advanced settings.
 */
export function ClubIdentityHeader({ club, synced, featuresOn, now }: Props) {
  const styles = useStyles();
  const age = synced && club.syncedAt !== null ? positionAge(club.syncedAt, now) : null;
  const cells: ReadoutCell[] = [
    { label: copy.identity.overdue, value: copy.identity.overdueAt(club.graceMinutes), wide: true },
    { label: copy.identity.updated, value: age === null ? UNKNOWN_VALUE : describeAge(age).short },
  ];
  const spoken = [
    `${copy.identity.overdue} at ${sunsetPlus(club.graceMinutes)}.`,
    `${age === null ? copy.identity.notUpdated : describeUpdated(age).spoken}.`,
  ];
  return (
    <View testID="club-identity" style={styles.header}>
      <View style={styles.nameRow}>
        <Text accessibilityRole="header" style={styles.name}>
          {club.name}
        </Text>
        {club.role ? (
          <Badge
            variant={club.role === 'admin' ? 'info' : 'secondary'}
            icon={club.role === 'admin' ? ShieldCheck : UserRound}
            label={copy.role[club.role]}
          />
        ) : null}
      </View>
      {synced && featuresOn ? <Text style={styles.status}>{copy.featuresOpen}</Text> : null}
      <View
        accessible
        accessibilityLabel={spoken.filter(Boolean).join(' ')}
        style={styles.readouts}
      >
        <ReadoutCells cells={cells} />
      </View>
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  header: { gap: spacing[2] },
  nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[2] },
  name: { ...uiText('pageTitle'), color: ui.colors.foreground },
  status: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  // Hairlines above and below the readouts: no box (docs/DESIGN.md, boxes are rare).
  readouts: {
    borderTopWidth: UI_BORDER_WIDTH,
    borderBottomWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
  },
}));
