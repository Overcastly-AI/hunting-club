// Chromium checks of the UI kit's primitives (packages/ui) on the kit page (/app/#/_kit/ui),
// served from the kit build with the real security headers (style-src 'self', no inline styles;
// kitServer.ts):
// - CSP: every runtime primitive (RUNTIME_PRIMITIVES: Dialog, AlertDialog, Sheet, Popover,
//   DropdownMenu, Select, Tooltip, Toast, and a Popover inside a Dialog) is opened; the page
//   must report no Content-Security-Policy violation and hold no <style> element, before or
//   after. Never loosen the CSP: a primitive that fails is replaced.
// - Sizes: every MEASURED_CONTROLS control is measured against its uiControl size, on a desktop
//   (1280 wide, fine pointer) and on a phone (390 wide, touch); on touch each one's hit area must
//   take a tap anywhere in the 48 x 48 square around its centre.
// - Layers: the old stylesheet (`legacy`) beats Tailwind's preflight and loses to its utilities.
// Uses the preinstalled Playwright (never `playwright install`). Prints a report; exits 1 on any
// problem.
//
//   npm run build:kit -w @huntclub/web
//   cd web && NODE_PATH=/opt/node-tools/node_modules node ../scripts/run-ts.mjs scripts/ui-check.ts
import { sizes, uiControl } from '@huntclub/design';
import { ADMIN_PATH } from '@huntclub/shared/app';
import {
  MEASURED_CONTROLS,
  RUNTIME_PRIMITIVES,
  type MeasuredControl,
  type RuntimePrimitive,
} from '@huntclub/ui/kit/gallery';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { UI_KIT_HASH } from '../src/kit/routes';
import { serveKit } from './kitServer';

/** The Playwright surface used here (loaded from NODE_PATH at run time). */
interface Page {
  goto(url: string): Promise<unknown>;
  waitForSelector(selector: string, o?: { state?: string; timeout?: number }): Promise<unknown>;
  waitForTimeout(ms: number): Promise<void>;
  evaluate<T>(fn: string): Promise<T>;
  click(selector: string): Promise<void>;
  hover(selector: string): Promise<void>;
  focus(selector: string): Promise<void>;
  selectOption(selector: string, value: string): Promise<unknown>;
  keyboard: { press(key: string): Promise<void> };
  mouse: { move(x: number, y: number): Promise<void> };
}
interface Context {
  addInitScript(script: string): Promise<void>;
  newPage(): Promise<Page>;
  close(): Promise<void>;
}
interface Browser {
  newContext(o: object): Promise<Context>;
  close(): Promise<void>;
}

const WEB = process.cwd();
const problems: string[] = [];
const report: string[] = [];

// Every CSP violation, and every <style> element that ever enters the document.
const WATCH = `window.__csp = []; window.__styles = 0;
document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI + ' ' + (e.sample || '')));
new MutationObserver((records) => { for (const r of records) for (const n of r.addedNodes)
  if (n.nodeName === 'STYLE' || (n.querySelectorAll && n.querySelectorAll('style').length)) window.__styles++; })
  .observe(document, { childList: true, subtree: true });`;

const selector = (id: RuntimePrimitive) => `[data-ui-open="${id}"]`;
const opened = (id: RuntimePrimitive) => `[data-slot="${RUNTIME_PRIMITIVES[id]}"]`;

/** Opens one primitive the way a person would; resolves once it shows. */
async function open(page: Page, id: RuntimePrimitive) {
  if (id === 'tooltip') {
    await page.hover(selector(id));
  } else if (id === 'select') {
    // The native list is the system's (no DOM to wait for): focus it and pick an option.
    await page.focus(selector(id));
    await page.selectOption(selector(id), '30');
    return;
  } else {
    await page.click(selector(id));
  }
  await page.waitForSelector(opened(id), { state: 'visible', timeout: 5000 });
}

async function close(page: Page, id: RuntimePrimitive) {
  await page.keyboard.press('Escape');
  if (id === 'tooltip') await page.mouse.move(0, 0);
  if (id === 'toast') await page.click('[data-slot="toast-close"]');
  await page.waitForTimeout(250);
}

const state = (page: Page) =>
  page.evaluate<{ csp: string[]; styles: number; present: number }>(
    `({ csp: window.__csp, styles: window.__styles, present: document.querySelectorAll('style').length })`,
  );

async function cspChecks(browser: Browser, origin: string) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(WATCH);
  const page = await context.newPage();
  await page.goto(`${origin}${ADMIN_PATH}${UI_KIT_HASH}`);
  await page.waitForSelector('[data-ui-open="dialog"]');
  const base = await state(page);
  report.push(`CSP, page loaded: ${base.csp.length} violations, ${base.present} <style>`);
  if (base.csp.length || base.present) problems.push(`page load: ${JSON.stringify(base)}`);
  const ids = Object.keys(RUNTIME_PRIMITIVES) as RuntimePrimitive[];
  for (const id of ids) {
    const before = await state(page);
    let error = '';
    try {
      await open(page, id);
    } catch (e) {
      error = ` did not open (${(e as Error).message.split('\n')[0]})`;
    }
    await page.waitForTimeout(300);
    const after = await state(page);
    const csp = after.csp.slice(before.csp.length);
    const styles = after.styles - before.styles;
    const ok = !error && !csp.length && !styles && !after.present;
    report.push(
      `CSP, ${id}: ${ok ? 'pass' : 'FAIL'} (${csp.length} violations, ${styles} <style> injected)${error}`,
    );
    if (!ok) problems.push(`${id}: ${error} ${csp.join('; ')} styles=${styles}`);
    await close(page, id);
  }
  // A popover opened inside a dialog portals into the <dialog> (the top layer).
  await open(page, 'dialog');
  await page.click('[data-slot="dialog-content"] button[aria-haspopup="dialog"]');
  await page.waitForSelector('[data-slot="dialog-content"] [data-slot="popover-content"]', {
    state: 'visible',
    timeout: 5000,
  });
  const nested = await state(page);
  report.push(
    `CSP, popover inside a dialog: ${nested.csp.length || nested.styles ? 'FAIL' : 'pass'}, in the top layer`,
  );
  if (nested.csp.length || nested.styles)
    problems.push(`nested popover: ${JSON.stringify(nested)}`);
  await context.close();
}

interface Measured {
  id: MeasuredControl;
  width: number;
  height: number;
  /** Points on the 48 x 48 square's edge (1 px in) that land on another element. */
  misses: string[];
}

/** Every measured control's box, and (on touch) whether the 48 square around it is its own. */
const MEASURE_JS = `(() => {
  // 1 px in from the square's edge: neighbouring hit areas may touch, and the browser rounds.
  const half = ${sizes.minTapTarget / 2} - 1;
  const own = (el, t) => !!t && (t === el || el.contains(t) || (t.dataset && t.dataset.slot === 'field-hit' && t.contains(el)));
  return [...document.querySelectorAll('[data-ui-measure]')].map((el) => {
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const misses = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]
      .filter(([dx, dy]) => !own(el, document.elementFromPoint(cx + dx * half, cy + dy * half)))
      .map(([dx, dy]) => { const t = document.elementFromPoint(cx + dx * half, cy + dy * half); return dx + ',' + dy + (t ? ' ' + t.tagName + '.' + String(t.className).slice(0, 40) : ''); });
    return { id: el.dataset.uiMeasure, width: r.width, height: r.height, misses };
  });
})()`;

async function sizeChecks(browser: Browser, origin: string, at: 'desktop' | 'touch') {
  const context = await browser.newContext(
    at === 'desktop'
      ? { viewport: { width: 1280, height: 900 } }
      : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  );
  const page = await context.newPage();
  await page.goto(`${origin}${ADMIN_PATH}${UI_KIT_HASH}`);
  await page.waitForSelector('[data-ui-measure]');
  const coarse = await page.evaluate<boolean>(`matchMedia('(pointer: coarse)').matches`);
  if (coarse !== (at === 'touch')) problems.push(`${at}: pointer coarse is ${coarse}`);
  const measured = await page.evaluate<Measured[]>(MEASURE_JS);
  for (const m of measured) {
    const spec = MEASURED_CONTROLS[m.id] as {
      height: keyof typeof uiControl;
      width?: keyof typeof uiControl;
    };
    const wantH = uiControl[spec.height][at];
    const wantW = spec.width ? uiControl[spec.width][at] : undefined;
    const sizeOk =
      Math.abs(m.height - wantH) < 0.5 && (wantW === undefined || Math.abs(m.width - wantW) < 0.5);
    const hitOk = at === 'desktop' || m.misses.length === 0;
    report.push(
      `${at}, ${m.id}: ${m.width.toFixed(0)} x ${m.height.toFixed(0)} drawn (spec ${wantW ?? 'any'} x ${wantH})` +
        (at === 'touch'
          ? `, hit 48 x 48 ${hitOk ? 'pass' : `FAIL at ${m.misses.join(' ')}`}`
          : '') +
        (sizeOk ? '' : ' SIZE FAIL'),
    );
    if (!sizeOk || !hitOk) problems.push(`${at} ${m.id}: ${JSON.stringify(m)}`);
  }
  if (at === 'desktop') await layerChecks(page);
  await context.close();
}

/** The old stylesheet sits above preflight and below the utilities. */
async function layerChecks(page: Page) {
  const result = await page.evaluate<{
    legacyOverPreflight: string;
    utilityOverLegacy: string;
    primary: string;
  }>(`(() => {
    const a = document.createElement('div'); a.className = 'layout'; document.body.append(a);
    const b = document.createElement('a'); b.className = 'skip-link bg-primary'; document.body.append(b);
    const out = { legacyOverPreflight: getComputedStyle(a).paddingTop, utilityOverLegacy: getComputedStyle(b).backgroundColor,
      primary: getComputedStyle(document.documentElement).getPropertyValue('--primary') };
    a.remove(); b.remove(); return out; })()`);
  // .layout has 24 px of padding in the old stylesheet; preflight sets 0.
  const legacyOk = result.legacyOverPreflight === '24px';
  // #FF7A1F, as the browser reports a background colour.
  const utilityOk = result.utilityOverLegacy === 'rgb(255, 122, 31)';
  report.push(
    `Layers: legacy over preflight ${legacyOk ? 'pass' : 'FAIL'} (${result.legacyOverPreflight}); utilities over legacy ${utilityOk ? 'pass' : 'FAIL'} (${result.utilityOverLegacy})`,
  );
  if (!legacyOk || !utilityOk) problems.push(`layers: ${JSON.stringify(result)}`);
}

async function main() {
  const load = createRequire(join(WEB, 'package.json'));
  const { chromium } = load(['play', 'wright'].join('')) as {
    chromium: { launch(o?: object): Promise<Browser> };
  };
  const { server, origin } = await serveKit(WEB);
  const browser = await chromium.launch();
  try {
    await cspChecks(browser, origin);
    await sizeChecks(browser, origin, 'desktop');
    await sizeChecks(browser, origin, 'touch');
  } finally {
    await browser.close();
    server.close();
  }
  console.log(report.join('\n'));
  if (problems.length) {
    console.error(`\n${problems.length} problem(s):\n${problems.join('\n')}`);
    process.exit(1);
  }
  console.log('\nNo problems.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
