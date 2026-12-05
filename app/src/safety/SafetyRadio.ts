import type {
  CheckInBoard,
  HeardHelp,
  HelpInbox,
  HelpRequester,
  MemberCheckIn,
  OverdueMonitor,
} from '@huntclub/core';
import { appMessageKey, type MeshClient, type Unsubscribe } from '@huntclub/mesh';
import { createContext } from 'react';

import type { Audience } from '../domain/audience';
import { memberIdentity, nodePosition, type MapNames, type MapNode } from '../map/meshMapData';
import { placeOf } from '../map/place';
import type { AlertStore } from './alerts';

/**
 * What the safety UI needs from the radio. RadioProvider (Milestone 2)
 * provides it with `<SafetyRadioContext.Provider>`; until then it is null and
 * Ask for a Hand says to connect a radio.
 */
export type SafetyRadio = {
  client: Pick<MeshClient, 'on' | 'sendText' | 'myNodeNum'> & {
    nodes: ReadonlyMap<number, MapNode>;
  };
  help: Pick<HelpRequester, 'ask' | 'cancel' | 'current' | 'on'>;
  /** Others' Ask for a Hand, kept (core SafetyKeeper) until the hunter closes them. */
  helpInbox: Pick<HelpInbox, 'all' | 'on' | 'dismiss'>;
  overdue: Pick<OverdueMonitor, 'on' | 'selfPrompt' | 'upcomingSelfPrompt'>;
  board: Pick<CheckInBoard, 'get'>;
  audience: Audience;
  names?: MapNames;
};

export const SafetyRadioContext = createContext<SafetyRadio | null>(null);

/**
 * Name, place and last known spot of another hunter, from what our radio knows. `at.checkIn` is
 * where they were checked in (none: not checked in); without `at`, what the board has now.
 */
export function whoIs(radio: SafetyRadio, node: number, at?: { checkIn?: MemberCheckIn }) {
  const record = radio.client.nodes.get(node);
  const checkIn = at ? at.checkIn : radio.board.get(node);
  const names = radio.names ?? {};
  const gps = record ? nodePosition(record) : undefined;
  const pin = gps ? { lat: gps.lat, lon: gps.lon } : checkIn?.pin;
  return {
    name: memberIdentity(record, node, names).displayName,
    ...(pin ? { pin } : {}),
    ...(checkIn ? { place: placeOf(checkIn, names) } : {}),
  };
}

/** The alert store's key for another hunter's Ask for a Hand. */
const helpKey = (help: Pick<HeardHelp, 'sender' | 'id'>) => `help:${appMessageKey(help)}`;

/**
 * Puts other hunters' help requests and overdue alerts into the alert store. Help requests come
 * from the radio's HelpInbox: each once (retries and requests heard again after a relaunch are
 * de-duplicated there), and those kept from before a relaunch with the place and time they first
 * had. Closing one in the store closes it in the inbox, so it is not brought back. Our own
 * messages never alert us.
 */
export function connectSafetyAlerts(
  radio: SafetyRadio,
  store: AlertStore,
  now: () => number = Date.now,
): Unsubscribe {
  const { helpInbox } = radio;
  // Adding one already in the store keeps it as it is (seen or not), with the same details.
  const show = (help: HeardHelp) => {
    // Where they were checked in when it arrived, not where the board has them now.
    const who = whoIs(radio, help.sender, { checkIn: help.checkIn });
    store.add({
      kind: 'help',
      key: helpKey(help),
      node: help.sender,
      heardAt: help.heardAt,
      ...who,
      // The request's own location is newer than anything else we know.
      ...(help.pin ? { pin: help.pin } : {}),
      ...(help.note ? { note: help.note } : {}),
    });
  };
  const showAll = () => helpInbox.all.forEach(show);
  /** Closed on screen: closed in the inbox. */
  const closeSeen = () => {
    const seen = new Set(
      store
        .getSnapshot()
        .filter((a) => a.seen)
        .map((a) => a.key),
    );
    for (const help of helpInbox.all) {
      if (seen.has(helpKey(help))) helpInbox.dismiss(help.sender, help.id);
    }
  };
  const sync = () => {
    closeSeen();
    showAll();
  };
  sync();
  const offs = [
    helpInbox.on('change', sync),
    store.subscribe(closeSeen),
    radio.overdue.on('overdue', (event) => {
      if (event.self) return;
      store.add({
        kind: 'overdue',
        key: `overdue:${event.subject}:${event.checkInId}`,
        node: event.subject,
        heardAt: now(),
        ...whoIs(radio, event.subject),
      });
    }),
  ];
  return () => offs.forEach((off) => off());
}
