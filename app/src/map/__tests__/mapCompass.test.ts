// The compass's dial (MapCompass): its N and needle, from the shared `mapChrome.compass`, stay
// inside the cell at every bearing, and the N's capital sits where the spec says.
import { mapChrome, UI_FONT_FACES, uiThemes } from '@huntclub/design';
import { join } from 'node:path';

import { readFontFile } from '../../test-utils/fontFile';
import { COMPASS_DIAL, COMPASS_REACH, compassNeedle } from '../components/MapCompass';

const NORTH_TEXT = uiThemes.dark.text.mapLabel;
const font = readFontFile(
  join(__dirname, '../../../assets/fonts', `${UI_FONT_FACES[NORTH_TEXT.weight]}.ttf`),
);
const middle = { x: COMPASS_DIAL.width / 2, y: COMPASS_DIAL.height / 2 };

/** Every point a path names, relative to the dial's middle. */
const points = (d: string) =>
  [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => ({
    x: Number(x) - middle.x,
    y: Number(y) - middle.y,
  }));

/** The N's capital, from its line box (centred on `letter`) and the font's own metrics. */
function capital() {
  const { size, lineHeight } = NORTH_TEXT;
  const top = mapChrome.compass.letter - lineHeight / 2;
  const baseline =
    top + (lineHeight - (font.ascenderEm + font.descenderEm) * size) / 2 + font.ascenderEm * size;
  const height = font.capHeightEm! * size;
  return { top: baseline - height, middle: baseline - height / 2, bottom: baseline };
}

describe('the compass dial', () => {
  it('keeps the needle within reach of the middle, so no bearing clips it', () => {
    const needle = compassNeedle(middle.x, middle.y);
    for (const d of [needle.north, needle.south])
      for (const p of points(d)) expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(COMPASS_REACH);
  });

  it("centres the N's capital on `letter`, clear of the needle and within reach", () => {
    const cap = capital();
    expect(cap.middle).toBeCloseTo(mapChrome.compass.letter, 0);
    // Its corners, taking the N as wide as it is tall (Archivo's is narrower).
    const halfWidth = (font.capHeightEm! * NORTH_TEXT.size) / 2;
    expect(Math.hypot(cap.top, halfWidth)).toBeLessThanOrEqual(COMPASS_REACH);
    expect(cap.bottom).toBeLessThan(mapChrome.compass.needle.tip);
  });

  it('fills north and outlines south as one diamond: halves meet at the waist', () => {
    const { north, south } = compassNeedle(middle.x, middle.y);
    const ys = (d: string) => points(d).map((p) => p.y);
    const [from, , to] = ys(south);
    expect(Math.max(...ys(north))).toBe(from);
    expect(to).toBe(from);
  });
});
