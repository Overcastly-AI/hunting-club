import { CORE_CONFIG } from '@huntclub/core';
import { CheckInMode, type LatLon } from '@huntclub/mesh';
import { ZONE_TAKEN_REASON } from '@huntclub/shared';
import { useState } from 'react';

import { useClubMapBehind, useClubOrNull } from '../club/ClubProvider';
import { useNow } from '../hooks/useNow';
import { placeOf } from '../map/place';
import { ensureLocationPermission } from '../permissions/location';
import { checkedInHeading } from './CheckInHeader';
import {
  useCheckInActions,
  useCheckInState,
  useClubStands,
  useHeardCheckIns,
  useLocationSharing,
  type CheckInRadio,
} from './CheckInRadio';
import { checkInChoices, type CheckInChoice } from './modes';
import { occupiedZones, takenZone } from './occupancy';
import { overdueNote } from './overdueNote';
import {
  clubPlaceNames,
  draftOf,
  isNewPlacement,
  placementFrom,
  zoneHere,
  type CheckInDraft,
} from './placement';

/** Modes that need to know where you are before the slider is ready (or to sort stands, or to
 * suggest the zone you are in). */
const LOCATES: readonly CheckInMode[] = [CheckInMode.Spot, CheckInMode.Stand, CheckInMode.Zone];

type ClubCheckIn = NonNullable<CheckInRadio['club']>;

/** The radio's check-in state, and who is where in the club as heard over the mesh. */
function useCheckInRadio() {
  const { radio, current } = useCheckInState();
  const now = useNow();
  const { checkIn, checkOut, status } = useCheckInActions(radio);
  const club = radio?.audience === 'club' ? radio.club : undefined;
  // Who is in each stand now, as heard over the mesh: a taken stand shows who and can't be picked.
  const clubStands = useClubStands(radio);
  // Under Zone only, a zone with a hunter sharing zone only in it is taken, as a stand is: its
  // stands and the zone itself can't be picked, nor a spot in it (owner rule 2026-12-08).
  const heard = useHeardCheckIns(radio);
  const me = club?.me?.();
  const occupied = occupiedZones(heard, me);
  return { radio, current, now, checkIn, checkOut, status, club, clubStands, heard, me, occupied };
}

type RadioState = ReturnType<typeof useCheckInRadio>;

/**
 * What the hunter has picked (the draft) and our location, found when a mode needs it. Opens on
 * where you are checked in now, so nothing reads as a change until you pick one.
 */
function useDraft({ current, club, occupied }: RadioState, choices: readonly CheckInChoice[]) {
  const [draft, setDraft] = useState<CheckInDraft>(() =>
    current ? draftOf(current.placement) : { mode: choices[0]!.mode },
  );
  const [locating, setLocating] = useState(false);
  const [pin, setPin] = useState<LatLon | undefined>();

  /** In a zone picks the zone you are standing in, when we know, until you pick another. */
  const suggestZone = (here: LatLon | undefined) => {
    const zoneId = club ? zoneHere(club.zones, here) : undefined;
    // An occupied zone is never picked for you (it can't be picked at all).
    if (zoneId === undefined || occupied.has(zoneId)) return;
    setDraft((d) => (d.mode === CheckInMode.Zone && d.zoneId === undefined ? { ...d, zoneId } : d));
  };
  const choose = async (mode: CheckInMode) => {
    setDraft((d) => ({ ...d, mode }));
    let here = pin;
    if (LOCATES.includes(mode) && !pin) {
      setLocating(true);
      try {
        // A pin: precise location, and only a fresh, close fix (never an old cached one).
        here = (await ensureLocationPermission({ forPin: true })) ?? undefined;
      } catch {
        // The phone's permission or accuracy call failed: no fix, so the slide waits for one.
        here = undefined;
      } finally {
        setLocating(false);
      }
      setPin(here);
    }
    suggestZone(here);
  };
  return { draft, setDraft, locating, pin, choose };
}

type DraftState = ReturnType<typeof useDraft>;

/** The place picked's name, for the slide ("Slide to check in at Oak Ridge"); none on the move. */
function pickedName(
  result: ReturnType<typeof placementFrom>,
  mode: CheckInMode,
  club: ClubCheckIn | undefined,
): string | undefined {
  const names = clubPlaceNames(club);
  const picked = result.ok && mode !== CheckInMode.Moving ? result.placement : null;
  return picked?.mode === CheckInMode.Stand
    ? names.stand?.(picked.standId)
    : picked?.mode === CheckInMode.Zone
      ? names.zone?.(picked.zoneId)
      : undefined;
}

/** What the screen shows for the draft: whether the slide is ready, and what is still missing. */
function checkInView(
  { radio, current, now, club, heard, me }: RadioState,
  { draft, locating, pin }: DraftState,
) {
  const placed = placementFrom({ ...draft, pin });
  const taken = club ? takenZone({ ...draft, pin }, club, heard, club.nameOf, me) : undefined;
  // A place in an occupied zone is refused as a taken stand is: the slide waits.
  const result: typeof placed =
    placed.ok && taken ? { ok: false, missing: ZONE_TAKEN_REASON } : placed;
  // Checked in: one slide at a time. Change mode once a different, complete check-in is picked;
  // else Check out.
  const offerChange =
    current !== null && result.ok && isNewPlacement(result.placement, current.placement);
  const heading = current
    ? checkedInHeading(placeOf(current.placement, clubPlaceNames(club)))
    : null;
  // "Pick a stand" sits in the stand list's header, not under the slide.
  const standHint =
    club && draft.mode === CheckInMode.Stand && !placed.ok ? placed.missing : undefined;
  const missing = !result.ok ? (locating ? 'Getting your location…' : result.missing) : undefined;
  const note = overdueNote(
    current?.checkedInAt ?? now,
    pin,
    radio?.graceMinutes ?? CORE_CONFIG.overdue.graceMinutes,
    radio?.audience ?? 'party',
  );
  const name = pickedName(result, draft.mode, club);
  return { taken, result, offerChange, heading, standHint, missing, note, pickedName: name };
}

/**
 * Check In's state: the radio's check-in, the club's stands and zones with who is in them, the
 * draft being picked, and what the screen shows for it (CheckInScreen).
 */
export function useCheckInScreen() {
  const radioState = useCheckInRadio();
  // Another phone changed the club's stands or zones and this phone hasn't synced them yet.
  const mapBehind = useClubMapBehind();
  const sharing = useLocationSharing(radioState.radio);
  const clubState = useClubOrNull();
  const radioClubId = clubState?.radioClub?.clubId;
  const choices = checkInChoices(!!radioState.club);
  const draftState = useDraft(radioState, choices);
  const view = checkInView(radioState, draftState);
  const onShowExact =
    clubState && radioClubId
      ? (on: boolean) => void clubState.setShowExact(radioClubId, on)
      : undefined;
  return { ...radioState, ...draftState, ...view, mapBehind, sharing, choices, onShowExact };
}
