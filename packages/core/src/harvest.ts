/**
 * Sharing a harvest (docs/SPEC.md "Free vs Club": private by default,
 * optional share with the party or club). The phone keeps the full record;
 * this sends a compact HarvestShare app message that fits the spec's
 * 80-byte budget by shortening the note, never the species.
 *
 * Location privacy (docs/SPEC.md "Location privacy"): under the club's Zone only policy a share
 * sends the zone (or nothing past "on the property") by default, never the pin or the stand,
 * unless Show my exact location is on or the hunter taps Add exact spot for that one share
 * (`harvestShare` in @huntclub/shared). Under Exact nothing changes.
 */
import {
  AppMessageType,
  CheckInMode,
  HARVEST_SEX_CODES,
  LOCATION_SHARE_CODES,
  encodeAppMessage,
  isEncodable,
  isWithinBudget,
  randomUint32,
  type HarvestSexKey,
  type HarvestShare,
  type LatLon,
  type SendHandle,
} from '@huntclub/mesh';
import { graphemes, harvestShare, policyInForce, type LocationPolicy } from '@huntclub/shared';
import type { CheckInController } from './checkIn';
import {
  knownZoneWhere,
  zoneWhereFields,
  zoneWhereOf,
  type Placement,
  type ZoneOf,
  type ZoneWhere,
} from './placement';
import {
  RADIO_NOT_CONNECTED,
  resolveContext,
  unixSeconds,
  type CoreContext,
  type ResolvedContext,
} from './context';
import { LocationPrivacy } from './privacy';

/** Where a harvest was taken, from the check-in open when it was logged (none: not checked in). */
export type HarvestPlace = Partial<Pick<Placement, 'mode'>> & {
  standId?: number;
  zoneId?: number;
  pin?: LatLon;
};

/** What gets shared: species, sex, where (from the check-in) and an optional note. */
export interface HarvestToShare {
  species: string;
  sex: HarvestSexKey;
  note?: string;
  placement?: HarvestPlace;
  /**
   * Where the harvest was on the club's ground when it was logged (`HarvestSharer.whereToKeep`):
   * what a zone-only share sends, however much later it is shared. Absent when it was logged
   * with no place, on the move with no fix, or before the phone kept it.
   */
  where?: ZoneWhere;
  /**
   * The HarvestShare message id an earlier try of this share went out under: a retry sends the
   * same id, so a phone that already has it shows it once (chat de-duplicates on sender and id).
   */
  messageId?: number;
}

/** A share on its way: the send, and the HarvestShare message id it went under (kept for a retry). */
export type HarvestShareHandle = SendHandle & { messageId: number };

/** A harvest's place as a check-in placement, when it has what its mode needs. */
function asPlacement(p: HarvestPlace): Placement | undefined {
  const pin = p.pin ? { pin: p.pin } : {};
  switch (p.mode) {
    case CheckInMode.Stand:
      return p.standId ? { mode: p.mode, standId: p.standId, ...pin } : undefined;
    case CheckInMode.Zone:
      return p.zoneId ? { mode: p.mode, zoneId: p.zoneId, ...pin } : undefined;
    case CheckInMode.Spot:
      return p.pin ? { mode: p.mode, pin: p.pin } : undefined;
    case CheckInMode.Moving:
      return { mode: p.mode, ...pin, ...(p.zoneId ? { zoneId: p.zoneId } : {}) };
    case undefined:
      return undefined;
  }
}

/**
 * Builds the message, trimming the note (by characters as a person sees them) until it fits the
 * budget. With `zone` (a zone-only share) it carries the mode, property and zone and
 * `share = zone`: never a pin or a stand.
 */
export function harvestShareMessage(
  harvest: HarvestToShare,
  base: Pick<HarvestShare, 'id' | 'sender' | 'time'>,
  zone?: ZoneWhere,
): HarvestShare {
  const p = harvest.placement ?? {};
  const message: HarvestShare = {
    type: AppMessageType.HarvestShare,
    ...base,
    species: harvest.species.trim(),
    sex: HARVEST_SEX_CODES[harvest.sex],
    ...(p.mode !== undefined ? { mode: p.mode } : {}),
    ...(zone
      ? { ...zoneWhereFields(zone), share: LOCATION_SHARE_CODES.zone }
      : {
          ...(p.standId ? { standId: p.standId } : {}),
          ...(p.zoneId ? { zoneId: p.zoneId } : {}),
          ...(p.pin ? { pin: p.pin } : {}),
        }),
  };
  // Shortened by whole characters as a person sees them: never half an emoji or a bare accent.
  let note = graphemes(harvest.note?.trim() ?? '');
  while (note.length > 0) {
    const candidate = { ...message, note: note.join('') };
    // Over the 200-byte cap the encoder throws: such a note is shortened too, never a failed share.
    if (
      isEncodable(candidate) &&
      isWithinBudget(AppMessageType.HarvestShare, encodeAppMessage(candidate))
    )
      return candidate;
    note = note.slice(0, -1);
  }
  return message;
}

export interface HarvestSharerOptions {
  /** The club's policy and Show my exact location. Default: exact (a free party). */
  privacy?: LocationPrivacy;
  /** Our check-in: a share follows the policy it is under (narrowed at once, widened next time). */
  checkIns?: Pick<CheckInController, 'current'>;
  /** Where a place is on the club's ground (the same rule as a zone-only check-in). */
  zoneOf?: ZoneOf;
}

export interface HarvestShareChoice {
  /** Under Zone only, the hunter tapped Add exact spot for this one share. */
  addExactSpot?: boolean;
}

/** Sends HarvestShare messages for this phone. */
export class HarvestSharer {
  private readonly ctx: ResolvedContext;
  private readonly privacy: LocationPrivacy;
  private readonly checkIns: HarvestSharerOptions['checkIns'];
  private readonly zoneOf: ZoneOf | undefined;

  constructor(ctx: CoreContext, opts: HarvestSharerOptions = {}) {
    this.ctx = resolveContext(ctx);
    this.privacy = opts.privacy ?? new LocationPrivacy();
    this.checkIns = opts.checkIns;
    this.zoneOf = opts.zoneOf;
  }

  /** What a share sends now: the spot (exact), or under Zone only the zone. */
  sharing(choice: HarvestShareChoice = {}): LocationPolicy {
    const latest = this.privacy.policy;
    const policy = policyInForce(this.checkIns?.current?.policy ?? latest, latest);
    return harvestShare(policy, this.privacy.showExact, choice.addExactSpot ?? false);
  }

  /**
   * Where a harvest is on the club's ground, as a zone-only share says it; undefined when it has
   * no place (logged while not checked in). The kept `where` when it has one.
   */
  whereOf(harvest: HarvestToShare): ZoneWhere | undefined {
    if (harvest.where) return zoneWhereFields(harvest.where);
    // Nothing kept, so worked out now: a harvest logged before the phone kept it (app migration
    // 28), one logged on the move before the phone had a fix (it didn't know where), or one being
    // logged now. For one logged on the move that is the zone the phone is in now.
    const placement = harvest.placement && asPlacement(harvest.placement);
    return placement && zoneWhereOf(placement, this.zoneOf);
  }

  /**
   * What the app keeps as `where` when a harvest is logged (a stand's or pin's place, or the
   * phone's fix on the move), so a share made later sends where it was taken, never where the
   * phone is now. Undefined when it has no place or the phone can't tell (on the move with no
   * fix): nothing is kept, rather than a wrong "off every property" for good.
   */
  whereToKeep(harvest: HarvestToShare): ZoneWhere | undefined {
    const placement = harvest.placement && asPlacement(harvest.placement);
    return placement && knownZoneWhere(placement, this.zoneOf);
  }

  /**
   * Shares on the given channel (party or club), under the harvest's earlier message id if it has
   * one, else a new one. Throws if the radio isn't connected.
   */
  share(
    harvest: HarvestToShare,
    channel?: number,
    choice: HarvestShareChoice = {},
  ): HarvestShareHandle {
    const { client, random, now } = this.ctx;
    if (!client.myNodeNum) throw new Error(RADIO_NOT_CONNECTED);
    const zoneOnly = this.sharing(choice) === 'zone';
    const zone = zoneOnly ? this.whereOf(harvest) : undefined;
    const messageId = harvest.messageId ?? randomUint32(random);
    const message = harvestShareMessage(
      // Zone only, a harvest with no place to put in a zone sends no place at all.
      zoneOnly && !zone ? { ...harvest, placement: {} } : harvest,
      { id: messageId, sender: client.myNodeNum, time: unixSeconds(now()) },
      zone,
    );
    const handle = client.sendAppMessage(message, channel === undefined ? {} : { channel });
    return { ...handle, messageId };
  }
}
