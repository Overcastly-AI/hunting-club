// A kept safety snapshot read back, whatever an older build or a damaged row left.

import { CheckInMode } from '@huntclub/mesh';
import type { SafetyStore } from '../safetyStore';
import { parseSafetySnapshot, type SafetySnapshot } from '../safetySnapshot';
import { HOME, T0, party } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { safety } from '../testing/safetyStoreFixtures';

fakeTimersFromT0();

/** A store holding `raw` as the phone's row held it (any JSON). */
const rowStore = (raw: unknown): SafetyStore => ({
  load: async () => raw as SafetySnapshot,
  save: async () => undefined,
});

describe('a kept snapshot read back (build 9 audit: whatever an older build or a damaged row left)', () => {
  it('reads a snapshot from before check-outs, answers and unsent replies were kept', () => {
    // As builds 8 and earlier wrote it: no checkOuts, no help status or answers, no replying.
    const older = {
      checkIn: {
        placement: { mode: CheckInMode.Spot, pin: HOME },
        messageId: 5,
        checkedInAt: T0,
        modeSince: T0,
      },
      help: { id: 9, attempts: 2, startedAt: T0 },
      overdue: { alerted: ['1:2'], selfPrompt: null },
      board: {
        group: 'party',
        checkIns: [{ node: 7, mode: CheckInMode.Moving, checkInId: 3, since: T0 }],
      },
      helpInbox: { group: 'party', open: [{ id: 77, sender: 7, heardAt: T0 }], closed: [] },
    };
    expect(parseSafetySnapshot(older)).toEqual({
      ...older,
      board: { ...older.board, checkOuts: [] },
      helpInbox: { ...older.helpInbox, replying: [] },
    });
    // Written before others' Ask for a Hand were kept at all.
    const { helpInbox: _none, ...oldest } = older;
    expect(parseSafetySnapshot(oldest)).not.toHaveProperty('helpInbox');
  });
});

describe('a kept snapshot read back (build 9 audit: whatever an older build or a damaged row left)', () => {
  it('reads a zone saved as an area before zones (areaId): a check-in open across the update stays', () => {
    const saved = {
      checkIn: {
        placement: { mode: CheckInMode.Zone, areaId: 9 },
        messageId: 5,
        checkedInAt: T0,
        modeSince: T0,
      },
      help: null,
      overdue: { alerted: [], selfPrompt: null },
      board: {
        group: 'club',
        checkIns: [{ node: 7, mode: CheckInMode.Zone, areaId: 4, checkInId: 3, since: T0 }],
      },
    };
    const parsed = parseSafetySnapshot(saved)!;
    expect(parsed.checkIn!.placement).toEqual({ mode: CheckInMode.Zone, zoneId: 9 });
    expect(parsed.board.checkIns).toEqual([
      { node: 7, mode: CheckInMode.Zone, zoneId: 4, checkInId: 3, since: T0 },
    ]);
  });
});

/** A kept snapshot with a part of every kind no build could read. */
const UNREADABLE_PARTS = {
  checkIn: { placement: { mode: 99 }, messageId: 1, checkedInAt: T0 },
  checkOut: { checkInId: 'x', sentAt: T0 },
  help: { id: 'x' },
  overdue: {},
  board: {
    group: 'party',
    checkIns: [null, { node: 7 }, { node: 8, mode: 1, checkInId: 2, since: T0 }],
  },
  helpInbox: {
    group: 'party',
    open: 'x',
    closed: [{ sender: 7, id: 1 }, 5],
    replying: [{ packetId: 1 }],
  },
};

/** A kept snapshot whose optional fields are damaged, and a stand check-in with no stand. */
const DAMAGED_FIELDS = {
  checkIn: { placement: { mode: CheckInMode.Stand }, messageId: 1, checkedInAt: T0 },
  help: { id: 1, attempts: 1, startedAt: T0, note: 5, responses: [{ member: 7 }, 'x'] },
  board: {
    group: 'party',
    checkIns: [{ node: 8, mode: 1, checkInId: 2, since: T0, pin: { lat: 'x' }, until: null }],
  },
  helpInbox: {
    group: 'party',
    open: [
      {
        id: 77,
        sender: 7,
        heardAt: T0,
        pin: 'here',
        responses: 'none',
        checkIn: { node: 7 },
        seen: 'yes',
      },
    ],
    closed: [],
    // A reply an older build kept that can't go on the air (no sender) is not sent again.
    replying: [{ packetId: 1, attempts: 1, reply: { type: 9, id: 1, subject: 7, ackedId: 77 } }],
  },
};

describe('a kept snapshot read back (build 9 audit: whatever an older build or a damaged row left)', () => {
  it('leaves out what it cannot read and keeps the rest', () => {
    expect(parseSafetySnapshot(null)).toBeNull();
    expect(parseSafetySnapshot('{')).toBeNull();
    const parsed = parseSafetySnapshot(UNREADABLE_PARTS);
    expect(parsed).toEqual({
      checkIn: null,
      help: null,
      overdue: { alerted: [], selfPrompt: null },
      board: {
        group: 'party',
        checkIns: [{ node: 8, mode: 1, checkInId: 2, since: T0 }],
        checkOuts: [],
      },
      helpInbox: { group: 'party', open: [], closed: [{ sender: 7, id: 1 }], replying: [] },
    });
    // A damaged optional field reads as absent; a stand check-in with no stand is not a check-in.
    const damaged = parseSafetySnapshot(DAMAGED_FIELDS)!;
    expect(damaged.checkIn).toBeNull();
    expect(damaged.help).toEqual({ id: 1, attempts: 1, startedAt: T0, responses: [] });
    expect(damaged.board.checkIns).toEqual([{ node: 8, mode: 1, checkInId: 2, since: T0 }]);
    expect(damaged.helpInbox!.open).toEqual([{ id: 77, sender: 7, heardAt: T0, responses: [] }]);
    expect(damaged.helpInbox!.replying).toEqual([]);
    // A check-in kept without its mode time starts the mode with the check-in.
    expect(
      parseSafetySnapshot({
        checkIn: { placement: { mode: CheckInMode.Moving }, messageId: 1, checkedInAt: T0 },
      })!.checkIn,
    ).toEqual({
      placement: { mode: CheckInMode.Moving },
      messageId: 1,
      checkedInAt: T0,
      modeSince: T0,
    });
  });
});

describe('a kept snapshot read back (build 9 audit: whatever an older build or a damaged row left)', () => {
  it('a damaged row still brings back what it can, and the state is kept again from then on', async () => {
    const { phones } = await party({ size: 2 });
    const [alice] = phones;
    let written: SafetySnapshot | undefined;
    const store: SafetyStore = {
      ...rowStore({
        checkIn: {
          placement: { mode: CheckInMode.Moving },
          messageId: 1,
          checkedInAt: T0,
          modeSince: T0,
        },
        overdue: { alerted: 'not a list' },
        board: 'damaged',
      }),
      save: async (snapshot) => void (written = snapshot),
    };
    const after = safety(alice!, store);
    await after.keeper.restored;
    expect(after.checkIns.current).toMatchObject({ messageId: 1 });
    after.checkIns.checkOut();
    await after.keeper.flushed();
    expect(written!.checkIn).toBeNull();
    after.dispose();
  });
});
