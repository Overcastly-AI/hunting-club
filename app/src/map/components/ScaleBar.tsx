import { mapChrome } from '@huntclub/design';
import { View } from 'react-native';

import { makeUiStyles, mapMarkHalo, mapPictureOf, sizes, spacing, uiText } from '../../theme';
import { mapScaleBar } from '../geo';
import { HaloText } from './HaloText';

/** The gap between the bar and its length. */
export const SCALE_LABEL_GAP = spacing.xs;

/** The translucent backing round the bar and its length (mapChrome.scale.backing). */
export const SCALE_BACKING = mapChrome.scale.backing;

/**
 * Distance scale for the current view, its length beside it on one line; 500 ft at hunting zooms.
 * Both sit on the picture's translucent `backing`, so they read where place labels run under them.
 */
export function ScaleBar({ lat, zoom }: { lat: number; zoom: number }) {
  const styles = useStyles();
  const { length, label } = mapScaleBar(lat, zoom);
  return (
    <View accessible accessibilityLabel={`Scale: bar is ${label}`} style={styles.container}>
      <View style={[styles.bar, { width: length }]}>
        <View style={[styles.tick, styles.left]} />
        <View style={[styles.tick, styles.right]} />
      </View>
      <HaloText style={styles.label}>{label}</HaloText>
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: SCALE_LABEL_GAP,
    // The backing grows round the bar and its length, leaving them where they were drawn.
    padding: SCALE_BACKING.pad,
    marginLeft: -SCALE_BACKING.pad,
    marginBottom: -SCALE_BACKING.pad,
    borderRadius: SCALE_BACKING.radius,
    backgroundColor: mapPictureOf(ui).backing,
  },
  bar: {
    height: sizes.scaleBarTick,
    borderBottomWidth: sizes.hairline,
    borderColor: mapPictureOf(ui).text,
    ...mapMarkHalo(mapPictureOf(ui)),
  },
  tick: {
    position: 'absolute',
    bottom: 0,
    width: sizes.hairline,
    height: sizes.scaleBarTick,
    backgroundColor: mapPictureOf(ui).text,
  },
  left: { left: 0 },
  right: { right: 0 },
  label: uiText('mapDetail'),
}));
