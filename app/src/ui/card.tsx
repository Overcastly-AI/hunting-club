import { UI_BORDER_WIDTH } from '@huntclub/design';
import type { ReactNode } from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { makeUiStyles, spacing as space, uiText } from '../theme';

/**
 * Card, ported from packages/ui (redesign spec 5): `--card`, a 1 px `--border`, radius lg,
 * padding 16, 16 between its parts. No shadow on a page.
 */
type Slot = { children?: ReactNode; style?: StyleProp<ViewStyle> };

export function Card({ children, style }: Slot) {
  return <View style={[useStyles().card, style]}>{children}</View>;
}

/** Title and description, with an optional CardAction at the right. */
export function CardHeader({ children, style }: Slot) {
  return <View style={[useStyles().header, style]}>{children}</View>;
}

/** The title (16/24/600), read as a heading. */
export function CardTitle({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" style={useStyles().title}>
      {children}
    </Text>
  );
}

export function CardDescription({ children }: { children: ReactNode }) {
  return <Text style={useStyles().description}>{children}</Text>;
}

/** Beside the title, at the right (a Badge or a small button). */
export function CardAction({ children }: Slot) {
  return <View style={useStyles().action}>{children}</View>;
}

/** The body: 16 at the sides, its children stacked 12 apart. */
export function CardContent({ children, style }: Slot) {
  return <View style={[useStyles().content, style]}>{children}</View>;
}

export function CardFooter({ children, style }: Slot) {
  return <View style={[useStyles().footer, style]}>{children}</View>;
}

const useStyles = makeUiStyles((ui) => ({
  card: {
    backgroundColor: ui.colors.card,
    borderWidth: UI_BORDER_WIDTH,
    borderColor: ui.colors.border,
    borderRadius: ui.radius.lg,
    paddingVertical: space[4],
    gap: space[4],
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    columnGap: space[2],
    rowGap: space[1],
    paddingHorizontal: space[4],
  },
  title: { ...uiText('title'), color: ui.colors['card-foreground'], flexShrink: 1 },
  description: {
    ...uiText('small'),
    color: ui.colors['muted-foreground'],
    flexBasis: '100%',
  },
  action: { marginLeft: 'auto' },
  content: { paddingHorizontal: space[4], gap: space[3] },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space[2],
    paddingHorizontal: space[4],
  },
}));
