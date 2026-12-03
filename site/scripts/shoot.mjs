// Screenshots of the built site (site/dist) for review, and real-browser checks, with the pages
// served under the real Content-Security-Policy (infra/src/security-headers.ts):
// - no CSP violation on any page (Chromium, and WebKit where Playwright has it);
// - no page scrolls sideways from a 360 px phone to a 1920 px screen;
// - the header is one 56 px row at every width, the content column at most 1152 px wide;
// - the home hero is 744 px tall on a desktop, and its first button shows on a 390 x 844 screen
//   without scrolling;
// - on touch (a coarse pointer) every link, button and summary outside a sentence has a 48 x 48
//   hit area (the kit's `hit` area, or its own box), and no text anywhere is under 13 px;
// - axe-core finds no violation on any page, in both themes (colour contrast included);
// - the phone menu opens as a modal sheet and closes on Escape, giving focus back.
// Uses the Playwright already on the machine (never installs a browser):
//   npm run build -w @huntclub/site
//   NODE_PATH=/opt/node-tools/node_modules node site/scripts/shoot.mjs docs/redesign/shadcn-4/after
// Writes <page>-<width>-<dark|daylight>.jpg (JPEG quality 80, at most 1280 wide), the home page
// whole at 1280 and 390 (dark), and home-390-menu-dark.jpg with the menu open.
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const require = createRequire(import.meta.url);
const { chromium, webkit } = require('playwright');

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = join(SITE, '..');
const fromRoot = async (file) => (await runnerImport(join(ROOT, file))).module;
const { contentSecurityPolicy } = await fromRoot('infra/src/security-headers.ts');
const { UI_MIN_TEXT } = await fromRoot('packages/design/src/ui.ts');
const { sizes } = await fromRoot('packages/design/src/sizes.ts');
const { MENU_SHEET_ID, MENU_TOGGLE_ATTR } = await fromRoot('site/src/menu/menu.ts');
const CSP = contentSecurityPolicy({ name: 'dev' });
const AXE = readFileSync(
  createRequire(join(ROOT, 'packages/ui/package.json')).resolve('axe-core/axe.min.js'),
  'utf8',
);

const DIST = join(SITE, 'dist');
const OUT = resolve(process.argv[2] ?? 'docs/redesign/shadcn-4/after');
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };
const HEADER_HEIGHT = 56;
const CONTENT_MAX = 1152;
const HERO_HEIGHT = 744;
const SHOTS = {
  home: '/',
  features: '/features',
  clubs: '/clubs',
  pricing: '/pricing',
  download: '/download',
  join: '/join#x',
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
const CHECK_WIDTHS = [360, 375, 390, 600, 768, 1023, 1024, 1280, 1440, 1920];
const TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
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

const failures = [];
const fail = (msg) => failures.push(msg);
/** Records every CSP violation a page reports. */
const CSP_WATCH = `window.__csp = []; document.addEventListener('securitypolicyviolation',
  (e) => window.__csp.push(e.violatedDirective + ' ' + (e.blockedURI || 'inline')));`;

async function open(page, path) {
  await page.goto(origin + path, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
}

/** Loads the lazy pictures below the fold (for a whole-page shot), then back to the top. */
async function loadAll(page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) {
      scrollTo(0, y);
      await new Promise((ok) => setTimeout(ok, 50));
    }
    scrollTo(0, 0);
  });
  await page.waitForLoadState('networkidle');
}

const browser = await chromium.launch();

// 1. Screenshots, and CSP on every page in both themes.
for (const [theme, scheme] of Object.entries(THEMES)) {
  for (const viewport of [DESKTOP, PHONE]) {
    const context = await browser.newContext({ viewport, colorScheme: scheme });
    await context.addInitScript(CSP_WATCH);
    const page = await context.newPage();
    for (const path of PAGES) {
      await open(page, path);
      const seen = await page.evaluate(() => window.__csp);
      if (seen.length) fail(`CSP ${path} ${viewport.width} ${theme}: ${seen.join(', ')}`);
    }
    for (const [name, path] of Object.entries(SHOTS)) {
      await open(page, path);
      const file = (suffix = '') => join(OUT, `${name}-${viewport.width}-${theme}${suffix}.jpg`);
      await page.screenshot({ path: file(), type: 'jpeg', quality: 80 });
      if (name === 'home' && theme === 'dark') {
        await loadAll(page);
        await page.screenshot({ path: file('-full'), type: 'jpeg', quality: 80, fullPage: true });
      }
    }
    await context.close();
  }
}

// 2. Layout at every width: no sideways scroll, a 56 px header, the content column.
{
  const context = await browser.newContext({ viewport: PHONE });
  const page = await context.newPage();
  for (const width of CHECK_WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of PAGES) {
      await open(page, path);
      const m = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        inner: window.innerWidth,
        header: document.querySelector('header').getBoundingClientRect().height,
        column: Math.max(
          ...[...document.querySelectorAll('main .max-w-6xl')].map(
            (el) => el.getBoundingClientRect().width,
          ),
        ),
      }));
      if (m.scroll > m.inner)
        fail(`${path} at ${width}: scrolls sideways (${m.scroll} > ${m.inner})`);
      if (m.header !== HEADER_HEIGHT) fail(`${path} at ${width}: header ${m.header} px`);
      if (m.column > CONTENT_MAX) fail(`${path} at ${width}: content column ${m.column} px`);
    }
  }
  await page.setViewportSize(DESKTOP);
  await open(page, '/');
  const hero = await page.evaluate(
    () => document.querySelector('main > section').getBoundingClientRect().height,
  );
  if (hero !== HERO_HEIGHT) fail(`home hero at 1280: ${hero} px tall, not ${HERO_HEIGHT}`);
  await context.close();
}

// 3. Touch: 48 hit areas, the fold, text sizes and the menu.
{
  const context = await browser.newContext({
    viewport: PHONE,
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  for (const path of PAGES) {
    await open(page, path);
    const problems = await page.evaluate(
      ([minTap, minText]) => {
        const out = [];
        const coarse = matchMedia('(pointer: coarse)').matches;
        if (!coarse) out.push('no coarse pointer in the touch context');
        for (const el of document.querySelectorAll('a, button, summary')) {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height || el.closest('p, dd') || el.closest('dialog:not([open])'))
            continue;
          if (getComputedStyle(el).position === 'absolute' && el.matches('.sr-only')) continue;
          const after = getComputedStyle(el, '::after');
          const hit = after.content !== 'none' && after.position === 'absolute';
          const w = hit ? Math.max(r.width, parseFloat(after.width)) : r.width;
          const h = hit ? Math.max(r.height, parseFloat(after.height)) : r.height;
          if (w < minTap || h < minTap)
            out.push(
              `${el.textContent.trim() || el.getAttribute('aria-label')}: ${Math.round(w)} x ${Math.round(h)}`,
            );
        }
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const parent = n.parentElement;
          if (!n.textContent.trim() || !parent || !parent.getClientRects().length) continue;
          const size = parseFloat(getComputedStyle(parent).fontSize);
          if (size < minText) out.push(`text "${n.textContent.trim().slice(0, 30)}" at ${size} px`);
        }
        return out;
      },
      [sizes.minTapTarget, UI_MIN_TEXT],
    );
    for (const p of problems) fail(`touch ${path}: ${p}`);
  }
  await open(page, '/');
  const fold = await page.evaluate(
    () => document.querySelector('main a[href]').getBoundingClientRect().bottom,
  );
  if (fold > PHONE.height)
    fail(`home at 390 x 844: first button ends at ${fold} px, below the fold`);

  // The menu: a modal sheet, closed by Escape with focus back on the toggle.
  const toggle = page.locator(`[${MENU_TOGGLE_ATTR}]`);
  await toggle.click();
  await page.waitForTimeout(300);
  if (!(await page.evaluate((id) => document.getElementById(id).matches(':modal'), MENU_SHEET_ID)))
    fail('menu: the sheet did not open as a modal');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') fail('menu: aria-expanded not true');
  await page.screenshot({ path: join(OUT, 'home-390-menu-dark.jpg'), type: 'jpeg', quality: 80 });
  await page.keyboard.press('Escape');
  const after = await page.evaluate(
    ([id, attr]) => ({
      open: document.getElementById(id).open,
      focused: document.activeElement?.hasAttribute(attr),
    }),
    [MENU_SHEET_ID, MENU_TOGGLE_ATTR],
  );
  if (after.open || !after.focused) fail(`menu: Escape left it ${JSON.stringify(after)}`);
  await context.close();
}

// 3b. The menu on a phone on its side in Safari with its bars showing (734 x 343, the shortest
// window, PHONE_VIEWPORTS): the sheet fits the window and scrolls to its last button.
{
  const SIDEWAYS = { width: 734, height: 343 };
  const context = await browser.newContext({
    viewport: SIDEWAYS,
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await open(page, '/');
  await page.locator(`[${MENU_TOGGLE_ATTR}]`).click();
  await page.waitForTimeout(300);
  const menu = await page.evaluate((id) => {
    const sheet = document.getElementById(id);
    const last = [...sheet.querySelectorAll('a')].at(-1);
    last.scrollIntoView({ block: 'end' });
    const r = last.getBoundingClientRect();
    return {
      height: sheet.getBoundingClientRect().height,
      lastBottom: r.bottom,
      lastText: last.textContent,
    };
  }, MENU_SHEET_ID);
  console.log(
    `menu at 734 x 343: ${Math.round(menu.height)} px tall, "${menu.lastText}" ends at ${Math.round(menu.lastBottom)}`,
  );
  if (menu.height > SIDEWAYS.height) fail(`menu at 734 x 343: ${menu.height} px tall`);
  if (menu.lastBottom > SIDEWAYS.height) fail(`menu at 734 x 343: "${menu.lastText}" cut off`);
  await page.screenshot({
    path: join(OUT, 'home-734x343-menu-dark.jpg'),
    type: 'jpeg',
    quality: 80,
  });
  await context.close();
}

// 4. axe-core in both themes (CSP bypassed only so the checker itself can load).
for (const [theme, scheme] of Object.entries(THEMES)) {
  for (const viewport of [DESKTOP, PHONE]) {
    const context = await browser.newContext({ viewport, colorScheme: scheme, bypassCSP: true });
    const page = await context.newPage();
    for (const path of PAGES) {
      await open(page, path);
      await page.addScriptTag({ content: AXE });
      const violations = await page.evaluate(async () => {
        const result = await window.axe.run(document);
        return result.violations.map(
          (v) =>
            `${v.id}: ${v.nodes
              .map((n) => n.target.join(' '))
              .slice(0, 3)
              .join(', ')}`,
        );
      });
      for (const v of violations) fail(`axe ${path} ${viewport.width} ${theme}: ${v}`);
    }
    await context.close();
  }
}
await browser.close();

// 5. WebKit, where Playwright has it: the CSP holds there too.
try {
  const wk = await webkit.launch();
  const context = await wk.newContext({ viewport: PHONE });
  await context.addInitScript(CSP_WATCH);
  const page = await context.newPage();
  for (const path of PAGES) {
    await open(page, path);
    const seen = await page.evaluate(() => window.__csp);
    if (seen.length) fail(`CSP (WebKit) ${path}: ${seen.join(', ')}`);
  }
  await wk.close();
} catch (error) {
  console.log(`WebKit not checked: ${String(error).split('\n')[0]}`);
}
server.close();

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`Screenshots in ${OUT}; every check passed.`);
