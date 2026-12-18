/**
 * The signed-in club account (app and web admin). Free users never sign in and never
 * call the backend; this only runs when someone joins a club, taps Sign in, or opens
 * the web admin. Each platform supplies where tokens live: the app's keystore
 * (expo-secure-store); the web admin's memory, plus its refresh token in browser storage
 * (SECURE_KEYS.webClubRefreshToken). Never SQLite or logs.
 */
import {
  type AuthTokens,
  type CodeChallenge,
  type CognitoAuth,
  type SignedInUser,
  userFromIdToken,
} from './cognito';
import { promised } from '../promised';

export interface TokenStore {
  load(): Promise<AuthTokens | null>;
  save(tokens: AuthTokens): Promise<void>;
  clear(): Promise<void>;
}

/** Tokens held in memory only (tests, and any client that must not persist them). */
export function memoryTokenStore(initial: AuthTokens | null = null): TokenStore {
  let value = initial;
  return {
    load: () => Promise.resolve(value),
    save: (tokens) =>
      promised(() => {
        value = tokens;
      }),
    clear: () =>
      promised(() => {
        value = null;
      }),
  };
}

/** Refresh this long before the access token expires. */
const REFRESH_MARGIN_MS = 60_000;

export class ClubSession {
  private tokens: AuthTokens | null | undefined;
  private readonly expiredListeners = new Set<() => void>();

  constructor(
    private readonly auth: CognitoAuth,
    private readonly store: TokenStore,
    private readonly now: () => number = Date.now,
  ) {}

  private async current(): Promise<AuthTokens | null> {
    if (this.tokens === undefined) this.tokens = await this.store.load();
    return this.tokens;
  }

  async isSignedIn(): Promise<boolean> {
    return (await this.current()) !== null;
  }

  /**
   * Calls `listener` whenever the session ends on its own: a refresh was refused (the refresh
   * token expired or was revoked), so the account must sign in again. Never for sign-out or no
   * connection. Returns the function that stops it.
   */
  onExpired(listener: () => void): () => void {
    this.expiredListeners.add(listener);
    return () => {
      this.expiredListeners.delete(listener);
    };
  }

  /** Who is signed in, from the ID token (after a sign-in or a refresh). */
  async user(): Promise<SignedInUser | undefined> {
    return userFromIdToken((await this.current())?.idToken);
  }

  /** Step 1: email a one-time code (signs new people up). */
  requestCode(email: string): Promise<CodeChallenge> {
    return this.auth.requestCode(email.trim().toLowerCase());
  }

  /** Step 2: the code from the email. */
  async confirmCode(challenge: CodeChallenge, code: string): Promise<void> {
    await this.keep(await this.auth.confirmCode(challenge, code.trim()));
  }

  /** A valid access token (refreshed when close to expiry), or undefined if signed out. */
  async accessToken(): Promise<string | undefined> {
    const tokens = await this.current();
    if (!tokens) return undefined;
    if (tokens.expiresAt - REFRESH_MARGIN_MS > this.now()) return tokens.accessToken;
    return (await this.refresh()) ? this.tokens?.accessToken : undefined;
  }

  /** Refreshes the access token. False if the account must sign in again. */
  async refresh(): Promise<boolean> {
    const tokens = await this.current();
    if (!tokens) return false;
    try {
      await this.keep(await this.auth.refresh(tokens.refreshToken));
      return true;
    } catch (error) {
      // An expired or revoked refresh token means signing in again; a network error doesn't.
      if (error instanceof Error && 'code' in error && error.code === 'code_expired') {
        await this.signOutLocally();
        for (const listener of [...this.expiredListeners]) listener();
      }
      return false;
    }
  }

  async signOut(): Promise<void> {
    const tokens = await this.current();
    await this.signOutLocally();
    if (tokens) await this.auth.revoke(tokens.refreshToken).catch(() => undefined);
  }

  private async signOutLocally() {
    this.tokens = null;
    await this.store.clear();
  }

  private async keep(tokens: AuthTokens) {
    this.tokens = tokens;
    await this.store.save(tokens);
  }
}
