import { useContext, useState } from 'react';
import { Text } from 'react-native';

import { QrScanner } from '../components/QrScanner';
import { ensureCameraPermission } from '../permissions/camera';
import { makeUiStyles, uiText } from '../theme';
import { Alert, Sheet } from '../ui';
import { joinCodeKind } from './codeKind';
import { partyCopy } from './copy';
import { joinErrorText } from './joinError';
import { PartyRadioContext } from './PartyRadio';

export type PartyScan = ReturnType<typeof usePartyScan>;

/**
 * Scanning a Party or Club QR code, the one flow for onboarding and the Club tab: the camera
 * permission (askPermission), the camera sheet, then a Club QR code goes to `onClubCode` (club
 * join, which needs no radio) and a Party QR code joins the party on the radio (max 3 hunters,
 * PartyService). All on the phone and the radio: no internet. The code holds the channel key:
 * never log it.
 */
export function usePartyScan(onClubCode: (link: string) => void) {
  const service = useContext(PartyRadioContext);
  const [scanning, setScanning] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scan = async () => {
    setError(null);
    setJoined(false);
    if (await ensureCameraPermission()) setScanning(true);
  };

  const join = async (link: string) => {
    setScanning(false);
    const kind = joinCodeKind(link);
    if (kind === 'club') return onClubCode(link);
    if (kind === 'bad') return setError(partyCopy.scan.notACode);
    if (!service) return setError(partyCopy.scan.needsRadio);
    setJoining(true);
    try {
      await service.join(link);
      setJoined(true);
    } catch (e) {
      setError(joinErrorText(e));
    } finally {
      setJoining(false);
    }
  };

  return {
    service,
    scanning,
    joining,
    joined,
    error,
    setError,
    scan,
    join,
    close: () => setScanning(false),
  };
}

/** What scanning has to say (the error, or joining under way), then the camera sheet. */
export function PartyScanFeedback({ scan }: { scan: PartyScan }) {
  const styles = useStyles();
  const copy = partyCopy.scan;
  return (
    <>
      {scan.error ? (
        <Alert variant="warning" live>
          {scan.error}
        </Alert>
      ) : null}
      {scan.joining ? (
        <Alert variant="info" live>
          {copy.joining}
        </Alert>
      ) : null}
      <Sheet visible={scan.scanning} title={copy.title} onClose={scan.close}>
        <Text style={styles.body}>{copy.hint}</Text>
        {scan.scanning ? (
          <QrScanner
            onScan={(link) => void scan.join(link)}
            accessibilityLabel={copy.cameraLabel}
          />
        ) : null}
      </Sheet>
    </>
  );
}

const useStyles = makeUiStyles((ui) => ({
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
