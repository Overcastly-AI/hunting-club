// Screenshots of the built site (site/dist) for review, and real-browser checks: no page
// scrolls sideways from a 360 px phone to the widest screen the hero covers (1920 px), the
// home map hero is full-bleed and its words are at map text size or more, the content
// column is 1120 px on wide screens, and the phone menu opens as a sheet under a 64 px
// header, and the header is one row at every width. On the home map no two plates or markers overlap, it floats no more plates than
// HERO_MAX_PLATES, its fields show no smeared texture, and its first button shows on a
// 390 x 844 screen without scrolling. The map in the strips between the window's edge and the
// hero's floating plates continues under the plates, with no seam. On the phones of the iPhone
// audit (PHONE_VIEWPORTS: SE and iPhone 15 upright, iPhone 15 and Pro Max on their side) no
// word on any page starts inside the 16 px phone gutter and no label or plate on the home map
// is cut by the window's edge. Pages are served with the real Content-Security-Policy
// (infra/src/security-headers.ts), and any violation fails the run, in Chromium and, where
// Playwright has it, WebKit. Widths and sizes come from the site's own source (loaded with
// Vite), never retyped. Uses the Playwright already on the machine (never installs a browser):
//   npm run build -w @huntclub/site
//   NODE_PATH=/opt/node-tools/node_modules node site/scripts/shoot.mjs docs/redesign/m4
// Writes <page>-<width>-<dark|daylight>.png at deviceScaleFactor 1 (home at 390, 768, 1024,
// 1280, 1440 and 1920; pricing and /join at 1280 and 390), and home-390-menu-<theme>.png with
// the menu open.
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const require = createRequire(import.meta.url);
const { chromium, webkit } = require('playwright');

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = async (file) => (await runnerImport(join(SITE, 'src', file))).module;
const { HERO_MAX_PLATES, MAP_COVERED_WIDTH, MAP_STACKED_MAX_WIDTH } = await source('map/mapCss.ts');
const { CONTENT_MAX_WIDTH, GUTTER, NARROWEST_PHONE } = await source('styles.ts');
const {
  HEADER_ROW_WIDTHS,
  MENU_OPEN_CLASS,
  MENU_SHEET_ID,
  MENU_TOGGLE_CLASS,
  PHONE_HEADER_HEIGHT,
} = await source('menu/menu.ts');
const { fontSize } = (await runnerImport(join(SITE, '..', 'packages/design/src/type.ts'))).module;
const { PHONE_VIEWPORTS } = (await runnerImport(join(SITE, '..', 'packages/design/src/phones.ts')))
  .module;
const { AERIAL_FIELDS } = (await runnerImport(join(SITE, '..', 'packages/design/src/aerial.ts')))
  .module;
const { contentSecurityPolicy } = (
  await runnerImport(join(SITE, '..', 'infra/src/security-headers.ts'))
).module;
const CSP = contentSecurityPolicy({ name: 'dev' });

const DIST = join(SITE, 'dist');
const OUT = resolve(process.argv[2] ?? 'docs/redesign/m4');
const PHONE = 390;
const SHOTS = {
  home: { path: '/', widths: [PHONE, 768, 1024, 1280, 1440, MAP_COVERED_WIDTH] },
  pricing: { path: '/pricing', widths: [1280, PHONE] },
  join: { path: '/join', widths: [1280, PHONE] },
};
const PAGES = [
  '/',
  '/features',
  '/clubs',
  '/pricing',
  '/download',
  '/faq',
  '/contact',
  '/privacy',
  '/terms',
  '/join',
  '/404.html',
];
const THEMES = { dark: 'dark', daylight: 'light' };
// Widths checked for sideways scroll, and (on the home page) for a full-bleed map hero.
const CHECK_WIDTHS = [
  NARROWEST_PHONE,
  PHONE,
  600,
  768,
  900,
  1024,
  1280,
  1440,
  1600,
  MAP_COVERED_WIDTH,
];
/** The screen the hero's first button must show on without scrolling (UAT, 2026-12-02). */
const FOLD_SCREEN = { width: PHONE, height: 844 };
const TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = join(DIST, path);
  if (!extname(path)) file = join(DIST, path, 'index.html');
  if (!file.startsWith(DIST) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'content-security-policy': CSP,
  });
  createReadStream(file).pipe(res);
});
await new Promise((ok) => server.listen(0, ok));
const origin = `http://localhost:${server.address().port}`;
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const failures = [];
/** Records every CSP violation a page reports (read back with `cspSeen`). */
const CSP_WATCH = `window.__csp = []; document.addEventListener('securitypolicyviolation',
  (e) => window.__csp.push(e.violatedDirective + ' ' + (e.blockedURI || 'inline')));`;
const cspSeen = (page) => page.evaluate(() => window.__csp ?? []);

/** A blank page that turns a PNG into its pixels (the site's own pages run under the CSP). */
const pixelPage = await browser.newPage();
/**
 * Seams in the home map: the strips of map between the window's edge and a plate floating near
 * it (the pitch's 40 px, the readout strip's 24 px) must read as the same map that runs under
 * the plate. With the plates hidden, each row of a strip is compared with the SEAM.across px just
 * across the plate's edge; a row whose colours differ by more than SEAM.diff (mean
 * of R, G, B, 0-255) is a mismatch, and a strip with more than SEAM.rows of its rows mismatched
 * shows a different piece of picture, cut at the plate: a seam (the UI review of 2026-11-28 found
 * a 30 px sliver of a field at the window's left edge at 1280). A strip narrower than the phone
 * gutter (the phone readout strip's 10 px inset) is too thin to show a picture of its own, and
 * the property line running through it would read as a mismatch, so it is left out.
 */
const SEAM = { nearEdge: 64, minWidth: GUTTER.phone, across: 12, diff: 40, rows: 0.2 };
async function heroSeams(page) {
  const strips = await page.evaluate(
    ([nearEdge, minWidth]) => {
      const hero = document.querySelector('.hero').getBoundingClientRect();
      const out = [];
      for (const plate of document.querySelectorAll('.hero > .plate')) {
        if (getComputedStyle(plate).position !== 'absolute') continue;
        const r = plate.getBoundingClientRect();
        const top = Math.max(r.top, hero.top) - hero.top;
        const bottom = Math.min(r.bottom, hero.bottom) - hero.top;
        const left = r.left - hero.left;
        const right = hero.right - r.right;
        const name = plate.className;
        if (left >= minWidth && left <= nearEdge)
          out.push({ name, side: 'left', width: left, top, bottom });
        if (right >= minWidth && right <= nearEdge)
          out.push({ name, side: 'right', width: right, top, bottom });
      }
      for (const plate of document.querySelectorAll('.hero > .plate'))
        plate.style.visibility = 'hidden';
      return out;
    },
    [SEAM.nearEdge, SEAM.minWidth],
  );
  const png = await page.locator('.hero').screenshot();
  await page.evaluate(() => {
    for (const plate of document.querySelectorAll('.hero > .plate')) plate.style.visibility = '';
  });
  return pixelPage.evaluate(
    async ([b64, strips, { across: k, diff, rows }]) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      const mean = (x0, y, w) => {
        const d = ctx.getImageData(x0, y, w, 1).data;
        const m = [0, 0, 0];
        for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) m[c] += d[i + c] / w;
        return m;
      };
      const seams = [];
      for (const s of strips) {
        const w = Math.floor(s.width);
        const edge = s.side === 'left' ? 0 : bitmap.width - w;
        const across = s.side === 'left' ? w : bitmap.width - w - k;
        let bad = 0;
        let n = 0;
        for (let y = Math.ceil(s.top); y < Math.floor(s.bottom); y++, n++) {
          const a = mean(edge, y, w);
          const b = mean(across, y, k);
          if ((Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) / 3 > diff)
            bad++;
        }
        if (n && bad / n > rows)
          seams.push(`${s.side} of ${s.name}: ${Math.round((100 * bad) / n)}% of rows mismatched`);
      }
      return seams;
    },
    [png.toString('base64'), strips, SEAM],
  );
}
/**
 * Smeared fields: with everything on the map hidden, each field showing in the hero (away from
 * the pitch) is read in a patch at its centre, and its grain compared along and across x: the
 * mean colour step between neighbouring pixels each way. The streaked fields the UI review of
 * 2026-11-29 found (a texture stretched along the rows) measured 2.2 to 8.3 times finer one way;
 * the crisp rows on an even grain that replaced them measure 1.0 to 1.8.
 */
const SMEAR = { patch: 28, ratio: 2.1 };
async function smearedFields(page) {
  const patches = await page.evaluate(
    ([fields, size]) => {
      const hero = document.querySelector('.hero').getBoundingClientRect();
      const world = document.querySelector('.hero .world').getBoundingClientRect();
      const pitchEl = document.querySelector('.hero .pitch');
      const pitch = pitchEl.getBoundingClientRect();
      const stacked = getComputedStyle(pitchEl).position !== 'absolute';
      const bottom = stacked ? pitch.top : hero.bottom;
      const out = [];
      for (const [i, f] of fields.entries()) {
        const x = world.left + f.at[0] - size / 2;
        const y = world.top + f.at[1] - size / 2;
        const box = { left: x, top: y, right: x + size, bottom: y + size };
        const inside =
          box.left >= hero.left &&
          box.right <= hero.right &&
          box.top >= hero.top &&
          box.bottom <= bottom;
        const underPitch =
          !stacked &&
          box.left < pitch.right &&
          pitch.left < box.right &&
          box.top < pitch.bottom &&
          pitch.top < box.bottom;
        if (inside && !underPitch)
          out.push({
            name: `field ${i} (${f.kind})`,
            x: box.left - hero.left,
            y: box.top - hero.top,
          });
      }
      for (const el of document.querySelectorAll(
        '.hero > :not(.world), .hero .world > :not(.world-map)',
      ))
        el.style.visibility = 'hidden';
      return out;
    },
    [AERIAL_FIELDS, SMEAR.patch],
  );
  const png = await page.locator('.hero').screenshot();
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('.hero *')) el.style.visibility = '';
  });
  if (!patches.length) return [];
  return pixelPage.evaluate(
    async ([b64, patches, { patch: size, ratio }]) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      const out = [];
      for (const p of patches) {
        const d = ctx.getImageData(Math.round(p.x), Math.round(p.y), size, size).data;
        const at = (x, y, c) => d[(y * size + x) * 4 + c];
        let along = 0;
        let across = 0;
        for (let y = 0; y < size - 1; y++)
          for (let x = 0; x < size - 1; x++)
            for (let c = 0; c < 3; c++) {
              along += Math.abs(at(x + 1, y, c) - at(x, y, c));
              across += Math.abs(at(x, y + 1, c) - at(x, y, c));
            }
        const r = Math.max(along, across) / Math.max(1, Math.min(along, across));
        if (r > ratio)
          out.push(`${p.name}: grain ${r.toFixed(1)} times finer one way than the other`);
      }
      return out;
    },
    [png.toString('base64'), patches, SMEAR],
  );
}

const open = async (path, width, colorScheme, height = 900) => {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 1,
    colorScheme,
  });
  await page.goto(origin + path, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  return page;
};

/** The phone menu: one 64 px header row; the sheet opens fixed under it and locks the page. */
async function checkMenu(page, theme) {
  const read = () =>
    page.evaluate(
      ([sheetId, openClass]) => {
        const header = document.querySelector('.site-header').getBoundingClientRect();
        const sheet = document.getElementById(sheetId);
        const box = sheet.getBoundingClientRect();
        return {
          header: header.height,
          sheetShown: getComputedStyle(sheet).display !== 'none',
          sheetTop: box.top,
          sheetWidth: box.width,
          locked:
            document.documentElement.classList.contains(openClass) &&
            getComputedStyle(document.body).overflow === 'hidden',
        };
      },
      [MENU_SHEET_ID, MENU_OPEN_CLASS],
    );
  const toggle = page.locator(`.${MENU_TOGGLE_CLASS}`);
  const closed = await read();
  if (closed.header !== PHONE_HEADER_HEIGHT || closed.sheetShown || closed.locked)
    failures.push(`Menu closed (${theme}): ${JSON.stringify(closed)}`);
  await toggle.click();
  const opened = await read();
  const width = page.viewportSize().width;
  if (
    opened.header !== PHONE_HEADER_HEIGHT ||
    !opened.sheetShown ||
    opened.sheetTop !== PHONE_HEADER_HEIGHT ||
    opened.sheetWidth !== width ||
    !opened.locked ||
    (await toggle.getAttribute('aria-expanded')) !== 'true'
  )
    failures.push(`Menu open (${theme}): ${JSON.stringify(opened)}`);
  return async () => {
    await page.keyboard.press('Escape');
    const after = await read();
    if (after.sheetShown || after.locked)
      failures.push(`Menu after Escape (${theme}): ${JSON.stringify(after)}`);
  };
}

try {
  for (const [theme, colorScheme] of Object.entries(THEMES)) {
    for (const [name, { path, widths }] of Object.entries(SHOTS)) {
      for (const width of widths) {
        const page = await open(path, width, colorScheme);
        const file = join(OUT, `${name}-${width}-${theme}.png`);
        await page.screenshot({ path: file, fullPage: true });
        console.log(file);
        if (name === 'home' && width === PHONE) {
          await page.evaluate(() => scrollTo(0, 0));
          const closeWithEscape = await checkMenu(page, theme);
          const menuFile = join(OUT, `home-${PHONE}-menu-${theme}.png`);
          await page.screenshot({ path: menuFile });
          console.log(menuFile);
          await closeWithEscape();
        }
        await page.close();
      }
    }
    for (const checkWidth of CHECK_WIDTHS) {
      const check = await browser.newPage({
        viewport: { width: checkWidth, height: 800 },
        deviceScaleFactor: 1,
        colorScheme,
      });
      for (const path of PAGES) {
        await check.goto(origin + path, { waitUntil: 'networkidle' });
        const wide = await check.evaluate(() => document.documentElement.scrollWidth);
        if (wide > checkWidth)
          failures.push(`${path} (${theme}) is ${wide}px wide at ${checkWidth}px`);
      }
      // The home hero fills the window edge to edge, and its aerial reaches both edges; every
      // word on it is at map text size or more; the content column is at most 1120 px.
      await check.goto(origin + '/', { waitUntil: 'networkidle' });
      const home = await check.evaluate(() => {
        const hero = document.querySelector('.hero').getBoundingClientRect();
        const map = document.querySelector('.hero .world-map').getBoundingClientRect();
        const words = [...document.querySelectorAll('.hero *')]
          .filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
          .map((el) => [
            el.textContent.trim().slice(0, 24),
            parseFloat(getComputedStyle(el).fontSize),
          ]);
        // Every marker (its shape and plate), where it shows in the map window, must stay clear
        // of every other marker and of the pitch floating over the map; no two floating plates
        // may overlap (UAT 2026-12-02 found the readout strip 4 px over the pitch at 768 px).
        // Stacked, the pitch is a sheet under the map, not over it: the window ends at its top.
        const box = (r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
        const pitch = document.querySelector('.hero .pitch');
        const sheet = getComputedStyle(pitch).position !== 'absolute';
        const windowBottom = sheet ? pitch.getBoundingClientRect().top : hero.bottom;
        const clip = (r) => ({
          left: Math.max(r.left, hero.left),
          top: Math.max(r.top, hero.top),
          right: Math.min(r.right, hero.right),
          bottom: Math.min(r.bottom, windowBottom),
        });
        const meets = (a, b) =>
          a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        const plates = [...document.querySelectorAll('.hero > .plate')]
          .filter((el) => !(sheet && el === pitch))
          .map((el) => ({
            name: el.className,
            ...box(el.getBoundingClientRect()),
          }));
        const marks = [...document.querySelectorAll('.hero .world .mk')].map((mk) => ({
          name: mk.textContent.trim() || mk.className,
          boxes: [...mk.querySelectorAll('.dot, .sq, .tag')]
            .map((part) => {
              const r = part.getBoundingClientRect();
              if (getComputedStyle(part).display === 'none' || r.width === 0) return null;
              const seen = clip(box(r));
              return seen.right > seen.left && seen.bottom > seen.top ? seen : null;
            })
            .filter(Boolean),
          tags: mk.querySelectorAll('.tag').length,
        }));
        const floating = [
          ...plates.map((p) => ({ name: p.name, boxes: [p], tags: 1 })),
          ...marks.filter((m) => m.boxes.length),
        ];
        const covered = [];
        for (const [i, a] of floating.entries())
          for (const b of floating.slice(i + 1))
            if (a.boxes.some((x) => b.boxes.some((y) => meets(x, y))))
              covered.push(`${a.name} and ${b.name}`);
        // Plates on the map: the floating pitch and each marker's plate that shows.
        const plateCount = floating.filter((f) => f.tags && f.boxes.length).length;
        const wrap = document.querySelector('main .wrap');
        const column = wrap.clientWidth - parseFloat(getComputedStyle(wrap).paddingLeft) * 2;
        return {
          gap: {
            left: Math.max(hero.left, map.left - hero.left),
            right: Math.max(innerWidth - hero.right, hero.right - map.right),
          },
          words,
          covered: [...new Set(covered)],
          plateCount,
          column,
        };
      });
      if (home.gap.left > 0 || home.gap.right > 0)
        failures.push(
          `The home map hero leaves a gap (${JSON.stringify(home.gap)}) at ${checkWidth}px (${theme})`,
        );
      const small = home.words.filter(([, size]) => !(size >= fontSize.mapLabelMin));
      if (home.words.length === 0 || small.length > 0)
        failures.push(
          `Hero text under ${fontSize.mapLabelMin}px at ${checkWidth}px: ${JSON.stringify(small)}`,
        );
      if (home.covered.length)
        failures.push(`Overlapping at ${checkWidth}px (${theme}): ${home.covered.join('; ')}`);
      const cap =
        checkWidth > MAP_STACKED_MAX_WIDTH ? HERO_MAX_PLATES.wide : HERO_MAX_PLATES.stacked;
      if (home.plateCount > cap)
        failures.push(`${home.plateCount} plates on the home map at ${checkWidth}px, over ${cap}`);
      if (home.column > CONTENT_MAX_WIDTH)
        failures.push(`The content column is ${home.column}px at ${checkWidth}px`);
      for (const seam of await heroSeams(check))
        failures.push(`Seam in the home map at ${checkWidth}px (${theme}), ${seam}`);
      for (const smear of await smearedFields(check))
        failures.push(`Smeared field in the home map at ${checkWidth}px (${theme}), ${smear}`);
      await check.close();
    }
  }
  // The hero's first button shows on a 390 x 844 screen without scrolling.
  {
    const page = await open('/', FOLD_SCREEN.width, 'dark', FOLD_SCREEN.height);
    const bottom = await page.evaluate(
      () => document.querySelector('.hero .pitch .btn').getBoundingClientRect().bottom,
    );
    if (!(bottom <= FOLD_SCREEN.height))
      failures.push(
        `The hero's first button ends at ${Math.round(bottom)}px, under the ${FOLD_SCREEN.height}px fold at ${FOLD_SCREEN.width}px`,
      );
    await page.close();
  }
  // The header is one row at every width: the phone row (logo and Menu) up to the breakpoint,
  // the full row (logo, links, Sign in, Get the free app) from it (UAT 2026-12-02: two rows,
  // 125 px tall, from 861 to 913 px). Every piece of the bar shares one line.
  const headerWidths = [...new Set([...HEADER_ROW_WIDTHS, ...CHECK_WIDTHS])].sort((a, b) => a - b);
  for (const width of headerWidths) {
    const page = await open('/', width, 'dark');
    const row = await page.evaluate(() => {
      const parts = [...document.querySelector('.site-header .bar').children]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0);
      return {
        oneRow: Math.max(...parts.map((r) => r.top)) < Math.min(...parts.map((r) => r.bottom)),
        height: Math.round(document.querySelector('.site-header').getBoundingClientRect().height),
      };
    });
    if (!row.oneRow)
      failures.push(`The header wraps to two rows (${row.height}px tall) at ${width}px`);
    await page.close();
  }
  // The phones of the iPhone audit: words clear of the 16 px gutter, the hero's labels whole,
  // and no CSP violation, in Chromium and (where it is installed) WebKit.
  const engines = [['Chromium', browser]];
  try {
    engines.push(['WebKit', await webkit.launch()]);
  } catch {
    console.log('WebKit is not installed here: the CSP check runs in Chromium only.');
  }
  for (const [engine, b] of engines) {
    for (const phone of Object.values(PHONE_VIEWPORTS)) {
      const context = await b.newContext({
        viewport: { width: phone.width, height: phone.height },
        deviceScaleFactor: 1,
        hasTouch: true,
        ...(engine === 'Chromium' ? { isMobile: true } : {}),
      });
      await context.addInitScript(CSP_WATCH);
      const page = await context.newPage();
      for (const path of PAGES) {
        await page.goto(origin + path, { waitUntil: 'networkidle' });
        for (const v of await cspSeen(page))
          failures.push(`${engine} ${phone.name} ${path}: CSP violation ${v}`);
        if (engine !== 'Chromium') continue;
        // Every element with words of its own starts at the gutter or further in (the full-bleed
        // map hero and the header bar's own 12 px edge are their own layouts).
        const early = await page.evaluate((gutter) => {
          const out = [];
          for (const el of document.querySelectorAll('main *, footer *')) {
            if (el.closest('.hero, .mapview, .sym')) continue;
            const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
            if (!own) continue;
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden')
              continue;
            if (el.closest('.sr-only')) continue;
            if (r.left < gutter - 0.5)
              out.push(
                `${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 30)}" at ${Math.round(r.left)}px`,
              );
          }
          return out.slice(0, 5);
        }, GUTTER.phone);
        for (const e of early)
          failures.push(`${phone.name} ${path}: ${e}, inside the ${GUTTER.phone}px gutter`);
        if (path !== '/') continue;
        const cut = await page.evaluate(() => {
          const hero = document.querySelector('.hero').getBoundingClientRect();
          return [...document.querySelectorAll('.hero .world .tag, .hero .world .lbl')]
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return (
                r.width > 0 &&
                r.right > hero.left &&
                r.left < hero.right &&
                (r.left < hero.left || r.right > hero.right)
              );
            })
            .map((el) => el.textContent.trim());
        });
        for (const c of cut)
          failures.push(`${phone.name}: the home map's "${c}" is cut by the window's edge`);
      }
      await context.close();
    }
    if (b !== browser) await b.close();
  }
} finally {
  await browser.close();
  server.close();
}
if (failures.length) {
  console.error(`Failed:\n${failures.join('\n')}`);
  process.exit(1);
}
console.log(
  `No CSP violation; on the audit's phones no word sits in the ${GUTTER.phone}px gutter and no label on the home map is cut. No page scrolls sideways; the home map hero is full-bleed with map text of ${fontSize.mapLabelMin}px or more, no two plates or markers overlapping, at most ${HERO_MAX_PLATES.wide} plates wide and ${HERO_MAX_PLATES.stacked} stacked, no smeared field, its first button above the fold at ${FOLD_SCREEN.width} x ${FOLD_SCREEN.height}, the header one row at ${HEADER_ROW_WIDTHS.join(', ')}px and every checked width, no seam where the map meets a plate's edge strip, and the content column at most ${CONTENT_MAX_WIDTH}px, at ${CHECK_WIDTHS.join(', ')}px. The phone menu opens and closes.`,
);
