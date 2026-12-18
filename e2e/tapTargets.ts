// Job X02 (docs/JOBS.md): on a phone every control takes a 48 x 48 px tap (CLAUDE.md: minimum tap
// target 48 px). One measure for the web admin and the public site: each visible button, link,
// field, radio, tab, switch and menu row, at its drawn size or its larger hit area (the kit's
// `hit` utility: a 48 px ::after; a field's wrapper; a radio's or checkbox's label). Words linked
// inside a sentence are left out, as WCAG 2.5.8 leaves them (their size is the text's).
import { expect, type Locator, type Page } from '@playwright/test';
import { sizes } from '@huntclub/design';

/** The phone the job is measured on: an iPhone SE upright. */
export const PHONE = { width: 375, height: 667 } as const;

/** The smallest tap: 48 x 48 px (the design's touch hit size). */
export const TAP_MIN = sizes.minTapTarget;

/** What a person can tap: links, buttons, fields and the ARIA roles that act like them. */
const CONTROLS = [
  'a[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'summary',
  '[role="button"]',
  '[role="radio"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="menuitemradio"]',
  '[role="checkbox"]',
  '[role="switch"]',
  '[role="combobox"]',
].join(', ');

/** Every control on the page smaller than TAP_MIN either way, as "tag "name" w x h". */
export function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(measureSmall, { min: TAP_MIN, controls: CONTROLS, ownBox: false });
}

/** What stands on its own to be tapped: links and buttons (fields are held by their labels). */
const STANDALONE = ['a[href]', 'button', 'summary', '[role="button"]'].join(', ');

/**
 * Every link and button outside a sentence (any link not drawn inline: one alone in a div, a
 * kit Button in a line) smaller than TAP_MIN either way by its own box, with no `hit` area
 * counted (UI review 2026-12-18 measured them so).
 */
export function smallStandaloneBoxes(page: Page): Promise<string[]> {
  return page.evaluate(measureSmall, { min: TAP_MIN, controls: STANDALONE, ownBox: true });
}

/**
 * Runs in the page (Playwright sends its source): the controls smaller than `min`, at their drawn
 * size or larger hit area, or with `ownBox` by their own box alone.
 */
function measureSmall({
  min,
  controls,
  ownBox,
}: {
  min: number;
  controls: string;
  ownBox: boolean;
}): string[] {
  /** The larger of a box and its absolutely placed ::after (the `hit` utility's square). */
  const reach = (el: Element) => {
    const box = el.getBoundingClientRect();
    const after = getComputedStyle(el, '::after');
    const hit = !ownBox && after.content !== 'none' && after.position === 'absolute';
    return {
      width: Math.max(box.width, hit ? parseFloat(after.width) || 0 : 0),
      height: Math.max(box.height, hit ? parseFloat(after.height) || 0 : 0),
    };
  };
  const small: string[] = [];
  for (const el of document.querySelectorAll<HTMLElement>(controls)) {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    // Not on screen to tap: hidden, unseen, out of reach, or clipped to a pixel (sr-only).
    if (box.width <= 1 || box.height <= 1 || style.visibility === 'hidden') continue;
    // Clipped to nothing until a key brings it up (sr-only: the skip link, checked on its own).
    if (style.clipPath === 'inset(50%)' || style.clip === 'rect(0px, 0px, 0px, 0px)') continue;
    if (el.closest('[aria-hidden="true"], [inert]')) continue;
    // A link in a sentence: its size is the words'.
    if (el.tagName === 'A' && style.display === 'inline') continue;
    const areas = [reach(el)];
    const wrapper = ownBox ? null : el.closest('[data-slot="field-hit"]');
    if (wrapper) areas.push(reach(wrapper));
    for (const label of ownBox ? [] : ((el as HTMLInputElement).labels ?? []))
      areas.push(reach(label));
    const width = Math.max(...areas.map((a) => a.width));
    const height = Math.max(...areas.map((a) => a.height));
    // Half a pixel for sub-pixel layout.
    if (width + 0.5 < min || height + 0.5 < min) {
      const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40);
      small.push(
        `${el.tagName.toLowerCase()} "${name}" ${Math.round(width)} x ${Math.round(height)}`,
      );
    }
  }
  return small;
}

/**
 * Holds one control to the tap itself (UI review 2026-12-17, which measured these by their own
 * box): its box is at least TAP_MIN either way, and a TAP_MIN square at its centre, where a
 * finger lands, is the control's at every point (nothing drawn over it, no hit area elsewhere).
 */
export async function expectTap(target: Locator): Promise<void> {
  // Mid-screen, clear of the fixed header and tab bar.
  await target.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }));
  const name = (await target.getAttribute('aria-label')) ?? (await target.innerText()).trim();
  const { width, height, missed } = await target.evaluate(measureTap, TAP_MIN);
  const problems = [
    ...(width + 0.5 < TAP_MIN || height + 0.5 < TAP_MIN
      ? [`${Math.round(width)} x ${Math.round(height)}`]
      : []),
    ...(missed.length ? [`the tap misses it at ${missed.join(' ')}`] : []),
  ];
  expect(problems, name).toEqual([]);
}

/** Runs in the page: the control's box, and the points of the centred square it does not take. */
function measureTap(el: Element, min: number) {
  const box = el.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  // A pixel in from the square's edge, for sub-pixel layout (a fixed bar's edge at 609.4).
  const reach = min / 2 - 1;
  const steps = [-reach, -reach / 2, 0, reach / 2, reach];
  const missed: string[] = [];
  for (const dx of steps)
    for (const dy of steps) {
      const hit = document.elementFromPoint(x + dx, y + dy);
      if (!hit || !(hit === el || el.contains(hit))) missed.push(`${dx},${dy}`);
    }
  return { width: box.width, height: box.height, missed };
}
