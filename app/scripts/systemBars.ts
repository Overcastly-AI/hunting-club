// The system bars in the screenshot driver's shots (scripts/android-screenshots.ts). A phone's
// shots have only the status bar along the top: in gesture navigation the bottom is the app's.
// A large screen (600 dp and wider on its short side, the tablet) adds the launcher's taskbar
// along the bottom: the dock of other apps' icons (Gmail, Chrome, YouTube), drawn by the home
// app, not by the system UI, so it stays over the app in every navigation mode. The driver puts
// the device in gesture navigation and turns off the home apps that draw it before the first
// shot (`systemBarCommands`), then fails the run if a shot still has it (`taskbarOnScreen`).
// The device is the job's throwaway emulator (its snapshot is never saved after the run).
import type { ScreenshotFrame } from '../src/screenshot/passes';

/** The system UI's gesture navigation overlay: no button bar along the bottom. */
export const GESTURE_NAV_OVERLAY = 'com.android.internal.systemui.navbar.gestural';

/**
 * The home app kept on: Settings' FallbackHome, a blank page the system shows when no other home
 * app is on. It draws no taskbar.
 */
export const FALLBACK_HOME_PACKAGE = 'com.android.settings';

/** Android's taskbar shows on screens 600 dp and wider on their short side. */
export const TASKBAR_MIN_DP = 600;

/** Whether a frame is a large screen, where the launcher draws its taskbar. */
export const hasTaskbar = (frame: Pick<ScreenshotFrame, 'widthPx' | 'heightPx' | 'density'>) =>
  (Math.min(frame.widthPx, frame.heightPx) * 160) / frame.density >= TASKBAR_MIN_DP;

/** The adb shell command that lists the home apps (`cmd package query-activities --brief`). */
export const HOME_APPS_QUERY = [
  'cmd',
  'package',
  'query-activities',
  '--brief',
  '-a',
  'android.intent.action.MAIN',
  '-c',
  'android.intent.category.HOME',
] as const;

/**
 * The packages in a `--brief` activity listing ("com.android.launcher3/.uioverlay.Launcher"
 * lines), each once, in order.
 */
export function listedPackages(listing: string): string[] {
  const packages = listing
    .split('\n')
    .map((line) => /^\s*([A-Za-z][\w.]*)\/[\w.$]+\s*$/.exec(line)?.[1])
    .filter((name): name is string => name !== undefined);
  return [...new Set(packages)];
}

/**
 * The adb shell commands, each as its arguments, that clear the bottom of a `frame` shot:
 * gesture navigation always (no button bar, as the phone's shots), and on a large screen the
 * home apps in `homeListing` (HOME_APPS_QUERY) turned off, except FallbackHome, so no taskbar.
 */
export function systemBarCommands(
  frame: Pick<ScreenshotFrame, 'widthPx' | 'heightPx' | 'density'>,
  homeListing: string,
): string[][] {
  const gesture = ['cmd', 'overlay', 'enable-exclusive', '--category', GESTURE_NAV_OVERLAY];
  if (!hasTaskbar(frame)) return [gesture];
  const launchers = listedPackages(homeListing).filter(
    (name) => name !== FALLBACK_HOME_PACKAGE && name !== 'android',
  );
  return [gesture, ...launchers.map((name) => ['pm', 'disable-user', '--user', '0', name])];
}

/**
 * Whether `dumpsys window windows` lists the launcher's taskbar as a window on screen: a
 * "Window{... Taskbar}" block that says isVisible=true or isOnScreen=true.
 */
export function taskbarOnScreen(windows: string): boolean {
  return windows
    .split(/\n(?=\s*Window #\d+ )/)
    .some(
      (block) =>
        /Window #\d+ Window\{[^}]*\bTaskbar\}/.test(block) &&
        /\b(isVisible|isOnScreen)=true\b/.test(block),
    );
}
