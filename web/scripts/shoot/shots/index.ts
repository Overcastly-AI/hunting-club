// Every shot, in the order they run.
import type { Shot } from '../types';
import { CLUB_VIEWPORTS } from '../viewports';
import { ADMIN_SHOTS } from './admin';
import { MY_CLUB_PLACES_SHOTS, MY_CLUB_SHOTS, NO_LINE_SHOTS } from './club';
import { NIGHT_SHOTS } from './night';
import { SHELL_SHOTS } from './shell';
import { TILT_SHOTS } from './tilt';

const ALL_SHOTS: readonly Shot[] = [
  ...SHELL_SHOTS,
  ...MY_CLUB_SHOTS,
  ...NIGHT_SHOTS,
  ...MY_CLUB_PLACES_SHOTS,
  ...ADMIN_SHOTS,
  ...NO_LINE_SHOTS,
  ...TILT_SHOTS,
];
/** Every My club state at CLUB_VIEWPORTS (the shell's own My club shot keeps its own). */
export const SHOTS: readonly Shot[] = ALL_SHOTS.map((shot) =>
  shot.hash === '#/club' && !shot.viewports ? { ...shot, viewports: CLUB_VIEWPORTS } : shot,
);
