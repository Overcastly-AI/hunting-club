// The committed app icons, the map's area dot and web favicon.ico must be exactly what their
// tokens render to.
// If this fails, run `npm run icons -w @huntclub/design` and commit app/assets and site/public.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AREA_DOT_ICON, AREA_DOT_SCALE, AREA_DOT_SIZE, areaOutline } from '../../src/colors';
import { APP_ICONS, FAVICON_ICO } from '../../src/logo';
import { packIco, renderAppIcon, renderAreaDot, renderFaviconIco } from '../icons';
import { pngSize } from '../pngSize';

const ASSETS = join(__dirname, '..', '..', '..', '..', 'app', 'assets');

describe.each(APP_ICONS)('$file', (icon) => {
  it('is in sync with the logo mark', () => {
    const committed = readFileSync(join(ASSETS, icon.file));
    expect(pngSize(committed)).toEqual({ width: icon.size, height: icon.size });
    expect(committed.equals(renderAppIcon(icon))).toBe(true);
  });
});

describe(AREA_DOT_ICON.file, () => {
  const committed = readFileSync(join(ASSETS, AREA_DOT_ICON.file));

  it('is in sync with the token', () => {
    expect(pngSize(committed)).toEqual({ width: AREA_DOT_SIZE, height: AREA_DOT_SIZE });
    expect(committed.equals(renderAreaDot())).toBe(true);
  });

  it('draws a dot of the outline width, with a gap to the next one', () => {
    expect(AREA_DOT_SCALE * 2 * AREA_DOT_ICON.radius).toBe(areaOutline.width);
    expect(areaOutline.spacing).toBeGreaterThan(areaOutline.width);
  });
});

describe(FAVICON_ICO.file, () => {
  const committed = readFileSync(
    join(__dirname, '..', '..', '..', '..', 'site', 'public', FAVICON_ICO.file),
  );

  it('is in sync with the logo mark', () => {
    expect(committed.equals(renderFaviconIco())).toBe(true);
  });

  it('is an ICO with one PNG per size', () => {
    expect([committed.readUInt16LE(0), committed.readUInt16LE(2)]).toEqual([0, 1]);
    expect(committed.readUInt16LE(4)).toBe(FAVICON_ICO.sizes.length);
    FAVICON_ICO.sizes.forEach((size, i) => {
      const entry = 6 + 16 * i;
      expect([committed.readUInt8(entry), committed.readUInt8(entry + 1)]).toEqual([size, size]);
      const offset = committed.readUInt32LE(entry + 12);
      const png = committed.subarray(offset, offset + committed.readUInt32LE(entry + 8));
      expect(pngSize(png)).toEqual({ width: size, height: size });
    });
  });

  it('packs 256 px as 0, as the ICO format requires', () => {
    const ico = packIco([{ size: 256, png: Buffer.from('png') }]);
    expect(ico.readUInt8(6)).toBe(0);
    expect(ico.readUInt32LE(6 + 12)).toBe(22);
  });
});
