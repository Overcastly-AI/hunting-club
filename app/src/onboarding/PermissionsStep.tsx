import { BatteryCharging, Bell, Bluetooth, MapPin, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { Text } from 'react-native';

import { Screen } from '../components/Screen';
import type { PermissionCopy } from '../permissions/askPermission';
import {
  BATTERY_PERMISSION_COPY,
  batteryOptimisation,
  ensureBatteryExemption,
} from '../permissions/battery';
import { BLUETOOTH_PERMISSION_COPY, ensureBluetoothPermission } from '../permissions/bluetooth';
import { askLocationPermission, LOCATION_PERMISSION_COPY } from '../permissions/location';
import {
  ensureNotificationPermission,
  NOTIFICATIONS_PERMISSION_COPY,
} from '../permissions/notifications';
import { PERMISSION_FIXES } from '../permissions/reasons';
import { radioCopy } from '../radio/copy';
import { makeUiStyles, uiText } from '../theme';
import { onboardingCopy } from './copy';
import { Alert, Badge, Button, Card, CardAction, CardContent, CardHeader, CardTitle } from '../ui';

const copy = onboardingCopy.permissions;

type Outcome = 'allowed' | 'notAllowed' | 'bluetoothOff' | 'locationOff';

type Row = {
  id: 'location' | 'bluetooth' | 'notifications' | 'battery';
  /** Drawn on the Allow button beside its word. */
  icon: LucideIcon;
  /** The permission's own plain-language reason (the same words its dialog uses). */
  reason: PermissionCopy;
  ask: () => Promise<Outcome>;
};

const allowedIf = (granted: boolean): Outcome => (granted ? 'allowed' : 'notAllowed');

/** Spec order: location, Bluetooth, notifications. */
const ROWS: readonly Row[] = [
  {
    id: 'location',
    icon: MapPin,
    reason: LOCATION_PERMISSION_COPY,
    // Allowed is allowed: a GPS fix can wait until the map needs one.
    ask: async () => allowedIf(await askLocationPermission()),
  },
  {
    id: 'bluetooth',
    icon: Bluetooth,
    reason: BLUETOOTH_PERMISSION_COPY,
    ask: async () => {
      const state = await ensureBluetoothPermission();
      return state === 'granted' ? 'allowed' : state === 'denied' ? 'notAllowed' : state;
    },
  },
  {
    id: 'notifications',
    icon: Bell,
    reason: NOTIFICATIONS_PERMISSION_COPY,
    ask: async () => allowedIf(await ensureNotificationPermission()),
  },
];

/**
 * Android only, last: leave the app out of battery optimisation, so the radio link (and texts and
 * alerts) last with the screen off. iOS has no such switch; its Bluetooth background mode keeps
 * the link, so the outcome is the same on both.
 */
const BATTERY_ROW: Row = {
  id: 'battery',
  icon: BatteryCharging,
  reason: BATTERY_PERMISSION_COPY,
  ask: async () => allowedIf(await ensureBatteryExemption()),
};

/** The rows this phone needs (the battery row where Android can close the app to save battery). */
const rowsForThisPhone = (): readonly Row[] =>
  batteryOptimisation() === null ? ROWS : [...ROWS, BATTERY_ROW];

/** Why a permission is still off; "Allowed" shows as a badge beside the title instead. */
const NOT_ALLOWED_TEXT: Record<Exclude<Outcome, 'allowed'>, string> = {
  notAllowed: copy.notAllowed,
  bluetoothOff: radioCopy.permissions.bluetoothOff,
  locationOff: `${PERMISSION_FIXES.locationSwitch.title}. ${PERMISSION_FIXES.locationSwitch.body}`,
};

/**
 * Onboarding step 4 (spec: Screens → 5. Onboarding): allow location,
 * Bluetooth and notifications, each with its plain-language reason, and on
 * Android running in the background. Every one is optional; the hunter can
 * continue either way.
 */
export function PermissionsStep({ onNext }: { onNext: () => void }) {
  const [rows] = useState(rowsForThisPhone);
  const [battery] = useState(batteryOptimisation);
  const [outcomes, setOutcomes] = useState<Partial<Record<Row['id'], Outcome>>>({});
  const [asking, setAsking] = useState<Row['id'] | null>(null);

  const ask = async (row: Row) => {
    setAsking(row.id);
    try {
      const outcome = await row.ask();
      setOutcomes((current) => ({ ...current, [row.id]: outcome }));
    } finally {
      setAsking(null);
    }
  };

  return (
    <Screen title={copy.title} description={copy.body}>
      {rows.map((row) => {
        // Already left out of battery optimisation: nothing to ask.
        const outcome = row.id === 'battery' && battery === 'exempt' ? 'allowed' : outcomes[row.id];
        return (
          <PermissionCard
            key={row.id}
            row={row}
            outcome={outcome}
            asking={asking}
            onAsk={() => void ask(row)}
          />
        );
      })}
      <Button
        variant="default"
        size="lg"
        label={copy.continue}
        disabled={asking !== null}
        onPress={onNext}
      />
    </Screen>
  );
}

/** One permission: its reason, then Allow, or "Allowed", or why it is still off. */
function PermissionCard({
  row,
  outcome,
  asking,
  onAsk,
}: {
  row: Row;
  outcome: Outcome | undefined;
  /** The permission being asked now: the others wait for it. */
  asking: Row['id'] | null;
  onAsk: () => void;
}) {
  const styles = useStyles();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy[row.id]}</CardTitle>
        {outcome === 'allowed' ? (
          <CardAction>
            <Badge variant="success" label={copy.allowed} />
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        <Text style={styles.body}>{row.reason.askBody}</Text>
        {outcome && outcome !== 'allowed' ? (
          <Alert variant="warning" live>
            {NOT_ALLOWED_TEXT[outcome]}
          </Alert>
        ) : null}
        {outcome !== 'allowed' ? (
          <Button
            variant="outline"
            icon={row.icon}
            label={copy.allow[row.id]}
            disabled={asking !== null && asking !== row.id}
            loading={asking === row.id}
            onPress={onAsk}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

const useStyles = makeUiStyles((ui) => ({
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
