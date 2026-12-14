// My club's map on a short phone (docs/DESIGN.md "Map chrome"): on its side (SHORT_MEDIA) the
// panel is a side sheet beside the map, and on an iPhone SE upright the footer line rides the
// editor's peek. The upright sheet: mapSheet.test.tsx.
import {
  FOOTER_ROW,
  PHONE_VIEWPORTS,
  PILL_BOTTOM,
  SHEET_TOGGLE,
  SHORT_MEDIA,
  footerLineWidth,
  mapChrome,
  sheetLayout,
  sheetPeek,
  sizes,
} from '@huntclub/design';
import { CREDIT_WORDS, DEFAULT_LAYER_CHOICES, chooseBasemap } from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { DRAW_PADDING } from '../map/clubMapLayout';
import { slot } from '../map/slots';
import { globalCssFor } from '../theme/global';
import { renderSignedIn } from '../testing/app';
import { shownCredit } from '../testing/credit';
import { sampleData } from '../testing/fakeClubApi';
import {
  detentOf,
  laidOutAs,
  onItsSide,
  plan,
  sheet,
  storeLayers,
  textDrawnAt,
} from '../testing/mapChrome';
import {
  addToMap,
  ground,
  openPropertyEditor,
  stubPointerEvents,
  translateOf,
} from '../testing/mapPointer';

stubPointerEvents();

/** The sheet's parent's map-chrome variable, in px (MapSheet sets them from sheetLayout). */
const shifted = (name: string) => parseFloat(sheet().parentElement!.style.getPropertyValue(name));
const sideWidth = mapChrome.sheet.side.width;

/** The draw corners of the open editor, in map px. */
const cornerPoints = () => [...document.querySelectorAll(slot('drawCorner'))].map(translateOf);

describe('on a phone on its side (SHORT_MEDIA): the side sheet', () => {
  beforeEach(() => onItsSide());
  afterEach(() => vi.unstubAllGlobals());

  it('is a side sheet: its footer line beside it, never lifted, the map open at full', async () => {
    laidOutAs(852, 289);
    await renderSignedIn();
    expect(detentOf()).toBe('peek');
    await waitFor(() => expect(shifted('--map-footer-shift')).toBe(sideWidth));
    expect(shifted('--map-footer-lift')).toBe(0);
    expect(shifted('--map-pill-shift')).toBe(0);
    expect(sheetPeek('web', true)).toBeLessThan(sheetPeek('web'));
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Show more' }));
    expect(detentOf()).toBe('half');
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Show more' }));
    expect(detentOf()).toBe('full');
    // Full stands beside the map, not over it: the chrome stays and the pill moves beside it.
    expect(plan().hasAttribute('data-covered')).toBe(false);
    await waitFor(() => expect(shifted('--map-pill-shift')).toBe(sideWidth));
    expect(plan().querySelector(slot('pill'))).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Layers' })).toBeTruthy();
  });
});

describe('on a phone on its side (SHORT_MEDIA): the credit', () => {
  beforeEach(() => onItsSide());
  afterEach(() => vi.unstubAllGlobals());

  // UAT 2026-12-11 (runs 209-215): on its side on Hybrid the whole credit was fitted to the map's
  // whole width, drawn beside the side sheet and cut at the right edge with no info button. It is
  // fitted to the footer line beside the sheet (footerLineWidth): one line inside the map, and
  // wherever it is not whole, the info button with its 48 px target, inside the map too.
  it.each([
    [667, 375],
    [852, 393],
    [734, 343],
  ])(
    'fits the credit on one line beside the side sheet at %i x %i, on Hybrid',
    async (width, height) => {
      const charPx = 7;
      textDrawnAt(charPx);
      storeLayers(chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid'));
      laidOutAs(width, height);
      await renderSignedIn();
      await waitFor(() => expect(shifted('--map-footer-shift')).toBe(sideWidth));
      const room = footerLineWidth(width, sideWidth);
      await waitFor(() => {
        const credit = shownCredit(document)!;
        expect(credit.form).not.toBe('full');
      });
      const credit = shownCredit(document)!;
      const text = plan().querySelector(`svg ${slot('credit')}`);
      // One line, its end inside the room beside the sheet, the info button after it.
      const left = text ? Number(text.getAttribute('x')) : 0;
      expect(left + credit.text.length * charPx).toBeLessThanOrEqual(room);
      const info = screen.getByRole('button', { name: CREDIT_WORDS.button });
      const box = info.closest<HTMLElement>(slot('credit'))!;
      // Its 48 px target (beside the sheet, --map-footer-shift) inside the map's right edge.
      const infoLeft = parseFloat(box.style.getPropertyValue('--credit-left'));
      expect(sideWidth + infoLeft + sizes.minTapTarget).toBeLessThanOrEqual(width);
      expect(info.className).toContain('size-12');
    },
  );
});

describe('on a phone on its side (SHORT_MEDIA): drawing beside the sheet', () => {
  beforeEach(() => onItsSide());
  afterEach(() => vi.unstubAllGlobals());

  it('places a stand with the sheet at its peek: Put at the cross in reach, the map open', async () => {
    laidOutAs(734, 239);
    await renderSignedIn();
    await addToMap('stand');
    await waitFor(() => expect(detentOf()).toBe('peek'));
    const handle = sheet().querySelector(slot('sheetHandle')) as HTMLElement;
    expect(within(handle).getByRole('button', { name: 'Put at the cross' })).toBeTruthy();
    // The cross: the middle of the open map, clear of the pill and the sheet's peek.
    const d = plan().querySelector(slot('drawCross'))!.getAttribute('d')!;
    const [, y] = /M[\d.-]+ ([\d.-]+) H/.exec(d)!.map(Number);
    const pillBottom = PILL_BOTTOM;
    expect(y).toBeGreaterThan(pillBottom);
    expect(y).toBeLessThan(239 - sheetPeek('web', true));
  });

  it('opens an editor with the property filling the open map beside the side sheet', async () => {
    const map = { width: 734, height: 239 };
    laidOutAs(map.width, map.height);
    // jsdom has no layout: the map is its fallback size unless told (useElementSize).
    await renderSignedIn();
    await openPropertyEditor(sampleData().properties[0]!.name);
    const points = cornerPoints();
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    // Beside the sheet's column, top to bottom of the map, touching the padding up and down:
    // below, the padding over the footer line's row, so no corner lands on the scale bar.
    const pad = DRAW_PADDING;
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(sideWidth + pad - 0.5);
    expect(Math.max(...xs)).toBeLessThanOrEqual(map.width - pad + 0.5);
    expect(Math.min(...ys)).toBeCloseTo(pad, 0);
    expect(Math.max(...ys)).toBeCloseTo(map.height - FOOTER_ROW - pad, 0);
    // No two corners' dots touch.
    for (const [i, a] of points.entries())
      for (const b of points.slice(i + 1))
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(2 * 12);
  });
});

describe('on a phone on its side (SHORT_MEDIA): fitting the map beside the sheet', () => {
  beforeEach(() => onItsSide());
  afterEach(() => vi.unstubAllGlobals());

  it('fits a saved area itself into the open map when its editor opens, never a speck', async () => {
    const map = { width: 814, height: 276 };
    laidOutAs(map.width, map.height);
    await renderSignedIn();
    fireEvent.click(within(sheet()).getByRole('button', { name: SHEET_TOGGLE.more }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit North 40' }));
    const points = cornerPoints();
    const ys = points.map((p) => p[1]);
    const xs = points.map((p) => p[0]);
    // The zone fills the open map's height beside the sheet, corners well apart.
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(
      map.height - FOOTER_ROW - 2 * DRAW_PADDING - 2,
    );
    expect(Math.max(...ys)).toBeLessThanOrEqual(map.height - FOOTER_ROW - DRAW_PADDING + 0.5);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(sideWidth + DRAW_PADDING - 0.5);
    for (const [i, a] of points.entries())
      for (const b of points.slice(i + 1))
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThanOrEqual(sizes.minTapTarget);
  });

  it('opens with the property filling most of the open map beside the sheet', async () => {
    const map = { width: 734, height: 239 };
    laidOutAs(map.width, map.height);
    await renderSignedIn();
    await screen.findByRole('heading', { level: 2, name: /^Needs you/ });
    // Where MapLibre draws the property line: two thirds of the map's height and more (it was
    // 72 px tall in a 239 px map).
    const [, top, , bottom] = ground().getAttribute('data-line')!.split(' ').map(Number);
    expect(bottom! - top!).toBeGreaterThan((map.height * 2) / 3);
  });
});

it('styles the short peek from the shared constants, keeping 48 px targets', async () => {
  await renderSignedIn();
  const css = globalCssFor('/font.woff2');
  // Every rule inside a SHORT_MEDIA block, up to the next media rule.
  const short = css
    .split(`@media ${SHORT_MEDIA} {`)
    .slice(1)
    .map((part) => part.split('@media')[0])
    .join('\n');
  expect(short).toContain(`--map-chrome-sheet-peek: ${sheetPeek('web', true)}px;`);
  expect(sheet().querySelector(slot('sheetHandle'))!.classList.contains('short:py-0')).toBe(true);
  // The side sheet: docked bottom left, the side width (never wider than the map).
  for (const c of ['short:right-auto', 'short:w-[min(var(--map-chrome-sheet-side-width),100%)]'])
    expect(sheet().classList.contains(c)).toBe(true);
  // The peek is the 48 px handle zone, never less (the shell's tab bar: shell.test.tsx).
  expect(sheetPeek('web', true)).toBe(mapChrome.sheet.handleZone);
  expect(sheetPeek('web', true)).toBeGreaterThanOrEqual(sizes.minTapTarget);
});

describe('drawing on an iPhone SE (375x667)', () => {
  it("keeps every corner's 48 px target off the footer line (UAT 2026-12-10)", async () => {
    // The SE's map down to Safari's bottom bar (its fold): short, so the line fits by height.
    const map = {
      width: PHONE_VIEWPORTS.sePortrait.width,
      height: PHONE_VIEWPORTS.sePortrait.fold!,
    };
    laidOutAs(map.width, map.height);
    await renderSignedIn();
    await openPropertyEditor(sampleData().properties[0]!.name);
    const ys = [...document.querySelectorAll(slot('drawCorner'))].map((c) => translateOf(c)[1]);
    expect(ys.length).toBeGreaterThan(2);
    // The footer line (scale bar, backing, credit) rides the editor's peek: its row's top.
    const footerTop = map.height - sheetLayout(map, 'peek', 'webEditor').footer.lift - FOOTER_ROW;
    expect(Math.max(...ys) + sizes.minTapTarget / 2).toBeLessThanOrEqual(footerTop + 0.5);
  });
});
