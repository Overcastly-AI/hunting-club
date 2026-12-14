import { ArrowLeft, Unlink } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { Screen } from '../components/Screen';
import { radioCopy } from '../radio/copy';
import type { ChannelInfo } from '../radio/radioLink';
import { useRadio } from '../radio/RadioProvider';
import { makeUiStyles, spacing, tabularNums, uiText } from '../theme';
import { Button, ListGroup, ListGroupBody, ListRow, ListRowIcon } from '../ui';
import { advancedRadioCopy as copy } from './advancedRadioCopy';

type Props = {
  /** After "Forget and re-pair" has forgotten the radio: open Pair your radio. */
  onForgotten: () => void;
  onDone: () => void;
};

/**
 * Advanced radio settings (docs/SPEC.md "Channels and onboarding"): what other Meshtastic apps
 * show of the paired radio, read only: its name, firmware, region, modem preset, role and channel
 * names (never a key), and "Forget and re-pair". The one screen whose words name channels,
 * presets or regions; it opens only from the last row of Your radio. Works offline: everything
 * here comes from the radio over Bluetooth.
 */
export function AdvancedRadioScreen({ onForgotten, onDone }: Props) {
  const { link, radio, pairedRadio, channels, forget } = useRadio();
  const read = link === 'ready' && radio !== null;
  const name = radio?.longName ?? pairedRadio?.name;
  return (
    <Screen title={copy.title} description={copy.intro}>
      <ListGroup title={copy.radio.title}>
        {name ? <Readout label={copy.radio.name} value={name} /> : null}
        {read ? (
          <>
            <Readout
              label={copy.radio.firmware}
              value={radio.firmwareVersion ?? copy.radio.notSet}
              measured
            />
            <Readout label={copy.radio.region} value={radio.region ?? copy.radio.notSet} />
            <Readout label={copy.radio.preset} value={radio.preset ?? copy.radio.notSet} />
            <Readout label={copy.radio.role} value={radio.role ?? copy.radio.notSet} />
          </>
        ) : (
          <ListGroupBody>
            <Unread />
          </ListGroupBody>
        )}
      </ListGroup>
      {read && channels.length > 0 ? <ChannelNames channels={channels} /> : null}
      {pairedRadio ? (
        <ListGroup>
          <ListRow
            leading={<ListRowIcon icon={Unlink} />}
            title={radioCopy.repair.title}
            detail={copy.repair.detail}
            onPress={() =>
              void forget().then((forgotten) => {
                if (forgotten) onForgotten();
              })
            }
          />
        </ListGroup>
      ) : null}
      <Button variant="outline" icon={ArrowLeft} label={copy.back} onPress={onDone} />
    </Screen>
  );
}

/** The radio's channels by name (never a key): the primary first, as the radio lists them. */
function ChannelNames({ channels }: { channels: readonly ChannelInfo[] }) {
  return (
    <ListGroup title={copy.channels.title}>
      {channels.map((channel) => (
        <Readout
          key={channel.index}
          label={channel.primary ? copy.channels.primary : copy.channels.secondary(channel.index)}
          value={channel.name}
        />
      ))}
    </ListGroup>
  );
}

/** One setting read off the radio: its name over its value, read out as one ("Region, US"). */
function Readout({ label, value, measured }: { label: string; value: string; measured?: boolean }) {
  const styles = useStyles();
  return (
    <View accessible accessibilityLabel={`${label}, ${value}`} style={styles.readout}>
      <Text style={styles.label}>{label}</Text>
      <Text selectable style={[styles.value, measured && styles.measured]}>
        {value}
      </Text>
    </View>
  );
}

function Unread() {
  const styles = useStyles();
  return <Text style={styles.unread}>{copy.radio.unread}</Text>;
}

const useStyles = makeUiStyles((ui) => ({
  readout: {
    minHeight: ui.control.listRow,
    justifyContent: 'center',
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
  },
  label: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  value: { ...uiText('body'), color: ui.colors.foreground },
  measured: tabularNums,
  unread: { ...uiText('body'), color: ui.colors['muted-foreground'] },
}));
