import { type Href, router } from 'expo-router';

/** Opens one of the app's own paths built as a string (a notice's url, the first unread). */
export function openAppUrl(url: string): void {
  router.navigate(url as Href);
}
