// The committed logo rasters must be exactly what the mark renders to, each from its own master.
// If this fails, run `npm run icons -w @huntclub/design` and commit app/assets and site/public.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ANDROID_ICON_DIR,
  ANDROID_SMALL_FOREGROUNDS,
  APP_ICONS,
  APPLE_TOUCH_ICON,
  FAVICON_ICO,
  IOS_ICON_DIR,
  IOS_ICON_SIZES,
  iosIconFile,
  LOGO_SMALL_MAX_PX,
  logoVariantFor,
} from '../../src/logo';
import {
  packIco,
  renderAndroidSmallForeground,
  renderAppIcon,
  renderAppleTouchIcon,
  renderFaviconIco,
  renderIosIcon,
} from '../icons';
import { pngSize } from '../pngSize';

const ROOT = join(__dirname, '..', '..', '..', '..');
const ASSETS = join(ROOT, 'app', 'assets');
const SITE_PUBLIC = join(ROOT, 'site', 'public');

describe.each(APP_ICONS)('$file', (icon) => {
  it('is in sync with the logo mark', () => {
    const committed = readFileSync(join(ASSETS, icon.file));
    expect(pngSize(committed)).toEqual({ width: icon.size, height: icon.size });
    expect(committed.equals(renderAppIcon(icon))).toBe(true);
  });
});

describe('iOS icon sizes', () => {
  it.each(IOS_ICON_SIZES.map((size) => [size]))('%i px is in sync with its master', (size) => {
    const committed = readFileSync(join(ASSETS, IOS_ICON_DIR, iosIconFile(size)));
    expect(pngSize(committed)).toEqual({ width: size, height: size });
    expect(committed.equals(renderIosIcon(size))).toBe(true);
  });

  it('draws 87 px and below from the small master, and larger from the 4-contour one', () => {
    expect([29 * 2, 29 * 3, 40 * 2, 20 * 3].map(logoVariantFor)).toEqual(Array(4).fill('small'));
    expect([120, 180, 1024].map(logoVariantFor)).toEqual(['master', 'master', 'master']);
    expect(IOS_ICON_SIZES).toEqual(expect.arrayContaining([58, 80, 87, 120, 180]));
    expect(LOGO_SMALL_MAX_PX).toBe(87);
  });
});

describe('Android small-density foregrounds', () => {
  it('are mdpi and hdpi (launcher icon 48 and 72 px), from the small master', () => {
    expect(ANDROID_SMALL_FOREGROUNDS.map((f) => [f.density, f.size, f.mark.variant])).toEqual([
      ['mdpi', 108, 'small'],
      ['hdpi', 162, 'small'],
    ]);
  });

  it.each(ANDROID_SMALL_FOREGROUNDS.map((f) => [f.density, f] as const))(
    '%s is in sync with the small master',
    (_, f) => {
      const committed = readFileSync(join(ASSETS, ANDROID_ICON_DIR, f.file));
      expect(pngSize(committed)).toEqual({ width: f.size, height: f.size });
      expect(committed.equals(renderAndroidSmallForeground(f))).toBe(true);
    },
  );
});

describe(APPLE_TOUCH_ICON.file, () => {
  it('is in sync with the logo mark', () => {
    const committed = readFileSync(join(SITE_PUBLIC, APPLE_TOUCH_ICON.file));
    expect(pngSize(committed)).toEqual({ width: 180, height: 180 });
    expect(committed.equals(renderAppleTouchIcon())).toBe(true);
  });
});

describe(FAVICON_ICO.file, () => {
  const committed = readFileSync(join(SITE_PUBLIC, FAVICON_ICO.file));

  it('is in sync with the logo mark', () => {
    expect(committed.equals(renderFaviconIco())).toBe(true);
  });

  it('is an ICO with one PNG per size', () => {
    expect([committed.readUInt16LE(0), committed.readUInt16LE(2)]).toEqual([0, 1]);
    expect(committed.readUInt16LE(4)).toBe(FAVICON_ICO.images.length);
    FAVICON_ICO.images.forEach(({ size }, i) => {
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
