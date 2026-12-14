import { Text } from 'react-native';

import { SlideToConfirm } from '../components/SlideToConfirm';
import { makeUiStyles, uiText } from '../theme';
import { Sheet } from '../ui';
import { useCheckInActions, type CheckInRadio } from './CheckInRadio';
import { SendStatusText } from './SendStatusText';

export const SLIDE_TO_CHECK_OUT = 'Slide to check out';

type Props = { radio: CheckInRadio | null; visible: boolean; onClose: () => void };

/**
 * Check Out from the map: the same slide-to-confirm as the Check In screen, which it follows in
 * staying open while the check-out goes: it closes once sent, and a radio that did not send it is
 * said (and read out) here, with the slide to try again.
 */
export function CheckOutSheet({ radio, visible, onClose }: Props) {
  const styles = useStyles();
  const { checkOut, status } = useCheckInActions(radio);
  return (
    <Sheet visible={visible} title="Check out" onClose={onClose}>
      <Text style={styles.body}>Your party stops seeing where you are once you check out.</Text>
      <SlideToConfirm
        label={SLIDE_TO_CHECK_OUT}
        onConfirm={() => void checkOut(onClose)}
        disabled={!radio}
        disabledReason="Connect your radio to check out."
      />
      <SendStatusText status={status} />
    </Sheet>
  );
}

const useStyles = makeUiStyles((ui) => ({
  body: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
