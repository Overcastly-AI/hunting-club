// Gives the emulator's AVD the screenshot frame as its display (scripts/avdConfig.ts). Run by
// both emulator steps of .github/workflows/app-screenshots.yml before the emulator starts.
//
//   cd app && node ../scripts/run-ts.mjs scripts/avd-frame.ts <avd>/config.ini
import { readFileSync, writeFileSync } from 'node:fs';

import { SCREENSHOT_FRAME } from '../src/screenshot/shots';
import { avdFrameKeys, setIniKeys } from './avdConfig';

const config = process.argv[2];
if (!config) {
  console.error('usage: avd-frame.ts <avd>/config.ini');
  process.exit(2);
}
const keys = avdFrameKeys(SCREENSHOT_FRAME);
writeFileSync(config, setIniKeys(readFileSync(config, 'utf8'), keys));
console.log(
  `${config}: ${Object.entries(keys)
    .map(([key, value]) => `${key}=${value}`)
    .join(', ')}`,
);
