// Sign-in for the in-memory club service (the tests and the web admin's demo): a Cognito
// stand-in that signs in the sample club's admin, with no network.
import {
  type AuthTokens,
  type CodeChallenge,
  type CognitoAuth,
  CognitoAuthError,
  type SignedInUser,
} from '../api/cognito';
import { emailCodeRules } from '../copy/signInCopy';
import { sampleUserId } from './sampleClub';

/** An unsigned JWT carrying `sub` and `email`, as Cognito's ID token does. */
export function fakeIdToken(user: SignedInUser): string {
  const part = (value: object) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${part({ alg: 'none' })}.${part({ sub: user.userId, ...(user.email ? { email: user.email } : {}) })}.`;
}

/** The code the fake sign-in accepts for a challenge kind (its length follows emailCodeRules). */
export const testCode = (kind: CodeChallenge['kind'] = 'signIn') =>
  '2468135790'.slice(0, emailCodeRules(kind).length);

/** Who the fake sign-in signs in: Dale, sampleData()'s admin. */
export const SIGNED_IN = { userId: sampleUserId(1), email: 'dale@example.com' };

/** Tokens for SIGNED_IN, good for an hour (a kept session restores from them). */
export const fakeTokens = (): AuthTokens => ({
  accessToken: 'a',
  idToken: fakeIdToken(SIGNED_IN),
  refreshToken: 'r',
  expiresAt: Date.now() + 3_600_000,
});

/** Cognito stand-in: emails "send" instantly and only testCode(kind) signs in (as SIGNED_IN). */
export function fakeCognitoAuth(kind: CodeChallenge['kind'] = 'signIn'): CognitoAuth {
  const tokens = fakeTokens();
  return {
    requestCode: (email) =>
      Promise.resolve(kind === 'signIn' ? { kind, email, session: 's' } : { kind, email }),
    confirmCode(challenge, code) {
      if (code !== testCode(challenge.kind))
        return Promise.reject(new CognitoAuthError('wrong_code'));
      return Promise.resolve(tokens);
    },
    refresh: () => Promise.resolve(tokens),
    revoke: () => Promise.resolve(undefined),
  };
}
