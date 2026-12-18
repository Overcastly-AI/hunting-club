import { helpSharesExactNotice, ASK_FOR_A_HAND } from '@huntclub/shared';
import { Hand } from 'lucide-react-native';
import { useContext, useState } from 'react';
import { Text, View } from 'react-native';

import { CheckInRadioContext, useLocationSharing } from '../../checkin/CheckInRadio';
import { useLiveRegion } from '../../components/announce';
import { SlideToConfirm } from '../../components/SlideToConfirm';
import { HELP_AUDIENCE_TEXT } from '../../domain/audience';
import { haptic } from '../../feedback/haptics';
import { radioCopy } from '../../radio/copy';
import { NeedsRadio } from '../../radio/ui/NeedsRadio';
import { makeUiStyles, spacing, uiText } from '../../theme';
import { Alert, Button, LiveText, Sheet } from '../../ui';
import { useHelpState, useRadioLinked, useSafetyRadio } from '../hooks';
import { hunterName } from '../SafetyRadio';
import { HELP_NOT_STARTED, helpProgress } from '../wording';

type Props = { visible: boolean; onClose: () => void };

/**
 * Ask for a Hand (redesign spec 6.8): a bottom sheet, never a full-screen takeover. Who it pings
 * on the warning wash with the hand, then slide to send (no accidental sends), then live progress
 * ("Sent twice…", "Seen by Dale", then each person's latest answer: "Dale is coming. Sam can’t
 * come.") with a way to end it, seen or not. Help from your party, not an emergency call: no red,
 * no siren, no flashing.
 *
 * The slide never crashes the app: before the radio links (just relaunched, off or out of range)
 * the request is kept on the phone and its progress says so calmly; it goes out once the radio
 * links. A copy counts as sent only once it left the phone, and while the radio is not linked the
 * progress says the next try waits for it. Anything else that stops it is caught and said plainly,
 * with the slide still there.
 */
export function AskForHandSheet({ visible, onClose }: Props) {
  const styles = useStyles();
  const { radio, state, audience, progress, sharing, notStarted, ask } = useAskForHand();

  return (
    <Sheet visible={visible} title={ASK_FOR_A_HAND} onClose={onClose}>
      {progress && state?.status !== 'cancelled' ? (
        <>
          <HelpProgress title={progress.title} detail={progress.detail} />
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
          {notStarted ? <LiveText style={styles.body}>{HELP_NOT_STARTED}</LiveText> : null}
          <SlideToConfirm tone="help" label="Slide to ask for a hand" onConfirm={ask} />
        </>
      )}
    </Sheet>
  );
}

/**
 * Where our request has got to ("Sent twice…", "Seen by Dale", "Dale is coming."), read out as
 * one when it changes on iOS and Android alike: two announcements in a row would cut each other
 * off on iOS.
 */
function HelpProgress({ title, detail }: { title: string; detail: string }) {
  const styles = useStyles();
  return (
    <View {...useLiveRegion(`${title}. ${detail}`)} style={styles.progress}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <Text style={styles.body}>{detail}</Text>
    </View>
  );
}

/** The request in progress and how to send one (Ask for a Hand), for the sheet. */
function useAskForHand() {
  const radio = useSafetyRadio();
  const state = useHelpState();
  const audience = radio?.audience ?? 'party';
  const radioLinked = useRadioLinked();
  const progress = state
    ? helpProgress(state, (node: number) => hunterName(radio, node), audience, radioLinked)
    : null;
  // Sharing zone only: said before it goes, since our exact location goes out while it is open.
  const sharing = useLocationSharing(useContext(CheckInRadioContext));
  const [notStarted, setNotStarted] = useState(false);
  const ask = () => {
    if (!radio) return;
    try {
      radio.help.ask();
      setNotStarted(false);
      // A light tap that it went out: never an alarm pattern (help from your party, not 911).
      haptic('askedForHand');
    } catch {
      // Kept already (the progress shows it), or nothing started: say so and leave the slide.
      setNotStarted(!radio.help.saved);
    }
  };
  return { radio, state, audience, progress, sharing, notStarted, ask };
}

const useStyles = makeUiStyles((ui) => ({
  // The sheet's own gap between title and detail, as when they were its children.
  progress: { gap: spacing[4] },
  title: { ...uiText('title'), color: ui.colors.warning },
  body: { ...uiText('body'), color: ui.colors.foreground },
}));
