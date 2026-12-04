import { UI_BORDER_WIDTH, UI_RING } from '@huntclub/design';
import { TriangleAlert } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { ICON_SIZE, makeUiStyles, spacing, tabularNums, uiText, useUiTheme } from '../../theme';
import { entryAccessibilityLabel, entryTimeText, type BoardEntry } from '../boardModel';

/**
 * Everyone out, big enough to read from across the clubhouse. Overdue hunters first, outlined in
 * gold. Each card is two lines, the name with the time beside it over where they are, so three
 * people out and the open stands under them fit a landscape tablet (1280 x 800) without a scroll.
 */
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
            <View testID="out-entry-head" style={styles.head}>
              <Text style={styles.name}>{entry.name}</Text>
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
            <Text style={styles.detail}>{entry.place}</Text>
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
    paddingHorizontal: spacing[5],
    paddingVertical: spacing.md,
    gap: spacing.xs,
    borderRadius: ui.radius.lg,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    backgroundColor: ui.colors.card,
  },
  /** Overdue: thick gold outline and a warning sign, like the full-screen alert. Never red. */
  overdue: { borderColor: ui.colors.warning, borderWidth: UI_RING.width },
  /** The name, and the time at the far end of its line (under it where both do not fit). */
  head: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: spacing.md,
  },
  name: { ...uiText('headline'), color: ui.colors.foreground, flexShrink: 1 },
  detail: { ...uiText('pageTitle'), color: ui.colors['muted-foreground'] },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  time: { flexShrink: 1, ...tabularNums },
  overdueText: { color: ui.colors.warning },
}));
