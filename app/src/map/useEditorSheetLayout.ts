import { isShortWindow, sheetDetentHeights, sheetLayout, type SheetDetent } from '@huntclub/design';
import { useState } from 'react';
import { useWindowDimensions } from 'react-native';
import type { EdgeInsets } from 'react-native-safe-area-context';

import { useMeasuredPeek } from './components/DetentSheet';

/**
 * The editor sheet over a map below the status bar (the club map editor, Share on map): the
 * screen's size, the map inside the safe area, and the sheet at its detent (sheetLayout, as the
 * sheet itself lays it out), from the sheet's heights as it draws them (a peek measured taller is
 * never cut).
 */
export function useEditorSheetLayout(insets: EdgeInsets, detent: SheetDetent) {
  const window = useWindowDimensions();
  const [size, setSize] = useState({ width: window.width, height: window.height });
  const short = isShortWindow(window.width, window.height);
  const mapTop = insets.top;
  const sheetMap = {
    width: Math.max(0, size.width - insets.left - insets.right),
    height: Math.max(0, size.height - mapTop - insets.bottom),
  };
  const measured = useMeasuredPeek();
  const heights = sheetDetentHeights(sheetMap.height, 'editor', short, measured.measuredPeek);
  const sheet = sheetLayout(sheetMap, detent, 'editor', short, heights[detent]);
  return { size, setSize, short, mapTop, sheetMap, measured, heights, sheet };
}
