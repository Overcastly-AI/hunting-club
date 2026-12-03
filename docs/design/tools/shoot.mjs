// Screenshots every mockup into docs/design/mockups/shots (Chromium, deviceScaleFactor 1).
// Run from the repo root: node docs/design/tools/shoot.mjs [name-filter]
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(join(process.cwd(), 'package.json'));
const { chromium } = require('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const mock = join(here, '..', 'mockups');
export const SHOTS = [
  ['admin-my-club-1280.html', '', 1280, 800, 'admin-my-club-1280-dark'],
  ['admin-my-club-1280.html', '?light', 1280, 800, 'admin-my-club-1280-light'],
  ['my-club-phone-390.html', '', 390, 844, 'my-club-390-dark'],
  ['my-club-phone-390.html', '?light', 390, 844, 'my-club-390-light'],
  ['app-map-390.html', '?peek', 390, 844, 'app-map-peek-390-dark'],
  ['app-map-390.html', '?half', 390, 844, 'app-map-half-390-dark'],
  ['app-map-390.html', '?peek&light', 390, 844, 'app-map-peek-390-light'],
  ['app-map-390.html', '?layers', 390, 844, 'app-map-layers-390-dark'],
  ['sign-in.html', '', 1280, 800, 'sign-in-1280-dark'],
  ['sign-in.html', '', 390, 844, 'sign-in-390-dark'],
  ['sign-in.html', '?light', 390, 844, 'sign-in-390-light'],
  ['stands-1280.html', '', 1280, 800, 'stands-1280-dark'],
  ['stands-1280.html', '?light', 1280, 800, 'stands-1280-light'],
  ['admin-body-16-vs-14.html', '', 1280, 800, 'admin-body-16-vs-14-dark'],
  ['site-home.html', '', 1280, 800, 'site-home-1280-dark'],
  ['site-home.html', '', 390, 844, 'site-home-390-dark'],
  ['font-archivo-vs-inter.html', '', 1280, 800, 'font-archivo-vs-inter'],
];
const filter = process.argv[2] || '';
const browser = await chromium.launch();
for (const [file, query, width, height, out] of SHOTS) {
  if (!out.includes(filter)) continue;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.error(out, e.message));
  await page.goto('file://' + join(mock, file) + query);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(mock, 'shots', out + '.png') });
  await page.close();
  console.log('shot', out);
}
await browser.close();
