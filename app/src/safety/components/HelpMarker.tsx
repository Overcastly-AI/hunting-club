import { mapChrome, mapLabelText } from '@huntclub/design';
import { describeAge } from '@huntclub/shared';
import { Marker } from '@maplibre/maplibre-react-native';
import { AlarmClock, Hand } from 'lucide-react-native';
import { View } from 'react-native';

import { MapLabel } from '../../map/components/MapLabel';
import { MARKER_ANCHOR, MarkerHitArea, labelFromBox } from '../../map/components/MarkerHitArea';
import { makeUiStyles, useUiTheme } from '../../theme';
import { ControlIcon } from '../../ui/icon';
import type { IncomingAlert } from '../alerts';

const { hunter: HUNTER, help: HELP } = mapChrome.markers;

/** What the pin says after the name, per kind of alert. */
export const HELP_MARKER_WORDS: Record<IncomingAlert['kind'], string> = {
  help: 'asked for a hand',
  overdue: 'is overdue',
};

/**
 * Someone who asked for a hand, or is overdue, on the map (`mapChrome.markers.help`): a hunter's
 * 32 px circle in its 48 px tap box, but on the Ask for a Hand gold (`--warning-tint` fill, a
 * solid `--warning` ring) with a hand (an alarm clock when overdue) in place of the initials,
 * and beside it, with no box, their name over what (in `--warning`) and how long ago it was
 * heard. Never red, never a siren or a flash: a hunter asking their party or club for a hand.
 */
export function HelpMarker({ alert, now }: { alert: IncomingAlert; now: number }) {
  const styles = useStyles();
  const ui = useUiTheme();
  if (!alert.pin) return null;
  const what = HELP_MARKER_WORDS[alert.kind];
  const age = describeAge(now - alert.heardAt);
  return (
    <Marker id={`alert-${alert.key}`} lngLat={[alert.pin.lon, alert.pin.lat]} {...MARKER_ANCHOR}>
      <View
        accessible
        accessibilityLabel={`${alert.name} ${what}, ${age.spoken}`}
        style={styles.row}
      >
        <MarkerHitArea testID="help-hit-area">
          <View testID="help-ring" style={styles.circle}>
            <ControlIcon
              icon={alert.kind === 'help' ? Hand : AlarmClock}
              size={HELP.icon}
              color={ui.colors.warning!}
            />
          </View>
        </MarkerHitArea>
        <MapLabel
          testID="help-label"
          text={mapLabelText(alert.name).text}
          detail={`${what}, ${age.short.toLowerCase()}`}
          detailTone="warning"
          style={styles.label}
        />
      </View>
    </Marker>
  );
}

const useStyles = makeUiStyles((ui) => ({
  row: { flexDirection: 'row', alignItems: 'center' },
  // The hunter marker's circle (a minimum, as there: it never shrinks), in Ask for a Hand's gold.
  circle: {
    minWidth: HUNTER.size,
    minHeight: HUNTER.size,
    borderRadius: ui.radius.full,
    borderWidth: HUNTER.ring,
    borderStyle: 'solid',
    borderColor: ui.colors.warning,
    backgroundColor: ui.colors['warning-tint'],
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: ui.effects['ui-shadow-lg'],
  },
  label: { marginLeft: labelFromBox(HUNTER.size) },
}));
