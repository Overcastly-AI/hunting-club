import { joinMeta } from '@huntclub/design';
import { Text, View } from 'react-native';

import type { ClubStand } from '../../checkin/placement';
import { OPEN_STAND } from '../../map/labels';
import { makeUiStyles, spacing, uiText } from '../../theme';

/** Club stands nobody is in, listed apart from the hunters. */
export function OpenStandsList({ stands }: { stands: readonly ClubStand[] }) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>
        {OPEN_STAND} stands ({stands.length})
      </Text>
      {stands.length === 0 ? (
        <Text style={styles.empty}>No open stands.</Text>
      ) : (
        <Text style={styles.list}>{joinMeta(stands.map((stand) => stand.name))}</Text>
      )}
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  section: { gap: spacing.sm },
  heading: { ...uiText('headline'), color: ui.colors.foreground },
  empty: { ...uiText('pageTitle'), color: ui.colors['muted-foreground'] },
  list: { ...uiText('pageTitle'), color: ui.colors.foreground },
}));
