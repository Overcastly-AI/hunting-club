// The Function URL endpoints the smoke run checks, each only when CLOUD_ENVIRONMENTS lists it.
import { API_PATHS } from '@huntclub/shared';
import type { CloudEnvironment } from '@huntclub/shared/cloud';
import { SITE_FORM_PATHS } from '@huntclub/shared/siteForms';
import type { SmokeContext, SmokeResult } from './context';
import { clubApiCorsForeign } from './checks/clubApiCorsForeign';
import { clubApiCorsSite } from './checks/clubApiCorsSite';
import { clubApiNeedsToken } from './checks/clubApiNeedsToken';
import { siteFormsCors } from './checks/siteFormsCors';
import { siteFormsEmptyBody } from './checks/siteFormsEmptyBody';
import { stripeWebhookUnsigned } from './checks/stripeWebhookUnsigned';

/** A check of one endpoint; `url` is the route it checks. */
export type EndpointCheck = (ctx: SmokeContext, url: string) => Promise<void>;

export interface SmokeEndpoint {
  /** The route the checks call, or nothing while the endpoint is not in CLOUD_ENVIRONMENTS. */
  url(cloud: CloudEnvironment): string | undefined;
  /** The result while it is not listed. */
  missing: SmokeResult;
  checks: readonly EndpointCheck[];
}

/** What the smoke run says while the site forms' Function URL is not configured. */
export const SITE_FORMS_NOT_CONFIGURED =
  'not checked: no siteFormsUrl in CLOUD_ENVIRONMENTS yet (copy the SiteFormsUrl stack output there after the first deploy)';

export const SMOKE_ENDPOINTS: readonly SmokeEndpoint[] = [
  // Club API: auth and CORS.
  {
    url: ({ clubApiUrl }) => clubApiUrl && `${clubApiUrl}${API_PATHS.myClubs}`,
    missing: { name: 'club API', ok: false, detail: 'no clubApiUrl in CLOUD_ENVIRONMENTS' },
    checks: [clubApiNeedsToken, clubApiCorsSite, clubApiCorsForeign],
  },
  // Stripe webhook: unsigned requests are refused before any work.
  {
    url: ({ stripeWebhookUrl }) => stripeWebhookUrl,
    missing: {
      name: 'Stripe webhook',
      ok: false,
      detail: 'no stripeWebhookUrl in CLOUD_ENVIRONMENTS',
    },
    checks: [stripeWebhookUnsigned],
  },
  // Site forms: an empty body is refused before anything is stored.
  {
    url: ({ siteFormsUrl }) => siteFormsUrl && `${siteFormsUrl}${SITE_FORM_PATHS.waitlist}`,
    // The URL exists only after the first deploy of the Api stack, and the site is built before
    // that deploy: until it is listed, the forms say they are not open and this is a NOTE.
    missing: {
      name: 'site forms',
      ok: true,
      notConfigured: true,
      detail: SITE_FORMS_NOT_CONFIGURED,
    },
    checks: [siteFormsEmptyBody, siteFormsCors],
  },
];
