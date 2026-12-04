/**
 * A club reload (opening the app, the Sync button, an admin's edit) on the same radio link: the
 * radio services live on (RadioServices.setClub), so nothing in the field is lost. Two phones
 * over one simulated mesh (FakeAir), each with the app's whole radio stack.
 */
import type { ReceiptPolicy } from '@huntclub/core';
import { T0, fixedSun } from '@huntclub/core/testing';
import { CheckInMode, Protobufs } from '@huntclub/mesh';
import { FakeAir, FakeRadio } from '@huntclub/mesh/testing';
import { act } from '@testing-library/react-native';
import { useContext, useEffect, type ReactElement } from 'react';

import { BoardRadioContext, type BoardRadio } from '../../board/BoardRadio';
import {
  ChatRadioContext,
  connectChat,
  nameOf,
  sendChat,
  type ChatRadio,
} from '../../chat/ChatRadio';
import { createChatStore, groupConversation } from '../../chat/model';
import { CheckInRadioContext, type CheckInRadio } from '../../checkin/CheckInRadio';
import { createMapDataStore } from '../../map/dataSource';
import { AskForHandSheet } from '../../safety/components/AskForHandSheet';
import { StillOutPrompt } from '../../safety/components/StillOutPrompt';
import { SafetyRadioContext, type SafetyRadio } from '../../safety/SafetyRadio';
import { helpProgress } from '../../safety/wording';
import { RADIO_A, RADIO_B } from '../../test-utils/radioFixtures';
import { renderWithRadio } from '../../test-utils/renderWithRadio';
import { useRadio, type RadioContextValue } from '../RadioProvider';
import type { RadioClub } from '../RadioServices';

type Contexts = {
  checkIn: CheckInRadio | null;
  safety: SafetyRadio | null;
  chat: ChatRadio | null;
  board: BoardRadio | null;
  radio: RadioContextValue | null;
};

/** Captures what the screens get from the provider. */
function Probe({ into }: { into: Contexts }) {
  const checkIn = useContext(CheckInRadioContext);
  const safety = useContext(SafetyRadioContext);
  const chat = useContext(ChatRadioContext);
  const board = useContext(BoardRadioContext);
  const radio = useRadio();
  useEffect(() => {
    Object.assign(into, { checkIn, safety, chat, board, radio });
  }, [into, checkIn, safety, chat, board, radio]);
  return null;
}

/** What ChatConnector does in the app: feeds the chat while there is a radio. */
function ChatFeed({ store }: { store: ReturnType<typeof createChatStore> }) {
  const radio = useContext(ChatRadioContext);
  useEffect(() => (radio ? connectChat(radio, store) : undefined), [radio, store]);
  return null;
}

const { PortNum } = Protobufs.Portnums;
const wait = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

const CLUB_ID = '00000000-0000-4000-8000-00000000c1ab';
const DERIVED = 0x8000_0abc;
const PIN = { lat: 46.0, lon: -94.0 };
/** The club as one load of the club layer reads it: new objects every time, as a sync makes. */
const clubLoad = (overrides: Partial<RadioClub> = {}): RadioClub => ({
  clubId: CLUB_ID,
  graceMinutes: 45,
  stands: [
    { meshId: DERIVED, name: 'Field Blind', position: { lat: 46.001, lon: -94.001 } },
    { meshId: 1, name: 'Creek Stand', position: { lat: 46.002, lon: -94.002 } },
  ],
  areas: [{ meshId: 1, name: 'North 40' }],
  ...overrides,
});

async function phone(
  air: FakeAir,
  fixture: typeof RADIO_A,
  seed: number,
  {
    ui = <></>,
    receipts = { jitterMs: 0 },
  }: { ui?: ReactElement; receipts?: Partial<ReceiptPolicy> } = {},
) {
  const radio = new FakeRadio(fixture);
  air.attach(radio);
  const contexts: Contexts = { checkIn: null, safety: null, chat: null, board: null, radio: null };
  const chat = createChatStore();
  const mapStore = createMapDataStore();
  const rendered = await renderWithRadio(
    <>
      <Probe into={contexts} />
      <ChatFeed store={chat} />
      {ui}
    </>,
    {
      radio,
      remembered: { peripheralId: `radio-${seed}`, name: fixture.longName, pairedAt: T0 },
      seed,
      mapStore,
      club: clubLoad(),
      services: { receipts, sun: fixedSun() },
    },
  );
  /** The club layer reloads (a sync): the provider gets the club again. */
  const reload = (club = clubLoad()) => act(async () => rendered.setClub(club));
  return { ...rendered, contexts, chat, mapStore, reload };
}

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());

async function twoHunters() {
  const air = new FakeAir();
  const me = await phone(air, RADIO_A, 1, {
    ui: (
      <>
        <AskForHandSheet visible onClose={() => undefined} />
        <StillOutPrompt />
      </>
    ),
  });
  // Sam's phone sends no receipts, so our Ask for a Hand keeps retrying while we look at it.
  const other = await phone(air, RADIO_B, 2, { receipts: { burst: 0 } });
  await wait(1_000);
  expect(me.contexts.safety && other.contexts.safety).toBeTruthy();
  return { air, me, other };
}

it('keeps an Ask for a Hand, what the board heard, chat and the services through reloads', async () => {
  const { air, me, other } = await twoHunters();
  const before = { ...me.contexts };

  // Sam checks in at the Creek Stand; our board and map hear it.
  await act(async () => {
    other.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Stand, standId: 1, pin: PIN });
  });
  // Sam's text reaches our chat once.
  await act(async () => {
    sendChat(
      other.contexts.chat!,
      createChatStore(),
      groupConversation('club'),
      'Doe at the creek',
    );
  });
  await wait(2_000);
  const textOnAir = air.log.findIndex(
    (p) => p.from === RADIO_B.nodeNum && p.data.portnum === PortNum.TEXT_MESSAGE_APP,
  );
  const add = jest.spyOn(me.chat, 'add');
  // We ask for a hand.
  await act(async () => {
    me.contexts.safety!.help.ask();
  });
  await wait(1_000);
  const asked = me.contexts.safety!.help.current!;
  expect(asked.status).toBe('sending');
  const shown = () =>
    helpProgress(me.contexts.safety!.help.current!, (n) => nameOf(me.contexts.chat!, n), 'club');
  const shownBefore = shown();
  expect(me.view.getByText(shownBefore.title)).toBeTruthy();
  const heard = () => me.contexts.board!.board.all.map((m) => [m.node, m.standId]);
  expect(heard()).toEqual([[RADIO_B.nodeNum, 1]]);
  const onMap = () => me.mapStore.getSnapshot().hunters.map((h) => h.id);
  expect(onMap()).toEqual([String(RADIO_B.nodeNum)]);

  // Three syncs: on open, the Sync button, an admin's edit (a new stand).
  await me.reload();
  await me.reload();
  const edited = clubLoad({
    stands: [
      ...clubLoad().stands,
      { meshId: 2, name: 'Ridge Ladder', position: { lat: 46.003, lon: -94.003 } },
    ],
  });
  await me.reload(edited);
  await wait(1_000);

  // The services are the ones from before; only the club's views are new.
  expect(me.contexts.safety).toBe(before.safety);
  expect(me.contexts.chat).toBe(before.chat);
  expect(me.contexts.checkIn!.checkIns).toBe(before.checkIn!.checkIns);
  expect(me.contexts.board!.board).toBe(before.board!.board);
  expect(me.contexts.board!.stands).toEqual(edited.stands);
  expect(me.contexts.checkIn!.club?.stands).toEqual(edited.stands);

  // The Ask for a Hand carries on: same id, still sending, the same words on screen.
  expect(me.contexts.safety!.help.current).toMatchObject({ id: asked.id, status: 'sending' });
  expect(shown()).toEqual(shownBefore);
  expect(me.view.getByText(shownBefore.title)).toBeTruthy();
  // The board still has Sam, and so does the map.
  expect(heard()).toEqual([[RADIO_B.nodeNum, 1]]);
  expect(onMap()).toEqual([String(RADIO_B.nodeNum)]);
  expect(me.mapStore.getSnapshot().mesh.radioConnected).toBe(true);

  // A relay repeats Sam's text after the reload: it is not shown twice.
  air.rebroadcast(textOnAir);
  await wait(1_000);
  expect(me.chat.getSnapshot().filter((item) => item.kind === 'text')).toHaveLength(1);
  expect(add).not.toHaveBeenCalled();

  await me.view.unmount();
  await other.view.unmount();
});

it('keeps "Still out?" on screen through a reload, and the alert still goes when unanswered', async () => {
  const { me, other } = await twoHunters();
  const alerts: number[] = [];
  other.contexts.safety!.overdue.on('overdue', (e) => alerts.push(e.subject));
  await act(async () => {
    me.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Spot, pin: PIN });
  });
  // fixedSun: sunset 23:00 UTC; the club's 45 minutes' grace.
  await wait(Date.UTC(2026, 10, 26, 23, 45) - Date.now() + 60_000);
  expect(me.view.getByText('Still out?')).toBeTruthy();

  await me.reload();
  await wait(1_000);
  expect(me.view.getByText('Still out?')).toBeTruthy();
  expect(me.contexts.checkIn!.checkIns.current?.placement).toEqual({
    mode: CheckInMode.Spot,
    pin: PIN,
  });

  // Nobody answered: our phone tells the club.
  await wait(20 * 60_000);
  expect(alerts).toContain(RADIO_A.nodeNum);
  await me.view.unmount();
  await other.view.unmount();
});

it('announces our check-in again once when the sync renumbers its stand', async () => {
  const { me, other } = await twoHunters();
  await act(async () => {
    me.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Stand, standId: DERIVED });
  });
  await wait(1_000);
  const heardOn = () => other.contexts.safety!.board.get(RADIO_A.nodeNum)?.standId;
  expect(heardOn()).toBe(DERIVED);
  const sent: number[] = [];
  me.contexts.checkIn!.checkIns.on('change', (open) => sent.push(open!.messageId));

  const renumbered = clubLoad({
    stands: [{ meshId: 3, name: 'Field Blind', position: { lat: 46.001, lon: -94.001 } }],
    renumbered: { stands: new Map([[DERIVED, 3]]) },
  });
  await me.reload(renumbered);
  // A re-render with the same load, then the next sync (nothing renumbered): nothing more.
  await act(async () => me.setClub(renumbered));
  await me.reload(clubLoad({ stands: renumbered.stands }));
  await wait(1_000);

  expect(sent).toHaveLength(1);
  expect(heardOn()).toBe(3);
  expect(me.contexts.checkIn!.checkIns.current?.placement).toEqual({
    mode: CheckInMode.Stand,
    standId: 3,
  });
  await me.view.unmount();
  await other.view.unmount();
});

it('still starts afresh for another club, or with the radio forgotten', async () => {
  const { me } = await twoHunters();
  await act(async () => {
    me.contexts.safety!.help.ask();
    me.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Moving });
  });
  const before = { ...me.contexts };

  // Another club (another account signed in): new services, nothing of the old club's.
  await me.reload(clubLoad({ clubId: '00000000-0000-4000-8000-0000000000b1' }));
  await wait(1_000);
  expect(me.contexts.safety).not.toBe(before.safety);
  expect(me.contexts.safety!.help.current).toBeNull();
  expect(me.contexts.checkIn!.checkIns.current).toBeNull();

  // The radio forgotten: no services at all.
  await act(async () => me.contexts.radio!.forget());
  await wait(1_000);
  expect(me.contexts.safety).toBeNull();
  expect(me.contexts.checkIn).toBeNull();
  await me.view.unmount();
});
