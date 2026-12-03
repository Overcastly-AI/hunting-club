import { UI_BORDER_WIDTH, UI_RING } from '@huntclub/design';
import { Text, View } from 'react-native';

import { MESH_TONE_COLOR, type MeshTone } from '../../map/meshStatus';
import { makeUiStyles, spacing, uiText, useUiTheme } from '../../theme';

/** The board radio's link, big enough to read from across the room. */
export function LinkBanner({ text, tone }: { text: string; tone: MeshTone }) {
  const ui = useUiTheme();
  const styles = useStyles();
  return (
    <View
      accessible
      accessibilityLabel={text}
      accessibilityLiveRegion={tone === 'ok' ? 'none' : 'polite'}
      style={[styles.banner, tone !== 'ok' && styles.warning]}
    >
      <View style={[styles.dot, { backgroundColor: ui.colors[MESH_TONE_COLOR[tone]] }]} />
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

const DOT_SIZE = 20;

const useStyles = makeUiStyles((ui) => ({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: ui.control.hit,
    paddingHorizontal: spacing[5],
    paddingVertical: spacing.sm,
    borderRadius: ui.radius.lg,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    backgroundColor: ui.colors.card,
  },
  /** Link down or mesh quiet: gold outline, never red. */
  warning: { borderWidth: UI_RING.width, borderColor: ui.colors.warning },
  dot: { width: DOT_SIZE, height: DOT_SIZE, borderRadius: DOT_SIZE / 2 },
  text: { ...uiText('pageTitle'), color: ui.colors.foreground, flexShrink: 1 },
}));
