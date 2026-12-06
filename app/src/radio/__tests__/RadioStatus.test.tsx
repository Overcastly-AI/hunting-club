import { create } from '@bufbuild/protobuf';
import { BATTERY_STALE_AFTER_MS, MeshClient, Protobufs, defaultLoRaConfig } from '@huntclub/mesh';
import { FakeRadio, STOCK_DEFAULT_CHANNEL } from '@huntclub/mesh/testing';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { RADIO_A } from '../../test-utils/radioFixtures';
import { renderWithRadio } from '../../test-utils/renderWithRadio';
import { batteryText } from '../battery';
import { radioCopy } from '../copy';
import { RadioStatus } from '../ui/RadioStatus';

const { Config } = Protobufs;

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

describe('RadioStatus radio setup', () => {
  afterEach(() => jest.restoreAllMocks());

  it('says when the radio setup did not finish, and Try again finishes it', async () => {
    // The radio takes none of the settings (the reboot lost them, it rejected them).
    const provision = jest.spyOn(MeshClient.prototype, 'provision').mockResolvedValue({
      written: 1,
      failed: { status: 'failed', code: 0, reason: 'NO_RESPONSE', problem: 'radio' },
    });
    await showStatus(new FakeRadio({ ...RADIO_A, channels: [STOCK_DEFAULT_CHANNEL] }));
    expect(await screen.findByText(radioCopy.setup.failedTitle)).toBeTruthy();
    // Members never see channel words (CLAUDE.md).
    expect(screen.queryByText(/channel|key|preset|region/i)).toBeNull();

    provision.mockRestore();
    fireEvent.press(screen.getByRole('button', { name: radioCopy.setup.retry }));
    await waitFor(() => expect(screen.queryByText(radioCopy.setup.failedTitle)).toBeNull());
  });

  it('sends a radio with no region to Advanced radio settings, never guessing one', async () => {
    const provision = jest.spyOn(MeshClient.prototype, 'provision');
    await showStatus(
      new FakeRadio({
        ...RADIO_A,
        lora: create(Config.Config_LoRaConfigSchema, {
          ...defaultLoRaConfig(),
          region: Config.Config_LoRaConfig_RegionCode.UNSET,
        }),
      }),
    );
    expect(await screen.findByText(radioCopy.setup.needsSettingTitle)).toBeTruthy();
    expect(screen.getByRole('button', { name: radioCopy.setup.openAdvanced })).toBeTruthy();
    // Nothing was written: the provisioning plan refused before any write.
    await expect(provision.mock.results[0]?.value).rejects.toThrow();
  });
});
