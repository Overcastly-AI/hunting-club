// Takes the app's screenshots on a running Android emulator (.github/workflows/app-screenshots.yml).
// Expects the debug build installed and Metro serving the app with EXPO_PUBLIC_SCREENSHOT_MODE=1
// on port 8081. For each pass (src/screenshot/shots.ts SCREENSHOT_PASSES: upright in the dark and
// daylight themes, then on its side) it turns the phone, sets its density and appearance,
// restarts the app with the Expo dev client's menu and Tools button off, opens each shot by deep
// link and saves `adb exec-out screencap -p` (streamed to the file: a PNG is over Node's 1 MB
// sync buffer, scripts/adb.ts). Each shot's caption goes to captions.txt beside the PNGs; a map
// shot's caption has its chrome coverage, measured on the screen's real layout
// (src/screenshot/coverage.ts). It takes every shot, then fails if any shot showed the dev
// client, a measured map shot had no coverage or a budgeted one was over the budget.
//
//   cd app && node ../scripts/run-ts.mjs scripts/android-screenshots.ts <out-dir>
import { APP_ID, URL_SCHEME } from '@huntclub/shared/app';
import { pngSize } from '@huntclub/design/pngSize';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import {
  chromeCoverage,
  coverageProblem,
  devClientOnScreen,
  devMenuOpen,
  dumpRects,
  MAP_TEST_ID,
  shotCaption,
} from '../src/screenshot/coverage';
import { SCREENSHOT_HERE } from '../src/screenshot/sample';
import {
  CAPTIONS_FILE,
  SCREENSHOT_FRAME,
  SCREENSHOT_PASSES,
  SCREENSHOT_THEMES,
  shotFile,
  shotUrl,
  type ScreenshotFrame,
} from '../src/screenshot/shots';
import { adb, screencap } from './adb';
import { devClientLaunchUrl } from './devClient';

const OUT = resolve(process.argv[2] ?? 'screenshots');
const METRO_PORT = 8081;
/** First start: the dev build fetches the whole bundle from Metro. */
const FIRST_LOAD_MS = Number(process.env.FIRST_LOAD_MS ?? 120_000);
/** Later starts (bundle cached) and each deep link (the map's tiles load). */
const LOAD_MS = Number(process.env.LOAD_MS ?? 30_000);
const SETTLE_MS = Number(process.env.SETTLE_MS ?? 8_000);
/** Tries at closing a dev menu that opened anyway (Back), and the wait after each. */
const DEV_MENU_TRIES = 3;
const DEV_MENU_WAIT_MS = 3_000;

const shell = (...args: string[]) => adb('shell', ...args);
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const view = (url: string) =>
  shell('am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', `'${url}'`, APP_ID);

const LAYOUT_DUMP = '/sdcard/hc-layout.xml';

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * The screen's layout (`uiautomator dump`), or null when it cannot be read (best effort; the
 * reason is logged). uiautomator exits 0 even when it writes nothing (for example "ERROR: could
 * not get idle state." while the screen keeps changing), so its own words are the reason.
 */
function layoutDump(): string | null {
  let said = '';
  try {
    // Removed first, so a failed dump never reads the previous shot's layout.
    shell('rm', '-f', LAYOUT_DUMP);
    said = shell('uiautomator', 'dump', LAYOUT_DUMP).trim();
    // `adb shell` (not exec-out) so a missing file fails instead of reading cat's error as XML.
    const xml = shell('cat', LAYOUT_DUMP);
    if (!xml.includes('<hierarchy')) throw new Error(`not a layout: ${xml.slice(0, 200)}`);
    return xml;
  } catch (error) {
    console.warn(`  layout dump failed: ${said ? `${said} / ` : ''}${message(error)}`);
    return null;
  }
}

/** Fails the run at the first shot that is not its pass's frame, rather than after all of them. */
function checkFrame(file: string, frame: ScreenshotFrame) {
  const { width, height } = pngSize(readFileSync(file));
  const { widthPx, heightPx } = frame;
  if (width !== widthPx || height !== heightPx)
    throw new Error(
      `${file} is ${width}x${height} px, not the ${widthPx}x${heightPx} frame: ` +
        "check the AVD's display (scripts/avd-frame.ts, the workflow's pre-emulator-launch-script)" +
        ' and the rotation',
    );
}

/**
 * Turns the phone for the frame (auto-rotate off, then its rotation) and sets its density: the
 * AVD's own upright, `wm density` on its side (SCREENSHOT_LANDSCAPE_FRAME).
 */
function setFrame(frame: ScreenshotFrame) {
  shell('settings', 'put', 'system', 'accelerometer_rotation', '0');
  shell('settings', 'put', 'system', 'user_rotation', String(frame.rotation));
  if (frame.density === SCREENSHOT_FRAME.density) shell('wm', 'density', 'reset');
  else shell('wm', 'density', String(frame.density));
}

/**
 * Opens the dev build on the local Metro with the dev client's menu, tour and Tools button off
 * (scripts/devClient.ts). If its menu opens anyway, Back closes it; the run stops if it stays.
 */
async function launch(waitMs: number) {
  shell('am', 'force-stop', APP_ID);
  view(devClientLaunchUrl(URL_SCHEME, `http://localhost:${METRO_PORT}`));
  await sleep(waitMs);
  if (!shell('pidof', APP_ID).trim()) throw new Error('The app is not running after launch');
  for (let i = 0; i < DEV_MENU_TRIES; i++) {
    const dump = layoutDump();
    if (dump === null || !devMenuOpen(dump)) return;
    console.warn(`  the dev menu is open (${devClientOnScreen(dump).join(', ')}): Back`);
    shell('input', 'keyevent', 'KEYCODE_BACK');
    await sleep(DEV_MENU_WAIT_MS);
  }
  throw new Error('The Expo dev menu is still open after Back');
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  adb('reverse', `tcp:${METRO_PORT}`, `tcp:${METRO_PORT}`);
  // The 390 dp frame is the AVD's own display (scripts/avd-frame.ts; a `wm size` override on the
  // stock AVD came out 1170x1920), so clear any override; checkFrame checks each shot. And the
  // phone in the sample property, in its own time zone.
  shell('wm', 'size', 'reset');
  shell('service', 'call', 'alarm', '3', 's16', 'America/Chicago');
  adb('emu', 'geo', 'fix', String(SCREENSHOT_HERE.lon), String(SCREENSHOT_HERE.lat));
  // Answered up front, so no permission prompt covers a shot.
  for (const permission of ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'POST_NOTIFICATIONS'])
    shell('pm', 'grant', APP_ID, `android.permission.${permission}`);

  const captions: string[] = [];
  const problems: string[] = [];
  let first = true;
  for (const { theme, frame, shots } of SCREENSHOT_PASSES) {
    setFrame(frame);
    shell('cmd', 'uimode', 'night', SCREENSHOT_THEMES[theme]);
    await launch(first ? FIRST_LOAD_MS : LOAD_MS);
    first = false;
    for (const shot of shots) {
      view(shotUrl(shot));
      await sleep(SETTLE_MS);
      const name = shotFile(shot, theme, frame);
      const file = join(OUT, name);
      screencap(file);
      checkFrame(file, frame);
      // Every shot's layout, for the dev client check and a map shot's coverage.
      const dump = layoutDump();
      const devClient = dump === null ? [] : devClientOnScreen(dump);
      if (devClient.length)
        problems.push(`${name}: the Expo dev client on screen (${devClient.join(', ')})`);
      const coverage = 'coverage' in shot ? shot.coverage : undefined;
      const measured = coverage === 'budget' || coverage === 'report';
      const report = measured && dump !== null ? chromeCoverage(dump, frame.widthDp) : null;
      if (measured && dump !== null && report === null) {
        const ids = [...dumpRects(dump).keys()];
        console.warn(
          `  no '${MAP_TEST_ID}' box in the layout; resource-ids on screen: ${ids.join(', ') || 'none'}`,
        );
      }
      const problem = coverageProblem(coverage, report);
      if (problem) problems.push(`${name}: ${problem}`);
      const caption = shotCaption(shot.caption, coverage, report);
      captions.push(`${name}: ${caption}, ${theme}`);
      console.log(`${file}\n  ${caption}`);
    }
  }
  writeFileSync(join(OUT, CAPTIONS_FILE), `${captions.join('\n')}\n`);
  if (problems.length) throw new Error(['The shots are not clean:', ...problems].join('\n  '));
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
