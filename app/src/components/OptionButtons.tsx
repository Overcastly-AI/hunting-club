import { Check } from 'lucide-react-native';
import { View } from 'react-native';

import { makeUiStyles, spacing } from '../theme';
import { Button } from '../ui';

type Props<T extends string> = {
  options: readonly T[];
  onPress: (option: T) => void;
  /** Spoken label; defaults to the option text. */
  accessibilityLabelFor?: (option: T) => string;
  /** Shows one option as picked, for pick-one rows. */
  selected?: T;
  disabled?: boolean;
  /** Two equal columns (the chat's quick replies) instead of a wrapping row. */
  grid?: boolean;
};

/**
 * A wrapping row (or a two-column grid) of outline Buttons: quick replies, species picks. The
 * picked one is `secondary` with a tick, so it is never shown by colour alone. 8 apart, so the
 * 48 hit areas of the 40 px buttons touch but never overlap.
 */
export function OptionButtons<T extends string>({
  options,
  onPress,
  accessibilityLabelFor,
  selected,
  disabled,
  grid,
}: Props<T>) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      {options.map((option) => {
        const picked = selected === option;
        return (
          <Button
            key={option}
            variant={picked ? 'secondary' : 'outline'}
            label={option}
            spoken={accessibilityLabelFor?.(option) ?? option}
            {...(picked ? { icon: Check } : {})}
            {...(selected === undefined ? {} : { selected: picked })}
            disabled={disabled}
            onPress={() => onPress(option)}
            style={grid ? styles.half : undefined}
          />
        );
      })}
    </View>
  );
}

const useStyles = makeUiStyles(() => ({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  // Two per row: each takes half the row less half the gap.
  half: { flexGrow: 1, flexBasis: '40%' },
}));
