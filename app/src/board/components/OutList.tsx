import { UI_BORDER_WIDTH, UI_RING } from '@huntclub/design';
import { TriangleAlert } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { ICON_SIZE, makeUiStyles, spacing, uiText, useUiTheme } from '../../theme';
import { entryAccessibilityLabel, entryTimeText, type BoardEntry } from '../boardModel';

/** Everyone out, big enough to read from across the clubhouse. Overdue hunters first, outlined in gold. */
export function OutList({ entries }: { entries: readonly BoardEntry[] }) {
  const styles = useStyles();
  const ui = useUiTheme();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>
        Out now ({entries.length})
      </Text>
      {entries.length === 0 ? (
        <Text style={styles.empty}>Nobody is checked in.</Text>
      ) : (
        entries.map((entry) => (
          <View
            key={entry.node}
            accessible
            accessibilityLabel={entryAccessibilityLabel(entry)}
            style={[styles.row, entry.overdue && styles.overdue]}
          >
            <Text style={styles.name}>{entry.name}</Text>
            <Text style={styles.detail}>{entry.place}</Text>
            <View style={styles.timeRow}>
              {entry.overdue ? (
                <TriangleAlert
                  size={ICON_SIZE.lg}
                  color={ui.colors.warning}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                />
              ) : null}
              <Text style={[styles.detail, styles.time, entry.overdue && styles.overdueText]}>
                {entryTimeText(entry)}
              </Text>
            </View>
          </View>
        ))
      )}
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  section: { gap: spacing.md },
  heading: { ...uiText('headline'), color: ui.colors.foreground },
  empty: { ...uiText('pageTitle'), color: ui.colors['muted-foreground'] },
  /** A card per hunter (plate, subtle edge, large radius), as on the phone. */
  row: {
    padding: spacing[5],
    gap: spacing.xs,
    borderRadius: ui.radius.lg,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    backgroundColor: ui.colors.card,
  },
  /** Overdue: thick gold outline and a warning sign, like the full-screen alert. Never red. */
  overdue: { borderColor: ui.colors.warning, borderWidth: UI_RING.width },
  name: { ...uiText('headline'), color: ui.colors.foreground },
  detail: { ...uiText('pageTitle'), color: ui.colors['muted-foreground'] },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  time: { flexShrink: 1 },
  overdueText: { color: ui.colors.warning },
}));
