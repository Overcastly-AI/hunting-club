/**
 * Putting the hunt radio profile (mesh provisioning.ts) on our radio: the one implementation,
 * used by PartyService and by the app's club layer. The club's or party's channels, its preset,
 * role CLIENT, the position settings and whether positions are shared now (checked in). Writes
 * only what differs (nothing for a radio that matches), waits for the radio to reboot and come
 * back, reads the result back and tries once more if it did not take.
 * The channel set holds the channel key: never log it.
 */
import {
  MAX_CHANNELS,
  Protobufs,
  RadioProfileError,
  frequencySlot,
  planFromChannelSet,
  type ChannelSet,
  type ChannelSettings,
  type MeshClient,
  type ProvisioningPlan,
  type ProvisioningWrite,
} from '@huntclub/mesh';

export type ChannelApplyErrorCode =
  | 'radio-not-connected'
  | 'radio-rejected'
  /** The radio has no LoRa region: the hunter sets it (the app never guesses one). */
  | 'region-unset';

export class ChannelApplyError extends Error {
  constructor(
    readonly code: ChannelApplyErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ChannelApplyError';
  }
}

export interface ApplyOptions {
  /**
   * With `under`, that set's primary channel stays first (index 0, e.g. the club's) and the
   * channel set's channels follow it as secondaries (e.g. a party inside the club); the group's
   * radio settings come from `under`.
   */
  under?: ChannelSet;
  /**
   * Checked in: the hunt channel shares positions (spec: only while checked in). A function is
   * asked again for every write and check, so a retry puts on what is wanted then.
   */
  sharingLocation?: boolean | (() => boolean);
}

/** The radio is not linked (or the client closed): the hunter connects it again. */
const notConnected = () => new ChannelApplyError('radio-not-connected', 'Connect your radio first');

/** Tries a profile this many times before giving up (the second after the radio came back). */
const ATTEMPTS = 2;

/**
 * Brings our radio to the hunt profile for `channelSet` (null: keep the channels it has, as a
 * Solo radio with no party does, and apply the rest of the profile).
 */
export async function applyChannelSet(
  client: MeshClient,
  channelSet: ChannelSet | null,
  opts: ApplyOptions = {},
): Promise<void> {
  if (!client.isReady) throw notConnected();
  // Built again for every write and check: what is wanted then (desired state), never a plan
  // from before the hunter checked out or said they're OK.
  const plan = () => planFor(client, channelSet, opts);
  if (!plan()) return;
  for (let attempt = 1; ; attempt++) {
    let failed: string | undefined;
    try {
      const result = await client.provision(plan);
      failed = result.failed?.status;
    } catch (error) {
      if (error instanceof RadioProfileError && error.code === 'region-unset') {
        throw new ChannelApplyError('region-unset', 'Set the radio region first');
      }
      throw error;
    }
    // The client closed (the hunter disconnected): nothing more can be written, so no retry.
    if (failed === 'cancelled') throw notConnected();
    if (client.isReady && radioProfileWrite(client, channelSet, opts) === 'none') return;
    if (attempt >= ATTEMPTS) {
      throw new ChannelApplyError(
        'radio-rejected',
        `The radio did not take the settings (${failed ?? 'not applied'})`,
      );
    }
    await client.settled();
  }
}

/**
 * What putting the profile for `channelSet` on our radio would write now: nothing, a lone
 * set_channel for position sharing (no reboot), or a settings transaction (a reboot; also for a
 * profile that can't be built).
 */
export function radioProfileWrite(
  client: MeshClient,
  channelSet: ChannelSet | null,
  opts: ApplyOptions = {},
): ProvisioningWrite {
  try {
    const plan = planFor(client, channelSet, opts);
    return plan ? client.planWrite(plan) : 'none';
  } catch {
    return 'reboot';
  }
}

/** True when our radio already carries the profile for `channelSet` (nothing to write). */
export function radioMatchesChannelSet(
  client: MeshClient,
  channelSet: ChannelSet | null,
  opts: ApplyOptions = {},
): boolean {
  return radioProfileWrite(client, channelSet, opts) === 'none';
}

function planFor(
  client: MeshClient,
  channelSet: ChannelSet | null,
  opts: ApplyOptions,
): ProvisioningPlan | undefined {
  const { sharingLocation = false } = opts;
  const sharing = {
    sharingLocation: typeof sharingLocation === 'function' ? sharingLocation() : sharingLocation,
  };
  if (!channelSet) {
    const channels = radioChannels(client);
    return channels.length ? { channels, ...sharing } : undefined;
  }
  if (opts.under) {
    return {
      ...planFromChannelSet(opts.under),
      channels: [...opts.under.settings.slice(0, 1), ...channelSet.settings],
      ...sharing,
    };
  }
  return { ...planFromChannelSet(channelSet), ...sharing };
}

/** The radio's own channels in slot order (primary first), for a profile that keeps them. */
function radioChannels(client: MeshClient): ChannelSettings[] {
  const out: ChannelSettings[] = [];
  for (let i = 0; i < MAX_CHANNELS; i++) {
    const c = client.channels.get(i);
    if (!c?.settings || c.role === Protobufs.Channel.Channel_Role.DISABLED) break;
    out.push(c.settings);
  }
  return out;
}

/**
 * True when our radio's channel `index` (default: the primary) already has this set's
 * key. Only for telling which channels a radio holds (a hidden club's, a saved party's); whether
 * the radio is set up is radioMatchesChannelSet.
 */
export function radioHasChannelSet(client: MeshClient, channelSet: ChannelSet, index = 0): boolean {
  const want = channelSet.settings[0]?.psk;
  const have = client.channels.get(index)?.settings?.psk;
  return !!want && !!have && want.length === have.length && want.every((b, i) => b === have[i]);
}

/**
 * The frequency slot our radio hunts on with `channelSet` as its group (its pinned slot, else the
 * one its primary channel's name picks), in the radio's own region (the set's when the radio has
 * none yet), as the radio's firmware works it out. Null: not known (mesh frequencySlot).
 */
export function radioSlotFor(client: MeshClient, channelSet: ChannelSet): number | null {
  const group = channelSet.loraConfig;
  if (!group) return null;
  const region = client.config.lora?.region || group.region;
  const name = channelSet.settings[0]?.name ?? '';
  return frequencySlot({ ...group, region }, name, client.firmwareVersion);
}
