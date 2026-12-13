// Gives the emulator's AVD a device's screenshot frame as its display (scripts/avdConfig.ts):
// the phone's (the default) or the clubhouse board tablet's. Run by both emulator steps of
// .github/workflows/app-screenshots.yml before the emulator starts.
//
//   cd app && node ../scripts/run-ts.mjs scripts/avd-frame.ts <avd>/config.ini [phone|tablet]
import { readFileSync, writeFileSync } from 'node:fs';

import { DEVICE_FRAMES, SCREENSHOT_DEVICES, type ScreenshotDevice } from '../src/screenshot/passes';
import { avdFrameKeys, setIniKeys } from './avdConfig';

const [config, device = 'phone'] = process.argv.slice(2);
if (!config || !SCREENSHOT_DEVICES.includes(device as ScreenshotDevice)) {
  console.error(`usage: avd-frame.ts <avd>/config.ini [${SCREENSHOT_DEVICES.join('|')}]`);
  process.exit(2);
}
const keys = avdFrameKeys(DEVICE_FRAMES[device as ScreenshotDevice]);
writeFileSync(config, setIniKeys(readFileSync(config, 'utf8'), keys));
console.log(
  `${config}: ${Object.entries(keys)
    .map(([key, value]) => `${key}=${value}`)
    .join(', ')}`,
);
