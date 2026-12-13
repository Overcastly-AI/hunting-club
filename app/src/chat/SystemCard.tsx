import { formatClockTime } from '@huntclub/shared';
import { Hand, MapPin, Pentagon } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { makeUiStyles, spacing, uiText, useUiTheme } from '../theme';
import { ControlIcon } from '../ui/icon';
import type { ChatItem } from './model';

type System = Extract<ChatItem, { kind: 'system' }>;

/**
 * Check-ins, check-outs and shared harvests: one quiet line with a pin; from a hunter sharing
 * zone only, the zone's mark instead (no spot was sent, so no pin). Ask for a Hand stands out in
 * gold on its wash, never red, never worded like an emergency.
 */
export function SystemCard({ item }: { item: System }) {
  const styles = useStyles();
  const ui = useUiTheme();
  const time = formatClockTime(new Date(item.at));
  const help = item.event === 'help';
  return (
    <View
      accessible
      accessibilityLabel={`${item.text}, ${time}`}
      style={[styles.system, help && styles.help]}
    >
      <ControlIcon
        icon={help ? Hand : item.zoneOnly ? Pentagon : MapPin}
        size={ui.control.badgeIcon}
        color={ui.colors[help ? 'warning' : 'muted-foreground']}
      />
      <Text style={[styles.systemText, help && styles.helpText]}>
        {item.text}, {time}
      </Text>
    </View>
  );
}

const useStyles = makeUiStyles((ui) => ({
  system: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  help: {
    borderRadius: ui.radius.lg,
    backgroundColor: ui.colors['warning-tint'],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing.sm,
  },
  systemText: { ...uiText('small'), color: ui.colors['muted-foreground'], flexShrink: 1 },
  helpText: { ...uiText('badge'), color: ui.colors.warning },
}));
