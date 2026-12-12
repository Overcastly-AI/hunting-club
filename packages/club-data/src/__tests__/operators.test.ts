// The operator allow-list (operators.ts) and the rules on it (authz.ts): who is an operator,
// the operator views' gate, and which clubs are internal (left out of metrics). No database.
import { ANONYMOUS, SERVICE, userActor } from '../actor';
import { authorizeOperator, isInternalClub, isOperator } from '../authz';
import {
  cachedListParameter,
  NO_OPERATORS,
  OPERATOR_LIST_CACHE_MS,
  parseListParameter,
} from '../operators';

const OPERATOR = '00000000-0000-4000-8000-0000000000aa';
const ADMIN = '00000000-0000-4000-8000-0000000000bb';
const listOf =
  (...subs: string[]) =>
  () =>
    Promise.resolve(new Set(subs));

describe('parseListParameter', () => {
  it.each([
    [undefined, []],
    ['', []],
    [' , ,', []],
    [OPERATOR, [OPERATOR]],
    // A StringList comes back comma separated; a hand-typed list may have spaces.
    [`${OPERATOR}, ${ADMIN} ,`, [OPERATOR, ADMIN]],
  ])('%p → %p', (value, subs) => {
    expect([...parseListParameter(value)]).toEqual(subs);
  });
});

describe('cachedListParameter', () => {
  it('reads once per cache window, sharing one read between concurrent calls', async () => {
    let at = 0;
    const load = jest.fn(() => Promise.resolve(OPERATOR));
    const subs = cachedListParameter(load, { now: () => at });
    const [a, b] = await Promise.all([subs(), subs()]);
    expect([...a]).toEqual([OPERATOR]);
    expect(b).toBe(a);
    at = OPERATOR_LIST_CACHE_MS - 1;
    await subs();
    expect(load).toHaveBeenCalledTimes(1);
    at = OPERATOR_LIST_CACHE_MS;
    await subs();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('treats a missing parameter as nobody, and caches that too', async () => {
    const load = jest.fn(() => Promise.resolve(undefined));
    const subs = cachedListParameter(load, { now: () => 0 });
    expect((await subs()).size).toBe(0);
    await subs();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('fails closed on a read error, reports it, and reads again next time', async () => {
    const onError = jest.fn();
    const load = jest
      .fn<Promise<string | undefined>, []>()
      .mockRejectedValueOnce(new Error('AccessDenied'))
      .mockResolvedValueOnce(OPERATOR);
    const subs = cachedListParameter(load, { now: () => 0, onError });
    expect((await subs()).size).toBe(0);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'AccessDenied' }));
    expect([...(await subs())]).toEqual([OPERATOR]);
  });
});

describe('isOperator', () => {
  it('is true only for a verified sub on the list', async () => {
    const operators = listOf(OPERATOR);
    expect(await isOperator({ sub: OPERATOR }, operators)).toBe(true);
    expect(await isOperator({ sub: ADMIN }, operators)).toBe(false);
    expect(await isOperator({ sub: '' }, operators)).toBe(false);
    expect(await isOperator(undefined, operators)).toBe(false);
  });

  it('is false for everyone when there is no list', async () => {
    expect(await isOperator({ sub: OPERATOR }, NO_OPERATORS)).toBe(false);
  });
});

describe('authorizeOperator', () => {
  const operators = listOf(OPERATOR);

  it('lets operators and the service through', async () => {
    await expect(authorizeOperator(userActor(OPERATOR), operators)).resolves.toBeUndefined();
    await expect(authorizeOperator(SERVICE, operators)).resolves.toBeUndefined();
  });

  it('refuses a club admin who is not on the list (forbidden), and anonymous callers', async () => {
    await expect(authorizeOperator(userActor(ADMIN), operators)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(authorizeOperator(ANONYMOUS, operators)).rejects.toMatchObject({
      code: 'not_authenticated',
    });
    await expect(authorizeOperator(userActor(OPERATOR), NO_OPERATORS)).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('isInternalClub', () => {
  const operators = new Set([OPERATOR]);

  it.each([
    ['a Stripe test-mode subscription', { createdBy: ADMIN }, { livemode: false }, true],
    ['a club an operator created', { createdBy: OPERATOR }, { livemode: true }, true],
    ['an operator club with no subscription', { createdBy: OPERATOR }, null, true],
    ['a live club of an admin', { createdBy: ADMIN }, { livemode: true }, false],
    ['a club synced before livemode was kept', { createdBy: ADMIN }, {}, false],
    ['a club with no creator or subscription', {}, undefined, false],
  ])('%s → %p', (_name, club, subscription, internal) => {
    expect(isInternalClub(club, subscription, operators)).toBe(internal);
  });
});
