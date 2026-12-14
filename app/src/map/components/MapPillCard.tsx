import { UI_BORDER_WIDTH, mapChrome } from '@huntclub/design';
import { OVERDUE_ALERT_LABEL, type ConditionsReadout, type Wording } from '@huntclub/shared';
import { TriangleAlert, Users } from 'lucide-react-native';
import { Text, View } from 'react-native';

import type { PhoneWarning } from '../../permissions/phoneWarnings';
import { PairRadioButton } from '../../radio/ui/NeedsRadio';
import { makeUiStyles, spacing, uiText, useUiTheme } from '../../theme';
import { Button } from '../../ui';
import { ControlIcon } from '../../ui/icon';
import { MESH_QUIET_DETAIL, type MeshStatusText } from '../meshStatus';
import { MeshDot } from './MeshDot';
import { ReadoutStrip } from './ReadoutStrip';

/** The card's Party link. */
export const PARTY_LINK = 'Party and club';

const PILL = mapChrome.pill;

type Props = {
  readout: ConditionsReadout;
  /** "Updated 3 hr ago" once the forecast is old. */
  weatherUpdated?: Wording | null | undefined;
  /** While checked in: when the overdue alert goes out, if the phone knows. */
  overdueAt?: Wording | null | undefined;
  status: MeshStatusText;
  /** With no radio (and Bluetooth not refused): Pair your radio under the mesh row. */
  offerPair: boolean;
  warnings: readonly PhoneWarning[];
  onPairRadio: () => void;
  onParty: () => void;
};

/**
 * The card under the top pill (MapPill): sunrise, sunset, wind and temperature, the overdue time,
 * the mesh in words (with no radio, and Pair your radio under it), each phone warning with its
 * fix, and the Party link.
 */
export function MapPillCard({
  readout,
  weatherUpdated,
  overdueAt,
  status,
  offerPair,
  warnings,
  onPairRadio,
  onParty,
}: Props) {
  const styles = useStyles();
  const quiet = status.tone === 'quiet';
  return (
    <View testID="map-pill-card" style={styles.card}>
      <ReadoutStrip readout={readout} updated={weatherUpdated} />
      {overdueAt ? (
        <View
          accessible
          accessibilityLabel={`${OVERDUE_ALERT_LABEL} ${overdueAt.spoken}`}
          style={styles.row}
        >
          <Text style={styles.rowLabel}>{OVERDUE_ALERT_LABEL}</Text>
          <Text style={styles.rowValue}>{overdueAt.short}</Text>
        </View>
      ) : null}
      <View accessible style={styles.row}>
        <MeshDot tone={status.tone} size={PILL.dot} />
        <View style={styles.texts}>
          <Text style={[styles.rowValue, quiet && styles.quiet]}>{status.text}</Text>
          {quiet ? <Text style={styles.rowLabel}>{MESH_QUIET_DETAIL}</Text> : null}
        </View>
      </View>
      {offerPair ? (
        <View style={styles.pair}>
          <PairRadioButton onPress={onPairRadio} />
        </View>
      ) : null}
      {warnings.map((warning) => (
        <PhoneWarningRow key={warning.id} warning={warning} />
      ))}
      <View style={styles.link}>
        <Button variant="outline" icon={Users} label={PARTY_LINK} onPress={onParty} />
      </View>
    </View>
  );
}

/** A phone warning: its words, then its fix. */
function PhoneWarningRow({ warning }: { warning: PhoneWarning }) {
  const styles = useStyles();
  const ui = useUiTheme();
  return (
    <View testID={`phone-warning-${warning.id}`} style={styles.warning}>
      <View accessible style={styles.warningWords}>
        <ControlIcon icon={TriangleAlert} size={PILL.icon} color={ui.colors.warning} />
        <View style={styles.texts}>
          <Text style={[styles.rowValue, styles.quiet]}>{warning.title}</Text>
          <Text style={styles.rowLabel}>{warning.detail}</Text>
        </View>
      </View>
      <Button variant="outline" label={warning.action.label} onPress={warning.action.run} />
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  // The card drops from the pill (a popover): hairline-divided rows, not a stack of cards.
  card: {
    alignSelf: 'stretch',
    backgroundColor: ui.colors.popover,
    borderRadius: ui.radius.lg,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    boxShadow: ui.effects['ui-shadow-md'],
    overflow: 'hidden',
  },
  row: {
    minHeight: ui.control.listRow,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[1],
    borderTopWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
  },
  texts: { flex: 1 },
  rowLabel: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  rowValue: { ...uiText('label'), color: ui.colors.foreground },
  quiet: { color: ui.colors.warning },
  link: { padding: spacing[3], borderTopWidth: UI_BORDER_WIDTH, borderColor: ui.colors.border },
  // Under the mesh row it belongs to: no hairline between them.
  pair: { paddingHorizontal: spacing[3], paddingBottom: spacing[3] },
  // A phone warning: its words, then its fix, under one hairline.
  warning: {
    gap: spacing[2],
    padding: spacing[3],
    borderTopWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
  },
  warningWords: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2] },
}));
