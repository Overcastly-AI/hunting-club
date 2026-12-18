// The map's scale bar, for the app (React Native) and the web admin (DOM): the longest round
// length that fits the caller's room, and how it reads. Each caller only draws it.

import { FEET_PER_METRE, FEET_PER_MILE } from '../units';

/**
 * Scale bar lengths a hunter reads at a glance, in feet, shortest first: 500 ft at hunting
 * zooms in the app, down to 50 ft in the web admin's narrow footer bar, and up to 5,000 mi, so
 * the whole world in view (the app's MapLibre zoom 0, the web's VIEW_ZOOM.min) still has a bar.
 * Each step is at most 2.5 times the one before (1-2-5, and 10 to 25 mi), so the longest step
 * that fits is never shorter than SCALE_BAR_MIN_SHARE of the room (UI Director's review of #367,
 * 2026-12-11: zoomed right out, the web's bar was a 2.5 px stub beside "25 mi").
 */
export const SCALE_STEPS_FEET = [
  50,
  100,
  200,
  500,
  1000,
  2000,
  FEET_PER_MILE / 2,
  ...[1, 2, 5, 10, 25, 50, 100, 200, 500, 1000, 2000, 5000].map((miles) => miles * FEET_PER_MILE),
] as const;

/**
 * The shortest a scale bar is drawn, as a share of its room: one over the steps' largest rise
 * (2.5, 10 to 25 mi: 0.4). Wherever a step fits, the longest that does is at least this long.
 */
export const SCALE_BAR_MIN_SHARE = Math.min(
  ...SCALE_STEPS_FEET.slice(1).map((feet, i) => SCALE_STEPS_FEET[i]! / feet),
);

export interface ScaleBar {
  /** Length on screen, in the caller's units (px or points). */
  length: number;
  /** "500 ft", "½ mi", "1 mi". */
  label: string;
}

/** "500 ft" under half a mile, then "½ mi", "1 mi", "2 mi", "1,000 mi". */
export function scaleBarLabel(feet: number): string {
  if (feet < FEET_PER_MILE / 2) return `${feet.toLocaleString('en-US')} ft`;
  if (feet === FEET_PER_MILE / 2) return '½ mi';
  return `${(feet / FEET_PER_MILE).toLocaleString('en-US')} mi`;
}

/**
 * The longest step whose bar fits within `maxLength`, given the ground metres per screen unit
 * (the shortest step when none fits).
 */
export function scaleBar(metresPerUnit: number, maxLength: number): ScaleBar {
  const lengthOf = (feet: number) => feet / FEET_PER_METRE / metresPerUnit;
  const feet =
    [...SCALE_STEPS_FEET].reverse().find((step) => lengthOf(step) <= maxLength) ??
    SCALE_STEPS_FEET[0];
  return { length: lengthOf(feet), label: scaleBarLabel(feet) };
}
