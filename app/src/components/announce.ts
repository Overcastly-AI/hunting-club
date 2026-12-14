import { useLatest } from '@huntclub/shared/useLatest';
import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Announces `message` to screen readers when it appears or changes, on both platforms.
 * Android reads it from the view's `accessibilityLiveRegion="polite"`; iOS has no live
 * regions, so it is announced here. Pass undefined for nothing to say.
 *
 * `withoutLiveRegion`: the message is not drawn in a live region (for example it sums up
 * text that changes every second, which a live region would read every second), so it
 * is announced here on Android too.
 *
 * `once`: announce once per this key (an alert's key), with the message as it is then; a new
 * message under the same key (a distance that changed) is not announced again.
 */
export function useAnnounce(
  message: string | undefined,
  { withoutLiveRegion = false, once }: { withoutLiveRegion?: boolean; once?: string } = {},
): void {
  const latest = useLatest(message);
  // With `once`, the key decides when to speak, not the words.
  const trigger = once ?? message;
  useEffect(() => {
    const words = latest.current;
    if (trigger && words && (withoutLiveRegion || Platform.OS === 'ios')) {
      AccessibilityInfo.announceForAccessibility(words);
    }
  }, [trigger, withoutLiveRegion, latest]);
}

/** The live region prop a status line carries: polite while it has something to say. */
export type LiveRegion = { accessibilityLiveRegion: 'polite' | 'none' };

/**
 * The one way a status line is read out when it appears or changes (a send that failed, a search
 * with no results, Ask for a Hand's progress), the same on iOS and Android: spread the result on
 * the View or Text that shows `message`. Android reads that view's live region; iOS has none, so
 * `message` is announced there (useAnnounce). Undefined: nothing to say, and no live region.
 */
export function useLiveRegion(message: string | undefined): LiveRegion {
  useAnnounce(message);
  return { accessibilityLiveRegion: message ? 'polite' : 'none' };
}
