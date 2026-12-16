import {
  CheckInError,
  type ZoneWhere,
  type CheckInBoard,
  type CheckInController,
  type OpenCheckIn,
  type Placement,
} from '@huntclub/core';
import type { DeliveryResult } from '@huntclub/mesh';
import { SOMETHING_WENT_WRONG, type LocationPolicy } from '@huntclub/shared';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';

import type { Audience } from '../domain/audience';
import { withOccupancy, type HeardCheckIn } from './occupancy';
import type { ClubZone, ClubStand } from './placement';

/** Who is in the club's stands: everyone else's open check-ins as heard, and their names. */
export type StandOccupancy = {
  board: Pick<CheckInBoard, 'all' | 'on'>;
  /** The name a hunter shows by (their roster or radio name), for "Dale B. is here". */
  nameOf: (node: number) => string;
  /** Our own node: our own zone-only check-in never takes a zone from us (occupiedZones). */
  me?: () => number | undefined;
};

/**
 * What the Check In screen and the map's bottom sheet need from the radio.
 * RadioProvider (Milestone 2) provides it with `<CheckInRadioContext.Provider>`;
 * until then the context is null and the UI says to connect a radio.
 */
export type CheckInRadio = {
  checkIns: Pick<CheckInController, 'current' | 'checkIn' | 'checkOut' | 'extend' | 'on'>;
  audience: Audience;
  /** Overdue grace time (club: admin-set). */
  graceMinutes: number;
  /**
   * Club stands and zones from club sync, and who is in the stands now (useClubStands); absent
   * for free parties.
   */
  club?: { stands: readonly ClubStand[]; zones: readonly ClubZone[] } & StandOccupancy;
  /**
   * Location privacy (club only): the club's policy and what our check-in shares under it
   * (CheckInController), for the Zone only note, "Your club sees", and the widen notice.
   */
  sharing?: Pick<CheckInController, 'share' | 'policyWaiting' | 'privacy' | 'current' | 'on'>;
};

/** What our check-in shares under the club's location policy, as the screens read it. */
export type LocationSharing = {
  /** The club's location policy as this phone knows it. */
  policy: LocationPolicy;
  showExact: boolean;
  /** What our open check-in shares (null: checked out). */
  share: LocationPolicy | null;
  /** The club went back to Exact; we keep sharing zone only until the next check-in. */
  policyWaiting: boolean;
  /** Where our zone-only check-in is (property and zone ids). */
  where: ZoneWhere | undefined;
};

function readSharing(sharing: NonNullable<CheckInRadio['sharing']>): LocationSharing {
  return {
    policy: sharing.privacy.policy,
    showExact: sharing.privacy.showExact,
    share: sharing.share,
    policyWaiting: sharing.policyWaiting,
    where: sharing.current?.where,
  };
}

/** Location privacy for the club the radio hunts with, kept current; null outside a club. */
export function useLocationSharing(radio: CheckInRadio | null): LocationSharing | null {
  const sharing = radio?.sharing;
  const store = useMemo(() => sharingStore(sharing), [sharing]);
  return useSyncExternalStore(store.subscribe, store.get);
}

/** What a check-in shares as a store React can read: the same object until something changes. */
function sharingStore(sharing: CheckInRadio['sharing']) {
  let last: LocationSharing | null = sharing ? readSharing(sharing) : null;
  return {
    subscribe: (onChange: () => void) => {
      if (!sharing) return () => undefined;
      const update = () => {
        last = readSharing(sharing);
        onChange();
      };
      const offs = [sharing.privacy.on('change', update), sharing.on('change', update)];
      last = readSharing(sharing); // a change before subscribing
      return () => offs.forEach((off) => off());
    },
    get: () => last,
  };
}

export const CheckInRadioContext = createContext<CheckInRadio | null>(null);

const noRadio = () => () => undefined;

/** Our open check-in (null when checked out), kept current. */
export function useCheckInState(): { radio: CheckInRadio | null; current: OpenCheckIn | null } {
  const radio = useContext(CheckInRadioContext);
  const subscribe = useCallback(
    (onChange: () => void) => (radio ? radio.checkIns.on('change', onChange) : noRadio()),
    [radio],
  );
  const current = useSyncExternalStore(subscribe, () => radio?.checkIns.current ?? null);
  return { radio, current };
}

type Heard = readonly HeardCheckIn[];
const NOBODY: Heard = [];

/** A board's check-ins as a store React can read: the same array until the board changes. */
function heardStore(board: StandOccupancy['board'] | undefined) {
  let all: Heard = board?.all ?? NOBODY;
  return {
    subscribe: (onChange: () => void) => {
      if (!board) return () => undefined;
      all = board.all;
      return board.on('change', (now) => {
        all = now;
        onChange();
      });
    },
    get: () => all,
  };
}

/**
 * Everyone's open check-ins as heard (the board), kept current as check-ins and check-outs are
 * heard; none for a free party.
 */
export function useHeardCheckIns(radio: CheckInRadio | null): Heard {
  const club = radio?.club;
  const board = useMemo(() => heardStore(club?.board), [club]);
  return useSyncExternalStore(board.subscribe, board.get);
}

/**
 * The club's stands with who is in each now (withOccupancy: under Zone only, a stand in an
 * occupied zone is taken too), kept current as check-ins and check-outs are heard; undefined for
 * a free party. The radio view itself stays the same object, so nothing keyed on it (a check-in
 * being sent) runs again when someone else checks in.
 */
export function useClubStands(radio: CheckInRadio | null): readonly ClubStand[] | undefined {
  const club = radio?.club;
  const heard = useHeardCheckIns(radio);
  return useMemo(
    () =>
      club ? withOccupancy(club.stands, heard, club.nameOf, club.zones, club.me?.()) : undefined,
    [club, heard],
  );
}

/** What the last check-in or check-out is doing, in words. */
export type SendStatus = { tone: 'busy' | 'ok' | 'problem'; text: string } | null;

export function describeDelivery(result: DeliveryResult, sent: string): Exclude<SendStatus, null> {
  switch (result.status) {
    case 'acked':
    case 'sent':
      return { tone: 'ok', text: sent };
    case 'cancelled':
      return { tone: 'problem', text: 'Cancelled' };
    case 'failed':
    case 'timeout':
      return { tone: 'problem', text: 'Your radio didn’t send it. Check the radio and try again.' };
  }
}

/**
 * Said after "Checked out" or "Extended" done with the radio away (core's safety outbox keeps it):
 * calm, it is done, and the party hears it once the radio connects.
 */
export const SAVED_FOR_RADIO = 'It’s saved on your phone and goes out when your radio connects.';

/**
 * Sends one check-in, extension or check-out: null when it was done on the phone with the radio
 * away, and goes out once the radio connects.
 */
type SendOne = () => { result: Promise<DeliveryResult> } | null;

/**
 * Check in (or change mode) and check out, with the send status as words. `checkOut` takes what
 * to do once it has gone (the map's Check Out sheet closes then, and stays open to say so when the
 * radio did not send it, with the slide to try again: the same check-out goes again).
 */
export function useCheckInActions(radio: CheckInRadio | null) {
  const [status, setStatus] = useState<SendStatus>(null);

  const run = useCallback((send: SendOne, sending: string, sent: string, onSent?: () => void) => {
    try {
      const handle = send();
      if (!handle) {
        setStatus({ tone: 'ok', text: `${sent}. ${SAVED_FOR_RADIO}` });
        return true;
      }
      setStatus({ tone: 'busy', text: sending });
      void handle.result.then((result) => {
        const status = describeDelivery(result, sent);
        setStatus(status);
        if (status.tone === 'ok') onSent?.();
      });
      return true;
    } catch (error) {
      const text = error instanceof CheckInError ? error.message : SOMETHING_WENT_WRONG;
      setStatus({ tone: 'problem', text });
      return false;
    }
  }, []);

  const checkIn = useCallback(
    (placement: Placement) =>
      radio
        ? run(() => radio.checkIns.checkIn(placement), 'Sending your check-in…', 'Checked in')
        : false,
    [radio, run],
  );
  const extend = useCallback(
    () =>
      radio
        ? run(() => radio.checkIns.extend(), 'Telling your party you’re staying out…', 'Extended')
        : false,
    [radio, run],
  );
  const checkOut = useCallback(
    (onSent?: () => void) =>
      radio
        ? run(() => radio.checkIns.checkOut(), 'Sending your check-out…', 'Checked out', onSent)
        : false,
    [radio, run],
  );
  return { checkIn, checkOut, extend, status };
}
