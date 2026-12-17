import { propertyNamePlaces, type LayerChoices } from '@huntclub/shared';
import { useMemo } from 'react';

import { useClubStands, type useCheckInState } from '../checkin/CheckInRadio';
import { sortStands, standTaken } from '../checkin/placement';
import { useClubGround, useClubMapPacks } from '../club/ClubProvider';
import { clubMapLayers, fittedProperties, propertyBounds, zoneOccupancy } from './clubGround';
import type { NearestStand } from './components/MapBottomSheet';
import { distanceMeters, formatDistance } from './geo';
import type { ZoneOnlyHunter } from './types';

type MapGroundProps = {
  radio: ReturnType<typeof useCheckInState>['radio'];
  choices: LayerChoices;
  /** Hunters sharing zone only: a stronger wash on their zone, and who is there in its name. */
  zoneOnly: readonly ZoneOnlyHunter[] | undefined;
  you: { lat: number; lon: number } | null;
};

/** The club's stand nearest `you` (the first listed without a fix), when nobody is in it. */
function nearestOpenStand(
  clubStands: ReturnType<typeof useClubStands>,
  you: MapGroundProps['you'],
): NearestStand | null {
  const nearest = clubStands ? sortStands(clubStands, you ?? undefined)[0] : undefined;
  return nearest && !standTaken(nearest)
    ? {
        stand: nearest,
        distance: you ? formatDistance(distanceMeters(you, nearest.position)) : null,
      }
    : null;
}

/**
 * The club's ground on the Map tab, as saved on this phone: every member sees it, offline too,
 * with or without a radio (read only; admins change it in the club map editor). Nothing for a
 * free party.
 */
export function useMapGround({ radio, choices, zoneOnly, you }: MapGroundProps) {
  const allClubPacks = useClubMapPacks();
  // The basemap's own packs, and the extracts of every pack drawn whatever the basemap.
  const packLayers = clubMapLayers(allClubPacks, choices.basemap);
  const clubPacks = packLayers.base;
  // The club's stands with who is in each now: the nearest stand offered is always an open one.
  const clubStands = useClubStands(radio);
  const ground = useClubGround();
  const groundZones = ground?.zones;
  const groundProperties = ground?.properties;
  const occupancy = useMemo(
    () => zoneOccupancy(groundZones ?? [], zoneOnly ?? []),
    [groundZones, zoneOnly],
  );
  // Every property's name and acreage, placed by the same rule after the zones' (it gives way).
  const areas = choices.on.areas;
  const namedGround = useMemo(
    () => [...(areas ? occupancy.zones : []), ...propertyNamePlaces(groundProperties ?? [])],
    [groundProperties, occupancy, areas],
  );
  // The club's ground (propertyBounds): all of it where the map opens and resets.
  const property = propertyBounds({
    properties: groundProperties,
    zones: groundZones,
    packs: clubPacks,
    stands: clubStands,
  });
  const nearestStand = nearestOpenStand(clubStands, you);
  return {
    allClubPacks,
    clubPacks,
    packLayers,
    groundZones,
    groundProperties,
    occupancy,
    namedGround,
    property,
    nearestStand,
    /** What Fit property fits: the property picked, else all of them. */
    fitTargetOf: (selectedProperty: string | null) =>
      selectedProperty
        ? propertyBounds({
            properties: groundProperties && fittedProperties(groundProperties, selectedProperty),
          })
        : property,
  };
}
