// The safety store's kept Ask for a Hand records, inside a club and across groups.

import { CheckInMode } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';
import { KEPT_SAFETY_RECORDS, MINUTE_MS } from '../config';
import { NO_PARTY, heardInParty } from '../heardIn';
import { MemorySafetyStore } from '../safetyStore';
import { HOME, party, type Phone } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { bobAsks, receiptsFrom, safety } from '../testing/safetyStoreFixtures';
import { DEADLINE, until } from '../testing/clock';

fakeTimersFromT0();

it('inside a club, leaving a party forgets only what was heard on its channel; the club’s stays', async () => {
  const { phones } = await party();
  const [alice, bob, carol] = phones;
  // Bob is in the party but not the club (heard on the party's channel); Carol is in the club.
  let heardIn = 'partyA';
  const store = new MemorySafetyStore();
  const kept = safety(alice!, store, 'club-a', { partyOf: () => heardIn });
  await kept.keeper.restored;
  kept.checkIns.checkIn({ mode: CheckInMode.Moving });
  bob!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
  bobAsks(bob!, 77);
  await tick(5_000);
  heardIn = NO_PARTY;
  carol!.checkIns.checkIn({ mode: CheckInMode.Moving });
  bobAsks(carol!, 88);
  await until(DEADLINE + 14 * MINUTE_MS);
  const about = (p: Phone) => (key: string) => key.startsWith(`${p.client.myNodeNum >>> 0}:`);
  expect(kept.overdue.state.alerted.some(about(bob!))).toBe(true);
  expect(kept.overdue.state.alerted.some(about(carol!))).toBe(true);
  const open = kept.checkIns.current;
  const asked = kept.help.ask();

  await kept.keeper.leaveGroup({ checkOut: false, heard: heardInParty('partyA') });
  const carolNode = carol!.client.myNodeNum;
  expect(kept.board.all.map((m) => m.node)).toEqual([carolNode]);
  expect(kept.helpInbox.all.map((h) => [h.sender, h.id])).toEqual([[carolNode, 88]]);
  expect(kept.overdue.state.alerted.some(about(bob!))).toBe(false);
  expect(kept.overdue.state.alerted.some(about(carol!))).toBe(true);
  // Our check-in and Ask for a Hand went to the whole club: they stay.
  expect(kept.checkIns.current).toEqual(open);
  expect(kept.help.current).toMatchObject({ id: asked.id, status: 'sending' });
  expect(await store.load()).toMatchObject({
    board: { checkIns: [expect.objectContaining({ node: carolNode })] },
    helpInbox: { open: [expect.objectContaining({ id: 88 })] },
  });
  kept.dispose();
});

it("a closed Ask for a Hand stays closed, and another group's are not brought back", async () => {
  const { phones, air } = await party({ size: 2 });
  const [alice, bob] = phones;
  const store = new MemorySafetyStore();
  const before = safety(alice!, store, 'club-a');
  await before.keeper.restored;
  bobAsks(bob!, 77);
  bobAsks(bob!, 78);
  await tick(5_000);
  before.helpInbox.dismiss(bob!.client.myNodeNum, 77);
  expect(before.helpInbox.all.map((h) => h.id)).toEqual([78]);
  await before.keeper.flushed();
  before.dispose();

  const after = safety(alice!, store, 'club-a');
  await after.keeper.restored;
  expect(after.helpInbox.all.map((h) => h.id)).toEqual([78]);
  // Heard again: still closed, no receipt.
  bobAsks(bob!, 77);
  await tick(5 * MINUTE_MS);
  expect(after.helpInbox.all.map((h) => h.id)).toEqual([78]);
  expect(receiptsFrom(air, alice!, 77)).toHaveLength(1);
  await after.keeper.flushed();
  after.dispose();

  // Another club (or none): other people, so nothing of theirs comes back.
  const other = safety(alice!, store, 'party');
  await other.keeper.restored;
  expect(other.helpInbox.all).toEqual([]);
  other.dispose();
});

it('keeps the latest Ask for a Hand records, and reads a snapshot from before they were kept', async () => {
  const { phones } = await party({ size: 2 });
  const [alice, bob] = phones;
  const store = new MemorySafetyStore();
  const before = safety(alice!, store);
  await before.keeper.restored;
  // More than are kept, both open and closed: the latest of each are kept.
  const closed = KEPT_SAFETY_RECORDS + 2;
  const count = 2 * closed;
  for (let id = 1; id <= count; id++) bobAsks(bob!, id);
  await tick(MINUTE_MS);
  for (let id = 1; id <= closed; id++) before.helpInbox.dismiss(bob!.client.myNodeNum, id);
  expect(before.helpInbox.all).toHaveLength(count - closed);
  await before.keeper.flushed();
  const saved = (await store.load())!.helpInbox!;
  expect(saved.open.map((h) => h.id)).toEqual(
    before.helpInbox.all.slice(-KEPT_SAFETY_RECORDS).map((h) => h.id),
  );
  expect(saved.open.at(-1)!.id).toBe(count);
  expect(saved.closed).toHaveLength(KEPT_SAFETY_RECORDS);
  expect(saved.closed.at(-1)).toEqual({ sender: bob!.client.myNodeNum, id: closed });
  before.dispose();

  // Written before others' Ask for a Hand were kept: everything else still comes back.
  const { helpInbox: _dropped, ...older } = (await store.load())!;
  const after = safety(alice!, new MemorySafetyStore(older));
  await after.keeper.restored;
  expect(after.helpInbox.all).toEqual([]);
  after.dispose();
});
