import { adminUrl, type AdminPagePath, CHECKOUT_SOURCES } from '@huntclub/shared';
import { Linking } from 'react-native';

import { ENVIRONMENT_NAME } from './environment';

/**
 * The club admin on the web for this app's cloud (the shared web domain), on `page` or its home.
 * Invites (the Club QR code), the roster, billing and map packs live there. Tagged as the app's
 * link, so a Checkout started from it records source "app".
 */
export const webAdminUrl = (page?: AdminPagePath) =>
  adminUrl(ENVIRONMENT_NAME, page, CHECKOUT_SOURCES.app);

/** Opens the club admin in the phone's browser (both platforms' default browser). */
export function openWebAdmin(page?: AdminPagePath): void {
  void Linking.openURL(webAdminUrl(page)).catch(() => undefined);
}
