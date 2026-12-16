// The safety outbox (safety audit 2026-12-16): our CheckOut, extension and HelpEnded are done on
// the phone at once, kept until they go out, and go first when the radio links.

import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';
import { MINUTE_MS } from '../config';
import { MemorySafetyStore } from '../safetyStore';
import { HOME, appMessagesOnAir, onAir, party, unlinked } from '../testing/party';
import { DEADLINE, fakeTimersFromT0, until } from '../testing/clock';
import { NOTICE, extendMinutes, selfPromptMinutes } from '../testing/overdueFixtures';
import { safety } from '../testing/safetyStoreFixtures';

fakeTimersFromT0();

/**
 * Alice checked in (and, with `asked`, asked for a hand that went out), kept in `store`; then her
 * app was relaunched with the radio not linked yet: services on a link with no node number.
 */
async function checkedInThenUnlinked({ asked = false } = {}) {
  const { phones, air } = await party({ size: 2 });
  const [alice, bob] = phones;
  const store = new MemorySafetyStore();
  const before = safety(alice!, store);
  await before.keeper.restored;
  before.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
  if (asked) before.help.ask();
  await tick(5_000);
  const checkIn = before.checkIns.current!;
  await alice!.client.close();
  await before.keeper.flushed();
  before.dispose();
  const phone = unlinked(alice!);
  const after = safety(phone, store);
  await after.keeper.restored;
  return { alice: phone, me: alice!.client.myNodeNum, bob: bob!, air, store, after, checkIn };
}

/** The app messages Alice's phone put on the air, by type, in order. */
const sentBy = (air: Parameters<typeof appMessagesOnAir>[0], me: number) =>
  appMessagesOnAir(air)
    .filter((m) => m.sender === me)
    .map((m) => m.type);

describe('with the radio away, check-out and extend are done on the phone at once', () => {
  it('checks out without a throw; the CheckOut goes once the radio links', async () => {
    const { alice, me, bob, air, after, checkIn } = await checkedInThenUnlinked();
    expect(after.checkIns.checkOut()).toBeNull();
    expect(after.checkIns.current).toBeNull();
    expect(onAir(air, AppMessageType.CheckOut)).toEqual([]);

    await alice.client.connect();
    await tick(5_000);
    expect(onAir(air, AppMessageType.CheckOut)).toEqual([
      expect.objectContaining({ sender: me, checkInId: checkIn.messageId }),
    ]);
    expect(bob.board.get(me)).toBeUndefined();
    expect(after.checkIns.outbox.unsent).toEqual([]);
    after.dispose();
  });

  it('extends without a throw; the extension goes once the radio links', async () => {
    const { alice, me, bob, air, after } = await checkedInThenUnlinked();
    const until = Date.now() + extendMinutes * MINUTE_MS;
    expect(after.checkIns.extend()).toBeNull();
    expect(after.checkIns.current!.until).toBe(until);
    const sent = onAir(air, AppMessageType.CheckIn).length;

    await alice.client.connect();
    await tick(5_000);
    const checkIns = onAir(air, AppMessageType.CheckIn);
    expect(checkIns).toHaveLength(sent + 1);
    expect(checkIns.at(-1)).toMatchObject({ sender: me, until: Math.floor(until / 1000) });
    expect(bob.board.get(me)!.until).toBe(Math.floor(until / 1000) * 1000);
    after.dispose();
  });
});

describe('what the outbox holds is kept on the phone until it goes', () => {
  it('a CheckOut and a HelpEnded made with the radio away go after another relaunch', async () => {
    const { alice, me, air, store, after, checkIn } = await checkedInThenUnlinked({ asked: true });
    const request = after.help.saved!;
    after.help.cancel();
    after.checkIns.checkOut();
    await after.keeper.flushed();
    const kept = (await store.load())!.outbox!;
    expect(kept.map((m) => m.type).sort()).toEqual(
      [AppMessageType.CheckOut, AppMessageType.HelpEnded].sort(),
    );
    after.dispose();

    // Relaunched again before the radio links: both come back, and go once it does.
    const again = unlinked(alice, 2);
    const later = safety(again, store);
    await later.keeper.restored;
    await again.client.connect();
    await tick(5_000);
    const [out] = onAir(air, AppMessageType.CheckOut);
    expect(out).toMatchObject({ sender: me, checkInId: checkIn.messageId });
    expect(out!.id).toBe(kept.find((m) => m.type === AppMessageType.CheckOut)!.id);
    expect(onAir(air, AppMessageType.HelpEnded)).toEqual([
      expect.objectContaining({ sender: me, ackedId: request.id }),
    ]);
    await later.keeper.flushed();
    expect((await store.load())!.outbox).toEqual([]);
    later.dispose();
  });
});

describe('on a new radio link, what the outbox holds goes before anything else', () => {
  it('our "I\'m OK" goes before the alert from a "Still out?" left unanswered', async () => {
    const { alice, me, air, after } = await checkedInThenUnlinked({ asked: true });
    await until(DEADLINE + selfPromptMinutes * MINUTE_MS + 2 * NOTICE);
    expect(after.overdue.selfPrompt).not.toBeNull();
    after.help.cancel();
    const before = sentBy(air, me).length;

    await alice.client.connect();
    await tick(5_000);
    expect(sentBy(air, me).slice(before)).toEqual([
      AppMessageType.HelpEnded,
      AppMessageType.OverdueAlert,
    ]);
    after.dispose();
  });

  it('a check-out with the radio away answers "Still out?": no alert, ever', async () => {
    const { alice, me, air, after } = await checkedInThenUnlinked();
    await until(DEADLINE + selfPromptMinutes * MINUTE_MS + 2 * NOTICE);
    after.checkIns.checkOut();
    expect(after.overdue.selfPrompt).toBeNull();

    await alice.client.connect();
    await tick(MINUTE_MS);
    expect(onAir(air, AppMessageType.OverdueAlert)).toEqual([]);
    expect(onAir(air, AppMessageType.CheckOut)).toEqual([expect.objectContaining({ sender: me })]);
    after.dispose();
  });
});
