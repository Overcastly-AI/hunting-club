import { joinMeta } from '@huntclub/design';
import { describeBattery } from '@huntclub/mesh';
import { Radio, RadioOff } from 'lucide-react-native';
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { useNow } from '../../hooks/useNow';
import { makeUiStyles, spacing, uiText } from '../../theme';
import { ADVANCED_RADIO_ROUTE } from '../../settings/routes';
import { Alert, Badge, Button } from '../../ui';
import { batteryText } from '../battery';
import { radioCopy } from '../copy';
import { useRadio, useRadioSetup } from '../RadioProvider';

/**
 * One-line link status, plus the radio's name, battery and software when known, and a warning
 * when the app's settings did not get onto the radio (with a way to finish).
 */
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
      {ready ? <RadioSetupNotice /> : null}
    </View>
  );
}

const setupCopy = radioCopy.setup;

/** "Radio setup didn't finish" with Try again; a radio with no region goes to Advanced. */
function RadioSetupNotice() {
  const setup = useRadioSetup();
  if (setup?.status === 'failed') {
    return (
      <Alert
        variant="warning"
        live
        title={setupCopy.failedTitle}
        action={<Button label={setupCopy.retry} variant="outline" onPress={setup.retry} />}
      >
        {setupCopy.failed}
      </Alert>
    );
  }
  if (setup?.status === 'region-unset') {
    return (
      <Alert
        variant="warning"
        live
        title={setupCopy.needsSettingTitle}
        action={
          <Button
            label={setupCopy.openAdvanced}
            variant="outline"
            onPress={() => router.push(ADVANCED_RADIO_ROUTE)}
          />
        }
      >
        {setupCopy.needsSetting}
      </Alert>
    );
  }
  return null;
}

const useStyles = makeUiStyles((ui) => ({
  status: { gap: spacing.xs },
  name: { ...uiText('label'), color: ui.colors.foreground },
  detail: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
