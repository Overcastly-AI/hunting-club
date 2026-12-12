// The screen-reader props of a deliberate-gesture confirm control (SlideToConfirm, HoldToConfirm).
import type { AccessibilityActionEvent } from 'react-native';

import { confirmA11yProps, DOUBLE_TAP_TO_CONFIRM } from '../confirm';

const LABEL = 'Slide to check in';
const action = (actionName: string) =>
  ({ nativeEvent: { actionName } }) as AccessibilityActionEvent;

describe('confirmA11yProps', () => {
  it('gives the double-tap hint and an activate action named by its label', () => {
    const props = confirmA11yProps({ label: LABEL, onConfirm: jest.fn() });
    expect(props).toMatchObject({
      accessibilityHint: DOUBLE_TAP_TO_CONFIRM,
      accessibilityActions: [{ name: 'activate', label: LABEL }],
    });
  });

  it('confirms on activate, and on no other action', () => {
    const onConfirm = jest.fn();
    const props = confirmA11yProps({ label: LABEL, onConfirm });
    props.onAccessibilityAction(action('increment'));
    expect(onConfirm).not.toHaveBeenCalled();
    props.onAccessibilityAction(action('activate'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('says why instead of the hint while disabled, and never confirms', () => {
    const onConfirm = jest.fn();
    const props = confirmA11yProps({
      label: LABEL,
      onConfirm,
      disabled: true,
      disabledReason: 'Connect a radio first',
    });
    expect(props.accessibilityHint).toBe('Connect a radio first');
    props.onAccessibilityAction(action('activate'));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('has no hint while disabled with no reason', () => {
    const props = confirmA11yProps({ label: LABEL, onConfirm: jest.fn(), disabled: true });
    expect(props.accessibilityHint).toBeUndefined();
  });
});
