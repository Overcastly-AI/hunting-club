import { Platform, type KeyboardAvoidingViewProps, type ScrollViewProps } from 'react-native';

/**
 * Keeping a text field and the buttons under it above the on-screen keyboard, the same on iOS and
 * Android. Android lifts the app's window, and a sheet's (a Modal is its own window), by the
 * keyboard's height on its own (adjustResize); iOS lays nothing out again, so the keyboard would
 * cover a field low on the screen (a check-in spot's name, a harvest's notes) and the button that
 * saves it. The one source of this rule for every screen and sheet with a text field.
 */

/** A KeyboardAvoidingView's behaviour: pad by the keyboard on iOS; Android already resizes. */
export function keyboardAvoidingBehavior(): KeyboardAvoidingViewProps['behavior'] {
  return Platform.OS === 'ios' ? 'padding' : undefined;
}

/**
 * A scrolling screen with text fields: iOS insets the scroll by the keyboard so the focused field
 * scrolls into view (Android's window already shrank); a tap on a button with the keyboard up
 * presses it rather than only closing the keyboard.
 */
export const KEYBOARD_SCROLL_PROPS = {
  automaticallyAdjustKeyboardInsets: true,
  keyboardShouldPersistTaps: 'handled',
} as const satisfies ScrollViewProps;
