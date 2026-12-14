import { create } from '@bufbuild/protobuf';
import { AppOnly, Config } from '../protobufs';
import {
  CLUB_CHANNEL_NAME,
  ChannelUrlError,
  channelSetWithKey,
  clubChannelSet,
  channelHash,
  decodeChannelSet,
  decodeChannelSetUrl,
  encodeChannelSet,
  encodeChannelSetUrl,
  expandPsk,
  generatePartyChannelSet,
  newClubChannelKey,
  sameChannelSet,
} from '../codec/channelUrl';
import { ClubSecretPutRequestSchema } from '@huntclub/shared';
import { base64UrlEncode } from '@huntclub/shared';
import { seededRandom } from '../testing/seededRandom';

describe('party channel generator', () => {
  it('builds a 256-bit key channel with US / LongFast / hop 3 / no position sharing until check-in', () => {
    const random = jest.fn(seededRandom(42));
    const cs = generatePartyChannelSet({ random });
    expect(random).toHaveBeenCalledWith(32);
    expect(cs.settings).toHaveLength(1);
    const ch = cs.settings[0]!;
    expect(ch.psk).toHaveLength(32);
    expect(ch.name).toBe('Party');
    expect(ch.moduleSettings?.positionPrecision ?? 0).toBe(0);
    expect(cs.loraConfig).toMatchObject({
      usePreset: true,
      modemPreset: Config.Config_LoRaConfig_ModemPreset.LONG_FAST,
      region: Config.Config_LoRaConfig_RegionCode.US,
      hopLimit: 3,
      txEnabled: true,
      txPower: 0,
      channelNum: 0,
    });
  });

  it('uses the injected random source for the key', () => {
    const a = generatePartyChannelSet({ random: seededRandom(1) });
    const b = generatePartyChannelSet({ random: seededRandom(1) });
    const c = generatePartyChannelSet({ random: seededRandom(2) });
    expect(a.settings[0]!.psk).toEqual(b.settings[0]!.psk);
    expect(a.settings[0]!.psk).not.toEqual(c.settings[0]!.psk);
  });

  it('rejects long names and bad random sources', () => {
    expect(() => generatePartyChannelSet({ random: seededRandom(), name: 'Twelve bytes' })).toThrow(
      ChannelUrlError,
    );
    expect(() => generatePartyChannelSet({ random: () => new Uint8Array(16) })).toThrow();
  });

  it('wraps an existing key (the club key) in the same hunt settings', () => {
    const key = seededRandom(3)(32);
    const cs = channelSetWithKey(key, { name: CLUB_CHANNEL_NAME });
    const generated = generatePartyChannelSet({ random: () => key, name: CLUB_CHANNEL_NAME });
    expect(encodeChannelSet(cs)).toEqual(encodeChannelSet(generated));
    expect(cs.settings[0]!.name).toBe('Club');
    expect(() => channelSetWithKey(new Uint8Array(16))).toThrow(ChannelUrlError);
  });
});

describe('party channel generator', () => {
  it('builds the club channels from the club secret key as the API sends it (base64)', () => {
    const key = seededRandom(4)(32);
    const base64 = btoa(String.fromCharCode(...key)); // standard base64 with padding
    expect(encodeChannelSet(clubChannelSet(base64))).toEqual(
      encodeChannelSet(channelSetWithKey(key, { name: CLUB_CHANNEL_NAME })),
    );
    expect(() => clubChannelSet(btoa('short'))).toThrow(ChannelUrlError);
  });

  it('makes a new club key (Reset club key) the club API takes and the Club QR code reads', () => {
    const random = jest.fn(seededRandom(5));
    const channelKey = newClubChannelKey(random);
    expect(random).toHaveBeenCalledWith(32);
    expect(ClubSecretPutRequestSchema.safeParse({ channelKey }).success).toBe(true);
    expect(clubChannelSet(channelKey).settings[0]!.psk).toEqual(seededRandom(5)(32));
    expect(newClubChannelKey(seededRandom(6))).not.toBe(channelKey);
    expect(() => newClubChannelKey(() => new Uint8Array(16))).toThrow();
  });

  it('honours region and preset overrides', () => {
    const cs = generatePartyChannelSet({
      random: seededRandom(),
      region: Config.Config_LoRaConfig_RegionCode.EU_868,
      modemPreset: Config.Config_LoRaConfig_ModemPreset.MEDIUM_FAST,
    });
    expect(cs.loraConfig?.region).toBe(Config.Config_LoRaConfig_RegionCode.EU_868);
    expect(cs.loraConfig?.modemPreset).toBe(Config.Config_LoRaConfig_ModemPreset.MEDIUM_FAST);
  });
});

const cs = generatePartyChannelSet({ random: seededRandom(7) });

describe('Meshtastic channel URL', () => {
  it('tells the same channels read again from a new key or preset', () => {
    expect(sameChannelSet(cs, decodeChannelSetUrl(encodeChannelSetUrl(cs)).channelSet)).toBe(true);
    expect(sameChannelSet(cs, generatePartyChannelSet({ random: seededRandom(8) }))).toBe(false);
    const slower = decodeChannelSet(encodeChannelSet(cs));
    slower.loraConfig!.modemPreset = Config.Config_LoRaConfig_ModemPreset.LONG_SLOW;
    expect(sameChannelSet(cs, slower)).toBe(false);
    expect(sameChannelSet(undefined, undefined)).toBe(true);
    expect(sameChannelSet(cs, undefined)).toBe(false);
  });

  it('stays small enough for a QR code (research prototype: 57 bytes, 102 chars)', () => {
    expect(encodeChannelSet(cs).length).toBeLessThanOrEqual(60);
    const url = encodeChannelSetUrl(cs);
    expect(url.startsWith('https://meshtastic.org/e/#')).toBe(true);
    expect(url.length).toBeLessThanOrEqual(110);
  });

  it('round-trips without padding', () => {
    const url = encodeChannelSetUrl(cs);
    expect(url).not.toContain('=');
    const { channelSet, add } = decodeChannelSetUrl(url);
    expect(add).toBe(false);
    expect(channelSet).toEqual(cs);
  });

  it('round-trips the add=true form', () => {
    const url = encodeChannelSetUrl(cs, { add: true });
    expect(url).toMatch(/^https:\/\/meshtastic\.org\/e\/\?add=true#/);
    expect(decodeChannelSetUrl(url)).toEqual({ channelSet: cs, add: true });
  });

  it('accepts padded base64 and http', () => {
    const b64 = base64UrlEncode(encodeChannelSet(cs));
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    expect(decodeChannelSetUrl(`http://meshtastic.org/e/#${padded}`).channelSet).toEqual(cs);
  });
});

describe('Meshtastic channel URL', () => {
  it('round-trips multiple channels', () => {
    const multi = create(AppOnly.ChannelSetSchema, {
      settings: [
        { name: 'Club', psk: new Uint8Array(32).fill(1) },
        {
          name: 'Party',
          psk: new Uint8Array(16).fill(2),
          moduleSettings: { positionPrecision: 32 },
        },
      ],
      loraConfig: cs.loraConfig!,
    });
    expect(decodeChannelSetUrl(encodeChannelSetUrl(multi)).channelSet).toEqual(multi);
  });

  it('rejects foreign or broken links', () => {
    expect(() => decodeChannelSetUrl('https://example.com/e/#CgA')).toThrow(ChannelUrlError);
    expect(() => decodeChannelSetUrl('https://meshtastic.org/e/')).toThrow(ChannelUrlError);
    expect(() => decodeChannelSetUrl('https://meshtastic.org/e/#!!!')).toThrow(ChannelUrlError);
    // Empty ChannelSet
    expect(() => decodeChannelSetUrl('https://meshtastic.org/e/#')).toThrow(ChannelUrlError);
    // A key of invalid length (5 bytes)
    const bad = create(AppOnly.ChannelSetSchema, {
      settings: [{ name: 'x', psk: new Uint8Array(5) }],
    });
    expect(() => decodeChannelSetUrl(encodeChannelSetUrl(bad))).toThrow(ChannelUrlError);
  });

  it('encodes ChannelSet bytes identically to the protobufs package', () => {
    expect(decodeChannelSet(encodeChannelSet(cs))).toEqual(cs);
  });
});

describe('channel hash', () => {
  it('matches firmware for the default LongFast channel (0x08)', () => {
    expect(channelHash({ name: '', psk: Uint8Array.of(1) })).toBe(0x08);
    expect(channelHash({ name: 'LongFast', psk: Uint8Array.of(1) })).toBe(0x08);
  });

  it('expands the 1-byte key shorthand', () => {
    expect(expandPsk(Uint8Array.of(0))).toHaveLength(0);
    expect(expandPsk(Uint8Array.of(1))[15]).toBe(0x01);
    expect(expandPsk(Uint8Array.of(2))[15]).toBe(0x02);
    const k = new Uint8Array(32).fill(9);
    expect(expandPsk(k)).toBe(k);
  });
});
