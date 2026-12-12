/**
 * Where things sit on the Share on map screen: the map under the safe area, the editor sheet at
 * its detent, the cross in the open map, and the ground under the cross.
 */
import { isShortWindow, sheetDetentHeights, sheetLayout, type SheetDetent } from '@huntclub/design';
import type { ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { useState } from 'react';
import { useWindowDimensions, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openMapCross, openMapPadding } from '../club/edit/ShapeTools';
import type { MapFrame } from '../club/edit/useMapDrag';
import { PROPERTY_FIT_PAD } from '../map/clubGround';
import { useMeasuredPeek } from '../map/components/DetentSheet';
import { cameraViewOf, groundPoint, type CameraView } from '../map/geo';

export function useShareShapeFrame() {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [detent, setDetent] = useState<SheetDetent>('peek');
  const [view, setView] = useState<CameraView | null>(null);
  const [size, setSize] = useState({ width: window.width, height: window.height });
  const frame: MapFrame | null = view ? { view, size } : null;
  const short = isShortWindow(window.width, window.height);
  const mapTop = insets.top;
  const sheetMap = {
    width: Math.max(0, size.width - insets.left - insets.right),
    height: Math.max(0, size.height - mapTop - insets.bottom),
  };
  // From the sheet's heights as it draws them (a peek measured taller is never cut).
  const measured = useMeasuredPeek();
  const heights = sheetDetentHeights(sheetMap.height, 'editor', short, measured.measuredPeek);
  const sheet = sheetLayout(sheetMap, detent, 'editor', short, heights[detent]);
  const cross = openMapCross(sheetMap, sheet, { top: mapTop, left: insets.left });
  const atCross = frame ? groundPoint(cross, frame.view, frame.size) : null;
  // The open map (openMapPadding): a ground opens fitted in it.
  const openPadding = openMapPadding(sheet, PROPERTY_FIT_PAD, {
    top: mapTop,
    right: insets.right,
    bottom: insets.bottom,
    left: insets.left,
  });
  const onRegionDidChange = (event: NativeSyntheticEvent<ViewStateChangeEvent>) =>
    setView(cameraViewOf(event.nativeEvent));
  const layout = { insets, mapTop, sheetMap, sheet, cross, atCross, openPadding, frame };
  return { ...layout, detent, setDetent, setSize, measured, onRegionDidChange };
}

export type ShareShapeFrame = ReturnType<typeof useShareShapeFrame>;
