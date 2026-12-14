/**
 * What a Hunt Club join link may put on a radio: only a private AES-256 channel with a name
 * firmware takes. A stock Meshtastic channel link (Advanced settings) still reads every key
 * length firmware accepts.
 */
import { create } from '@bufbuild/protobuf';
import { base64Encode, base64UrlEncode } from '@huntclub/shared';
import { AppOnly } from '../protobufs';
import {
  BAD_KEY_LENGTH,
  ChannelUrlError,
  PARTY_PSK_BYTES,
  channelSetWithKey,
  decodeChannelSetUrl,
  defaultLoRaConfig,
  encodeChannelSet,
  encodeChannelSetUrl,
  sameChannelSet,
  type ChannelSet,
} from '../codec/channelUrl';
import { decodeJoinUrl, encodeJoinUrl } from '../codec/joinUrl';
import { classifyJoinFragment, joinClubName } from '../codec/joinKind';

const withChannel = (name: string, psk: Uint8Array): ChannelSet =>
  create(AppOnly.ChannelSetSchema, { settings: [{ name, psk }], loraConfig: defaultLoRaConfig() });
const partyLink = (cs: ChannelSet) =>
  `huntclub://join?cs=${base64UrlEncode(encodeChannelSet(cs))}&party=p-1`;

describe('join link channel key', () => {
  it.each([
    ['no key (unencrypted)', 0],
    ['the 1-byte shorthand for the public default key', 1],
    ['an AES-128 key', 16],
  ])('refuses %s', (_name, bytes) => {
    const link = partyLink(withChannel('Party', new Uint8Array(bytes).fill(1)));
    expect(() => decodeJoinUrl(link)).toThrow(new ChannelUrlError(BAD_KEY_LENGTH));
  });

  it('refuses a link when any one of its channels is not AES-256', () => {
    const cs = withChannel('Party', new Uint8Array(PARTY_PSK_BYTES).fill(2));
    cs.settings.push(...withChannel('Open', new Uint8Array([1])).settings);
    expect(() => decodeJoinUrl(partyLink(cs))).toThrow(ChannelUrlError);
  });

  it('reads a 32-byte key', () => {
    const cs = withChannel('Party', new Uint8Array(PARTY_PSK_BYTES).fill(3));
    expect(sameChannelSet(decodeJoinUrl(partyLink(cs)).channelSet, cs)).toBe(true);
  });

  it('still reads a stock Meshtastic link on the default key (Advanced settings)', () => {
    for (const bytes of [0, 1, 16, 32]) {
      const cs = withChannel('LongFast', new Uint8Array(bytes).fill(1));
      expect(sameChannelSet(decodeChannelSetUrl(encodeChannelSetUrl(cs)).channelSet, cs)).toBe(
        true,
      );
    }
  });
});

describe('join link channel name', () => {
  const psk = new Uint8Array(PARTY_PSK_BYTES).fill(4);

  it('refuses a name firmware would not take (12 bytes or more)', () => {
    expect(() => decodeJoinUrl(partyLink(withChannel('Twelve bytes', psk)))).toThrow(
      ChannelUrlError,
    );
    // Six letters either way: counted in UTF-8 bytes (11, then 12), as firmware does.
    expect(() => decodeJoinUrl(partyLink(withChannel('ÉÉÉÉÉx', psk)))).not.toThrow();
    expect(() => decodeJoinUrl(partyLink(withChannel('ÉÉÉÉÉÉ', psk)))).toThrow(ChannelUrlError);
  });

  it('reads an 11-byte name and an empty one (the preset name)', () => {
    expect(() => decodeJoinUrl(partyLink(withChannel('Elevenbytes', psk)))).not.toThrow();
    expect(() => decodeJoinUrl(partyLink(withChannel('', psk)))).not.toThrow();
  });
});

describe('join link channel data in standard base64', () => {
  // Bytes chosen so the standard encoding has both `+` and `/` in it.
  const cs = channelSetWithKey(new Uint8Array(PARTY_PSK_BYTES).fill(0xfb));
  const standard = base64Encode(encodeChannelSet(cs)).replace(/=+$/, '');
  const club = `club=c-1&invite=inv&name=Oak%20Ridge`;

  it('has a + in it (the case under test)', () => {
    expect(standard).toContain('+');
  });

  it('reads a `+` in cs as itself, not a space', () => {
    expect(
      sameChannelSet(decodeJoinUrl(`huntclub://join?cs=${standard}&party=p-1`).channelSet, cs),
    ).toBe(true);
  });

  it('classifies the web fragment the same way', () => {
    expect(classifyJoinFragment(`#cs=${standard}&${club}`)).toEqual({ kind: 'club' });
    expect(joinClubName(`#cs=${standard}&${club}`)).toBe('Oak Ridge');
  });

  it('keeps reading a form-encoded space elsewhere in the link', () => {
    const url = encodeJoinUrl({
      channelSet: cs,
      target: { kind: 'club', clubId: 'c-1', inviteToken: 'inv' },
    });
    expect(decodeJoinUrl(`${url}&name=Oak+Ridge`).target).toMatchObject({ clubName: 'Oak Ridge' });
  });
});
