import { DENIED_KEYS, KEPT_KEYS } from '@huntclub/shared/testing';
import type { ErrorEvent } from '@sentry/react-native';

import {
  FILTERED,
  MAX_SCRUBBED_LENGTH,
  scrubBreadcrumb,
  scrubData,
  scrubEvent,
  scrubString,
} from '../scrub';

const PSK = 'd4f1bb3a20290759f0bcffabcf4e6901';
const PSK_BASE64 = '1PG7OiApB1nwvP+rz05pAQ==';
const CHAT = 'Meet at the north stand';
const JWT = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjM0In0.c2lnbmF0dXJl';

describe('scrubString', () => {
  it.each([
    ['a channel key in hex', `bad key ${PSK}`],
    ['a channel key in base64', `psk ${PSK_BASE64} rejected`],
    ['a sign-in token', `token ${JWT}`],
    ['a bearer header', 'Authorization: Bearer abc.def'],
  ])('drops %s', (_what, text) => {
    const out = scrubString(text);
    expect(out).toContain(FILTERED);
    expect(out).not.toMatch(/d4f1bb3a|1PG7OiAp|eyJhbGci|abc\.def/);
  });

  it('keeps only the scheme and host of join, invite and Meshtastic links', () => {
    expect(scrubString('open huntclub://join?code=AB12CD&key=zz')).toBe(
      `open huntclub://join/${FILTERED}`,
    );
    expect(scrubString('https://huntclub-dev.jaycobjones.com/j/9xK2mQ7rT4 failed')).toBe(
      `https://huntclub-dev.jaycobjones.com/${FILTERED} failed`,
    );
    expect(scrubString('https://meshtastic.org/e/#CgMSAQESBggBQANIAQ')).toBe(
      `https://meshtastic.org/${FILTERED}`,
    );
  });

  it('drops anything that looks like coordinates', () => {
    expect(scrubString('stand at 44.97781, -93.26501')).toBe('stand at [coord], [coord]');
  });

  it('keeps an ordinary error message readable', () => {
    const message = "TypeError: Cannot read property 'lat' of undefined";
    expect(scrubString(message)).toBe(message);
    expect(scrubString('MapScreen.render at index.bundle:1:2345')).toBe(
      'MapScreen.render at index.bundle:1:2345',
    );
  });

  it('cuts very long text', () => {
    expect(scrubString('word '.repeat(1000)).length).toBe(MAX_SCRUBBED_LENGTH + 1);
  });
});

describe('scrubData', () => {
  it('filters sensitive keys at any depth and position-like numbers', () => {
    expect(
      scrubData({
        status: 'connected',
        nested: { psk: 'x', channelKey: 'y', messageBody: 'hello', text: 'meet at the oak' },
        inviteToken: 't',
        joinLink: 'l',
        lat: 44.97,
        point: [-93.26501, 44.97781],
        attempts: 3,
        ratio: 0.5,
      }),
    ).toEqual({
      status: 'connected',
      nested: { psk: FILTERED, channelKey: FILTERED, messageBody: FILTERED, text: FILTERED },
      inviteToken: FILTERED,
      joinLink: FILTERED,
      lat: FILTERED,
      point: ['[coord]', '[coord]'],
      attempts: 3,
      ratio: 0.5,
    });
  });
});

describe('the shared deny-list in crash reports', () => {
  it.each(DENIED_KEYS)('filters %s, as the server logs do (the one shared deny-list)', (key) => {
    expect(scrubData({ [key]: 'value', nested: [{ [key]: 'value' }] })).toEqual({
      [key]: FILTERED,
      nested: [{ [key]: FILTERED }],
    });
  });

  it.each(KEPT_KEYS)('keeps %s', (key) => {
    expect(scrubData({ [key]: 'value' })).toEqual({ [key]: 'value' });
  });

  it('never lets a message body, channel key or PSK reach a crash report', () => {
    const event = scrubEvent({
      type: undefined,
      extra: { message: CHAT, lastMessage: CHAT, channel: { name: 'Oak', psk: PSK_BASE64 } },
      breadcrumbs: [{ category: 'chat', data: { message: CHAT, channelKey: PSK } }],
      contexts: { send: { messages: [CHAT], body: CHAT } },
    });
    const sent = JSON.stringify(event);
    expect(sent).not.toContain('north stand');
    expect(sent).not.toContain(PSK);
    expect(sent).not.toContain(PSK_BASE64);
    expect(event.extra).toEqual({
      message: FILTERED,
      lastMessage: FILTERED,
      channel: { name: 'Oak', psk: FILTERED },
    });
  });

  it('cuts a cycle rather than walking it again', () => {
    const loop: Record<string, unknown> = { status: 'ok' };
    loop.self = loop;
    expect(scrubData(loop)).toEqual({ status: 'ok', self: FILTERED });
  });
});

describe('scrubBreadcrumb', () => {
  it.each(['console', 'fetch', 'xhr', 'http'])('drops %s breadcrumbs', (category) => {
    expect(scrubBreadcrumb({ category, message: 'GET https://api/x?token=1' })).toBeNull();
  });

  it('drops http-type breadcrumbs', () => {
    expect(scrubBreadcrumb({ type: 'http', data: { url: 'https://x' } })).toBeNull();
  });

  it('scrubs the message and data of the rest', () => {
    expect(
      scrubBreadcrumb({
        category: 'ui',
        message: `scanned huntclub://join?c=${PSK}`,
        data: { url: 'u', screen: 'map' },
      }),
    ).toEqual({
      category: 'ui',
      message: `scanned huntclub://join/${FILTERED}`,
      data: { url: FILTERED, screen: 'map' },
    });
  });
});

describe('scrubEvent', () => {
  it('drops the user, request, server and device name, and scrubs messages and data', () => {
    const event = {
      type: undefined,
      user: { id: 'u1', ip_address: '1.2.3.4' },
      request: { url: 'https://api/x?token=1' },
      server_name: 'Jacks-iPhone',
      message: `bad ${PSK}`,
      exception: {
        values: [
          {
            type: 'Error',
            value: 'at 44.97781,-93.26501',
            stacktrace: { frames: [{ function: 'send', vars: { body: 'hi' } }] },
          },
        ],
      },
      breadcrumbs: [
        { category: 'console', message: 'log' },
        { category: 'ble', message: 'connected', data: { peripheral: 'AA:BB' } },
      ],
      extra: { channelKey: 'k', count: 2 },
      tags: { mode: 'stand' },
      contexts: { device: { name: "Jack's iPhone", model: 'iPhone16,1' }, os: { name: 'iOS' } },
    } as unknown as ErrorEvent;

    const out = scrubEvent(event);

    expect(out.user).toBeUndefined();
    expect(out.request).toBeUndefined();
    expect(out.server_name).toBeUndefined();
    expect(out.message).toBe(`bad ${FILTERED}`);
    expect(out.exception?.values?.[0]?.value).toBe('at [coord],[coord]');
    expect(out.exception?.values?.[0]?.stacktrace?.frames).toEqual([{ function: 'send' }]);
    expect(out.breadcrumbs).toEqual([
      { category: 'ble', message: 'connected', data: { peripheral: 'AA:BB' } },
    ]);
    expect(out.extra).toEqual({ channelKey: FILTERED, count: 2 });
    expect(out.tags).toEqual({ mode: 'stand' });
    expect(out.contexts?.device).toEqual({ name: undefined, model: 'iPhone16,1' });
    expect(out.contexts?.os).toEqual({ name: 'iOS' });
  });
});
