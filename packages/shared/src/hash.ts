/**
 * 32-bit FNV-1a over a string's characters (one UTF-16 unit each), as an unsigned number. Small,
 * stable and the same on every platform: the derived mesh id of a place (meshIds) and the short
 * error code on the app's crash screen are both built on it. Not for anything secret.
 */
export function fnv1a32(text: string): number {
  let hash = 0x811c_9dc5;
  for (const char of text) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x0100_0193);
  }
  return hash >>> 0;
}
