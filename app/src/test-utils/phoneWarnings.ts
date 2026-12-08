import { bluetoothWarning, type PhoneWarning } from '../permissions/phoneWarnings';

const allowBluetooth = async () => undefined;

/** Every phone warning the map's status card can show at once, with their real words. */
export const PHONE_WARNINGS_FIXTURE: readonly PhoneWarning[] = [
  bluetoothWarning('permissionDenied', allowBluetooth)!,
];
