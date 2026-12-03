import { UI_BORDER_WIDTH } from '@huntclub/design';
import { Info, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { useAnnounce } from '../components/announce';
import { makeUiStyles, spacing as space, uiText, useUiTheme } from '../theme';
import { ControlIcon } from './icon';
import { TONES, type Tone } from './tones';

/**
 * Alert, ported from packages/ui (redesign spec 5; replaces Banner): padding 12, radius lg, an
 * icon and words. Tones sit on their own tint in their own colour. `warning` is Ask for a
 * Hand's wash: never red, never styled like an emergency call.
 */
export const ALERT_VARIANTS = ['default', 'warning', 'destructive', 'info', 'success'] as const;
export type AlertVariant = (typeof ALERT_VARIANTS)[number];

type Props = {
  variant?: AlertVariant;
  /** AlertTitle: one line in 500. */
  title?: string;
  /** AlertDescription. */
  children: string;
  /** The tone's icon unless given. */
  icon?: LucideIcon;
  /** One action under the words, usually a Button. */
  action?: ReactNode;
  /** Announce it when it appears (for messages that come and go, like a failed send). */
  live?: boolean;
};

export function Alert({ variant = 'default', title, children, icon, action, live }: Props) {
  const styles = useStyles();
  const ui = useUiTheme();
  const tone = variant === 'default' ? undefined : TONES[variant as Tone];
  const ink = ui.colors[tone ? tone.color : 'card-foreground']!;
  const spoken = title ? `${title}. ${children}` : children;
  useAnnounce(live ? spoken : undefined);
  return (
    <View style={[styles.alert, styles[variant]]}>
      <View
        accessible
        accessibilityLabel={spoken}
        accessibilityLiveRegion={live ? 'polite' : 'none'}
        style={styles.row}
      >
        <View style={styles.icon}>
          <ControlIcon icon={icon ?? tone?.icon ?? Info} size={ui.control.icon} color={ink} />
        </View>
        <View style={styles.texts}>
          {title ? <Text style={[styles.title, { color: ink }]}>{title}</Text> : null}
          <Text style={[styles.description, { color: ink }]}>{children}</Text>
        </View>
      </View>
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

const useStyles = makeUiStyles((ui) => {
  const tinted = (t: Tone) => ({ backgroundColor: ui.colors[TONES[t].tint] });
  return {
    alert: {
      borderRadius: ui.radius.lg,
      borderWidth: UI_BORDER_WIDTH,
      borderColor: 'transparent',
      padding: space[3],
      gap: space[2],
    },
    row: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
    // Centred on the first line (the web's translate-y-0.5 on a 20 icon in 24 lines).
    icon: { paddingTop: (ui.text.body.lineHeight - ui.control.icon) / 2 },
    texts: { flex: 1, gap: space[1] / 2 },
    title: { ...uiText('body'), fontFamily: uiText('label').fontFamily },
    description: uiText('body'),
    action: { paddingLeft: ui.control.icon + space[3] },
    default: { backgroundColor: ui.colors.card, borderColor: ui.colors.border },
    warning: tinted('warning'),
    destructive: tinted('destructive'),
    info: tinted('info'),
    success: tinted('success'),
  };
});
