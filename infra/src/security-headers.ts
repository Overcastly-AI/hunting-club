// The web's security headers: the one source for the CloudFront response headers policy
// (stacks/web-stack.ts) and the smoke check. The public site and the club admin share one
// origin and one policy; /join differs only in sending no referrer. HSTS also covers the tile
// host (stacks/tiles-stack.ts).
import { Duration } from 'aws-cdk-lib';
import { HeadersReferrerPolicy } from 'aws-cdk-lib/aws-cloudfront';
import { cognitoEndpoint, MAP_TILE_ORIGINS, placeSearchOrigins } from '@huntclub/shared';
import type { CloudEnvironment } from '@huntclub/shared/cloud';
import type { EnvConfig } from '../config';
import { cloudFor } from './cloud';

/**
 * Content-Security-Policy. Everything is self-hosted: scripts and styles are files, with no
 * inline scripts or styles at all (the site tests and the smoke check hold pages to it with
 * cspViolations from @huntclub/site/csp).
 * The site's beta list and contact forms post to the site-forms Function URL (once deployed).
 * The admin calls Cognito (sign-in), the club API and the public place search's services (the
 * club map's search, placeSearchOrigins('web'): USGS The National Map), and the map's tile
 * host. The map is MapLibre GL JS (web/src/map/maplibre.ts): it fetches the style catalog's
 * tiles, glyphs, TileJSON and contours from our one tile host (connect-src and img-src allow
 * exactly the catalog's MAP_TILE_ORIGINS: the CloudFront mirror, stacks/tiles-stack.ts), decodes
 * them into blob: and data:
 * images, runs its worker from our own file (worker-src 'self') and its stylesheet is bundled
 * (style-src 'self'). Stripe Checkout is a full-page navigation, which the CSP does not
 * restrict. No page may be framed.
 */
export function contentSecurityPolicy(
  config: Pick<EnvConfig, 'name'>,
  cloud: CloudEnvironment = cloudFor(config),
): string {
  const connect = [
    ...new Set([
      "'self'",
      new URL(cognitoEndpoint(cloud.region)).origin,
      ...(cloud.clubApiUrl ? [new URL(cloud.clubApiUrl).origin] : []),
      ...(cloud.siteFormsUrl ? [new URL(cloud.siteFormsUrl).origin] : []),
      ...placeSearchOrigins('web'),
      ...MAP_TILE_ORIGINS,
    ]),
  ];
  const directives: Record<string, readonly string[]> = {
    'default-src': ["'self'"],
    'script-src': ["'self'"],
    'style-src': ["'self'"],
    'img-src': ["'self'", 'data:', 'blob:', ...MAP_TILE_ORIGINS],
    'font-src': ["'self'"],
    'connect-src': connect,
    'worker-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(' ')}`)
    .join('; ');
}

/**
 * Permissions-Policy: nothing on the web uses the camera or microphone (QR codes are scanned by
 * phone camera apps or the mobile app, never in the browser). Location is this origin only: the
 * admin map's "Use my location" centres the map on the admin, in the browser; it is never sent.
 */
export const PERMISSIONS_POLICY = {
  header: 'Permissions-Policy',
  value: 'camera=(), geolocation=(self), microphone=()',
} as const;

/**
 * Strict-Transport-Security for every host we serve (the web and the tile host): browsers use
 * HTTPS only, for a year, whatever the origin sends.
 */
export const STRICT_TRANSPORT_SECURITY = {
  accessControlMaxAge: Duration.days(365),
  override: true,
} as const;

/** Referrer-Policy: the whole site, and /join (its URL holds an invite). */
export const REFERRER_POLICY = {
  site: HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
  join: HeadersReferrerPolicy.NO_REFERRER,
} as const;
