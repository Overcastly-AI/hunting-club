// The map's status card names what stops texts or alerts reaching this phone (a permission or a
// phone setting), each with its one fix, and marks the pill while one is wrong.
import { conditionsReadout } from '@huntclub/shared';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking, StyleSheet } from 'react-native';

import { PERMISSION_BUTTONS } from '../../permissions/askPermission';
import { BLUETOOTH_PERMISSION_COPY } from '../../permissions/bluetooth';
import type { PhoneWarning } from '../../permissions/phoneWarnings';
import { radioCopy } from '../../radio/copy';
import { heardUnasked, listenForAnnouncements } from '../../test-utils/announced';
import { NOW } from '../../test-utils/mapFixtures';
import { PHONE_WARNINGS_FIXTURE } from '../../test-utils/phoneWarnings';
import { asPhone } from '../../test-utils/platform';
import { MapPill } from '../components/MapPill';

jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../../test-utils/fakeBleManager').fakeBleManagerModule,
);

const NEXT = { short: 'Sunset 5:02 pm', spoken: 'Sunset at 5:02 PM' };

type PillProps = Parameters<typeof MapPill>[0];

const pillOf = (warnings: readonly PhoneWarning[], open = true, more: Partial<PillProps> = {}) => (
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
    {...more}
  />
);

const pill = (warnings: readonly PhoneWarning[], open = true) => render(pillOf(warnings, open));

/** The mesh last heard `minutes` ago, at `now`. */
const heardAgo = (minutes: number, now = NOW): Partial<PillProps> => ({
  mesh: { radioConnected: true, radioCount: 2, lastHeardAt: NOW - minutes * 60_000 },
  now,
});

describe('the pill read out', () => {
  // Audit 2026-12-13: a live region on the pill read it again each minute its time moved on
  // (Android), and VoiceOver never heard it.
  it.each(['ios', 'android'] as const)(
    'on %s: a quiet mesh and a new warning are read out once, not as the minutes tick',
    async (os) => {
      asPhone(os);
      const announce = listenForAnnouncements();
      const view = await render(pillOf([], false, heardAgo(15)));
      expect(heardUnasked(view.container, announce)).toEqual(['No radios heard for 15 min']);
      await view.rerender(pillOf([], false, heardAgo(15, NOW + 60_000)));
      expect(heardUnasked(view.container, announce)).toEqual(['No radios heard for 15 min']);
      await view.rerender(pillOf(PHONE_WARNINGS_FIXTURE, false, heardAgo(15, NOW + 60_000)));
      expect(heardUnasked(view.container, announce)).toHaveLength(2);
      expect(heardUnasked(view.container, announce)[1]).toContain(
        BLUETOOTH_PERMISSION_COPY.deniedTitle,
      );
    },
  );

  // Audit 2026-12-13: the closed pill told heard, quiet and no radio apart by colour alone.
  it('tells the mesh dot apart by shape as well as colour: heard, quiet, no radio', async () => {
    const shapes = new Set<string>();
    for (const more of [heardAgo(1), heardAgo(15), {}]) {
      const view = await render(pillOf([], false, more));
      const { backgroundColor, borderColor, ...shape } = StyleSheet.flatten(
        screen.getByTestId('mesh-dot').props.style,
      ) as Record<string, unknown>;
      expect([backgroundColor, borderColor]).not.toEqual([undefined, undefined]);
      shapes.add(JSON.stringify(shape));
      await view.unmount();
    }
    expect(shapes.size).toBe(3);
  });

  it('says nothing while the mesh is heard', async () => {
    const announce = listenForAnnouncements();
    const view = await render(pillOf([], false, heardAgo(1)));
    expect(heardUnasked(view.container, announce)).toEqual([]);
  });
});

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
