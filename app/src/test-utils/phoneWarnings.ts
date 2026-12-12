import {
  alertsWarning,
  batteryWarning,
  bluetoothWarning,
  type PhoneWarning,
} from '../permissions/phoneWarnings';

/** The fixes the warnings offer: Bluetooth's asks and waits, the others hand off to Settings. */
const askBluetooth = () => Promise.resolve();
const allow = () => undefined;

/** Every phone warning the map's status card can show at once, with their real words. */
export const PHONE_WARNINGS_FIXTURE: readonly PhoneWarning[] = [
  bluetoothWarning('permissionDenied', askBluetooth)!,
  alertsWarning('quiet', allow)!,
  batteryWarning('optimised', true, allow)!,
];
