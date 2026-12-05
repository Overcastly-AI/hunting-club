import { router } from 'expo-router';

import { JOIN_ROUTE } from './routes';

/** A scanned Club QR code: open club join (join on the radio now, sign in when online). */
export function openJoinClub(link: string): void {
  router.push({ pathname: JOIN_ROUTE, params: { link } });
}
