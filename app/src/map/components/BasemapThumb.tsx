import { UI_BORDER_WIDTH, UI_RING } from '@huntclub/design';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { basemapSwatch, makeUiStyles, opacity, sizes, uiText } from '../../theme';
import type { BasemapView } from '../basemaps';

/** The thumbnail's drawing space, stretched to the picture. */
const W = 100;
const H = 56;

/** A creek across the picture, and two contour lines. */
const CREEK = 'M0 44 C 25 30, 45 52, 70 36 S 100 30, 100 30';
const CONTOURS = ['M0 20 C 30 8, 60 30, 100 14', 'M0 32 C 35 18, 65 42, 100 26'];

/** A little picture of each basemap: aerial timber and a field, a paper topo, or both. */
function Swatch({ view }: { view: BasemapView }) {
  const aerial = view !== 'topo';
  return (
    <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <Rect width={W} height={H} fill={aerial ? basemapSwatch.woods : basemapSwatch.paper} />
      {aerial ? (
        <Path d="M58 8 L92 12 L88 40 L60 36 Z" fill={basemapSwatch.field} />
      ) : (
        <Path d="M0 0 H44 C 40 20, 20 30, 0 34 Z" fill={basemapSwatch.paperWoods} />
      )}
      <Path
        d={CREEK}
        fill="none"
        stroke={aerial ? basemapSwatch.water : basemapSwatch.topoWater}
        strokeWidth={3}
      />
      {view === 'aerial'
        ? null
        : CONTOURS.map((d) => (
            <Path
              key={d}
              d={d}
              fill="none"
              stroke={view === 'hybrid' ? basemapSwatch.hybridContour : basemapSwatch.contour}
              strokeWidth={1}
            />
          ))}
    </Svg>
  );
}

/**
 * A thumbnail (redesign spec 6.4, 6.8): its picture 72 x 48, radius 6, a 1 px `--border` edge,
 * its name 13/500 under it, 6 apart. The chosen one has a 2 px `--primary` ring 2 px outside the
 * picture, and its name in `--foreground` (the others' in `--muted-foreground`).
 */
export const BASEMAP_THUMB = {
  width: 72,
  height: 48,
  radius: 6,
  gap: 6,
  ring: 2,
  offset: 2,
} as const;

type Props = { view: BasemapView; label: string; selected: boolean; onPress: () => void };

/** One basemap in the layers sheet: its picture over its name; the chosen one ringed in primary. */
export function BasemapThumb({ view, label, selected, onPress }: Props) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.thumb, pressed && styles.pressed]}
    >
      <View testID="basemap-ring" style={[styles.ring, selected && styles.ringOn]}>
        <View
          style={styles.picture}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          <Swatch view={view} />
        </View>
      </View>
      <Text style={[styles.label, selected && styles.labelOn]}>{label}</Text>
    </Pressable>
  );
}

/** The chosen one's ring: 2 px, 2 px out (the ring's own size). */
const { width: RING, offset: OFFSET } = UI_RING;

const useStyles = makeUiStyles((ui) => ({
  // The label 6 below the picture: the ring's room is part of that.
  thumb: {
    minHeight: sizes.minTapTarget,
    alignItems: 'center',
    gap: BASEMAP_THUMB.gap - RING - OFFSET,
  },
  pressed: { opacity: opacity.pressed },
  // The ring's room is always there (transparent when not chosen), so choosing moves nothing.
  ring: {
    padding: OFFSET,
    borderWidth: RING,
    borderColor: 'transparent',
    borderRadius: ui.radius.md + RING + OFFSET,
  },
  ringOn: { borderColor: ui.colors.primary },
  picture: {
    width: BASEMAP_THUMB.width,
    height: BASEMAP_THUMB.height,
    borderRadius: ui.radius.md,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    overflow: 'hidden',
  },
  label: { ...uiText('tabLabel'), color: ui.colors['muted-foreground'] },
  labelOn: { color: ui.colors.foreground },
}));
