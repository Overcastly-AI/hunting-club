import { router } from 'expo-router';
import { Bluetooth, RadioOff } from 'lucide-react-native';

import { bluetoothWarning } from '../../permissions/phoneWarnings';
import { Alert, Button, type ButtonSize } from '../../ui';
import { radioCopy } from '../copy';
import type { RadioLinkState } from '../RadioController';
import { useOptionalRadio } from '../RadioProvider';
import { PAIR_RADIO_ROUTE } from '../routes';

type Props = {
  /** Why this screen needs the radio (radioCopy.needsRadio). */
  reason: string;
};

/** "Pair your radio": the one button to the pair screen (here and on the map pill's card). */
export function PairRadioButton({
  onPress = () => router.push(PAIR_RADIO_ROUTE),
  size,
}: {
  /** Defaults to opening the pair screen; the map pill also closes its card first. */
  onPress?: () => void;
  size?: ButtonSize;
}) {
  return (
    <Button
      variant="outline"
      icon={Bluetooth}
      label={radioCopy.pair.title}
      onPress={onPress}
      {...(size ? { size } : {})}
    />
  );
}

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
 * reconnecting gets no button: it is on its way back. One waiting on Bluetooth gets its fix
 * (Open Settings, or Allow Bluetooth) instead. Plain card colours, never a warning or an
 * alarm: no radio is a setup step, not an emergency.
 */
export function NeedsRadio({ reason }: Props) {
  const radio = useOptionalRadio();
  const link = shownLink(radio?.link ?? 'none', !!radio?.pairedRadio);
  const canPair = link === 'none' || link === 'disconnected';
  const warning = radio ? bluetoothWarning(link, radio.allowBluetooth) : null;
  return (
    <Alert
      icon={RadioOff}
      title={radioCopy.link[link]}
      action={
        warning ? (
          <Button
            variant="outline"
            size="lg"
            label={warning.action.label}
            onPress={warning.action.run}
          />
        ) : canPair ? (
          <PairRadioButton size="lg" />
        ) : null
      }
    >
      {reason}
    </Alert>
  );
}
