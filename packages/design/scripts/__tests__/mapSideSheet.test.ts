// A short window (a phone on its side) and the side sheet it takes.
import { SHORT_MEDIA } from '../../src/cssTokens';
import { coveredFraction, sheetLayout, sheetPeek, sheetWidth } from '../../src/mapChrome';
import { PHONE_VIEWPORTS } from '../../src/phones';
import {
  breakpoints,
  isShortWindow,
  MOBILE_TAB_BAR_HEIGHT,
  SHORT_WINDOW,
  sizes,
} from '../../src/sizes';
import { side } from './helpers/mapChrome';
import { map } from './helpers/sideSheet';

describe('the sheet on a short window: a side sheet', () => {
  it('runs the width of the map, or on a short window takes the side width', () => {
    expect(sheetWidth(390)).toBe(390);
    expect(sheetWidth(734, true)).toBe(side.width);
    // Never wider than the map.
    expect(sheetWidth(300, true)).toBe(300);
  });

  it('below a short window: along the bottom, lifting the footer line, covering the map at full', () => {
    const peek = sheetLayout({ width: 390, height: 724 }, 'peek');
    const tall = sheetPeek('web');
    expect(peek).toEqual({
      rect: { x: 0, y: 724 - tall, width: 390, height: tall },
      side: false,
      covers: false,
      // The footer line rides it, and the map keeps that line's row clear above it.
      room: { left: 0, bottom: 0 },
      footer: { lift: tall, shift: 0 },
      pillShift: 0,
    });
    expect(sheetLayout({ width: 390, height: 724 }, 'full').covers).toBe(true);
  });

  it('at its peek: bottom left, the footer line beside it, under a tenth of the map', () => {
    const peek = sheetLayout(map, 'peek', 'web', true);
    expect(peek.rect).toEqual({ x: 0, y: 239 - 48, width: side.width, height: 48 });
    expect(peek).toMatchObject({ side: true, covers: false, pillShift: 0 });
    // The map keeps the sheet's column clear: the open map is beside it, the map's whole height.
    expect(peek.room).toEqual({ left: side.width, bottom: 0 });
    expect(peek.footer).toEqual({ lift: 0, shift: side.width });
    expect(coveredFraction({ x: 0, y: 0, ...map }, [peek.rect])).toBeLessThan(0.1);
    // The full-width peek it replaces took a fifth.
    expect(48 / map.height).toBeGreaterThan(0.2);
    // The app's peek (the status beside Ask for a Hand and Check In) too.
    const app = sheetLayout({ width: 734, height: 314 }, 'peek', 'app', true);
    expect(app.rect.width).toBe(side.width);
    expect(app.rect.height).toBe(sheetPeek('app', true));
  });
});

describe('a short window', () => {
  it('is a phone on its side: under the desktop width and under the short height', () => {
    expect(isShortWindow(852, 393)).toBe(true);
    expect(isShortWindow(932, 430)).toBe(true);
    for (const phone of [PHONE_VIEWPORTS.iphone15Landscape, PHONE_VIEWPORTS.proMaxLandscape])
      expect(isShortWindow(phone.width, phone.height)).toBe(true);
    for (const phone of [PHONE_VIEWPORTS.sePortrait, PHONE_VIEWPORTS.iphone15Portrait])
      expect(isShortWindow(phone.width, phone.height)).toBe(false);
    expect(isShortWindow(breakpoints.desktop, 400)).toBe(false);
    expect(isShortWindow(800, breakpoints.shortHeight)).toBe(false);
    expect(isShortWindow(SHORT_WINDOW.maxWidth, SHORT_WINDOW.maxHeight)).toBe(true);
  });

  it('is the same rule as SHORT_MEDIA', () => {
    expect(SHORT_MEDIA).toBe(
      `(max-width: ${SHORT_WINDOW.maxWidth}px) and (max-height: ${SHORT_WINDOW.maxHeight}px)`,
    );
    expect(SHORT_MEDIA).toBe('(max-width: 1023px) and (max-height: 479px)');
  });

  it('takes the one tap target tall tab bar, on the app and the web alike', () => {
    expect(MOBILE_TAB_BAR_HEIGHT.short).toBe(sizes.minTapTarget);
    expect(MOBILE_TAB_BAR_HEIGHT.short).toBeLessThan(MOBILE_TAB_BAR_HEIGHT.tall);
  });
});
