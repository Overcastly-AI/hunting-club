import { FREE_PARTY_MAX_MEMBERS } from '@huntclub/core';
import { useContext } from 'react';
import { Text, View } from 'react-native';

import { QrCode } from '../components/QrCode';
import { makeUiStyles, uiText } from '../theme';
import { Alert, Card, CardContent, CardHeader, CardTitle } from '../ui';
import { partyCopy } from './copy';
import { PartyRadioContext } from './PartyRadio';
import { usePartyView } from './usePartyView';

/** Points across; big enough to scan from arm's length. */
export const PARTY_QR_SIZE = 240;

/**
 * Party tab: the Party QR code friends scan to join. Hidden once the party is
 * full (PartyService.qrLink is null then, per core's shouldShowPartyQr).
 * The link holds the channel key: never log it.
 */
export function PartyQr() {
  const styles = useStyles();
  const copy = partyCopy.qr;
  const service = useContext(PartyRadioContext);
  const party = usePartyView(service);
  if (!service || !party) return null;

  const link = service.qrLink();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
      </CardHeader>
      <CardContent>
        {link ? (
          <>
            <Text style={styles.body}>{copy.body}</Text>
            <View style={styles.code}>
              <QrCode value={link} size={PARTY_QR_SIZE} accessibilityLabel={copy.imageLabel} />
            </View>
          </>
        ) : (
          <Alert variant="info">{copy.full(FREE_PARTY_MAX_MEMBERS)}</Alert>
        )}
      </CardContent>
    </Card>
  );
}

const useStyles = makeUiStyles((ui) => ({
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
  // The code keeps its own white quiet zone; the rounded frame only sets it off the card.
  code: { alignSelf: 'center', borderRadius: ui.radius.md, overflow: 'hidden' },
}));
