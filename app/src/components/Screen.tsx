import type { ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { makeUiStyles, spacing, uiText } from '../theme';
import { KEYBOARD_SCROLL_PROPS } from '../ui';

type Props = {
  title: string;
  description?: string;
  /** Above the title: a first-run screen's mark and name (FirstRunHeader). */
  header?: ReactNode;
  /** Scroll the body (default). Turn off for screens that manage their own lists. */
  scroll?: boolean;
  children?: ReactNode;
};

/**
 * Standard screen frame: safe area on the page fill (`--background`, so Cards stand off it),
 * page title (20/28/600) and an optional muted description, 16 from the sides.
 */
export function Screen({ title, description, header: top, scroll = true, children }: Props) {
  const styles = useStyles();
  const header = (
    <>
      {top}
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {description ? <Text style={styles.description}>{description}</Text> : null}
    </>
  );
  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      {scroll ? (
        <ScrollView {...KEYBOARD_SCROLL_PROPS} contentContainerStyle={styles.content}>
          {header}
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, styles.fill]}>
          {header}
          {children}
        </View>
      )}
    </SafeAreaView>
  );
}

const useStyles = makeUiStyles((ui) => ({
  safeArea: {
    flex: 1,
    backgroundColor: ui.colors.background,
  },
  content: {
    padding: spacing[4],
    gap: spacing[4],
  },
  fill: {
    flex: 1,
  },
  title: {
    ...uiText('pageTitle'),
    color: ui.colors.foreground,
  },
  description: {
    ...uiText('body'),
    color: ui.colors['muted-foreground'],
  },
}));
