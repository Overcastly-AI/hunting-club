import { useCallback, useEffect, useMemo, useState } from 'react';

import { appAway, type AwayState } from '../notifications/away';
import { useOptionalRadio } from '../radio/RadioProvider';
import {
  ensureNotificationPermission,
  notificationAccess,
  type NotificationAccess,
} from './notifications';
import { alertsWarning, bluetoothWarning, type PhoneWarning } from './phoneWarnings';

/**
 * How far the phone lets alerts through, read on mount and again each time the app comes back
 * to the screen (the hunter may have changed it in Settings). Null until the phone says.
 */
export function useNotificationAccess(
  away: AwayState = appAway,
): [NotificationAccess | null, () => void] {
  const [access, setAccess] = useState<NotificationAccess | null>(null);
  const recheck = useCallback(() => {
    notificationAccess().then(setAccess, () => undefined);
  }, []);
  useEffect(() => {
    recheck();
    return away.onChange((isAway) => {
      if (!isAway) recheck();
    });
  }, [away, recheck]);
  return [access, recheck];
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
  return useMemo(() => {
    const bluetooth = allowBluetooth ? bluetoothWarning(link, allowBluetooth) : null;
    return [bluetooth, alertsWarning(alerts, allowAlerts)].filter(
      (w): w is PhoneWarning => w !== null,
    );
  }, [link, allowBluetooth, alerts, allowAlerts]);
}
