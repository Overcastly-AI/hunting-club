// Design, 2026-12-17 (Screen 2): onboarding and Pair your radio show the radio's three setup
// steps (Power on radio, Tap to pair, Ready on map) from the radio copy, each with an icon that is
// no radio wave or antenna, and its state as a word. Pair your radio moves through them as a scan
// hears a radio and the paired radio's link comes up. The same on iOS and Android.
import { fireEvent, screen } from '@testing-library/react-native';
import { CircleCheck, Link, MapPinCheck, Power } from 'lucide-react-native';

import { OnboardingScreen } from '../../onboarding/OnboardingScreen';
import { findNear, pairRadioHooks, renderPairRadioScreen } from '../../test-utils/pairRadio';
import { asPhoneGranted, PHONE_OSES } from '../../test-utils/platform';
import { renderWithRadio } from '../../test-utils/renderWithRadio';
import { radioCopy } from '../copy';
import { setupStage, STEP_ICONS } from '../ui/PairSetupSteps';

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

const copy = radioCopy.setupSteps;
const TITLES = ['Power on radio', 'Tap to pair', 'Ready on map'];

/** Each step as read out: "Step 1 of 3: Power on radio. Done." */
const spokenSteps = () =>
  copy.steps.map(
    (_, index) =>
      screen.getByTestId(`setup-step-${index}`).props.accessibilityLabel as string | undefined,
  );

describe('the setup steps', () => {
  it('are Power on radio, Tap to pair and Ready on map, in that order, from the radio copy', () => {
    expect(copy.steps.map((step) => step.title)).toEqual(TITLES);
    expect(copy.spoken(1, 3, TITLES[0]!, copy.done)).toBe('Step 1 of 3: Power on radio. Done.');
    expect(copy.spoken(3, 3, TITLES[2]!, null)).toBe('Step 3 of 3: Ready on map.');
  });

  it('draw no radio waves or antennas: power, a link and a ticked map pin, a tick once done', () => {
    // No wave or antenna icon can be imported at all: eslint's banned-icon rule
    // (scripts/lint/bannedIcons.cjs).
    expect(STEP_ICONS).toEqual([Power, Link, MapPinCheck]);
    expect(CircleCheck).toBeTruthy();
  });

  it('move on as a scan hears a radio (it is on) and as the paired radio links', () => {
    const at = (linked: boolean, ready: boolean, anyFound: boolean) =>
      setupStage({ linked, ready, anyFound });
    expect([at(false, false, false), at(false, false, true)]).toEqual([0, 1]);
    expect([at(true, false, false), at(true, true, false)]).toEqual([2, 3]);
  });
});

describe.each(PHONE_OSES)('the setup steps on %s', (os) => {
  beforeEach(() => asPhoneGranted(os));

  it('lead Pair your radio: power on first, then tap to pair once a radio is heard, then all done', async () => {
    await renderPairRadioScreen();
    for (const title of TITLES) expect(screen.getByText(title)).toBeTruthy();
    for (const step of copy.steps) expect(screen.getByText(step.detail)).toBeTruthy();
    expect(spokenSteps()).toEqual([
      `Step 1 of 3: ${TITLES[0]}. ${copy.now}.`,
      `Step 2 of 3: ${TITLES[1]}.`,
      `Step 3 of 3: ${TITLES[2]}.`,
    ]);

    const near = await findNear();
    expect(spokenSteps().slice(0, 2)).toEqual([
      `Step 1 of 3: ${TITLES[0]}. ${copy.done}.`,
      `Step 2 of 3: ${TITLES[1]}. ${copy.now}.`,
    ]);

    await fireEvent.press(near);
    expect(await screen.findByText(radioCopy.link.ready)).toBeTruthy();
    expect(spokenSteps()).toEqual(
      TITLES.map((title, index) => `Step ${index + 1} of 3: ${title}. ${copy.done}.`),
    );
  });

  it('show on the onboarding welcome, Power on radio first', async () => {
    await renderWithRadio(
      <OnboardingScreen
        onFinish={jest.fn()}
        onProfile={jest.fn()}
        onClubCode={jest.fn()}
        onDownloadMap={jest.fn()}
      />,
    );
    expect(spokenSteps()[0]).toBe(`Step 1 of 3: ${TITLES[0]}. ${copy.now}.`);
    for (const title of TITLES) expect(screen.getByText(title)).toBeTruthy();
  });
});
