import { CheckInMode } from '@huntclub/mesh';
import { FakeAir, FakeRadio } from '@huntclub/mesh/testing';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { useContext, useEffect } from 'react';

import { ChatRadioContext, nameOf, sendChat, type ChatRadio } from '../../chat/ChatRadio';
import { connectChat } from '../../chat/chatReceive';
import { createChatStore, groupConversation } from '../../chat/model';
import { deliveryText } from '../../chat/wording';
import { CheckInRadioContext, type CheckInRadio } from '../../checkin/CheckInRadio';
import { createMapDataStore } from '../../map/dataSource';
import { MAP_UPDATE_INTERVAL_MS } from '../../map/pace';
import { SafetyRadioContext, type SafetyRadio } from '../../safety/SafetyRadio';
import { helpProgress } from '../../safety/wording';
import { RADIO_A, RADIO_B } from '../../test-utils/radioFixtures';
import { renderWithRadio } from '../../test-utils/renderWithRadio';
import { radioCopy } from '../copy';
import { useRadio } from '../RadioProvider';
import { RadioStatus } from '../ui/RadioStatus';

const REMEMBERED = { peripheralId: 'AA:BB:CC:DD:EE:FF', name: 'Meshtastic 3c4d', pairedAt: 1 };

type Contexts = {
  checkIn: CheckInRadio | null;
  safety: SafetyRadio | null;
  chat: ChatRadio | null;
};

/** Captures what the screens would get from the provider. */
function Probe({ onChange }: { onChange: (contexts: Contexts) => void }) {
  const checkIn = useContext(CheckInRadioContext);
  const safety = useContext(SafetyRadioContext);
  const chat = useContext(ChatRadioContext);
  useEffect(() => {
    onChange({ checkIn, safety, chat });
  }, [onChange, checkIn, safety, chat]);
  return null;
}

async function renderPhone(
  radio: FakeRadio,
  seed: number,
  remembered: typeof REMEMBERED | null = REMEMBERED,
) {
  const contexts: Contexts = { checkIn: null, safety: null, chat: null };
  const mapStore = createMapDataStore();
  const phone = await renderWithRadio(
    <>
      <RadioStatus />
      <Probe onChange={(next) => Object.assign(contexts, next)} />
    </>,
    { radio, remembered, seed, mapStore, services: { receipts: { jitterMs: 0 } } },
  );
  return { ...phone, contexts, mapStore };
}

describe('RadioProvider', () => {
  it('reconnects to the remembered radio and shows its status', async () => {
    const { background } = await renderPhone(new FakeRadio(RADIO_A), 1);

    expect(await screen.findByText(radioCopy.link.ready)).toBeTruthy();
    expect(screen.getByText(RADIO_A.longName)).toBeTruthy();
    expect(background.running).toBe(true);
  });

  it('gives the screens no radio when none is remembered', async () => {
    const { contexts } = await renderPhone(new FakeRadio(RADIO_A), 1, null);

    expect(await screen.findByText(radioCopy.link.none)).toBeTruthy();
    expect(contexts).toEqual({ checkIn: null, safety: null, chat: null });
  });

  it('refuses to be used outside the provider', () => {
    function Orphan() {
      useRadio();
      return null;
    }
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    return expect(render(<Orphan />)).rejects.toThrow(/inside <RadioProvider>/);
  });
});

type Phone = Awaited<ReturnType<typeof renderPhone>>;

/** Two phones on one mesh (FakeAir), each with its radio's contexts up. */
async function twoPhonesOnOneMesh(): Promise<[Phone, Phone]> {
  const a = new FakeRadio(RADIO_A);
  const b = new FakeRadio(RADIO_B);
  new FakeAir().attach(a, b);
  const phoneA = await renderPhone(a, 1);
  const phoneB = await renderPhone(b, 2);
  await waitFor(() => {
    expect(phoneA.contexts.checkIn && phoneB.contexts.checkIn).toBeTruthy();
    expect(phoneA.contexts.chat?.client.myNodeNum).toBe(RADIO_A.nodeNum);
    expect(phoneB.contexts.chat?.client.myNodeNum).toBe(RADIO_B.nodeNum);
  });
  return [phoneA, phoneB];
}

/** Phone A checks in On the move; phone B's map shows it, never phone A's own map. */
async function checkInShowsOnTheOtherMap(phoneA: Phone, phoneB: Phone): Promise<void> {
  const pin = { lat: 40.79, lon: -77.86 };
  await act(async () => {
    phoneA.contexts.checkIn!.checkIns.checkIn({ mode: CheckInMode.Moving, pin });
  });
  // The map redraws at most once a second (map/pace.ts): within two.
  await waitFor(
    () =>
      expect(phoneB.mapStore.getSnapshot().hunters).toEqual([
        expect.objectContaining({
          id: String(RADIO_A.nodeNum),
          place: { kind: 'moving' },
          position: pin,
        }),
      ]),
    { timeout: 2 * MAP_UPDATE_INTERVAL_MS },
  );
  expect(phoneA.mapStore.getSnapshot().hunters).toEqual([]);
}

/** Ask for a Hand: phone B's receipt turns it into "Seen by Sam radio". */
async function askForHandIsSeen(phoneA: Phone): Promise<void> {
  const safetyA = phoneA.contexts.safety!;
  await act(async () => {
    safetyA.help.ask();
  });
  await waitFor(() => {
    const state = safetyA.help.current!;
    const nameOfA = (node: number) => nameOf(phoneA.contexts.chat!, node);
    expect(helpProgress(state, nameOfA, 'party', true).title).toBe(`Seen by ${RADIO_B.longName}`);
  });
}

/** Chat to the party: "Delivered to 1 of 1" once phone B's receipt comes back. */
async function chatIsDelivered(phoneA: Phone): Promise<() => void> {
  const chatStore = createChatStore();
  const stopChat = connectChat(phoneA.contexts.chat!, chatStore); // what ChatConnector does in the app
  await act(async () => {
    sendChat(phoneA.contexts.chat!, chatStore, groupConversation('party'), 'Seeing deer');
  });
  await waitFor(() => {
    const [sent] = chatStore.getSnapshot();
    expect(sent?.kind === 'text' && deliveryText(sent)).toBe('Delivered to 1 of 1');
  });

  stopChat();
  return stopChat;
}

describe('two phones on one mesh (FakeAir)', () => {
  it('shows a check-in on the other map, gets "Seen by" for Ask for a Hand and delivers chat', async () => {
    const [phoneA, phoneB] = await twoPhonesOnOneMesh();
    await checkInShowsOnTheOtherMap(phoneA, phoneB);
    await askForHandIsSeen(phoneA);
    const stopChat = await chatIsDelivered(phoneA);

    stopChat();
    await phoneA.view.unmount();
    await phoneB.view.unmount();
  });
});
