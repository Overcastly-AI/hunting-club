import { useLocalSearchParams } from 'expo-router';

import { ClubDetailsScreen } from '../club/ClubDetailsScreen';
import { CLUB_TAB_ROUTE } from '../club/routes';
import { goBackOr } from '../navigation/goBack';

/** A club's details (Edit club), opened from the Club tab's first row; club admins only. */
export default function ClubDetailsRoute() {
  const { clubId } = useLocalSearchParams<{ clubId: string }>();
  return <ClubDetailsScreen clubId={clubId ?? ''} onDone={() => goBackOr(CLUB_TAB_ROUTE)} />;
}
