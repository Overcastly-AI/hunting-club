import { router } from 'expo-router';

import { JOIN_ROUTE } from './routes';

/**
 * The Club QR code last scanned in the app, kept in memory only: the route gets a handle to it,
 * never the link, which holds the club's radio key (navigation state can be logged, restored or
 * shown in dev tools).
 */
let scanned: { handle: string; link: string } | null = null;
let lastHandle = 0;

/** A scanned Club QR code: open club join (join on the radio now, sign in when online). */
export function openJoinClub(link: string): void {
  lastHandle += 1;
  scanned = { handle: String(lastHandle), link };
  router.push({ pathname: JOIN_ROUTE, params: { code: scanned.handle } });
}

/** The link openJoinClub kept under this handle, or null (an older handle, or none). */
export function scannedClubLink(handle: string | undefined): string | null {
  return handle !== undefined && scanned?.handle === handle ? scanned.link : null;
}
