import { STAND_PICKER } from '@huntclub/design';
import { Pressable, Text } from 'react-native';

import { Sheet } from '../../components/Sheet';
import { StandSquare } from '../../components/StandSquare';
import { makeStyles, sizes, spacing, textStyles } from '../../theme';
import { openStandAccessibilityLabel } from '../labels';
import type { OpenStandOnMap } from '../types';

type Props = {
  /** The stands close together that a tap landed on (`standGroups`), in the map's order. */
  stands: readonly OpenStandOnMap[];
  visible: boolean;
  /** A row: shows that stand's name on the map. */
  onSelect: (id: string) => void;
  onClose: () => void;
};

/**
 * Which stand? Where stands' 48 px targets overlap on the map (a low zoom, or stands a few
 * metres apart), a tap on any of them lists them all here, one row at least 48 px tall each
 * with its square and name, so no stand hides another (docs/DESIGN.md "Map chrome" 8; the web
 * floats the same list beside the stand).
 */
export function StandPickerSheet({ stands, visible, onSelect, onClose }: Props) {
  const styles = useStyles();
  return (
    <Sheet visible={visible} title={STAND_PICKER.title} onClose={onClose}>
      {stands.map((stand) => (
        <Pressable
          key={stand.id}
          testID="stand-picker-row"
          accessibilityRole="button"
          accessibilityLabel={openStandAccessibilityLabel(stand)}
          onPress={() => onSelect(stand.id)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <StandSquare type={stand.type} />
          <Text style={styles.name} numberOfLines={2}>
            {stand.name}
          </Text>
        </Pressable>
      ))}
    </Sheet>
  );
}

const useStyles = makeStyles((theme) => ({
  row: {
    minHeight: sizes.listRow,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + spacing.xs,
    paddingHorizontal: spacing.xs / 2,
    borderTopWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  pressed: { backgroundColor: theme.colors.raised },
  name: { ...textStyles.body, color: theme.colors.text, flex: 1 },
}));
