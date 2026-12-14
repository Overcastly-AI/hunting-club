import { UI_BORDER_WIDTH, UI_RING } from '@huntclub/design';
import { Text, View } from 'react-native';

import { useLiveRegion } from '../../components/announce';
import { MeshDot } from '../../map/components/MeshDot';
import { type MeshTone } from '../../map/meshStatus';
import { makeUiStyles, spacing, uiText } from '../../theme';

/** The board radio's link, big enough to read from across the room. */
export function LinkBanner({ text, tone }: { text: string; tone: MeshTone }) {
  const styles = useStyles();
  return (
    <View
      accessible
      accessibilityLabel={text}
      {...useLiveRegion(tone === 'ok' ? undefined : text)}
      style={[styles.banner, tone !== 'ok' && styles.warning]}
    >
      <MeshDot tone={tone} size={DOT_SIZE} />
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
  text: { ...uiText('pageTitle'), color: ui.colors.foreground, flexShrink: 1 },
}));
