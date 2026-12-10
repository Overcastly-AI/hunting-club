// The map's scale bar, for the app (React Native) and the web admin (DOM): the longest round
// length that fits the caller's room, and how it reads. Each caller only draws it.

import { FEET_PER_METRE, FEET_PER_MILE } from './units';

/**
 * Scale bar lengths a hunter reads at a glance, in feet, shortest first: 500 ft at hunting
 * zooms in the app, down to 50 ft in the web admin's narrow footer bar.
 */
export const SCALE_STEPS_FEET = [
  50,
  100,
  200,
  500,
  1000,
  2000,
  FEET_PER_MILE / 2,
  FEET_PER_MILE,
  2 * FEET_PER_MILE,
  5 * FEET_PER_MILE,
  10 * FEET_PER_MILE,
  25 * FEET_PER_MILE,
] as const;

export interface ScaleBar {
  /** Length on screen, in the caller's units (px or points). */
  length: number;
  /** "500 ft", "½ mi", "1 mi". */
  label: string;
}

/** "500 ft" under half a mile, then "½ mi", "1 mi", "2 mi". */
export function scaleBarLabel(feet: number): string {
  if (feet < FEET_PER_MILE / 2) return `${feet.toLocaleString('en-US')} ft`;
  if (feet === FEET_PER_MILE / 2) return '½ mi';
  return `${feet / FEET_PER_MILE} mi`;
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
