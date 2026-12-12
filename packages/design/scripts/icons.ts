/**
 * Renders every raster of the logo from the mark with resvg (Node only, dev tool):
 * `npm run icons -w @huntclub/design` rewrites the app's icon and splash PNGs (APP_ICONS), the
 * iOS per-size icons (IOS_ICON_SIZES, each from its own master), and the site's favicon.ico
 * (FAVICON_ICO) and home screen icon (APPLE_TOUCH_ICON) in site/public.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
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
  logoMarkSvg,
  logoVariantFor,
  type LogoMarkOptions,
} from '../src/logo';
import { svgToPng } from './png';

export type AppIcon = (typeof APP_ICONS)[number];

/** app/assets, from this package's directory (npm runs scripts there). */
export const APP_ASSETS_DIR = join(process.cwd(), '..', '..', 'app', 'assets');

/** site/public: the public site serves it from the root unchanged. */
export const SITE_PUBLIC_DIR = join(process.cwd(), '..', '..', 'site', 'public');

const renderPng = (mark: LogoMarkOptions, size: number) =>
  svgToPng(logoMarkSvg(mark), { width: size });

export function renderAppIcon(icon: AppIcon): Buffer {
  return renderPng(icon.mark, icon.size);
}

/** An iOS icon size: full-bleed plate (iOS rounds it), from that size's master. */
export const renderIosIcon = (size: number): Buffer =>
  renderPng({ variant: logoVariantFor(size), background: 'square' }, size);

/** An Android adaptive foreground at a small density (ANDROID_SMALL_FOREGROUNDS). */
export const renderAndroidSmallForeground = (f: (typeof ANDROID_SMALL_FOREGROUNDS)[number]) =>
  renderPng(f.mark, f.size);

export const renderAppleTouchIcon = (): Buffer =>
  renderPng(APPLE_TOUCH_ICON.mark, APPLE_TOUCH_ICON.size);

/**
 * An ICO holding PNG images (supported by every current browser): a 6-byte header, one
 * 16-byte directory entry per image, then the PNGs. Sizes are square, at most 256.
 */
export function packIco(images: readonly { size: number; png: Buffer }[]): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, png }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size % 256, 0); // width (0 means 256)
    entry.writeUInt8(size % 256, 1); // height
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

export function renderFaviconIco(): Buffer {
  return packIco(
    FAVICON_ICO.images.map(({ size, mark }) => ({ size, png: renderPng(mark, size) })),
  );
}

if (require.main === module) {
  for (const icon of APP_ICONS) {
    writeFileSync(join(APP_ASSETS_DIR, icon.file), renderAppIcon(icon));
    console.log(`${icon.file} ${icon.size}x${icon.size}`);
  }
  mkdirSync(join(APP_ASSETS_DIR, IOS_ICON_DIR), { recursive: true });
  for (const size of IOS_ICON_SIZES) {
    writeFileSync(join(APP_ASSETS_DIR, IOS_ICON_DIR, iosIconFile(size)), renderIosIcon(size));
    console.log(`${IOS_ICON_DIR}/${iosIconFile(size)} (${logoVariantFor(size)})`);
  }
  mkdirSync(join(APP_ASSETS_DIR, ANDROID_ICON_DIR), { recursive: true });
  for (const f of ANDROID_SMALL_FOREGROUNDS) {
    writeFileSync(join(APP_ASSETS_DIR, ANDROID_ICON_DIR, f.file), renderAndroidSmallForeground(f));
    console.log(`${ANDROID_ICON_DIR}/${f.file} ${f.size}x${f.size} (small)`);
  }
  mkdirSync(SITE_PUBLIC_DIR, { recursive: true });
  writeFileSync(join(SITE_PUBLIC_DIR, FAVICON_ICO.file), renderFaviconIco());
  console.log(
    `site/public/${FAVICON_ICO.file} ${FAVICON_ICO.images.map((i) => i.size).join(', ')}`,
  );
  writeFileSync(join(SITE_PUBLIC_DIR, APPLE_TOUCH_ICON.file), renderAppleTouchIcon());
  console.log(`site/public/${APPLE_TOUCH_ICON.file} ${APPLE_TOUCH_ICON.size}`);
}
