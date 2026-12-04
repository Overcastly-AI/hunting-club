import { UI_BORDER_WIDTH } from '@huntclub/design';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import {
  Children,
  createContext,
  Fragment,
  isValidElement,
  useContext,
  type ReactNode,
} from 'react';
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
  /**
   * A small control at the right (a Share button) on a row that is not pressed itself. The row
   * is then not one element for screen readers, so the control stays reachable.
   */
  action?: ReactNode;
  /** A ChevronRight: the row opens something. */
  chevron?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /**
   * A hairline above it (the default: rows in a sheet's list). Off for a row on its own, as the
   * web's `listRow`: no edge, radius md, `--accent` when pressed. Ignored inside a ListGroup,
   * which draws the hairlines between its rows.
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
  const grouped = useContext(InGroup);
  const box = grouped ? styles.grouped : props.divided === false ? styles.single : styles.divided;
  const body = (
    <>
      {props.leading ?? null}
      <View style={styles.texts}>
        <Text style={styles.title}>{props.title}</Text>
        {props.detail ? <Text style={styles.detail}>{props.detail}</Text> : null}
      </View>
      {props.trailing ?? null}
      {props.action ?? null}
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
        accessible={!props.action}
        accessibilityLabel={props.action ? undefined : props.accessibilityLabel}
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

/** True inside a ListGroup: its rows take the group's side padding and no edge of their own. */
const InGroup = createContext(false);

/**
 * A group of rows, as iOS Settings draws one: an optional ListSection header over one `--card`
 * plate (1 px `--border`, radius lg) whose rows are divided by hairlines inset 16 from its left
 * edge. A row action is a ListRow here, never a full-width button. Nothing when it has no rows.
 */
export function ListGroup({
  title,
  aside,
  children,
  testID,
}: {
  title?: string;
  aside?: ReactNode;
  children?: ReactNode;
  testID?: string;
}) {
  const styles = useStyles();
  const items = Children.toArray(children);
  if (items.length === 0) return null;
  return (
    <View testID={testID}>
      {title ? <ListSection title={title} aside={aside} /> : null}
      <View style={styles.group}>
        <InGroup.Provider value>
          {items.map((item, i) => (
            <Fragment key={isValidElement(item) && item.key !== null ? item.key : i}>
              {i > 0 ? (
                <View
                  testID="list-group-hairline"
                  importantForAccessibility="no"
                  accessibilityElementsHidden
                  style={styles.groupDivider}
                />
              ) : null}
              {item}
            </Fragment>
          ))}
        </InGroup.Provider>
      </View>
    </View>
  );
}

/** Content in a ListGroup that is not a row (a QR code, a segmented control): padded 16. */
export function ListGroupBody({ children }: { children?: ReactNode }) {
  return <View style={useStyles().groupBody}>{children}</View>;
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
  grouped: { paddingHorizontal: spacing[4] },
  group: {
    backgroundColor: ui.colors.card,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    borderRadius: ui.radius.lg,
    overflow: 'hidden',
  },
  groupDivider: {
    height: UI_BORDER_WIDTH,
    marginStart: spacing[4],
    backgroundColor: ui.colors.border,
  },
  groupBody: { padding: spacing[4], gap: spacing[3] },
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
