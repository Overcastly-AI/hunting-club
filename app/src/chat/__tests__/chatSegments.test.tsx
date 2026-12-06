// Chat in a club: the Party segment shows only while a party exists inside the club. With none,
// the radio has no party channel, so a Party message would go nowhere (field audit R9).
import type { PartyService, PartyServiceEvents, PartyView } from '@huntclub/core';
import { Emitter } from '@huntclub/mesh';
import { act, render, screen } from '@testing-library/react-native';

import { PartyRadioContext } from '../../party/PartyRadio';
import { fakeChatRadio } from '../../test-utils/chatFixtures';
import { ChatRadioContext } from '../ChatRadio';
import { ChatScreen } from '../ChatScreen';
import { SEGMENT_LABELS } from '../model';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() } }));

const PARTY: PartyView = {
  id: 'party1',
  role: 'creator',
  joinedAt: 0,
  members: [],
  size: 1,
  isFull: false,
  refused: [],
  overCapacity: false,
};

/** The party service as Chat reads it: the current party and its changes. */
class FakeParty extends Emitter<PartyServiceEvents> {
  constructor(public current: PartyView | null) {
    super();
  }
  set(view: PartyView | null) {
    this.current = view;
    this.emit('change', view);
  }
}

async function clubChat(party: FakeParty) {
  await render(
    <ChatRadioContext.Provider value={{ ...fakeChatRadio(), audience: 'club' }}>
      <PartyRadioContext.Provider value={party as unknown as PartyService}>
        <ChatScreen opening={{ group: 'party' }} />
      </PartyRadioContext.Provider>
    </ChatRadioContext.Provider>,
  );
}

const tabs = () =>
  [SEGMENT_LABELS.club, SEGMENT_LABELS.party, SEGMENT_LABELS.direct].filter(
    (label) => screen.queryByRole('tab', { name: label }) !== null,
  );

describe('Chat segments in a club', () => {
  it('has no Party segment while the club has no party, and opens Whole club instead', async () => {
    await clubChat(new FakeParty(null));
    expect(tabs()).toEqual([SEGMENT_LABELS.club, SEGMENT_LABELS.direct]);
    expect(screen.getByRole('tab', { name: SEGMENT_LABELS.club, selected: true })).toBeTruthy();
  });

  it('shows Party while a party exists inside the club, and drops it when the party ends', async () => {
    const party = new FakeParty(PARTY);
    await clubChat(party);
    expect(tabs()).toEqual([SEGMENT_LABELS.club, SEGMENT_LABELS.party, SEGMENT_LABELS.direct]);
    expect(screen.getByRole('tab', { name: SEGMENT_LABELS.party, selected: true })).toBeTruthy();

    await act(async () => party.set(null));
    expect(tabs()).toEqual([SEGMENT_LABELS.club, SEGMENT_LABELS.direct]);
    expect(screen.getByRole('tab', { name: SEGMENT_LABELS.club, selected: true })).toBeTruthy();
  });
});
