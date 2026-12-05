import { BATTERY_STALE_AFTER_MS } from '@huntclub/mesh';
import { FakeRadio } from '@huntclub/mesh/testing';
import { act, screen } from '@testing-library/react-native';

import { RADIO_A } from '../../test-utils/radioFixtures';
import { renderWithRadio } from '../../test-utils/renderWithRadio';
import { batteryText } from '../battery';
import { radioCopy } from '../copy';
import { RadioStatus } from '../ui/RadioStatus';

const REMEMBERED = { peripheralId: 'AA:BB:CC:DD:EE:FF', name: 'Meshtastic 3c4d', pairedAt: 1 };

const battery = (view: Parameters<typeof batteryText>[0]) =>
  new RegExp(`^${batteryText(view).replace(/[()%]/g, '\\$&')}`);

async function showStatus(radio: FakeRadio) {
  await renderWithRadio(<RadioStatus />, { radio, remembered: REMEMBERED });
  expect(await screen.findByText(radioCopy.link.ready)).toBeTruthy();
}

describe('RadioStatus battery', () => {
  it.each([
    [64, { kind: 'percent', percent: 64 } as const, 'Battery 64%'],
    [101, { kind: 'powered' } as const, 'Charging or plugged in'],
    [0, { kind: 'unknown' } as const, 'Battery unknown'],
    [undefined, { kind: 'unknown' } as const, 'Battery unknown'],
  ])('battery_level %p reads "%s"', async (level, view, words) => {
    expect(batteryText(view)).toBe(words);
    await showStatus(
      new FakeRadio({
        ...RADIO_A,
        ...(level === undefined ? {} : { deviceMetrics: { batteryLevel: level } }),
      }),
    );
    expect(screen.getByText(battery(view))).toBeTruthy();
    expect(screen.queryByText(/0%/)).toBeNull();
  });

  it('follows the radio’s later telemetry: 0 at connect, then charging, then a percentage', async () => {
    const radio = new FakeRadio({ ...RADIO_A, deviceMetrics: { batteryLevel: 0 } });
    await showStatus(radio);
    expect(screen.getByText(battery({ kind: 'unknown' }))).toBeTruthy();

    await act(async () => radio.injectOwnTelemetry({ batteryLevel: 101 }));
    expect(await screen.findByText(battery({ kind: 'powered' }))).toBeTruthy();

    await act(async () => radio.injectOwnTelemetry({ batteryLevel: 97 }));
    expect(await screen.findByText(battery({ kind: 'percent', percent: 97 }))).toBeTruthy();
  });

  it('shows how old the reading is once the radio stops reporting', async () => {
    jest.useFakeTimers();
    try {
      await showStatus(new FakeRadio({ ...RADIO_A, deviceMetrics: { batteryLevel: 80 } }));
      expect(screen.getByText(battery({ kind: 'percent', percent: 80 }))).toBeTruthy();
      await act(async () => {
        jest.advanceTimersByTime(BATTERY_STALE_AFTER_MS + 30_000);
      });
      expect(screen.getByText(/^Battery 80% \(10 min ago\)/)).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });
});
