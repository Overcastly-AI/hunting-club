import type {
  CheckInBoard,
  HeardHelp,
  HelpInbox,
  HelpRequester,
  MemberCheckIn,
  OverdueMonitor,
} from '@huntclub/core';
import {
  AppMessageType,
  appMessageKey,
  type LatLon,
  type MeshClient,
  type Unsubscribe,
} from '@huntclub/mesh';
import { createContext } from 'react';

import type { Audience } from '../domain/audience';
import type { HunterPlace } from '../map/types';
import {
  memberIdentity,
  openHelpSenders,
  sharesZoneOnly,
  shownPosition,
  type MapNames,
  type MapNode,
} from '../map/meshMapData';
import { placeOf, zoneOnlyWords } from '../map/place';
import type { AlertStore, IncomingAlert } from './alerts';

/**
 * What the safety UI needs from the radio. RadioProvider (Milestone 2)
 * provides it with `<SafetyRadioContext.Provider>`; until then it is null and
 * Ask for a Hand says to connect a radio.
 */
export type SafetyRadio = {
  /** `state`: whether our radio can take a copy now ('ready'), for Ask for a Hand's progress. */
  client: Pick<MeshClient, 'on' | 'sendText' | 'myNodeNum' | 'state'> & {
    nodes: ReadonlyMap<number, MapNode>;
  };
  help: Pick<HelpRequester, 'ask' | 'cancel' | 'current' | 'on' | 'saved'>;
  /**
   * Others' Ask for a Hand, kept (core SafetyKeeper) until the hunter closes them: seen or not,
   * answered or not, so the answer can be changed while the request is open.
   */
  helpInbox: Pick<HelpInbox, 'all' | 'on' | 'dismiss' | 'markSeen' | 'answer'>;
  overdue: Pick<OverdueMonitor, 'on' | 'selfPrompt' | 'upcomingSelfPrompt'>;
  board: Pick<CheckInBoard, 'get' | 'checkedOutAt'>;
  audience: Audience;
  names?: MapNames;
};

export const SafetyRadioContext = createContext<SafetyRadio | null>(null);

/**
 * Name, place and last known spot of another hunter, from what our radio knows, shown as the map
 * shows them (shownPosition): a hunter sharing zone only, with no Ask for a Hand open, by their
 * last zone and never a point, whatever old position the radio still holds. `at.checkIn` is where
 * they were checked in (none: not checked in); without `at`, what the board has now.
 */
export function whoIs(
  radio: SafetyRadio,
  node: number,
  at?: { checkIn?: MemberCheckIn },
): { name: string; pin?: LatLon; place?: HunterPlace } {
  const record = radio.client.nodes.get(node);
  const checkIn = at ? at.checkIn : radio.board.get(node);
  const names = radio.names ?? {};
  const helpOpen = openHelpSenders(radio.helpInbox).has(node);
  const shown = shownPosition(checkIn, record, radio.board.checkedOutAt(node), helpOpen);
  const place: HunterPlace | undefined = !checkIn
    ? undefined
    : sharesZoneOnly(checkIn, helpOpen)
      ? { kind: 'zone', name: zoneOnlyWords(checkIn, names) }
      : placeOf(checkIn, names);
  return {
    name: memberIdentity(record, node, names).displayName,
    ...(shown ? { pin: { lat: shown.lat, lon: shown.lon } } : {}),
    ...(place ? { place } : {}),
  };
}

/** The alert store's key for another hunter being overdue on check-in `checkInId` (0: not said). */
export const overdueKey = (node: number, checkInId: number) => `overdue:${node}:${checkInId}`;

/** The alert store's key for another hunter's Ask for a Hand. */
export const helpKey = (help: Pick<HeardHelp, 'sender' | 'id'>) => `help:${appMessageKey(help)}`;

/** Another hunter's Ask for a Hand as an alert: who, where they were and are, and their note. */
export function heardHelpAlert(radio: SafetyRadio, help: HeardHelp): Omit<IncomingAlert, 'seen'> {
  // Where they were checked in when it arrived, not where the board has them now.
  const who = whoIs(radio, help.sender, { checkIn: help.checkIn });
  return {
    kind: 'help',
    key: helpKey(help),
    node: help.sender,
    requestId: help.id,
    heardAt: help.heardAt,
    ...who,
    // The request's own location is newer than anything else we know.
    ...(help.pin ? { pin: help.pin } : {}),
    ...(help.note ? { note: help.note } : {}),
  };
}

/** Still asking: not ended by the asker (closed ones are not in the inbox at all). */
export const stillAsking = (help: HeardHelp) => help.endedAt === undefined;

/** How a request stopped asking on this phone: the asker ended it, or the hunter closed it. */
export type StoppedAsking = 'ended' | 'closed';

/**
 * Calls `stopped` for each request in `helpInbox` that was still asking and no longer is: the
 * asker ended it (a HelpEnded heard), or the hunter closed it here. Only what this inbox itself
 * changes counts: requests it brings back after a relaunch were never "asking" here before.
 */
export function onStoppedAsking(
  helpInbox: Pick<HelpInbox, 'all' | 'on'>,
  stopped: (help: HeardHelp, how: StoppedAsking, all: readonly HeardHelp[]) => void,
): Unsubscribe {
  const askingIn = (all: readonly HeardHelp[]) =>
    new Map(all.filter(stillAsking).map((h) => [helpKey(h), h]));
  let asking = askingIn(helpInbox.all);
  return helpInbox.on('change', (all) => {
    const before = asking;
    asking = askingIn(all);
    const open = new Set(all.map(helpKey));
    before.forEach((help, key) => {
      if (!asking.has(key)) stopped(help, open.has(key) ? 'ended' : 'closed', all);
    });
  });
}

/** Another hunter's name as our radio knows them (their radio's name, else their node id). */
export const hunterName = (radio: SafetyRadio | null, node: number): string =>
  memberIdentity(radio?.client.nodes.get(node), node, radio?.names ?? {}).displayName;

/**
 * Others' Ask for a Hand into the alert store: `sync` puts in those still asking and takes out the
 * rest; `markSeen` marks what was seen on screen as seen in the inbox.
 */
function helpAlerts(radio: SafetyRadio, store: AlertStore) {
  const { helpInbox } = radio;
  // Adding one already in the store keeps it as it is (seen or not), with the same details.
  const show = (help: HeardHelp) =>
    store.add({ ...heardHelpAlert(radio, help), ...(help.seen ? { seen: true } : {}) });
  /** Seen on screen: seen in the inbox. */
  const markSeen = () => {
    const seen = new Set(
      store
        .getSnapshot()
        .filter((a) => a.seen)
        .map((a) => a.key),
    );
    for (const help of helpInbox.all) {
      if (!help.seen && seen.has(helpKey(help))) helpInbox.markSeen(help.sender, help.id);
    }
  };
  const sync = () => {
    markSeen();
    const asking = helpInbox.all.filter(stillAsking);
    const open = new Set(asking.map(helpKey));
    store.retain((a) => a.kind !== 'help' || open.has(a.key));
    asking.forEach(show);
  };
  return { sync, markSeen };
}

/** Another hunter overdue as an alert, until they check out. */
function overdueAlerts(radio: SafetyRadio, store: AlertStore, now: () => number): Unsubscribe[] {
  return [
    radio.overdue.on('overdue', (event) => {
      if (event.self) return;
      store.add({
        kind: 'overdue',
        key: overdueKey(event.subject, event.checkInId),
        node: event.subject,
        heardAt: now(),
        ...whoIs(radio, event.subject),
      });
    }),
    // They checked out: back safe, so their overdue alert goes. A CheckOut that names another
    // check-in (a late copy from an earlier outing) leaves an alert about this one alone.
    radio.client.on('appMessage', ({ message: m }) => {
      if (m.type !== AppMessageType.CheckOut) return;
      const ended = new Set([overdueKey(m.sender, m.checkInId ?? 0), overdueKey(m.sender, 0)]);
      store.retain(
        (a) =>
          a.kind !== 'overdue' ||
          a.node !== m.sender ||
          (m.checkInId !== undefined && !ended.has(a.key)),
      );
    }),
  ];
}

/**
 * Puts other hunters' help requests and overdue alerts into the alert store. Help requests come
 * from the radio's HelpInbox: each once (retries and requests heard again after a relaunch are
 * de-duplicated there), and those kept from before a relaunch with the place and time they first
 * had. Answering or putting away the full-screen alert marks it seen in the inbox (it is not
 * alerted again after a relaunch), but the request stays open there, with its pin here, so the
 * hunter can open it again and change their answer. It leaves the store when the asker ends it or
 * the hunter closes it. Our own messages never alert us.
 */
export function connectSafetyAlerts(
  radio: SafetyRadio,
  store: AlertStore,
  now: () => number = Date.now,
): Unsubscribe {
  const { sync, markSeen } = helpAlerts(radio, store);
  sync();
  const offs = [
    radio.helpInbox.on('change', sync),
    store.subscribe(markSeen),
    ...overdueAlerts(radio, store, now),
  ];
  return () => offs.forEach((off) => off());
}
