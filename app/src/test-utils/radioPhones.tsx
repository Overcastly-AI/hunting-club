/**
 * Phones with the app's whole radio stack (RadioProvider and every service) over one simulated
 * mesh (FakeAir), for the radio lifecycle tests: club reloads, link drops, relaunches, club
 * switches. Each phone exposes what its screens get from the provider.
 */
import type { PartyService, PartyStore, ReceiptPolicy, SafetyStore } from '@huntclub/core';
import { T0, fixedSun } from '@huntclub/core/testing';
import { FakeAir, FakeRadio } from '@huntclub/mesh/testing';
import { act } from '@testing-library/react-native';
import { useContext, useEffect, type ReactElement } from 'react';

import { BoardRadioContext, type BoardRadio } from '../board/BoardRadio';
import { ChatRadioContext, type ChatRadio } from '../chat/ChatRadio';
import { connectChat } from '../chat/chatReceive';
import { createChatStore } from '../chat/model';
import { CheckInRadioContext, type CheckInRadio } from '../checkin/CheckInRadio';
import { createMapDataStore } from '../map/dataSource';
import { PartyRadioContext } from '../party/PartyRadio';
import { useRadio, type RadioContextValue } from '../radio/RadioProvider';
import type { RadioClub } from '../radio/radioServicesOptions';
import { sqliteSafetyStore } from '../db/safetyStore';
import { createAlertStore, type AlertStore } from '../safety/alerts';
import { AskForHandSheet } from '../safety/components/AskForHandSheet';
import { StillOutPrompt } from '../safety/components/StillOutPrompt';
import { SafetyRadioContext, connectSafetyAlerts, type SafetyRadio } from '../safety/SafetyRadio';
import { createMigratedTestDatabase } from './nodeSqlite';
import { RADIO_A, RADIO_B } from './radioFixtures';
import { renderWithRadio } from './renderWithRadio';

export type Contexts = {
  checkIn: CheckInRadio | null;
  safety: SafetyRadio | null;
  chat: ChatRadio | null;
  board: BoardRadio | null;
  party: PartyService | null;
  radio: RadioContextValue | null;
};

/** Captures what the screens get from the provider. */
function Probe({ into }: { into: Contexts }) {
  const checkIn = useContext(CheckInRadioContext);
  const safety = useContext(SafetyRadioContext);
  const chat = useContext(ChatRadioContext);
  const board = useContext(BoardRadioContext);
  const party = useContext(PartyRadioContext);
  const radio = useRadio();
  useEffect(() => {
    Object.assign(into, { checkIn, safety, chat, board, party, radio });
  }, [into, checkIn, safety, chat, board, party, radio]);
  return null;
}

/** What ChatConnector does in the app: feeds the chat while there is a radio. */
function ChatFeed({ store }: { store: ReturnType<typeof createChatStore> }) {
  const radio = useContext(ChatRadioContext);
  useEffect(() => (radio ? connectChat(radio, store) : undefined), [radio, store]);
  return null;
}

/**
 * What SafetyLayer does in the app: others' Ask for a Hand and overdue alerts into the phone's
 * alert store (one per app launch, as the app's module store is).
 */
function AlertFeed({ store }: { store: AlertStore }) {
  const radio = useContext(SafetyRadioContext);
  useEffect(() => (radio ? connectSafetyAlerts(radio, store) : undefined), [radio, store]);
  return null;
}

/** Advances fake time inside act(). */
export const wait = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

export const CLUB_ID = '00000000-0000-4000-8000-00000000c1ab';
export const DERIVED = 0x8000_0abc;
export const PIN = { lat: 46.0, lon: -94.0 };
/** fixedSun(): sunset 23:00 UTC; the club's 45 minutes' grace (clubLoad). */
export const CLUB_DEADLINE = Date.UTC(2026, 10, 26, 23, 45);

/** The club as one load of the club layer reads it: new objects every time, as a sync makes. */
export const clubLoad = (overrides: Partial<RadioClub> = {}): RadioClub => ({
  clubId: CLUB_ID,
  graceMinutes: 45,
  stands: [
    { meshId: DERIVED, name: 'Field Blind', position: { lat: 46.001, lon: -94.001 } },
    { meshId: 1, name: 'Creek Stand', position: { lat: 46.002, lon: -94.002 } },
  ],
  zones: [{ meshId: 1, name: 'North 40' }],
  ...overrides,
});

export type PhoneOptions = {
  ui?: ReactElement;
  receipts?: Partial<ReceiptPolicy>;
  /** The signed-in account's club; null for a free party. Default: clubLoad(). */
  club?: RadioClub | null;
  /** Where the safety state is kept (the app: SQLite); shared to relaunch the same phone. */
  safetyStore?: SafetyStore;
  /** Where the party is kept (the app: SQLite and secure storage). Default: in memory. */
  partyStore?: PartyStore;
  /** The phone's radio, to relaunch the app with the radio it already has. */
  radio?: FakeRadio;
};

/** The app on one phone, with the radio paired and remembered. */
export async function phone(
  air: FakeAir,
  fixture: typeof RADIO_A,
  seed: number,
  {
    ui = <></>,
    receipts = { jitterMs: 0 },
    club = clubLoad(),
    radio: existing,
    // Where the safety state and the party are kept, when the test gives them.
    ...stores
  }: PhoneOptions = {},
) {
  const radio = existing ?? new FakeRadio(fixture);
  if (!existing) air.attach(radio);
  const contexts: Contexts = {
    checkIn: null,
    safety: null,
    chat: null,
    board: null,
    party: null,
    radio: null,
  };
  const chat = createChatStore();
  const alerts = createAlertStore();
  const mapStore = createMapDataStore();
  const rendered = await renderWithRadio(
    <>
      <Probe into={contexts} />
      <ChatFeed store={chat} />
      <AlertFeed store={alerts} />
      {ui}
    </>,
    {
      radio,
      remembered: { peripheralId: `radio-${seed}`, name: fixture.longName, pairedAt: T0 },
      seed,
      mapStore,
      ...(club ? { club } : {}),
      services: { receipts, sun: fixedSun(), ...stores },
    },
  );
  /** The club layer reloads (a sync), or the account changes: the provider gets the club again. */
  const reload = (next: RadioClub | null = clubLoad()) =>
    act(async () => rendered.setClub(next ?? undefined));
  return { ...rendered, contexts, chat, alerts, mapStore, reload };
}

/** A phone as `phone` (and twoHunters) makes it. */
export type RadioPhone = Awaited<ReturnType<typeof phone>>;

/** The safety state in SQLite on a fresh phone's database, as the app keeps it. */
export const freshSqliteSafetyStore = async () =>
  sqliteSafetyStore(await createMigratedTestDatabase());

/** Our phone shows Ask for a Hand and "Still out?". */
export const SAFETY_UI = (
  <>
    <AskForHandSheet visible onClose={() => undefined} />
    <StillOutPrompt />
  </>
);

/**
 * Us (Jake, with the safety UI on screen) and Sam in the club. Sam's phone sends no receipts, so
 * our Ask for a Hand keeps retrying while we look at it.
 */
export async function twoHunters(mine: PhoneOptions = {}) {
  const air = new FakeAir();
  const me = await phone(air, RADIO_A, 1, { ui: SAFETY_UI, ...mine });
  const other = await phone(air, RADIO_B, 2, {
    receipts: { burst: 0 },
    ...(mine.club !== undefined ? { club: mine.club } : {}),
  });
  await wait(1_000);
  expect(me.contexts.safety && other.contexts.safety).toBeTruthy();
  return { air, me, other };
}
