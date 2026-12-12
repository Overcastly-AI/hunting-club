// What another page asked My club's map to open: Stands and zones has no editor of its own (stands
// are placed and zones drawn on the map), so its "Add stand", "Draw zone" and "Edit on My club"
// leave a note here and go to My club, which opens that editor once the club's places load. Club
// settings' "Edit on the map" and the club switcher's "Edit property line" ask for the property
// editor the same way, and the switcher's "Create another club" for the create form. A note left
// while My club is already open reaches it too (onEditIntent).

import { adminPageHash } from '@huntclub/shared/app';

export type EditIntent =
  | {
      kind: 'stand' | 'zone' | 'property';
      /** The stand, zone or property to edit; null adds a new one (a property: the first one). */
      id: string | null;
    }
  /** Start another club: My club shows its create form. */
  | { kind: 'newClub' };

let pending: EditIntent | null = null;
const listeners = new Set<() => void>();

/** Leaves the editor to open for My club's map (the caller then goes there). */
export function requestEdit(intent: EditIntent): void {
  pending = intent;
  for (const listener of listeners) listener();
}

/** The editor asked for, once: My club takes it when its places have loaded. */
export function takeEditIntent(): EditIntent | null {
  const intent = pending;
  pending = null;
  return intent;
}

/** The note left, without taking it (My club's create form takes it before the map loads). */
export const peekEditIntent = (): EditIntent | null => pending;

/** Calls `listener` whenever a note is left; returns the unsubscribe. */
export function onEditIntent(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Leaves the note and goes to My club, which opens it. */
export function editOnMyClub(intent: EditIntent): void {
  requestEdit(intent);
  window.location.hash = adminPageHash('club');
}
