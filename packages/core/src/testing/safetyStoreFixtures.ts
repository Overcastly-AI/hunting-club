// Set-up shared by core's safety store tests. Not for production code.

import { AppMessageType } from '@huntclub/mesh';
import type { FakeAir } from '@huntclub/mesh/testing';
import { CheckInController } from '../checkIn';
import { CheckInBoard } from '../checkInBoard';
import { HelpRequester } from '../help';
import { HelpInbox } from '../helpInbox';
import type { HeardFilter, PartyOfPacket } from '../heardIn';
import { OverdueMonitor } from '../overdue';
import { ReceiptService } from '../receipts';
import { SafetyKeeper, type SafetyStore } from '../safetyStore';
import { HOME, fixedSun, onAir, type Phone } from './party';

/**
 * One phone's safety services, as RadioServices builds them for each radio link or club, kept in
 * `store`. Building them again on the same phone is what a relaunch or a new link does (its
 * receipts too: the phone's own stop). `partyOf` notes the party things are heard in; `stale` is
 * what of the kept state was heard in a party left before.
 */
export function safety(
  p: Phone,
  store: SafetyStore,
  group = 'party',
  {
    partyOf,
    stale,
  }: { partyOf?: PartyOfPacket; stale?: HeardFilter | Promise<HeardFilter | undefined> } = {},
) {
  p.receipts.stop();
  const receipts = new ReceiptService(p.ctx, { jitterMs: 0 }).start();
  const checkIns = new CheckInController(p.ctx);
  const board = new CheckInBoard(p.ctx, partyOf);
  const helpInbox = new HelpInbox(p.ctx, board, {}, partyOf);
  const help = new HelpRequester(p.ctx, { getLocation: () => HOME, checkIns });
  const overdue = new OverdueMonitor(p.ctx, {
    checkIns,
    board,
    sun: fixedSun(),
    locationOf: () => HOME,
  }).start();
  const keeper = new SafetyKeeper({
    store,
    checkIns,
    help,
    overdue,
    board,
    helpInbox,
    receipts,
    group,
    ...(stale ? { stale: Promise.resolve(stale) } : {}),
  });
  const dispose = () => {
    keeper.dispose();
    overdue.stop();
    help.dispose();
    helpInbox.dispose();
    receipts.stop();
    board.dispose();
    checkIns.dispose();
  };
  return { checkIns, board, help, helpInbox, overdue, keeper, dispose };
}

/** Bob's Ask for a Hand (one copy; a retry is the same id again). */
export const bobAsks = (bob: Phone, id: number, note = 'Truck stuck') =>
  bob.client.sendAppMessage({
    type: AppMessageType.HelpRequest,
    id,
    sender: bob.client.myNodeNum,
    pin: HOME,
    note,
  });

/** Bob ends his Ask for a Hand `ackedId` ("I'm OK"). */
export const bobEnds = (bob: Phone, ackedId: number, id = 78) =>
  bob.client.sendAppMessage({
    type: AppMessageType.HelpEnded,
    id,
    sender: bob.client.myNodeNum,
    ackedId,
  });

/** Receipts Alice's phone sent for message `id`. */
export const receiptsFrom = (air: FakeAir, alice: Phone, id: number) =>
  onAir(air, AppMessageType.Receipt).filter(
    (r) => r.sender === alice.client.myNodeNum && r.ackedId === id,
  );

/** `store`, read only once `answer()` is called (a slow phone store). */
export function slow(store: SafetyStore) {
  let answer!: () => void;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  const slowStore: SafetyStore = {
    load: async () => {
      await answered;
      return store.load();
    },
    save: (snapshot) => store.save(snapshot),
  };
  return { store: slowStore, answer };
}
