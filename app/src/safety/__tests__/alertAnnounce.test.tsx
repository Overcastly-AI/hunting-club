// A full-screen alert is read to screen readers once per alert, on iOS and Android alike: not
// again as either hunter moves and its distance changes, and once only on Android (no live
// region reading it a second time).
import { render } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { asPhone } from '../../test-utils/platform';
import { HERE, NEAR } from '../../test-utils/safetyRadioFakes';
import type { IncomingAlert as Alert } from '../alerts';
import { IncomingAlert } from '../components/IncomingAlert';

jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));

const alert = (key: string): Alert => ({
  kind: 'help',
  key,
  node: 1,
  name: 'Cody Hart',
  heardAt: 0,
  pin: NEAR,
  seen: false,
});

afterEach(() => jest.restoreAllMocks());

it.each(['ios', 'android'] as const)(
  'on %s: announced once per alert, not when the distance changes',
  async (os) => {
    asPhone(os);
    // React Native's Jest mock is one jest.fn for the whole file: counted from here.
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    announce.mockClear();
    const first = alert('help:1:1');
    const view = await render(<IncomingAlert alert={first} me={HERE} onShowOnMap={jest.fn()} />);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce.mock.calls[0]![0]).toMatch(/^Cody Hart/);

    // We walked toward Cody: the words change, nothing is read again.
    const closer = { lat: (HERE.lat + NEAR.lat) / 2, lon: (HERE.lon + NEAR.lon) / 2 };
    await view.rerender(<IncomingAlert alert={first} me={closer} onShowOnMap={jest.fn()} />);
    expect(announce).toHaveBeenCalledTimes(1);

    // Nothing in the alert is a live region, which Android would read a second time.
    expect(
      view.container.queryAll((node) => node.props.accessibilityLiveRegion !== undefined),
    ).toEqual([]);

    // Another alert is read.
    const next = alert('help:1:2');
    await view.rerender(<IncomingAlert alert={next} me={closer} onShowOnMap={jest.fn()} />);
    expect(announce).toHaveBeenCalledTimes(2);
  },
);
