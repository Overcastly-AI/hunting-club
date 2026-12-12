import {
  footerLineWidth,
  isShortWindow,
  mapChrome,
  sheetCovers,
  sheetDetentHeights,
  sheetLayout,
  type SheetDetent,
} from '@huntclub/design';
import { useCallback, useState } from 'react';
import { useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useStableValue } from '../hooks/useStableValue';
import { useMeasuredPeek } from './components/DetentSheet';
import { GROUP_WIDTH } from './components/MapControls';

/**
 * Where the Map tab's pieces sit. The map runs under the status bar, down to the tab bar. The
 * sheet sits along the bottom, or on a short window (a phone on its side) as the side sheet,
 * docked bottom left inside the safe area (sheetLayout, as the sheet itself does).
 */
export function useMapScreenLayout(detent: SheetDetent) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  // The screen's own size.
  const [size, setSize] = useState({ width: window.width, height: window.height });
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize({ width, height });
  }, []);
  const mapTop = insets.top;
  const mapHeight = Math.max(0, size.height - mapTop);
  const short = isShortWindow(window.width, window.height);
  const sheetMap = { width: size.width - insets.left - insets.right, height: mapHeight };
  // From the sheet's heights as it draws them: a peek measured taller (checked in, the status
  // on two lines; large text) lifts the footer line and the open map with it.
  const peek = useMeasuredPeek();
  const heights = sheetDetentHeights(mapHeight, 'app', short, peek.measuredPeek);
  const sheet = sheetLayout(sheetMap, detent, 'app', short, heights[detent]);
  // The footer line sits above the peek, or beside a side sheet on the map's bottom.
  const footerAt = sheetLayout(sheetMap, 'peek', 'app', short, heights.peek).footer;
  // What the sheet and its footer line's row take of the map on screen (the rects openMapInsets
  // keeps clear for Fit property): the names and hunters' plates give way to them. Built anew
  // each render, it keeps its identity while it does not move, so the labels are placed again
  // only when it does.
  const covered = useStableValue(sheetCovers(sheet, sheetMap, { x: insets.left, y: mapTop }));
  return {
    insets,
    size,
    onLayout,
    mapTop,
    mapHeight,
    sheetMap,
    peek,
    sheet,
    footerAt,
    /** How wide the footer line, and the slot over it, may run (beside a side sheet, the rest). */
    footerWidth: footerLineWidth(sheetMap.width, footerAt.shift),
    covered,
    /** The room to the icon stack's left, for the pill, its card and the plates under it. */
    pillRoom: sheetMap.width - 3 * mapChrome.inset - GROUP_WIDTH - sheet.pillShift,
  };
}

export type MapScreenLayout = ReturnType<typeof useMapScreenLayout>;
