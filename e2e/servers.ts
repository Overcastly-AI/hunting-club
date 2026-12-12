// The two local servers the job tests run against (playwright.config.ts starts them): the web
// admin's kit build over the seeded demo club, and the public site's build. No AWS.
import { ADMIN_PATH } from '@huntclub/shared/app';

export const SERVERS = {
  /** web/dist-kit, served as CloudFront serves the admin (web/scripts/kitServer.ts). */
  web: { port: 4317, ready: ADMIN_PATH },
  /** site/dist, under the real CSP (site/scripts/serveSite.ts). */
  site: { port: 4318, ready: '/' },
} as const;

export type ServerName = keyof typeof SERVERS;

export const originOf = (name: ServerName) => `http://127.0.0.1:${SERVERS[name].port}`;
