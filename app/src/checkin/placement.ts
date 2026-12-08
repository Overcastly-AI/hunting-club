import type { MemberCheckIn, Placement, ZoneWhere } from '@huntclub/core';
import { CheckInMode, type LatLon } from '@huntclub/mesh';
import { placeAt, zoneHome, type Polygon, type StandType } from '@huntclub/shared';

import { distanceMeters } from '../map/geo';
import type { PlaceNames } from '../map/place';
import type { OpenStandOnMap } from '../map/types';

/** What the hunter has picked so far on the Check In screen. */
export type CheckInDraft = {
  mode: CheckInMode;
  /** Our location, if known. Needed for a spot; shared with others in the other modes when known. */
  pin?: LatLon;
  spotName?: string;
  standId?: number;
  zoneId?: number;
};

export type DraftResult = { ok: true; placement: Placement } | { ok: false; missing: string };

/**
 * Turns the draft into core's Placement, or says what is still missing.
 * Core re-checks the rules when it sends; this only decides whether the slide is ready.
 */
export function placementFrom(draft: CheckInDraft): DraftResult {
  const pin = draft.pin ? { pin: draft.pin } : {};
  switch (draft.mode) {
    case CheckInMode.Spot: {
      if (!draft.pin) return { ok: false, missing: 'Waiting for your location' };
      const name = draft.spotName?.trim();
      return {
        ok: true,
        placement: { mode: CheckInMode.Spot, pin: draft.pin, ...(name ? { name } : {}) },
      };
    }
    case CheckInMode.Moving:
      return { ok: true, placement: { mode: CheckInMode.Moving, ...pin } };
    case CheckInMode.Stand:
      return draft.standId
        ? { ok: true, placement: { mode: CheckInMode.Stand, standId: draft.standId, ...pin } }
        : { ok: false, missing: 'Pick a stand' };
    case CheckInMode.Zone:
      return draft.zoneId
        ? { ok: true, placement: { mode: CheckInMode.Zone, zoneId: draft.zoneId, ...pin } }
        : { ok: false, missing: 'Pick a zone' };
  }
}

/**
 * The draft that matches an open check-in, so Check In opens on where you are now: the same mode,
 * stand, zone or spot name (a spot's pin is found again when Right here is tapped).
 */
export function draftOf(placement: Placement): CheckInDraft {
  switch (placement.mode) {
    case CheckInMode.Stand:
      return { mode: placement.mode, standId: placement.standId };
    case CheckInMode.Zone:
      return { mode: placement.mode, zoneId: placement.zoneId };
    case CheckInMode.Spot:
      return placement.name
        ? { mode: placement.mode, spotName: placement.name }
        : { mode: placement.mode };
    case CheckInMode.Moving:
      return { mode: placement.mode };
  }
}

const samePin = (a: LatLon | undefined, b: LatLon | undefined) =>
  a?.lat === b?.lat && a?.lon === b?.lon;

/**
 * Whether a picked placement is a different check-in from the open one: another mode, stand or
 * zone, or a spot with another name or place. On the move is the same while on the move (its pin
 * is only where you were). Check In offers a change only then; else only Check Out.
 */
export function isNewPlacement(next: Placement, current: Placement): boolean {
  if (next.mode !== current.mode) return true;
  switch (next.mode) {
    case CheckInMode.Stand:
      return current.mode === CheckInMode.Stand && next.standId !== current.standId;
    case CheckInMode.Zone:
      return current.mode === CheckInMode.Zone && next.zoneId !== current.zoneId;
    case CheckInMode.Spot:
      return (
        current.mode === CheckInMode.Spot &&
        (next.name !== current.name || !samePin(next.pin, current.pin))
      );
    case CheckInMode.Moving:
      return false;
  }
}

/** A club stand as the Check In screen lists it. */
export type ClubStand = {
  meshId: number;
  name: string;
  position: LatLon;
  /** Tree stand, ladder or ground blind (the club's stand list); drawn as its icon. */
  type?: StandType;
  occupiedBy?: string;
};
/** A club zone as Check In lists it; its outline is drawn dotted on the map when known. */
export type ClubZone = { meshId: number; name: string; boundary?: Polygon };
/** A club property by mesh id, with its line: where a point is on the club's ground. */
export type ClubProperty = { meshId: number; name: string; boundary: Polygon };

/** What the phone knows of the club's ground, for where a point or a check-in is (placeAt). */
export type ClubPlaces = {
  properties: readonly ClubProperty[];
  zones: readonly ClubZone[];
  stands: readonly ClubStand[];
};

/** Where a point is on the club's ground, by mesh id (the shared rule, `placeAt`). */
export function zoneWhereAt(places: Omit<ClubPlaces, 'stands'>, at: LatLon): ZoneWhere {
  const byMeshId = <T extends { meshId: number }>(p: T) => ({ ...p, id: p.meshId });
  const shaped = places.zones.flatMap((z) =>
    z.boundary ? [{ ...byMeshId(z), boundary: z.boundary }] : [],
  );
  return placeAt([at.lon, at.lat], places.properties.map(byMeshId), shaped);
}

/**
 * Where a check-in is on the club's ground, for a zone-only CheckIn: a stand's place, a spot's
 * pin, the zone picked (on the property holding it), or on the move the freshest fix (`here`).
 * On the move with no fix: the zone the placement names, else undefined (the phone can't tell).
 */
export function placementWhere(
  places: ClubPlaces,
  placement: Placement,
  here?: LatLon,
): ZoneWhere | undefined {
  switch (placement.mode) {
    case CheckInMode.Stand: {
      const stand = places.stands.find((s) => s.meshId === placement.standId);
      return stand ? zoneWhereAt(places, stand.position) : {};
    }
    case CheckInMode.Spot:
      return zoneWhereAt(places, placement.pin);
    case CheckInMode.Zone: {
      const zone = places.zones.find((z) => z.meshId === placement.zoneId);
      const home =
        zone?.boundary &&
        zoneHome(
          zone.boundary,
          places.properties.map((p) => ({ ...p, id: p.meshId })),
        );
      return { zoneId: placement.zoneId, ...(home ? { propertyId: home.meshId } : {}) };
    }
    case CheckInMode.Moving: {
      const at = here ?? placement.pin;
      if (at) return zoneWhereAt(places, at);
      return placement.zoneId ? { zoneId: placement.zoneId } : undefined;
    }
  }
}

/**
 * The club zone you are standing in, by mesh id, for "In a zone" to suggest: the shared rule
 * (`placeAt`: on a line counts as in, a side two zones share goes to the lower mesh id), so it
 * names the zone every phone and the clubhouse would. None when we don't know where we are.
 */
export function zoneHere(zones: readonly ClubZone[], here: LatLon | undefined): number | undefined {
  if (!here) return undefined;
  const shaped = zones.flatMap((z) =>
    z.boundary ? [{ id: z.meshId, meshId: z.meshId, boundary: z.boundary }] : [],
  );
  return placeAt([here.lon, here.lat], [], shaped).zoneId;
}

/** Open stands first, nearest first when we know where we are; occupied stands last. */
export function sortStands(stands: readonly ClubStand[], here: LatLon | undefined): ClubStand[] {
  const distance = (s: ClubStand) => (here ? distanceMeters(here, s.position) : 0);
  return [...stands].sort(
    (a, b) => Number(!!a.occupiedBy) - Number(!!b.occupiedBy) || distance(a) - distance(b),
  );
}

/**
 * The club's stand and zone names by mesh id, as placeOf reads them: the one lookup for the Map
 * tab and Check In. No names for a free party (placeOf then says "Club stand").
 */
export function clubPlaceNames(
  club:
    | {
        stands: readonly ClubStand[];
        zones: readonly ClubZone[];
        properties?: readonly ClubProperty[] | undefined;
      }
    | undefined,
): PlaceNames {
  return {
    stand: (id) => club?.stands.find((s) => s.meshId === id)?.name,
    zone: (id) => club?.zones.find((a) => a.meshId === id)?.name,
    property: (id) => club?.properties?.find((p) => p.meshId === id)?.name,
    propertyCount: club?.properties?.length ?? 0,
  };
}

/** Who is in each club stand now: the node of anyone's open check-in there, by stand mesh id. */
function occupants(checkIns: readonly Pick<MemberCheckIn, 'standId' | 'node'>[]) {
  const byStand = new Map<number, number>();
  for (const c of checkIns) if (c.standId !== undefined) byStand.set(c.standId, c.node);
  return byStand;
}

/**
 * The club's stands with who is in each (`occupiedBy`), from the open check-ins heard over the
 * mesh: the one occupancy rule for Check In's stand list, the Map tab's nearest stand and the open
 * stands (openClubStands). A stand the club's list already gives someone keeps that name. Hunters
 * at a spot, in a zone or on the move take no stand.
 */
export function withOccupancy(
  stands: readonly ClubStand[],
  checkIns: readonly Pick<MemberCheckIn, 'standId' | 'node'>[],
  nameOf: (node: number) => string,
): ClubStand[] {
  const byStand = occupants(checkIns);
  return stands.map((stand) => {
    const node = byStand.get(stand.meshId);
    return stand.occupiedBy || node === undefined ? stand : { ...stand, occupiedBy: nameOf(node) };
  });
}

/**
 * Club stands nobody is in, by name: the one rule for the Map tab and the clubhouse board. A stand
 * is taken when the club's list says someone is in it, or anyone's open check-in heard over the
 * mesh (ours included) is for it (withOccupancy's rule).
 */
export function openClubStands(
  stands: readonly ClubStand[],
  checkIns: readonly Pick<MemberCheckIn, 'standId' | 'node'>[],
): ClubStand[] {
  const byStand = occupants(checkIns);
  return stands
    .filter((stand) => !stand.occupiedBy && !byStand.has(stand.meshId))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * A club stand nobody is in, as the map draws it (OpenStandMarker; a pin when its type is unknown).
 * Here, not with the map's React Native code, so the screenshot driver's sample data can use it.
 */
export const openStandOnMap = (stand: ClubStand): OpenStandOnMap => ({
  id: `stand-${stand.meshId}`,
  name: stand.name,
  ...(stand.type ? { type: stand.type } : {}),
  position: stand.position,
});
