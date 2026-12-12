import * as ReactNative from 'react-native';

/** The phone's clipboard: setString only, as iOS and Android both have it in React Native. */
type PhoneClipboard = { setString: (text: string) => void };

/**
 * React Native's own clipboard module (iOS RCTClipboard, Android ClipboardModule), so no package
 * is added for it (docs/SPEC.md lists the app's packages); undefined where the phone has none.
 * The one place the app reaches it, should that module move to a package.
 */
export function phoneClipboard(): PhoneClipboard | undefined {
  return (ReactNative as unknown as { Clipboard?: PhoneClipboard }).Clipboard;
}

/**
 * Puts `text` on the phone's clipboard: true once it is there, false where the phone cannot, so
 * the words stay on screen to copy by hand.
 */
export function copyText(text: string): boolean {
  try {
    const clipboard = phoneClipboard();
    if (!clipboard) return false;
    clipboard.setString(text);
    return true;
  } catch {
    return false;
  }
}
