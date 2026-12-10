// What the Android screenshot job captures (.github/workflows/app-screenshots.yml, driven by
// scripts/android-screenshots.ts): the screens, how a deep link opens each, the themes, the
// frames (the phone upright and on its side, and the clubhouse board's wall tablet) and the file
// names. Plain data, so the Node driver and the app read the same list.
import {
  IPHONE_15_SCREEN,
  type AppThemePreference,
  type CoverageCheck,
  type SheetDetent,
} from '@huntclub/design';
import {
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  LOCATION_POLICY_LABELS,
  switchOverlay,
  yourClubSees,
  zoneOccupiedLabel,
  type Bounds,
  type LayerChoices,
} from '@huntclub/shared';
import { URL_SCHEME } from '@huntclub/shared/app';
import { SAMPLE_CLUB_ID, SAMPLE_PROPERTY } from '@huntclub/shared/sample';

import type { ChatOpening } from '../chat/ChatScreen';
import { CHAT_ROUTE } from '../chat/routes';
import { CHECK_IN_ROUTE } from '../checkin/routes';
import type { EditorOpening } from '../club/edit/ClubMapEditor';
import { clubPackTitle } from '../club/mapPacks';
import { BOARD_ROUTE, CLUB_MAP_ROUTE, CLUB_TAB_ROUTE, SIGN_IN_ROUTE } from '../club/routes';
import type { RequestedPanel } from '../map/MapScreen';
import { advancedRadioCopy } from '../settings/advancedRadioCopy';
import { ADVANCED_RADIO_ROUTE } from '../settings/routes';
import { SCREENSHOT_CHECK_IN_STAND, SCREENSHOT_DM, SCREENSHOT_ZONE_ONLY } from './sample';
import { SHOT_PARAM } from './shotParam';

/**
 * Words a shot must show (a node's whole text in its layout dump), so a shot fed by the sample
 * data cannot pass while showing an empty state: the run fails without them.
 */
export interface ShotCheck {
  onScreen?: string;
}

/**
 * How a shot's map chrome coverage is held (CoverageCheck: to the budget, or reported only), or
 * `panel`: not measured, because the panel is a window of its own in front of the map and
 * `uiautomator dump` reads only the window in front.
 */
export type ShotCoverage = CoverageCheck | 'panel';

/**
 * One map state: checked in or not, the sheet's detent (peek unless set), an open panel, the
 * basemap and overlays (the defaults unless set), whether Dale's shared line from the direct
 * chat is on the map ("From chat with Dale B.") and whether the club is under Zone only (our
 * check-in and Dale's share only the zone: sample.ts SCREENSHOT_ZONE_ONLY).
 */
export interface MapShotState {
  checkedIn?: boolean;
  zoneOnly?: boolean;
  /** What the map frames in the open map (beside or above the sheet); else where it opens. */
  frame?: Bounds;
  detent?: SheetDetent;
  panel?: RequestedPanel;
  layers?: LayerChoices;
  chatShapes?: boolean;
}

/** Public land on (its legend chip folded on the map), over the default Aerial. */
const PUBLIC_LAND_ON = switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true);
/** Hybrid with public land and water on: the Layers sheet with overlays on, each row's opacity. */
const HYBRID_WITH_OVERLAYS = switchOverlay(chooseBasemap(PUBLIC_LAND_ON, 'hybrid'), 'water', true);

/**
 * The map's states the UI Director reviews (docs/DESIGN.md "Map chrome"): at rest, checked in,
 * the sheet at each detent, Ask for a Hand open, Layers open, its Saved on this phone page with
 * the club's map pack (the public site's map pack picture) and Log a harvest open (its harvest
 * log picture), each with the caption that goes with its file and how its coverage is held. At
 * rest the sheet is at peek too: sheet-peek names that state for the detent set. The raised sheet is over the budget by design (reported, as on
 * the web). The app has no drawing mode on the Map tab; drawing is the club map editor's.
 */
export const MAP_SHOTS = {
  map: { state: {}, caption: 'Map at rest', coverage: 'budget' },
  'checked-in': {
    state: { checkedIn: true },
    caption: 'Map, checked in at a stand',
    coverage: 'budget',
  },
  // A Zone only club (Location privacy): the half sheet says what the club sees of us, and Dale's
  // zone, framed above the sheet, is shaded as occupied with his name, never his dot; his stand
  // shows open (his check-in names none). The sheet is raised, so reported.
  'zone-only': {
    state: { checkedIn: true, zoneOnly: true, detent: 'half', frame: SCREENSHOT_ZONE_ONLY.frame },
    caption: `A ${LOCATION_POLICY_LABELS.zone} club, checked in: "${yourClubSees(SCREENSHOT_ZONE_ONLY.mine)}", and "${zoneOccupiedLabel(SCREENSHOT_ZONE_ONLY.hunter.zone, [SCREENSHOT_ZONE_ONLY.hunter.name])}" shaded on the map`,
    coverage: 'report',
    // The map sheet's own line (MapBottomSheet), in the shared words.
    onScreen: yourClubSees(SCREENSHOT_ZONE_ONLY.mine),
  },
  'sheet-peek': { state: { detent: 'peek' }, caption: 'Sheet at peek', coverage: 'budget' },
  'sheet-half': { state: { detent: 'half' }, caption: 'Sheet half open', coverage: 'report' },
  'sheet-full': {
    state: { detent: 'full' },
    caption: 'Sheet full open: the club name and Show less; no pill, stack or footer',
    coverage: 'report',
  },
  'ask-for-hand': {
    state: { checkedIn: true, panel: 'askForHand' },
    caption: 'Ask for a Hand open, checked in',
    coverage: 'panel',
  },
  layers: { state: { panel: 'layers' }, caption: 'Layers open', coverage: 'panel' },
  'map-pack': {
    state: { panel: 'savedMaps' },
    caption: "Layers, Saved on this phone: the club's map pack, downloaded",
    coverage: 'panel',
    // The Saved on this phone page's row for the club's map pack (LayersSheet): "Club map, Oak
    // Ridge Hunt Club", the sample property it covers.
    onScreen: clubPackTitle({ propertyName: SAMPLE_PROPERTY.name }),
  },
  'log-harvest': {
    state: { checkedIn: true, panel: 'harvest' },
    caption: 'Log a harvest open, checked in',
    coverage: 'panel',
  },
  'public-land': {
    state: { layers: PUBLIC_LAND_ON },
    caption: 'Public land on: its legend folded to one line, not a right to hunt',
    coverage: 'budget',
  },
  'layers-overlays': {
    state: { panel: 'layers', layers: HYBRID_WITH_OVERLAYS },
    caption: 'Layers open on Hybrid, with public land and water on',
    coverage: 'panel',
  },
  'chat-shapes': {
    state: { chatShapes: true },
    caption: `A direct chat's shared line on the map: From chat with ${SCREENSHOT_DM.name}`,
    coverage: 'budget',
  },
} as const satisfies Record<
  string,
  { state: MapShotState; caption: string; coverage: ShotCoverage } & ShotCheck
>;
export type MapShotName = keyof typeof MAP_SHOTS;

/** The state a map shot's `shot` param names; none for any other value. */
export const mapShotState = (shot: string | undefined): MapShotState | undefined =>
  shot !== undefined && shot in MAP_SHOTS ? MAP_SHOTS[shot as MapShotName].state : undefined;

/**
 * The club map editor as the sample club's admin (PRs 128 and 134): at rest (on Hybrid, with its
 * Layers, Find me and Search group), then each editor it opens as an admin reaches it (the
 * property line, a new stand at the cross, the North 40 zone), all held to the budget as the
 * web's editors are; and Search for a place open (a panel over the map, reported only).
 */
export const EDITOR_SHOTS = {
  editor: {
    opening: null,
    caption: 'Club map editor at rest on Hybrid: the property, zones and stands, with place names',
    coverage: 'budget',
  },
  'editor-line': {
    opening: { kind: 'property' },
    caption: 'Club map editor: the property',
    coverage: 'budget',
  },
  'editor-stand': {
    opening: { kind: 'stand' },
    caption: 'Club map editor: placing a new stand at the cross',
    coverage: 'budget',
  },
  'editor-zone': {
    opening: { kind: 'zone', name: SAMPLE_PROPERTY.zones.north.name },
    caption: `Club map editor: the ${SAMPLE_PROPERTY.zones.north.name} zone`,
    coverage: 'budget',
  },
  'editor-search': {
    opening: { kind: 'search' },
    caption: 'Club map editor: Search for a place, to find the land',
    coverage: 'panel',
  },
} as const satisfies Record<
  string,
  { opening: EditorOpening | null; caption: string; coverage: ShotCoverage }
>;
export type EditorShotName = keyof typeof EDITOR_SHOTS;

/** What an editor shot's `shot` param opens the editor on; none at rest or for any other value. */
export const editorShotOpening = (shot: string | undefined): EditorOpening | undefined =>
  shot !== undefined && shot in EDITOR_SHOTS
    ? (EDITOR_SHOTS[shot as EditorShotName].opening ?? undefined)
    : undefined;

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

/**
 * Chat in Dale's direct thread (the sample's shared line): with its Share on map menu open, and
 * with his shape's bubble.
 */
export const CHAT_SHOTS = {
  'chat-share-menu': {
    opening: { peer: SCREENSHOT_DM.node, attaching: true },
    caption: `Chat with ${SCREENSHOT_DM.name}: the Share on map menu open`,
  },
  'chat-shape': {
    opening: { peer: SCREENSHOT_DM.node, attaching: false },
    caption: `Chat with ${SCREENSHOT_DM.name}: his shared line, with Show on map`,
  },
} as const satisfies Record<string, { opening: ChatOpening; caption: string }>;
export type ChatShotName = keyof typeof CHAT_SHOTS;

/** The direct thread a chat shot opens on; none for any other value. */
export const chatShotOpening = (shot: string | undefined): ChatOpening | undefined =>
  shot !== undefined && shot in CHAT_SHOTS ? CHAT_SHOTS[shot as ChatShotName].opening : undefined;

const chatShot = <N extends ChatShotName>(name: N) =>
  ({
    name,
    path: `${CHAT_ROUTE}?${SHOT_PARAM}=${name}`,
    caption: CHAT_SHOTS[name].caption,
  }) as const;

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
  { name: 'check-in', path: CHECK_IN_ROUTE, caption: 'Check In' },
  // The Club tab as a settings list (app/src/ui ListGroup and ListRow), signed in as the admin.
  {
    name: 'club',
    path: CLUB_TAB_ROUTE,
    caption:
      'Club tab, signed in as the admin: the club header (name, role, features), then grouped rows',
  },
  { name: 'sign-in', path: SIGN_IN_ROUTE, caption: 'Club sign-in: Field, Input and Button' },
  editorShot('editor'),
  editorShot('editor-line'),
  editorShot('editor-stand'),
  editorShot('editor-zone'),
  editorShot('editor-search'),
] as const;

/**
 * Red light (Settings → Theme, WP7): the Map at rest, checked in and with Ask for a Hand open, the
 * Club tab's settings and Advanced radio settings, so the night theme is seen on the map and off it.
 */
export const RED_LIGHT_SHOTS = [
  mapShot('map'),
  mapShot('checked-in'),
  mapShot('ask-for-hand'),
  mapShot('layers'),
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

/**
 * The phone's appearance for each theme (`adb shell cmd uimode night <value>`). The app is on
 * System for dark and daylight; red light is the app's own choice, over a dark phone.
 */
export const SCREENSHOT_THEMES = { dark: 'yes', daylight: 'no', red: 'yes' } as const;
export type ScreenshotTheme = keyof typeof SCREENSHOT_THEMES;

/** The app's Theme choice in each theme's pass, set by each shot's deep link (`APP_THEME_PARAM`). */
export const SCREENSHOT_APP_THEMES = {
  dark: 'system',
  daylight: 'system',
  red: 'red',
} as const satisfies Record<ScreenshotTheme, AppThemePreference>;

/** The deep link's param the screenshot mode sets the app's Theme choice from. */
export const APP_THEME_PARAM = 'appTheme';

/** The app's Theme choice a deep link sets in screenshot mode; none when it names none. */
export function appThemeOfLink(url: string): AppThemePreference | undefined {
  const value = new RegExp(`[?&]${APP_THEME_PARAM}=([a-z]+)`).exec(url)?.[1];
  return (Object.values(SCREENSHOT_APP_THEMES) as string[]).includes(value ?? '')
    ? (value as AppThemePreference)
    : undefined;
}

/** The emulators the job runs, one AVD each (scripts/avd-frame.ts gives it its display). */
export const SCREENSHOT_DEVICES = ['phone', 'tablet'] as const;
export type ScreenshotDevice = (typeof SCREENSHOT_DEVICES)[number];

/**
 * A frame the shots are taken in: the device (in the file names), the screen in px, its density,
 * its width in dp (in the file names, and the coverage budget's width) and how the device is
 * turned (`user_rotation`: 0 as it stands, 1 on its left side).
 */
export interface ScreenshotFrame {
  device: ScreenshotDevice;
  widthPx: number;
  heightPx: number;
  density: number;
  widthDp: number;
  rotation: 0 | 1;
}

/**
 * The design's 390-wide phone frame: 1170 x 2532 px at density 480 (3x) is 390 x 844 dp, the
 * iPhone-sized frame the mockups and the web's phone shots use. It is the AVD's own display
 * (scripts/avd-frame.ts).
 */
export const SCREENSHOT_FRAME = {
  device: 'phone',
  widthPx: 1170,
  heightPx: 2532,
  density: 480,
  widthDp: 390,
  rotation: 0,
} as const satisfies ScreenshotFrame;

/** dp across `px` at `density`. */
const dpAt = (px: number, density: number) => (px * 160) / density;

/**
 * The whole density (`wm density`) that brings a `widthPx` x `heightPx` screen nearest to
 * `widthDp` x `heightDp`: the one with the smallest error on the worse side.
 */
export function densityFor(
  px: { widthPx: number; heightPx: number },
  dp: { width: number; height: number },
): number {
  const error = (density: number) =>
    Math.max(
      Math.abs(dpAt(px.widthPx, density) - dp.width),
      Math.abs(dpAt(px.heightPx, density) - dp.height),
    );
  const exact = [(px.widthPx * 160) / dp.width, (px.heightPx * 160) / dp.height];
  const candidates = exact.flatMap((d) => [Math.floor(d), Math.ceil(d)]);
  return candidates.reduce((best, d) => (error(d) < error(best) ? d : best));
}

/**
 * The phone on its side: the AVD's display turned (2532 x 1170 px) at the density that makes it
 * an iPhone 15 on its side, 852 x 393 dp, within a dp (an exact 852 x 393 would need a 2556 x
 * 1179 px display, and a `wm size` override does not give the AVD a larger screen).
 */
const SIDEWAYS_PX = { widthPx: SCREENSHOT_FRAME.heightPx, heightPx: SCREENSHOT_FRAME.widthPx };
export const SCREENSHOT_LANDSCAPE_FRAME: ScreenshotFrame = {
  device: 'phone',
  ...SIDEWAYS_PX,
  density: densityFor(SIDEWAYS_PX, {
    width: IPHONE_15_SCREEN.height,
    height: IPHONE_15_SCREEN.width,
  }),
  widthDp: IPHONE_15_SCREEN.height,
  rotation: 1,
};

/**
 * The clubhouse board's wall tablet (docs/SPEC.md: a landscape tablet): a 10-inch tablet's
 * 1280 x 800 dp, landscape as it stands, as 1920 x 1200 px at density 240 (1.5x). It is the
 * tablet AVD's own display (scripts/avd-frame.ts tablet), as the phone frame is the phone's.
 */
export const SCREENSHOT_TABLET_FRAME = {
  device: 'tablet',
  widthPx: 1920,
  heightPx: 1200,
  density: 240,
  widthDp: 1280,
  rotation: 0,
} as const satisfies ScreenshotFrame;

/** Each device's own display: its AVD is made with it, and a pass in it needs no `wm density`. */
export const DEVICE_FRAMES = {
  phone: SCREENSHOT_FRAME,
  tablet: SCREENSHOT_TABLET_FRAME,
} as const satisfies Record<ScreenshotDevice, ScreenshotFrame>;

/** One pass: the app relaunched in a theme and frame, then each of its shots. */
export interface ScreenshotPass {
  theme: ScreenshotTheme;
  frame: ScreenshotFrame;
  shots: readonly ScreenshotShot[];
}

/**
 * The phone upright in both themes, then on its side in the dark (as the web's phones on their
 * side), then upright in red light; the tablet's board in both themes. Each device's passes run on its own emulator.
 */
export const SCREENSHOT_PASSES: readonly ScreenshotPass[] = [
  { theme: 'dark', frame: SCREENSHOT_FRAME, shots: SCREENSHOT_SHOTS },
  { theme: 'daylight', frame: SCREENSHOT_FRAME, shots: SCREENSHOT_SHOTS },
  { theme: 'dark', frame: SCREENSHOT_LANDSCAPE_FRAME, shots: LANDSCAPE_SHOTS },
  { theme: 'red', frame: SCREENSHOT_FRAME, shots: RED_LIGHT_SHOTS },
  { theme: 'dark', frame: SCREENSHOT_TABLET_FRAME, shots: TABLET_SHOTS },
  { theme: 'daylight', frame: SCREENSHOT_TABLET_FRAME, shots: TABLET_SHOTS },
];

/** A device's passes, on its emulator. */
export const devicePasses = (device: ScreenshotDevice) =>
  SCREENSHOT_PASSES.filter((pass) => pass.frame.device === device);

/** The deep link that opens a shot: huntclub:///chat. */
export const shotUrl = (shot: ScreenshotShot) => `${URL_SCHEME}://${shot.path}`;

/** The deep link that opens a shot in a pass, with the app's Theme choice for its theme. */
export const passShotUrl = (shot: ScreenshotShot, theme: ScreenshotTheme) =>
  `${shotUrl(shot)}${shot.path.includes('?') ? '&' : '?'}${APP_THEME_PARAM}=${SCREENSHOT_APP_THEMES[theme]}`;

/** Named like the web's shots: phone-map-390-dark.png, phone-map-852-dark.png, tablet-board-1280-dark.png. */
export const shotFile = (
  shot: ScreenshotShot,
  theme: ScreenshotTheme,
  frame: ScreenshotFrame = SCREENSHOT_FRAME,
) => `${frame.device}-${shot.name}-${frame.widthDp}-${theme}.png`;

/** Each file's caption, one line per shot, beside the PNGs in the artifact. */
export const CAPTIONS_FILE = 'captions.txt';
