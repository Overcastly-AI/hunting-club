import type * as PhoneSettings from '../../modules/phone-settings';

/**
 * Stand-in for the in-repo phone-settings module (app/modules/phone-settings). Use with
 * `jest.mock('…/modules/phone-settings', () => jest.requireActual('…/test-utils/fakePhoneSettings').fakePhoneSettingsModule)`.
 * Every read starts as null (the module missing: callers fall back); tests set what the phone
 * reads with `jest.mocked(...)`, and `resetPhoneSettings()` puts it back.
 */
export const fakePhoneSettingsModule = {
  bluetoothAuthorization: jest.fn<ReturnType<typeof PhoneSettings.bluetoothAuthorization>, []>(),
  locationAuthorization: jest.fn<ReturnType<typeof PhoneSettings.locationAuthorization>, []>(),
  locationAccuracy: jest.fn<ReturnType<typeof PhoneSettings.locationAccuracy>, []>(),
  requestFullAccuracy: jest.fn<ReturnType<typeof PhoneSettings.requestFullAccuracy>, [string]>(),
  excludeFromBackup: jest.fn<ReturnType<typeof PhoneSettings.excludeFromBackup>, [string]>(),
  isIgnoringBatteryOptimizations: jest.fn<
    ReturnType<typeof PhoneSettings.isIgnoringBatteryOptimizations>,
    []
  >(),
  requestIgnoreBatteryOptimizations: jest.fn<
    ReturnType<typeof PhoneSettings.requestIgnoreBatteryOptimizations>,
    []
  >(),
  isLocationEnabled: jest.fn<ReturnType<typeof PhoneSettings.isLocationEnabled>, []>(),
} satisfies typeof PhoneSettings;

/** Every read back to null (no module), every request to "not shown". */
export function resetPhoneSettings(): void {
  const m = fakePhoneSettingsModule;
  m.bluetoothAuthorization.mockReset().mockReturnValue(null);
  m.locationAuthorization.mockReset().mockResolvedValue(null);
  m.locationAccuracy.mockReset().mockResolvedValue(null);
  m.requestFullAccuracy.mockReset().mockResolvedValue(null);
  m.excludeFromBackup.mockReset().mockReturnValue(null);
  m.isIgnoringBatteryOptimizations.mockReset().mockReturnValue(null);
  m.requestIgnoreBatteryOptimizations.mockReset().mockReturnValue(false);
  m.isLocationEnabled.mockReset().mockReturnValue(null);
}
resetPhoneSettings();
