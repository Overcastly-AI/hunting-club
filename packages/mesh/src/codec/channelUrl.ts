/**
 * Channel sharing:
 * - the stock Meshtastic channel URL, `https://meshtastic.org/e/#<base64url(ChannelSet)>`
 *   (`/e/?add=true#...` adds the channels as secondaries instead of replacing);
 * - our join link, which wraps the same ChannelSet (joinUrl.ts);
 * - a generator for a new free-party channel.
 *
 * Channel keys are secrets: never log a ChannelSet, URL or PSK.
 */
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import { CHANNEL_KEY_BYTES } from '@huntclub/shared';
import { AppOnly, Channel, Config } from '../protobufs';
import type { RandomSource } from '../random';
import { base64Encode, base64UrlDecode, base64UrlEncode } from '@huntclub/shared';
import { encodeUtf8 } from '../runtime';
import { ChannelUrlError } from './channelUrlError';
import { parseQuery } from './query';
import { DEFAULT_HOP_LIMIT } from './radio';

export type ChannelSet = AppOnly.ChannelSet;
export type ChannelSettings = Channel.ChannelSettings;
export type LoRaConfig = Config.Config_LoRaConfig;

export const MESHTASTIC_URL_PREFIX = 'https://meshtastic.org/e/';
/** Firmware: channel names must be under 12 bytes. */
export const MAX_CHANNEL_NAME_BYTES = 11;
/** A radio holds up to 8 channels (index 0 = PRIMARY, 1-7 = SECONDARY). */
export const MAX_CHANNELS = 8;
/** PSK lengths firmware accepts: none, 1-byte shorthand, AES-128, AES-256. */
export const VALID_PSK_LENGTHS: readonly number[] = [0, 1, 16, 32];
/** Why a channel key of any other length is refused (a join link or a radio plan). */
export const BAD_KEY_LENGTH = 'Channel key has an invalid length';
/** We always generate AES-256 keys (same length as club keys). */
export const PARTY_PSK_BYTES = CHANNEL_KEY_BYTES;
export const PARTY_CHANNEL_NAME = 'Party';
/** The club channel's name (shown only in Advanced settings / other Meshtastic apps). */
export const CLUB_CHANNEL_NAME = 'Club';
/** Name firmware uses for an unnamed channel on the LongFast preset (channel hash, frequency slot). */
export const DEFAULT_CHANNEL_NAME = 'LongFast';
/**
 * Our hunt channel shares full-precision positions while checked in (set at check-in by the
 * hunt radio profile, provisioning.ts). Channel sets and QR codes carry 0, so a radio that
 * scans one shares nothing until its hunter checks in.
 */
export const HUNT_POSITION_PRECISION = 32;

export function encodeChannelSet(cs: ChannelSet): Uint8Array {
  return toBinary(AppOnly.ChannelSetSchema, cs);
}

/**
 * True when two channel sets would put the same channels on a radio (keys, names, LoRa preset
 * and region): the same set read again, not a reset key or a new preset. Absent equals absent.
 */
export function sameChannelSet(a: ChannelSet | undefined, b: ChannelSet | undefined): boolean {
  if (!a || !b) return a === b;
  const x = encodeChannelSet(a);
  const y = encodeChannelSet(b);
  return x.length === y.length && x.every((byte, i) => byte === y[i]);
}

export function decodeChannelSet(bytes: Uint8Array): ChannelSet {
  return fromBinary(AppOnly.ChannelSetSchema, bytes);
}

export { ChannelUrlError };

/** A ChannelSet from its URL parameter (base64url), checked as firmware would take it. */
export function decodeChannelSetParam(b64: string): ChannelSet {
  let cs: ChannelSet;
  try {
    cs = decodeChannelSet(base64UrlDecode(b64));
  } catch {
    throw new ChannelUrlError('Channel data is not valid');
  }
  if (cs.settings.length === 0) throw new ChannelUrlError('Channel set has no channels');
  if (cs.settings.length > MAX_CHANNELS) {
    throw new ChannelUrlError(`Channel set has more than ${MAX_CHANNELS} channels`);
  }
  for (const s of cs.settings) {
    if (!VALID_PSK_LENGTHS.includes(s.psk.length)) throw new ChannelUrlError(BAD_KEY_LENGTH);
  }
  return cs;
}

/** `https://meshtastic.org/e/#...`, base64url without padding (same as the official apps). */
export function encodeChannelSetUrl(cs: ChannelSet, opts: { add?: boolean } = {}): string {
  return `${MESHTASTIC_URL_PREFIX}${opts.add ? '?add=true' : ''}#${base64UrlEncode(encodeChannelSet(cs))}`;
}

/** Parses a Meshtastic channel URL. Accepts padded or unpadded base64/base64url. */
export function decodeChannelSetUrl(url: string): { channelSet: ChannelSet; add: boolean } {
  const trimmed = url.trim();
  const hash = trimmed.indexOf('#');
  if (hash < 0) throw new ChannelUrlError('Not a Meshtastic channel link');
  const base = trimmed.slice(0, hash).replace(/^http:\/\//i, 'https://');
  if (!base.toLowerCase().startsWith(MESHTASTIC_URL_PREFIX)) {
    throw new ChannelUrlError('Not a Meshtastic channel link');
  }
  const query = base.slice(MESHTASTIC_URL_PREFIX.length).replace(/^\?/, '');
  const add = parseQuery(query).get('add') === 'true';
  return { channelSet: decodeChannelSetParam(trimmed.slice(hash + 1)), add };
}

export interface PartyChannelOptions {
  random: RandomSource;
  /** Shown only in Advanced settings / other Meshtastic apps. Under 12 bytes. */
  name?: string;
  region?: Config.Config_LoRaConfig_RegionCode;
  modemPreset?: Config.Config_LoRaConfig_ModemPreset;
}

/**
 * A new free-party primary channel: random 256-bit key, US region, LongFast,
 * hop limit 3 and full-precision positions on this channel.
 */
export function generatePartyChannelSet(opts: PartyChannelOptions): ChannelSet {
  const psk = opts.random(PARTY_PSK_BYTES);
  if (psk.length !== PARTY_PSK_BYTES)
    throw new Error('Random source returned the wrong number of bytes');
  return channelSetWithKey(psk, opts);
}

/**
 * The hunt channel settings (as generatePartyChannelSet) around an existing 256-bit key,
 * e.g. the club key from the club secret.
 */
export function channelSetWithKey(
  psk: Uint8Array,
  opts: Omit<PartyChannelOptions, 'random'> = {},
): ChannelSet {
  const name = opts.name ?? PARTY_CHANNEL_NAME;
  assertHuntChannel({ name, psk });
  return create(AppOnly.ChannelSetSchema, {
    settings: [{ psk, name }],
    loraConfig: defaultLoRaConfig(opts.region, opts.modemPreset),
  });
}

/**
 * Throws unless `settings` is a channel we put on a radio: a name firmware takes (under 12
 * bytes) and a private AES-256 key. Never the public default key (the 1-byte shorthand) or no
 * key at all, so a join link can never put a party or club on an open channel. Stock channel
 * links (Advanced settings) are read with every length firmware accepts instead.
 */
export function assertHuntChannel(settings: Pick<ChannelSettings, 'name' | 'psk'>): void {
  if (encodeUtf8(settings.name).length > MAX_CHANNEL_NAME_BYTES) {
    throw new ChannelUrlError(`Channel name must be at most ${MAX_CHANNEL_NAME_BYTES} bytes`);
  }
  if (settings.psk.length !== PARTY_PSK_BYTES) throw new ChannelUrlError(BAD_KEY_LENGTH);
}

/**
 * The club's hunt channels from its radio key (the club secret's `channelKey`, base64 as the
 * club API returns it). The one builder for the web admin's Club QR code and a club admin's
 * phone, so both put exactly the same channels on a radio. Never log the key or the result.
 */
export function clubChannelSet(channelKey: string): ChannelSet {
  return channelSetWithKey(base64UrlDecode(channelKey), { name: CLUB_CHANNEL_NAME });
}

/**
 * A new club radio key for Reset club key: 256 random bits, base64 as the club API takes it
 * (`ClubSecretPutRequest`). The admin's app or browser makes it, as the club's first key was.
 * Never log it.
 */
export function newClubChannelKey(random: RandomSource): string {
  const key = random(CHANNEL_KEY_BYTES);
  if (key.length !== CHANNEL_KEY_BYTES)
    throw new Error('Random source returned the wrong number of bytes');
  return base64Encode(key);
}

export function defaultLoRaConfig(
  region: Config.Config_LoRaConfig_RegionCode = Config.Config_LoRaConfig_RegionCode.US,
  modemPreset: Config.Config_LoRaConfig_ModemPreset = Config.Config_LoRaConfig_ModemPreset
    .LONG_FAST,
): LoRaConfig {
  return create(Config.Config_LoRaConfigSchema, {
    usePreset: true,
    modemPreset,
    region,
    hopLimit: DEFAULT_HOP_LIMIT,
    txEnabled: true,
    txPower: 0,
    channelNum: 0,
  });
}

/**
 * The 1-byte channel hash in the packet header: xor of the name bytes xor
 * xor of the expanded key bytes. An empty name means the preset name.
 */
export function channelHash(
  settings: Pick<ChannelSettings, 'name' | 'psk'>,
  presetName = DEFAULT_CHANNEL_NAME,
): number {
  const name = settings.name || presetName;
  let h = 0;
  for (const b of encodeUtf8(name)) h ^= b;
  for (const b of expandPsk(settings.psk)) h ^= b;
  return h & 0xff;
}

const DEFAULT_PSK = Uint8Array.from([
  0xd4, 0xf1, 0xbb, 0x3a, 0x20, 0x29, 0x07, 0x59, 0xf0, 0xbc, 0xff, 0xab, 0xcf, 0x4e, 0x69, 0x01,
]);

/** Expands the 1-byte PSK shorthand the way firmware does. */
export function expandPsk(psk: Uint8Array): Uint8Array {
  if (psk.length !== 1) return psk;
  const n = psk[0]!;
  if (n === 0) return new Uint8Array(0);
  const out = DEFAULT_PSK.slice();
  out[15] = (out[15]! + n - 1) & 0xff;
  return out;
}
