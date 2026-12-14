/**
 * Where a check-in is (docs/SPEC.md "Ways to hunt"): the placement a hunter picks, the property
 * and zone a zone-only message says, and the parts that go on the wire. Stands are optional: At a
 * spot and On the move work without a stand list.
 */
import { CheckInMode, type CheckIn, type LatLon } from '@huntclub/mesh';
import type { MemberCheckIn } from './memberCheckIn';

/** Where the hunter is. Stand and zone are club-only modes. */
export type Placement =
  | { mode: CheckInMode.Stand; standId: number; pin?: LatLon }
  | { mode: CheckInMode.Zone; zoneId: number; pin?: LatLon }
  | { mode: CheckInMode.Spot; pin: LatLon; name?: string }
  | { mode: CheckInMode.Moving; pin?: LatLon; zoneId?: number };

/**
 * Where a hunter is on the club's ground, by mesh id: what a zone-only CheckIn and ZonePresence
 * carry. Both absent: off every property.
 */
export interface ZoneWhere {
  propertyId?: number;
  zoneId?: number;
}

/** Two places are the same property and zone. */
export const sameZoneWhere = (a: ZoneWhere | undefined, b: ZoneWhere | undefined): boolean =>
  (a?.propertyId ?? 0) === (b?.propertyId ?? 0) && (a?.zoneId ?? 0) === (b?.zoneId ?? 0);

/** The property and zone fields of `where` that are set (ids are never 0). */
export const zoneWhereFields = (where: ZoneWhere | undefined): ZoneWhere => ({
  ...(where?.propertyId ? { propertyId: where.propertyId } : {}),
  ...(where?.zoneId ? { zoneId: where.zoneId } : {}),
});

/**
 * Where a placement is on the club's ground, worked out on the phone (`placeAt` of the stand,
 * the spot's pin or the freshest local fix). The app provides it; absent outside a club.
 * Undefined when the phone can't tell (on the move with no fix yet).
 */
export type ZoneOf = (placement: Placement) => ZoneWhere | undefined;

/**
 * Where a placement is, as a zone-only message says it (a CheckIn, a harvest share): what
 * `zoneOf` found, else the zone the placement names, if any.
 */
export function zoneWhereOf(placement: Placement, zoneOf: ZoneOf | undefined): ZoneWhere {
  return knownZoneWhere(placement, zoneOf) ?? {};
}

/**
 * `zoneWhereOf` when the phone knows: undefined, not off every property, when `zoneOf` can't
 * tell and the placement names no zone (on the move with no fix yet).
 */
export function knownZoneWhere(
  placement: Placement,
  zoneOf: ZoneOf | undefined,
): ZoneWhere | undefined {
  const found = zoneOf?.(placement);
  if (found) return zoneWhereFields(found);
  return 'zoneId' in placement && placement.zoneId ? { zoneId: placement.zoneId } : undefined;
}

/** Modes that need the club's stand or zone list. */
export const CLUB_ONLY_MODES: readonly CheckInMode[] = [CheckInMode.Stand, CheckInMode.Zone];

/**
 * Club places whose mesh id changed (old id to new id), by kind. A stand or zone made on a phone
 * offline proposes a derived id (@huntclub/shared meshIds.ts); the club API counts a new one out
 * when another place claimed it first.
 */
export interface MeshIdRenumbering {
  stands?: ReadonlyMap<number, number>;
  zones?: ReadonlyMap<number, number>;
}

/**
 * `p` under the renumbered ids `ids`, or undefined when it names no stand or zone that changed
 * (CheckInController.renumber).
 */
export function renumberedPlacement(p: Placement, ids: MeshIdRenumbering): Placement | undefined {
  const changed = (id: number | undefined, map: ReadonlyMap<number, number> | undefined) => {
    const next = id ? map?.get(id) : undefined;
    return next !== undefined && next !== id ? next : undefined;
  };
  const standId = 'standId' in p ? changed(p.standId, ids.stands) : undefined;
  const zoneId = 'zoneId' in p ? changed(p.zoneId, ids.zones) : undefined;
  if (standId === undefined && zoneId === undefined) return undefined;
  return {
    ...p,
    ...(standId === undefined ? {} : { standId }),
    ...(zoneId === undefined ? {} : { zoneId }),
  };
}

/**
 * What a placement lacks for its mode (a stand, a zone, a spot's location), or undefined when it
 * is whole. Checked at check-in, and on a check-in read back from the phone (safetyStore.ts).
 */
export function placementProblem(p: Placement): string | undefined {
  if (p.mode === CheckInMode.Stand && !p.standId) return 'Pick a stand';
  if (p.mode === CheckInMode.Zone && !p.zoneId) return 'Pick a zone';
  if (p.mode === CheckInMode.Spot && !p.pin) return 'A spot needs a location';
  return undefined;
}

/** The parts of a Placement that go on the wire (the spot name stays on the phone). */
/** The stand, zone and pin a placement (ours, or another member's check-in) says, as sent. */
export function wirePlacement(
  p: Placement | Pick<MemberCheckIn, 'standId' | 'zoneId' | 'pin'>,
): Pick<CheckIn, 'standId' | 'zoneId' | 'pin'> {
  const out: Pick<CheckIn, 'standId' | 'zoneId' | 'pin'> = {};
  if ('standId' in p && p.standId) out.standId = p.standId;
  if ('zoneId' in p && p.zoneId) out.zoneId = p.zoneId;
  if (p.pin) out.pin = p.pin;
  return out;
}
