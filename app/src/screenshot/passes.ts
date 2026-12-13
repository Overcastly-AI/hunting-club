// The screenshot job's passes (shots.ts lists the shots): the themes, the frames (the phone upright
// and on its side, and the clubhouse board's wall tablet), the deep links and the file names.
import { IPHONE_15_SCREEN, type AppThemePreference } from '@huntclub/design';
import { URL_SCHEME } from '@huntclub/shared/app';

import {
  LANDSCAPE_SHOTS,
  RED_LIGHT_SHOTS,
  SCREENSHOT_SHOTS,
  TABLET_SHOTS,
  type ScreenshotShot,
} from './shots';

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
