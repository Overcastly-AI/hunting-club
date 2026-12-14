/**
 * Zone only and app levels: who may be admitted to a club under Zone only (an app that knows the
 * policy), and the app level a membership keeps.
 */
import {
  appBehindForZoneOnly,
  ClubSchema,
  clubLocationPolicy,
  ZONE_ONLY_ADD_BY_INVITE,
  ZONE_ONLY_UPDATE_TO_JOIN,
} from '@huntclub/shared';
import { type Ctx, get } from '../db';
import { ClubDataError } from '../errors';
import { keys } from '../items';
import { fromItem } from './common';

/**
 * How each way in is refused under Zone only to someone whose app has not said it knows the
 * policy: a joining app is told to update; an admin restoring someone (or the service adding
 * them), to invite them.
 */
const ZONE_ONLY_REFUSAL = {
  join: () => new ClubDataError('app_update_required', ZONE_ONLY_UPDATE_TO_JOIN),
  add: () => new ClubDataError('conflict', ZONE_ONLY_ADD_BY_INVITE),
};

type WayIn = keyof typeof ZONE_ONLY_REFUSAL;

async function underZoneOnly(ctx: Ctx, clubId: string): Promise<boolean> {
  const item = await get(ctx, keys.club(clubId));
  return item !== undefined && clubLocationPolicy(fromItem(ClubSchema, item)) === 'zone';
}

/**
 * Before admitting someone (a join, an admin's add, an expired guest pass restored) with this
 * app level: refused while the club is under Zone only if their app is behind. Returns whether
 * it is behind: the roster write must then carry seatChange's `admitsBehind` guard, and a failed
 * one goes to `zoneOnlyAfterFailure`.
 */
export async function zoneOnlyAdmits(
  ctx: Ctx,
  clubId: string,
  appLevel: number | undefined,
  way: WayIn,
): Promise<boolean> {
  if (!appBehindForZoneOnly(appLevel)) return false;
  if (await underZoneOnly(ctx, clubId)) throw ZONE_ONLY_REFUSAL[way]();
  return true;
}

/** A behind admission's roster write failed: the club may have turned to Zone only meanwhile. */
export async function zoneOnlyAfterFailure(
  ctx: Ctx,
  clubId: string,
  behind: boolean,
  way: WayIn,
): Promise<void> {
  if (behind && (await underZoneOnly(ctx, clubId))) throw ZONE_ONLY_REFUSAL[way]();
}

/** The higher of two reported app levels (levels only go up); undefined when neither is. */
export function raisedAppLevel(
  saved: number | undefined,
  reported: number | undefined,
): { appLevel?: number } {
  if (saved === undefined && reported === undefined) return {};
  return { appLevel: Math.max(saved ?? 0, reported ?? 0) };
}
