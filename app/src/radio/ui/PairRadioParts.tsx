import { MESHTASTIC_BLE } from '@huntclub/mesh';
import { BluetoothSearching, MapPin, Radio, RadioOff, Settings, Unlink } from 'lucide-react-native';
import { Linking, Platform, Text, View } from 'react-native';

import { PERMISSION_BUTTONS } from '../../permissions/askPermission';
import { BLUETOOTH_PERMISSION_COPY, type BluetoothReadiness } from '../../permissions/bluetooth';
import { openLocationSettings } from '../../permissions/locationSwitch';
import { PERMISSION_FIXES } from '../../permissions/reasons';
import { makeUiStyles, tabularNums, uiText } from '../../theme';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Empty,
  ListRow,
  ListRowIcon,
} from '../../ui';
import { radioCopy } from '../copy';
import type { FoundRadio } from '../scan';
import { scanSignalLabel } from '../meshSignal';
import { RadioStatus } from './RadioStatus';
import type { PairFailure } from './usePairRadio';

const ANDROID_BLUETOOTH_SETTINGS = 'android.settings.BLUETOOTH_SETTINGS';

function openBluetoothSettings() {
  if (Platform.OS === 'android') {
    Linking.sendIntent(ANDROID_BLUETOOTH_SETTINGS).catch(() => Linking.openSettings());
  } else {
    void Linking.openSettings();
  }
}

/** Opens the phone's Bluetooth settings (Android), or the app's (iOS). */
function OpenBluetoothSettings() {
  return (
    <Button
      variant="outline"
      icon={Settings}
      label={radioCopy.repair.openSettings}
      onPress={openBluetoothSettings}
    />
  );
}

/** The paired radio: its status, Done once it is ready (when given), and Forget. */
export function PairedRadioCard({
  ready,
  onDone,
  onForget,
}: {
  ready: boolean;
  onDone: (() => void) | undefined;
  onForget: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{radioCopy.settingsEntry}</CardTitle>
      </CardHeader>
      <CardContent>
        <RadioStatus />
        {ready && onDone ? (
          <Button variant="default" size="lg" label={radioCopy.pair.done} onPress={onDone} />
        ) : null}
        <Button
          variant="destructive"
          icon={Unlink}
          label={radioCopy.repair.forgetHere}
          onPress={onForget}
        />
      </CardContent>
    </Card>
  );
}

/** Why the radio can't pair yet: re-pairing needed, or Bluetooth refused, off or without Location. */
export function BluetoothAlerts({
  repairNeeded,
  readiness,
}: {
  repairNeeded: boolean;
  readiness: BluetoothReadiness | null;
}) {
  return (
    <>
      {repairNeeded ? (
        <Alert variant="warning" action={<OpenBluetoothSettings />}>
          {radioCopy.repair.needed}
        </Alert>
      ) : null}
      <ReadinessAlert readiness={readiness} />
    </>
  );
}

/** Bluetooth refused for the app, Location switched off (Android scans need it), or Bluetooth off. */
function ReadinessAlert({ readiness }: { readiness: BluetoothReadiness | null }) {
  if (readiness === 'denied') {
    return (
      <Alert
        variant="warning"
        title={BLUETOOTH_PERMISSION_COPY.deniedTitle}
        action={
          <Button
            variant="outline"
            icon={Settings}
            label={PERMISSION_BUTTONS.openSettings}
            onPress={() => void Linking.openSettings()}
          />
        }
      >
        {BLUETOOTH_PERMISSION_COPY.deniedBody}
      </Alert>
    );
  }
  if (readiness === 'locationOff') {
    return (
      <Alert
        variant="warning"
        title={PERMISSION_FIXES.locationSwitch.title}
        action={
          <Button
            variant="outline"
            icon={MapPin}
            label={PERMISSION_FIXES.locationSwitch.open}
            onPress={openLocationSettings}
          />
        }
      >
        {PERMISSION_FIXES.locationSwitch.body}
      </Alert>
    );
  }
  if (readiness === 'bluetoothOff') {
    return (
      <Alert variant="warning" action={<OpenBluetoothSettings />}>
        {radioCopy.permissions.bluetoothOff}
      </Alert>
    );
  }
  return null;
}

/** Find radios (Search again once some were found); busy while scanning. */
export function FindRadiosButton({
  scanning,
  anyFound,
  disabled,
  onPress,
}: {
  scanning: boolean;
  anyFound: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      variant="default"
      size="lg"
      icon={BluetoothSearching}
      label={
        scanning
          ? radioCopy.pair.searching
          : anyFound
            ? radioCopy.pair.searchAgain
            : radioCopy.pair.findRadios
      }
      loading={scanning}
      disabled={disabled}
      onPress={onPress}
    />
  );
}

/** Why the last connect failed, if it did: the link itself (PIN, range) or saving the radio. */
export function PairFailed({ failed }: { failed: PairFailure | null }) {
  if (!failed) return null;
  return (
    <Alert variant="warning" live>
      {failed === 'notSaved' ? radioCopy.pair.notSaved : radioCopy.pair.failed}
    </Alert>
  );
}

/** A finished scan that found no radio. */
export function NoRadiosFound() {
  return (
    <Empty icon={RadioOff} title={radioCopy.pair.noneFoundTitle}>
      {radioCopy.pair.noneFound}
    </Empty>
  );
}

/** The radios found, nearest first; a tap connects one (the others wait meanwhile). */
export function FoundRadioList({
  found,
  connectingId,
  onConnect,
}: {
  found: readonly FoundRadio[];
  connectingId: string | null;
  onConnect: (radio: FoundRadio) => void;
}) {
  const styles = useStyles();
  return (
    <View accessibilityRole="list">
      {found.map((radio) => {
        const busy = connectingId === radio.id;
        return (
          <ListRow
            key={radio.id}
            leading={<ListRowIcon icon={Radio} />}
            title={radio.name}
            detail={scanSignalLabel(radio.rssi)}
            trailing={
              <Text style={styles.action}>
                {busy ? radioCopy.pair.connecting : radioCopy.pair.connect}
              </Text>
            }
            accessibilityLabel={`${radioCopy.pair.connect} ${radio.name}, ${scanSignalLabel(radio.rssi)}`}
            disabled={connectingId !== null}
            busy={busy}
            onPress={() => onConnect(radio)}
          />
        );
      })}
    </View>
  );
}

/** The radio's Bluetooth PIN, and how to fix a pairing the phone and radio disagree on. */
export function PairHelp() {
  const styles = useStyles();
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{radioCopy.pin.title}</CardTitle>
        </CardHeader>
        <CardContent>
          <Text style={styles.body}>
            {radioCopy.pin.body} <Text style={styles.pin}>{MESHTASTIC_BLE.defaultFixedPin}</Text>.
          </Text>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{radioCopy.repair.title}</CardTitle>
        </CardHeader>
        <CardContent>
          {radioCopy.repair.body.map((line) => (
            <Text key={line} style={styles.body}>
              {line}
            </Text>
          ))}
          <OpenBluetoothSettings />
        </CardContent>
      </Card>
    </>
  );
}

const useStyles = makeUiStyles((ui) => ({
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  pin: { ...uiText('label'), ...tabularNums, color: ui.colors.foreground },
  action: { ...uiText('label'), color: ui.colors.foreground },
}));
