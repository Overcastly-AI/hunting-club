import { type Href, router } from 'expo-router';

/**
 * Back to the screen this one was opened from, or to `fallback` when there is none: a screen a
 * link opened straight away (a Club QR code from the phone camera or Messages) is the first on
 * the stack, and going back from it would do nothing.
 */
export function goBackOr(fallback: Href): void {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
