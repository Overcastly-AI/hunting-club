import { mapChrome } from '@huntclub/design';
import { StyleSheet, View } from 'react-native';

import { colors, mapTextHalo, sizes } from '../../theme';
import { editCopy } from './copy';

const ARM = mapChrome.draw.cross;
const WIDTH = mapChrome.draw.crossWidth;

/**
 * The cross in the middle of the open map (mapChrome.draw.cross, as on the web): where Add
 * corner, Move corner to the cross and Put at the cross put things. A map symbol, so it keeps
 * the map's own ink and halo in both themes, like the scale bar. It takes no taps.
 */
export function Cross({ at }: { at: { x: number; y: number } }) {
  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityLabel={editCopy.cross}
      style={[styles.cross, { left: at.x - ARM, top: at.y - ARM }]}
    >
      <View style={[styles.arm, styles.across]} />
      <View style={[styles.arm, styles.down]} />
    </View>
  );
}

const styles = StyleSheet.create({
  cross: { position: 'absolute', width: ARM * 2, height: ARM * 2 },
  arm: {
    position: 'absolute',
    backgroundColor: colors.text,
    shadowColor: mapTextHalo.textShadowColor,
    shadowOpacity: 1,
    shadowRadius: sizes.mapHaloWidth,
    shadowOffset: { width: 0, height: 0 },
  },
  across: { top: ARM - WIDTH / 2, height: WIDTH, width: ARM * 2 },
  down: { left: ARM - WIDTH / 2, width: WIDTH, height: ARM * 2 },
});
