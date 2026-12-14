import { UserPlus } from 'lucide-react-native';
import { Text } from 'react-native';

import { makeUiStyles, uiText } from '../theme';
import { Alert, Button } from '../ui';

/** The way out of a join confirmation, the same on every one. */
export const JOIN_CONFIRM_CANCEL = 'Cancel';

type Props = {
  /** What to know before going on (a code that differs from the one saved), said first. */
  warning?: string | undefined;
  /** What joining does, in a sentence or two. */
  body: string;
  /** The join action's name, as the title asks it ("Join party", "Use this code"). */
  joinLabel: string;
  onJoin: () => void;
  onCancel: () => void;
};

/**
 * The step between reading a Party or Club QR code and acting on it: nothing reaches the radio or
 * the phone's saved clubs until the hunter says so, since a printed code can be anyone's. Its
 * title is the screen's or sheet's own ("Join this party?"); one main action, then Cancel.
 */
export function JoinConfirmation({ warning, body, joinLabel, onJoin, onCancel }: Props) {
  const styles = useStyles();
  return (
    <>
      {warning ? <Alert variant="warning">{warning}</Alert> : null}
      <Text style={styles.body}>{body}</Text>
      <Button variant="default" size="lg" icon={UserPlus} label={joinLabel} onPress={onJoin} />
      <Button variant="outline" label={JOIN_CONFIRM_CANCEL} onPress={onCancel} />
    </>
  );
}

const useStyles = makeUiStyles((ui) => ({
  body: { ...uiText('body'), color: ui.colors.foreground },
}));
