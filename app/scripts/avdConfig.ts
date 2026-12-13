// The emulator's own screen for the screenshot job: the AVD's config.ini gets the device's
// frame (DEVICE_FRAMES) as its real display, so the phone boots at 1170 x 2532 px and density
// 480 (390 x 844 dp), the tablet at 1920 x 1200 px and density 240 (1280 x 800 dp). A `wm size`
// override on the stock 320 x 640 AVD came out 1170 x 1920 instead. Written by
// scripts/avd-frame.ts before each emulator launch.
import type { ScreenshotFrame } from '../src/screenshot/passes';

type Frame = Pick<ScreenshotFrame, 'widthPx' | 'heightPx' | 'density'>;

/** The config.ini keys that give an AVD this frame as its display (no skin image). */
export const avdFrameKeys = (frame: Frame): Record<string, string> => ({
  'hw.lcd.width': String(frame.widthPx),
  'hw.lcd.height': String(frame.heightPx),
  'hw.lcd.density': String(frame.density),
  'skin.name': `${frame.widthPx}x${frame.heightPx}`,
  'skin.path': '_no_skin',
  'skin.dynamic': 'no',
});

/** config.ini text with `keys` set: each replaces its line, or is added at the end. */
export function setIniKeys(ini: string, keys: Record<string, string>): string {
  const left = new Map(Object.entries(keys));
  const lines = ini
    .split('\n')
    .filter((line, i, all) => line !== '' || i < all.length - 1)
    .map((line) => {
      const key = line.split('=')[0]?.trim() ?? '';
      const value = left.get(key);
      if (value === undefined) return line;
      left.delete(key);
      return `${key}=${value}`;
    });
  for (const [key, value] of left) lines.push(`${key}=${value}`);
  return `${lines.join('\n')}\n`;
}
