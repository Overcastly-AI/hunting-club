// Takes the app's screenshots on a running Android emulator (the manual-only workflow
// .github/workflows/app-screenshots.yml). Expects the debug build installed and Metro serving
// the app with EXPO_PUBLIC_SCREENSHOT_MODE=1 on port 8081. For each theme it restarts the app
// in that appearance, opens each shot by deep link and saves `adb exec-out screencap -p`
// (streamed to the file: a PNG is over Node's 1 MB sync buffer, scripts/adb.ts). Each
// shot's caption goes to captions.txt beside the PNGs; a map shot's caption has its chrome
// coverage, measured on the screen's real layout (src/screenshot/coverage.ts).
//
//   cd app && node ../scripts/run-ts.mjs scripts/android-screenshots.ts <out-dir>
import { APP_ID, URL_SCHEME } from '@huntclub/shared/app';
import { pngSize } from '@huntclub/design/pngSize';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { chromeCoverage, dumpRects, MAP_TEST_ID, shotCaption } from '../src/screenshot/coverage';
import { SCREENSHOT_HERE } from '../src/screenshot/sample';
import {
  CAPTIONS_FILE,
  SCREENSHOT_FRAME,
  SCREENSHOT_SHOTS,
  SCREENSHOT_THEMES,
  shotFile,
  shotUrl,
  type ScreenshotTheme,
} from '../src/screenshot/shots';
import { adb, screencap } from './adb';

const OUT = resolve(process.argv[2] ?? 'screenshots');
const METRO_PORT = 8081;
/** First start: the dev build fetches the whole bundle from Metro. */
const FIRST_LOAD_MS = Number(process.env.FIRST_LOAD_MS ?? 120_000);
/** Later starts (bundle cached) and each deep link (the map's tiles load). */
const LOAD_MS = Number(process.env.LOAD_MS ?? 30_000);
const SETTLE_MS = Number(process.env.SETTLE_MS ?? 8_000);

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

/** Fails the run at the first shot that is not the design's frame, rather than after all of them. */
function checkFrame(file: string) {
  const { width, height } = pngSize(readFileSync(file));
  const { widthPx, heightPx } = SCREENSHOT_FRAME;
  if (width !== widthPx || height !== heightPx)
    throw new Error(
      `${file} is ${width}x${height} px, not the ${widthPx}x${heightPx} frame: ` +
        "check the AVD's display (scripts/avd-frame.ts, the workflow's pre-emulator-launch-script)",
    );
}

/** Opens the dev build on the local Metro (no dev-launcher screen, no dev-menu tour). */
async function launch(waitMs: number) {
  shell('am', 'force-stop', APP_ID);
  const metro = encodeURIComponent(`http://localhost:${METRO_PORT}`);
  view(`${URL_SCHEME}://expo-development-client/?url=${metro}&disableOnboarding=1`);
  await sleep(waitMs);
  if (!shell('pidof', APP_ID).trim()) throw new Error('The app is not running after launch');
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  adb('reverse', `tcp:${METRO_PORT}`, `tcp:${METRO_PORT}`);
  // The 390 dp frame is the AVD's own display (scripts/avd-frame.ts; a `wm size` override on the
  // stock AVD came out 1170x1920), so clear any override; checkFrame checks each shot. And the
  // phone in the sample property, in its own time zone.
  shell('wm', 'size', 'reset');
  shell('wm', 'density', 'reset');
  shell('service', 'call', 'alarm', '3', 's16', 'America/Chicago');
  adb('emu', 'geo', 'fix', String(SCREENSHOT_HERE.lon), String(SCREENSHOT_HERE.lat));
  // Answered up front, so no permission prompt covers a shot.
  for (const permission of ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'POST_NOTIFICATIONS'])
    shell('pm', 'grant', APP_ID, `android.permission.${permission}`);

  const captions: string[] = [];
  let first = true;
  for (const theme of Object.keys(SCREENSHOT_THEMES) as ScreenshotTheme[]) {
    shell('cmd', 'uimode', 'night', SCREENSHOT_THEMES[theme]);
    await launch(first ? FIRST_LOAD_MS : LOAD_MS);
    first = false;
    for (const shot of SCREENSHOT_SHOTS) {
      view(shotUrl(shot));
      await sleep(SETTLE_MS);
      const file = join(OUT, shotFile(shot, theme));
      screencap(file);
      checkFrame(file);
      let caption: string = shot.caption;
      if (shot.map) {
        const dump = layoutDump();
        const report = dump === null ? null : chromeCoverage(dump, SCREENSHOT_FRAME.widthDp);
        if (dump !== null && report === null) {
          const ids = [...dumpRects(dump).keys()];
          console.warn(
            `  no '${MAP_TEST_ID}' box in the layout; resource-ids on screen: ${ids.join(', ') || 'none'}`,
          );
        }
        caption = shotCaption(shot.caption, report);
      }
      captions.push(`${shotFile(shot, theme)}: ${caption}, ${theme}`);
      console.log(`${file}\n  ${caption}`);
    }
  }
  writeFileSync(join(OUT, CAPTIONS_FILE), `${captions.join('\n')}\n`);
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
