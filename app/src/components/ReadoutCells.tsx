import { UI_BORDER_WIDTH } from '@huntclub/design';
import type { LucideIcon } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { ICON_SIZE, makeUiStyles, spacing, uiText, useTextScale, useUiTheme } from '../theme';
import { WindArrowIcon } from './icons';

/** Units drawn small after a readout: "6:52" "am", "NW 6" "mph", "34" "°F", "Sunset + 30" "min". */
const UNIT = /^(.*\S)\s?(AM|PM|am|pm|mph|°F|min)$/;

/** Splits a readout into its number and its unit ("NW 6 mph" → "NW 6" and "mph"). */
export function splitUnit(short: string): { value: string; unit: string | null } {
  const [, value, unit] = UNIT.exec(short) ?? [];
  return value && unit ? { value, unit: unit.toLowerCase() } : { value: short, unit: null };
}

/** Above this text size the cells take two rows, so no readout is ever cut. */
const TWO_ROWS_FROM_FONT_SCALE = 1.5;

/** One labelled cell: its label (and icon), the readout, and for wind where the arrow points. */
export type ReadoutCell = {
  label: string;
  icon?: LucideIcon;
  value: string;
  /** The wind cell: where the arrow points. */
  towardDeg?: number | null;
  /** The cell with the longest readout: a little more room. */
  wide?: boolean;
};

/**
 * Readouts in hairline-divided cells (docs/DESIGN.md "Read out, do not decorate"): each a small
 * label over a tabular number with its unit drawn small. The map's conditions strip and the Club
 * tab's identity header. Above 150% text the cells take two rows.
 */
export function ReadoutCells({ cells }: { cells: readonly ReadoutCell[] }) {
  const styles = useStyles();
  const twoRows = useTextScale().scale >= TWO_ROWS_FROM_FONT_SCALE;
  return (
    <View style={styles.cells}>
      {cells.map((cell, index) => (
        <Cell
          key={cell.label}
          {...cell}
          twoRows={twoRows}
          // Hairlines only between cells: none before the first in each row, none above the first row.
          edgeLeft={twoRows ? index % 2 === 1 : index > 0}
          edgeTop={twoRows && index >= 2}
        />
      ))}
    </View>
  );
}

function Cell({
  label,
  icon: Icon,
  value,
  towardDeg = null,
  wide,
  twoRows,
  edgeLeft,
  edgeTop,
}: ReadoutCell & { twoRows: boolean; edgeLeft: boolean; edgeTop: boolean }) {
  const styles = useStyles();
  const ui = useUiTheme();
  const { value: number, unit } = splitUnit(value);
  return (
    <View
      style={[
        styles.cell,
        wide && styles.wide,
        twoRows && styles.half,
        edgeLeft && styles.edgeLeft,
        edgeTop && styles.edgeTop,
      ]}
    >
      <View style={styles.labelRow}>
        {Icon ? (
          <Icon
            size={ICON_SIZE.sm}
            color={ui.colors['muted-foreground']}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        ) : null}
        <Text style={styles.label}>{label}</Text>
      </View>
      <View style={styles.valueRow}>
        <Text style={styles.value}>
          {number}
          {unit ? <Text style={styles.unit}> {unit}</Text> : null}
        </Text>
        {towardDeg !== null ? <WindArrowIcon towardDeg={towardDeg} /> : null}
      </View>
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  cells: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    paddingHorizontal: spacing.sm + spacing.xs / 2,
    paddingVertical: spacing.sm,
    borderColor: ui.colors.border,
    gap: spacing.xs / 2,
  },
  edgeLeft: { borderLeftWidth: UI_BORDER_WIDTH },
  edgeTop: { borderTopWidth: UI_BORDER_WIDTH },
  wide: { flexGrow: 1.3 },
  half: { flexBasis: '50%' },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  label: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  valueRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs / 2 },
  value: { ...uiText('stat'), color: ui.colors.foreground },
  unit: { ...uiText('small'), color: ui.colors['muted-foreground'] },
}));
