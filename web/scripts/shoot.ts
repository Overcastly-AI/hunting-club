// Browser checks and screenshots of the admin over sample data (the dev-only demo, src/demo),
// served from the kit build with the real security headers (infra/src/security-headers.ts).
// For every page at 1280 and 390 px wide (Stands and zones also at 500 and on the iPhone audit's
// phones on their side, PHONE_VIEWPORTS; My club at CLUB_VIEWPORTS: 1280, a 768 tablet, a 390
// phone, an SE upright (375 x 667) and an 851 x 393 phone on its side, the last four with touch), in the dark and
// daylight themes (the audit's phones dark only), it checks:
// no Content-Security-Policy violation, no horizontal scroll, axe with no serious or critical
// issue, and that the phone's More sheet takes focus and gives it back to the More tab. On My
// club it measures the map chrome's real rects against the coverage budget (docs/DESIGN.md
// "Map chrome" 1, the shared measureCoverage) and fails above it at rest, while drawing and
// while placing a stand;
// every My club shot's coverage is printed. On every My club shot no zone name takes a tap at a
// stand's middle and no stand marker covers a zone name. Editors (property line, zone, Add
// stand) must fill the open map with the property (a saved area's editor, opened from its row:
// the zone, a 2 acre one too, as far as the deepest zoom goes), no corner handles overlapping;
// Layers must sit whole inside the map and off the sheet (Fit property and Zones on top); the
// pill's card keeps every cell to one line (at 375 too) and leaves Layers and Find me on top;
// raising the sheet must not move the map; and Show
// more while placing a stand opens at the top with Stand name and Type in sight (SE and iPhone
// 15 upright). Stands and zones (also on the phones on their side) must show the map beside the
// list on a short window, the property filling the map; a selected zone fills it, a selected stand
// is centred, and the selected row is in view, clear of the map. On the touch phones My club is also pinched (one finger
// on a stand) and double tapped with real touch events: the map must zoom and the page must not.
// On phones (PHONE_VIEWPORTS, from the iPhone audit)
// it checks that the sign-in email field is in the first screen on an SE and no sample map shows
// there, every tab and More are on screen either way up, the full-screen Club QR code opens at
// its top with the whole code in the window, Layers closed by a tap leaves no ring or tooltip, the More sheet (with the club and the
// account) and the stand drawer stay within the sheet's full detent with Sign out reachable, and
// the roster filter's words keep to one line ("phones" in the shot list runs only these). The
// admin pages (Club settings, Roster, Stands and zones, Harvests, Map packs, Billing) measure every Button,
// their DataTables stacked into rows 48 or taller with the tab bar, and no words under 13 px. The
// shell and sign-in (redesign 1b) are shot at SHELL_VIEWPORTS in both themes, measuring every UI
// kit Button's height and every shell control's 48 x 48 touch hit area. Screenshots (deviceScaleFactor 1) go to
// docs/redesign/<folder>/ (m2 unless named), optionally only the named shots. The sample
// property's committed aerial map pack (sample-pack/, built by scripts/sample-pack.ts) is
// served with range requests, as CloudFront serves packs: at the demo club's key (My club)
// and at the public sample key (sign-in).
// My club's live USGS tiles load from the one USGS host the CSP allows (through HTTPS_PROXY when
// set); the shots wait for the network to settle so the tiles are in the picture.
// Uses the preinstalled Playwright (never `playwright install`).
//
// Before the tile host is deployed (or to try a build), TILE_HOST_CONTOURS=<archive> and
// TILE_HOST_PUBLIC_LAND=<archive> stand in for it (tileHostStandIn.ts).
//
//   npm run build:kit -w @huntclub/web
//   cd web && NODE_USE_ENV_PROXY=1 NODE_PATH=/opt/node-tools/node_modules \
//     node ../scripts/run-ts.mjs scripts/shoot.ts [folder] [shot,shot,...]
import { type PhoneViewport } from '@huntclub/design';
import { ADMIN_PATH } from '@huntclub/shared/app';
import { mkdirSync, readFileSync } from 'node:fs';
import { serveKit } from './kitServer';
import { controlReport, adminReport } from './shoot/adminChecks';
import { launchRun, load, type Browser, type Run } from './shoot/browser';
import { firstPaintChecks } from './shoot/firstPaint';
import { firstPaintReport } from './shoot/firstPaintCases';
import { paneReport } from './shoot/loadingChecks';
import { fillReport } from './shoot/mapChecks';
import { ONLY_SHOTS, OUT, WEB } from './shoot/output';
import { phoneChecks, type PhonePage } from './shoot/phoneChecks';
import { runShot, type ShotRun } from './shoot/runShot';
import { SHOTS } from './shoot/shots';
import { standsReport } from './shoot/standsChecks';
import { touchReport } from './shoot/touchChecks';
import { THEMES, type Page } from './shoot/types';
import { takenAt, viewportsFor } from './shoot/viewports';

/** Loads the demo on a phone with touch, in the dark theme, in `engine`. */
const phoneOpener =
  (run: Run, origin: string) =>
  (engine: Browser) =>
  async (scenario: string, hash: string, phone: PhoneViewport) => {
    const context = await run.newContext(
      {
        viewport: { width: phone.width, height: phone.height },
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
        timezoneId: 'America/Chicago',
      },
      engine,
    );
    const page = (await context.newPage()) as unknown as PhonePage;
    await page.goto(`${origin}${ADMIN_PATH}?demo=${scenario}${hash}`);
    await page.waitForSelector('h1');
    await page.waitForTimeout(400);
    const close = page.close.bind(page);
    page.close = async () => {
      await close();
      await context.close();
    };
    return page;
  };

/** The iPhone audit's checks, in Chromium and in WebKit where Playwright's is installed. */
async function runPhones(run: Run, origin: string, problems: string[]) {
  // WebKit, where Playwright's is installed (it is never installed here, `playwright install`).
  const webkit = await run.launch(run.playwright.webkit).catch(() => null);
  if (!webkit) console.log('WebKit is not installed here: its phone checks are skipped.');
  const opener = phoneOpener(run, origin);
  try {
    await phoneChecks(opener(run.browser), problems, webkit ? opener(webkit) : undefined);
  } finally {
    await webkit?.close();
  }
}

/** The first paint on slow 3G, each case in a fresh context. */
const runFirstPaint = (run: Run, origin: string, problems: string[]) =>
  firstPaintChecks(
    async (viewport) => {
      const context = await run.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: 1,
        ...(viewport.touch ? { isMobile: true, hasTouch: true } : {}),
        reducedMotion: 'reduce',
      });
      return { context, page: (await context.newPage()) as unknown as Page };
    },
    origin,
    problems,
  );

/** Every shot (or the named ones) at each of its viewports and themes; how many were taken. */
async function runShots(shotRun: ShotRun, only: string[] | undefined) {
  let count = 0;
  for (const shot of SHOTS) {
    if (only && !only.includes(shot.name)) continue;
    for (const viewport of viewportsFor(shot))
      for (const theme of Object.keys(THEMES) as (keyof typeof THEMES)[]) {
        if (!takenAt(shot, viewport, theme)) continue;
        await runShot(shotRun, shot, viewport, theme);
        count += 1;
      }
  }
  return count;
}

/** What the checks measured, then every problem (failing the run) or the all-clear. */
function report(count: number, coverage: string[], problems: string[]) {
  console.log(`${count} screenshots in ${OUT}`);
  if (coverage.length) console.log(['Map chrome coverage:', ...coverage].join('\n'));
  if (touchReport.length) console.log(['Touch (map zoom):', ...touchReport].join('\n'));
  if (fillReport.length)
    console.log(['Editors (the property in the open map):', ...fillReport].join('\n'));
  if (standsReport.length) console.log(['Stands and zones:', ...standsReport].join('\n'));
  if (controlReport.length) console.log(['Control sizes:', ...controlReport].join('\n'));
  if (adminReport.length) console.log(['Admin pages (rows, text):', ...adminReport].join('\n'));
  if (paneReport.length) console.log(['Sign-in map pane:', ...paneReport].join('\n'));
  if (firstPaintReport.length)
    console.log(['First paint (slow 3G):', ...firstPaintReport].join('\n'));
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log('No CSP violations, no sideways scroll, no serious or critical axe issues.');
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const axeSource = readFileSync(load.resolve('axe-core/axe.min.js'), 'utf8');
  const { server, origin } = await serveKit(WEB);
  const only = ONLY_SHOTS?.split(',');
  const run = await launchRun();
  const problems: string[] = [];
  const coverage: string[] = [];
  let count = 0;
  try {
    if (!only || only.includes('phones')) await runPhones(run, origin, problems);
    if (!only || only.includes('first-paint')) await runFirstPaint(run, origin, problems);
    count = await runShots({ run, origin, axeSource, problems, coverage }, only);
  } finally {
    await run.browser.close();
    server.close();
  }
  report(count, coverage, problems);
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
