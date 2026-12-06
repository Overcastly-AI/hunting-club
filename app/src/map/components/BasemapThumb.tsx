import { imageryVeil, UI_BORDER_WIDTH, UI_RING } from '@huntclub/design';
import {
  basemapDraws,
  thumbTileUrl,
  TILE_ZOOM_OFFSET,
  type BasemapRow,
  type TileServiceId,
} from '@huntclub/shared';
import { useState } from 'react';
import { Image, Pressable, Text, View, type ImageSourcePropType } from 'react-native';

import { makeUiStyles, opacity, sizes, uiText, useMapPicture } from '../../theme';
import type { CameraView } from '../geo';
import { Badge } from '../../ui';

/**
 * Each basemap's bundled tile (thumbTileUrl), shown when its live tile cannot load. An overlay of
 * a preset (Hybrid's hillshade, contours, roads) has none: with no signal it is left out.
 */
const FALLBACK_TILES: Partial<Record<TileServiceId, ImageSourcePropType>> = {
  aerial: require('@huntclub/shared/assets/basemaps/aerial.jpg'),
  topo: require('@huntclub/shared/assets/basemaps/topo.jpg'),
};

/**
 * A thumbnail (redesign spec 6.4, 6.8): its picture 72 x 48, radius md, a 1 px `--border` edge,
 * its name 13/500 under it, 6 apart. The chosen one has the 2 px `--primary` ring (`UI_RING`) 2 px
 * outside the picture, and its name in `--foreground` (the others' in `--muted-foreground`).
 */
export const BASEMAP_THUMB = { width: 72, height: 48, gap: 6 } as const;

/** Where the thumbnails look: the map's middle, at its tile zoom. */
export type ThumbPlace = { lon: number; lat: number; tileZoom: number };

/** The thumbnails' place for a map's camera (MapLibre's zoom is a level under the tiles'). */
export const thumbPlace = (view: Pick<CameraView, 'center' | 'zoom'>): ThumbPlace => ({
  lon: view.center.lon,
  lat: view.center.lat,
  tileZoom: view.zoom + TILE_ZOOM_OFFSET,
});

/**
 * One USGS tile of a basemap or a preset's overlay under the map's middle (thumbTileUrl), else
 * the basemap's bundled tile once the live one fails (no signal and nothing cached).
 */
function Tile({ service, at, alpha }: { service: TileServiceId; at: ThumbPlace; alpha: number }) {
  const styles = useStyles();
  const uri = thumbTileUrl(service, at.lon, at.lat, at.tileZoom);
  const [failed, setFailed] = useState<string | null>(null);
  const fallback = FALLBACK_TILES[service];
  if (failed === uri && !fallback) return null;
  return (
    <Image
      testID={`basemap-tile-${service}`}
      source={failed === uri ? fallback! : { uri }}
      onError={() => setFailed(uri)}
      resizeMode="cover"
      style={[styles.tile, alpha < 1 && { opacity: alpha }]}
    />
  );
}

type Props = {
  row: BasemapRow;
  at: ThumbPlace;
  onPress: () => void;
};

/**
 * One basemap in the layers sheet: real tiles of what it draws (Hybrid's hillshade, contours and
 * roads over its aerial at the catalog opacity) over its name and whether it works offline; the
 * chosen one ringed.
 */
export function BasemapThumb({ row, at, onPress }: Props) {
  const styles = useStyles();
  const veil = imageryVeil(useMapPicture());
  const { layer, selected, badge } = row;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={layer.label}
      accessibilityValue={{ text: badge.label }}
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
          {basemapDraws(layer).map((draw) => (
            <Tile key={draw.service} service={draw.service} at={at} alpha={draw.opacity} />
          ))}
          {/* Red light: the tiles dimmed under the map's veil, as the map itself draws them. */}
          {veil ? (
            <View
              testID="basemap-veil"
              style={[styles.tile, { backgroundColor: veil.color, opacity: veil.opacity }]}
            />
          ) : null}
        </View>
      </View>
      <Text style={[styles.label, selected && styles.labelOn]}>{layer.label}</Text>
      {/* The rows' badge (Offline or Needs signal), centred under the name. */}
      <View style={styles.badge}>
        <Badge variant={badge.tone} label={badge.label} />
      </View>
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
