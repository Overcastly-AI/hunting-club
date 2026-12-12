// The server logger: one JSON line per event, and the deny-list at every depth.
import { errorFields, formatLogLine, isDeniedKey, log, REDACTED, redact } from '../log';
import { loggedEvents, spiedLines } from '../testing/logs';

const EMAIL = 'sam.hunter@example.com';
const IPV4 = '203.0.113.9';
const IPV6 = '2001:db8::7';
const MESSAGE = 'Meet at the north stand at dawn';
const PSK = 'AQ==';

let spy: jest.SpyInstance;
beforeEach(() => {
  spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => spy.mockRestore());

describe('log lines', () => {
  it('writes one JSON line per call: level, msg, time, then the fields', () => {
    log.info('club-api', { method: 'GET', route: '/clubs/:clubId', status: 200 });
    log.warn('map pack', { detail: 'no contours' });
    log.error('unhandled', errorFields(new TypeError('boom')));
    expect(spy).toHaveBeenCalledTimes(3);
    const lines = spiedLines(spy) as string[];
    expect(Object.keys(JSON.parse(lines[0] ?? '{}') as object).slice(0, 3)).toEqual([
      'level',
      'msg',
      'time',
    ]);
    expect(loggedEvents(lines)).toEqual([
      { level: 'info', msg: 'club-api', method: 'GET', route: '/clubs/:clubId', status: 200 },
      { level: 'warn', msg: 'map pack', detail: 'no contours' },
      { level: 'error', msg: 'unhandled', error: 'TypeError' },
    ]);
  });

  it('stays one line when a field holds a newline', () => {
    log.info('x', { detail: 'a\nb' });
    expect(loggedEvents(spiedLines(spy))).toEqual([{ level: 'info', msg: 'x', detail: 'a\nb' }]);
  });

  it('never lets a field overwrite level, msg or time', () => {
    const at = new Date('2026-12-12T10:00:00.000Z');
    const line = JSON.parse(formatLogLine('info', 'ok', { level: 'error', msg: 'x', time: 1 }, at));
    expect(line).toEqual({ level: 'info', msg: 'ok', time: at.toISOString() });
  });
});

describe('deny-list', () => {
  it.each([
    'psk',
    'channelKey',
    'channel_key',
    'CHANNEL-KEY',
    'key',
    'apiKey',
    'privateKey',
    'secret',
    'clientSecret',
    'webhookSecret',
    'token',
    'accessToken',
    'id_token',
    'Authorization',
    'password',
    'newPassword',
    'cookie',
    'Set-Cookie',
    'signature',
    'stripe-signature',
    'message',
    'Message',
    'body',
    'text',
    'email',
    'Email',
    'userEmail',
    'ip',
    'sourceIp',
    'IP_ADDRESS',
    'x-forwarded-for',
  ])('denies the key %s', (key) => {
    expect(isDeniedKey(key)).toBe(true);
    expect(redact({ [key]: 'value' })).toEqual({ [key]: REDACTED });
  });

  it.each(['msg', 'route', 'status', 'method', 'eventId', 'type', 'outcome', 'user', 'club'])(
    'keeps the key %s',
    (key) => expect(isDeniedKey(key)).toBe(false),
  );

  it('applies at every depth, in objects and arrays', () => {
    expect(
      redact({
        club: 'c1',
        channel: { name: 'Oak', psk: PSK, nested: [{ token: 't', ok: 1 }] },
        members: [{ id: 'u1', email: EMAIL }, { id: 'u2' }],
      }),
    ).toEqual({
      club: 'c1',
      channel: { name: 'Oak', psk: REDACTED, nested: [{ token: REDACTED, ok: 1 }] },
      members: [{ id: 'u1', email: REDACTED }, { id: 'u2' }],
    });
  });

  it('redacts email and IP addresses whatever the key', () => {
    expect(redact({ who: EMAIL, from: IPV4, v6: IPV6, list: [`to ${EMAIL}`, 'fine'] })).toEqual({
      who: REDACTED,
      from: REDACTED,
      v6: REDACTED,
      list: [REDACTED, 'fine'],
    });
    // Routes, times and event types are not addresses.
    for (const kept of ['/clubs/:clubId/geocode', '12:30:00', 'customer.subscription.updated']) {
      expect(redact(kept)).toBe(kept);
    }
  });

  it('redacts Stripe objects whole, and buffers', () => {
    const subscription = { id: 'sub_1', object: 'subscription', customer: 'cus_1' };
    expect(redact({ sub: subscription, raw: Buffer.from('x'), ok: true })).toEqual({
      sub: REDACTED,
      raw: REDACTED,
      ok: true,
    });
  });

  it('logs an error by name and code only, at any depth', () => {
    const error = Object.assign(new Error(`no access for ${EMAIL}`), {
      name: 'AccessDenied',
      code: 'ERR_DENIED',
    });
    expect(errorFields(error)).toEqual({ error: 'AccessDenied', code: 'ERR_DENIED' });
    expect(errorFields('oops')).toEqual({ error: 'unknown' });
    expect(redact({ cause: error })).toEqual({
      cause: { error: 'AccessDenied', code: 'ERR_DENIED' },
    });
  });

  it('cuts cycles and deep values', () => {
    const loop: Record<string, unknown> = { a: 1 };
    loop.self = loop;
    expect(redact(loop)).toEqual({ a: 1, self: REDACTED });
    let deep: unknown = 'bottom';
    for (let i = 0; i < 10; i++) deep = { d: deep };
    expect(JSON.stringify(redact(deep))).not.toContain('bottom');
  });

  it('keeps every denied value out of the written line', () => {
    log.info('everything', {
      channelKey: PSK,
      headers: { Authorization: 'Bearer abc', cookie: 'sid=1', 'stripe-signature': 'v1=x' },
      message: MESSAGE,
      body: JSON.stringify({ text: MESSAGE }),
      contact: { Email: EMAIL },
      requestContext: { http: { sourceIp: IPV4 } },
      error: new Error(MESSAGE),
    });
    const all = spiedLines(spy).join('\n');
    for (const secret of [PSK, 'abc', 'sid=1', 'v1=x', MESSAGE, EMAIL, IPV4]) {
      expect(all).not.toContain(secret);
    }
  });
});
