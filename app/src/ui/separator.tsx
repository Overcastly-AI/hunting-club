import { UI_BORDER_WIDTH } from '@huntclub/design';
import { View } from 'react-native';

import { makeUiStyles } from '../theme';

/** Separator, ported from packages/ui: a 1 px hairline in `--border`. Decorative. */
export function Separator({
  orientation = 'horizontal',
}: {
  orientation?: 'horizontal' | 'vertical';
}) {
  const styles = useStyles();
  return (
    <View
      importantForAccessibility="no"
      accessibilityElementsHidden
      style={[styles.line, orientation === 'horizontal' ? styles.horizontal : styles.vertical]}
    />
  );
}

const useStyles = makeUiStyles((ui) => ({
  line: { backgroundColor: ui.colors.border, flexShrink: 0 },
  horizontal: { height: UI_BORDER_WIDTH, alignSelf: 'stretch' },
  vertical: { width: UI_BORDER_WIDTH, alignSelf: 'stretch' },
}));
