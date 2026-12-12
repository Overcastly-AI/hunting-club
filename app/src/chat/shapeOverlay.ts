import { useSyncExternalStore } from 'react';

import type { ConversationKey } from './model';

/**
 * The chat shapes the Map tab shows for now: one direct conversation's pins, lines and areas,
 * opened from a shape's "Show on map" and gone again with Hide (or when the app closes). It is
 * only this phone's view of that conversation: nothing is added to the club's map or sent.
 */
export type ShapeOverlay = {
  conversation: ConversationKey;
  /** The other hunter's name: "From chat with Dale". */
  name: string;
  /** The shape the map fits to when it opens (its chat item id). */
  focus: string;
};

export type ShapeOverlayStore = {
  get: () => ShapeOverlay | null;
  subscribe: (listener: () => void) => () => void;
  show: (overlay: ShapeOverlay) => void;
  hide: () => void;
};

export function createShapeOverlayStore(): ShapeOverlayStore {
  let current: ShapeOverlay | null = null;
  const listeners = new Set<() => void>();
  const set = (next: ShapeOverlay | null) => {
    current = next;
    listeners.forEach((l) => l());
  };
  return {
    get: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    show: set,
    hide: () => set(null),
  };
}

/** The app's one overlay (in memory: temporary by design). */
export const shapeOverlay = createShapeOverlayStore();

export function useShapeOverlay(store: ShapeOverlayStore = shapeOverlay) {
  return useSyncExternalStore(store.subscribe, store.get);
}
