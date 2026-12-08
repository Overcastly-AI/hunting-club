import type { StandListWatch } from '@huntclub/core';
import { createContext, useContext, useEffect, useRef } from 'react';

import { useClub } from './ClubProvider';

/** The radio's stand list version for the club it hunts with (RadioServices.standList). */
export const StandListRadioContext = createContext<StandListWatch | null>(null);

/**
 * Keeps the club's stands and zones fresh across phones over the radio (core standList.ts):
 * says so to the club once this phone's map edits reached it, and syncs when another phone
 * says so (or shows the map is behind until it can). The version carries the club's location
 * policy: a phone with no signal narrows to Zone only when it hears it. Only for the club the radio hunts with;
 * works with no internet, as the radio does.
 */
export function StandListSync() {
  const watch = useContext(StandListRadioContext);
  const { radioClub, clubs, mapSentAt, mapChangedElsewhere, locationPolicyHeard } = useClub();
  const clubId = radioClub?.clubId;

  // This phone's list is as new as its last sync: an older version heard is not news.
  const syncedAt = clubs.find((club) => club.id === clubId)?.syncedAt ?? null;
  useEffect(() => {
    if (watch && syncedAt !== null) watch.setSyncedAt(syncedAt);
  }, [watch, syncedAt]);

  useEffect(
    () => watch?.on('newer', () => void mapChangedElsewhere()),
    [watch, mapChangedElsewhere],
  );

  // The club's policy heard over the radio: Zone only applies at once, even with no signal.
  useEffect(
    () => watch?.on('policy', ({ policy }) => void locationPolicyHeard(policy)),
    [watch, locationPolicyHeard],
  );

  // Each change said once, when the radio is linked (a change made with no radio waits for it).
  const said = useRef<number | null>(null);
  const sentAt = clubId ? mapSentAt[clubId] : undefined;
  useEffect(() => {
    if (!watch || sentAt === undefined || said.current === sentAt) return;
    try {
      watch.announce(sentAt, radioClub?.locationPolicy);
      said.current = sentAt;
    } catch {
      // Not linked yet: said once it is (a new watch).
    }
  }, [watch, sentAt, radioClub?.locationPolicy]);
  return null;
}
