import { mapChrome } from '@huntclub/design';
import { View } from 'react-native';

import { makeUiStyles, mapMarkHalo, sizes, spacing, uiText } from '../../theme';
import { mapScaleBar } from '../geo';
import { useStylePicture } from '../mapStyleTheme';
import { HaloText } from './HaloText';

/** The gap between the bar and its length. */
export const SCALE_LABEL_GAP = spacing.xs;

/** The translucent backing round the bar and its length (mapChrome.scale.backing). */
export const SCALE_BACKING = mapChrome.scale.backing;

/**
 * Distance scale for the current view, its length beside it on one line; 500 ft at hunting zooms.
 * Both sit on the translucent `backing` of the map style's picture (`useStylePicture`, never the
 * app's theme), so they read where place labels run under them.
 */
export function ScaleBar({ lat, zoom }: { lat: number; zoom: number }) {
  const styles = useStyles();
  const picture = useStylePicture();
  const { length, label } = mapScaleBar(lat, zoom);
  const ink = { backgroundColor: picture.text };
  return (
    <View
      accessible
      accessibilityLabel={`Scale: bar is ${label}`}
      style={[styles.container, { backgroundColor: picture.backing }]}
    >
      <View
        style={[styles.bar, { width: length, borderColor: picture.text }, mapMarkHalo(picture)]}
      >
        <View style={[styles.tick, styles.left, ink]} />
        <View style={[styles.tick, styles.right, ink]} />
      </View>
      <HaloText picture={picture} style={styles.label}>
        {label}
      </HaloText>
    </View>
  );
}

const useStyles = makeUiStyles(() => ({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: SCALE_LABEL_GAP,
    // The backing grows round the bar and its length, leaving them where they were drawn.
    padding: SCALE_BACKING.pad,
    marginLeft: -SCALE_BACKING.pad,
    marginBottom: -SCALE_BACKING.pad,
    borderRadius: SCALE_BACKING.radius,
  },
  bar: { height: sizes.scaleBarTick, borderBottomWidth: sizes.hairline },
  tick: { position: 'absolute', bottom: 0, width: sizes.hairline, height: sizes.scaleBarTick },
  left: { left: 0 },
  right: { right: 0 },
  label: uiText('mapDetail'),
}));
