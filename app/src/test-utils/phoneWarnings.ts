import {
  alertsWarning,
  batteryWarning,
  bluetoothWarning,
  type PhoneWarning,
} from '../permissions/phoneWarnings';

const allow = async () => undefined;

/** Every phone warning the map's status card can show at once, with their real words. */
export const PHONE_WARNINGS_FIXTURE: readonly PhoneWarning[] = [
  bluetoothWarning('permissionDenied', allow)!,
  alertsWarning('quiet', allow)!,
  batteryWarning('optimised', true, allow)!,
];
