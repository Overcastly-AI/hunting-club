import { helpSharesExactNotice } from '@huntclub/shared';
import { Hand } from 'lucide-react-native';
import { useContext } from 'react';
import { Text } from 'react-native';

import { CheckInRadioContext, useLocationSharing } from '../../checkin/CheckInRadio';
import { SlideToConfirm } from '../../components/SlideToConfirm';
import { HELP_AUDIENCE_TEXT } from '../../domain/audience';
import { memberIdentity } from '../../map/meshMapData';
import { radioCopy } from '../../radio/copy';
import { NeedsRadio } from '../../radio/ui/NeedsRadio';
import { makeUiStyles, uiText } from '../../theme';
import { Alert, Button, Sheet } from '../../ui';
import { useHelpState, useSafetyRadio } from '../hooks';
import { ASK_FOR_A_HAND, helpProgress } from '../wording';

type Props = { visible: boolean; onClose: () => void };

/**
 * Ask for a Hand (redesign spec 6.8): a bottom sheet, never a full-screen takeover. Who it pings
 * on the warning wash with the hand, then slide to send (no accidental sends), then live progress
 * ("Sent twice…", "Seen by Dale", then each person's latest answer: "Dale is coming. Sam can’t
 * come.") with a way to end it, seen or not. Help from your party, not an emergency call: no red,
 * no siren, no flashing.
 */
export function AskForHandSheet({ visible, onClose }: Props) {
  const styles = useStyles();
  const radio = useSafetyRadio();
  const state = useHelpState();
  const audience = radio?.audience ?? 'party';
  const nameOf = (node: number) =>
    memberIdentity(radio?.client.nodes.get(node), node, radio?.names ?? {}).displayName;
  const progress = state ? helpProgress(state, nameOf, audience) : null;
  // Sharing zone only: said before it goes, since our exact location goes out while it is open.
  const sharing = useLocationSharing(useContext(CheckInRadioContext));

  return (
    <Sheet visible={visible} title={ASK_FOR_A_HAND} onClose={onClose}>
      {progress && state?.status !== 'cancelled' ? (
        <>
          <Text accessibilityLiveRegion="polite" accessibilityRole="header" style={styles.title}>
            {progress.title}
          </Text>
          <Text accessibilityLiveRegion="polite" style={styles.body}>
            {progress.detail}
          </Text>
          {/* Seen or not, the asker ends it; everyone's phone is told. */}
          <Button
            variant="outline"
            label="I’m OK, stop asking"
            onPress={() => radio?.help.cancel()}
          />
        </>
      ) : !radio ? (
        <NeedsRadio reason={radioCopy.needsRadio.askForHand} />
      ) : (
        <>
          <Alert variant="warning" icon={Hand}>
            {`${HELP_AUDIENCE_TEXT[audience]} with where you are, and keeps trying until someone sees it.${
              sharing?.share === 'zone' ? ` ${helpSharesExactNotice(audience)}` : ''
            }`}
          </Alert>
          {progress ? <Text style={styles.body}>{progress.detail}</Text> : null}
          <SlideToConfirm
            tone="help"
            label="Slide to ask for a hand"
            onConfirm={() => radio.help.ask()}
          />
        </>
      )}
    </Sheet>
  );
}

const useStyles = makeUiStyles((ui) => ({
  title: { ...uiText('title'), color: ui.colors.warning },
  body: { ...uiText('body'), color: ui.colors.foreground },
}));
