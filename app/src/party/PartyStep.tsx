import { PartyError } from '@huntclub/core';
import { ScanQrCode, Users } from 'lucide-react-native';
import { useContext, useState } from 'react';
import { Text } from 'react-native';

import { QrScanner } from '../components/QrScanner';
import { Screen } from '../components/Screen';
import { ensureCameraPermission } from '../permissions/camera';
import { radioCopy } from '../radio/copy';
import { makeStyles, textStyles } from '../theme';
import { partyCopy } from './copy';
import { joinErrorText } from './joinError';
import { PartyRadioContext } from './PartyRadio';
import { usePartyView } from './usePartyView';
import { Alert, Button, Sheet } from '../ui';

type Props = {
  onNext: () => void;
  /** A Club QR code was scanned: hand it to the club join screen (sign-in + join). */
  onClubCode: (link: string) => void;
};

type Busy = 'starting' | 'joining' | null;

/**
 * Onboarding step 2 (spec: Screens → 5. Onboarding): start a party, or join
 * one by scanning a friend's Party QR code.
 */
export function PartyStep({ onNext, onClubCode }: Props) {
  const styles = useStyles();
  const copy = partyCopy.step;
  const service = useContext(PartyRadioContext);
  const party = usePartyView(service);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const run = async (
    kind: Exclude<Busy, null>,
    action: () => Promise<unknown>,
    onError: (e: unknown) => void,
  ) => {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(null);
    }
  };

  const scan = async () => {
    setError(null);
    if (await ensureCameraPermission()) setScanning(true);
  };

  const join = (link: string) => {
    setScanning(false);
    if (!service) return;
    void run(
      'joining',
      () => service.join(link),
      (e) =>
        e instanceof PartyError && e.code === 'club-link'
          ? onClubCode(link)
          : setError(joinErrorText(e)),
    );
  };

  return (
    <Screen title={copy.title} description={copy.body}>
      {party ? (
        <>
          <Alert variant="success">{party.role === 'creator' ? copy.started : copy.joined}</Alert>
          <Button variant="default" size="lg" label={copy.continue} onPress={onNext} />
        </>
      ) : (
        <>
          {!service ? <Alert variant="info">{copy.needsRadio}</Alert> : null}
          {error ? (
            <Alert variant="warning" live>
              {error}
            </Alert>
          ) : null}
          {busy === 'joining' ? (
            <Alert variant="info" live>
              {partyCopy.scan.joining}
            </Alert>
          ) : null}
          <Button
            variant="default"
            size="lg"
            icon={Users}
            label={busy === 'starting' ? copy.starting : copy.start}
            loading={busy === 'starting'}
            disabled={!service || busy === 'joining'}
            onPress={() =>
              void run(
                'starting',
                () => service!.create(),
                () => setError(copy.failed),
              )
            }
          />
          <Button
            variant="outline"
            icon={ScanQrCode}
            label={copy.scan}
            disabled={!service || busy !== null}
            onPress={() => void scan()}
          />
          <Button
            variant="ghost"
            label={radioCopy.pair.setUpLater}
            onPress={onNext}
            disabled={busy !== null}
          />
        </>
      )}
      <Sheet visible={scanning} title={partyCopy.scan.title} onClose={() => setScanning(false)}>
        <Text style={styles.body}>{partyCopy.scan.hint}</Text>
        {scanning ? (
          <QrScanner onScan={join} accessibilityLabel={partyCopy.scan.cameraLabel} />
        ) : null}
      </Sheet>
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  body: { ...textStyles.bodyLarge, color: theme.colors.textSecondary },
}));
