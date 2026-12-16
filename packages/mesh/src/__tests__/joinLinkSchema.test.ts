/**
 * A join link puts its channels and LoRa settings on the radio, so only what our own builders make
 * is read (joinLinkSchema.ts): one AES-256 channel on a known preset at its own frequency slot
 * (or, for a party, a pinned slot a radio can have), and short URL-safe ids. Anything else is ChannelUrlError, which the app shows as "not a code".
 */
import { create } from '@bufbuild/protobuf';
import { base64UrlEncode } from '@huntclub/shared';
import {
  ChannelUrlError,
  channelSetWithKey,
  clubChannelSet,
  defaultLoRaConfig,
  encodeChannelSet,
  generatePartyChannelSet,
  newClubChannelKey,
  type ChannelSet,
} from '../codec/channelUrl';
import { JOIN_ID_MAX, JOIN_INVITE_MAX } from '../codec/joinLinkSchema';
import { MAX_FREQUENCY_SLOT } from '../frequencySlot';
import { decodeJoinUrl, encodeJoinUrl, type JoinTarget } from '../codec/joinUrl';
import { AppOnly, Config } from '../protobufs';
import { seededRandom } from '../testing/seededRandom';

const random = seededRandom(5);
const KEY = new Uint8Array(32).fill(9);
/** A party id as PartyService makes one (6 random bytes, base64url). */
const PARTY = { kind: 'party', partyId: base64UrlEncode(random(6)) } as const;
const CLUB = {
  kind: 'club',
  clubId: '0b6f2c7e-1d2a-4c55-9f1e-6a7b8c9d0e1f',
  inviteToken: 'c0'.repeat(32),
  clubName: 'Oak Ridge',
} as const;

/** A join link around any channel set, written by hand (our encoder would refuse a bad one). */
const rawLink = (cs: ChannelSet, params = `party=${PARTY.partyId}`) =>
  `huntclub://join?cs=${base64UrlEncode(encodeChannelSet(cs))}&${params}`;

/** Our party channels with one LoRa field changed. */
function withLora(change: Partial<Config.Config_LoRaConfig>): ChannelSet {
  const cs = channelSetWithKey(KEY);
  Object.assign(cs.loraConfig!, change);
  return cs;
}

function withShortKey(): ChannelSet {
  const cs = channelSetWithKey(KEY);
  cs.settings[0]!.psk = new Uint8Array(16).fill(9);
  return cs;
}

function refusal(run: () => unknown): Error {
  try {
    run();
  } catch (error) {
    return error as Error;
  }
  throw new Error('expected a refusal');
}

describe('join links our builders make', () => {
  const links: [string, ChannelSet, JoinTarget][] = [
    ['a new party', generatePartyChannelSet({ random }), PARTY],
    ['an Exact club', clubChannelSet(newClubChannelKey(random)), { ...CLUB, policy: 'exact' }],
    ['a Zone only club', clubChannelSet(newClubChannelKey(random)), { ...CLUB, policy: 'zone' }],
    ['an older club code', clubChannelSet(newClubChannelKey(random)), CLUB],
    // A party started inside a club pins the club's slot for friends outside it.
    ['a club party pinned to the club’s slot', withLora({ channelNum: 92 }), PARTY],
    ['a party at the last slot a radio has', withLora({ channelNum: MAX_FREQUENCY_SLOT }), PARTY],
  ];

  it.each(links)('round-trips %s in both forms', (_name, channelSet, target) => {
    for (const form of ['app', 'web'] as const) {
      expect(decodeJoinUrl(encodeJoinUrl({ channelSet, target }, { form }))).toEqual({
        channelSet,
        target,
      });
    }
  });

  it('reads every modem preset firmware knows', () => {
    for (const preset of Object.values(Config.Config_LoRaConfig_ModemPreset)) {
      if (typeof preset !== 'number') continue;
      const channelSet = channelSetWithKey(KEY, { modemPreset: preset });
      expect(decodeJoinUrl(rawLink(channelSet)).channelSet).toEqual(channelSet);
    }
  });
});

describe('a join link that would move the radio somewhere else', () => {
  const twoChannels = channelSetWithKey(KEY);
  twoChannels.settings.push(...channelSetWithKey(KEY, { name: 'Other' }).settings);

  it.each([
    ['no channels', create(AppOnly.ChannelSetSchema, { loraConfig: defaultLoRaConfig() })],
    ['two channels', twoChannels],
    ['no radio settings', create(AppOnly.ChannelSetSchema, { settings: [{ psk: KEY }] })],
    ['a custom modem', withLora({ usePreset: false, bandwidth: 500, spreadFactor: 7 })],
    ['an unknown preset', withLora({ modemPreset: 99 as Config.Config_LoRaConfig_ModemPreset })],
    ['its own frequency', withLora({ overrideFrequency: 915.5 })],
    ['a slot no radio has', withLora({ channelNum: MAX_FREQUENCY_SLOT + 1 })],
    ['an AES-128 key', withShortKey()],
  ])('is refused with %s', (_name, channelSet) => {
    const error = refusal(() => decodeJoinUrl(rawLink(channelSet)));
    expect(error).toBeInstanceOf(ChannelUrlError);
    expect(error.message).not.toContain(base64UrlEncode(KEY).slice(0, 8));
  });
});

it('refuses a club code that pins a frequency slot (only a party carries one)', () => {
  const pinned = rawLink(
    withLora({ channelNum: 7 }),
    `club=${CLUB.clubId}&invite=${CLUB.inviteToken}`,
  );
  expect(refusal(() => decodeJoinUrl(pinned))).toBeInstanceOf(ChannelUrlError);
  expect(() => encodeJoinUrl({ channelSet: withLora({ channelNum: 7 }), target: CLUB })).toThrow(
    ChannelUrlError,
  );
});

describe('join link ids', () => {
  const cs = channelSetWithKey(KEY);

  it.each([
    ['a party id too long', `party=${'p'.repeat(JOIN_ID_MAX + 1)}`],
    ['a party id with other characters', 'party=p%3Cb%3E'],
    ['a club id too long', `club=${'c'.repeat(JOIN_ID_MAX + 1)}&invite=abc`],
    ['an invite too long', `club=c-1&invite=${'a'.repeat(JOIN_INVITE_MAX + 1)}`],
    ['an invite with other characters', 'club=c-1&invite=a%2Fb'],
  ])('refuses %s', (_name, params) => {
    expect(() => decodeJoinUrl(rawLink(cs, params))).toThrow(ChannelUrlError);
  });

  it('reads ids at their longest', () => {
    const target = {
      kind: 'club',
      clubId: 'c'.repeat(JOIN_ID_MAX),
      inviteToken: 'a'.repeat(JOIN_INVITE_MAX),
    } as const;
    expect(decodeJoinUrl(encodeJoinUrl({ channelSet: cs, target })).target).toEqual(target);
  });

  it('is never built with an id the parser would refuse', () => {
    const party = { kind: 'party', partyId: 'p/1' } as const;
    expect(() => encodeJoinUrl({ channelSet: cs, target: party })).toThrow(ChannelUrlError);
    const club = { ...CLUB, inviteToken: 'a+b/c=d&e' };
    expect(() => encodeJoinUrl({ channelSet: cs, target: club })).toThrow(ChannelUrlError);
  });

  it('is never built around channels the parser would refuse', () => {
    const unreachable = withLora({ channelNum: MAX_FREQUENCY_SLOT + 1 });
    expect(() => encodeJoinUrl({ channelSet: unreachable, target: PARTY })).toThrow(
      ChannelUrlError,
    );
  });
});
