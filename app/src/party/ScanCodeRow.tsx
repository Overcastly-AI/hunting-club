import { ScanQrCode } from 'lucide-react-native';

import { openJoinClub } from '../club/openJoinClub';
import { Alert, ListGroup, ListRow, ListRowIcon } from '../ui';
import { partyCopy } from './copy';
import { PartyScanFeedback, usePartyScan } from './usePartyScan';

const copy = partyCopy.entry;
/** The row's spoken name: what it does, then what it scans. */
export const SCAN_ROW_LABEL = `${copy.title}. ${copy.detail}`;

/**
 * Club tab: Scan a QR code, any time after onboarding. A friend's Party QR code joins their
 * party on the radio; a Club QR code opens club join. Works with no internet.
 */
export function ScanCodeRow() {
  const scan = usePartyScan(openJoinClub);
  return (
    <>
      {scan.joined ? (
        <Alert variant="success" live>
          {partyCopy.scan.joined}
        </Alert>
      ) : null}
      <PartyScanFeedback scan={scan} />
      <ListGroup>
        <ListRow
          leading={<ListRowIcon icon={ScanQrCode} />}
          title={copy.title}
          detail={copy.detail}
          chevron
          busy={scan.joining}
          disabled={scan.joining}
          accessibilityLabel={SCAN_ROW_LABEL}
          onPress={() => void scan.scan()}
        />
      </ListGroup>
    </>
  );
}
