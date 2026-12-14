// One shot at one viewport and theme: the page loaded as the shot asks, its act, the shot's own
// checks and every page's (CSP, console errors, failed tiles, sideways scroll, axe), then the
// screenshot.
import { breakpoints, formatCoverage, measureCoverage, THEME_STORAGE_KEY } from '@huntclub/design';
import { MAP_TILE_ORIGINS } from '@huntclub/shared';
import { ADMIN_PATH } from '@huntclub/shared/app';
import { join } from 'node:path';
import type { Run, ShotPage } from './browser';
import { chromeRects } from './mapActions';
import { labelChecks } from './mapChecks';
import { OUT } from './output';
import { GROUND_DRAWN } from './selectors';
import { touchChecks } from './touchChecks';
import { THEMES, type Page, type Shot, type Viewport } from './types';

/** What every shot shares: the run, the kit's origin, axe's source and where findings go. */
export interface ShotRun {
  run: Run;
  origin: string;
  axeSource: string;
  problems: string[];
  /** Each measured My club shot's map chrome coverage. */
  coverage: string[];
}

/** The shot's context: its window, touch, time zone and place, its theme stored, CSP watched. */
async function shotContext(
  { run }: ShotRun,
  shot: Shot,
  viewport: Viewport,
  theme: keyof typeof THEMES,
) {
  const context = await run.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 1,
    ...(viewport.touch ? { isMobile: true, hasTouch: true } : {}),
    reducedMotion: 'reduce',
    // The sample club is in Illinois: its sunrise and sunset read in its own time.
    timezoneId: 'America/Chicago',
    ...(shot.geolocation ? { geolocation: shot.geolocation, permissions: ['geolocation'] } : {}),
  });
  await context.addInitScript(
    `try { localStorage.setItem(${JSON.stringify(THEME_STORAGE_KEY)}, ${JSON.stringify(theme)}); } catch {}
             window.__csp = [];
             document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));`,
  );
  return context;
}

/** The page's console errors, and every tile request that fails or is refused. */
function watchPage(page: ShotPage) {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  // Every tile request that fails (CORS, network) or is refused: none may (UAT
  // 2026-12-06: every public land tile failed CORS in Chromium).
  const failedTiles: string[] = [];
  const isTile = (url: string) => MAP_TILE_ORIGINS.some((o) => url.startsWith(o));
  const short = (url: string) => url.slice(0, 120);
  page.on('requestfailed', (r) => {
    const why = r.failure()?.errorText ?? '';
    // A tile MapLibre no longer wants (the view moved on) is cancelled, not failed.
    if (isTile(r.url()) && !/ERR_ABORTED/.test(why)) failedTiles.push(`${why} ${short(r.url())}`);
  });
  page.on('response', (r) => {
    if (isTile(r.url()) && r.status() >= 400) failedTiles.push(`${r.status()} ${short(r.url())}`);
  });
  return { errors, failedTiles };
}

/** Loads the shot's page and waits until it is up (and its map drawn, where it has one). */
async function openShot(page: Page, origin: string, shot: Shot, width: number) {
  await page.goto(`${origin}${ADMIN_PATH}${shot.path ?? `?demo=${shot.scenario}${shot.hash}`}`);
  await page.waitForSelector(shot.ready ?? 'h1');
  await page.waitForTimeout(400);
  // My club and sign-in draw the sample pack once the archive is read.
  if (
    (shot.hash === '#/club' && !['noClub', 'loading', 'noLine'].includes(shot.scenario)) ||
    // Sign-in draws the sample's map beside the form on a desktop only.
    (shot.scenario === 'signedOut' && width >= breakpoints.desktop)
  )
    await page.waitForSelector(GROUND_DRAWN);
}

/** My club's map chrome measured, failing over the budget where the shot holds it to one. */
async function coverageCheck(
  page: Page,
  { coverage, problems }: ShotRun,
  shot: Shot,
  label: string,
  width: number,
) {
  if (!shot.coverage) return;
  const { map, overlays } = await chromeRects(page);
  const report = measureCoverage(map, overlays, width);
  coverage.push(
    `${label}: ${formatCoverage(report.fraction)} of the map (budget ${formatCoverage(report.budget)})`,
  );
  if (shot.coverage === 'budget' && !report.withinBudget)
    problems.push(
      `${label}: map chrome covers ${formatCoverage(report.fraction)}, over the ${formatCoverage(report.budget)} budget`,
    );
}

/** Every page's checks: no CSP violation, console error or failed tile, no sideways scroll, axe. */
async function pageChecks(
  page: Page,
  { axeSource, problems }: ShotRun,
  label: string,
  { errors, failedTiles }: ReturnType<typeof watchPage>,
) {
  const csp = await page.evaluate<string[]>('window.__csp');
  for (const v of csp) problems.push(`${label}: CSP violation ${v}`);
  for (const e of errors) problems.push(`${label}: console error ${e}`);
  if (failedTiles.length)
    problems.push(`${label}: ${failedTiles.length} tile requests failed, first ${failedTiles[0]}`);
  const overflow = await page.evaluate<number>(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  );
  if (overflow > 0) problems.push(`${label}: scrolls sideways by ${overflow}px`);
  await page.evaluate(`${axeSource};0`);
  const axe = await page.evaluate<string[]>(
    `axe.run(document).then((r) => r.violations
               .filter((v) => v.impact === 'serious' || v.impact === 'critical')
               .map((v) => v.id + ' (' + v.impact + '): ' + v.nodes.map((n) => n.target.join(' ')).join(', ')))`,
  );
  for (const a of axe) problems.push(`${label}: axe ${a}`);
}

/** The More tab: expanded and its sheet holding focus while open, focus back on close. */
async function moreSheetFocus(page: Page, label: string, problems: string[]) {
  await page.getByRole('button', { name: /^More/ }).click();
  await page.waitForSelector('dialog[open]');
  for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
  const inside = await page.evaluate<boolean>(
    "!!document.activeElement && !!document.activeElement.closest('dialog[open]')",
  );
  if (!inside) problems.push(`${label}: focus left the More sheet`);
  await page.keyboard.press('Escape');
  const back = await page.evaluate<string>(
    "document.querySelector('dialog[open]') ? 'open' : (document.activeElement && document.activeElement.getAttribute('aria-expanded')) || ''",
  );
  if (back !== 'false') problems.push(`${label}: Esc did not return focus to More`);
}

/** Shoots `shot` at `viewport` in `theme`, adding what is wrong to the run's problems. */
export async function runShot(
  shotRun: ShotRun,
  shot: Shot,
  viewport: Viewport,
  theme: keyof typeof THEMES,
) {
  const { width } = viewport;
  const { problems } = shotRun;
  const context = await shotContext(shotRun, shot, viewport, theme);
  const page = await context.newPage();
  const watched = watchPage(page);
  const label = `${shot.name} ${viewport.name} ${THEMES[theme]}`;
  await openShot(page, shotRun.origin, shot, width);
  if (shot.act) await shot.act(page);
  await page.waitForLoadState('networkidle');
  await coverageCheck(page, shotRun, shot, label, width);
  if (shot.hash === '#/club') await labelChecks(page, label, problems);
  if (shot.check) await shot.check(page, label, problems);
  await pageChecks(page, shotRun, label, watched);
  if (shot.name === 'roster' && width === 390) await moreSheetFocus(page, label, problems);
  await page.screenshot({
    path: join(OUT, `${shot.name}-${viewport.name}-${THEMES[theme]}.png`),
    fullPage: !shot.windowOnly,
  });
  if (viewport.touch && shot.name === 'my-club')
    await touchChecks(page, await context.newCDPSession(page), label, problems);
  await context.close();
}
