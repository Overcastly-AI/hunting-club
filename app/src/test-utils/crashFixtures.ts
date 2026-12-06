import { Share } from 'react-native';

/**
 * Shared fixtures for the crash screens and the error log (src/crash): errors with a known stack,
 * so their codes are fixed, and the phone's share sheet.
 */

/** A Hermes-style stack: a native frame first, then the app's own frames. */
export function errorAt(
  frame: string,
  { name = 'TypeError', message = 'map failed at 44.97781,-93.26501' } = {},
): Error {
  const error = new Error(message);
  error.name = name;
  error.stack = [
    `${name}: ${message}`,
    '    at apply (native)',
    `    at ${frame}`,
    '    at renderWithHooks (address at index.android.bundle:1:99999)',
  ].join('\n');
  return error;
}

/** The first app frame of the fixtures below, as it appears in a release build. */
export const MAP_FRAME = 'MapScreen (address at index.android.bundle:1:123456)';
export const CHAT_FRAME = 'ChatScreen (address at index.android.bundle:1:654321)';

/** Stands in for the share sheet; resolves as shared. */
export function mockShare() {
  return jest
    .spyOn(Share, 'share')
    .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
}

/** The text last handed to the share sheet. */
export function sharedText(share: ReturnType<typeof mockShare>): string {
  const content = share.mock.calls.at(-1)?.[0];
  return content && 'message' in content ? (content.message ?? '') : '';
}
