/**
 * A club reload (opening the app, the Sync button, an admin's edit) on the same radio link: the
 * radio services live on (RadioServices.setClub), so nothing in the field is lost. Two phones
 * over one simulated mesh (FakeAir), each with the app's whole radio stack.
 */
import { MemorySafetyStore } from '@huntclub/core';
import { T0 } from '@huntclub/core/testing';
import { CheckInMode, Protobufs } from '@huntclub/mesh';
import { act } from '@testing-library/react-native';

import { nameOf, sendChat } from '../../chat/ChatRadio';
import { createChatStore, groupConversation } from '../../chat/model';
import { helpProgress } from '../../safety/wording';
import { RADIO_A, RADIO_B } from '../../test-utils/radioFixtures';
import {
  CLUB_DEADLINE,
  DERIVED,
  PIN,
  clubLoad,
  phone,
  type RadioPhone,
  twoHunters,
  wait,
} from '../../test-utils/radioPhones';

const { PortNum } = Protobufs.Portnums;

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());

type Hunters = Awaited<ReturnType<typeof twoHunters>>;

/**
 * Sam checks in at the Creek Stand (our board and map hear it) and texts the club; returns where
 * his text is in the air's log.
 */
async function samChecksInAndTexts({ air, other }: Hunters) {
  await act(async () => {
    other.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Stand, standId: 1, pin: PIN });
  });
  await act(async () => {
    sendChat(
      other.contexts.chat!,
      createChatStore(),
      groupConversation('club'),
      'Doe at the creek',
    );
  });
  await wait(2_000);
  return air.log.findIndex(
    (p) => p.from === RADIO_B.nodeNum && p.data.portnum === PortNum.TEXT_MESSAGE_APP,
  );
}

/** What our phone shows: the Ask for a Hand's words, the board's check-ins and the map's hunters. */
const shownOn = (me: RadioPhone) => ({
  help: () =>
    helpProgress(
      me.contexts.safety!.help.current!,
      (n) => nameOf(me.contexts.chat!, n),
      'club',
      true,
    ),
  heard: () => me.contexts.board!.board.all.map((m) => [m.node, m.standId]),
  onMap: () => me.mapStore.getSnapshot().hunters.map((h) => h.id),
});

/** Three syncs: on open, the Sync button, an admin's edit (a new stand); returns the edited load. */
async function threeReloads(me: RadioPhone) {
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
  return edited;
}

it('keeps an Ask for a Hand, what the board heard, chat and the services through reloads', async () => {
  const hunters = await twoHunters();
  const { air, me, other } = hunters;
  const before = { ...me.contexts };
  const textOnAir = await samChecksInAndTexts(hunters);
  const add = jest.spyOn(me.chat, 'add');
  // We ask for a hand.
  await act(async () => {
    me.contexts.safety!.help.ask();
  });
  await wait(1_000);
  const asked = me.contexts.safety!.help.current!;
  expect(asked.status).toBe('sending');
  const shown = shownOn(me);
  const shownBefore = shown.help();
  expect(me.view.getByText(shownBefore.title)).toBeTruthy();
  expect(shown.heard()).toEqual([[RADIO_B.nodeNum, 1]]);
  expect(shown.onMap()).toEqual([String(RADIO_B.nodeNum)]);

  const edited = await threeReloads(me);

  // The services are the ones from before; only the club's views are new.
  expect(me.contexts.safety).toBe(before.safety);
  expect(me.contexts.chat).toBe(before.chat);
  expect(me.contexts.checkIn!.checkIns).toBe(before.checkIn!.checkIns);
  expect(me.contexts.board!.board).toBe(before.board!.board);
  expect(me.contexts.board!.stands).toEqual(edited.stands);
  expect(me.contexts.checkIn!.club?.stands).toEqual(edited.stands);

  // The Ask for a Hand carries on: same id, still sending, the same words on screen.
  expect(me.contexts.safety!.help.current).toMatchObject({ id: asked.id, status: 'sending' });
  expect(shown.help()).toEqual(shownBefore);
  expect(me.view.getByText(shownBefore.title)).toBeTruthy();
  // The board still has Sam, and so does the map.
  expect(shown.heard()).toEqual([[RADIO_B.nodeNum, 1]]);
  expect(shown.onMap()).toEqual([String(RADIO_B.nodeNum)]);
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
  await wait(CLUB_DEADLINE - Date.now() + 60_000);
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

it('a sync that renumbers our stand before the radio is ready does not stop the app (build 9 audit)', async () => {
  const safetyStore = new MemorySafetyStore();
  const { air, me, other } = await twoHunters({ safetyStore });
  await act(async () => {
    me.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Stand, standId: DERIVED });
  });
  await wait(1_000);
  const heardOn = () => other.contexts.safety!.board.get(RADIO_A.nodeNum)?.standId;
  expect(heardOn()).toBe(DERIVED);

  // The app is opened again; the radio has not answered the handshake yet (no node number).
  await me.view.unmount();
  const radio = me.radio;
  const write = radio.write.bind(radio);
  const held: Uint8Array[] = [];
  radio.write = async (bytes) => void held.push(bytes);
  const again = await phone(air, RADIO_A, 11, { safetyStore, radio });
  await wait(1_000);
  const checkIns = again.contexts.checkIn!.checkIns;
  expect(checkIns.current?.placement).toEqual({ mode: CheckInMode.Stand, standId: DERIVED });

  // The club sync on open renumbers the stand: RadioProvider hands it over in an effect, where a
  // throw (an app message with no sender) stopped the whole app.
  await again.reload(
    clubLoad({
      stands: [{ meshId: 3, name: 'Field Blind', position: { lat: 46.001, lon: -94.001 } }],
      renumbered: { stands: new Map([[DERIVED, 3]]) },
    }),
  );
  expect(checkIns.current?.placement).toEqual({ mode: CheckInMode.Stand, standId: 3 });
  expect(heardOn()).toBe(DERIVED);

  // The radio answers: the check-in goes out under the stand's new id.
  radio.write = write;
  for (const bytes of held.splice(0)) await act(() => write(bytes));
  await wait(2_000);
  expect(heardOn()).toBe(3);
  await again.view.unmount();
  await other.view.unmount();
});
