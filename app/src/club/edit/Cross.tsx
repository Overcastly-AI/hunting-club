import { mapChrome } from '@huntclub/design';
import { View } from 'react-native';

import { makeUiStyles, mapMarkHalo, mapPictureOf } from '../../theme';
import { editCopy } from './copy';

const ARM = mapChrome.draw.cross;
const WIDTH = mapChrome.draw.crossWidth;

/**
 * The cross in the middle of the open map (mapChrome.draw.cross, as on the web): where Add
 * corner, Move corner to the cross and Put at the cross put things. A map symbol, so it keeps
 * the map's own ink and halo (red light's reds in red light), like the scale bar. It takes no taps.
 */
export function Cross({ at }: { at: { x: number; y: number } }) {
  const styles = useStyles();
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

const useStyles = makeUiStyles((ui) => ({
  cross: { position: 'absolute', width: ARM * 2, height: ARM * 2 },
  arm: {
    position: 'absolute',
    backgroundColor: mapPictureOf(ui).text,
    ...mapMarkHalo(mapPictureOf(ui)),
  },
  across: { top: ARM - WIDTH / 2, height: WIDTH, width: ARM * 2 },
  down: { left: ARM - WIDTH / 2, width: WIDTH, height: ARM * 2 },
}));
