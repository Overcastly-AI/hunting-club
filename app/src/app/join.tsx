import { useLinkingURL } from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';

import { JoinClubScreen } from '../club/JoinClubScreen';
import { scannedClubLink } from '../club/openJoinClub';
import { CLUB_TAB_ROUTE } from '../club/routes';
import { goBackOr } from '../navigation/goBack';

/**
 * Club QR codes: opened by the deep link (huntclub://join?…) or from the
 * in-app scanner, which passes a handle to the scanned link as `code` (never
 * the link itself: it holds the club's key) and gets the hunter back where
 * they were afterwards.
 */
export default function JoinRoute() {
  const linkingUrl = useLinkingURL();
  const { code } = useLocalSearchParams<{ code?: string }>();
  return (
    <JoinClubScreen
      url={scannedClubLink(code) ?? linkingUrl}
      onDone={() => goBackOr(CLUB_TAB_ROUTE)}
    />
  );
}
