// Takes the app's screenshots on a running Android emulator (.github/workflows/app-screenshots.yml).
// Expects the debug build installed and Metro serving the app with EXPO_PUBLIC_SCREENSHOT_MODE=1
// on port 8081, on the device's AVD (phone or tablet, scripts/avd-frame.ts). It first puts the
// committed sample map pack where the app keeps club map packs (the screenshot mode saves it as
// the sample club's pack). For each of the device's passes (src/screenshot/shots.ts
// SCREENSHOT_PASSES: the phone upright in the dark and daylight themes, then on its side, then
// upright in red light; the tablet's clubhouse board in both themes) it turns the device, sets its
// density and appearance (each shot's link also sets the app's Theme choice for the pass),
// restarts the app with the Expo dev client's menu and Tools button off (gesture navigation, and
// on the tablet the launcher's taskbar off, scripts/systemBars.ts), opens each shot by deep
// link and saves `adb exec-out screencap -p` (streamed to the file: a PNG is over Node's 1 MB
// sync buffer, scripts/adb.ts). Each shot's caption goes to captions.txt beside the PNGs; a map
// shot's caption has its chrome coverage, measured on the screen's real layout
// (src/screenshot/coverage.ts). It takes every shot, then fails if any shot showed the dev
// client or the launcher's taskbar, a measured map shot had no coverage, a budgeted one was over
// the budget or a shot lacked the words it must show (its `onScreen`).
//
//   cd app && node ../scripts/run-ts.mjs scripts/android-screenshots.ts <out-dir> [phone|tablet]
import { APP_ID, URL_SCHEME } from '@huntclub/shared/app';
import { SAMPLE_PACK_ARCHIVE, SAMPLE_PACK_ID } from '@huntclub/shared/sample';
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
  textOnScreen,
} from '../src/screenshot/coverage';
import { CLUB_MAP_PACK_FOLDER, clubMapPackFileName } from '../src/club/mapPacks';
import { SCREENSHOT_HERE } from '../src/screenshot/sample';
import {
  CAPTIONS_FILE,
  DEVICE_FRAMES,
  devicePasses,
  passShotUrl,
  SCREENSHOT_DEVICES,
  SCREENSHOT_THEMES,
  shotFile,
  type ScreenshotDevice,
  type ScreenshotFrame,
} from '../src/screenshot/passes';
import { adb, screencap } from './adb';
import { devClientLaunchUrl } from './devClient';
import { HOME_APPS_QUERY, systemBarCommands, taskbarOnScreen } from './systemBars';

const OUT = resolve(process.argv[2] ?? 'screenshots');
const DEVICE = (process.argv[3] ?? 'phone') as ScreenshotDevice;
if (!SCREENSHOT_DEVICES.includes(DEVICE)) {
  console.error(`device must be one of ${SCREENSHOT_DEVICES.join(', ')}, not ${DEVICE}`);
  process.exit(2);
}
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
 * Turns the device for the frame (auto-rotate off, then its rotation) and sets its density: the
 * AVD's own (DEVICE_FRAMES) as it stands, `wm density` on its side (SCREENSHOT_LANDSCAPE_FRAME).
 */
function setFrame(frame: ScreenshotFrame) {
  shell('settings', 'put', 'system', 'accelerometer_rotation', '0');
  shell('settings', 'put', 'system', 'user_rotation', String(frame.rotation));
  if (frame.density === DEVICE_FRAMES[frame.device].density) shell('wm', 'density', 'reset');
  else shell('wm', 'density', String(frame.density));
}

/**
 * Clears the bottom of the device's shots (scripts/systemBars.ts): gesture navigation, and on the
 * tablet the launcher's taskbar off, so no button bar or other apps' icons show; done at the
 * capture, never cropped later. Each command is logged; the shots are checked for the taskbar.
 */
function hideSystemBars(device: ScreenshotDevice) {
  for (const command of systemBarCommands(DEVICE_FRAMES[device], shell(...HOME_APPS_QUERY))) {
    console.log(`  ${command.join(' ')}`);
    shell(...command);
  }
}

/** Whether the launcher's taskbar is on screen (`dumpsys window windows`; best effort). */
function taskbarShown(): boolean {
  try {
    return taskbarOnScreen(shell('dumpsys', 'window', 'windows'));
  } catch (error) {
    console.warn(`  taskbar not checked: ${message(error)}`);
    return false;
  }
}

/** Where the archive is copied through on the device (adb can write here; the app can't). */
const PACK_STAGING = '/data/local/tmp/hc-sample-pack.pmtiles';

/**
 * Puts the committed sample map pack (web/sample-pack, @huntclub/shared/sample) in the app's
 * club map pack folder, as a club sync's download leaves it: <files>/club-map-packs/<id>.pmtiles.
 * The debug build is debuggable, so `run-as` writes into the app's own files; the archive is
 * piped in by the shell user, which can read the staged copy.
 */
function placeSamplePack() {
  adb('push', resolve('..', 'web', SAMPLE_PACK_ARCHIVE), PACK_STAGING);
  const target = `files/${CLUB_MAP_PACK_FOLDER}/${clubMapPackFileName(SAMPLE_PACK_ID)}`;
  // One command line for the device's shell (adb joins its arguments), so the pipe runs there.
  shell(
    `cat ${PACK_STAGING} | run-as ${APP_ID} sh -c 'mkdir -p files/${CLUB_MAP_PACK_FOLDER} && cat > ${target}'`,
  );
  shell('rm', '-f', PACK_STAGING);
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

/**
 * The emulator made ready for the shots: Metro reachable, the frame its own display, the clock
 * and place the sample property's, every permission answered, the sample map pack in place and
 * the system bars hidden.
 */
function prepareDevice() {
  mkdirSync(OUT, { recursive: true });
  adb('reverse', `tcp:${METRO_PORT}`, `tcp:${METRO_PORT}`);
  // Each device's frame is its AVD's own display (scripts/avd-frame.ts; a `wm size` override on
  // the stock AVD came out 1170x1920), so clear any override; checkFrame checks each shot. And the
  // device in the sample property, in its own time zone.
  shell('wm', 'size', 'reset');
  shell('service', 'call', 'alarm', '3', 's16', 'America/Chicago');
  adb('emu', 'geo', 'fix', String(SCREENSHOT_HERE.lon), String(SCREENSHOT_HERE.lat));
  // Answered up front, so no permission prompt covers a shot.
  for (const permission of ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'POST_NOTIFICATIONS'])
    shell('pm', 'grant', APP_ID, `android.permission.${permission}`);
  placeSamplePack();
  hideSystemBars(DEVICE);
}

async function main() {
  prepareDevice();
  const captions: string[] = [];
  const problems: string[] = [];
  let first = true;
  for (const { theme, frame, shots } of devicePasses(DEVICE)) {
    setFrame(frame);
    shell('cmd', 'uimode', 'night', SCREENSHOT_THEMES[theme]);
    await launch(first ? FIRST_LOAD_MS : LOAD_MS);
    first = false;
    for (const shot of shots) {
      view(passShotUrl(shot, theme));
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
      if (taskbarShown()) problems.push(`${name}: the launcher's taskbar on screen`);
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
      const onScreen = 'onScreen' in shot ? shot.onScreen : undefined;
      if (onScreen && dump === null) console.warn(`  "${onScreen}" not checked: no layout dump`);
      if (onScreen && dump !== null && !textOnScreen(dump, onScreen))
        problems.push(`${name}: "${onScreen}" is not on screen`);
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
