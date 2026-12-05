import { useLocalSearchParams } from 'expo-router';

import { MembersScreen } from '../club/MembersScreen';
import { CLUB_TAB_ROUTE } from '../club/routes';
import { goBackOr } from '../navigation/goBack';

/** A club's roster, opened from the Club tab's Members row. */
export default function MembersRoute() {
  const { clubId } = useLocalSearchParams<{ clubId: string }>();
  return <MembersScreen clubId={clubId ?? ''} onDone={() => goBackOr(CLUB_TAB_ROUTE)} />;
}
