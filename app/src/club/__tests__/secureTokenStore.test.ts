// Club sign-in tokens in the phone's keystore: a value that can't be read is signed out, never a
// crash at start.
import { SECURE_KEYS } from '../../storage/secure';
import { memorySecureStorage } from '../../test-utils/memorySecureStorage';
import { secureTokenStore } from '../secureTokenStore';

const TOKENS = { accessToken: 'access', refreshToken: 'refresh', idToken: 'id', expiresAt: 1 };

it('saves, loads and clears the tokens', async () => {
  const secure = memorySecureStorage();
  const store = secureTokenStore(secure);
  await store.save(TOKENS);
  expect(await store.load()).toEqual(TOKENS);
  await store.clear();
  expect(await store.load()).toBeNull();
});

it.each([
  ['bad JSON', '{"accessToken":'],
  ['JSON that is not tokens', '{"accessToken":1}'],
  ['no refresh token', JSON.stringify({ accessToken: 'a', expiresAt: 1 })],
])('reads %s as signed out, and clears it', async (_name, raw) => {
  const secure = memorySecureStorage();
  await secure.set(SECURE_KEYS.clubAuthTokens, raw);
  expect(await secureTokenStore(secure).load()).toBeNull();
  expect(secure.items.has(SECURE_KEYS.clubAuthTokens)).toBe(false);
});
