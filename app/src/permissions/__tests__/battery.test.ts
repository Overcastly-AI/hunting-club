import { act } from '@testing-library/react-native';
import { Linking } from 'react-native';

import {
  isIgnoringBatteryOptimizations,
  requestIgnoreBatteryOptimizations,
} from '../../../modules/phone-settings';
import { answerAlerts } from '../../test-utils/alerts';
import { fakeAway } from '../../test-utils/fakeAway';
import { resetPhoneSettings } from '../../test-utils/fakePhoneSettings';
import { asPhone } from '../../test-utils/platform';
import { PERMISSION_BUTTONS } from '../askPermission';
import {
  BATTERY_DIALOG_WAIT_MS,
  BATTERY_PERMISSION_COPY,
  batteryOptimisation,
  ensureBatteryExemption,
} from '../battery';

jest.mock(
  '../../../modules/phone-settings',
  () => jest.requireActual('../../test-utils/fakePhoneSettings').fakePhoneSettingsModule,
);
const exempt = jest.mocked(isIgnoringBatteryOptimizations);
const request = jest.mocked(requestIgnoreBatteryOptimizations);

/** Android's dialog: the app leaves the screen, the hunter answers, the app comes back. */
function dialogAnswers(away: ReturnType<typeof fakeAway>, allow: boolean) {
  request.mockImplementation(() => {
    away.set(true);
    setTimeout(() => {
      exempt.mockReturnValue(allow);
      away.set(false);
    }, 1_000);
    return true;
  });
}

beforeEach(() => {
  jest.restoreAllMocks();
  resetPhoneSettings();
  exempt.mockReturnValue(false);
  jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
  asPhone('android');
});

describe('batteryOptimisation (never asks)', () => {
  it('Android reads whether the app is left out of battery optimisation', () => {
    expect(batteryOptimisation()).toBe('optimised');
    exempt.mockReturnValue(true);
    expect(batteryOptimisation()).toBe('exempt');
  });

  it('does not apply on iOS, nor without the module', () => {
    exempt.mockReturnValue(null);
    expect(batteryOptimisation()).toBeNull();
    asPhone('ios');
    exempt.mockReturnValue(false);
    expect(batteryOptimisation()).toBeNull();
  });
});

/** The hooks every 'ensureBatteryExemption (Android)' group runs. */
function batteryExemptionHooks() {
  afterEach(() => jest.useRealTimers());
}

describe('ensureBatteryExemption (Android)', () => {
  batteryExemptionHooks();

  it('explains, shows Android’s own dialog, and reads the answer once the app is back', async () => {
    jest.useFakeTimers();
    const away = fakeAway(false);
    dialogAnswers(away, true);
    const alerts = answerAlerts(PERMISSION_BUTTONS.continue);

    const answer = ensureBatteryExemption(away);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1_000);
    });

    await expect(answer).resolves.toBe(true);
    expect(alerts.mock.calls.map((c) => c[0])).toEqual([BATTERY_PERMISSION_COPY.askTitle]);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('refused in the dialog: offers Settings (Battery, Unrestricted)', async () => {
    jest.useFakeTimers();
    const away = fakeAway(false);
    dialogAnswers(away, false);
    const alerts = answerAlerts((title) =>
      title === BATTERY_PERMISSION_COPY.askTitle
        ? PERMISSION_BUTTONS.continue
        : PERMISSION_BUTTONS.openSettings,
    );

    const answer = ensureBatteryExemption(away);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1_000);
    });

    await expect(answer).resolves.toBe(false);
    expect(alerts.mock.calls.map((c) => c[0])).toEqual([
      BATTERY_PERMISSION_COPY.askTitle,
      BATTERY_PERMISSION_COPY.deniedTitle,
    ]);
    expect(Linking.openSettings).toHaveBeenCalled();
  });
});

describe('ensureBatteryExemption (Android)', () => {
  batteryExemptionHooks();

  it('reads the answer after a wait even if the app never left the screen', async () => {
    jest.useFakeTimers();
    request.mockImplementation(() => {
      exempt.mockReturnValue(true);
      return true;
    });
    answerAlerts(PERMISSION_BUTTONS.continue);
    const answer = ensureBatteryExemption(fakeAway(false));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(BATTERY_DIALOG_WAIT_MS);
    });
    await expect(answer).resolves.toBe(true);
  });

  it('nothing to ask when already exempt, or on iOS', async () => {
    const alerts = answerAlerts(PERMISSION_BUTTONS.continue);
    exempt.mockReturnValue(true);
    await expect(ensureBatteryExemption(fakeAway())).resolves.toBe(true);
    asPhone('ios');
    exempt.mockReturnValue(false);
    await expect(ensureBatteryExemption(fakeAway())).resolves.toBe(true);
    expect(alerts).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });
});
