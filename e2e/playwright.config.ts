// The job tests (docs/JOBS.md) in Chromium: the web admin's jobs (web/) and the public site's
// (site/), each at 1280 x 800 (W) and 375 x 667 (P), against local builds with no AWS. The
// servers are the repo's own (serve-web.ts, serve-site.ts); build first (`npm run test:e2e` at
// the root builds and runs).
import { defineConfig, type PlaywrightTestOptions, type Project } from '@playwright/test';
import type { JobSurface } from '@huntclub/shared/jobs';
import type { JobOptions } from './fixtures';
import { originOf, SERVERS, type ServerName } from './servers';

const SIZES: Record<Exclude<JobSurface, 'A'>, { width: number; height: number }> = {
  W: { width: 1280, height: 800 },
  P: { width: 375, height: 667 },
};

const projects = (Object.keys(SERVERS) as ServerName[]).flatMap((server) =>
  (Object.keys(SIZES) as (keyof typeof SIZES)[]).map(
    (surface): Project<PlaywrightTestOptions & JobOptions> => ({
      name: `${server} ${SIZES[surface].width}`,
      testDir: server,
      use: { baseURL: originOf(server), viewport: SIZES[surface], surface },
    }),
  ),
);

export default defineConfig<JobOptions>({
  projects,
  globalSetup: './global-setup.ts',
  forbidOnly: true,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['json', { outputFile: 'test-results/jobs.json' }]],
  use: { trace: 'off', screenshot: 'only-on-failure' },
  webServer: (Object.keys(SERVERS) as ServerName[]).map((server) => ({
    command: `npm run serve:${server}`,
    url: `${originOf(server)}${SERVERS[server].ready}`,
    reuseExistingServer: !process.env.CI,
    stdout: 'ignore',
  })),
});
