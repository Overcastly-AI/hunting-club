import { router, useLocalSearchParams } from 'expo-router';

import { MembersScreen } from '../club/MembersScreen';

/** A club's roster, opened from the Club tab's Members row. */
export default function MembersRoute() {
  const { clubId } = useLocalSearchParams<{ clubId: string }>();
  return (
    <MembersScreen
      clubId={clubId ?? ''}
      onDone={() => (router.canGoBack() ? router.back() : router.replace('/party'))}
    />
  );
}
