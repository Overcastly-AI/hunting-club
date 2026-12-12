/**
 * The clubs on this phone as ClubStateProvider shows them: read from the database for the
 * signed-in account, with the radio's club, its ground, map packs and refused edits.
 */
import { clubsForAccount } from '@huntclub/shared';
import { useCallback, useState } from 'react';

import type { SqlDatabase } from '../db/types';
import type { ClubServices } from './clubState';
import type { Renumbered } from './edits';
import { loadClubMapPacks, type LocalClubMapPack } from './mapPacks';
import { loadRefusedEdits, type RefusedEdit } from './refusals';
import {
  currentClubOf,
  loadClubGround,
  loadClubRadio,
  loadClubs,
  loadCurrentClubId,
  type ClubGround,
  type ClubRadio,
  type LocalClub,
} from './store';

const NO_CLUB_RADIO: ClubRadio = { club: null, hiddenClubChannels: [] };

export function useClubData(
  db: SqlDatabase,
  {
    session,
    secrets,
    entitlementKeys,
  }: Pick<ClubServices, 'session' | 'secrets' | 'entitlementKeys'>,
) {
  const [clubs, setClubs] = useState<LocalClub[]>([]);
  const [currentClubId, setCurrentClubId] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [radio, setRadio] = useState<ClubRadio>(NO_CLUB_RADIO);
  const [mapPacks, setMapPacks] = useState<LocalClubMapPack[]>([]);
  const [ground, setGround] = useState<ClubGround | null>(null);
  const [refusedEdits, setRefusedEdits] = useState<RefusedEdit[]>([]);

  /** Reads the clubs again; `renumbered` (from a sync's edits) goes to the radio once. */
  const load = useCallback(
    (renumbered: readonly Renumbered[] = []) =>
      Promise.all([
        loadClubs(db, entitlementKeys),
        session.isSignedIn(),
        session.user(),
        loadClubMapPacks(db),
        loadRefusedEdits(db),
        loadCurrentClubId(db),
      ]).then(async ([loaded, isSignedIn, user, packs, refused, chosen]) => {
        // The radio and the paid features follow the clubs listed for this account.
        const visible = clubsForAccount(loaded, isSignedIn ? user?.userId : undefined);
        const nextRadio = await loadClubRadio(db, secrets, visible, renumbered);
        // The Map tab draws the ground of the club the radio hunts with.
        const nextGround = nextRadio.club ? await loadClubGround(db, nextRadio.club.clubId) : null;
        setClubs(visible);
        setCurrentClubId(currentClubOf(visible, chosen, nextRadio.club?.clubId)?.id ?? null);
        setSignedIn(isSignedIn);
        setRadio(nextRadio);
        setGround(nextGround);
        setMapPacks(packs);
        const shown = new Set(visible.map((club) => club.id));
        setRefusedEdits(refused.filter((edit) => shown.has(edit.clubId)));
      }),
    [db, entitlementKeys, secrets, session],
  );
  const reload = useCallback(() => load(), [load]);
  const data = { clubs, currentClubId, signedIn, radio, mapPacks, ground, refusedEdits };
  return { ...data, load, reload };
}
