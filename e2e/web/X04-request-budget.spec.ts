// X04 on the web admin: walking the nav (Club settings, Members, Stands and zones, Harvests, Map
// packs, Billing, then back to My club) asks the club service for each thing once. What a page
// loaded is kept a short while for the next (web/src/api/clubReads.ts), and the build check
// (/app/version.json) runs on boot, not on every page. Nothing changes on the way, so nothing is
// invalidated: every call at most once. The demo counts its club service's calls (DEMO_CALL_LOG).
import type { Page } from '@playwright/test';
import { BUILD_VERSION_URL, type AdminPagePath } from '@huntclub/shared/app';
import { jobById } from '@huntclub/shared/jobs';
import { DEMO_CALL_LOG } from '../../web/src/kit/routes';
import { expect, JOBS, jobTitle, Journey, test } from '../fixtures';

/** The UI Director's walk (review 2026-12-17), ending where it started. */
const WALK: AdminPagePath[] = [
  'settings',
  'roster',
  'stands',
  'harvests',
  'maps',
  'billing',
  'club',
];

/** The calls the demo's club service answered so far, by name, with how many times each. */
const callCounts = async (page: Page) => {
  const calls = await page.evaluate(
    (log) => (window as unknown as Record<string, string[]>)[log] ?? [],
    DEMO_CALL_LOG,
  );
  const counts: Record<string, number> = {};
  for (const call of calls) counts[call] = (counts[call] ?? 0) + 1;
  return { total: calls.length, counts };
};

test(jobTitle('X04'), async ({ admin, surface }, info) => {
  const versionChecks: string[] = [];
  admin.on('request', (request) => {
    if (new URL(request.url()).pathname === BUILD_VERSION_URL) versionChecks.push(request.url());
  });
  const journey = new Journey(admin, jobById(JOBS, 'X04'), surface);
  for (const path of WALK) {
    await journey.openPage(path);
    await expect(admin.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(admin.locator('[data-slot="loading"], [aria-busy="true"]')).toHaveCount(0);
  }
  const { total, counts } = await callCounts(admin);
  info.annotations.push({
    type: 'requests',
    description: `${total} ${JSON.stringify(counts)}, version checks ${versionChecks.length}`,
  });
  // Each thing the walk shows, asked for once.
  expect(Object.entries(counts).filter(([, n]) => n > 1)).toEqual([]);
  expect(total).toBeLessThanOrEqual(Object.keys(counts).length);
  // The build check ran on boot, before the walk: none on the way.
  expect(versionChecks).toEqual([]);
});
