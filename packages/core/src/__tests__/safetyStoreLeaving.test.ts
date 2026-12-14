// The safety store when a party is left, now or before this app run.

import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { collect, tick } from '@huntclub/mesh/testing';
import { HOUR_MS, MINUTE_MS } from '../config';
import { heardOutsideParty } from '../heardIn';
import { PartyService } from '../partyService';
import { MemorySafetyStore } from '../safetyStore';
import { FailingPartyStore, HOME, T0, onAir, party } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { bobAsks, safety, slow } from '../testing/safetyStoreFixtures';
import { DEADLINE, until } from '../testing/clock';

fakeTimersFromT0();

/**
 * Alice (kept in `store`), Bob and Carol check in; Carol checks out again and Bob asks for a
 * hand: everything Alice's phone keeps about the party.
 */
async function heardInTheParty() {
  const { phones, air } = await party();
  const [alice, bob, carol] = phones;
  const store = new MemorySafetyStore();
  const kept = safety(alice!, store);
  await kept.keeper.restored;
  kept.checkIns.checkIn({ mode: CheckInMode.Moving });
  bob!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
  carol!.checkIns.checkIn({ mode: CheckInMode.Moving });
  await tick(5_000);
  carol!.checkIns.checkOut();
  bobAsks(bob!, 77);
  await tick(5_000);
  expect(kept.board.all.map((m) => m.node)).toEqual([bob!.client.myNodeNum]);
  expect(kept.board.checkedOut.map((c) => c.node)).toEqual([carol!.client.myNodeNum]);
  expect(kept.helpInbox.all.map((h) => h.id)).toEqual([77]);
  return { alice: alice!, bob: bob!, carol: carol!, air, store, kept };
}

/** What the store holds of the party: nothing heard in it is left. */
const nothingHeard = {
  board: { group: 'party', checkIns: [], checkOuts: [] },
  helpInbox: { group: 'party', open: [], closed: [], replying: [] },
};

describe('leaving the group (a free party)', () => {
  it('forgets what was heard, here and in the store, and checks us out while the party hears it', async () => {
    const { alice, bob, store, kept } = await heardInTheParty();
    // Past Bob's deadline: Alice's phone alerted the party about him (and about her own).
    await until(DEADLINE + 14 * MINUTE_MS);
    const aboutBob = (key: string) => key.startsWith(`${bob.client.myNodeNum >>> 0}:`);
    const aboutUs = (key: string) => key.startsWith('self:');
    expect(kept.overdue.state.alerted.some(aboutBob)).toBe(true);
    expect(kept.overdue.state.alerted.some(aboutUs)).toBe(true);
    expect(bob.board.get(alice.client.myNodeNum)).toBeDefined();
    const asked = kept.help.ask();
    const sharing = collect(kept.checkIns, 'locationSharing');

    await kept.keeper.leaveGroup({ checkOut: true });
    expect(kept.checkIns.current).toBeNull();
    expect(sharing.at(-1)).toBe(false);
    expect(kept.board.all).toEqual([]);
    expect(kept.board.checkedOut).toEqual([]);
    expect(kept.helpInbox.state).toEqual({ open: [], closed: [], replying: [] });
    expect(kept.overdue.state.alerted.some(aboutBob)).toBe(false);
    expect(kept.overdue.state.alerted.some(aboutUs)).toBe(true);
    // Our Ask for a Hand ends, saying why: the hunter left the party.
    expect(kept.help.current).toMatchObject({
      id: asked.id,
      status: 'cancelled',
      endedBy: 'leftParty',
    });
    expect(await store.load()).toMatchObject({ checkIn: null, ...nothingHeard });
    // Our CheckOut went out on the party's channel: Bob's phone drops our pin.
    await tick(5_000);
    expect(bob.board.get(alice.client.myNodeNum)).toBeUndefined();
    kept.dispose();

    // Relaunched (or the next party joined): none of it comes back.
    const after = safety(alice, store);
    await after.keeper.restored;
    expect(after.checkIns.current).toBeNull();
    expect(after.board.all).toEqual([]);
    expect(after.helpInbox.all).toEqual([]);
    after.dispose();
  });
});

describe('leaving the group (a free party)', () => {
  it('an Ask for a Hand made while not checked in ends too, saying why, and stops trying', async () => {
    const { air, bob, carol, store, kept } = await heardInTheParty();
    kept.checkIns.checkOut();
    // Nobody sees it before we leave.
    bob.receipts.stop();
    carol.receipts.stop();
    const asked = kept.help.ask();
    await tick(MINUTE_MS);
    expect(kept.help.current).toMatchObject({ id: asked.id, status: 'sending' });

    await kept.keeper.leaveGroup({ checkOut: true });
    expect(kept.help.current).toMatchObject({
      id: asked.id,
      status: 'cancelled',
      endedBy: 'leftParty',
    });
    expect(await store.load()).toMatchObject({ help: null });
    const copies = () => onAir(air, AppMessageType.HelpRequest).filter((h) => h.id === asked.id);
    const sent = copies().length;
    await tick(HOUR_MS);
    expect(copies()).toHaveLength(sent);
    kept.dispose();
  });

  it('a join refused as full keeps our check-in: we were never in that party', async () => {
    const { store, kept } = await heardInTheParty();
    const open = kept.checkIns.current;
    const asked = kept.help.ask();

    await kept.keeper.leaveGroup({ checkOut: false });
    expect(kept.checkIns.current).toEqual(open);
    expect(kept.help.current).toMatchObject({ id: asked.id, status: 'sending' });
    expect(kept.board.all).toEqual([]);
    expect(kept.helpInbox.all).toEqual([]);
    expect(await store.load()).toMatchObject({ checkIn: open, ...nothingHeard });
    kept.dispose();
  });
});

describe('leaving the group (a free party)', () => {
  it('left before the kept state is back: what comes back is forgotten too', async () => {
    const { alice, store, kept } = await heardInTheParty();
    await kept.keeper.flushed();
    kept.dispose();

    const gate = slow(store);
    const after = safety(alice, gate.store);
    const left = after.keeper.leaveGroup({ checkOut: true });
    gate.answer();
    await left;
    expect(after.checkIns.current).toBeNull();
    expect(after.board.all).toEqual([]);
    expect(after.helpInbox.all).toEqual([]);
    expect(await store.load()).toMatchObject({ checkIn: null, ...nothingHeard });
    after.dispose();
  });
});

/** Alice checked in and Bob checked in and asked for a hand, all heard in party A. */
async function heardInPartyA() {
  const { phones } = await party({ size: 2 });
  const [alice, bob] = phones;
  const store = new MemorySafetyStore();
  const before = safety(alice!, store, 'party', { partyOf: () => 'partyA' });
  await before.keeper.restored;
  before.checkIns.checkIn({ mode: CheckInMode.Moving });
  bob!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
  bobAsks(bob!, 77);
  await tick(5_000);
  expect(before.board.all).toEqual([expect.objectContaining({ party: 'partyA' })]);
  expect(before.helpInbox.all).toEqual([expect.objectContaining({ id: 77, party: 'partyA' })]);
  const open = before.checkIns.current;
  await before.keeper.flushed();
  before.dispose();
  return { alice: alice!, store, open };
}

const inParty = (id: string, joinedAt = T0) =>
  heardOutsideParty({ id, joinedAt }, { wholeBoard: true });

describe('a party left before this app run (killed while leaving, or by a build that kept it)', () => {
  it('still in it: everything comes back', async () => {
    const { alice, store } = await heardInPartyA();
    const after = safety(alice, store, 'party', { stale: inParty('partyA') });
    await after.keeper.restored;
    expect(after.board.all).toHaveLength(1);
    expect(after.helpInbox.all).toHaveLength(1);
    after.dispose();
  });

  it('the saved party cannot be read: everything comes back, and every change is kept', async () => {
    const { alice, store, open } = await heardInPartyA();
    // As the app wires them (coreServices): the keeper waits on the saved party.
    const partyService = new PartyService(alice.ctx, { store: new FailingPartyStore('load') });
    const stale = partyService.restored.then((p) => heardOutsideParty(p, { wholeBoard: true }));
    const after = safety(alice, store, 'party', { stale });
    await partyService.restore();
    await after.keeper.restored;
    // Which party this phone is in is not known: nothing heard is dropped on a guess.
    expect(after.checkIns.current).toEqual(open);
    expect(after.board.all).toHaveLength(1);
    expect(after.helpInbox.all).toHaveLength(1);
    // Kept from here on: a check-out, then a new Ask for a Hand.
    after.checkIns.checkOut();
    const asked = after.help.ask();
    await after.keeper.flushed();
    expect(await store.load()).toMatchObject({ checkIn: null, help: { id: asked.id } });
    after.dispose();
    partyService.dispose();
  });
});

describe('a party left before this app run (killed while leaving, or by a build that kept it)', () => {
  it('in another party, or none: what was heard in it never comes back and goes from the store, once', async () => {
    for (const stale of [
      inParty('partyB', Date.now()),
      heardOutsideParty(null, { wholeBoard: true }),
    ]) {
      const { alice, store, open } = await heardInPartyA();
      const after = safety(alice, store, 'party', { stale });
      await after.keeper.restored;
      expect(after.board.all).toEqual([]);
      expect(after.helpInbox.all).toEqual([]);
      // Our own check-in is ours: it comes back.
      expect(after.checkIns.current).toEqual(open);
      await after.keeper.flushed();
      expect(await store.load()).toMatchObject({
        checkIn: open,
        board: { checkIns: [], checkOuts: [] },
        helpInbox: { open: [], replying: [] },
      });
      after.dispose();
      // Idempotent: the next start finds nothing more to forget.
      const next = safety(alice, store, 'party', { stale });
      await next.keeper.restored;
      expect(next.checkIns.current).toEqual(open);
      expect(next.board.all).toEqual([]);
      next.dispose();
    }
  });
});

describe('a party left before this app run (killed while leaving, or by a build that kept it)', () => {
  it('kept by a build that noted no party: what was heard before the current party was joined goes', async () => {
    const { phones } = await party({ size: 2 });
    const [alice, bob] = phones;
    const store = new MemorySafetyStore();
    const before = safety(alice!, store);
    await before.keeper.restored;
    bob!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    bobAsks(bob!, 77);
    await tick(5_000);
    expect(before.board.all[0]!.party).toBeUndefined();
    await before.keeper.flushed();
    before.dispose();

    // Joined before it was heard: the current party's, so it stays.
    const same = safety(alice!, store, 'party', { stale: inParty('partyA', T0) });
    await same.keeper.restored;
    expect(same.board.all).toHaveLength(1);
    expect(same.helpInbox.all).toHaveLength(1);
    await same.keeper.flushed();
    same.dispose();
    // Joined since: it was another party's.
    const after = safety(alice!, store, 'party', { stale: inParty('partyB', Date.now()) });
    await after.keeper.restored;
    expect(after.board.all).toEqual([]);
    expect(after.helpInbox.all).toEqual([]);
    after.dispose();
  });
});
