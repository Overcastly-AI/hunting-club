import { FREE_PARTY_MAX_MEMBERS, type PartyService } from '@huntclub/core';
import { useContext, useState } from 'react';
import { Text } from 'react-native';

import { JoinConfirmation } from '../components/JoinConfirmation';
import { QrScanner } from '../components/QrScanner';
import { ensureCameraPermission } from '../permissions/camera';
import { makeUiStyles, uiText } from '../theme';
import { Alert, Button, Sheet } from '../ui';
import { joinCodeKind } from './codeKind';
import { partyCopy } from './copy';
import { isAlreadyInParty, joinErrorText } from './joinError';
import { PartyRadioContext } from './PartyRadio';

export type PartyScan = ReturnType<typeof usePartyScan>;

/** The scan sheet: closed, the camera, or a Party QR code read and waiting for Join party. */
type ScanSheet = { step: 'closed' } | { step: 'camera' } | { step: 'confirm'; link: string };
const CLOSED: ScanSheet = { step: 'closed' };

/**
 * A party change on the radio and what it said: joining under way, joined, or why not (with
 * Leave and join this one when this phone is in another party).
 */
function usePartyChange(service: PartyService | null) {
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

  /** Leaves the current party, then joins the one just scanned. */
  const leaveAndJoin = async () => {
    if (!otherParty) return;
    const link = otherParty;
    await change(link, async (s) => {
      if (s.current) await s.leave();
      await s.join(link);
    });
  };

  return { joining, joined, setJoined, error, setError, change, otherParty, leaveAndJoin };
}

/**
 * Scanning a Party or Club QR code, the one flow for onboarding and the Club tab: the camera
 * permission (askPermission), the camera sheet, then a Club QR code goes to `onClubCode` (club
 * join, which needs no radio) and a Party QR code, once the hunter says Join party, joins the
 * party on the radio (max 3 hunters, PartyService). Already in another party, it offers Leave and
 * join this one instead. All on the phone and the radio: no internet. The code holds the channel
 * key: never log it.
 */
export function usePartyScan(onClubCode: (link: string) => void) {
  const service = useContext(PartyRadioContext);
  const [sheet, setSheet] = useState<ScanSheet>(CLOSED);
  const { setJoined, change, otherParty, ...party } = usePartyChange(service);

  const scan = async () => {
    party.setError(null);
    setJoined(false);
    if (await ensureCameraPermission()) setSheet({ step: 'camera' });
  };

  /**
   * A code was read: a club's goes to club join; a party's is asked about before the radio changes,
   * unless this radio can't join it (in a club, a party started outside it: joinRefusal).
   */
  const join = async (link: string) => {
    const kind = joinCodeKind(link);
    if (kind === 'party' && service?.joinRefusal(link)) {
      setSheet(CLOSED);
      return party.setError(partyCopy.scan.outsideClub);
    }
    // Asked only when joining would change the radio: no radio, or in a party already, says so.
    if (kind === 'party' && service && !service.current) return setSheet({ step: 'confirm', link });
    setSheet(CLOSED);
    if (kind === 'club') return onClubCode(link);
    if (kind === 'bad') return party.setError(partyCopy.scan.notACode);
    await change(link, (s) => s.join(link));
  };

  /** Join party, on the confirmation. */
  const confirmJoin = async () => {
    if (sheet.step !== 'confirm') return;
    setSheet(CLOSED);
    await change(sheet.link, (s) => s.join(sheet.link));
  };

  return {
    ...party,
    service,
    scanning: sheet.step === 'camera',
    /** A Party QR code read and waiting for Join party. */
    confirming: sheet.step === 'confirm',
    confirmJoin,
    scan,
    join,
    /** Set when the scanned code is another party and this phone is already in one. */
    canLeaveAndJoin: otherParty !== null,
    close: () => setSheet(CLOSED),
  };
}

/** What scanning has to say (the error, or joining under way), then the camera sheet. */
export function PartyScanFeedback({ scan }: { scan: PartyScan }) {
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
      <PartyScanSheet scan={scan} />
    </>
  );
}

/** One sheet for the camera and the question after it: iOS shows one modal at a time. */
function PartyScanSheet({ scan }: { scan: PartyScan }) {
  const styles = useStyles();
  const copy = partyCopy.scan;
  return (
    <Sheet
      visible={scan.scanning || scan.confirming}
      title={scan.confirming ? copy.confirmTitle : copy.title}
      onClose={scan.close}
    >
      {scan.confirming ? (
        <JoinConfirmation
          body={copy.confirmBody(FREE_PARTY_MAX_MEMBERS)}
          joinLabel={copy.confirmJoin}
          onJoin={() => void scan.confirmJoin()}
          onCancel={scan.close}
        />
      ) : (
        <Text style={styles.body}>{copy.hint}</Text>
      )}
      {scan.scanning ? (
        <QrScanner onScan={(link) => void scan.join(link)} accessibilityLabel={copy.cameraLabel} />
      ) : null}
    </Sheet>
  );
}

const useStyles = makeUiStyles((ui) => ({
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
