// A plain-data value built anew each render keeps its identity while its contents are the same,
// so the Map tab's labels are placed again only when the rects the sheet covers move.
import { renderHook } from '@testing-library/react-native';

import { useStableValue } from '../useStableValue';

type Rect = { x: number; y: number; width: number; height: number };
const rects = (y: number): Rect[] => [{ x: 0, y, width: 100, height: 50 }];

it('keeps the same object while the contents are the same, and a new one when they change', async () => {
  const hook = await renderHook(({ value }: { value: Rect[] }) => useStableValue(value), {
    initialProps: { value: rects(10) },
  });
  const first = hook.result.current;
  expect(first).toEqual(rects(10));

  await hook.rerender({ value: rects(10) });
  expect(hook.result.current).toBe(first);

  await hook.rerender({ value: rects(20) });
  expect(hook.result.current).not.toBe(first);
  expect(hook.result.current).toEqual(rects(20));
});
