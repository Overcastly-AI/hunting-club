import { isRecord, parsedJson, type AuthTokens, type TokenStore } from '@huntclub/shared';

import { SECURE_KEYS, secureStorage, type SecureStorage } from '../storage/secure';

const KEY = SECURE_KEYS.clubAuthTokens;

/** Saved tokens read back: their fields checked, or null for a value that can't be used. */
function tokensOf(saved: unknown): AuthTokens | null {
  if (!isRecord(saved)) return null;
  const { accessToken, refreshToken, idToken, expiresAt } = saved;
  if (typeof accessToken !== 'string' || typeof refreshToken !== 'string') return null;
  if (typeof expiresAt !== 'number' || (idToken !== undefined && typeof idToken !== 'string')) {
    return null;
  }
  return { accessToken, refreshToken, expiresAt, ...(idToken === undefined ? {} : { idToken }) };
}

/**
 * Club sign-in tokens in the phone's keystore (the app's one secure-storage helper). A value that
 * can't be read (damaged, or not tokens) is cleared and read as signed out: the hunter signs in
 * again, and the app still starts.
 */
export function secureTokenStore(secure: SecureStorage = secureStorage): TokenStore {
  return {
    async load() {
      const raw = await secure.get(KEY);
      if (!raw) return null;
      const tokens = tokensOf(parsedJson(raw));
      if (!tokens) await secure.delete(KEY);
      return tokens;
    },
    save: (tokens) => secure.set(KEY, JSON.stringify(tokens)),
    clear: () => secure.delete(KEY),
  };
}
