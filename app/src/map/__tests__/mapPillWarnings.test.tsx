// The map's status card names what stops texts or alerts reaching this phone (a permission or a
// phone setting), each with its one fix, and marks the pill while one is wrong.
import { conditionsReadout } from '@huntclub/shared';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { PERMISSION_BUTTONS } from '../../permissions/askPermission';
import { BLUETOOTH_PERMISSION_COPY } from '../../permissions/bluetooth';
import type { PhoneWarning } from '../../permissions/phoneWarnings';
import { radioCopy } from '../../radio/copy';
import { NOW } from '../../test-utils/mapFixtures';
import { PHONE_WARNINGS_FIXTURE } from '../../test-utils/phoneWarnings';
import { MapPill } from '../components/MapPill';

jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../../test-utils/fakeBleManager').fakeBleManagerModule,
);

const NEXT = { short: 'Sunset 5:02 pm', spoken: 'Sunset at 5:02 PM' };

function pill(warnings: readonly PhoneWarning[], open = true) {
  return render(
    <MapPill
      groupLabel="Party"
      mesh={{ radioConnected: false, radioCount: 0, lastHeardAt: null }}
      now={NOW}
      next={NEXT}
      readout={conditionsReadout({ place: null, now: NOW })}
      warnings={warnings}
      open={open}
      onToggle={jest.fn()}
      onParty={jest.fn()}
      onPairRadio={jest.fn()}
    />,
  );
}

beforeEach(() => jest.restoreAllMocks());

describe('phone warnings on the map pill', () => {
  it('marks the pill and says the warning in its spoken label, with the card closed', async () => {
    await pill(PHONE_WARNINGS_FIXTURE, false);
    expect(screen.getByTestId('pill-warning')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: new RegExp(BLUETOOTH_PERMISSION_COPY.deniedTitle) }),
    ).toBeTruthy();
  });

  it('Bluetooth refused: the card says so with Open Settings, in place of Pair your radio', async () => {
    const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await pill(PHONE_WARNINGS_FIXTURE);
    expect(screen.getByText(BLUETOOTH_PERMISSION_COPY.deniedTitle)).toBeTruthy();
    expect(screen.getByText(BLUETOOTH_PERMISSION_COPY.deniedBody)).toBeTruthy();
    expect(screen.queryByRole('button', { name: radioCopy.pair.title })).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: PERMISSION_BUTTONS.openSettings }));
    expect(open).toHaveBeenCalled();
  });

  it('nothing wrong: no mark, and Pair your radio with no radio', async () => {
    await pill([]);
    expect(screen.queryByTestId('pill-warning')).toBeNull();
    expect(screen.getByRole('button', { name: radioCopy.pair.title })).toBeTruthy();
  });
});
