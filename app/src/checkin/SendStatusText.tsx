import type { UiColorName } from '@huntclub/design';
import { Text } from 'react-native';

import { makeUiStyles, uiText, useUiTheme } from '../theme';
import type { SendStatus } from './CheckInRadio';

const TONE = {
  busy: 'muted-foreground',
  ok: 'success',
  problem: 'warning',
} as const satisfies Record<NonNullable<SendStatus>['tone'], UiColorName>;

/** One line saying whether the check-in or check-out went out; announced by screen readers. */
export function SendStatusText({ status }: { status: SendStatus }) {
  const ui = useUiTheme();
  const styles = useStyles();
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

const useStyles = makeUiStyles(() => ({ text: { ...uiText('body') } }));
