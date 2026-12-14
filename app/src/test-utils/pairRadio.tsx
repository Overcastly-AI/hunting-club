import { FakeRadio } from '@huntclub/mesh/testing';
import { fireEvent, screen } from '@testing-library/react-native';

import { radioCopy } from '../radio/copy';
import { PairRadioScreen } from '../radio/ui/PairRadioScreen';
import { fakeBle } from './fakeBleManager';
import { resetPhoneSettings } from './fakePhoneSettings';
import { RADIO_A } from './radioFixtures';
import { renderWithRadio } from './renderWithRadio';
import { resetBluetoothForTests } from './resetBluetooth';

/** A radio in range, as a Bluetooth scan finds it. */
export const NEAR_RADIO = { id: 'NEAR', rssi: -55, advertising: { localName: 'Near radio' } };

/** The hooks every Pair a radio test file runs: Bluetooth and the phone's settings reset. */
export function pairRadioHooks() {
  beforeEach(() => {
    jest.restoreAllMocks();
    // React Native's Linking methods are jest.fn()s already: a spy on one keeps earlier tests' calls.
    jest.clearAllMocks();
    resetBluetoothForTests();
    resetPhoneSettings();
  });
}

/** The Pair a radio screen over `radio`; with `skippable`, it offers Skip. */
export async function renderPairRadioScreen({
  radio = new FakeRadio(RADIO_A),
  skippable = false,
} = {}) {
  const onDone = jest.fn();
  const onSkip = jest.fn();
  const { store } = await renderWithRadio(
    <PairRadioScreen onDone={onDone} {...(skippable ? { onSkip } : {})} />,
    { radio },
  );
  return { store, onDone, onSkip };
}

export const pressButton = (name: string | RegExp) =>
  fireEvent.press(screen.getByRole('button', { name }));

/** Finds radios and waits for Near radio's row. */
export async function findNear() {
  fakeBle.scanResults = [NEAR_RADIO];
  await pressButton(radioCopy.pair.findRadios);
  return screen.findByRole('button', { name: /^Connect Near radio/ });
}
