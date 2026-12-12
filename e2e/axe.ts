// axe-core in a real browser for the job tests: the copy the UI kit already tests with
// (packages/ui), injected into the page, so nothing new is installed. Colour contrast included.
// The served CSP allows only the site's own scripts (as it should), so a test that runs axe uses
// `test.use({ bypassCSP: true })`.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';

const AXE = readFileSync(
  createRequire(fileURLToPath(new URL('../packages/ui/package.json', import.meta.url))).resolve(
    'axe-core/axe.min.js',
  ),
  'utf8',
);

interface AxeResult {
  violations: { id: string; impact: string; nodes: { target: string[] }[] }[];
}

/** The page's axe violations, each as "rule (impact): targets"; none is an empty list. */
export async function axeViolations(page: Page): Promise<string[]> {
  await page.evaluate(() => document.fonts.ready);
  await page.addScriptTag({ content: AXE });
  const result = await page.evaluate(() =>
    (window as unknown as { axe: { run: () => Promise<AxeResult> } }).axe.run(),
  );
  return result.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
}
