import type { UiColorName } from '@huntclub/design';
import { StyleSheet, Text } from 'react-native';

import { uiText, useUiTheme } from '../theme';
import type { SendStatus } from './CheckInRadio';

const TONE = {
  busy: 'muted-foreground',
  ok: 'success',
  problem: 'warning',
} as const satisfies Record<NonNullable<SendStatus>['tone'], UiColorName>;

/** One line saying whether the check-in or check-out went out; announced by screen readers. */
export function SendStatusText({ status }: { status: SendStatus }) {
  const ui = useUiTheme();
  if (!status) return null;
  return (
    <Text
      accessibilityLiveRegion="polite"
      accessibilityRole="text"
      style={[styles.text, { color: ui.colors[TONE[status.tone]] }]}
    >
      {status.text}
    </Text>
  );
}

const styles = StyleSheet.create({ text: { ...uiText('body') } });
