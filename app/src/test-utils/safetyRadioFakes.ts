/**
 * A safety radio over a fake mesh client, for tests of what the app makes of others' Ask for a
 * Hand and overdue alerts: the real HelpInbox (core's de-duplication) and the app's alert store,
 * with a client that hears messages on demand and an overdue monitor that fires on demand.
 */
import type { HelpState, MemberCheckIn, OverdueEvents, SelfPromptEvent } from '@huntclub/core';
import { HelpInbox } from '@huntclub/core';
import {
  CheckInMode,
  Emitter,
  type AppMessage,
  type ClientState,
  type MeshClient,
  type MeshClientEvents,
} from '@huntclub/mesh';
import { sentHandle } from '@huntclub/mesh/testing';

import type { MapNode } from '../map/meshMapData';
import { createAlertStore, type AlertStore } from '../safety/alerts';
import { connectSafetyAlerts, type SafetyRadio } from '../safety/SafetyRadio';
import { NOW } from './mapFixtures';

/** Our node, and Dale's. */
export const ME = 0x1000;
export const DALE = 0x2000;
/** Where we are, and a spot near it. */
export const HERE = { lat: 40.79, lon: -77.86 };
export const NEAR = { lat: 40.795, lon: -77.855 };

export class FakeSafetyClient extends Emitter<MeshClientEvents> {
  myNodeNum = ME;
  /** Our radio's link: 'ready' unless a test drops it (`link`). */
  state: ClientState = 'ready';
  /** Nothing waits on this phone: every send was taken by the radio at once. */
  withdraw = () => false;
  nodes = new Map<number, MapNode>([[DALE, { num: DALE, user: { longName: 'Dale' } }]]);
  sent: string[] = [];
  /** App messages this phone sent (an answer to an Ask for a Hand). */
  sentApp: AppMessage[] = [];
  sendText = (text: string) => {
    this.sent.push(text);
    return sentHandle();
  };
  sendAppMessage = (message: AppMessage) => {
    this.sentApp.push(message);
    return sentHandle();
  };
  /** The radio link goes to `state` (dropped, or back), as the client says it. */
  link(state: ClientState) {
    this.state = state;
    this.emit('state', state);
  }
  /**
   * Hears an app message from the mesh (each call is one packet, so twice is a duplicate). With
   * `repeat`, it is another copy of one heard already (a sender retry, de-duplicated by the client).
   */
  hear(message: AppMessage, { repeat = false } = {}) {
    this.emit(repeat ? 'appMessageRepeat' : 'appMessage', {
      message,
      packetId: 1,
      from: message.sender,
      to: 0,
      channel: 0,
      rxTime: 0,
      rxSnr: 0,
    });
  }
}

export class FakeOverdue extends Emitter<OverdueEvents> {
  selfPrompt: SelfPromptEvent | null = null;
  /** What core's OverdueMonitor says is ahead; tests set it. */
  upcomingSelfPrompt: SelfPromptEvent | null = null;
  fire<K extends keyof OverdueEvents>(event: K, payload: OverdueEvents[K]) {
    this.emit(event, payload);
  }
}

/** Our own Ask for a Hand as the sheet reads it; tests move it on with `set` and script `ask`. */
export class FakeHelp extends Emitter<{ change: HelpState | null }> {
  current: HelpState | null = null;
  /** The request is kept on the phone (it goes once the radio links). */
  saved = false;
  ask = jest.fn();
  cancel = jest.fn();
  set(state: HelpState | null) {
    this.current = state;
    this.emit('change', state);
  }
}

/**
 * A safety radio whose alerts feed an alert store, as SafetyLayer wires them in the app. Dale is
 * checked in at the Creek Stand.
 */
export function connectedSafetyRadio(store: AlertStore = createAlertStore()) {
  const client = new FakeSafetyClient();
  const overdue = new FakeOverdue();
  const checkIn: MemberCheckIn = {
    node: DALE,
    mode: CheckInMode.Stand,
    standId: 7,
    checkInId: 9,
    since: NOW,
  };
  const board = {
    get: (n: number) => (n === DALE ? checkIn : undefined),
    checkedOutAt: (): number | undefined => undefined,
  };
  const helpInbox = new HelpInbox(
    { client: client as unknown as MeshClient, now: () => NOW },
    board,
  );
  const radio = {
    client,
    overdue,
    help: {} as SafetyRadio['help'],
    helpInbox,
    board,
    audience: 'party',
    names: { stand: () => 'Creek Stand' },
  } satisfies SafetyRadio;
  const stop = connectSafetyAlerts(radio, store, () => NOW);
  return { client, overdue, store, stop, helpInbox, checkIn, radio };
}
