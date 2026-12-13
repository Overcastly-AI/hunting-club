import {
  isShortWindow,
  sheetDetentHeights,
  sheetLayout,
  type SheetDetent,
  PILL_BOTTOM,
} from '@huntclub/design';
import { useState } from 'react';
import { useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMeasuredPeek } from '../../map/components/DetentSheet';
import { spacing } from '../../theme';
import { openMapCross } from './ShapeTools';

/**
 * Where the club map editor's pieces sit: the map below the status bar, the sheet on it
 * (sheetLayout, as the Map tab lays it out), the chrome under the pill and the open map's cross.
 */
export function useEditorLayout(detent: SheetDetent) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [size, setSize] = useState({ width: window.width, height: window.height });
  const onLayout = (e: LayoutChangeEvent) => setSize(e.nativeEvent.layout);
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
  const peekLayout = sheetLayout(sheetMap, 'peek', 'editor', short, heights.peek);
  // The icon group and the search plate sit under the pill.
  const chromeTop = mapTop + PILL_BOTTOM + spacing.sm;
  // The open map (openMapPadding): the editor fits the property into it, the cross at its middle.
  const safe = { top: mapTop, right: insets.right, bottom: insets.bottom, left: insets.left };
  const cross = openMapCross(sheetMap, sheet, { top: mapTop, left: insets.left });
  return {
    insets,
    size,
    onLayout,
    mapTop,
    sheetMap,
    measured,
    sheet,
    peekLayout,
    chromeTop,
    safe,
    cross,
  };
}

export type EditorLayout = ReturnType<typeof useEditorLayout>;
