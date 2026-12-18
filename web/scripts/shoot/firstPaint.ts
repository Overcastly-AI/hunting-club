// The first paint on slow 3G (see firstPaintCases.ts): each case's cold load, its frames sampled
// until React draws, the sampled frame checked and kept, and the steady pages' cards held.
import { basemapPalettes, breakpoints, THEME_STORAGE_KEY, themes } from '@huntclub/design';
import {
  CLUB_MAP_LAYER_CHOICES,
  mapStyleIdOf,
  parseLayerChoices,
  SECURE_KEYS,
} from '@huntclub/shared';
import { ADMIN_PATH } from '@huntclub/shared/app';
import { join } from 'node:path';
import { LAYERS_STORAGE_KEY } from '../../src/map/storedMapStyle';
import { MORE_LABEL, TABS } from '../../src/shell/tabBar';
import {
  FIRST_PAINT_CASES,
  FIRST_PAINT_FRAME,
  FIRST_PAINT_SAMPLE_MS,
  FIRST_PAINT_VIEWPORTS,
  type FirstPaintFrame,
  firstPaintReport,
  FRAME_MS,
  isSteady,
  type OpenFresh,
  rgb,
  SLOW_3G,
} from './firstPaintCases';
import { OUT } from './output';
import { loadedStage, steadyChecks } from './steady';
import { type Page, THEMES, type Viewport } from './types';

type FirstPaintCase = (typeof FIRST_PAINT_CASES)[number];

export async function firstPaintChecks(open: OpenFresh, origin: string, problems: string[]) {
  for (const viewport of FIRST_PAINT_VIEWPORTS)
    for (const firstPaintCase of FIRST_PAINT_CASES)
      await checkCase(open, origin, viewport, firstPaintCase, problems);
}

/** One case's cold load at `viewport`: its frames, its sampled frame and its steady cards. */
async function checkCase(
  open: OpenFresh,
  origin: string,
  viewport: Viewport,
  firstPaintCase: FirstPaintCase,
  problems: string[],
) {
  const { path, theme, club, firstVisit } = firstPaintCase;
  const label = caseLabel(firstPaintCase, viewport);
  // A steady page's club loaded first: where its boxes land, and what it keeps for its
  // placeholder on this device (Billing's shape), as a cold load after a visit has it (on a
  // first visit, nothing).
  const steadyPage = isSteady(path) ? { open, origin, viewport, theme, path } : null;
  const loaded = club && steadyPage ? await loadedStage(steadyPage, club) : null;
  const stored = storedFor(firstPaintCase, firstVisit ? {} : loaded?.kept);
  const { context, page } = await coldLoad(
    open,
    `${origin}${ADMIN_PATH}#/${path}`,
    viewport,
    stored,
  );
  const { frames, sample } = await sampleFrames(page, label);
  frameChecks(frames, label, problems);
  if (!sample) {
    problems.push(
      `${label}: no frame ${FIRST_PAINT_SAMPLE_MS} ms after the first paint before React drew (${frames.length} frames)`,
    );
  } else {
    sampleChecks(sample, firstPaintCase, viewport, label, problems);
    if (loaded && steadyPage)
      await steadyChecks({
        ...steadyPage,
        label,
        loaded,
        firstVisit,
        first: sample.steady,
        problems,
      });
    firstPaintReport.push(
      `${label}: first paint at ${sample.paintedAt} ms, sampled at ${sample.at} ms, React drew at ${frames.at(-1)?.at} ms (app styles on: ${frames.at(-1)?.appStyles})`,
    );
  }
  for (const v of await page.evaluate<string[]>('window.__csp'))
    problems.push(`${label}: CSP violation ${v}`);
  await context.close();
}

/** The case as its problems, report lines and picture name it. */
const caseLabel = (
  { path, theme, basemap, club, firstVisit }: FirstPaintCase,
  viewport: Viewport,
) =>
  `first-paint ${path}${basemap ? ` ${basemap}` : ''}${club ? ` ${club}` : ''}${firstVisit ? ' first-visit' : ''} ${viewport.name} ${THEMES[theme]}`;

/** A kept session's browser storage: the theme, a refresh token, the stored basemap, `kept`. */
const storedFor = (
  { theme, basemap }: FirstPaintCase,
  kept: Record<string, string> | undefined,
): Record<string, string> => ({
  [THEME_STORAGE_KEY]: theme,
  [SECURE_KEYS.webClubRefreshToken]: 'kept',
  ...(basemap ? { [LAYERS_STORAGE_KEY]: JSON.stringify({ basemap }) } : {}),
  ...kept,
});

/** A kept session's cold load of `url` under slow 3G, `stored` in its browser storage. */
async function coldLoad(
  open: OpenFresh,
  url: string,
  viewport: Viewport,
  stored: Record<string, string>,
) {
  const { context, page } = await open(viewport);
  await context.addInitScript(
    `try { for (const [k, v] of Object.entries(${JSON.stringify(stored)})) localStorage.setItem(k, v); } catch {}
         window.__csp = [];
         document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));`,
  );
  const cdp = await context.newCDPSession(page as never);
  await cdp.send('Network.enable', {});
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: SLOW_3G.latency,
    downloadThroughput: (SLOW_3G.kbps * 1000) / 8,
    uploadThroughput: (SLOW_3G.kbps * 1000) / 8,
  });
  const goto = page.goto.bind(page) as (u: string, o: object) => Promise<unknown>;
  await goto(url, { waitUntil: 'commit' });
  return { context, page };
}

/**
 * Frames every FRAME_MS until React draws (the hand-over is checked too), or about 15 s; the one
 * FIRST_PAINT_SAMPLE_MS after the first paint is the sample, its picture kept.
 */
async function sampleFrames(page: Page, label: string) {
  const frames: FirstPaintFrame[] = [];
  let sample: FirstPaintFrame | undefined;
  for (let i = 0; i < 150; i++) {
    const frame = await page.evaluate<FirstPaintFrame>(FIRST_PAINT_FRAME);
    frames.push(frame);
    if (frame.react) break;
    if (
      !sample &&
      frame.paintedAt !== null &&
      frame.at >= frame.paintedAt + FIRST_PAINT_SAMPLE_MS
    ) {
      sample = frame;
      const shoot = page.screenshot.bind(page) as (o: object) => Promise<unknown>;
      await shoot({
        path: join(OUT, `${label.replace(/ /g, '-')}.jpg`),
        type: 'jpeg',
        quality: 55,
      });
    } else await page.waitForTimeout(FRAME_MS);
  }
  return { frames, sample };
}

/** React drew in time, every frame after the first paint shows the placeholder, never unstyled. */
function frameChecks(frames: FirstPaintFrame[], label: string, problems: string[]) {
  if (!frames.at(-1)?.react)
    problems.push(`${label}: React had not drawn after ${frames.length} frames`);
  const blank = frames.filter((f) => f.paintedAt !== null && !f.react && !f.shown);
  if (blank.length)
    problems.push(`${label}: ${blank.length} frames after the first paint show no placeholder`);
  // The app's stylesheets load without blocking the first paint; React never draws unstyled.
  const unstyled = frames.find((f) => f.react && !f.appStyles);
  if (unstyled)
    problems.push(`${label}: React drew at ${unstyled.at} ms before the app's stylesheets were on`);
}

/**
 * The sampled frame: the page's placeholder in its theme's canvas, the tab bar's words on a phone,
 * and on My club the map in its stored style's ground (with the panel's rows on a desktop).
 */
function sampleChecks(
  sample: FirstPaintFrame,
  { path, theme, basemap }: FirstPaintCase,
  viewport: Viewport,
  label: string,
  problems: string[],
) {
  const want = (hex: string) => rgb(hex);
  const desktop = viewport.width >= breakpoints.desktop;
  if (sample.page !== path || !sample.shown)
    problems.push(`${label}: the first paint is blank (page ${sample.page})`);
  if (sample.canvas !== want(themes[theme].colors.canvas))
    problems.push(`${label}: the page is ${sample.canvas}, not the theme's canvas`);
  if (!desktop) {
    const words = [...TABS.map((t) => t.label), MORE_LABEL];
    if (!sample.tabs || words.some((w) => !sample.tabs!.includes(w)))
      problems.push(`${label}: the tab bar reads "${sample.tabs}", not ${words.join(', ')}`);
  }
  if (path !== 'club') return;
  const style = mapStyleIdOf(
    parseLayerChoices(basemap ? { basemap } : {}, CLUB_MAP_LAYER_CHOICES),
    theme,
  );
  const ground = want(basemapPalettes[style].ground);
  if (sample.map !== ground)
    problems.push(`${label}: the map's place is ${sample.map}, not ${style}'s ground ${ground}`);
  if (desktop && sample.rows === 0) problems.push(`${label}: no Needs you rows beside the map`);
}
