# Proposal: app screenshots in CI (M3)

Status: built, manual only. `.github/workflows/app-screenshots.yml` runs on `workflow_dispatch`
alone (never on push or pull requests), so it spends free minutes only when someone runs it
(Actions > App screenshots > Run workflow). The shots come back as the `app-screenshots-390`
artifact. The app side is `app/src/screenshot` (dev builds only; see "Needed in the app first")
and the driver is `app/scripts/android-screenshots.ts`. The rest of this page is the proposal it
was built from; where they differ, the build notes below say so.

Build notes:

- Trigger: manual only, not on app pull requests (the coordinator's call).
- The debug build is an Expo dev client, so it loads its JavaScript from Metro, started in the
  job with `EXPO_PUBLIC_SCREENSHOT_MODE=1`. A release bundle has `__DEV__` false, so Metro drops
  the screenshot mode entirely.
- The sample club is `@huntclub/shared/sample` (shared with the web). The stand-in radio fills
  Check In, Chat and the map (three radios, the open stand) without Bluetooth; the clock is fixed
  to 3:40 PM in central Illinois on November 14, 2026, with the emulator in America/Chicago and
  its GPS in the property. The basemap and the weather strip still load from USGS and the
  National Weather Service, so they can differ between runs.
- The Android build steps are shared with CI's Android job
  (`.github/actions/android-debug-build`).
- The 390 dp frame is the AVD's own display (1170 x 2532 px at density 480), written into its
  config.ini by `app/scripts/avd-frame.ts` before each emulator launch; a `wm size` override on
  the stock 320 x 640 AVD came out 1170 x 1920. The driver fails at the first shot of any other
  size, and streams each capture to its file (a PNG is over Node's 1 MB sync buffer).
- Captions: the artifact has `captions.txt`, one line per file. A map shot's caption has its map
  chrome coverage, measured with the shared `measureCoverage` on the real layout (the screen's
  `uiautomator dump`, where each testID is a resource-id; `app/src/screenshot/coverage.ts`). As on
  the web (`CoverageCheck`), the map at rest, checked in, at peek and every club map editor shot
  are held to the budget; the raised sheet (half, full) is reported, not budgeted. Ask for a Hand
  and Layers are panels in a window of their own, which `uiautomator dump` cannot see past, so
  their captions say they are not measured.
- The dev client: the launch link carries the dev launcher's reserved params
  `__expo_disable_onboarding`, `__expo_disable_auto_launch` and `__expo_disable_fab`
  (`app/scripts/devClient.ts`), so neither the dev menu (which a fresh install opens once at
  launch: the first pass's shots had it open) nor the floating Tools button covers a shot. Every
  shot's layout is checked for the dev client's words and button; a dev menu that opens anyway is
  closed with Back at launch.
- The run fails, after every shot is taken and uploaded, if a shot shows the dev client, a
  measured map shot has no coverage, or one held to the budget is over it.
- The club map editor's shots: screenshot mode saves the shared sample club
  (`sampleClubRecords` in `@huntclub/shared/sample`, the web fake club API's too) on the phone as
  a synced club with this phone's hunter as admin, and the editor opens on each state by its
  `shot` param (`EDITOR_SHOTS`).
- On its side: a third pass turns the phone (`user_rotation`) and sets `wm density 476`, so the
  AVD's 2532 x 1170 px display is 851 x 393 dp, an iPhone 15 on its side (852 x 393) within a dp;
  screenshot mode lets the screens follow the phone's rotation (the app is otherwise upright).
  Files are named by width: `phone-map-852-dark.png`.
- The club's map pack (`phone-map-pack-390-*.png`, Layers on its Saved on this phone page): the
  driver copies the committed sample archive (`web/sample-pack`, `SAMPLE_PACK_ARCHIVE`) into the
  debug build's club map pack folder with `run-as`, and screenshot mode saves it through the real
  `syncClubMapPacks` as the sample club's aerial pack, so every club map shot draws it. The shot
  fails the run if its Club map row is not on screen.
- The clubhouse board (`tablet-board-1280-*.png`): a second job (a `device` matrix) runs a tablet
  AVD whose own display is 1920 x 1200 px at density 240 (1280 x 800 dp, landscape as it stands),
  artifact `app-screenshots-tablet-1280`. The board reads a stand-in board radio with the map's
  three hunters checked in; the shot fails the run if the open stand is not listed.

## Why

The web admin's screenshots come from `web/scripts/shoot.ts` (Playwright over the demo). The phone
app has no equivalent: its Map, Layers, Chat and Check In screens are only checked by Jest render
tests, which never draw a pixel. A CI job that captures the real Android build at 390 dp in both
themes gives design review the same evidence for the app that it has for the web.

## What the job would do

One job, `app-screenshots`, run on demand (`workflow_dispatch`) and on pull requests that touch
`app/**` or `packages/design/**`. Not on every push to main.

1. Check out, set up Node from `.nvmrc` and Java 17, `npm ci`.
2. Build a debug APK: `npx expo prebuild --platform android --no-install`, then
   `./gradlew assembleDebug` in `app/android`, with the Gradle cache (`gradle/actions/setup-gradle`).
   The app has its own native module (`app/modules/radio-service`), so Expo Go cannot be used; it
   has to be a real build.
3. Start an emulator with **`reactivecircus/android-emulator-runner@v2`** (the well-known action for
   this; it uses KVM on `ubuntu-latest`), API 34, `google_apis`, x86_64, with an AVD snapshot
   cached by `actions/cache` so later runs boot in about a minute.
4. Pin the screen to the design's 390 width: `adb shell wm size 1170x2532` and
   `adb shell wm density 480` (1170 px / 3 = 390 dp, the iPhone-sized frame the mockups use).
5. Install the APK and open it in a screenshot mode with sample data and a stand-in radio (see
   "Needed in the app first"), then for each theme (`adb shell cmd uimode night yes` and `no`, with
   the app's theme on System) open each screen and run `adb exec-out screencap -p`:
   - Map
   - Map with Layers open
   - Chat
   - Check In
6. Upload the eight PNGs as a workflow artifact (`actions/upload-artifact`), named like the web
   shots: `phone-map-390-dark.png`, `phone-layers-390-daylight.png` and so on. They are not
   committed by the job; a person copies the ones worth keeping into `docs/redesign/`.

Navigation between screens uses deep links (`adb shell am start -a android.intent.action.VIEW -d
"<scheme>://..."`), so no UI-automation tool is needed. Maestro would make taps easier but is a new
dependency not in docs/SPEC.md, so it is not proposed.

## Needed in the app first

- A screenshot mode (dev builds only, like the web's `?demo=`): the sample club from
  `web/src/map/sampleProperty.ts` moved to a shared package so both use one copy, a stand-in radio
  that reports "Mesh: 3 radios" with fixed positions, and a fixed clock so sunrise and sunset do not
  change between runs. No network, no account.
- Deep-link routes for the four screens and for opening Layers.

## Cost per run

GitHub-hosted Linux runners bill at 1x against the free allowance (2,000 minutes a month on the
Free plan for private repositories; public repositories are free).

| Step | First run | Cached run |
|---|---|---|
| Checkout, Node, `npm ci` | 2 min | 2 min |
| Prebuild and Gradle debug build | 12 min | 6 min |
| Emulator boot (AVD snapshot) | 6 min | 1 min |
| Install, 8 captures, upload | 3 min | 3 min |
| **Total** | **about 23 min** | **about 12 min** |

So roughly 12 free minutes per run once caches are warm (about 23 on a cold cache). Run on app
pull requests only, at around 30 runs a month, that is about 360 to 700 of the 2,000 minutes.
iOS (macOS runners bill at 10x) is left out: the same screens on the iOS simulator would cost
about 150 minutes a run.

## Risks

- Emulator runs are slower and flakier than Playwright; the action's retries and a snapshot
  cache keep that down.
- Android-only pixels: iOS rendering differences are not caught. The app must still have equal
  features on both platforms; this job checks how screens look, not parity.
