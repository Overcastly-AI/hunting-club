// Hunters' name labels are placed again on a clock tick only when their "heard" words change.
import { MINUTE_MS, SECOND_MS } from '@huntclub/shared';
import { renderHook } from '@testing-library/react-native';

import { NOW } from '../../test-utils/mapFixtures';
import { hunterLabelDetail } from '../mapLabels';
import { useLabelNow } from '../usePlacedLabels';

const dale = { heardAt: NOW - 2 * MINUTE_MS };

it('keeps the time labels were placed at until a hunter’s heard words change', async () => {
  const hunters = [dale];
  const hook = await renderHook(({ now }: { now: number }) => useLabelNow(hunters, now), {
    initialProps: { now: NOW },
  });
  expect(hook.result.current).toBe(NOW);

  // Ten seconds on: "2 min" all the same, so nothing is placed again.
  const tick = NOW + 10 * SECOND_MS;
  expect(hunterLabelDetail(dale, tick)).toBe(hunterLabelDetail(dale, NOW));
  await hook.rerender({ now: tick });
  expect(hook.result.current).toBe(NOW);

  // A minute on, the words change: placed at the new time.
  const later = NOW + MINUTE_MS;
  expect(hunterLabelDetail(dale, later)).not.toBe(hunterLabelDetail(dale, NOW));
  await hook.rerender({ now: later });
  expect(hook.result.current).toBe(later);
});

it('takes the time at once for new hunters', async () => {
  const hook = await renderHook(
    ({ hunters, now }: { hunters: { heardAt: number }[]; now: number }) =>
      useLabelNow(hunters, now),
    {
      initialProps: { hunters: [dale], now: NOW },
    },
  );
  const tick = NOW + 10 * SECOND_MS;
  await hook.rerender({ hunters: [dale, { heardAt: NOW }], now: tick });
  expect(hook.result.current).toBe(tick);
});
