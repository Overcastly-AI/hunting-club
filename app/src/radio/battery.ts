import type { BatteryView } from '@huntclub/mesh';
import { describeAge } from '@huntclub/shared';

import { radioCopy } from './copy';

/** A radio's battery in words: "Battery 80%", "Charging or plugged in", "Battery unknown", plus its age once stale. */
export function batteryText(view: BatteryView): string {
  const { info } = radioCopy;
  const reading =
    view.kind === 'percent'
      ? info.battery(view.percent)
      : view.kind === 'powered'
        ? info.powered
        : info.batteryUnknown;
  return view.staleMs === undefined
    ? reading
    : info.batteryAsOf(reading, describeAge(view.staleMs).short);
}
