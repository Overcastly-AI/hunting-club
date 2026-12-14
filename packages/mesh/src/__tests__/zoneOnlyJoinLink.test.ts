/**
 * Zone only Club QR codes: the channel set travels as `zcs`, so an app from before Zone only
 * (which ignores `policy`) refuses the code and gets no key, while Exact links stay as printed.
 */
import {
  CLUB_CHANNEL_NAME,
  ChannelUrlError,
  channelSetWithKey,
  decodeChannelSet,
  encodeChannelSet,
} from '../codec/channelUrl';
import { decodeJoinUrl, encodeJoinUrl, type JoinTarget } from '../codec/joinUrl';
import { base64UrlDecode, base64UrlEncode } from '@huntclub/shared';
import { appJoinUrl, classifyJoinFragment, joinClubName } from '../codec/joinKind';
import { parseQuery } from '../codec/query';

const channelSet = channelSetWithKey(new Uint8Array(32).fill(7), { name: CLUB_CHANNEL_NAME });
const keyParam = base64UrlEncode(encodeChannelSet(channelSet));
const club = {
  kind: 'club',
  clubId: 'club-1',
  inviteToken: 'inv-1',
  clubName: 'Oak Ridge',
} as const satisfies JoinTarget;
const zone = { ...club, policy: 'zone' } as const satisfies JoinTarget;
const exact = { ...club, policy: 'exact' } as const satisfies JoinTarget;

/**
 * Frozen copy of the join-link parser the last release shipped (decodeJoinUrl and joinKindOf at
 * f36facf, #312), with its parameter names as compiled into those builds. It is deliberately not
 * the live code: it stands for the app already on hunters' phones, and must never change.
 * Wire pieces (query, base64url, ChannelSet protobuf) are unchanged since and are reused.
 */
function releasedDecodeJoinUrl(url: string): { channelSet: unknown; kind: 'club' | 'party' } {
  const trimmed = url.trim();
  const hashAt = trimmed.indexOf('#');
  const beforeHash = hashAt < 0 ? trimmed : trimmed.slice(0, hashAt);
  const q = beforeHash.indexOf('?');
  const params = parseQuery(q < 0 ? '' : beforeHash.slice(q + 1));
  for (const [k, v] of parseQuery(hashAt < 0 ? '' : trimmed.slice(hashAt + 1))) params.set(k, v);
  const cs = params.get('cs');
  if (!cs) throw new ChannelUrlError('Join link has no channel data');
  const decoded = decodeChannelSet(base64UrlDecode(cs));
  if (params.get('party')) return { channelSet: decoded, kind: 'party' };
  if (params.get('club') && params.get('invite')) return { channelSet: decoded, kind: 'club' };
  throw new ChannelUrlError('Join link has no party or club');
}

/** The released app's scan path (party/codeKind.ts): a ChannelUrlError is "not a Hunt Club code". */
function releasedCodeKind(url: string): 'club' | 'party' | 'bad' {
  try {
    return releasedDecodeJoinUrl(url).kind;
  } catch (error) {
    if (error instanceof ChannelUrlError) return 'bad';
    throw error;
  }
}

describe('Zone only Club QR code', () => {
  it.each(['app', 'web'] as const)('round-trips in the %s form', (form) => {
    const url = encodeJoinUrl({ channelSet, target: zone }, { form });
    expect(decodeJoinUrl(url)).toEqual({ channelSet, target: zone });
  });

  it('carries the channels as zcs, never cs, and no separate policy', () => {
    const url = encodeJoinUrl({ channelSet, target: zone });
    const params = parseQuery(url.split('?')[1]!);
    expect(params.get('zcs')).toBe(keyParam);
    expect(params.has('cs')).toBe(false);
    expect(params.has('policy')).toBe(false);
  });

  it.each(['app', 'web'] as const)(
    'is refused by the released parser (%s form) with no key, as an invalid code',
    (form) => {
      const url = encodeJoinUrl({ channelSet, target: zone }, { form });
      expect(() => releasedDecodeJoinUrl(url)).toThrow(
        new ChannelUrlError('Join link has no channel data'),
      );
      expect(releasedCodeKind(url)).toBe('bad');
    },
  );

  it('is read by this build through the web join page and into the app', () => {
    const web = encodeJoinUrl({ channelSet, target: zone }, { form: 'web' });
    const hash = web.slice(web.indexOf('#'));
    expect(classifyJoinFragment(hash)).toEqual({ kind: 'club' });
    expect(joinClubName(hash)).toBe('Oak Ridge');
    expect(appJoinUrl(hash)).toBe(encodeJoinUrl({ channelSet, target: zone }));
  });

  it('means Zone only whatever a policy parameter says', () => {
    const url = `${encodeJoinUrl({ channelSet, target: zone })}&policy=exact`;
    expect(decodeJoinUrl(url).target).toEqual(zone);
  });

  it('refuses ambiguous or misplaced channel data', () => {
    const url = encodeJoinUrl({ channelSet, target: zone });
    expect(() => decodeJoinUrl(`${url}&cs=${keyParam}`)).toThrow(ChannelUrlError);
    expect(classifyJoinFragment(`#zcs=${keyParam}&party=p1`)).toBeNull();
    expect(() => decodeJoinUrl(`huntclub://join?zcs=${keyParam}&party=p1`)).toThrow(
      ChannelUrlError,
    );
  });
});

describe('Zone only Club QR code', () => {
  it('keeps the key out of error messages and logs', () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      jest.spyOn(console, m).mockImplementation(() => undefined),
    );
    const url = encodeJoinUrl({ channelSet, target: zone });
    decodeJoinUrl(url);
    const messages: string[] = [];
    for (const bad of [`${url}&cs=${keyParam}`, url.replace('club=club-1&', '')]) {
      try {
        decodeJoinUrl(bad);
      } catch (error) {
        messages.push((error as Error).message);
      }
    }
    try {
      releasedDecodeJoinUrl(url);
    } catch (error) {
      messages.push((error as Error).message);
    }
    expect(messages).toHaveLength(3);
    for (const message of messages) expect(message).not.toContain(keyParam);
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });
});

describe('Exact location Club QR code', () => {
  /**
   * Recorded from the release (f36facf) builder: printed codes must keep working. Its test invite
   * is URL-safe, as every invite the club API makes is (joinLinkSchema.ts).
   */
  const RECORDED_EXACT =
    'huntclub://join?cs=CigSIAcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHGgRDbHViEggIATgBQANIAQ&club=club-1&invite=inv-1&name=Oak%20Ridge&policy=exact';

  it('is byte-for-byte the released link', () => {
    expect(encodeJoinUrl({ channelSet, target: exact })).toBe(RECORDED_EXACT);
    expect(encodeJoinUrl({ channelSet, target: club })).toBe(
      RECORDED_EXACT.replace('&policy=exact', ''),
    );
  });

  it('round-trips, and the released parser still joins it', () => {
    expect(decodeJoinUrl(RECORDED_EXACT)).toEqual({ channelSet, target: exact });
    expect(releasedDecodeJoinUrl(RECORDED_EXACT)).toEqual({ channelSet, kind: 'club' });
  });
});
