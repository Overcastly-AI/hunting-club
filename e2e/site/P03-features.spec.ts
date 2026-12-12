// P03 on the public site: /features shows every feature with its real capture, in the daylight
// and the dark theme. Each picture is scrolled to (they load lazily), must load, and must not
// end in a blank stretch: the map pack capture once ran half its height as an empty sheet, a
// blank white card in daylight (Overcastly Design audit, P0).
import { expect, test } from '@playwright/test';
import { PAGE_PATHS } from '../../site/src/routes';
import { jobTitle } from '../fixtures';

/** A picture may end in at most this share of one flat colour (a sheet's own bottom padding). */
const MAX_BLANK_SHARE = 0.2;
/** Brightness spread (0 to 255) a row may have and still count as one flat colour. */
const FLAT_SPREAD = 12;

test.describe(jobTitle('P03'), () => {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`every feature's picture shows its content (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(PAGE_PATHS.features);
      const bands = page.locator('main section[id]');
      await expect(bands.first()).toBeVisible();
      const pictures = page.locator('main section[id] img');
      const count = await pictures.count();
      expect(count, 'feature pictures').toBeGreaterThan(0);
      for (let i = 0; i < count; i += 1) {
        const picture = pictures.nth(i);
        await picture.scrollIntoViewIfNeeded();
        await expect(picture).toBeVisible();
        await expect
          .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
          .toBeGreaterThan(0);
        const found = await picture.evaluate((img: HTMLImageElement, flat) => {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const context = canvas.getContext('2d')!;
          context.drawImage(img, 0, 0);
          const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
          // The inner 90%: a frame's hairline at the edges is not content.
          const [from, to] = [Math.floor(width * 0.05), Math.ceil(width * 0.95)];
          let blank = 0;
          for (let y = height - 1; y >= 0; y -= 1) {
            let low = 255;
            let high = 0;
            for (let x = from; x < to; x += 1) {
              const at = (y * width + x) * 4;
              const light = (data[at]! + data[at + 1]! + data[at + 2]!) / 3;
              low = Math.min(low, light);
              high = Math.max(high, light);
            }
            if (high - low > flat) break;
            blank += 1;
          }
          return { alt: img.alt, src: img.currentSrc, share: blank / height };
        }, FLAT_SPREAD);
        expect(found.share, `${found.alt} (${found.src}) ends blank`).toBeLessThanOrEqual(
          MAX_BLANK_SHARE,
        );
      }
    });
  }
});
