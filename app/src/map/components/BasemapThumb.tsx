import { UI_BORDER_WIDTH, UI_RING, uiControl } from '@huntclub/design';
import { mapStyleThumb, type BasemapRow } from '@huntclub/shared';
import { Image, Pressable, Text, View } from 'react-native';

import { makeUiStyles, opacity, sizes, uiText } from '../../theme';
import { BASEMAP_THUMBS } from '../basemapThumbs';
import { useSurfacePictureTheme } from '../mapStyleTheme';
import { Badge } from '../../ui';

/**
 * A thumbnail (redesign spec 6.4, 6.8): its picture the shared `basemapThumb` size (96 x 64, as
 * the web's), radius md, a 1 px `--border` edge, its name 13/500 under it, 6 apart. The chosen one
 * has the 2 px `--primary` ring (`UI_RING`) 2 px outside the picture, and its name in
 * `--foreground` (the others' in `--muted-foreground`).
 */
export const BASEMAP_THUMB = {
  width: uiControl.basemapThumbWidth.touch,
  height: uiControl.basemapThumbHeight.touch,
  gap: 6,
} as const;

type Props = {
  row: BasemapRow;
  onPress: () => void;
};

/**
 * One map style in the layers sheet (the shared MAP_STYLES: Night Scout and Red light by name): a
 * still render of it in the app's theme (the shared `mapStyleThumb`, drawn by
 * web/scripts/basemap-thumbs.ts: Topo is Night Scout in the dark, everything is red light's reds
 * in red light and on Red light's surfaces: `useSurfacePictureTheme`), bundled so it shows with no signal, over its name
 * and whether it works offline; the chosen one ringed.
 */
export function BasemapThumb({ row, onPress }: Props) {
  const styles = useStyles();
  const theme = useSurfacePictureTheme();
  const { style, selected, badge } = row;
  const thumb = mapStyleThumb(style, theme);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={style.label}
      {...(badge ? { accessibilityValue: { text: badge.label } } : {})}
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
          <Image
            testID={`basemap-thumb-${thumb}`}
            source={BASEMAP_THUMBS[thumb]!}
            resizeMode="cover"
            style={styles.tile}
          />
        </View>
      </View>
      <Text style={[styles.label, selected && styles.labelOn]}>{style.label}</Text>
      {/* The rows' badge (Offline or Needs signal), centred under the name. */}
      {badge ? (
        <View style={styles.badge}>
          <Badge variant={badge.tone} label={badge.label} />
        </View>
      ) : null}
    </Pressable>
  );
}

/** The chosen one's ring: 2 px, 2 px out (the ring's own size). */
const { width: RING, offset: OFFSET } = UI_RING;

const useStyles = makeUiStyles((ui) => ({
  // The label 6 below the picture: the ring's room is part of that.
  thumb: {
    minHeight: sizes.minTapTarget,
    minWidth: BASEMAP_THUMB.width + 2 * (RING + OFFSET),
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
    backgroundColor: ui.colors.muted,
    overflow: 'hidden',
  },
  tile: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  label: { ...uiText('tabLabel'), color: ui.colors['muted-foreground'] },
  labelOn: { color: ui.colors.foreground },
  badge: { alignItems: 'center' },
}));
