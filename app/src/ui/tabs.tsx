import { UI_BORDER_WIDTH } from '@huntclub/design';
import { createContext, useContext, type ReactNode } from 'react';
import { Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { makeUiStyles, spacing as space, uiText, useUiTheme } from '../theme';
import { hitSlop } from './hit';

type Value = string;
const TabsContext = createContext<{ value: Value; onValueChange: (value: never) => void } | null>(
  null,
);

/**
 * Tabs, ported from packages/ui (redesign spec 5): a 40 track on `--muted` (radius lg, 3 inside),
 * 34 triggers (radius md), the active one on `--card` with the `--border` edge. Never orange.
 */
export function Tabs<T extends Value>({
  value,
  onValueChange,
  children,
}: {
  value: T;
  onValueChange: (value: T) => void;
  children: ReactNode;
}) {
  const styles = useStyles();
  return (
    <TabsContext.Provider value={{ value, onValueChange }}>
      <View style={styles.tabs}>{children}</View>
    </TabsContext.Provider>
  );
}

/** The track. Fits its triggers unless given a width (or `alignSelf: 'stretch'`). */
export function TabsList({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return (
    <View accessibilityRole="tablist" style={[styles.list, style]}>
      {children}
    </View>
  );
}

/**
 * One trigger. `badge` sits after the word (an unread count); `spoken` replaces the word for
 * screen readers when the badge adds to it ("Direct, 2 unread").
 */
export function TabsTrigger({
  value,
  label,
  badge,
  spoken,
}: {
  value: Value;
  label: string;
  badge?: ReactNode;
  spoken?: string;
}) {
  const styles = useStyles();
  const ui = useUiTheme();
  const tabs = useContext(TabsContext);
  if (!tabs) throw new Error('TabsTrigger must be inside Tabs');
  const active = tabs.value === value;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={spoken ?? label}
      accessibilityState={{ selected: active }}
      onPress={() => (tabs.onValueChange as (v: Value) => void)(value)}
      hitSlop={hitSlop(ui.control.tabsTrigger)}
      style={({ pressed }) => [
        styles.trigger,
        active && styles.active,
        pressed && !active && styles.pressed,
      ]}
    >
      <Text style={[styles.label, active && styles.activeLabel]}>{label}</Text>
      {badge ?? null}
    </Pressable>
  );
}

/** The panel for one value; nothing while another tab is active. */
export function TabsContent({ value, children }: { value: Value; children: ReactNode }) {
  const styles = useStyles();
  const tabs = useContext(TabsContext);
  return tabs?.value === value ? <View style={styles.content}>{children}</View> : null;
}

/** The web's p-[3px]: the track's inset around its triggers. */
const trackInset = (ui: { control: { tabs: number; tabsTrigger: number } }) =>
  (ui.control.tabs - ui.control.tabsTrigger) / 2;

const useStyles = makeUiStyles((ui) => ({
  tabs: { gap: space[2] },
  list: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    minHeight: ui.control.tabs,
    alignItems: 'center',
    gap: space[1] / 2,
    padding: trackInset(ui),
    borderRadius: ui.radius.lg,
    backgroundColor: ui.colors.muted,
  },
  trigger: {
    flex: 1,
    flexDirection: 'row',
    gap: space[1] + space[1] / 2,
    minHeight: ui.control.tabsTrigger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[3],
    borderRadius: ui.radius.md,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: 'transparent',
  },
  pressed: { backgroundColor: ui.colors.accent },
  active: {
    backgroundColor: ui.colors.card,
    borderColor: ui.colors.border,
    boxShadow: ui.effects['ui-shadow-xs'],
  },
  label: { ...uiText('label'), color: ui.colors['muted-foreground'], textAlign: 'center' },
  activeLabel: { color: ui.colors.foreground },
  content: { flex: 1 },
}));
