import type { PartyService } from '@huntclub/core';
import { useContext, useState } from 'react';
import { Text } from 'react-native';

import { QrScanner } from '../components/QrScanner';
import { ensureCameraPermission } from '../permissions/camera';
import { makeUiStyles, uiText } from '../theme';
import { Alert, Button, Sheet } from '../ui';
import { joinCodeKind } from './codeKind';
import { partyCopy } from './copy';
import { isAlreadyInParty, joinErrorText } from './joinError';
import { PartyRadioContext } from './PartyRadio';

export type PartyScan = ReturnType<typeof usePartyScan>;

/**
 * Scanning a Party or Club QR code, the one flow for onboarding and the Club tab: the camera
 * permission (askPermission), the camera sheet, then a Club QR code goes to `onClubCode` (club
 * join, which needs no radio) and a Party QR code joins the party on the radio (max 3 hunters,
 * PartyService). Already in another party, it offers Leave and join this one. All on the phone
 * and the radio: no internet. The code holds the channel key: never log it.
 */
export function usePartyScan(onClubCode: (link: string) => void) {
  const service = useContext(PartyRadioContext);
  const [scanning, setScanning] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setErrorText] = useState<string | null>(null);
  /** The Party QR link scanned while already in a party, for Leave and join this one. */
  const [otherParty, setOtherParty] = useState<string | null>(null);

  /** Any new message replaces the Leave and join offer. */
  const setError = (text: string | null) => {
    setErrorText(text);
    setOtherParty(null);
  };

  const scan = async () => {
    setError(null);
    setJoined(false);
    if (await ensureCameraPermission()) setScanning(true);
  };

  /** Runs a party change on the radio, then says how it went. */
  const change = async (link: string, run: (s: PartyService) => Promise<unknown>) => {
    if (!service) return setError(partyCopy.scan.needsRadio);
    setError(null);
    setJoining(true);
    try {
      await run(service);
      setJoined(true);
    } catch (e) {
      setError(joinErrorText(e));
      if (isAlreadyInParty(e)) setOtherParty(link);
    } finally {
      setJoining(false);
    }
  };

  const join = async (link: string) => {
    setScanning(false);
    const kind = joinCodeKind(link);
    if (kind === 'club') return onClubCode(link);
    if (kind === 'bad') return setError(partyCopy.scan.notACode);
    await change(link, (s) => s.join(link));
  };

  /** Leaves the current party, then joins the one just scanned. */
  const leaveAndJoin = async () => {
    if (!otherParty) return;
    const link = otherParty;
    await change(link, async (s) => {
      if (s.current) await s.leave();
      await s.join(link);
    });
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
    /** Set when the scanned code is another party and this phone is already in one. */
    canLeaveAndJoin: otherParty !== null,
    leaveAndJoin,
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
        <Alert
          variant="warning"
          live
          action={
            scan.canLeaveAndJoin ? (
              <Button
                variant="outline"
                label={copy.leaveAndJoin}
                disabled={scan.joining}
                onPress={() => void scan.leaveAndJoin()}
              />
            ) : undefined
          }
        >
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
