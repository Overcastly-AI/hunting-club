/**
 * What a Hunt Club join link may carry: the one rule for decodeJoinUrl and encodeJoinUrl (and the
 * hunt channel check every builder of our channels uses, assertHuntChannel). A link is read off a
 * QR code anyone can print, and joining copies its channels and LoRa settings to the radio, so
 * only what our own builders make gets through: one private AES-256 channel on a known preset,
 * the channel's own frequency slot (or, for a party started inside a club, the club's slot:
 * frequencySlot.ts), and short ids. Anything else is not a Hunt Club code.
 *
 * Channel keys are secrets: never log a link, a ChannelSet or a parse result.
 */
import { CHANNEL_KEY_BYTES, LocationPolicySchema } from '@huntclub/shared';
import { z } from 'zod';
import { MAX_FREQUENCY_SLOT } from '../frequencySlot';
import { Config } from '../protobufs';
import { encodeUtf8 } from '../runtime';
import { ChannelUrlError } from './channelUrlError';

/** Firmware: channel names must be under 12 bytes. */
export const MAX_CHANNEL_NAME_BYTES = 11;
/** Why a channel key of any other length is refused (a join link or a radio plan). */
export const BAD_KEY_LENGTH = 'Channel key has an invalid length';
/**
 * Channels in a join link: our builders (channelSetWithKey, for a party and a club) make one, the
 * group's primary. A club's party goes on as a secondary by the app, never by a code.
 */
export const JOIN_LINK_CHANNELS = 1;
const FREQUENCY_SLOT_NOT_VALID = 'Join link has a frequency slot no radio has';
/** Longest party or club id in a join link (a club id is a 36-character UUID). */
export const JOIN_ID_MAX = 64;
/** Longest invite token in a join link (the club API's are 64 hex characters). */
export const JOIN_INVITE_MAX = 128;

const ModemPreset = Config.Config_LoRaConfig_ModemPreset;
/** The modem presets this build knows (a numeric enum: its values include the names). */
const KNOWN_PRESETS: ReadonlySet<unknown> = new Set(
  Object.values(ModemPreset).filter((value) => typeof value === 'number'),
);

/** A hunt channel: a name firmware takes and a private AES-256 key (never the public default). */
const huntChannelSchema = z.object({
  name: z.string().refine((name) => encodeUtf8(name).length <= MAX_CHANNEL_NAME_BYTES, {
    message: `Channel name must be at most ${MAX_CHANNEL_NAME_BYTES} bytes`,
  }),
  psk: z.instanceof(Uint8Array).refine((psk) => psk.length === CHANNEL_KEY_BYTES, {
    message: BAD_KEY_LENGTH,
  }),
});

/**
 * The LoRa settings a link may put on a radio: a known preset, at the channel's own frequency
 * slot (0) or a pinned one a radio can have. A custom modem or a fixed frequency would move the
 * radio off every other hunter's.
 */
const joinLoraSchema = z.object(
  {
    usePreset: z.literal(true, { message: 'Join link must use a modem preset' }),
    modemPreset: z.custom<number>((preset) => KNOWN_PRESETS.has(preset), {
      message: 'Join link has an unknown modem preset',
    }),
    overrideFrequency: z.literal(0, { message: 'Join link must not set a frequency' }),
    channelNum: z
      .number()
      .int({ message: FREQUENCY_SLOT_NOT_VALID })
      .min(0, { message: FREQUENCY_SLOT_NOT_VALID })
      .max(MAX_FREQUENCY_SLOT, { message: FREQUENCY_SLOT_NOT_VALID }),
  },
  { message: 'Join link has no radio settings' },
);

const joinChannelSetSchema = z.object({
  settings: z
    .array(huntChannelSchema)
    .length(JOIN_LINK_CHANNELS, { message: 'Join link has the wrong number of channels' }),
  loraConfig: joinLoraSchema,
});

/** A party or club id: URL-safe letters only (base64url, a UUID), bounded. */
const joinIdSchema = (max: number) =>
  z
    .string()
    .regex(new RegExp(`^[A-Za-z0-9_-]{1,${max}}$`), { message: 'Join link id is not valid' });

/** What a Hunt Club join QR code carries besides the channels. */
const joinTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('party'), partyId: joinIdSchema(JOIN_ID_MAX) }),
  z.object({
    kind: z.literal('club'),
    clubId: joinIdSchema(JOIN_ID_MAX),
    inviteToken: joinIdSchema(JOIN_INVITE_MAX),
    /** Shown on the invite page ("Join Oak Ridge"). Optional: older links have none. */
    clubName: z.string().optional(),
    /**
     * The club's location policy when the code was made. Optional: older links have none.
     * Zone only puts the channel set under `zcs`, which older builds cannot join with.
     */
    policy: LocationPolicySchema.optional(),
  }),
]);

export type JoinTarget = z.infer<typeof joinTargetSchema>;

/**
 * Only a party pins a slot: a party started inside a club carries the club's, so a friend's radio
 * outside the club hunts on the club's frequency (PartyService.qrLink). A club's code never does.
 */
const joinLinkSchema = z
  .object({ channelSet: joinChannelSetSchema, target: joinTargetSchema })
  .refine((link) => link.target.kind === 'party' || link.channelSet.loraConfig.channelNum === 0, {
    message: 'Club code must not set a frequency slot',
  });

/** Throws ChannelUrlError with the first rule broken. Never puts a value in the message. */
function check(schema: z.ZodType, value: unknown): void {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ChannelUrlError(result.error.issues[0]?.message ?? 'Join link is not valid');
  }
}

/** Throws unless `settings` is a hunt channel (a name firmware takes, a private AES-256 key). */
export const assertHuntChannel = (settings: unknown): void => check(huntChannelSchema, settings);

/** Throws ChannelUrlError unless the link is one our own builders make (see the file comment). */
export const assertJoinLink = (link: unknown): void => check(joinLinkSchema, link);
