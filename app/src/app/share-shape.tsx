import { SHARED_SHAPE_KIND_KEYS, SharedShapeKind } from '@huntclub/mesh';
import { router, useLocalSearchParams } from 'expo-router';

import { ShareShapeScreen } from '../chat/ShareShapeScreen';

/** Back to the conversation it opened from, or the Chat tab. */
function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/chat');
}

/** The kind a link names, or a pin for anything else. */
const kindOf = (value: string | undefined): SharedShapeKind => {
  const kind = Number(value) as SharedShapeKind;
  return kind in SHARED_SHAPE_KIND_KEYS ? kind : SharedShapeKind.Pin;
};

/** Drops a pin or draws a line or area for one hunter, opened from a direct message's Share on map. */
export default function ShareShapeRoute() {
  const { peer, kind, here } = useLocalSearchParams<{
    peer: string;
    kind: string;
    here?: string;
  }>();
  return (
    <ShareShapeScreen peer={Number(peer)} kind={kindOf(kind)} here={here === '1'} onClose={close} />
  );
}
