import type { AuthTokens, TokenStore } from '@huntclub/shared';
import { promised } from '@huntclub/shared/promised';
import { SECURE_KEYS } from '@huntclub/shared/secureKeys';

const KEY = SECURE_KEYS.webClubRefreshToken;

/** Browser storage, or undefined where it is blocked (private mode, disabled cookies). */
function defaultStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * The web admin's tokens: access token in memory only, refresh token also in browser
 * storage so a reload, deep link or invite link keeps the admin signed in. A stored
 * refresh token comes back with an expired access token, so the session refreshes first.
 * Every storage call is guarded: without storage the admin simply signs in each visit.
 */
export function browserTokenStore(storage: () => Storage | undefined = defaultStorage): TokenStore {
  let tokens: AuthTokens | null = null;
  const attempt = <T>(fn: (s: Storage) => T): T | undefined => {
    try {
      const s = storage();
      return s ? fn(s) : undefined;
    } catch {
      return undefined;
    }
  };
  return {
    load: () =>
      promised(() => {
        if (tokens) return tokens;
        const refreshToken = attempt((s) => s.getItem(KEY));
        return refreshToken ? { accessToken: '', refreshToken, expiresAt: 0 } : null;
      }),
    save: (next) =>
      promised(() => {
        tokens = next;
        attempt((s) => s.setItem(KEY, next.refreshToken));
      }),
    clear: () =>
      promised(() => {
        tokens = null;
        attempt((s) => s.removeItem(KEY));
      }),
  };
}

/**
 * A refresh token is kept in this browser: the admin will most likely land signed in, so a cold
 * load draws the shell's placeholder, not a bare one (UI review 2026-12-09). Read synchronously,
 * before the session or the app's code has loaded; blocked storage reads as none.
 */
export function hasKeptSession(storage: () => Storage | undefined = defaultStorage): boolean {
  try {
    return Boolean(storage()?.getItem(KEY));
  } catch {
    return false;
  }
}
