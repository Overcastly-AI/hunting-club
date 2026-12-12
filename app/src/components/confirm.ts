import type { AccessibilityActionEvent, ViewProps } from 'react-native';

/**
 * What a screen reader says on a control that confirms by a deliberate gesture (slide across,
 * press and hold): the standard activate gesture (double-tap) confirms it instead.
 */
export const DOUBLE_TAP_TO_CONFIRM = 'Double-tap to confirm';

/** How long a press-and-hold control must be held to confirm (ms): a bump never does it. */
export const HOLD_TO_CONFIRM_MS = 2_000;

/** Under a press-and-hold control's name: how to use it, then while it is held. */
export const HOLD_COPY = { how: 'Press and hold', holding: 'Keep holding' } as const;

/** What `confirmA11yProps` needs from a deliberate-gesture confirm control. */
export interface ConfirmA11y {
  /** The control's name, and the activate action's. */
  label: string;
  /** Called when a screen reader activates it (never while disabled). */
  onConfirm: () => void;
  disabled?: boolean | undefined;
  /** Said instead of the double-tap hint while it is disabled. */
  disabledReason?: string | undefined;
}

/**
 * The screen-reader side of a control that confirms by a deliberate gesture (SlideToConfirm,
 * HoldToConfirm): its standard activate gesture (double-tap) confirms, since sliding or holding is
 * not possible with a screen reader on. VoiceOver (iOS) and TalkBack (Android) both send
 * `activate`. The control still says its own `accessibilityRole="button"` and
 * `accessibilityLabel` (every pressable states both where it is drawn).
 */
export function confirmA11yProps({ label, onConfirm, disabled, disabledReason }: ConfirmA11y) {
  return {
    accessibilityHint: disabled ? disabledReason : DOUBLE_TAP_TO_CONFIRM,
    accessibilityActions: [{ name: 'activate', label }],
    onAccessibilityAction: (e: AccessibilityActionEvent) => {
      if (e.nativeEvent.actionName === 'activate' && !disabled) onConfirm();
    },
  } satisfies ViewProps;
}
