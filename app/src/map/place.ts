import { CheckInMode } from '@huntclub/mesh';
import { zoneOnlyPlace } from '@huntclub/shared';

import { UNNAMED_ZONE, UNNAMED_STAND } from './labels';
import type { HunterPlace } from './types';

/** Stand and zone names this phone knows, by mesh id (local DB). */
export type PlaceNames = {
  stand?: (meshId: number) => string | undefined;
  zone?: (meshId: number) => string | undefined;
  property?: (meshId: number) => string | undefined;
  /** How many properties the club has: with more than one, "On the property" names it. */
  propertyCount?: number;
};

/**
 * Where a hunter sharing zone only is, in words (the shared rule, zoneOnlyPlace): their zone's
 * name, else "On the property" (named when the club has several), else "Off the property".
 */
export function zoneOnlyWords(
  where: { propertyId?: number | undefined; zoneId?: number | undefined },
  names: PlaceNames = {},
): string {
  const { propertyId, zoneId } = where;
  return zoneOnlyPlace({
    zoneName: zoneId ? (names.zone?.(zoneId) ?? UNNAMED_ZONE) : undefined,
    propertyName: propertyId ? names.property?.(propertyId) : undefined,
    onProperty: propertyId !== undefined,
    manyProperties: (names.propertyCount ?? 0) > 1,
  });
}

/** A check-in's mode and ids: someone else's (core MemberCheckIn) or ours (core Placement). */
export type PlaceInput = { mode: CheckInMode; standId?: number; zoneId?: number; name?: string };

/** Each place kind's check-in mode (the screenshot board's check-ins are made from places). */
export const HUNTER_PLACE_MODES = {
  stand: CheckInMode.Stand,
  zone: CheckInMode.Zone,
  spot: CheckInMode.Spot,
  moving: CheckInMode.Moving,
} as const satisfies Record<HunterPlace['kind'], CheckInMode>;

/** What the map and bottom sheet call a check-in: stand, zone or spot name, or On the move. */
export function placeOf(checkIn: PlaceInput, names: PlaceNames = {}): HunterPlace {
  switch (checkIn.mode) {
    case CheckInMode.Stand:
      return {
        kind: 'stand',
        name: (checkIn.standId && names.stand?.(checkIn.standId)) || UNNAMED_STAND,
      };
    case CheckInMode.Zone:
      return {
        kind: 'zone',
        name: (checkIn.zoneId && names.zone?.(checkIn.zoneId)) || UNNAMED_ZONE,
      };
    case CheckInMode.Spot:
      return checkIn.name ? { kind: 'spot', name: checkIn.name } : { kind: 'spot' };
    case CheckInMode.Moving: {
      const zoneName = checkIn.zoneId ? names.zone?.(checkIn.zoneId) : undefined;
      return zoneName ? { kind: 'moving', zoneName } : { kind: 'moving' };
    }
  }
}
