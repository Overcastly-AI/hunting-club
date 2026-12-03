import { UI_BORDER_WIDTH } from '@huntclub/design';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { makeUiStyles, spacing, uiText, useUiTheme } from '../theme';
import { ControlIcon } from './icon';

/** A list section header's height (redesign spec 6.8). */
const SECTION_HEAD = 32;

type RowProps = {
  /** A 32 px tile or avatar, or a 20 px icon. */
  leading?: ReactNode;
  title: string;
  /** The second line, 13 muted (a string, or Text with a toned part). */
  detail?: ReactNode;
  /** At the right: a time (13 tabular) or a word. */
  trailing?: ReactNode;
  /** A ChevronRight: the row opens something. */
  chevron?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /**
   * A hairline above it (the default: rows in a sheet's list). Off for a row on its own, as the
   * web's `listRow`: no edge, radius md, `--accent` when pressed.
   */
  divided?: boolean;
  /** Takes no presses (and says so): while something else is under way. */
  disabled?: boolean;
  /** Its action is under way (screen readers hear "busy"). */
  busy?: boolean;
  testID?: string;
};

/**
 * A list row (redesign spec 3 and 6.8, the web's `listRow`): 48 tall, its tile or icon, its title
 * (16/500) over a 13 muted line, and what it ends with; in a list, a hairline above it. Pressable
 * when it does something; else one element for screen readers.
 */
export function ListRow(props: RowProps) {
  const styles = useStyles();
  const ui = useUiTheme();
  const box = props.divided === false ? styles.single : styles.divided;
  const body = (
    <>
      {props.leading ?? null}
      <View style={styles.texts}>
        <Text style={styles.title}>{props.title}</Text>
        {props.detail ? <Text style={styles.detail}>{props.detail}</Text> : null}
      </View>
      {props.trailing ?? null}
      {props.chevron ? (
        <ControlIcon
          icon={ChevronRight}
          size={ui.control.icon}
          color={ui.colors['muted-foreground']}
        />
      ) : null}
    </>
  );
  if (!props.onPress) {
    return (
      <View
        testID={props.testID}
        accessible
        accessibilityLabel={props.accessibilityLabel}
        style={[styles.row, box]}
      >
        {body}
      </View>
    );
  }
  return (
    <Pressable
      testID={props.testID}
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.title}
      accessibilityHint={props.accessibilityHint}
      accessibilityState={{ disabled: !!props.disabled, busy: !!props.busy }}
      disabled={!!props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [styles.row, box, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  );
}

/** A row's 20 px icon, muted, where a tile would be (as wide as the 32 px avatar). */
export function ListRowIcon({ icon }: { icon: LucideIcon }) {
  const styles = useStyles();
  const ui = useUiTheme();
  return (
    <View style={styles.icon}>
      <ControlIcon icon={icon} size={ui.control.icon} color={ui.colors['muted-foreground']} />
    </View>
  );
}

/** A list section's header: 32 tall, 13/500 muted, sentence case, and what follows it. */
export function ListSection({ title, aside }: { title: string; aside?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      {aside ?? null}
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  row: {
    minHeight: ui.control.listRow,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingVertical: spacing[1],
  },
  divided: { borderTopWidth: UI_BORDER_WIDTH, borderColor: ui.colors.border },
  single: { borderRadius: ui.radius.md, paddingHorizontal: spacing[2] },
  icon: { width: ui.control.avatar, alignItems: 'center' },
  pressed: { backgroundColor: ui.colors.accent },
  texts: { flex: 1 },
  title: { ...uiText('label'), color: ui.colors.foreground },
  detail: { ...uiText('small'), color: ui.colors['muted-foreground'] },
  section: {
    minHeight: SECTION_HEAD,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing[2],
    paddingBottom: spacing[1] + spacing[1] / 2,
  },
  sectionTitle: { ...uiText('sectionHead'), color: ui.colors['muted-foreground'] },
}));
