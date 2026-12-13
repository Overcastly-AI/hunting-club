// The Overcastly brand's visual checks (Design's topo logo, 2026-12-11), in Chromium:
// 1. docs/redesign/brand/preview-full-set.png: every committed logo asset (app icon and splash,
//    the iOS per-size icons, Android's adaptive layers, the favicons and the 180 home screen icon)
//    and the header lockups in live Archivo text, light and dark, with the 180/120/87/58/40 px
//    size strip on light and dark wallpaper. The assets are the committed files themselves
//    (`npm run icons -w @huntclub/design` writes them; a design test keeps them in sync).
// 2. Light and dark screenshots of the headers and sign-in at 1280 and 375 (web admin sign-in and
//    a page off /app/, the public site's home and download pages), with axe on each: it fails on
//    any serious or critical violation and prints every other one.
// Uses the preinstalled Playwright (never `playwright install`). Build first:
//   npm run build:kit -w @huntclub/web && npm run build -w @huntclub/site
//   cd web && node ../scripts/run-ts.mjs scripts/brand.ts
import {
  ANDROID_ICON_DIR,
  ANDROID_SMALL_FOREGROUNDS,
  APP_ICONS,
  APPLE_TOUCH_ICON,
  darkTheme,
  FAVICON_ICO,
  IOS_ICON_DIR,
  iosIconFile,
  LOGO_COLORS,
  LOGO_LOCKUP,
  LOGO_SMALL_MAX_PX,
  lightTheme,
  logoMarkSvg,
  logoVariantFor,
  measureLogo,
} from '@huntclub/design';
import { ADMIN_PATH, APP_NAME, CHECKOUT_RETURN_PATHS } from '@huntclub/shared/app';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { serveSite } from '../../site/scripts/serveSite';
import { serveKit } from './kitServer';

const WEB = process.cwd();
const ROOT = resolve(WEB, '..');
const OUT = join(ROOT, 'docs', 'redesign', 'brand');
const ASSETS = join(ROOT, 'app', 'assets');
const SITE_PUBLIC = join(ROOT, 'site', 'public');

/** The size strip Design asked for (px), and the wallpapers it is checked on (theme canvases). */
const STRIP = [180, 120, 87, 58, 40];
const WALLPAPERS = { light: lightTheme.colors, dark: darkTheme.colors } as const;

const png = (file: string) => `data:image/png;base64,${readFileSync(file).toString('base64')}`;
const svg = (markup: string) => `data:image/svg+xml,${encodeURIComponent(markup)}`;
const appIcon = (name: string) => png(join(ASSETS, APP_ICONS.find((i) => i.file === name)!.file));
const iosIcon = (size: number) =>
  size === 1024 ? appIcon('icon.png') : png(join(ASSETS, IOS_ICON_DIR, iosIconFile(size)));

/** The favicon.ico's own PNGs, cut out of the committed file (in sync with the mark by test). */
function faviconPngs(): { size: number; src: string }[] {
  const ico = readFileSync(join(SITE_PUBLIC, FAVICON_ICO.file));
  return FAVICON_ICO.images.map(({ size }, i) => {
    const entry = 6 + 16 * i;
    const at = ico.readUInt32LE(entry + 12);
    const data = ico.subarray(at, at + ico.readUInt32LE(entry + 8));
    return { size, src: `data:image/png;base64,${data.toString('base64')}` };
  });
}

/** The preview page: one sheet, tokens for every color, Archivo for every word. */
function previewHtml(): string {
  const font = readFileSync(
    createRequire(join(WEB, 'package.json')).resolve('@huntclub/design/fonts/Archivo-Latin.woff2'),
  ).toString('base64');
  const L = lightTheme.colors;
  const D = darkTheme.colors;
  const master = measureLogo('master');
  const small = measureLogo('small');
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  const lockup = (size: number, ink: string) =>
    `<span class="lockup" style="font-size:${size}px;color:${ink}"><img class="mark" src="${svg(
      logoMarkSvg({ variant: logoVariantFor(size * 1.4), bare: true }).replace(
        '<svg ',
        `<svg color="${ink}" `,
      ),
    )}" alt="">${APP_NAME}</span>`;
  const strip = (theme: keyof typeof WALLPAPERS) =>
    `<div class="strip" style="background:${WALLPAPERS[theme].canvas};color:${WALLPAPERS[theme].textSecondary}">${STRIP.map(
      (s) =>
        `<figure><img class="ios" src="${iosIcon(s)}" width="${s}" height="${s}" alt=""><figcaption>${s} px, ${logoVariantFor(s)}</figcaption></figure>`,
    ).join('')}</div>`;
  const favicons = faviconPngs();
  const touch = png(join(SITE_PUBLIC, APPLE_TOUCH_ICON.file));
  const fg = appIcon('android-icon-foreground.png');
  const bg = appIcon('android-icon-background.png');
  const smallFg = ANDROID_SMALL_FOREGROUNDS.map((f) => ({
    ...f,
    src: png(join(ASSETS, ANDROID_ICON_DIR, f.file)),
  }));
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Archivo;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 900;font-stretch:62% 125%}
*{box-sizing:border-box}body{margin:0;padding:40px;width:1600px;background:${L.canvas};color:${L.text};font:450 16px/1.5 Archivo}
h1{font-size:32px;font-weight:700;margin:0 0 4px}h2{font-size:20px;font-weight:650;margin:36px 0 12px}p{margin:0;color:${L.textSecondary}}
.row{display:flex;gap:24px;align-items:flex-end;flex-wrap:wrap}.card{border-radius:16px;padding:24px;display:flex;gap:24px;align-items:center}
.ios{border-radius:22.37%}figure{margin:0;display:flex;flex-direction:column;align-items:center;gap:8px}figcaption{font-size:13px}
.strip{display:flex;gap:32px;align-items:flex-end;padding:28px 32px;border-radius:16px}
.lockup{display:inline-flex;align-items:center;gap:${LOGO_LOCKUP.gap};font-weight:${LOGO_LOCKUP.weight};font-stretch:${LOGO_LOCKUP.stretch};letter-spacing:-0.01em;line-height:1}
.lockup .mark{height:${LOGO_LOCKUP.markHeight};width:auto}
.adaptive{position:relative;width:144px;height:144px;overflow:hidden}.adaptive img{position:absolute;inset:-24px;width:192px;height:192px}
.pix{image-rendering:pixelated}.tab{display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:10px 10px 0 0;font-size:14px}
</style></head><body>
<h1>${APP_NAME} logo: full set</h1>
<p>Topographic contours with your party's positions. Master: ${master.rings} contours, stroke ${master.stroke} of 64 (40 px at 1024), gaps at least ${(master.gap / master.stroke).toFixed(2)}x the stroke on the gentle side, ${pct(master.fill)} of the canvas along the ridge. Small master (${LOGO_SMALL_MAX_PX} px and below): ${small.rings} contours, stroke 7%.</p>
<h2>The final icon, and what it is made of (for Legal)</h2>
<div class="card" style="background:${L.raised};align-items:flex-start">
<img class="ios" src="${iosIcon(1024)}" width="240" height="240" alt="">
<div style="max-width:880px;font-size:17px">
<p style="color:${L.text};margin-bottom:12px">The icon shows only these shapes:</p>
<ol style="margin:0;padding-left:22px;display:grid;gap:8px">
<li>A dark plate (${LOGO_COLORS.logoBg}, graded to ${LOGO_COLORS.logoBgRaised} at the bottom). There is no light or orange version.</li>
<li>${master.rings} closed contour lines, in light grey, drawn around one elongated, lopsided ridge. The outer line is ${master.aspects.at(-1)!.toFixed(2)} times as long as it is wide, and the ridge is tilted ${Math.abs(master.tilt)} degrees, rising to the right. The innermost line is a long narrow loop, not a point.</li>
<li>The lines are not circles and do not share a centre: they crowd together on the upper right (gap ${(master.steepGap / master.gap).toFixed(2)} of the gentle side's), like a steep slope on a topographic map, and spread apart on the lower left.</li>
<li>Three dots sitting on the lines: two light grey (party members) and one orange (you, ${pct(master.youDiameter / 64)} of the icon's width). Each dot has a thin dark ring around it. Orange appears nowhere else. No dot is at the centre.</li>
<li>No waves, arcs, signal bars, antennas, letters or pictures of radios.</li>
</ol>
</div>
</div>
<h2>App icon (1024, iOS and Android round the corners) and splash</h2>
<div class="row">
<figure><img src="${iosIcon(1024)}" width="300" height="300" alt=""><figcaption>icon.png, 4-contour master</figcaption></figure>
<figure><img class="ios" src="${iosIcon(1024)}" width="180" height="180" alt=""><figcaption>Home screen, 60 pt (180 px)</figcaption></figure>
<figure><img class="ios" src="${iosIcon(87)}" width="87" height="87" alt=""><figcaption>Settings, 29 pt (87 px), small master</figcaption></figure>
<figure><div style="width:150px;height:300px;border-radius:24px;background:${D.plate};display:flex;align-items:center;justify-content:center"><img src="${appIcon('splash-icon.png')}" width="100" height="100" alt=""></div><figcaption>Splash (on the plate)</figcaption></figure>
<figure><div class="adaptive" style="border-radius:50%"><img src="${bg}" alt=""><img src="${fg}" alt=""></div><figcaption>Android adaptive, circle mask</figcaption></figure>
<figure><div class="adaptive" style="border-radius:32%"><img src="${bg}" alt=""><img src="${fg}" alt=""></div><figcaption>Android adaptive, squircle</figcaption></figure>
${smallFg
  .map(
    (f) =>
      `<figure><div class="adaptive" style="border-radius:50%;width:${f.size * (2 / 3)}px;height:${f.size * (2 / 3)}px"><img src="${bg}" alt="" style="inset:-${f.size / 6}px;width:${f.size}px;height:${f.size}px"><img src="${f.src}" alt="" style="inset:-${f.size / 6}px;width:${f.size}px;height:${f.size}px"></div><figcaption>Android ${f.density} (${f.size * (2 / 3)} px), small</figcaption></figure>`,
  )
  .join('')}
<figure><img src="${appIcon('android-icon-monochrome.png')}" width="144" height="144" alt="" style="background:${L.textSecondary};border-radius:50%"><figcaption>Android themed (monochrome)</figcaption></figure>
</div>
<h2>Size strip: 180, 120, 87, 58, 40 px on light and dark wallpaper</h2>
${strip('light')}<div style="height:16px"></div>${strip('dark')}
<h2>Header lockups: the bare mark and the wordmark in live Archivo 800 at 82% width</h2>
<div class="row">
<div class="card" style="background:${L.canvas};border:1px solid ${L.borderSubtle}">${lockup(20, L.text)}${lockup(44, L.text)}</div>
<div class="card" style="background:${D.plate}">${lockup(20, D.text)}${lockup(44, D.text)}</div>
</div>
<h2>Favicons (16: one ring, 32: two contours, 48: small master) at actual size and 8x, and the 180 home screen icon</h2>
<div class="row">
<div><div class="tab" style="background:${L.raised}"><img src="${favicons[0]!.src}" width="16" height="16" alt="">${APP_NAME}</div><div class="tab" style="background:${D.raised};color:${D.text}"><img src="${favicons[0]!.src}" width="16" height="16" alt="">${APP_NAME}</div></div>
${favicons
  .map(
    (f) =>
      `<figure><img class="pix" src="${f.src}" width="${f.size * 8}" height="${f.size * 8}" alt=""><figcaption>${f.size} px at 8x</figcaption></figure><figure><img src="${f.src}" width="${f.size}" height="${f.size}" alt=""><figcaption>${f.size}</figcaption></figure>`,
  )
  .join('')}
<figure><img class="ios" src="${touch}" width="180" height="180" alt=""><figcaption>apple-touch-icon.png (180)</figcaption></figure>
</div>
</body></html>`;
}

interface Browser {
  newContext(o: object): Promise<{
    newPage(): Promise<Page>;
    close(): Promise<void>;
  }>;
  close(): Promise<void>;
}
interface Page {
  setContent(html: string, o?: object): Promise<void>;
  goto(url: string, o?: object): Promise<unknown>;
  screenshot(o: object): Promise<Buffer>;
  evaluate<T>(script: string): Promise<T>;
  waitForSelector(selector: string): Promise<unknown>;
}

/** The changed screens: each lockup's page, signed out (no club data needed). */
const SHOTS = [
  { name: 'admin-sign-in', server: 'web', path: ADMIN_PATH, ready: 'input[type=email]' },
  {
    name: 'admin-checkout-done',
    server: 'web',
    path: CHECKOUT_RETURN_PATHS.success,
    ready: '[data-logo=lockup]',
  },
  { name: 'site-home', server: 'site', path: '/', ready: '[data-logo=lockup]' },
  { name: 'site-download', server: 'site', path: '/download', ready: '[data-logo=lockup]' },
] as const;
const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 375, height: 667 },
];

/** The whole set side by side (previewHtml), as one picture. */
async function shootPreview(browser: Browser) {
  const sheet = await browser.newContext({ viewport: { width: 1680, height: 900 } });
  const page = await sheet.newPage();
  await page.setContent(previewHtml(), { waitUntil: 'load' });
  await page.evaluate('document.fonts.ready.then(() => true)');
  await page.screenshot({ path: join(OUT, 'preview-full-set.png'), fullPage: true });
  console.log('preview-full-set.png');
  await sheet.close();
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const load = createRequire(join(WEB, 'package.json'));
  const { chromium } = load(['play', 'wright'].join('')) as {
    chromium: { launch(o?: object): Promise<Browser> };
  };
  const axeSource = readFileSync(load.resolve('axe-core/axe.min.js'), 'utf8');
  const browser = await chromium.launch();
  const problems: string[] = [];
  try {
    await shootPreview(browser);
    const web = await serveKit(WEB);
    const site = await serveSite(join(ROOT, 'site', 'dist'));
    const origins = { web: web.origin, site: site.origin };
    for (const scheme of ['light', 'dark'] as const)
      for (const viewport of VIEWPORTS) {
        const context = await browser.newContext({ viewport, colorScheme: scheme });
        for (const shot of SHOTS) {
          const p = await context.newPage();
          await p.goto(`${origins[shot.server]}${shot.path}`, { waitUntil: 'networkidle' });
          await p.waitForSelector(shot.ready);
          await p.evaluate('document.fonts.ready.then(() => true)');
          const file = `${shot.name}-${viewport.width}-${scheme}.png`;
          await p.screenshot({ path: join(OUT, file) });
          await p.evaluate(`${axeSource};0`);
          const violations = await p.evaluate<{ id: string; impact: string; nodes: number }[]>(
            'axe.run(document).then((r) => r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })))',
          );
          const serious = violations.filter((v) => ['serious', 'critical'].includes(v.impact));
          for (const v of serious) problems.push(`${file}: axe ${v.id} (${v.impact}, ${v.nodes})`);
          console.log(
            `${file}: axe ${violations.length ? violations.map((v) => `${v.id} (${v.impact})`).join(', ') : 'no violations'}`,
          );
        }
        await context.close();
      }
    web.server.close();
    site.server.close();
  } finally {
    await browser.close();
  }
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
}

void main();
