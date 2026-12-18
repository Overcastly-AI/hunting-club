// Overdue alerts about others: forgotten when the hunter leaves the group, and heard about strangers.

import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { collect, createClient, seededRandom, tick } from '@huntclub/mesh/testing';
import { CheckInBoard } from '../checkInBoard';
import { HOUR_MS, MINUTE_MS } from '../config';
import { OverdueMonitor } from '../overdue';
import { HOME, fixedSun, onAir, party, type Phone } from '../testing/party';
import { DEADLINE, fakeTimersFromT0, until } from '../testing/clock';
import { NOTICE, monitor, othersDelayMinutes } from '../testing/overdueFixtures';

fakeTimersFromT0();

/** When others start waiting on Alice's deadline (her phone silent). */
const OTHERS_DUE = DEADLINE + othersDelayMinutes * MINUTE_MS;

/** Alice and Carol check in; both radios die. */
async function twoSilent() {
  const { phones, air } = await party();
  const [alice, bob, carol] = phones as [Phone, Phone, Phone];
  for (const p of [alice, carol]) p.checkIns.checkIn({ mode: CheckInMode.Moving });
  await tick(MINUTE_MS);
  for (const p of [alice, carol]) p.radio.dropLink();
  return { alice, bob, carol, air };
}

const alertsAbout = (air: Awaited<ReturnType<typeof twoSilent>>['air'], node: number) =>
  onAir(air, AppMessageType.OverdueAlert).filter((a) => a.subject === node);

describe('overdue alerts about others, forgotten', () => {
  it.each([true, false])(
    'while waiting their random moment (forgotten: %s): only those picked never go',
    async (forget) => {
      const { alice, bob, carol, air } = await twoSilent();
      const m = monitor(bob, { config: { alertJitterMs: HOUR_MS } });
      const raised = collect(m, 'overdue');
      const states = collect(m, 'state');
      await until(OTHERS_DUE);
      while (raised.length < 2) await tick(1_000);
      expect(onAir(air, AppMessageType.OverdueAlert)).toEqual([]);

      const aliceNode = alice.client.myNodeNum;
      if (forget) {
        bob.board.clear((h) => h.node === aliceNode);
        m.forgetOthers((node) => node === aliceNode);
        // Nothing was sent about anyone: nothing kept changes.
        expect(states).toEqual([]);
      }
      await tick(2 * HOUR_MS);
      expect(alertsAbout(air, aliceNode)).toHaveLength(forget ? 0 : 1);
      expect(alertsAbout(air, carol.client.myNodeNum)).toHaveLength(1);
      m.stop();
      m.stop();
    },
  );

  it('forgets alerts sent about others, keeping ours', async () => {
    const { alice, bob, air } = await twoSilent();
    bob.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    const m = monitor(bob);
    await until(OTHERS_DUE + 2 * HOUR_MS);
    expect(alertsAbout(air, bob.client.myNodeNum)).toHaveLength(1);
    // Ours (as our check-in and as our deadline), Alice's and Carol's.
    expect(m.state.alerted).toHaveLength(4);
    const states = collect(m, 'state');

    m.forgetOthers((node) => node === alice.client.myNodeNum);
    expect(m.state.alerted).toHaveLength(3);
    expect(states).toHaveLength(1);
    m.forgetOthers();
    expect(m.state.alerted).toEqual([
      expect.stringMatching(/^self:/),
      expect.stringContaining(`${bob.client.myNodeNum >>> 0}:`),
    ]);
    m.forgetOthers();
    expect(states).toHaveLength(2);
    m.stop();
  });
});

describe('overdue alerts about others, forgotten', () => {
  it.each([true, false])(
    'while waiting for our radio to link (forgotten: %s): never sent when forgotten',
    async (forget) => {
      const { phones, air } = await party({ size: 2 });
      const [alice, bob] = phones as [Phone, Phone];
      alice.checkIns.checkIn({ mode: CheckInMode.Moving });
      await tick(MINUTE_MS);
      alice.radio.dropLink();
      const heard = bob.board.all;
      await bob.client.close();
      // Bob's app relaunched with his radio not linked: no node number yet.
      const client = createClient(bob.radio);
      const ctx = { client, random: seededRandom(1) };
      const board = new CheckInBoard(ctx);
      board.restore(heard);
      const m = new OverdueMonitor(ctx, {
        checkIns: bob.checkIns,
        board,
        sun: fixedSun(),
        locationOf: () => HOME,
      }).start();
      const raised = collect(m, 'overdue');
      await until(OTHERS_DUE + NOTICE + 2 * MINUTE_MS);
      expect(raised).toHaveLength(1);
      if (forget) {
        board.clear();
        m.forgetOthers();
      }
      await client.connect();
      await tick(MINUTE_MS);
      expect(alertsAbout(air, alice.client.myNodeNum)).toHaveLength(forget ? 0 : 1);
      m.stop();
    },
  );
});

describe('an OverdueAlert heard about a hunter not on our board', () => {
  it('is raised once, as heard now, and kept by its check-in id', async () => {
    const { phones } = await party({ size: 2 });
    const [alice, bob] = phones as [Phone, Phone];
    const m = monitor(bob);
    const raised = collect(m, 'overdue');
    const stranger = 0x7e57;
    const alert = (id: number) =>
      alice.client.sendAppMessage({
        type: AppMessageType.OverdueAlert,
        id,
        sender: alice.client.myNodeNum,
        subject: stranger,
        checkInId: 42,
      });
    alert(1);
    await tick(5_000);
    const heardAt = Date.now() - 5_000;
    alert(2);
    await tick(5_000);
    expect(raised).toEqual([
      {
        subject: stranger,
        self: false,
        checkInId: 42,
        overdueAt: expect.any(Number) as number,
        source: 'heard',
      },
    ]);
    expect(raised[0]!.overdueAt).toBeGreaterThanOrEqual(heardAt);
    expect(m.state.alerted).toEqual([`${stranger}:id42`]);
    m.stop();
  });
});
