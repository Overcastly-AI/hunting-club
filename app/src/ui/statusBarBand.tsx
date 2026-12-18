import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeUiStyles, useUiTheme } from '../theme';

/**
 * The theme's band behind the phone's status bar (`ui.statusBarBand`: ember in red light, none
 * otherwise), exactly the top safe-area inset tall, on iOS as on Android (edge to edge). Drawn
 * over the screen, never in its layout, so nothing moves when the theme changes, and it takes no
 * touches and says nothing to screen readers. Mounted once over the app's stack (AppStack) and
 * once in each Modal (Sheet, AlertScreen, the dialog), whose windows draw over the app's own.
 */
export function StatusBarBand() {
  const styles = useStyles();
  const { statusBarBand } = useUiTheme();
  const { top } = useSafeAreaInsets();
  if (statusBarBand === null || top === 0) return null;
  return (
    <View
      testID="status-bar-band"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.band, { height: top }]}
    />
  );
}

const useStyles = makeUiStyles((ui) => ({
  band: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: ui.statusBarBand ?? undefined,
  },
}));
