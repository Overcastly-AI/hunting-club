/** The contexts ClubStateProvider fills, and the hooks screens read them with. */
import { createContext, useContext } from 'react';

import type { ClubState } from './clubState';
import type { LocalClubMapPack } from './mapPacks';
import type { ClubGround } from './store';

export const ClubContext = createContext<ClubState | null>(null);

/** Club map packs on this phone; empty outside ClubProvider (free users) and before the first sync. */
export const ClubMapPacksContext = createContext<readonly LocalClubMapPack[]>([]);

export function useClubMapPacks(): readonly LocalClubMapPack[] {
  return useContext(ClubMapPacksContext);
}

/**
 * The club's properties and zones on this phone, for the Map tab (every member, read only):
 * the club the radio hunts with (radioClub), as last synced or edited here. Null outside ClubProvider (free
 * users) and with no club.
 */
export const ClubGroundContext = createContext<ClubGround | null>(null);

export function useClubGround(): ClubGround | null {
  return useContext(ClubGroundContext);
}

/**
 * The property picked to look at (a tap on its name on the map, or Show on map on the Club tab):
 * Fit fits it alone. Null: all of them. Kept while the app runs, never saved.
 */
export type PropertySelection = {
  propertyId: string | null;
  selectProperty: (propertyId: string | null) => void;
};

const NO_SELECTION: PropertySelection = { propertyId: null, selectProperty: () => undefined };

export const PropertySelectionContext = createContext<PropertySelection>(NO_SELECTION);

export function usePropertySelection(): PropertySelection {
  return useContext(PropertySelectionContext);
}

/**
 * The club's map changed on another phone (heard over the radio) and this phone hasn't synced
 * it yet: its stands and zones are behind. False outside ClubProvider (free users).
 */
export const ClubMapBehindContext = createContext(false);

export function useClubMapBehind(): boolean {
  return useContext(ClubMapBehindContext);
}

/** The club state, or null outside ClubProvider (screens that also run for free parties). */
export function useClubOrNull(): ClubState | null {
  return useContext(ClubContext);
}

export function useClub(): ClubState {
  const state = useContext(ClubContext);
  if (!state) throw new Error('useClub must be used inside ClubProvider');
  return state;
}
