import { SHARE_APP, shareAppText, siteShareUrl } from '@huntclub/shared/shareLinks';
import { Share } from 'react-native';

import { ENVIRONMENT_NAME } from '../club/environment';

/** The link the app shares: the public site's home page, tagged as shared from the app. */
export const SHARE_APP_URL = siteShareUrl(ENVIRONMENT_NAME, 'share');

/**
 * Opens the phone's share sheet with the share line and the site's link (launch order B3). The
 * same on iPhone and Android: the link goes inside the message (iOS's separate `url` has no
 * Android twin), so every app the hunter picks gets the same text, and Messages previews the link.
 * Calls nothing of ours: the sheet is the phone's own, and works with no account.
 */
export function shareApp(): void {
  Share.share(
    { title: SHARE_APP.title, message: shareAppText(SHARE_APP_URL) },
    { dialogTitle: SHARE_APP.title, subject: SHARE_APP.title },
  ).catch(() => {
    // Nothing to do if the sheet can't open; the row is there to try again.
  });
}
