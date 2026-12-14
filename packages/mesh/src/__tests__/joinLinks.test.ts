// The huntclub://join wrapper and the web join link (same builder and parser).

import {
  ChannelUrlError,
  encodeChannelSet,
  encodeChannelSetUrl,
  generatePartyChannelSet,
} from '../codec/channelUrl';
import { JOIN_WEB_HOSTS, JOIN_WEB_PATH, decodeJoinUrl, encodeJoinUrl } from '../codec/joinUrl';
import { base64UrlEncode } from '@huntclub/shared';
import { seededRandom } from '../testing/seededRandom';

const joinChannelSet = generatePartyChannelSet({ random: seededRandom(9) });

describe('huntclub://join wrapper', () => {
  it('round-trips a party link', () => {
    const url = encodeJoinUrl({
      channelSet: joinChannelSet,
      target: { kind: 'party', partyId: 'p-3f9a' },
    });
    expect(url).toMatch(/^huntclub:\/\/join\?cs=[A-Za-z0-9_-]+&party=p-3f9a$/);
    expect(decodeJoinUrl(url)).toEqual({
      channelSet: joinChannelSet,
      target: { kind: 'party', partyId: 'p-3f9a' },
    });
  });

  it("round-trips a club link with the club API's ids", () => {
    const target = {
      kind: 'club',
      clubId: '0b6f2c7e-1d2a-4c55-9f1e-6a7b8c9d0e1f',
      inviteToken: 'ab'.repeat(32),
    } as const;
    const url = encodeJoinUrl({ channelSet: joinChannelSet, target });
    expect(decodeJoinUrl(url)).toEqual({ channelSet: joinChannelSet, target });
  });

  it("carries the club's location policy, so a member joining offline never over-shares", () => {
    const target = { kind: 'club', clubId: 'club-1', inviteToken: 'inv', policy: 'exact' } as const;
    const url = encodeJoinUrl({ channelSet: joinChannelSet, target });
    expect(url).toContain('&policy=exact');
    expect(decodeJoinUrl(url).target).toEqual(target);
    // Zone only rides on the channel parameter itself (zoneOnlyJoinLink.test.ts).
    const zone = { ...target, policy: 'zone' } as const;
    expect(
      decodeJoinUrl(encodeJoinUrl({ channelSet: joinChannelSet, target: zone })).target,
    ).toEqual(zone);
    // Older links have none, and an unknown one (a newer app's) is left out, never guessed.
    const { policy: _policy, ...older } = target;
    expect(
      decodeJoinUrl(encodeJoinUrl({ channelSet: joinChannelSet, target: older })).target,
    ).toEqual(older);
    expect(decodeJoinUrl(url.replace('policy=exact', 'policy=fuzzy')).target).toEqual(older);
  });
});

describe('huntclub://join wrapper', () => {
  it('wraps the same ChannelSet bytes as the Meshtastic URL', () => {
    const join = encodeJoinUrl({
      channelSet: joinChannelSet,
      target: { kind: 'party', partyId: 'x' },
    });
    const mesh = encodeChannelSetUrl(joinChannelSet);
    expect(join).toContain(`cs=${mesh.split('#')[1]}`);
  });

  it('tolerates parameter order, a trailing slash and whitespace', () => {
    const csParam = base64UrlEncode(encodeChannelSet(joinChannelSet));
    const parsed = decodeJoinUrl(`  HUNTCLUB://join/?party=abc&cs=${csParam}  `);
    expect(parsed.target).toEqual({ kind: 'party', partyId: 'abc' });
  });
});

describe('huntclub://join wrapper', () => {
  it('rejects other schemes and incomplete links', () => {
    const csParam = base64UrlEncode(encodeChannelSet(joinChannelSet));
    expect(() => decodeJoinUrl(`https://meshtastic.org/e/#${csParam}`)).toThrow(ChannelUrlError);
    expect(() => decodeJoinUrl('huntclub://join')).toThrow(ChannelUrlError);
    expect(() => decodeJoinUrl('huntclub://join?party=abc')).toThrow(ChannelUrlError);
    expect(() => decodeJoinUrl(`huntclub://join?cs=${csParam}`)).toThrow(ChannelUrlError);
    expect(() => decodeJoinUrl(`huntclub://join?cs=${csParam}&club=abc`)).toThrow(ChannelUrlError);
    expect(() => decodeJoinUrl(`huntclub://join?cs=${csParam}&party=%E0%A4%A`)).toThrow(
      ChannelUrlError,
    );
    expect(() =>
      encodeJoinUrl({ channelSet: joinChannelSet, target: { kind: 'party', partyId: '' } }),
    ).toThrow(ChannelUrlError);
    expect(() =>
      encodeJoinUrl({
        channelSet: joinChannelSet,
        target: { kind: 'club', clubId: 'c', inviteToken: '' },
      }),
    ).toThrow(ChannelUrlError);
  });
});

describe('web join link (same builder and parser)', () => {
  const cs = generatePartyChannelSet({ random: seededRandom(11) });
  const target = { kind: 'party', partyId: 'p-77' } as const;

  it('round-trips with the parameters in the fragment, never the query', () => {
    const url = encodeJoinUrl({ channelSet: cs, target }, { form: 'web' });
    expect(url.startsWith(`https://${JOIN_WEB_HOSTS[0]}${JOIN_WEB_PATH}#cs=`)).toBe(true);
    expect(url).not.toContain('?');
    expect(decodeJoinUrl(url)).toEqual({ channelSet: cs, target });
  });

  it('app and web links carry the same parameters', () => {
    const app = encodeJoinUrl({ channelSet: cs, target });
    const web = encodeJoinUrl({ channelSet: cs, target }, { form: 'web' });
    expect(app.split('?')[1]).toBe(web.split('#')[1]);
    expect(decodeJoinUrl(app)).toEqual(decodeJoinUrl(web));
  });

  it('accepts a web link with a query string and an app link with a fragment', () => {
    const params = encodeJoinUrl({ channelSet: cs, target }).split('?')[1];
    expect(decodeJoinUrl(`https://${JOIN_WEB_HOSTS[0]}/join?${params}`).target).toEqual(target);
    expect(decodeJoinUrl(`huntclub://join#${params}`).target).toEqual(target);
    expect(
      decodeJoinUrl(`HTTPS://${JOIN_WEB_HOSTS[0]!.toUpperCase()}/join/#${params}`).target,
    ).toEqual(target);
  });

  it('rejects other hosts, paths and plain http', () => {
    const params = encodeJoinUrl({ channelSet: cs, target }).split('?')[1];
    for (const bad of [
      `https://evil.example/join#${params}`,
      `https://${JOIN_WEB_HOSTS[0]}/other#${params}`,
      `https://${JOIN_WEB_HOSTS[0]}.evil.example/join#${params}`,
      `http://${JOIN_WEB_HOSTS[0]}/join#${params}`,
      `https://${JOIN_WEB_HOSTS[0]}:8443/join#${params}`,
    ]) {
      expect(() => decodeJoinUrl(bad)).toThrow(ChannelUrlError);
    }
    expect(() =>
      encodeJoinUrl({ channelSet: cs, target }, { form: 'web', host: 'evil.example' }),
    ).toThrow(ChannelUrlError);
  });
});
