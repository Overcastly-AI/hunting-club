// The two local servers the job tests run against (playwright.config.ts starts them): the web
// admin's kit build over the seeded demo club, and the public site's build. No AWS.
import { ADMIN_PATH } from '@huntclub/shared/app';

/**
 * Each server's port: its default (what CI uses), or the one in its environment variable, for a
 * local run beside servers already on the defaults (`E2E_WEB_PORT=5317 E2E_SITE_PORT=5318
 * npm run test:e2e`). Playwright's servers (serve-web.ts, serve-site.ts) inherit the variables,
 * so the tests and the servers read the same ports from here.
 */
const PORTS = {
  web: { env: 'E2E_WEB_PORT', fallback: 4317 },
  site: { env: 'E2E_SITE_PORT', fallback: 4318 },
} as const;

/** The port `PORTS[name].env` asks for (a whole number from 1 to 65535), or the default. */
function portOf(name: keyof typeof PORTS): number {
  const { env, fallback } = PORTS[name];
  const asked = process.env[env];
  if (asked === undefined || asked === '') return fallback;
  const port = Number(asked);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`${env} must be a port from 1 to 65535, not "${asked}"`);
  }
  return port;
}

export const SERVERS = {
  /** web/dist-kit, served as CloudFront serves the admin (web/scripts/kitServer.ts). */
  web: { port: portOf('web'), ready: ADMIN_PATH },
  /** site/dist, under the real CSP (site/scripts/serveSite.ts). */
  site: { port: portOf('site'), ready: '/' },
} as const;

export type ServerName = keyof typeof SERVERS;

export const originOf = (name: ServerName) => `http://127.0.0.1:${SERVERS[name].port}`;
