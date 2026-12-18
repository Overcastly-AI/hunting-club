import { READOUT_LABELS, type ConditionsReadout, type Wording } from '@huntclub/shared';
import { Sunrise, Sunset } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { ReadoutCells, type ReadoutCell } from '../../components/ReadoutCells';
import { makeUiStyles, spacing, uiText } from '../../theme';

type Props = {
  readout: ConditionsReadout;
  /** "Updated 3 hr ago" once the forecast is old; null while it is current. */
  updated?: Wording | null;
};

/**
 * The conditions strip (docs/DESIGN.md "Read out, do not decorate"): sunrise, sunset, wind
 * from and temperature in hairline-divided cells, condensed tabular numbers. Anything not known
 * is "—". Sunrise and sunset only: never legal shooting hours.
 */
export function ReadoutStrip({ readout, updated }: Props) {
  const styles = useStyles();
  const spoken = [
    `Sunrise ${readout.sunrise.spoken}, sunset ${readout.sunset.spoken}.`,
    `Wind ${readout.wind.spoken}.`,
    `Temperature ${readout.temperature.spoken}.`,
    updated ? `${updated.spoken}.` : null,
  ];
  return (
    <View accessible accessibilityLabel={spoken.filter(Boolean).join(' ')}>
      <ReadoutCells cells={cells(readout)} />
      {updated ? <Text style={styles.updated}>{updated.short}</Text> : null}
    </View>
  );
}

/** The four cells, in the order the site, the admin and the phone all use. */
const cells = (readout: ConditionsReadout): ReadoutCell[] => [
  { label: READOUT_LABELS.sunrise, icon: Sunrise, value: readout.sunrise.short },
  { label: READOUT_LABELS.sunset, icon: Sunset, value: readout.sunset.short },
  {
    label: READOUT_LABELS.wind,
    value: readout.wind.short,
    towardDeg: readout.wind.towardDeg,
    wide: true,
  },
  { label: READOUT_LABELS.temperature, value: readout.temperature.short },
];

const useStyles = makeUiStyles((ui) => ({
  updated: {
    ...uiText('small'),
    color: ui.colors['muted-foreground'],
    paddingHorizontal: spacing.sm + spacing.xs / 2,
    paddingBottom: spacing.sm,
  },
}));
