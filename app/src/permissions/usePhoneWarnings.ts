import { useMemo } from 'react';

import { useOptionalRadio } from '../radio/RadioProvider';
import { bluetoothWarning, type PhoneWarning } from './phoneWarnings';

/**
 * Every permission or phone setting that now stops texts or alerts reaching the hunter, each with
 * its fix, for the map's status card. Empty when nothing is wrong.
 */
export function usePhoneWarnings(): readonly PhoneWarning[] {
  const radio = useOptionalRadio();
  const link = radio?.link ?? 'none';
  const allowBluetooth = radio?.allowBluetooth;
  return useMemo(() => {
    const bluetooth = allowBluetooth ? bluetoothWarning(link, allowBluetooth) : null;
    return [bluetooth].filter((w): w is PhoneWarning => w !== null);
  }, [link, allowBluetooth]);
}
