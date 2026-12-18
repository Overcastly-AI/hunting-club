// The editor sheet over the map (useEditorSheetLayout): the map inside the safe area, the sheet at
// its detent as sheetLayout lays it out, and a new screen size taken in.
import { isShortWindow, sheetDetentHeights, sheetLayout, type SheetDetent } from '@huntclub/design';
import { act, renderHook } from '@testing-library/react-native';

import { ON_ITS_SIDE, turnPhone, UPRIGHT, type Phone } from '../../test-utils/mapScreenModules';
import { useEditorSheetLayout } from '../useEditorSheetLayout';

jest.mock(
  'react-native/Libraries/Utilities/useWindowDimensions',
  () => jest.requireActual('../../test-utils/mapScreenModules').windowDimensions,
);

/** The sheet sheetLayout gives the map inside `phone`'s safe area, at `detent`. */
function expectedSheet(phone: Phone, detent: SheetDetent) {
  const { insets } = phone;
  const map = {
    width: phone.width - insets.left - insets.right,
    height: phone.height - insets.top - insets.bottom,
  };
  const short = isShortWindow(phone.width, phone.height);
  const heights = sheetDetentHeights(map.height, 'editor', short, 0);
  return { map, short, sheet: sheetLayout(map, detent, 'editor', short, heights[detent]) };
}

afterEach(() => turnPhone(UPRIGHT));

it.each([
  ['upright', UPRIGHT, 'half'],
  ['on its side', ON_ITS_SIDE, 'peek'],
] as const)('lays the sheet out inside the safe area, %s', async (_, phone, detent) => {
  turnPhone(phone);
  const hook = await renderHook(() => useEditorSheetLayout(phone.insets, detent));
  const { map, short, sheet } = expectedSheet(phone, detent);
  expect(hook.result.current).toMatchObject({ mapTop: phone.insets.top, sheetMap: map, short });
  expect(hook.result.current.sheet).toEqual(sheet);
});

it('takes in a new screen size, never a map below zero', async () => {
  const hook = await renderHook(() => useEditorSheetLayout(UPRIGHT.insets, 'peek'));
  await act(() => hook.result.current.setSize({ width: 40, height: 60 }));
  expect(hook.result.current.size).toEqual({ width: 40, height: 60 });
  expect(hook.result.current.sheetMap).toEqual({ width: 40, height: 0 });
});
