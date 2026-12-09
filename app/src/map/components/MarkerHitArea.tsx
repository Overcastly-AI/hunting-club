import { mapChrome, type StandLabelSide } from '@huntclub/design';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { makeUiStyles, sizes } from '../../theme';

/**
 * A marker sits on its point inside a box padded to the 48 px tap minimum, with its label beside
 * it, on the right unless `side` is left (a stand's name can also go under or over it). MapLibre
 * anchors the marker by the box's end of the row (or column); the offset puts the centre of the
 * `box` px box there (the circle, square or your dot) on the point.
 */
export function markerAnchor(
  box: number,
  side: StandLabelSide = 'right',
): { anchor: 'left' | 'right' | 'top' | 'bottom'; offset: [number, number] } {
  return {
    right: { anchor: 'left' as const, offset: [-box / 2, 0] as [number, number] },
    left: { anchor: 'right' as const, offset: [box / 2, 0] as [number, number] },
    below: { anchor: 'top' as const, offset: [0, -box / 2] as [number, number] },
    above: { anchor: 'bottom' as const, offset: [0, box / 2] as [number, number] },
  }[side];
}

/**
 * From a marker's 48 px box edge to its label's box, px, for a marker `marker` px across: the
 * label's near edge `gap` past the marker's (a hunter's `labels.gap`; a stand passes its
 * `labels.standGap`), as the shared label rects have it (negative: inside the box).
 */
export const labelFromBox = (marker: number, gap: number = mapChrome.labels.gap) =>
  marker / 2 + gap - sizes.minTapTarget / 2;

/** Hunters and stands: the centre of the 48 px box on the point. */
export const MARKER_ANCHOR = markerAnchor(sizes.minTapTarget);

/**
 * The box a hunter or stand marker is drawn in (redesign spec 3): padded to the 48 px tap minimum
 * around the 32 px circle or 28 px square, so a gloved thumb can hit it while the map stays
 * readable.
 */
export function MarkerHitArea({ children, testID }: { children: ReactNode; testID?: string }) {
  const styles = useStyles();
  return (
    <View testID={testID} style={styles.hitArea}>
      {children}
    </View>
  );
}

const useStyles = makeUiStyles(() => ({
  hitArea: {
    minWidth: sizes.minTapTarget,
    minHeight: sizes.minTapTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
