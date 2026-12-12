// The public site's forms (P01, P02): each page served from the site build, the forms endpoint
// stubbed by page.route (nothing reaches the site-forms Lambda), and the same walk for both: an
// empty send shows each field's problem inline with focus on the first, then a filled one is
// sent as JSON and the form says so.
import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { SITE_FORM_COPY, SITE_FORM_PATHS, type SiteFormKind } from '@huntclub/shared/siteForms';
import { FORM_ENDPOINT_ATTR } from '../site/src/forms/forms';
import { jobTitle } from './fixtures';

export { expect };

/** One site form's job: where it is, its name and button, and how to fill it in. */
export interface SiteFormJob {
  id: string;
  /** Which of the page's forms, when the job has more than one (added to the test's title). */
  which?: string;
  kind: SiteFormKind;
  path: string;
  form: string;
  submit: string;
  /** The first field the empty send must focus. */
  first: (form: Locator) => Locator;
  /** Fills in a valid form; returns the values it should send. */
  fill: (form: Locator) => Promise<Record<string, unknown>>;
}

const DONE: Record<SiteFormKind, string> = {
  waitlist: SITE_FORM_COPY.waitlistDone,
  contact: SITE_FORM_COPY.contactDone,
};

/** Stubs the form's endpoint (read from the page) and keeps what it was sent. */
async function stubEndpoint(page: Page, form: Locator, kind: SiteFormKind) {
  const endpoint = await form.getAttribute(FORM_ENDPOINT_ATTR);
  expect(endpoint, 'the form has an endpoint').toBeTruthy();
  const sent: unknown[] = [];
  await page.route(`${endpoint!}${SITE_FORM_PATHS[kind]}`, async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
  return sent;
}

/** The job's test: problems inline with focus on the first, then the form sent. */
export function siteFormTest(job: SiteFormJob): void {
  const title = job.which ? `${jobTitle(job.id)} (${job.which})` : jobTitle(job.id);
  base(title, async ({ page }) => {
    await page.goto(job.path);
    const form = page.getByRole('form', { name: job.form });
    const sent = await stubEndpoint(page, form, job.kind);
    const submit = form.getByRole('button', { name: job.submit });

    await submit.click();
    await expect(job.first(form)).toBeFocused();
    await expect(job.first(form)).toHaveAttribute('aria-invalid', 'true');
    await expect(form.getByRole('alert').first()).toBeVisible();
    expect(sent).toHaveLength(0);

    const values = await job.fill(form);
    await submit.click();
    // In this form: a page with two forms has the sent line twice.
    const done = form.getByText(DONE[job.kind]);
    await expect(done).toBeVisible();
    await expect(done).toBeFocused();
    expect(sent).toEqual([values]);
  });
}
