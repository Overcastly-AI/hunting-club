// Owner bug (iPhone, 2026-12-05): sliding to check in went back to the map instead. In every place
// the slide lives, a drag on the thumb is the slider's: it completes, confirms, and goes nowhere.
import type { SelfPromptEvent } from '@huntclub/core';
import { CheckInMode } from '@huntclub/mesh';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import type { ReactElement } from 'react';
import { Text } from 'react-native';

import { AppStack } from '../app/_layout';
import CheckInRoute from '../app/check-in';
import { CheckInRadioContext, type CheckInRadio } from '../checkin/CheckInRadio';
import { CheckInScreen } from '../checkin/CheckInScreen';
import { CheckOutSheet, SLIDE_TO_CHECK_OUT } from '../checkin/CheckOutSheet';
import { AskForHandSheet } from '../safety/components/AskForHandSheet';
import { StillOutPrompt } from '../safety/components/StillOutPrompt';
import { HELP_NOT_STARTED } from '../safety/wording';
import { SafetyRadioContext, type SafetyRadio } from '../safety/SafetyRadio';
import { answerPermissionAlerts } from '../test-utils/alerts';
import {
  CHECK_IN_HERE,
  checkInRadio,
  checkedInRadio,
  checkingOutRadio,
} from '../test-utils/checkInFixtures';
import { placePhone } from '../test-utils/fakeMapLibre';
import { safetyRadio } from '../test-utils/safetyFixtures';
import { dragSlide, layoutSlide, slideThumb } from '../test-utils/slideGesture';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../test-utils/fakeMapLibre').fakeMapLibreModule,
);
// The root layout (for its stack) brings the app's Bluetooth stack in with it.
jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../test-utils/fakeBleManager').fakeBleManagerModule,
);
// The route's name prompt needs the profile store; it isn't what these tests are about.
jest.mock('../profile/NamePrompt', () => ({
  useNamePromptAtCheckIn: () => ({ offer: () => undefined, sheet: null }),
}));

beforeEach(() => {
  answerPermissionAlerts();
  placePhone(CHECK_IN_HERE);
});

const ON_THE_MOVE: Parameters<CheckInRadio['checkIns']['checkIn']>[0] = {
  mode: CheckInMode.Moving,
};

function withRadios(ui: ReactElement, checkIn: CheckInRadio, safety?: SafetyRadio) {
  return (
    <SafetyRadioContext.Provider value={safety ?? null}>
      <CheckInRadioContext.Provider value={checkIn}>{ui}</CheckInRadioContext.Provider>
    </SafetyRadioContext.Provider>
  );
}

/** Drags the one slide on screen, named `name`, by `dx` (after the track has its width). */
async function slide(name: string, dx: number) {
  await layoutSlide(name);
  return dragSlide(slideThumb(), dx);
}

describe('the Check In route', () => {
  async function openCheckIn(radio: CheckInRadio) {
    await renderRouter(
      {
        _layout: () => withRadios(<AppStack />, radio),
        index: () => <Text>Map screen</Text>,
        'check-in': CheckInRoute,
      },
      { initialUrl: '/check-in' },
    );
    await screen.findByText('Slide to check in');
  }

  it('turns the stack swipe-back off, so iOS cannot take the slide as Back', async () => {
    await openCheckIn(checkInRadio('party'));
    // react-native-screens' stack item for this route, as the native stack draws it.
    const stackItems = screen.container.queryAll((node) => node.props.gestureEnabled !== undefined);
    expect(stackItems.map((item) => item.props.gestureEnabled)).toContain(false);
  });

  it('checks in with a drag across and stays on Check In', async () => {
    const radio = checkInRadio('party');
    await openCheckIn(radio);
    await fireEvent.press(await screen.findByRole('radio', { name: /^On the move/ }));
    const { keptWhenAsked } = await slide('Slide to check in', 400);
    expect(keptWhenAsked).toBe(true);
    expect(radio.checkIns.checkIn).toHaveBeenCalledTimes(1);
    expect(screen).toHavePathname('/check-in');
  });
});

describe('a drag on the thumb belongs to the slide in every host', () => {
  it('Check In screen: checks in, and does not close', async () => {
    const radio = checkInRadio('party');
    const onClose = jest.fn();
    await render(withRadios(<CheckInScreen onClose={onClose} />, radio));
    await fireEvent.press(await screen.findByRole('radio', { name: /^On the move/ }));
    await slide('Slide to check in', 400);
    expect(radio.checkIns.checkIn).toHaveBeenCalledWith(ON_THE_MOVE);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Check In screen: a partial drag snaps back and sends nothing', async () => {
    const radio = checkInRadio('party');
    await render(withRadios(<CheckInScreen onClose={jest.fn()} />, radio));
    await fireEvent.press(await screen.findByRole('radio', { name: /^On the move/ }));
    await slide('Slide to check in', 120);
    expect(radio.checkIns.checkIn).not.toHaveBeenCalled();
  });

  it('Check Out sheet: checks out, then closes itself once it has gone', async () => {
    const { radio, deliver } = checkingOutRadio();
    const onClose = jest.fn();
    await render(withRadios(<CheckOutSheet radio={radio} visible onClose={onClose} />, radio));
    await slide(SLIDE_TO_CHECK_OUT, 400);
    expect(radio.checkIns.checkOut).toHaveBeenCalledTimes(1);
    // Closed by its own confirm, once checked out: not taken over by a swipe.
    expect(onClose).not.toHaveBeenCalled();
    await deliver({ status: 'sent' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Check Out sheet: a partial drag does not check out or close', async () => {
    const radio = checkedInRadio('party', ON_THE_MOVE);
    const onClose = jest.fn();
    await render(withRadios(<CheckOutSheet radio={radio} visible onClose={onClose} />, radio));
    await slide(SLIDE_TO_CHECK_OUT, 120);
    expect(radio.checkIns.checkOut).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('"Still out?": checks out', async () => {
    const prompt: SelfPromptEvent = { overdueAt: 0, alertAt: 10 * 60_000 };
    const radio = checkedInRadio('party', ON_THE_MOVE);
    await render(withRadios(<StillOutPrompt />, radio, safetyRadio(prompt)));
    await slide(SLIDE_TO_CHECK_OUT, 400);
    expect(radio.checkIns.checkOut).toHaveBeenCalledTimes(1);
  });
});

describe('a drag on the thumb belongs to the slide in every host', () => {
  it('Ask for a Hand: sends with a full drag, not with a partial one, and stays open', async () => {
    const safety = safetyRadio();
    const onClose = jest.fn();
    await render(
      withRadios(<AskForHandSheet visible onClose={onClose} />, checkInRadio('party'), safety),
    );
    await slide('Slide to ask for a hand', 120);
    expect(safety.help.ask).not.toHaveBeenCalled();
    await dragSlide(slideThumb(), 400);
    expect(safety.help.ask).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Ask for a Hand: a slide that cannot start one never crashes; it says so calmly', async () => {
    const safety = safetyRadio();
    jest.mocked(safety.help.ask).mockImplementation(() => {
      throw new Error('no radio');
    });
    await render(
      withRadios(<AskForHandSheet visible onClose={jest.fn()} />, checkInRadio('party'), safety),
    );
    await slide('Slide to ask for a hand', 400);
    expect(safety.help.ask).toHaveBeenCalledTimes(1);
    expect(screen.getByText(HELP_NOT_STARTED)).toBeTruthy();
    // The slide is still there to try again.
    expect(screen.getByText('Slide to ask for a hand')).toBeTruthy();
  });
});
