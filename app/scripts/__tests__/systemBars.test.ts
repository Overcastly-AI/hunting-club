import { DEVICE_FRAMES, SCREENSHOT_LANDSCAPE_FRAME } from '../../src/screenshot/passes';
import {
  FALLBACK_HOME_PACKAGE,
  GESTURE_NAV_OVERLAY,
  hasTaskbar,
  listedPackages,
  systemBarCommands,
  taskbarOnScreen,
} from '../systemBars';

/** `cmd package query-activities --brief` for HOME on the API 34 google_apis image. */
const HOME_LISTING = [
  '2 activities found:',
  '  Activity #0:',
  '    priority=0 preferredOrder=0 match=0x108000 specificIndex=-1 isDefault=true',
  '    com.android.launcher3/.uioverlay.QuickstepLauncher',
  '  Activity #1:',
  '    priority=-1000 preferredOrder=0 match=0x108000 specificIndex=-1 isDefault=true',
  `    ${FALLBACK_HOME_PACKAGE}/.FallbackHome`,
].join('\n');

const GESTURE = ['cmd', 'overlay', 'enable-exclusive', '--category', GESTURE_NAV_OVERLAY];

describe('the system bars in the screenshots', () => {
  it('knows the tablet has a taskbar and the phone, upright or on its side, has none', () => {
    expect(hasTaskbar(DEVICE_FRAMES.tablet)).toBe(true);
    expect(hasTaskbar(DEVICE_FRAMES.phone)).toBe(false);
    expect(hasTaskbar(SCREENSHOT_LANDSCAPE_FRAME)).toBe(false);
  });

  it('reads the packages of a brief activity listing, each once', () => {
    expect(listedPackages(HOME_LISTING)).toEqual(['com.android.launcher3', FALLBACK_HOME_PACKAGE]);
    expect(listedPackages(`${HOME_LISTING}\n    com.android.launcher3/.Other`)).toEqual([
      'com.android.launcher3',
      FALLBACK_HOME_PACKAGE,
    ]);
    expect(listedPackages('No activities found')).toEqual([]);
  });

  it('turns on gesture navigation, and on the tablet turns off every home app but FallbackHome', () => {
    expect(systemBarCommands(DEVICE_FRAMES.phone, HOME_LISTING)).toEqual([GESTURE]);
    expect(systemBarCommands(DEVICE_FRAMES.tablet, HOME_LISTING)).toEqual([
      GESTURE,
      ['pm', 'disable-user', '--user', '0', 'com.android.launcher3'],
    ]);
    // Never the system itself (a listing that came back as the chooser).
    expect(
      systemBarCommands(
        DEVICE_FRAMES.tablet,
        '  android/com.android.internal.app.ResolverActivity',
      ),
    ).toEqual([GESTURE]);
  });

  it("finds the launcher's taskbar only while its window is on screen", () => {
    const window = (title: string, visible: boolean) =>
      [
        `  Window #3 Window{1a2b3c u0 ${title}}:`,
        '    mDisplayId=0 rootTaskId=1 mSession=Session{4d5e6f 1234:u0a10123}',
        `    isOnScreen=${visible} isVisible=${visible}`,
      ].join('\n');
    const dump = (...windows: string[]) =>
      ['WINDOW MANAGER WINDOWS (dumpsys window windows)', ...windows].join('\n');
    expect(taskbarOnScreen(dump(window('StatusBar', true), window('Taskbar', true)))).toBe(true);
    expect(taskbarOnScreen(dump(window('Taskbar', false), window('StatusBar', true)))).toBe(false);
    expect(
      taskbarOnScreen(
        dump(window('StatusBar', true), window('com.overcastly.huntclub/.Main', true)),
      ),
    ).toBe(false);
  });
});
