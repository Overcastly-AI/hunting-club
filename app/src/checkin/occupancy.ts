import type { MemberCheckIn } from '@huntclub/core';
import { CheckInMode } from '@huntclub/mesh';

import {
  standTaken,
  zoneHere,
  type CheckInDraft,
  type ClubStand,
  type ClubZone,
} from './placement';

/** An open check-in as the occupancy rules read it (core MemberCheckIn fits). */
export type HeardCheckIn = Pick<MemberCheckIn, 'node' | 'standId' | 'share' | 'zoneId'>;

/** Who is in each club stand now: the node of anyone's open check-in there, by stand mesh id. */
function occupants(checkIns: readonly HeardCheckIn[]) {
  const byStand = new Map<number, number>();
  for (const c of checkIns) if (c.standId !== undefined) byStand.set(c.standId, c.node);
  return byStand;
}

/** Entries grouped by the zone they are in (none: in no zone), in the order given. */
export function byZone<E extends { zoneId?: number | undefined }>(
  entries: readonly E[],
): Map<number, E[]> {
  const zones = new Map<number, E[]>();
  for (const e of entries)
    if (e.zoneId !== undefined) zones.set(e.zoneId, [...(zones.get(e.zoneId) ?? []), e]);
  return zones;
}

/**
 * The occupied zones (Location privacy, owner rule 2026-12-08): by zone mesh id, the hunters
 * sharing zone only in it, by node. Under Zone only a CheckIn names no stand, so the zone is the
 * unit of occupancy: the one rule for stands taken by zone (withOccupancy) and Check In's refusal
 * (takenZone). `me` (our own node) never takes a zone from us. Under Exact nobody shares zone
 * only, so nothing is occupied by zone.
 */
export function occupiedZones(
  checkIns: readonly HeardCheckIn[],
  me?: number,
): Map<number, number[]> {
  const zoneOnly = checkIns.filter((c) => c.share === 'zone' && c.node !== me);
  return new Map([...byZone(zoneOnly)].map(([zone, inside]) => [zone, inside.map((c) => c.node)]));
}

/**
 * The club's stands with who is in each (`occupiedBy`), from the open check-ins heard over the
 * mesh: the one occupancy rule for Check In's stand list, the Map tab's nearest stand and the open
 * stands (openClubStands). A stand the club's list already gives someone keeps that name. Hunters
 * at a spot, in a zone or on the move take no stand. Under Zone only, with the club's `zones`, a
 * stand inside an occupied zone is taken too (`inOccupiedZone`, no name).
 */
export function withOccupancy(
  stands: readonly ClubStand[],
  checkIns: readonly HeardCheckIn[],
  nameOf: (node: number) => string,
  zones: readonly ClubZone[] = [],
  me?: number,
): ClubStand[] {
  const byStand = occupants(checkIns);
  const occupied = occupiedZones(checkIns, me);
  return stands.map((stand) => {
    const node = byStand.get(stand.meshId);
    if (!stand.occupiedBy && node !== undefined) return { ...stand, occupiedBy: nameOf(node) };
    if (stand.occupiedBy || occupied.size === 0) return stand;
    const zoneId = zoneHere(zones, stand.position);
    return zoneId !== undefined && occupied.has(zoneId)
      ? { ...stand, inOccupiedZone: true }
      : stand;
  });
}

/**
 * Club stands nobody is in, by name: the one rule for the Map tab and the clubhouse board. A stand
 * is taken when the club's list says someone is in it, anyone's open check-in heard over the mesh
 * (ours included) is for it, or (Zone only) it is in an occupied zone (withOccupancy's rule).
 */
export function openClubStands(
  stands: readonly ClubStand[],
  checkIns: readonly HeardCheckIn[],
  zones: readonly ClubZone[] = [],
  me?: number,
): ClubStand[] {
  return withOccupancy(stands, checkIns, String, zones, me)
    .filter((stand) => !standTaken(stand))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** An occupied zone a check-in would go into, and who is in it (names and nodes). */
export type TakenZone = { zoneId: number; name: string; hunters: { node: number; name: string }[] };

/**
 * Where Check In would put us, as a zone (Zone only refuses an occupied one, as a taken stand
 * is refused): the stand picked's zone, the zone picked, or a spot's (or, with nothing picked
 * yet, our fix's) zone. On the move takes no zone. Undefined when it is in no occupied zone.
 */
export function takenZone(
  draft: CheckInDraft,
  club: { stands: readonly ClubStand[]; zones: readonly ClubZone[] },
  checkIns: readonly HeardCheckIn[],
  nameOf: (node: number) => string,
  me?: number,
): TakenZone | undefined {
  if (draft.mode === CheckInMode.Moving) return undefined;
  const stand = club.stands.find((s) => s.meshId === draft.standId);
  const zoneId =
    draft.mode === CheckInMode.Stand && stand
      ? zoneHere(club.zones, stand.position)
      : draft.mode === CheckInMode.Zone && draft.zoneId !== undefined
        ? draft.zoneId
        : zoneHere(club.zones, draft.pin);
  const nodes = zoneId !== undefined ? occupiedZones(checkIns, me).get(zoneId) : undefined;
  const zone = club.zones.find((z) => z.meshId === zoneId);
  if (!nodes || !zone) return undefined;
  return {
    zoneId: zone.meshId,
    name: zone.name,
    hunters: nodes.map((node) => ({ node, name: nameOf(node) })),
  };
}
