import { router, useLocalSearchParams } from 'expo-router';

import { ClubMapEditor } from '../club/edit/ClubMapEditor';
import { screenshotMode } from '../screenshot';
import { SHOT_PARAM } from '../screenshot/shotParam';

/** Back to where the editor opened from (the Club tab), or the map. */
function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** The club map editor (club admins): the property line and stands, opened from the Club tab. */
export default function ClubMapRoute() {
  // The shot param is read only by the dev-only screenshot mode (null in every other build).
  const { clubId, [SHOT_PARAM]: shot } = useLocalSearchParams<{
    clubId: string;
    [SHOT_PARAM]?: string;
  }>();
  return (
    <ClubMapEditor
      // Each shot opens a fresh editor, even when the route is already open.
      key={shot}
      clubId={clubId ?? ''}
      onClose={close}
      opening={screenshotMode?.editorOpening(shot)}
    />
  );
}
