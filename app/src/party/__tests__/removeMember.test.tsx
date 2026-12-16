// The party list on the Club tab: a member whose radio has gone quiet can be removed, alike on iOS
// and Android, and leaving while the radio cannot take it says the radio finishes at connect.
import { MemoryPartyStore, PARTY_MEMBER_GONE_MS } from '@huntclub/core';
import { FakeRadio } from '@huntclub/mesh/testing';
import { HOUR_MS, MINUTE_MS } from '@huntclub/shared';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { hitHeight } from '../../test-utils/a11yAudit';
import { inParty, partyOf, radioKnows, renderParty } from '../../test-utils/partyFixtures';
import { PHONE_OSES, asPhone } from '../../test-utils/platform';
import { RADIO_A, RADIO_B, RADIO_C } from '../../test-utils/radioFixtures';
import { dragSlide, layoutSlide, slideThumb } from '../../test-utils/slideGesture';
import { sizes } from '../../theme';
import { partyCopy } from '../copy';
import { PartySection } from '../PartySection';

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const copy = partyCopy.section;
const goneWords = copy.gone(PARTY_MEMBER_GONE_MS / HOUR_MS);
const removeButtons = (name: string) =>
  screen.queryAllByRole('button', { name: copy.removeLabel(name) });

/** Our party: Sam (RADIO_B) heard just now, Cody (RADIO_C) not heard since before the cut-off. */
function samHereCodyGone() {
  const party = partyOf([RADIO_B, RADIO_C]);
  party.members[1]!.lastHeard = Date.now() - PARTY_MEMBER_GONE_MS - MINUTE_MS;
  const partyStore = new MemoryPartyStore(party);
  return { partyStore, partyConfig: { discoveryMs: 0 } };
}

describe.each(PHONE_OSES)('Remove from party (%s)', (os) => {
  it('is offered only for a member who has gone, a tap target tall, and asks once more', async () => {
    asPhone(os);
    const services = samHereCodyGone();
    const radio = radioKnows(new FakeRadio(RADIO_A), RADIO_B, RADIO_C);
    await renderParty(<PartySection />, { radio, services });
    await screen.findByText(RADIO_C.longName);

    expect(screen.getAllByText(goneWords)).toHaveLength(1);
    expect(removeButtons(RADIO_B.longName)).toHaveLength(0);
    const [remove] = removeButtons(RADIO_C.longName);
    expect(hitHeight(remove!)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    // Sam and us: room for one more, so the Party QR code shows.
    expect(screen.getByLabelText(partyCopy.qr.imageLabel)).toBeTruthy();

    await fireEvent.press(remove!);
    expect(screen.getByText(copy.removeTitle(RADIO_C.longName))).toBeTruthy();
    expect(screen.getByText(copy.removeBody(RADIO_C.longName))).toBeTruthy();
    await fireEvent.press(removeButtons(RADIO_C.longName).at(-1)!);

    expect(screen.queryByText(RADIO_C.longName)).toBeNull();
    expect(screen.queryByText(goneWords)).toBeNull();
    expect(screen.getByText(RADIO_B.longName)).toBeTruthy();
    expect((await services.partyStore.load())!.members.map((m) => m.node)).toEqual([
      RADIO_B.nodeNum,
    ]);
  });
});

describe('Leave party with a radio that does not take it', () => {
  it('leaves on the phone and says the radio finishes leaving when it connects', async () => {
    const radio = radioKnows(new FakeRadio(RADIO_A), RADIO_B);
    const services = inParty([RADIO_B]);
    await renderParty(<PartySection />, { radio, services });
    await screen.findByText(RADIO_B.longName);
    radio.queueStatusRes = 1;

    await fireEvent.press(screen.getByRole('button', { name: copy.leave }));
    await layoutSlide(copy.slideToLeave);
    await dragSlide(slideThumb(), 400);
    // The radio is given its tries (and a reboot's wait) before the phone stops waiting on it.
    await act(() => jest.advanceTimersByTimeAsync(60_000));

    expect(await screen.findByText(copy.leftRadioLater)).toBeTruthy();
    expect(await services.partyStore.load()).toMatchObject({ leaving: true });
    expect(screen.getByRole('button', { name: partyCopy.step.start })).toBeEnabled();
  });
});
