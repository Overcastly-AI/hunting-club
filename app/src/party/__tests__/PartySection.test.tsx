import { FREE_PARTY_MAX_MEMBERS, SOLO_CHANNEL_NAME } from '@huntclub/core';
import {
  BATTERY_STALE_AFTER_MS,
  POWERED_BATTERY_LEVEL,
  TRACEROUTE_TIMEOUT_MS,
} from '@huntclub/mesh';
import { FakeRadio } from '@huntclub/mesh/testing';
import { MINUTE_MS } from '@huntclub/shared';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { inParty, radioKnows, renderParty } from '../../test-utils/partyFixtures';
import { RADIO_A, RADIO_B, RADIO_C } from '../../test-utils/radioFixtures';
import { dragSlide, layoutSlide, slideThumb } from '../../test-utils/slideGesture';
import { radioCopy } from '../../radio/copy';
import { partyCopy } from '../copy';
import { PartySection } from '../PartySection';

// Simulated time: the radio link, provisioning and the rows' clock never wait on the real one.
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const copy = partyCopy.section;
const meshCopy = radioCopy.meshSignal;
const qr = partyCopy.qr;
const startButton = () => screen.getByRole('button', { name: partyCopy.step.start });

/** Our radio, which knows Sam's and Cody's radios by name. */
const ourRadio = () => radioKnows(new FakeRadio(RADIO_A), RADIO_B, RADIO_C);

/** Lets the rows' clock (useNow) tick past `ms`. */
const pass = (ms: number) => act(() => jest.advanceTimersByTime(ms));

/** Opens Leave party and slides `dx` across its confirm. */
async function slideToLeave(dx: number) {
  await fireEvent.press(screen.getByRole('button', { name: copy.leave }));
  await layoutSlide(copy.slideToLeave);
  await dragSlide(slideThumb(), dx);
}

describe('PartySection (Club tab)', () => {
  it('with no party offers Start a party; starting one shows the Party QR code', async () => {
    await renderParty(<PartySection />);
    expect(screen.getByText(copy.empty)).toBeTruthy();
    expect(screen.queryByLabelText(qr.imageLabel)).toBeNull();

    await fireEvent.press(startButton());

    expect(await screen.findByLabelText(qr.imageLabel)).toBeTruthy();
    expect(screen.getByText(copy.waiting)).toBeTruthy();
    expect(screen.getByRole('button', { name: copy.leave })).toBeTruthy();
  });

  it('asks for a radio before starting a party, never hiding the group', async () => {
    await renderParty(<PartySection />, { radio: false });
    expect(screen.getByText(copy.title)).toBeTruthy();
    expect(screen.getByText(copy.needsRadio)).toBeTruthy();
    expect(startButton()).toBeDisabled();
  });

  it('lists each member with their name, when and how well their radio was heard, and its battery', async () => {
    const radio = ourRadio();
    await renderParty(<PartySection />, { radio, services: inParty([RADIO_B, RADIO_C]) });

    // No telemetry yet: never shown as 0%.
    expect(await screen.findByText(RADIO_B.longName)).toBeTruthy();
    // The fake radio's node list heard both at SNR 5 dB (no hop count): Strong.
    expect(screen.getAllByText('Radio heard just now · Strong · Battery unknown')).toHaveLength(2);

    radio.injectTelemetry(RADIO_B.nodeNum, { batteryLevel: 64 });
    radio.injectTelemetry(RADIO_C.nodeNum, { batteryLevel: POWERED_BATTERY_LEVEL });
    await pass(10_000);
    expect(
      screen.getByLabelText(`${RADIO_B.longName}. Radio heard just now · Strong · Battery 64%`),
    ).toBeTruthy();
    expect(screen.getByText('Radio heard just now · Strong · Charging or plugged in')).toBeTruthy();

    // A reading the radio hasn't refreshed says how old it is.
    await pass(BATTERY_STALE_AFTER_MS + MINUTE_MS);
    expect(
      screen.getByText(/Not heard for 1[01] min · Battery 64% \(1[01] min ago\)/),
    ).toBeTruthy();
    // Not heard lately: a broken link, never fewer bars.
    expect(screen.getAllByTestId('signal-not-heard')).toHaveLength(2);
  });
});

describe('PartySection (Club tab)', () => {
  it('a member opens their signal, and Check signal says when their radio did not answer', async () => {
    await renderParty(<PartySection />, { radio: ourRadio(), services: inParty([RADIO_B]) });
    await fireEvent.press(
      await screen.findByRole('button', { name: new RegExp(`^${RADIO_B.longName}\\.`) }),
    );
    expect(screen.getByText(meshCopy.sheet.title(RADIO_B.longName))).toBeTruthy();
    expect(screen.getAllByTestId('signal-heard')).toHaveLength(2); // the row and the sheet

    await fireEvent.press(screen.getByRole('button', { name: meshCopy.sheet.check }));
    expect(screen.getByRole('button', { name: meshCopy.sheet.checking })).toBeDisabled();
    await pass(TRACEROUTE_TIMEOUT_MS);
    expect(await screen.findByText(meshCopy.sheet.noAnswer(RADIO_B.longName))).toBeTruthy();
  });

  it('keeps the 3-hunter cap: a full party hides its Party QR code', async () => {
    const full = [RADIO_B, RADIO_C];
    expect(full.length + 1).toBe(FREE_PARTY_MAX_MEMBERS);
    await renderParty(<PartySection />, { radio: ourRadio(), services: inParty(full) });

    expect(await screen.findByText(qr.full(FREE_PARTY_MAX_MEMBERS))).toBeTruthy();
    expect(screen.queryByLabelText(qr.imageLabel)).toBeNull();
    expect(screen.getByText(RADIO_C.longName)).toBeTruthy();
  });

  it('a party with room keeps its Party QR code in view', async () => {
    await renderParty(<PartySection />, { radio: ourRadio(), services: inParty([RADIO_B]) });
    expect(await screen.findByLabelText(qr.imageLabel)).toBeTruthy();
  });

  it('leaves only after a full slide: the radio goes to a private channel, back to Start', async () => {
    const radio = ourRadio();
    const services = inParty([RADIO_B]);
    await renderParty(<PartySection />, { radio, services });
    await screen.findByText(RADIO_B.longName);

    await slideToLeave(120); // a partial drag snaps back
    expect(await services.partyStore.load()).not.toBeNull();
    expect(screen.getByText(copy.leaveBody)).toBeTruthy();

    await dragSlide(slideThumb(), 400);

    expect(await screen.findByText(copy.left)).toBeTruthy();
    expect(await services.partyStore.load()).toBeNull();
    await waitFor(() => expect(radio.channels[0]!.settings!.name).toBe(SOLO_CHANNEL_NAME));
    expect(startButton()).toBeEnabled();
    expect(screen.queryByLabelText(qr.imageLabel)).toBeNull();
    expect(screen.queryByText(copy.leaveBody)).toBeNull();
  });
});

describe('party words', () => {
  /** Every string in the party copy, with sample values in its templates. */
  function strings(value: unknown): string[] {
    if (typeof value === 'string') return [value];
    if (typeof value === 'function')
      return [String((value as (...a: unknown[]) => unknown)(3, '3'))];
    if (value && typeof value === 'object') return Object.values(value).flatMap(strings);
    return [];
  }

  it('never mention channels or keys', () => {
    for (const text of strings(partyCopy)) expect(text).not.toMatch(/\b(channel|key)s?\b/i);
  });
});
