import { mapChrome } from '@huntclub/design';
import { View } from 'react-native';

import { useStylePicture } from '../../map/mapStyleTheme';
import { makeUiStyles, mapMarkHalo } from '../../theme';
import { editCopy } from './copy';

const ARM = mapChrome.draw.cross;
const WIDTH = mapChrome.draw.crossWidth;

/**
 * The cross in the middle of the open map (mapChrome.draw.cross, as on the web): where Add
 * corner, Move corner to the cross and Put at the cross put things. A map symbol, so it keeps
 * the map style's ink and halo (`useStylePicture`: Red light's reds), like the scale bar. It takes no taps.
 */
export function Cross({ at }: { at: { x: number; y: number } }) {
  const styles = useStyles();
  const picture = useStylePicture();
  const ink = { backgroundColor: picture.text, ...mapMarkHalo(picture) };
  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityLabel={editCopy.cross}
      style={[styles.cross, { left: at.x - ARM, top: at.y - ARM }]}
    >
      <View style={[styles.arm, styles.across, ink]} />
      <View style={[styles.arm, styles.down, ink]} />
    </View>
  );
}

const useStyles = makeUiStyles(() => ({
  cross: { position: 'absolute', width: ARM * 2, height: ARM * 2 },
  arm: { position: 'absolute' },
  across: { top: ARM - WIDTH / 2, height: WIDTH, width: ARM * 2 },
  down: { left: ARM - WIDTH / 2, width: WIDTH, height: ARM * 2 },
}));
