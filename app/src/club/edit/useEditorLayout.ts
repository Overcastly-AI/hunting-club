import { sheetLayout, type SheetDetent, PILL_BOTTOM } from '@huntclub/design';
import type { LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useEditorSheetLayout } from '../../map/useEditorSheetLayout';
import { spacing } from '../../theme';
import { openMapCross } from './ShapeTools';

/**
 * Where the club map editor's pieces sit: the map below the status bar, the sheet on it
 * (sheetLayout, as the Map tab lays it out), the chrome under the pill and the open map's cross.
 */
export function useEditorLayout(detent: SheetDetent) {
  const insets = useSafeAreaInsets();
  const { size, setSize, short, mapTop, sheetMap, measured, heights, sheet } = useEditorSheetLayout(
    insets,
    detent,
  );
  const onLayout = (e: LayoutChangeEvent) => setSize(e.nativeEvent.layout);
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
