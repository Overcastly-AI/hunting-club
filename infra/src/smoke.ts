// Read-only smoke check of a deployed environment: the public site and club admin, the
// CloudFront redirects and 404s, the universal-link
// files, the tile host's TileJSON copy, the club API's auth and CORS, and the Stripe webhook's
// signature check, and the site forms' refusal of an empty body.
// Every URL comes from the single sources (CLOUD_ENVIRONMENTS, the env config); nothing
// here writes, signs anyone up or sends email. Each check is its own file under smoke/checks/;
// this file runs them in order and prints the report.
import { httpsOrigin } from '@huntclub/shared';
import type { CloudEnvironment } from '@huntclub/shared/cloud';
import type { EnvConfig } from '../config';
import { cloudFor } from './cloud';
import { adminPage } from './smoke/checks/adminPage';
import { adminPagePaths } from './smoke/checks/adminPagePaths';
import { buildVersion } from './smoke/checks/buildVersion';
import { favicon } from './smoke/checks/favicon';
import { faviconIco } from './smoke/checks/faviconIco';
import { homePage } from './smoke/checks/homePage';
import { homeScripts } from './smoke/checks/homeScripts';
import { invitePage } from './smoke/checks/invitePage';
import { missingFiles } from './smoke/checks/missingFiles';
import { pageHead } from './smoke/checks/pageHead';
import { redirects } from './smoke/checks/redirects';
import { robots } from './smoke/checks/robots';
import { securityHeaders } from './smoke/checks/securityHeaders';
import { shareCard } from './smoke/checks/shareCard';
import { sitemap } from './smoke/checks/sitemap';
import { sitePages } from './smoke/checks/sitePages';
import { tileHostRoot } from './smoke/checks/tileHostRoot';
import { tileJson } from './smoke/checks/tileJson';
import { unknownPage } from './smoke/checks/unknownPage';
import { wellKnown } from './smoke/checks/wellKnown';
import type { SmokeCheck, SmokeContext, SmokeFetch, SmokeResult } from './smoke/context';
import { SMOKE_ENDPOINTS } from './smoke/endpoints';

/** The site's checks, in run order (later ones read pages earlier ones fetched). */
const SITE_CHECKS: readonly SmokeCheck[] = [
  // Public site
  homePage,
  homeScripts,
  pageHead,
  favicon,
  faviconIco,
  shareCard,
  sitemap,
  sitePages,
  invitePage,
  securityHeaders,
  // Club admin (ADMIN_PATH) and the real paths it still answers
  adminPage,
  buildVersion,
  adminPagePaths,
  // Redirects and misses
  redirects,
  unknownPage,
  missingFiles,
  robots,
  wellKnown,
  // Tile host
  tileJson,
  tileHostRoot,
];

/**
 * Runs every check. `cloud` is the environment's public identifiers (CLOUD_ENVIRONMENTS); tests
 * pass one with URLs that are not deployed yet.
 */
export async function runSmoke(
  config: EnvConfig,
  fetch: SmokeFetch,
  cloud: CloudEnvironment = cloudFor(config),
): Promise<SmokeResult[]> {
  const results: SmokeResult[] = [];
  const ctx: SmokeContext = {
    config,
    cloud,
    fetch,
    site: httpsOrigin(config.domainName),
    pages: { home: '', icon: '', admin: '' },
    check: async (name, run) => {
      try {
        results.push({ name, ok: true, detail: await run() });
      } catch (error) {
        results.push({
          name,
          ok: false,
          detail: error instanceof Error ? error.message : String(error),
        });
      }
    },
    report: (result) => {
      results.push({ ...result });
    },
  };
  for (const check of SITE_CHECKS) await check(ctx);
  for (const endpoint of SMOKE_ENDPOINTS) {
    const url = endpoint.url(cloud);
    if (!url) ctx.report(endpoint.missing);
    else for (const check of endpoint.checks) await check(ctx, url);
  }
  return results;
}

/** One line per check, then a summary; the exit code is 0 only if every check passed. */
export function formatSmoke(envName: string, results: readonly SmokeResult[]): string {
  const lines = results.map(
    (r) => `${r.notConfigured ? 'NOTE' : r.ok ? 'PASS' : 'FAIL'}  ${r.name}: ${r.detail}`,
  );
  const failed = results.filter((r) => !r.ok).length;
  const noted = results.filter((r) => r.notConfigured).length;
  lines.push(
    failed === 0
      ? `${envName}: all ${results.length - noted} checks passed${noted ? `, ${noted} not configured yet (NOTE)` : ''}`
      : `${envName}: ${failed} of ${results.length} checks failed`,
  );
  return lines.join('\n');
}
