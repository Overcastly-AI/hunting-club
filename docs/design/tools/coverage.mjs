// Measures the map chrome coverage of the mockups (pill, icon stack, footer, sheet) with the
// same union-of-rects rule as packages/design/src/mapChrome.ts coveredFraction.
// Run from the repo root: node docs/design/tools/coverage.mjs
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(join(process.cwd(), 'package.json'));
const { chromium } = require('playwright');
const mock = join(dirname(fileURLToPath(import.meta.url)), '..', 'mockups');
const CASES = [
  // file, query, w, h, map element, top inset (status bar), bottom inset (tab bar)
  ['admin-my-club-1280.html', '', 1280, 800, '#map', 0, 0],
  ['my-club-phone-390.html', '', 390, 844, '#map', 0, 0],
  ['app-map-390.html', '?peek', 390, 844, '#map', 54, 0],
  ['app-map-390.html', '?half', 390, 844, '#map', 54, 0],
];
function covered(v, rs) {
  const c = rs.map((r) => ({ x0: Math.max(v.x, r.x), y0: Math.max(v.y, r.y), x1: Math.min(v.x + v.width, r.x + r.width), y1: Math.min(v.y + v.height, r.y + r.height) })).filter((r) => r.x1 > r.x0 && r.y1 > r.y0);
  const xs = [...new Set(c.flatMap((r) => [r.x0, r.x1]))].sort((a, b) => a - b);
  let area = 0;
  for (let i = 0; i + 1 < xs.length; i++) {
    const sp = c.filter((r) => r.x0 <= xs[i] && r.x1 >= xs[i + 1]).map((r) => [r.y0, r.y1]).sort((a, b) => a[0] - b[0]);
    let h = 0, end = -Infinity;
    for (const [a, b] of sp) { if (b <= end) continue; h += b - Math.max(a, end); end = b; }
    area += h * (xs[i + 1] - xs[i]);
  }
  return area / (v.width * v.height);
}
const browser = await chromium.launch();
for (const [file, q, w, h, sel, top] of CASES) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto('file://' + join(mock, file) + q);
  const { v, rs } = await page.evaluate(([sel, top]) => {
    const m = document.querySelector(sel).getBoundingClientRect();
    const v = { x: m.x, y: m.y + top, width: m.width, height: m.height - top };
    const rs = [...document.querySelectorAll('.pill, .stack, .mapfoot, .sheet')].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect().toJSON());
    return { v, rs };
  }, [sel, top]);
  console.log(`${file}${q}  map ${v.width}x${v.height}  chrome ${(covered(v, rs) * 100).toFixed(1)}%`);
  await page.close();
}
await browser.close();
