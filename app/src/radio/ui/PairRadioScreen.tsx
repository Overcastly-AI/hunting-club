import { MESHTASTIC_BLE } from '@huntclub/mesh';
import { BluetoothSearching, MapPin, Radio, RadioOff, Settings, Unlink } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';

import { PERMISSION_BUTTONS } from '../../permissions/askPermission';
import {
  BLUETOOTH_PERMISSION_COPY,
  ensureBluetoothPermission,
  openLocationSettings,
  type BluetoothReadiness,
} from '../../permissions/bluetooth';
import { PERMISSION_FIXES } from '../../permissions/reasons';
import { Screen } from '../../components/Screen';
import { makeUiStyles, tabularNums, uiText } from '../../theme';
import { radioCopy } from '../copy';
import { waitsOnBluetoothPermission } from '../RadioController';
import { useRadio } from '../RadioProvider';
import { scanForRadios, type FoundRadio } from '../scan';
import { signalLabel } from '../signal';
import { RadioStatus } from './RadioStatus';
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

const ANDROID_BLUETOOTH_SETTINGS = 'android.settings.BLUETOOTH_SETTINGS';

function openBluetoothSettings() {
  if (Platform.OS === 'android') {
    Linking.sendIntent(ANDROID_BLUETOOTH_SETTINGS).catch(() => Linking.openSettings());
  } else {
    void Linking.openSettings();
  }
}

type Props = {
  /** Called after "Done" (onboarding moves on; settings goes back). */
  onDone?: () => void;
  /** Onboarding: lets the hunter skip pairing for now. */
  onSkip?: () => void;
};

/** Onboarding step 1 and Club tab settings: find, pair and connect a radio. */
export function PairRadioScreen({ onDone, onSkip }: Props) {
  const styles = useStyles();
  const { link, pairedRadio, repairNeeded, pair, forget } = useRadio();
  const [found, setFound] = useState<FoundRadio[]>([]);
  const [scanning, setScanning] = useState(false);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [readiness, setReadiness] = useState<BluetoothReadiness | null>(null);
  const stopScan = useRef<(() => void) | null>(null);

  useEffect(() => () => stopScan.current?.(), []);

  const findRadios = useCallback(async () => {
    setFailed(false);
    const state = await ensureBluetoothPermission();
    setReadiness(state);
    if (state !== 'granted') return;
    stopScan.current?.();
    setFound([]);
    setScanning(true);
    try {
      stopScan.current = await scanForRadios({
        onFound: (radio) =>
          setFound((list) =>
            [...list.filter((r) => r.id !== radio.id), radio].sort((a, b) => b.rssi - a.rssi),
          ),
        onDone: () => setScanning(false),
      });
    } catch {
      setScanning(false);
    }
  }, []);

  const connect = useCallback(
    async (radio: FoundRadio) => {
      stopScan.current?.();
      setFailed(false);
      setConnectingId(radio.id);
      try {
        await pair(radio);
        setFound([]);
      } catch {
        setFailed(true);
      } finally {
        setConnectingId(null);
      }
    },
    [pair],
  );

  const linked =
    pairedRadio !== null &&
    link !== 'none' &&
    link !== 'disconnected' &&
    !waitsOnBluetoothPermission(link);

  const openSettings = (
    <Button
      variant="outline"
      icon={Settings}
      label={radioCopy.repair.openSettings}
      onPress={openBluetoothSettings}
    />
  );

  return (
    <Screen title={radioCopy.pair.title} description={linked ? undefined : radioCopy.pair.intro}>
      {pairedRadio ? (
        <Card>
          <CardHeader>
            <CardTitle>{radioCopy.settingsEntry}</CardTitle>
          </CardHeader>
          <CardContent>
            <RadioStatus />
            {link === 'ready' && onDone ? (
              <Button variant="default" size="lg" label={radioCopy.pair.done} onPress={onDone} />
            ) : null}
            <Button
              variant="destructive"
              icon={Unlink}
              label={radioCopy.repair.forgetHere}
              onPress={() => void forget()}
            />
          </CardContent>
        </Card>
      ) : null}

      {repairNeeded ? (
        <Alert variant="warning" action={openSettings}>
          {radioCopy.repair.needed}
        </Alert>
      ) : null}

      {readiness === 'denied' ? (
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
      ) : null}

      {readiness === 'locationOff' ? (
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
      ) : null}

      {readiness === 'bluetoothOff' ? (
        <Alert variant="warning" action={openSettings}>
          {radioCopy.permissions.bluetoothOff}
        </Alert>
      ) : null}

      {!linked ? (
        <Button
          variant="default"
          size="lg"
          icon={BluetoothSearching}
          label={
            scanning
              ? radioCopy.pair.searching
              : found.length > 0
                ? radioCopy.pair.searchAgain
                : radioCopy.pair.findRadios
          }
          loading={scanning}
          disabled={connectingId !== null}
          onPress={() => void findRadios()}
        />
      ) : null}

      {failed ? (
        <Alert variant="warning" live>
          {radioCopy.pair.failed}
        </Alert>
      ) : null}

      {!linked && found.length > 0 ? (
        <View accessibilityRole="list">
          {found.map((radio) => {
            const busy = connectingId === radio.id;
            return (
              <ListRow
                key={radio.id}
                leading={<ListRowIcon icon={Radio} />}
                title={radio.name}
                detail={signalLabel(radio.rssi)}
                trailing={
                  <Text style={styles.action}>
                    {busy ? radioCopy.pair.connecting : radioCopy.pair.connect}
                  </Text>
                }
                accessibilityLabel={`${radioCopy.pair.connect} ${radio.name}, ${signalLabel(radio.rssi)}`}
                disabled={connectingId !== null}
                busy={busy}
                onPress={() => void connect(radio)}
              />
            );
          })}
        </View>
      ) : null}

      {!linked && !scanning && readiness === 'granted' && found.length === 0 ? (
        <Empty icon={RadioOff} title={radioCopy.pair.noneFoundTitle}>
          {radioCopy.pair.noneFound}
        </Empty>
      ) : null}

      {onSkip && !linked ? (
        <Button variant="ghost" label={radioCopy.pair.setUpLater} onPress={onSkip} />
      ) : null}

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
          {openSettings}
        </CardContent>
      </Card>
    </Screen>
  );
}

const useStyles = makeUiStyles((ui) => ({
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  detail: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  pin: { ...uiText('label'), ...tabularNums, color: ui.colors.foreground },
  action: { ...uiText('label'), color: ui.colors.foreground },
}));
