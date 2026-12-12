import * as Clipboard from 'expo-clipboard';

/**
 * Puts `text` on the phone's clipboard (expo-clipboard, iOS and Android alike): true once it is
 * there, false where the phone could not, so the words stay on screen to copy by hand.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    return await Clipboard.setStringAsync(text);
  } catch {
    return false;
  }
}
