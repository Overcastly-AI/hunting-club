import { router } from 'expo-router';
import { Bluetooth, RadioOff } from 'lucide-react-native';

import { Alert, Button } from '../../ui';
import { radioCopy } from '../copy';
import type { RadioLinkState } from '../RadioController';
import { useOptionalRadio } from '../RadioProvider';
import { PAIR_RADIO_ROUTE } from '../routes';

type Props = {
  /** Why this screen needs the radio (radioCopy.needsRadio). */
  reason: string;
};

/**
 * The link state worth naming: none or disconnected as is; any other means the radio is paired
 * and on its way (a link that is up but whose services are not ready yet reads as loading).
 */
function shownLink(link: RadioLinkState, paired: boolean): RadioLinkState {
  if (!paired) return 'none';
  return link === 'ready' ? 'loading' : link;
}

/**
 * The one "needs a radio" block for Check In, Ask for a Hand and Chat: the link in words, why this
 * screen needs the radio, and "Pair your radio" to the pair screen. A paired radio that is
 * reconnecting gets no button: it is on its way back. Plain card colours, never a warning or an
 * alarm: no radio is a setup step, not an emergency.
 */
export function NeedsRadio({ reason }: Props) {
  const radio = useOptionalRadio();
  const link = shownLink(radio?.link ?? 'none', !!radio?.pairedRadio);
  const canPair = link === 'none' || link === 'disconnected';
  return (
    <Alert
      icon={RadioOff}
      title={radioCopy.link[link]}
      action={
        canPair ? (
          <Button
            variant="outline"
            size="lg"
            icon={Bluetooth}
            label={radioCopy.pair.title}
            onPress={() => router.push(PAIR_RADIO_ROUTE)}
          />
        ) : null
      }
    >
      {reason}
    </Alert>
  );
}
