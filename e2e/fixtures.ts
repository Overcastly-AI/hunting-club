// The job tests' shared pieces (docs/JOBS.md): the signed-in test admin over a seeded club, the
// click counter that holds each job to its budget, and the admin's navigation, reached only
// through visible, labelled controls (getByRole), never a deep link.
import { fileURLToPath } from 'node:url';
import { expect, test as base, type Locator, type Page, type TestInfo } from '@playwright/test';
import { CLUB_SWITCHER } from '@huntclub/shared';
import { ADMIN_PAGES, ADMIN_PATH, type AdminPagePath } from '@huntclub/shared/app';
import { jobById, readJobs, type Job, type JobSurface } from '@huntclub/shared/jobs';
import type { DemoScenario } from '../web/src/demo/demoScenarios';
import { DEMO_PARAM } from '../web/src/kit/routes';
import { originOf } from './servers';

/** docs/JOBS.md, the one source of every job's entry and budget. */
export const JOBS = readJobs(fileURLToPath(new URL('..', import.meta.url)));

/** A test's title: the job's ID and what the person wants done. */
export const jobTitle = (id: string) => {
  const job = jobById(JOBS, id);
  return `${job.id} ${job.job}`;
};

/** The admin shell's navigation landmarks (web/src/shell/Shell.tsx). */
const SIDEBAR = 'Club admin';
const TAB_BAR = 'Club admin tabs';
/** The phone tab bar's last slot, which opens the More sheet (its name may carry an alert). */
const MORE = /^More\b/;

/** A control's name: the label alone, or with an alert after a comma ("Billing , Free trial ending"). */
const named = (label: string) =>
  new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s*,.*)?$`);

/**
 * Walks one job: every click goes through it and is counted (typing and choosing in a form,
 * a text field, radio or select, is input, not a click: docs/JOBS.md). `started` marks the job's entry on
 * screen (held to the start budget for this surface), `wouldClick` counts a confirm step left
 * unclicked (destructive and billing jobs stop there), and the job's test checks the total
 * against the finish budget once its body is done.
 */
export class Journey {
  clicks = 0;
  startClicks: number | undefined;

  constructor(
    readonly page: Page,
    readonly job: Job,
    readonly surface: JobSurface,
  ) {}

  /** Clicks a visible control. */
  async click(target: Locator): Promise<void> {
    await expect(target).toBeVisible();
    await target.click();
    this.clicks += 1;
  }

  /** Clicks a point on a visible control (a corner on the map). */
  async clickAt(target: Locator, position: { x: number; y: number }): Promise<void> {
    await expect(target).toBeVisible();
    await target.click({ position });
    this.clicks += 1;
  }

  /** The confirm step of a destructive or billing job: counted, shown and enabled, not clicked. */
  async wouldClick(target: Locator): Promise<void> {
    await expect(target).toBeVisible();
    await expect(target).toBeEnabled();
    this.clicks += 1;
  }

  /** The job's entry (its form, dialog or first control) is on screen: the start is measured. */
  async started(entry: Locator): Promise<void> {
    await expect(entry).toBeVisible();
    this.startClicks = this.clicks;
    const budget = this.job.budget?.start[this.surface];
    expect(budget, `${this.job.id} has no start budget for ${this.surface}`).toBeDefined();
    expect(this.clicks, `${this.job.id}: clicks to start`).toBeLessThanOrEqual(budget!);
  }

  /** Opens an admin page from the nav: the sidebar (W), else the tab bar or the More sheet (P). */
  async openPage(path: AdminPagePath): Promise<void> {
    const label = ADMIN_PAGES[path];
    if (this.surface === 'W') {
      const sidebar = this.page.getByRole('navigation', { name: SIDEBAR, exact: true });
      return this.click(sidebar.getByRole('link', { name: named(label) }));
    }
    // A tab shows the start of its page's name ("Stands" for Stands and zones).
    const tabBar = this.page.getByRole('navigation', { name: TAB_BAR, exact: true });
    for (const tab of await tabBar.getByRole('link').all()) {
      const name = (await tab.innerText()).trim();
      if (name && label.startsWith(name)) return this.click(tab);
    }
    await this.click(tabBar.getByRole('button', { name: MORE }));
    const more = this.page.getByRole('dialog', { name: 'More' });
    await this.click(more.getByRole('link', { name: named(label) }));
  }

  /** Opens the account's controls: the account menu (W), or the More sheet (P). */
  async openAccount(): Promise<Locator> {
    if (this.surface === 'W') {
      await this.click(this.page.getByRole('button', { name: /^Account\b/ }));
      return this.page.getByRole('menu', { name: /^Account\b/ });
    }
    return this.openMore();
  }

  /** Opens the club switcher: its menu (W), or the More sheet, whose Club section it is (P). */
  async openClubs(): Promise<Locator> {
    if (this.surface === 'P') return this.openMore();
    await this.click(
      this.page.getByRole('button', { name: new RegExp(`^${CLUB_SWITCHER.label}:`) }),
    );
    return this.page.getByRole('menu');
  }

  /** The phone's More sheet, from the tab bar's last slot. */
  private async openMore(): Promise<Locator> {
    const tabBar = this.page.getByRole('navigation', { name: TAB_BAR, exact: true });
    await this.click(tabBar.getByRole('button', { name: MORE }));
    return this.page.getByRole('dialog', { name: 'More' });
  }

  /** The job is done: its start was measured and the clicks are within its finish budget. */
  finish(info: TestInfo): void {
    expect(this.startClicks, `${this.job.id}: the test never marked its start`).toBeDefined();
    expect(this.clicks, `${this.job.id}: clicks to finish`).toBeLessThanOrEqual(
      this.job.budget!.finish,
    );
    info.annotations.push({
      type: 'clicks',
      description: `${this.surface} start ${this.startClicks!} / finish ${this.clicks}`,
    });
  }
}

/**
 * The admin signed in over a seeded club: the kit build's demo (web/src/demo, never in a
 * production build) at /app/ with no hash, so every test starts on the landing page (My club).
 * `scenario` picks the seed (default `trial`: the sample club with its roster, stands, zones,
 * harvests and map packs). `entry` `site` starts on the public site's home page instead, for a
 * job that starts there (A01): its links to the admin go on to the admin over the scenario.
 */
export interface JobOptions {
  scenario: DemoScenario;
  surface: JobSurface;
  entry: 'admin' | 'site';
}

const demoPath = (scenario: DemoScenario) => `${ADMIN_PATH}?${DEMO_PARAM}=${scenario}`;

export const test = base.extend<JobOptions & { admin: Page }>({
  scenario: ['trial', { option: true }],
  // Each project sets its surface (playwright.config.ts).
  surface: ['W', { option: true }],
  entry: ['admin', { option: true }],
  admin: async ({ page, scenario, entry }, use) => {
    if (entry === 'site') {
      // One origin in production (CloudFront serves the admin under the site); two servers here.
      await page.route(`${originOf('site')}${ADMIN_PATH}`, (route) =>
        route.fulfill({
          status: 302,
          headers: { location: `${originOf('web')}${demoPath(scenario)}` },
        }),
      );
      await page.goto(`${originOf('site')}/`);
    } else await page.goto(demoPath(scenario));
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await use(page);
  },
});

export { expect };

/** How a job's test walks it, from the landing page. */
export type JobWalk = (journey: Journey, page: Page) => Promise<void>;

/** The test's body: at the entry (signed in at /app/ unless the job starts on the site), the walk, then the job's budget. */
const walkJob =
  (job: Job, walk: JobWalk) =>
  async ({ admin, surface }: { admin: Page; surface: JobSurface }, info: TestInfo) => {
    const journey = new Journey(admin, job, surface);
    await walk(journey, admin);
    journey.finish(info);
  };

/** A web job's test: signed in at /app/, walked with a Journey, held to the job's budget. */
export function jobTest(id: string, walk: JobWalk): void {
  test(jobTitle(id), walkJob(jobById(JOBS, id), walk));
}

/**
 * A job that does not pass yet: its row stays in JOBS.md, and this says why. With `walk`, the
 * test it will run once the job passes (remove the fixme then).
 */
export function jobFixme(id: string, reason: string, walk?: JobWalk): void {
  const details = { annotation: { type: 'fixme', description: reason } };
  test.fixme(jobTitle(id), details, walk ? walkJob(jobById(JOBS, id), walk) : () => {});
}
