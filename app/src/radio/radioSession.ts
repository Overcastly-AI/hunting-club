import {
  MeshClient,
  defaultTimers,
  type LinkStatus,
  type Owner,
  type Transport,
  type Unsubscribe,
} from '@huntclub/mesh';

import type { PairedRadio } from '../db/pairedRadio';
import { OwnerWriter } from './ownerWriter';
import type { LinkEvents, RadioControllerDeps } from './radioLink';

/** One radio link of RadioController: its transport and MeshClient, and what the link is doing. */
export type RadioSession = {
  client: MeshClient;
  transport: Transport & LinkEvents;
  transportStatus: LinkStatus;
  retrying: boolean;
  /** The transport retries a lost link by itself: once it was up, or with retryFirstConnect. */
  autoReconnect: boolean;
  subscriptions: Unsubscribe[];
  /** The hunter's name going to this link's radio (setOwner). */
  owner: OwnerWriter;
  /** Saving the radio as remembered at its latest connect (pair() waits for the first). */
  remembering?: Promise<void>;
};

/**
 * A transport and client for `target`; one that can't be made stops the background service.
 * `ownerWritten` hears when the link's radio took the hunter's name.
 */
export function newRadioSession(
  deps: RadioControllerDeps,
  target: PairedRadio,
  retryFirstConnect: boolean,
  ownerWritten: (client: MeshClient, owner: Owner) => void,
): RadioSession {
  let transport: RadioSession['transport'];
  try {
    transport = deps.createTransport(target, { retryFirstConnect });
  } catch (error) {
    deps.background.stop();
    throw error;
  }
  const client = new MeshClient({ ...deps.clientOptions, transport });
  const timers = deps.clientOptions?.timers ?? defaultTimers;
  return {
    client,
    owner: new OwnerWriter(client, (owner) => ownerWritten(client, owner), timers),
    transport,
    transportStatus: 'disconnected',
    retrying: false,
    autoReconnect: retryFirstConnect,
    subscriptions: [],
  };
}
