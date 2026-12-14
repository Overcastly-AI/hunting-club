import { create } from '@bufbuild/protobuf';
import {
  BATTERY_STALE_AFTER_MS,
  MeshClient,
  Protobufs,
  RECOMMENDED_POSITION_CONFIG,
  defaultLoRaConfig,
} from '@huntclub/mesh';
import { FakeRadio, STOCK_POSITION_CONFIG } from '@huntclub/mesh/testing';
import { act, fireEvent, screen } from '@testing-library/react-native';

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

/** The hooks every 'RadioStatus radio setup' group runs. */
function radioSetupHooks() {
  afterEach(() => jest.restoreAllMocks());
}

describe('RadioStatus radio setup', () => {
  radioSetupHooks();

  it('says when the radio setup did not finish, and Try again finishes it', async () => {
    jest.useFakeTimers();
    try {
      // The radio takes none of the settings (the reboot lost them, it rejected them).
      const provision = jest.spyOn(MeshClient.prototype, 'provision').mockResolvedValue({
        written: 1,
        failed: { status: 'failed', code: 0, reason: 'NO_RESPONSE', problem: 'radio' },
      });
      const radio = new FakeRadio({ ...RADIO_A, position: STOCK_POSITION_CONFIG });
      await showStatus(radio);
      expect(await screen.findByText(radioCopy.setup.failedTitle)).toBeTruthy();
      // Members never see channel words (CLAUDE.md).
      expect(screen.queryByText(/channel|key|preset|region/i)).toBeNull();

      provision.mockRestore();
      await fireEvent.press(screen.getByRole('button', { name: radioCopy.setup.retry }));
      // The settings go on in one transaction; the radio reboots and comes back.
      await act(() => jest.advanceTimersByTimeAsync(30_000));
      expect(radio.reboots).toBe(1);
      expect(radio.position.positionBroadcastSecs).toBe(
        RECOMMENDED_POSITION_CONFIG.positionBroadcastSecs,
      );
      expect(screen.queryByText(radioCopy.setup.failedTitle)).toBeNull();
      // Closed while the timers are still fake, so nothing of it runs after the test.
      await screen.unmount();
      await act(() => jest.advanceTimersByTimeAsync(30_000));
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('RadioStatus radio setup', () => {
  radioSetupHooks();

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
