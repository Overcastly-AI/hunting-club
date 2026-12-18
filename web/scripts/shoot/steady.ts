// The steady pages (Billing, Stands and zones): their cards stand where they land from the first
// paint on, measured at each stage of a load.
import { THEME_STORAGE_KEY } from '@huntclub/design';
import { ADMIN_PATH } from '@huntclub/shared/app';
import { STEADY_ATTRIBUTE } from '../../src/components/shapes';
import { type DemoScenario } from '../../src/demo/demoScenarios';
import {
  KEPT_FOR_PLACEHOLDER,
  type OpenFresh,
  STEADY_BOXES,
  STEADY_PAGES,
  type SteadyBoxes,
  type SteadyFirstVisit,
  type SteadyPath,
  firstPaintReport,
} from './firstPaintCases';
import { THEMES, type Viewport } from './types';

/** A steady page as loaded: its club, its boxes and what it keeps for its placeholder. */
type Stage = { club: DemoScenario; boxes: SteadyBoxes; kept: Record<string, string> };

/**
 * A steady page (`path`) to load in a fresh browser (`open`) from `origin`, at `viewport` in
 * `theme`.
 */
type SteadyPage = {
  open: OpenFresh;
  origin: string;
  viewport: Viewport;
  theme: keyof typeof THEMES;
  path: SteadyPath;
};

/**
 * A steady page's checks (`steadyChecks`): the case's `label`, the page as `loaded`, whether this
 * is a `firstVisit`, the `first` paint's boxes, and the `problems` found so far.
 */
type SteadyCheck = SteadyPage & {
  label: string;
  loaded: Stage;
  firstVisit: boolean;
  first: SteadyBoxes;
  problems: string[];
};

/**
 * A steady page loaded as demo club `club`: its boxes where they land, and the browser storage it
 * keeps for its placeholder (KEPT_FOR_PLACEHOLDER), which a cold load then reads.
 */
export async function loadedStage(
  { open, origin, viewport, theme, path }: SteadyPage,
  club: DemoScenario,
): Promise<Stage> {
  const { context, page } = await open(viewport);
  await context.addInitScript(
    `try { localStorage.setItem(${JSON.stringify(THEME_STORAGE_KEY)}, ${JSON.stringify(theme)}); } catch {}`,
  );
  await page.goto(`${origin}${ADMIN_PATH}?demo=${club}#/${path}`);
  await page.waitForSelector('h1');
  // Loaded: the page's own boxes, not its placeholder's.
  await page.waitForSelector(`[${STEADY_ATTRIBUTE}]:not([data-shape])`);
  await page.waitForTimeout(300);
  const boxes = await page.evaluate<SteadyBoxes>(STEADY_BOXES('document'));
  const kept = await page.evaluate<Record<string, string>>(
    `Object.fromEntries(Object.keys(localStorage).filter((k) => ${JSON.stringify(KEPT_FOR_PLACEHOLDER)}.some((p) => k.startsWith(p))).map((k) => [k, localStorage.getItem(k)]))`,
  );
  await context.close();
  return { club, boxes, kept };
}

/**
 * A page's cards stand still from the first paint to its data (UI review 2026-12-09, round 3:
 * Billing's Invoices card moved 37 px when the title drew and 103 px when the data came; round
 * 4: a trial or a notice moved Billing's, and Stands and zones' moved 24 px beside the sidebar
 * and 88 px on a phone): with what the page kept on this device from its last load (`loaded`),
 * the first paint's boxes (`first`, sampled above) and those with the page's title drawn over its
 * placeholder (the `loading` demo) must stand where the club's land, the heights it holds too.
 * On a first visit (`firstVisit`: nothing kept) the page does not know the club's shape: Billing
 * draws its first-visit shape (a paid club's) at the first two stages, held where the paid demo
 * club (`drawsAs`) lands, and Stands and zones' first visit shape is reported, not held.
 */
export async function steadyChecks(check: SteadyCheck) {
  const { path, label, loaded, firstVisit, first, problems } = check;
  const { boxes } = STEADY_PAGES[path];
  const title = await titleStage(check, firstVisit ? {} : loaded.kept);
  const mode: SteadyFirstVisit = STEADY_PAGES[path].firstVisit;
  const mayMove = firstVisit && mode === 'mayMove';
  // A first visit's placeholder draws the shape of the club it names (Billing: a paid club's).
  const drawsAs = firstVisit && typeof mode === 'object' ? mode.drawsAs : null;
  const placeholder =
    drawsAs === null || drawsAs === loaded.club ? loaded : await loadedStage(check, drawsAs);
  const stages: [string, SteadyBoxes][] = [
    ['first paint', first],
    ['title drawn', title],
    [`loaded (${loaded.club})`, loaded.boxes],
  ];
  if (!boxes.some((name) => loaded.boxes[name]))
    problems.push(`${label}: the loaded page draws none of ${boxes.join(', ')}`);
  if (!mayMove) heldStages(path, stages, loaded, placeholder, label, problems);
  firstPaintReport.push(
    `${label}: cards ${stages.map(([stage, at]) => `${stage} ${sayBoxes(path, at)}`).join('; ')}`,
  );
}

/** The steady boxes with the page's own title drawn over its placeholder (the `loading` demo). */
async function titleStage(
  { open, origin, viewport, theme, path }: SteadyPage,
  kept: Record<string, string>,
) {
  const { context, page } = await open(viewport);
  await context.addInitScript(
    `try { for (const [k, v] of Object.entries(${JSON.stringify({ [THEME_STORAGE_KEY]: theme, ...kept })})) localStorage.setItem(k, v); } catch {}`,
  );
  // The page's own title over its placeholder (the shell's has none).
  await page.goto(`${origin}${ADMIN_PATH}?demo=loading#/${path}`);
  await page.waitForSelector('h1');
  await page.waitForSelector(`[data-slot="loading"] [${STEADY_ATTRIBUTE}]`);
  await page.waitForTimeout(300);
  const title = await page.evaluate<SteadyBoxes>(STEADY_BOXES('document'));
  await context.close();
  return title;
}

/** Each box's top (and its height, where the page holds it), as the report prints them. */
const sayBoxes = (path: SteadyPath, at: SteadyBoxes) => {
  const { boxes, heights } = STEADY_PAGES[path];
  return boxes
    .map(
      (name) =>
        `${name} ${at[name]?.top ?? '-'}${(heights as readonly string[]).includes(name) ? `/${at[name]?.height ?? '-'}` : ''}`,
    )
    .join(', ');
};

/**
 * Every stage's boxes where they must stand: before the data (first paint, title drawn) where
 * the placeholder's shape lands; then where the club's own land.
 */
function heldStages(
  path: SteadyPath,
  stages: [string, SteadyBoxes][],
  loaded: Stage,
  placeholder: Stage,
  label: string,
  problems: string[],
) {
  const { boxes, heights } = STEADY_PAGES[path];
  const say = (at: SteadyBoxes) => sayBoxes(path, at);
  for (const [stage, at] of stages) {
    // Before the data (first paint, title drawn) the placeholder's shape; then the club's own.
    const [where, want] =
      stage === stages.at(-1)![0]
        ? ['where it lands', loaded.boxes]
        : [`where ${placeholder.club}'s land, the first visit's shape`, placeholder.boxes];
    for (const name of boxes)
      if (
        at[name]?.top !== want[name]?.top ||
        ((heights as readonly string[]).includes(name) && at[name]?.height !== want[name]?.height)
      )
        problems.push(
          `${label}: the ${name} card at ${stage} (${say(at)}) is not ${where} (${say(want)})`,
        );
  }
}
