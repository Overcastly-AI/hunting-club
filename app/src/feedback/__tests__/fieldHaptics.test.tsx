// Haptics on the three field actions Product approved (2026-12-17), through the one wrapper: the
// radio linking from Pair your radio, Check In slid to confirm, and Ask for a Hand slid to send.
// Nothing else plays one: not a failed link, not Check out. The same on iOS and Android.
import { FakeRadio } from '@huntclub/mesh/testing';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { checkInRadio } from '../../test-utils/checkInFixtures';
import { checkInScreenHooks, showCheckIn } from '../../test-utils/checkInScreen';
import { findNear, pairRadioHooks, renderPairRadioScreen } from '../../test-utils/pairRadio';
import { asPhoneGranted, PHONE_OSES } from '../../test-utils/platform';
import { RADIO_A } from '../../test-utils/radioFixtures';
import { safetyRadio } from '../../test-utils/safetyFixtures';
import { FakeHelp } from '../../test-utils/safetyRadioFakes';
import { activateSlide } from '../../test-utils/slideGesture';
import { slideLabel } from '../../checkin/CheckInSlide';
import { radioCopy } from '../../radio/copy';
import { AskForHandSheet } from '../../safety/components/AskForHandSheet';
import { SafetyRadioContext, type SafetyRadio } from '../../safety/SafetyRadio';
import { haptic } from '../haptics';

jest.mock('../haptics', () => ({ haptic: jest.fn() }));
jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../../test-utils/fakeBleManager').fakeBleManagerModule,
);
jest.mock(
  '../../../modules/phone-settings',
  () => jest.requireActual('../../test-utils/fakePhoneSettings').fakePhoneSettingsModule,
);

pairRadioHooks();
checkInScreenHooks();

const played = () => jest.mocked(haptic).mock.calls.map(([action]) => action);

/** Runs each test as this phone (Bluetooth and location granted), with no haptic played yet. */
function asEachPhone(os: (typeof PHONE_OSES)[number]) {
  beforeEach(() => {
    asPhoneGranted(os);
    jest.mocked(haptic).mockClear();
  });
}

/** The Ask for a Hand sheet over a radio whose request is `help`. */
async function askForHand(help: FakeHelp) {
  const radio = { ...safetyRadio(), help } as unknown as SafetyRadio;
  await render(
    <SafetyRadioContext.Provider value={radio}>
      <AskForHandSheet visible onClose={() => undefined} />
    </SafetyRadioContext.Provider>,
  );
  await activateSlide('Slide to ask for a hand');
}

describe.each(PHONE_OSES)('radio link haptics on %s', (os) => {
  asEachPhone(os);

  it('plays radioLinked once the radio links from Pair your radio', async () => {
    await renderPairRadioScreen();
    const near = await findNear();
    expect(played()).toEqual([]);
    await fireEvent.press(near);
    expect(await screen.findByText(radioCopy.link.ready)).toBeTruthy();
    expect(played()).toEqual(['radioLinked']);
  });

  it('plays nothing when the link fails', async () => {
    const radio = new FakeRadio(RADIO_A);
    jest.spyOn(radio, 'connect').mockRejectedValue(new Error('PIN'));
    await renderPairRadioScreen({ radio });
    await fireEvent.press(await findNear());
    expect(await screen.findByText(radioCopy.pair.failed)).toBeTruthy();
    expect(played()).toEqual([]);
  });
});

describe.each(PHONE_OSES)('Check In haptics on %s', (os) => {
  asEachPhone(os);

  it('plays checkedIn when Check In is slid to confirm', async () => {
    const radio = checkInRadio('club');
    await showCheckIn(radio);
    await fireEvent.press(screen.getByRole('radio', { name: /^On the move/ }));
    await activateSlide(slideLabel(false, null));
    expect(radio.checkIns.checkIn).toHaveBeenCalledTimes(1);
    expect(played()).toEqual(['checkedIn']);
  });
});

describe.each(PHONE_OSES)('Ask for a Hand haptics on %s', (os) => {
  asEachPhone(os);

  it('plays askedForHand, a light tap, when Ask for a Hand is slid to send', async () => {
    const help = new FakeHelp();
    await askForHand(help);
    expect(help.ask).toHaveBeenCalledTimes(1);
    expect(played()).toEqual(['askedForHand']);
  });

  it('plays nothing when Ask for a Hand could not start', async () => {
    const help = new FakeHelp();
    help.ask.mockImplementation(() => {
      throw new Error('not started');
    });
    await askForHand(help);
    expect(played()).toEqual([]);
  });
});
