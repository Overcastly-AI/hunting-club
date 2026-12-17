// The iPhone audit's checks on PHONE_VIEWPORTS: sign-in, the tab bar, the Club QR code, Layers
// after a tap, and the phone sheets' heights.
import { PHONE_VIEWPORTS, type PhoneViewport, mapChrome } from '@huntclub/design';
import { join } from 'node:path';
import { SHOW_FULL_SCREEN } from '../../src/components/inviteCopy';
import { slot } from '../../src/map/slots';
import { PAGES } from '../../src/shell/routes';
import { OUT } from './output';
import { openInvite, openMore } from './pageActions';
import { BOX_JS, GROUND_DRAWN, OPEN_SHEET } from './selectors';
import { openStand } from './standActions';
import { type Page } from './types';

/** A page the phone checks open (closing it closes its context). */
export type PhonePage = Page;
/** Loads the demo on a phone with touch, in the dark theme. */
export type OpenPhone = (
  scenario: string,
  hash: string,
  phone: PhoneViewport,
) => Promise<PhonePage>;

/** A box in the window, from the page. */
export interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
  height: number;
}
export const boxOf = (page: Page, selector: string) =>
  page.evaluate<Box | null>(
    `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null;
      const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height }; })()`,
  );

const { sePortrait, iphone15Portrait, iphone15Landscape, proMaxLandscape } = PHONE_VIEWPORTS;
/** The audit's phones, upright and on their side. */
const EITHER_WAY_UP = [sePortrait, iphone15Portrait, iphone15Landscape, proMaxLandscape];
/** The audit's phones upright. */
const UPRIGHT = [sePortrait, iphone15Portrait];

/** A screenshot of the window as checked: `phone-<what>-<phone>.png`. */
const shoot = (page: Page, what: string, phone: PhoneViewport) =>
  page.screenshot({
    path: join(OUT, `phone-${what}-${phone.name.toLowerCase().replaceAll(' ', '-')}.png`),
    fullPage: false,
  });
const sheetMax = (phone: PhoneViewport) => phone.height * mapChrome.sheet.detents.full + 1;

/**
 * The iPhone audit's checks (docs/status/2026-11.md, 2026-11-28), on the phones in PHONE_VIEWPORTS.
 * `open(scenario, hash, phone)` loads the demo on that phone with touch, in the dark theme.
 */
export async function phoneChecks(
  open: OpenPhone,
  problems: string[],
  /** The same in WebKit (Safari's engine), where Playwright's WebKit is installed. */
  openWebKit?: OpenPhone,
) {
  for (const phone of EITHER_WAY_UP) await signInOnPhone(open, phone, problems);
  for (const phone of EITHER_WAY_UP) await tabsOnScreen(open, phone, problems);
  // The full-screen Club QR code: at its top, the whole code in the window, either way up.
  for (const phone of EITHER_WAY_UP) {
    const page = await open('active', '#/roster', phone);
    await clubQrInView(page, phone.name, problems);
    await shoot(page, 'club-qr', phone);
    await page.close();
  }
  // Layers closed by a tap: no ring, no tooltip left on its button; in WebKit too where it is
  // installed (`openWebKit`).
  for (const phone of UPRIGHT) {
    const page = await open('trial', '#/club', phone);
    await page.waitForSelector(GROUND_DRAWN);
    await layersQuietAfterTap(page, phone.name, problems);
    await page.close();
    const webkit = await openWebKit?.('trial', '#/club', phone);
    if (webkit) {
      await webkit.waitForSelector(GROUND_DRAWN);
      await layersQuietAfterTap(webkit, `${phone.name} WebKit`, problems, 'webkit');
      await webkit.close();
    }
  }
  // Phone sheets: as tall as their contents, never over the full detent, Sign out reachable.
  for (const phone of UPRIGHT) {
    await moreSheetInReach(open, phone, problems);
    await standDrawerHeight(open, phone, problems);
  }
}

/** Sign-in: the email field in the first screen on an SE; no map band on a phone either way up. */
async function signInOnPhone(open: OpenPhone, phone: PhoneViewport, problems: string[]) {
  const page = await open('signedOut', '', phone);
  const field = await boxOf(page, 'input[type="email"]');
  console.log(
    `${phone.name}: sign-in email field ends at ${field?.bottom}px (first screen ${phone.fold ?? phone.height}px)`,
  );
  if (phone === sePortrait && (!field || field.bottom > (phone.fold ?? phone.height)))
    problems.push(
      `${phone.name}: the sign-in email field ends at ${field?.bottom}px, below the fold`,
    );
  if (
    await page.evaluate<boolean>(
      `!!document.querySelector('${slot('map')}')?.getClientRects().length`,
    )
  )
    problems.push(
      `${phone.name}: the sign-in page shows the sample map (the Card alone, spec 6.3)`,
    );
  await shoot(page, 'signin', phone);
  await page.close();
}

/** Every tab and More (which holds the club and the account): on screen and on top. */
const NAV_TARGETS = [
  ...PAGES.filter((p) => !('inMore' in p)).map(
    (p) => `[data-slot="shell-tab-bar"] a[href="#/${p.path}"]`,
  ),
  '[data-slot="shell-tab-bar"] button',
];

/** Every tab and More on screen and on top, and the roster filter's words on one line. */
async function tabsOnScreen(open: OpenPhone, phone: PhoneViewport, problems: string[]) {
  const page = await open('active', '#/roster', phone);
  const hidden = await page.evaluate<string[]>(
    `${JSON.stringify(NAV_TARGETS)}.filter((sel) => {
        const el = document.querySelector(sel); if (!el) return true;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) return true;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !hit || !el.contains(hit);
      })`,
  );
  for (const sel of hidden)
    problems.push(
      `${phone.name}: ${sel} is not on screen ` +
        (await page.evaluate<string>(
          `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return 'missing'; const r = el.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return JSON.stringify([r.left, r.top, r.right, r.bottom, innerWidth, innerHeight, h && h.className]); })()`,
        )),
    );
  // The roster filter: each tab's words on one line (a tab is one row, under 48 px).
  const wrapped = await page.evaluate<string[]>(
    `[...document.querySelectorAll('[data-slot="tabs-trigger"]')].filter((el) => el.getBoundingClientRect().height > ${mapChrome.stack.button} + 1).map((el) => el.textContent)`,
  );
  for (const w of wrapped) problems.push(`${phone.name}: the roster filter "${w}" wraps`);
  await shoot(page, 'roster', phone);
  await page.close();
}

/**
 * The More sheet holds the club and the account (Theme, Privacy, Terms, Sign out): no taller than
 * the full detent, and Sign out in the window once scrolled to.
 */
async function moreSheetInReach(open: OpenPhone, phone: PhoneViewport, problems: string[]) {
  const name = 'More sheet';
  const selector = 'dialog[open]';
  const page = await open('active', '#/roster', phone);
  await openMore(page);
  await page.waitForSelector(selector);
  await page.waitForTimeout(250);
  const sheet = await boxOf(page, selector);
  console.log(`${phone.name}: ${name} ${sheet?.height}px of ${phone.height}px`);
  if (!sheet || sheet.height > sheetMax(phone))
    problems.push(
      `${phone.name}: the ${name} is ${sheet?.height}px tall, over ${sheetMax(phone)}px`,
    );
  // Scrolled to inside the sheet, as a thumb would: it must then be in the window.
  const button = await page.evaluate<Box | null>(
    `(() => { const b = [...document.querySelectorAll(${JSON.stringify(`${selector} button`)})]
          .find((el) => el.textContent.trim() === 'Sign out'); if (!b) return null;
          b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height }; })()`,
  );
  // 1 px of slack for the sheet's subpixel top (scrolled to, it ends on the window's edge).
  if (!button || button.top < 0 || button.bottom > phone.height + 1)
    problems.push(`${phone.name}: Sign out in the ${name} cannot be reached`);
  await shoot(page, name.toLowerCase().replaceAll(' ', '-'), phone);
  await page.close();
}

/** A stand's drawer on My club: no taller than the sheet's full detent. */
async function standDrawerHeight(open: OpenPhone, phone: PhoneViewport, problems: string[]) {
  const page = await open('trial', '#/club', phone);
  await page.waitForSelector(GROUND_DRAWN);
  await openStand(page);
  const drawer = await boxOf(page, OPEN_SHEET);
  console.log(`${phone.name}: stand drawer ${drawer?.height}px of ${phone.height}px`);
  if (!drawer || drawer.height > sheetMax(phone))
    problems.push(
      `${phone.name}: the stand drawer is ${drawer?.height}px tall, over ${sheetMax(phone)}px`,
    );
  await shoot(page, 'stand-drawer', phone);
  await page.close();
}

/**
 * The full-screen Club QR code on a phone (UAT 2026-12-05): it opens at its top, focus on the
 * club's name (not Print, near its foot), and the whole code is in the window without scrolling,
 * upright on an SE and on a phone on its side.
 */
export async function clubQrInView(page: Page, label: string, problems: string[]) {
  await openInvite(page);
  await page.getByRole('button', { name: SHOW_FULL_SCREEN }).click();
  await page.waitForSelector('dialog[data-print-sheet][open] [data-testid="club-qr-full"] svg');
  await page.waitForTimeout(250);
  const { found, size } = await page.evaluate<{ found: string[]; size: string }>(
    `(() => { ${BOX_JS}
      const out = [];
      const sheet = document.querySelector('dialog[data-print-sheet][open]');
      const title = sheet.querySelector('h2');
      if (document.activeElement !== title)
        out.push('focus opened on ' + (document.activeElement?.textContent?.trim() || document.activeElement?.tagName) + ', not the club name');
      if (sheet.scrollTop > 0) out.push('the sheet opened scrolled down by ' + sheet.scrollTop + 'px');
      const view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      if (!inside(box(title), view)) out.push('the club name is out of sight');
      const code = box(sheet.querySelector('[data-testid="club-qr-full"]'));
      if (!inside(code, view)) out.push('the code is cut off: ' + JSON.stringify(code));
      const size = Math.round(code.right - code.left) + ' px, ' + Math.round(code.top) + ' to ' + Math.round(code.bottom) + ' of ' + innerHeight;
      return { found: out, size };
    })()`,
  );
  console.log(`${label}: Club QR code ${size}`);
  for (const f of found) problems.push(`${label}: ${f}`);
}

/**
 * Layers closed by a tap gives focus back to its button quietly (UAT 2026-12-05, iPhone 15): no
 * ring and no "Layers" tooltip, 3 s on, after WebKit's hover too (UAT 2026-12-06); reached from
 * the keyboard, both show.
 */
export async function layersQuietAfterTap(
  page: Page,
  label: string,
  problems: string[],
  engine: 'chromium' | 'webkit' = 'chromium',
) {
  const LAYERS = 'button[aria-label="Layers"]';
  // WebKit's <dialog> gives focus back to the element focused before showModal() itself as it
  // closes, and shows it (:focus-visible) after a tap too (UAT 2026-12-06: the "Layers" tooltip
  // opened on Close and stayed). Chromium shows no focus there, so in Chromium it is done here
  // as WebKit does; in WebKit itself, it is WebKit's own.
  if (engine === 'chromium')
    await page.evaluate(
      `(() => {
        const show = HTMLDialogElement.prototype.showModal, close = HTMLDialogElement.prototype.close;
        HTMLDialogElement.prototype.showModal = function () { this.__opener = document.activeElement; show.call(this); };
        HTMLDialogElement.prototype.close = function () { close.call(this); this.__opener?.focus({ focusVisible: true }); };
      })()`,
    );
  const tap = async (selector: string) => {
    const b = await boxOf(page, selector);
    if (b) await page.touchscreen.tap((b.left + b.right) / 2, (b.top + b.bottom) / 2);
  };
  /** Whether the button draws its focus ring (a box-shadow), and a tooltip shows. */
  const shows = () =>
    page.evaluate<[boolean, boolean]>(
      `[getComputedStyle(document.querySelector('${LAYERS}')).boxShadow !== 'none',
        !!document.querySelector('[data-slot="tooltip-content"]')]`,
    );
  await tap(LAYERS);
  await page.waitForSelector('dialog[open] button[aria-label="Close"]');
  await tap('dialog[open] button[aria-label="Close"]');
  // UAT 2026-12-06 (WebKit) still saw the tooltip 3 s after the tap: WebKit keeps a hover where
  // the finger lifted and, as the sheet goes, sends the button under it a still mouse move.
  // Chromium sends none, so it is sent here as WebKit does.
  await page.evaluate(
    `document.querySelector('${LAYERS}').dispatchEvent(new PointerEvent('pointermove',
      { pointerType: 'mouse', bubbles: true, movementX: 0, movementY: 0 }))`,
  );
  await page.waitForTimeout(3000);
  const [ring, tooltip] = await shows();
  if (ring) problems.push(`${label}: Layers keeps a focus ring after a tap closes it`);
  if (tooltip) problems.push(`${label}: the "Layers" tooltip shows after a tap closes Layers`);
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(400);
  const [keyRing, keyTooltip] = await shows();
  if (!keyRing || !keyTooltip)
    problems.push(`${label}: Layers reached by Tab shows no ${keyRing ? 'tooltip' : 'focus ring'}`);
}
