// axe-core on the clubs page in a real browser, in the daylight and the dark theme, at both job
// widths (the projects: 1280 x 800 and 375 x 667), colour contrast included. axe is the copy the
// UI kit already tests with (packages/ui), injected into the page, so nothing new is installed.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { PAGE_PATHS } from '../../site/src/routes';

const AXE = readFileSync(
  createRequire(fileURLToPath(new URL('../../packages/ui/package.json', import.meta.url))).resolve(
    'axe-core/axe.min.js',
  ),
  'utf8',
);

// The served CSP allows only this origin's scripts (as it should); axe is the test's own script.
test.use({ bypassCSP: true });

interface AxeResult {
  violations: { id: string; impact: string; nodes: { target: string[] }[] }[];
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`clubs page has no axe violations (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(PAGE_PATHS.clubs);
    await page.evaluate(() => document.fonts.ready);
    // Lazy pictures loaded, so axe sees the whole page as a visitor scrolling it would.
    for (const img of await page.locator('main img').all()) await img.scrollIntoViewIfNeeded();
    await page.addScriptTag({ content: AXE });
    const result = await page.evaluate(() =>
      (window as unknown as { axe: { run: () => Promise<AxeResult> } }).axe.run(),
    );
    const found = result.violations.map(
      (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
    );
    expect(found).toEqual([]);
  });
}
