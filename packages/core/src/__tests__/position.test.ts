import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';
import { HOUR_MS, MINUTE_MS, SECOND_MS, SENDER_CLOCK_SKEW_MS } from '../config';
import {
  heardThisOuting,
  memberOuting,
  nodePosition,
  outingPosition,
  type Outing,
} from '../position';
import { T0, party, type Phone } from '../testing/party';

const SINCE = Date.UTC(2026, 10, 26, 12);
const FIX = { latitudeI: 460000000, longitudeI: -940000000 };

describe('heardThisOuting: one freshness rule for the map, alerts and overdue pins', () => {
  it.each<[string, number, Outing, boolean]>([
    ['no bounds', SINCE - HOUR_MS, {}, true],
    ['at check-in (this phone heard it)', SINCE, { startedAt: SINCE }, true],
    ['after check-in', SINCE + 1, { startedAt: SINCE }, true],
    ['before check-in (a missed check-out)', SINCE - 1, { startedAt: SINCE }, false],
    [
      'the heard time wins over the sender time (their clock 10 min fast)',
      SINCE + 2 * MINUTE_MS,
      { startedAt: SINCE, since: SINCE + 10 * MINUTE_MS },
      true,
    ],
    [
      'sender time only: within the skew allowance before it',
      SINCE - SENDER_CLOCK_SKEW_MS,
      { since: SINCE },
      true,
    ],
    [
      'sender time only: earlier than the allowance',
      SINCE - SENDER_CLOCK_SKEW_MS - 1,
      { since: SINCE },
      false,
    ],
    ['sender time only: yesterday', SINCE - 24 * HOUR_MS, { since: SINCE }, false],
    ['at the check-out', SINCE, { checkedOutAt: SINCE }, false],
    ['after the check-out', SINCE + 1, { checkedOutAt: SINCE }, true],
    [
      'after check-in but not after a later check-out',
      SINCE + 5,
      { startedAt: SINCE, checkedOutAt: SINCE + 10 },
      false,
    ],
  ])('%s', (_name, heardAt, outing, counts) => {
    expect(heardThisOuting(heardAt, outing)).toBe(counts);
  });
});

describe('outingPosition', () => {
  it('reads the node position dated by when this phone heard it, and keeps only this outing', () => {
    const node = { position: { ...FIX, time: 1 }, positionAt: SINCE + HOUR_MS };
    expect(nodePosition(node)).toEqual({ lat: 46, lon: -94, heardAt: SINCE + HOUR_MS });
    expect(outingPosition(node, { startedAt: SINCE })).toEqual(nodePosition(node));
    expect(outingPosition(node, { startedAt: SINCE + 2 * HOUR_MS })).toBeUndefined();
    expect(outingPosition(undefined, {})).toBeUndefined();
  });

  it('with no fix or no time for it: nothing', () => {
    expect(nodePosition({ position: { latitudeI: 0, longitudeI: 0, time: 5 } })).toBeUndefined();
    expect(nodePosition({ position: FIX })).toBeUndefined();
    expect(nodePosition({ position: FIX, lastHeard: 7 })).toEqual({
      lat: 46,
      lon: -94,
      heardAt: 7 * SECOND_MS,
    });
  });
});

/** Alice checks in with her phone's clock `fastBy` ms ahead of Bob's; Bob hears it at once. */
async function aliceCheckedIn(fastBy: number) {
  const { phones } = await party({ size: 2 });
  const [alice, bob] = phones as [Phone, Phone];
  const sender = alice.client.myNodeNum;
  alice.client.sendAppMessage({
    type: AppMessageType.CheckIn,
    id: 9,
    sender,
    time: Math.floor((Date.now() + fastBy) / SECOND_MS),
    mode: CheckInMode.Moving,
  });
  await tick(SECOND_MS);
  const checkedInAt = Date.now();
  /** Bob's radio hears Alice's position, taken at `at` (Bob's clock). */
  const positionAt = async (at: number) => {
    bob.radio.injectFromRadio({
      payloadVariant: {
        case: 'nodeInfo',
        value: { num: sender, position: { ...FIX, time: Math.floor(at / SECOND_MS) } },
      },
    });
    await tick();
  };
  const shown = () =>
    outingPosition(
      bob.client.nodes.get(sender),
      memberOuting(bob.board.get(sender), bob.board.checkedOutAt(sender)),
    );
  return { alice, bob, checkedInAt, positionAt, shown };
}

/**
 * The set-up every describe of this name runs:
 * a member's outing on the board, dated by this phone's clock
 */
function membersOutingBoardHooks(): void {
  beforeEach(() => jest.useFakeTimers({ now: T0 }));
  afterEach(() => jest.useRealTimers());
}

describe("a member's outing on the board, dated by this phone's clock", () => {
  membersOutingBoardHooks();
  // Within SENDER_CLOCK_SKEW_MS, so her own check-in time is kept (further off, it is Bob's).
  it('her clock 4 min fast: a position heard 2 min after Bob heard her check in counts', async () => {
    const { bob, alice, checkedInAt, positionAt, shown } = await aliceCheckedIn(4 * MINUTE_MS);
    expect(bob.board.get(alice.client.myNodeNum)!.since).toBeGreaterThan(checkedInAt);
    await tick(2 * MINUTE_MS);
    await positionAt(Date.now());
    expect(shown()).toMatchObject({ lat: 46, lon: -94 });
  });

  it("her clock 10 min fast: yesterday's position is still dropped", async () => {
    const { checkedInAt, positionAt, shown } = await aliceCheckedIn(10 * MINUTE_MS);
    await positionAt(checkedInAt - 24 * HOUR_MS);
    expect(shown()).toBeUndefined();
  });

  it('a mode change keeps when the outing started: a position from between still counts', async () => {
    const { alice, bob, positionAt, shown } = await aliceCheckedIn(0);
    const outingHeardAt = bob.board.get(alice.client.myNodeNum)!.outingHeardAt;
    expect(outingHeardAt).toBeDefined();
    await tick(MINUTE_MS);
    await positionAt(Date.now());
    await tick(MINUTE_MS);
    alice.client.sendAppMessage({
      type: AppMessageType.CheckIn,
      id: 10,
      sender: alice.client.myNodeNum,
      time: Math.floor(Date.now() / SECOND_MS),
      mode: CheckInMode.Spot,
    });
    await tick(SECOND_MS);
    expect(bob.board.get(alice.client.myNodeNum)!.outingHeardAt).toBe(outingHeardAt);
    expect(shown()).toMatchObject({ lat: 46, lon: -94 });
  });
});
