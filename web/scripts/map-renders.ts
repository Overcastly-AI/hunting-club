// The render check: Cheaha (Alabama's high point) in Hunt Hybrid, Hunt Topo and Night Scout, at
// a phone's 390 px at 2x and a 1280 px desktop, drawn by the web's MapLibre in headless Chromium
// against the real tile hosts, to set beside the UI Director's reference sheet. PNGs go to the
// directory given (default .map-renders/, which git ignores):
//   cd web && NODE_PATH=/opt/node-tools/node_modules node ../scripts/run-ts.mjs scripts/map-renders.ts [dir]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { basemapStyle, type BasemapLayerId } from '@huntclub/shared';
import type { ThemeName } from '@huntclub/design';
import { openStills, WEB, type StillView } from './mapStill';

const CHEAHA: [number, number] = [-85.8086, 33.4853];

const STYLES: { file: string; basemap: BasemapLayerId; theme: ThemeName }[] = [
  { file: 'hybrid', basemap: 'hybrid', theme: 'dark' },
  { file: 'topo', basemap: 'topo', theme: 'light' },
  { file: 'night-scout', basemap: 'topo', theme: 'dark' },
  { file: 'red-light', basemap: 'topo', theme: 'red' },
];

const VIEWS: { file: string; view: StillView }[] = [
  { file: 'phone-390@2x', view: { center: CHEAHA, zoom: 14.0, width: 390, height: 844, scale: 2 } },
  {
    file: 'desktop-1280',
    view: { center: CHEAHA, zoom: 14.4, width: 1280, height: 800, scale: 1 },
  },
];

async function main() {
  const out = resolve(WEB, process.argv[2] ?? '.map-renders');
  mkdirSync(out, { recursive: true });
  const stills = await openStills();
  try {
    for (const { file, basemap, theme } of STYLES)
      for (const v of VIEWS) {
        const path = join(out, `cheaha-${file}-${v.file}.png`);
        writeFileSync(path, await stills.still(basemapStyle(basemap, { theme }), v.view));
        console.log(path);
      }
  } finally {
    await stills.close();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
