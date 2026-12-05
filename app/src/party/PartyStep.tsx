import { ScanQrCode, Users } from 'lucide-react-native';
import { useState } from 'react';

import { Screen } from '../components/Screen';
import { radioCopy } from '../radio/copy';
import { partyCopy } from './copy';
import { PartyScanFeedback, usePartyScan } from './usePartyScan';
import { usePartyView } from './usePartyView';
import { Alert, Button } from '../ui';

type Props = {
  onNext: () => void;
  /** A Club QR code was scanned: hand it to the club join screen (sign-in + join). */
  onClubCode: (link: string) => void;
};

/**
 * Onboarding step 2 (spec: Screens → 5. Onboarding): start a party, or scan a friend's Party QR
 * code or a Club QR code (the same scan as the Club tab's, usePartyScan).
 */
export function PartyStep({ onNext, onClubCode }: Props) {
  const copy = partyCopy.step;
  const scan = usePartyScan(onClubCode);
  const { service, setError } = scan;
  const party = usePartyView(service);
  const [starting, setStarting] = useState(false);
  const busy = starting || scan.joining;

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      await service!.create();
    } catch {
      setError(copy.failed);
    } finally {
      setStarting(false);
    }
  };

  return (
    <Screen title={copy.title} description={copy.body}>
      {party ? (
        <>
          <Alert variant="success">
            {party.role === 'creator' ? copy.started : partyCopy.scan.joined}
          </Alert>
          <Button variant="default" size="lg" label={copy.continue} onPress={onNext} />
        </>
      ) : (
        <>
          {!service ? <Alert variant="info">{copy.needsRadio}</Alert> : null}
          <PartyScanFeedback scan={scan} />
          <Button
            variant="default"
            size="lg"
            icon={Users}
            label={starting ? copy.starting : copy.start}
            loading={starting}
            disabled={!service || scan.joining}
            onPress={() => void start()}
          />
          {/* A Club QR code needs no radio, so scanning is open before pairing too. */}
          <Button
            variant="outline"
            icon={ScanQrCode}
            label={copy.scan}
            disabled={busy}
            onPress={() => void scan.scan()}
          />
          <Button
            variant="ghost"
            label={radioCopy.pair.setUpLater}
            onPress={onNext}
            disabled={busy}
          />
        </>
      )}
    </Screen>
  );
}
