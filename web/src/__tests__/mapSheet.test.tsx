// My club's bottom sheet on phones and tablets (docs/DESIGN.md "Map chrome"): its peek, its
// detents, dragging it and what raises it. On a phone on its side: mapSideSheet.test.tsx.
import { SHEET_TOGGLE, mapChrome, sheetPeek, sizes, webControlSize } from '@huntclub/design';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { slot } from '../map/slots';
import { renderSignedIn } from '../testing/app';
import { atTime } from '../testing/clock';
import { SAMPLE_CLUB_ACRES } from '../testing/fakeClubApi';
import { detentOf, phone, plan, sheet } from '../testing/mapChrome';
import { ADD_MENU, addToMap, ground, stubPointerEvents } from '../testing/mapPointer';

stubPointerEvents();

beforeEach(() => phone());

describe("the sheet's peek", () => {
  it('peeks with what the admin acts on, and a Needs you chip that opens the list', async () => {
    // Sunset at the sample property is 4:35 PM; the club's grace is 30 minutes.
    atTime('2026-11-30T20:36:00Z');
    await renderSignedIn();
    const handle = within(sheet().querySelector(slot('sheetHandle')) as HTMLElement);
    await waitFor(() => expect(handle.getByRole('button', { name: /needs? you$/ })).toBeTruthy());
    expect(handle.getByText('Overdue at 5:05 PM')).toBeTruthy();
    // The stand and zone counts are in the body, not the peek.
    expect(handle.queryByText(/stands/)).toBeNull();
    expect(within(sheet()).getByText(`${SAMPLE_CLUB_ACRES}, 3 stands, 2 zones`)).toBeTruthy();
    const chip = handle.getByRole('button', { name: /needs? you$/ });
    const needs = await screen.findByRole('heading', { level: 2, name: /^Needs you/ });
    expect(chip.textContent).toBe(
      `${needs.textContent.match(/\d+$/)![0]} ${needs.textContent.endsWith(' 1') ? 'needs' : 'need'} you`,
    );
    // Scrolled down the body (a banner or the editor above it): the chip brings Needs you to
    // the body's top, with its heading focused, at half.
    const body = sheet().querySelector(slot('sheetBody')) as HTMLElement;
    // jsdom lays nothing out, so the body's scroll is kept here.
    let scrolled = 0;
    Object.defineProperty(body, 'scrollTop', { get: () => scrolled, set: (v) => (scrolled = v) });
    const placeAt = (el: Element, top: number) =>
      Object.defineProperty(el, 'getBoundingClientRect', { value: () => ({ top }) as DOMRect });
    placeAt(needs, 500);
    placeAt(body, 380);
    fireEvent.click(chip);
    expect(detentOf()).toBe('half');
    expect(document.activeElement).toBe(needs);
    expect(body.scrollTop).toBe(120);
  });
});

it('keeps the Needs you chip and the pill drawn small, each in a 48 x 48 button', async () => {
  // UAT 2026-12-09: the chip's and the Today pill's hit areas measured 45 to 47 px; UI review
  // 2026-12-17 measured the controls themselves (22 and 40 tall). Each is now a 48 x 48 button
  // (tapBox) around its drawn part, which stays small (the chip a badge's 22, the pill 40 on
  // touch), the growth taken back in negative margin (sizes measured on real layout by job X02).
  await renderSignedIn();
  const handle = sheet().querySelector(slot('sheetHandle')) as HTMLElement;
  const chip = await within(handle).findByRole('button', { name: /needs? you$/ });
  const pill = document.querySelector(slot('pill'))!;
  for (const control of [chip, pill]) {
    expect(control.className).toContain('min-h-hit');
    expect(control.className).toContain('min-w-hit');
  }
  expect(chip.querySelector('[data-slot="badge"]')!.className).toContain('h-badge');
  expect(chip.className).toContain('-my-[calc((var(--ui-hit)-var(--ui-badge))/2)]');
  expect(webControlSize('badge', 'touch')).toBe(22);
  expect(pill.firstElementChild!.className).toContain('h-pill');
  expect(pill.className).toContain('-my-[calc((var(--ui-hit)-var(--ui-pill))/2)]');
  // The row is the 48 px hit area's height, so the chip's hit area fits it whole.
  expect(mapChrome.sheet.handleZone).toBe(sizes.minTapTarget);
  // The sheet's top edge is drawn over it, taking no room, so the 48 px handle row under the
  // grabber fills the peek whole and the frame's clip never cuts its last pixel.
  expect(sheet().className).not.toMatch(/(^| )border-t( |$)/);
  expect(sheet().className).toContain('before:h-px');
  expect(sheetPeek('web', true)).toBe(mapChrome.sheet.handleZone);
});

it('keeps the map where it is when the sheet rises (no refit)', async () => {
  await renderSignedIn();
  await screen.findByRole('heading', { level: 2, name: /^Needs you/ });
  const zoom = () => ground().getAttribute('data-zoom');
  const at = zoom();
  const more = () => within(sheet()).getByRole('button', { name: SHEET_TOGGLE.more });
  fireEvent.click(more());
  expect(detentOf()).toBe('half');
  expect(zoom()).toBe(at);
  fireEvent.click(more());
  fireEvent.click(within(sheet()).getByRole('button', { name: SHEET_TOGGLE.less }));
  expect(zoom()).toBe(at);
});

describe("the sheet's detents", () => {
  it('moves between peek, half and full; at full it covers the map with its own header', async () => {
    await renderSignedIn();
    expect(detentOf()).toBe('peek');
    const more = within(sheet()).getByRole('button', { name: 'Show more' });
    fireEvent.click(more);
    expect(detentOf()).toBe('half');
    expect(plan().hasAttribute('data-covered')).toBe(false);
    fireEvent.click(more);
    expect(detentOf()).toBe('full');
    // The pill, the stack and the footer line hide. Only the grabber and Show less head the
    // sheet: the app bar already names the club, so the sheet never repeats it.
    expect(plan().hasAttribute('data-covered')).toBe(true);
    for (const piece of [slot('pill'), slot('controls'), slot('footer')])
      expect(
        plan().querySelector(piece)!.classList.contains('group-data-[moving]/map:opacity-0'),
      ).toBe(true);
    const handle = sheet().querySelector(slot('sheetHandle')) as HTMLElement;
    const header = within(handle);
    expect(header.queryByRole('heading')).toBeNull();
    expect(handle.textContent).toBe('');
    expect(handle.querySelector(slot('sheetGrabber'))).toBeTruthy();
    expect(header.queryByRole('button', { name: /needs? you$/ })).toBeNull();
    const less = within(sheet()).getByRole('button', { name: 'Show less' });
    fireEvent.keyDown(less, { key: 'ArrowDown' });
    expect(detentOf()).toBe('half');
    expect(plan().hasAttribute('data-covered')).toBe(false);
    fireEvent.keyDown(within(sheet()).getByRole('button', { name: 'Show more' }), {
      key: 'ArrowDown',
    });
    expect(detentOf()).toBe('peek');
  });

  it('Show less at full lowers the sheet to half, as in the app', async () => {
    await renderSignedIn();
    const more = () => within(sheet()).getByRole('button', { name: SHEET_TOGGLE.more });
    fireEvent.click(more());
    fireEvent.click(more());
    expect(detentOf()).toBe('full');
    fireEvent.click(within(sheet()).getByRole('button', { name: SHEET_TOGGLE.less }));
    expect(detentOf()).toBe('half');
    expect(plan().hasAttribute('data-covered')).toBe(false);
  });
});

describe('dragging the sheet', () => {
  it('follows a drag of its handle zone and settles on a detent', async () => {
    await renderSignedIn();
    const handle = sheet().querySelector(slot('sheetHandle'))!;
    fireEvent.pointerDown(handle, { clientX: 200, clientY: 690, pointerId: 4 });
    fireEvent.pointerMove(handle, { clientX: 200, clientY: 500, pointerId: 4 });
    expect(sheet().hasAttribute('data-dragging')).toBe(true);
    fireEvent.pointerMove(handle, { clientX: 200, clientY: 380, pointerId: 4 });
    fireEvent.pointerUp(handle, { clientX: 200, clientY: 380, pointerId: 4 });
    expect(sheet().hasAttribute('data-dragging')).toBe(false);
    expect(detentOf()).toBe('half');
  });

  it.each(['mouse', 'touch'] as const)(
    'drags down from full with a %s, slowly or with a flick',
    async (pointerType) => {
      await renderSignedIn();
      const handle = sheet().querySelector(slot('sheetHandle'))!;
      const press = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', y: number, t: number) =>
        fireEvent[type](handle, {
          clientX: 200,
          clientY: y,
          pointerId: 7,
          pointerType,
          timeStamp: t,
        });
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Show more' }));
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Show more' }));
      expect(detentOf()).toBe('full');
      // Full is 88% of 724 (637), its top at 87; a slow drag to 400 leaves 324 px: half (362).
      press('pointerDown', 100, 0);
      press('pointerMove', 250, 500);
      expect(sheet().hasAttribute('data-dragging')).toBe(true);
      press('pointerMove', 400, 1000);
      press('pointerUp', 400, 1000);
      expect(detentOf()).toBe('half');
      // Back to full, then a quick flick down moves one detent.
      fireEvent.click(within(sheet()).getByRole('button', { name: 'Show more' }));
      expect(detentOf()).toBe('full');
      press('pointerDown', 100, 2000);
      press('pointerMove', 160, 2020);
      press('pointerUp', 160, 2020);
      expect(detentOf()).toBe('half');
    },
  );
});

describe('what raises the sheet', () => {
  it('raised while placing a stand, opens at its top: the stand name and type first', async () => {
    await renderSignedIn();
    const body = sheet().querySelector(slot('sheetBody')) as HTMLElement;
    let scrolled = 0;
    Object.defineProperty(body, 'scrollTop', { get: () => scrolled, set: (v) => (scrolled = v) });
    await addToMap('stand');
    expect(detentOf()).toBe('peek');
    // Scrolled down the panel earlier (the list under the editor's fields).
    scrolled = 240;
    fireEvent.click(within(sheet()).getByRole('button', { name: SHEET_TOGGLE.more }));
    expect(detentOf()).toBe('half');
    expect(scrolled).toBe(0);
    const fields = sheet().querySelector(`${slot('sheetBody')} ${slot('drawFields')}`)!;
    expect(within(fields as HTMLElement).getByText('Stand name')).toBeTruthy();
    expect(within(fields as HTMLElement).getByText('Type')).toBeTruthy();
  });

  it('rises when focus moves into it, so nothing focused is out of sight', async () => {
    await renderSignedIn();
    expect(detentOf()).toBe('peek');
    // The "+" menu shows once the club's places have loaded (after the heading): wait for it.
    (await within(sheet()).findByRole('button', { name: ADD_MENU })).focus();
    await waitFor(() => expect(detentOf()).toBe('half'));
  });
});
