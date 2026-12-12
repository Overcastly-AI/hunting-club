import { useMemo } from 'react';

import { useChatItems } from '../chat/chatStore';
import { conversationItems, type ShapeItem } from '../chat/model';
import { useShapeOverlay } from '../chat/shapeOverlay';

/**
 * A direct conversation's shared shapes ("Show on map" in its thread): only on this phone, only
 * until Hide, and fitted to the shape that was tapped (`focus`). Never the club's stands or zones.
 */
export function useOverlayShapes() {
  const overlay = useShapeOverlay();
  const chatItems = useChatItems();
  const overlayShapes = useMemo(
    () =>
      overlay
        ? conversationItems(chatItems, overlay.conversation).filter(
            (item): item is ShapeItem => item.kind === 'shape',
          )
        : [],
    [overlay, chatItems],
  );
  const focus = overlay && overlayShapes.find((item) => item.id === overlay.focus);
  return { overlay, overlayShapes, focus };
}
