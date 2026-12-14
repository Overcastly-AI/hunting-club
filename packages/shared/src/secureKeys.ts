/**
 * Every key a client keeps a secret under, in one place (letters, digits, ".", "-" and
 * "_" only). The app stores these in the phone's keystore; the web admin keeps only its
 * refresh token, in browser storage. Never log the values.
 */
export const SECURE_KEYS = {
  partyJoinLink: 'party.joinLink',
  /** Club sign-in tokens (Cognito access + refresh), JSON. App keystore. */
  clubAuthTokens: 'club.authTokens',
  /**
   * The Club QR code link of each club joined on this phone (JSON: club id to the link; each
   * holds that club's channel key). App keystore.
   */
  clubJoinLinks: 'club.joinLinks',
  /**
   * Before club join links were kept per club: the one last scanned. Read once and moved into
   * clubJoinLinks, then deleted.
   */
  legacyClubJoinLink: 'club.joinLink',
  /**
   * The radio keys of the clubs this phone's account is an admin of, from the club API
   * (JSON: club id to the base64 key). App keystore. A member's key comes only from the QR.
   */
  clubAdminKeys: 'club.adminKeys',
  /**
   * A Club QR code scanned for a club already on this phone under another radio key (JSON: club
   * id to the link and the roster name it was scanned with). Held, never on the radio, until the
   * club redeems its invite online; then it replaces that club's link. App keystore.
   */
  clubKeyChanges: 'club.keyChanges',
  /**
   * Web admin only: the Cognito refresh token, in localStorage, so a reload, deep link or
   * invite link keeps the admin signed in (owner decision 2026-11-26). Cleared on sign-out.
   */
  webClubRefreshToken: 'huntclub.club.refreshToken',
} as const;
export type SecureKey = (typeof SECURE_KEYS)[keyof typeof SECURE_KEYS];
