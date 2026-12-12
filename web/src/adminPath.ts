import { ADMIN_PATH } from '@huntclub/shared/app';

/** The path without its trailing slashes (the root stays `/`). */
export const trimPath = (pathname: string) =>
  pathname.length > 1 ? pathname.replace(/\/+$/, '') : '/';

/** The admin (ADMIN_PATH, served at /app/ with hash routes) and anything CloudFront sends under it. */
const ADMIN_ROOT = ADMIN_PATH.replace(/\/$/, '');

/** Whether `path` (trimmed: trimPath) is the admin's or under it. */
export const isAdminPath = (path: string) =>
  path === ADMIN_ROOT || path.startsWith(`${ADMIN_ROOT}/`);
