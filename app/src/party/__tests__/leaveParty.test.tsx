/**
 * Leaving a free party, and joining the next one, with the app's whole radio stack on two phones
 * (FakeAir) and SQLite: what was heard in the party (pins, Ask for a Hand, overdue state) and its
 * chat go, in memory and on the phone, and our check-in to it ends while the party still hears it.
 */
import { HOUR_MS, type OpenCheckIn, type SafetySnapshot } from '@huntclub/core';
import { FailingPartyStore, T0, savedParty } from '@huntclub/core/testing';
import { CheckInMode, generatePartyChannelSet } from '@huntclub/mesh';
import { FakeAir, seededRandom } from '@huntclub/mesh/testing';
import { act, screen } from '@testing-library/react-native';

import { ChatHistorySync } from '../../chat/ChatHistorySync';
import { chatStore } from '../../chat/chatStore';
import {
  conversationItems,
  directConversation,
  groupConversation,
  type TextItem,
} from '../../chat/model';
import { readErrorLog } from '../../crash/errorLog';
import { sqliteChatHistory } from '../../db/chatHistory';
import { sqliteSafetyStore } from '../../db/safetyStore';
import { HELP_ENDED_LEFT_PARTY } from '../../safety/wording';
import { incomingText } from '../../test-utils/chatFixtures';
import { memoryDocuments } from '../../test-utils/memoryDocuments';
import { createMigratedTestDatabase } from '../../test-utils/nodeSqlite';
import { RADIO_A, RADIO_B } from '../../test-utils/radioFixtures';
import { PIN, phone, wait } from '../../test-utils/radioPhones';
import { PartySection } from '../PartySection';

let mockDb: Awaited<ReturnType<typeof createMigratedTestDatabase>>;
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock(
  '../../storage/documents',
  () => jest.requireActual('../../test-utils/memoryDocuments').memoryDocumentsModule,
);

beforeEach(async () => {
  memoryDocuments.reset();
  mockDb = await createMigratedTestDatabase();
  jest.useFakeTimers({ now: T0 });
});
afterEach(() => jest.useRealTimers());

const PARTY = groupConversation('party');
/** Party discovery (30 s) and the radio writes, with room to spare. */
const PARTY_CHANGE_MS = 60_000;

/** Runs a party change on the radio while its writes and discovery take their time. */
async function change(run: () => Promise<unknown>) {
  let done: Promise<unknown> = Promise.resolve();
  await act(async () => {
    done = run();
  });
  await wait(PARTY_CHANGE_MS);
  await act(() => done);
}

/** Conversations saved on the phone. */
const savedConversations = () =>
  (
    mockDb.raw
      .prepare('SELECT DISTINCT conversation FROM chat_messages ORDER BY conversation')
      .all() as { conversation: string }[]
  ).map((row) => row.conversation);

type Phone = Awaited<ReturnType<typeof phone>>;

/** Our phone (keeping its safety state in SQLite) and Dale's, in a party we started. */
async function ourPartyWithDale(safetyStore: ReturnType<typeof sqliteSafetyStore>) {
  const air = new FakeAir();
  const me = await phone(air, RADIO_A, 1, { club: null, safetyStore, ui: <ChatHistorySync /> });
  const dale = await phone(air, RADIO_B, 2, { club: null });
  await wait(1_000);
  await change(() => me.contexts.party!.create());
  await change(() => dale.contexts.party!.join(me.contexts.party!.qrLink()!));
  return { me, dale };
}

/** Both out; Dale asks for a hand and texts the party; he also sent us a direct message. */
async function daleAsksAndTexts(me: Phone, dale: Phone) {
  await act(async () => {
    me.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Moving, pin: PIN });
    dale.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: PIN });
    dale.contexts.safety!.help.ask('Truck stuck');
  });
  const dm = incomingText(directConversation(RADIO_B.nodeNum), 2, T0, RADIO_B.nodeNum);
  await act(async () => {
    chatStore.add(incomingText(PARTY, 1, T0, RADIO_B.nodeNum));
    chatStore.add(dm);
  });
  await wait(5_000);
  return dm;
}

/** The check-ins our board holds (the map and the clubhouse board read it). */
const heardOn = (me: Phone) => me.contexts.board!.board.all;

/** Dale starts another party and we join it: only what is heard there shows. */
async function nextPartyStartsClean(me: Phone, dale: Phone, dm: TextItem) {
  await change(() => dale.contexts.party!.leave());
  await change(() => dale.contexts.party!.create());
  await change(() => me.contexts.party!.join(dale.contexts.party!.qrLink()!));
  await act(async () => {
    dale.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: PIN });
  });
  await wait(5_000);
  const fresh = dale.contexts.checkIn!.checkIns.current!;
  expect(heardOn(me)).toEqual([
    expect.objectContaining({ node: RADIO_B.nodeNum, checkInId: fresh.messageId }),
  ]);
  expect(me.contexts.safety!.helpInbox.all).toEqual([]);
  expect(chatStore.getSnapshot()).toEqual([dm]);
}

it('leaving forgets the party’s pins, Ask for a Hand and chat, checks us out, and the next party starts clean', async () => {
  const safetyStore = sqliteSafetyStore(mockDb);
  const { me, dale } = await ourPartyWithDale(safetyStore);
  const dm = await daleAsksAndTexts(me, dale);
  const ours = me.contexts.safety!;
  expect(heardOn(me).map((m) => m.node)).toEqual([RADIO_B.nodeNum]);
  expect(ours.helpInbox.all).toHaveLength(1);
  expect(dale.contexts.safety!.board.get(RADIO_A.nodeNum)).toBeDefined();
  expect(savedConversations()).toEqual([dm.conversation, PARTY].sort());

  await change(() => me.contexts.party!.leave());
  expect(me.contexts.checkIn!.checkIns.current).toBeNull();
  expect(heardOn(me)).toEqual([]);
  expect(ours.helpInbox.all).toEqual([]);
  // Our check-out went out before the radio left the party's channel: Dale's pin of us is gone.
  expect(dale.contexts.safety!.board.get(RADIO_A.nodeNum)).toBeUndefined();
  expect(await safetyStore.load()).toMatchObject({
    checkIn: null,
    board: { group: 'party', checkIns: [], checkOuts: [] },
    helpInbox: { group: 'party', open: [], closed: [] },
  });
  // The party's chat is gone here and on the phone; the direct message stays.
  expect(chatStore.getSnapshot()).toEqual([dm]);
  expect(savedConversations()).toEqual([dm.conversation]);

  await nextPartyStartsClean(me, dale, dm);
});

it('an Ask for a Hand made while not checked in ends on leaving, and the Club tab says why', async () => {
  // Alone in our party: nobody sees our Ask for a Hand, so it keeps trying until we leave.
  const me = await phone(new FakeAir(), RADIO_A, 1, { club: null, ui: <PartySection /> });
  await wait(1_000);
  await change(() => me.contexts.party!.create());
  const help = me.contexts.safety!.help;
  await act(async () => {
    help.ask();
  });
  await wait(5_000);
  expect(help.current).toMatchObject({ status: 'sending' });
  expect(screen.queryByText(HELP_ENDED_LEFT_PARTY)).toBeNull();

  await change(() => me.contexts.party!.leave());
  expect(help.current).toMatchObject({ status: 'cancelled', endedBy: 'leftParty' });
  expect(await screen.findByText(HELP_ENDED_LEFT_PARTY)).toBeTruthy();

  // Asking again (now or in the next party) is a new request: the note goes.
  await act(async () => {
    help.ask();
  });
  expect(screen.queryByText(HELP_ENDED_LEFT_PARTY)).toBeNull();
});

/**
 * Kept on the phone from a party left while the app was killed, or with a build that kept it:
 * our check-in, Dale's pin and Ask for a Hand (one noted as the old party's, one kept before
 * parties were noted), the party's chat and a direct message.
 */
async function keptFromAnOldParty() {
  const safetyStore = sqliteSafetyStore(mockDb);
  const before = T0 - HOUR_MS;
  const ours: OpenCheckIn = {
    checkedInAt: before,
    modeSince: before,
    messageId: 3,
    placement: { mode: CheckInMode.Moving },
  };
  const stale: SafetySnapshot = {
    checkIn: ours,
    help: null,
    overdue: { alerted: [], selfPrompt: null },
    board: {
      group: 'party',
      checkIns: [
        { node: RADIO_B.nodeNum, mode: CheckInMode.Spot, pin: PIN, checkInId: 5, since: before },
      ],
      checkOuts: [],
    },
    helpInbox: {
      group: 'party',
      open: [{ id: 9, sender: RADIO_B.nodeNum, heardAt: before, party: 'oldParty' }],
      closed: [],
    },
  };
  await safetyStore.save(stale);
  const history = sqliteChatHistory(mockDb);
  const dm = incomingText(directConversation(RADIO_B.nodeNum), 4, before, RADIO_B.nodeNum);
  await history.add(incomingText(PARTY, 3, before, RADIO_B.nodeNum));
  await history.add(dm);
  return { safetyStore, dm };
}

it('what a party left before this app run kept on the phone goes at the start (no party now)', async () => {
  const { safetyStore, dm } = await keptFromAnOldParty();
  const me = await phone(new FakeAir(), RADIO_A, 1, {
    club: null,
    safetyStore,
    ui: <ChatHistorySync />,
  });
  await wait(1_000);
  expect(me.contexts.board!.board.all).toEqual([]);
  expect(me.contexts.safety!.helpInbox.all).toEqual([]);
  // Our own check-in is ours: it stays.
  expect(me.contexts.checkIn!.checkIns.current).toMatchObject({ messageId: 3 });
  expect(await safetyStore.load()).toMatchObject({
    board: { checkIns: [] },
    helpInbox: { open: [] },
  });
  expect(conversationItems(chatStore.getSnapshot(), PARTY)).toEqual([]);
  expect(chatStore.getSnapshot()).toContainEqual(dm);
  expect(savedConversations()).toEqual([dm.conversation]);
});

it('the saved party cannot be read: everything kept comes back, keeps being saved, and is logged safely', async () => {
  const { safetyStore, dm } = await keptFromAnOldParty();
  const saved = savedParty(generatePartyChannelSet({ random: seededRandom(5) }));
  const me = await phone(new FakeAir(), RADIO_A, 1, {
    club: null,
    safetyStore,
    partyStore: new FailingPartyStore('load', saved),
    ui: <ChatHistorySync />,
  });
  await wait(1_000);
  // Not known which party this phone was in: nothing heard, and no chat, is dropped on a guess.
  expect(me.contexts.checkIn!.checkIns.current).toMatchObject({ messageId: 3 });
  expect(me.contexts.board!.board.all).toHaveLength(1);
  expect(me.contexts.safety!.helpInbox.all).toHaveLength(1);
  expect(conversationItems(chatStore.getSnapshot(), PARTY)).toHaveLength(1);
  expect(chatStore.getSnapshot()).toContainEqual(dm);
  // Kept from here on: the check-out is saved.
  await act(async () => void me.contexts.checkIn!.checkIns.checkOut());
  await wait(1_000);
  expect(await safetyStore.load()).toMatchObject({ checkIn: null });
  // In the on-phone error log, by kind only: never the saved link (it holds the channel key).
  expect(readErrorLog()).toEqual([expect.objectContaining({ name: 'PartyRestoreError' })]);
  expect(JSON.stringify(readErrorLog())).not.toContain(saved.joinLink);
});
