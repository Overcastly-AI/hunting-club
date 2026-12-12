import { promised } from '@huntclub/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { appAway, type AwayState } from '../notifications/away';
import { useOptionalRadio } from '../radio/RadioProvider';
import { batteryOptimisation, ensureBatteryExemption } from './battery';
import {
  ensureNotificationPermission,
  notificationAccess,
  type NotificationAccess,
} from './notifications';
import {
  alertsWarning,
  batteryWarning,
  bluetoothWarning,
  type PhoneWarning,
} from './phoneWarnings';

/** Reads a phone setting on mount and again each time the app comes back to the screen. */
function useOnScreen<T>(read: () => Promise<T>, initial: T, away: AwayState): [T, () => void] {
  const [value, setValue] = useState<T>(initial);
  const recheck = useCallback(() => {
    read().then(setValue, () => undefined);
  }, [read]);
  useEffect(() => {
    recheck();
    return away.onChange((isAway) => {
      if (!isAway) recheck();
    });
  }, [away, recheck]);
  return [value, recheck];
}

const readBattery = () => promised(batteryOptimisation);

/**
 * How far the phone lets alerts through, read on mount and again each time the app comes back
 * to the screen (the hunter may have changed it in Settings). Null until the phone says.
 */
export function useNotificationAccess(
  away: AwayState = appAway,
): [NotificationAccess | null, () => void] {
  return useOnScreen<NotificationAccess | null>(notificationAccess, null, away);
}

/**
 * Every permission or phone setting that now stops texts or alerts reaching the hunter, each with
 * its fix, for the map's status card. Empty when nothing is wrong.
 */
export function usePhoneWarnings({
  away = appAway,
}: { away?: AwayState } = {}): readonly PhoneWarning[] {
  const radio = useOptionalRadio();
  const link = radio?.link ?? 'none';
  const allowBluetooth = radio?.allowBluetooth;
  const [alerts, recheckAlerts] = useNotificationAccess(away);
  const allowAlerts = useCallback(() => {
    void ensureNotificationPermission().then(recheckAlerts, recheckAlerts);
  }, [recheckAlerts]);
  const [battery, recheckBattery] = useOnScreen(readBattery, null, away);
  const allowBackground = useCallback(() => {
    void ensureBatteryExemption(away).then(recheckBattery, recheckBattery);
  }, [away, recheckBattery]);
  const radioPaired = !!radio?.pairedRadio;
  return useMemo(() => {
    const bluetooth = allowBluetooth ? bluetoothWarning(link, allowBluetooth) : null;
    return [
      bluetooth,
      alertsWarning(alerts, allowAlerts),
      batteryWarning(battery, radioPaired, allowBackground),
    ].filter((w): w is PhoneWarning => w !== null);
  }, [link, allowBluetooth, alerts, allowAlerts, battery, radioPaired, allowBackground]);
}
