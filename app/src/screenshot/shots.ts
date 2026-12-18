// What the Android screenshot job captures (.github/workflows/app-screenshots.yml, driven by
// scripts/android-screenshots.ts): the screens and how a deep link opens each (shotStates.ts has
// the state each opens on; passes.ts the themes, frames and file names). Plain data, so the Node
// driver and the app read the same list.
import { SAMPLE_CLUB_ID } from '@huntclub/shared/sample';

import { CHAT_ROUTE } from '../chat/routes';
import { CHECK_IN_ROUTE } from '../checkin/routes';
import { BOARD_ROUTE, CLUB_MAP_ROUTE, CLUB_TAB_ROUTE, SIGN_IN_ROUTE } from '../club/routes';
import { ONBOARDING_ROUTE } from '../onboarding/routes';
import { PAIR_RADIO_ROUTE } from '../radio/routes';
import { advancedRadioCopy } from '../settings/advancedRadioCopy';
import { ADVANCED_RADIO_ROUTE } from '../settings/routes';
import { SCREENSHOT_CHECK_IN_STAND } from './sample';
import { SHOT_PARAM } from './shotParam';

import {
  CHAT_SHOTS,
  type ChatShotName,
  EDITOR_SHOTS,
  type EditorShotName,
  MAP_SHOTS,
  type MapShotName,
  type ShotCheck,
} from './shotStates';

const mapShot = <N extends MapShotName>(name: N) => {
  const shot: (typeof MAP_SHOTS)[MapShotName] & ShotCheck = MAP_SHOTS[name];
  return {
    name,
    path: `/?${SHOT_PARAM}=${name}`,
    caption: shot.caption,
    coverage: shot.coverage,
    ...(shot.onScreen ? { onScreen: shot.onScreen } : {}),
  } as const;
};

const editorShot = <N extends EditorShotName>(name: N) =>
  ({
    name,
    path: `${CLUB_MAP_ROUTE}?clubId=${SAMPLE_CLUB_ID}&${SHOT_PARAM}=${name}`,
    caption: EDITOR_SHOTS[name].caption,
    coverage: EDITOR_SHOTS[name].coverage,
  }) as const;

const chatShot = <N extends ChatShotName>(name: N) =>
  ({
    name,
    path: `${CHAT_ROUTE}?${SHOT_PARAM}=${name}`,
    caption: CHAT_SHOTS[name].caption,
  }) as const;

/** Check In, in every upright pass: daylight, dark and red light. */
const CHECK_IN_SHOT = {
  name: 'check-in',
  path: CHECK_IN_ROUTE,
  caption: 'Check In: 54 tall mode tiles and slide, the slide on its plate',
} as const;

/** The upright passes' shots. The editor's come last: the screens before them are tabs. */
export const SCREENSHOT_SHOTS = [
  mapShot('map'),
  mapShot('checked-in'),
  // Before a map shot, which puts the club back on Exact before Check In is shot.
  mapShot('zone-only'),
  mapShot('sheet-peek'),
  mapShot('sheet-half'),
  mapShot('sheet-full'),
  mapShot('ask-for-hand'),
  mapShot('layers'),
  mapShot('map-pack'),
  mapShot('log-harvest'),
  mapShot('public-land'),
  mapShot('layers-overlays'),
  mapShot('chat-shapes'),
  { name: 'chat', path: CHAT_ROUTE, caption: 'Chat' },
  chatShot('chat-share-menu'),
  chatShot('chat-shape'),
  CHECK_IN_SHOT,
  // The Club tab as a settings list (app/src/ui ListGroup and ListRow), signed in as the admin.
  {
    name: 'club',
    path: CLUB_TAB_ROUTE,
    caption:
      'Club tab, signed in as the admin: the club identity header (name, role, readouts), then grouped rows',
  },
  {
    name: 'sign-in',
    path: SIGN_IN_ROUTE,
    caption: 'Club sign-in: the mark over its contours, the reassurance and Send code',
  },
  // The first run (Design, 2026-12-17): the welcome and Pair your radio, each with the three setup steps.
  {
    name: 'onboarding',
    path: ONBOARDING_ROUTE,
    caption: 'Welcome: the mark and the radio setup steps',
  },
  { name: 'pair-radio', path: PAIR_RADIO_ROUTE, caption: 'Pair your radio: the setup steps' },
  editorShot('editor'),
  editorShot('editor-line'),
  editorShot('editor-stand'),
  editorShot('editor-zone'),
  editorShot('editor-search'),
] as const;

/**
 * Red light (Settings → Theme, WP7): the Map at rest, checked in and with Ask for a Hand open,
 * Check In, the Club tab's settings and Advanced radio settings, so the night theme is seen on the
 * map and off it.
 */
export const RED_LIGHT_SHOTS = [
  mapShot('map'),
  mapShot('checked-in'),
  mapShot('ask-for-hand'),
  mapShot('layers'),
  // Design and UI Director, review of PR 556: Check In in red light, as the Club tab is.
  CHECK_IN_SHOT,
  {
    name: 'club',
    path: CLUB_TAB_ROUTE,
    caption: 'Club tab: the settings list',
  },
  { name: 'advanced', path: ADVANCED_RADIO_ROUTE, caption: advancedRadioCopy.title },
] as const;

/** The phone on its side (the short window, docs/DESIGN.md "Map chrome" 4): the map at rest and half open. */
export const LANDSCAPE_SHOTS = [mapShot('map'), mapShot('sheet-half')] as const;

/**
 * The clubhouse board (docs/SPEC.md screen 6) as it runs on its wall tablet: the sample club's
 * map and everyone out, from the board's own stand-in radio (screenshot/mode.tsx standInBoard).
 * Its open stand (Big Oak Ladder) is listed only from the board's radio, so the shot checks for it.
 */
export const TABLET_SHOTS = [
  {
    name: 'board',
    path: BOARD_ROUTE,
    caption: 'Clubhouse board on a wall tablet: the map, everyone out and the open stands',
    onScreen: SCREENSHOT_CHECK_IN_STAND.name,
  },
] as const;

export type ScreenshotShot =
  | (typeof SCREENSHOT_SHOTS)[number]
  | (typeof LANDSCAPE_SHOTS)[number]
  | (typeof RED_LIGHT_SHOTS)[number]
  | (typeof TABLET_SHOTS)[number];
