// Function URL plumbing and the API's error responses.
import { ClubDataError } from '@huntclub/club-data';
import { errorResponse, toErrorResponse } from '../errors';
import {
  bearerToken,
  headerOf,
  jsonResponse,
  lazyHandler,
  methodOf,
  missingEnv,
  NOT_CONFIGURED_MESSAGE,
  notConfiguredResponse,
  rawBody,
  type FunctionUrlEvent,
} from '../http';
import { loggedEvents, spiedLines } from '../testing/logs';

describe('Function URL plumbing', () => {
  it('answers JSON, with no body when there is none', () => {
    expect(jsonResponse(200, { ok: true }, { 'cache-control': 'no-store' })).toEqual({
      statusCode: 200,
      headers: { 'cache-control': 'no-store', 'content-type': 'application/json' },
      body: '{"ok":true}',
    });
    expect(jsonResponse(204).body).toBe('');
  });

  it('names the environment variables that are unset or empty', () => {
    process.env.HTTP_TEST_SET = 'x';
    process.env.HTTP_TEST_EMPTY = '';
    expect(missingEnv(['HTTP_TEST_SET', 'HTTP_TEST_EMPTY', 'HTTP_TEST_UNSET'])).toEqual([
      'HTTP_TEST_EMPTY',
      'HTTP_TEST_UNSET',
    ]);
    delete process.env.HTTP_TEST_SET;
    delete process.env.HTTP_TEST_EMPTY;
  });

  it('reads the raw body, the method, headers and the bearer token', () => {
    const event: FunctionUrlEvent = {
      body: Buffer.from('hi').toString('base64'),
      isBase64Encoded: true,
      headers: { authorization: 'Bearer abc' },
      requestContext: { http: { method: 'post' } },
    };
    expect(rawBody(event).toString()).toBe('hi');
    expect(rawBody({ body: 'plain' }).toString()).toBe('plain');
    expect(rawBody({}).length).toBe(0);
    expect(methodOf(event)).toBe('POST');
    expect(methodOf({})).toBe('GET');
    expect(headerOf(event, 'Authorization')).toBe('Bearer abc');
    expect(headerOf({}, 'Authorization')).toBeUndefined();
    expect(bearerToken(event)).toBe('abc');
    expect(bearerToken({ headers: { authorization: 'Basic abc' } })).toBeUndefined();
    expect(bearerToken({})).toBeUndefined();
  });
});

describe('notConfiguredResponse', () => {
  const respond = (message: string) => jsonResponse(503, { message });
  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.HTTP_TEST_SET;
  });

  it('logs the missing names server side and answers without them', () => {
    const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    process.env.HTTP_TEST_SET = 'x';
    expect(notConfiguredResponse(['HTTP_TEST_SET'], respond)).toBeUndefined();
    expect(spy).not.toHaveBeenCalled();
    const res = notConfiguredResponse(['HTTP_TEST_SET', 'HTTP_TEST_UNSET'], respond);
    expect(res).toEqual(respond(NOT_CONFIGURED_MESSAGE));
    expect(res?.body).not.toContain('HTTP_TEST');
    expect(loggedEvents(spiedLines(spy))).toEqual([
      { level: 'error', msg: 'not configured', missing: ['HTTP_TEST_UNSET'] },
    ]);
  });
});

describe('lazyHandler', () => {
  it('builds the handler once, and again after a failed build', async () => {
    const ok = jsonResponse(200);
    const build = jest
      .fn<Promise<(event: FunctionUrlEvent) => Promise<typeof ok>>, []>()
      .mockRejectedValueOnce(new Error('cold'))
      .mockResolvedValue(() => Promise.resolve(ok));
    const handler = lazyHandler(build);
    await expect(handler({})).rejects.toThrow('cold');
    await expect(handler({})).resolves.toBe(ok);
    await expect(handler({})).resolves.toBe(ok);
    expect(build).toHaveBeenCalledTimes(2);
  });
});

describe('error responses', () => {
  let spy: jest.SpyInstance;
  beforeEach(() => {
    spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => spy.mockRestore());

  it('says the code as its message by default', () => {
    expect(errorResponse('not_found')).toEqual(
      jsonResponse(404, { error: { code: 'not_found', message: 'not_found' } }),
    );
  });

  it('keeps a known error code, and the clubs a sole_admin refusal names', () => {
    const clubs = [{ id: 'club-1', name: 'Oak Ridge', livePlan: true }];
    expect(toErrorResponse(new ClubDataError('sole_admin', 'Pass it on', clubs))).toEqual(
      jsonResponse(409, { error: { code: 'sole_admin', message: 'Pass it on', clubs } }),
    );
    expect(toErrorResponse(new ClubDataError('forbidden')).statusCode).toBe(403);
    expect(spy).not.toHaveBeenCalled();
  });

  it('logs anything else by name only and answers 500', () => {
    expect(toErrorResponse(new TypeError('secret detail')).statusCode).toBe(500);
    expect(loggedEvents(spiedLines(spy))).toEqual([
      { level: 'error', msg: 'unhandled', error: 'TypeError' },
    ]);
  });
});
