import { joinMeta } from '@huntclub/design';
import { describeBattery } from '@huntclub/mesh';
import { Radio, RadioOff } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { useNow } from '../../hooks/useNow';
import { makeUiStyles, spacing, uiText } from '../../theme';
import { Badge } from '../../ui';
import { batteryText } from '../battery';
import { radioCopy } from '../copy';
import { useRadio } from '../RadioProvider';

/** One-line link status, plus the radio's name, battery and software when known. */
export function RadioStatus() {
  const styles = useStyles();
  const { link, radio, pairedRadio } = useRadio();
  const now = useNow();
  const ready = link === 'ready';
  const details =
    ready && radio
      ? joinMeta([
          batteryText(describeBattery(radio.batteryLevel, radio.batteryAt, now)),
          radio.firmwareVersion ? radioCopy.info.firmware(radio.firmwareVersion) : null,
        ])
      : '';
  const name = radio?.longName ?? pairedRadio?.name;

  return (
    <View style={styles.status} accessibilityRole="summary">
      <Badge
        variant={ready ? 'success' : 'secondary'}
        icon={ready ? Radio : RadioOff}
        label={radioCopy.link[link]}
      />
      {name ? <Text style={styles.name}>{name}</Text> : null}
      {details ? <Text style={styles.detail}>{details}</Text> : null}
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  status: { gap: spacing.xs },
  name: { ...uiText('label'), color: ui.colors.foreground },
  detail: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
