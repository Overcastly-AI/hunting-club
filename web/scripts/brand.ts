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
import { ADMIN_PATH, CHECKOUT_RETURN_PATHS } from '@huntclub/shared/app';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { serveSite } from '../../site/scripts/serveSite';
import { OUT, ROOT, WEB } from './brand/paths';
import { previewHtml } from './brand/preview';
import { serveKit } from './kitServer';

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
