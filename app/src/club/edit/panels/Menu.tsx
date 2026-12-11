import { EDIT_MENU } from '@huntclub/shared';
import type { Plus } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { makeUiStyles, spacing } from '../../../theme';
import { Button } from '../../../ui';

/** The Add menu's rows, named as its button is. */
export function Menu({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.menu} accessibilityRole="menu" accessibilityLabel={EDIT_MENU.open.name}>
      {children}
    </View>
  );
}

/** One row of the resting sheet: a menu item or a saved area, a full-width 48 px button. */
export function MenuRow(props: {
  icon: typeof Plus;
  label: string;
  /**
   * Its spoken name when it is not the label alone, built from the label so the spoken name
   * always holds what the row shows (WCAG 2.5.3, as on the web): "Edit North 40".
   */
  spoken?: (label: string) => string;
  onPress: () => void;
}) {
  return (
    <Button
      variant="ghost"
      icon={props.icon}
      label={props.label}
      {...(props.spoken ? { spoken: props.spoken(props.label) } : {})}
      onPress={props.onPress}
    />
  );
}

const useStyles = makeUiStyles(() => ({
  menu: { gap: spacing.xs },
}));
