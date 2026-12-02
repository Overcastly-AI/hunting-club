import { router, useLocalSearchParams } from 'expo-router';

import { ClubMapEditor } from '../club/edit/ClubMapEditor';

/** Back to where the editor opened from (the Club tab), or the map. */
function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** The club map editor (club admins): the property line and stands, opened from the Club tab. */
export default function ClubMapRoute() {
  const { clubId } = useLocalSearchParams<{ clubId: string }>();
  return <ClubMapEditor clubId={clubId ?? ''} onClose={close} />;
}
