import type { ReactNode } from 'react';
import { Text } from 'react-native';

import { makeUiStyles, uiText } from '../theme';

/** A field's label (16/20/500 on touch). Drawn only: the control itself carries the spoken name. */
export function Label({ children, disabled }: { children: ReactNode; disabled?: boolean }) {
  const styles = useStyles();
  return (
    <Text
      importantForAccessibility="no"
      accessibilityElementsHidden
      style={[styles.label, disabled && styles.disabled]}
    >
      {children}
    </Text>
  );
}

const useStyles = makeUiStyles((ui) => ({
  label: { ...uiText('label'), color: ui.colors.foreground },
  disabled: { color: ui.colors['muted-foreground'] },
}));
