import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { ICON_SIZE, makeUiStyles, spacing as space, uiText, useUiTheme } from '../theme';
import { ControlIcon } from './icon';

type Props = {
  icon: LucideIcon;
  /** EmptyTitle. */
  title: string;
  /** EmptyDescription: what fills this space and how, in a sentence or two. */
  children?: string;
  /** EmptyContent: at most one action, usually a Button. */
  action?: ReactNode;
};

/**
 * Empty, ported from packages/ui (redesign spec 5): a 48 icon in `--muted-foreground`, a 16/600
 * title, one line and one button. An empty screen is an invitation to act.
 */
export function Empty({ icon, title, children, action }: Props) {
  const styles = useStyles();
  const ui = useUiTheme();
  return (
    <View style={styles.empty}>
      <View
        accessible
        accessibilityLabel={children ? `${title}. ${children}` : title}
        style={styles.header}
      >
        <View style={styles.media}>
          <ControlIcon icon={icon} size={ICON_SIZE.empty} color={ui.colors['muted-foreground']!} />
        </View>
        <Text style={styles.title}>{title}</Text>
        {children ? <Text style={styles.description}>{children}</Text> : null}
      </View>
      {action ? <View style={styles.content}>{action}</View> : null}
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  empty: { alignItems: 'center', gap: space[4], padding: space[6] },
  header: { alignItems: 'center', gap: space[2] },
  media: { marginBottom: space[2] },
  title: { ...uiText('title'), color: ui.colors.foreground, textAlign: 'center' },
  description: { ...uiText('body'), color: ui.colors['muted-foreground'], textAlign: 'center' },
  content: { alignSelf: 'stretch', alignItems: 'center', gap: space[4] },
}));
