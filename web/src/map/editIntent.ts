// What another page asked My club's map to open: Stands and zones has no editor of its own (stands
// are placed and zones drawn on the map), so its "Add stand", "Draw zone" and "Edit on My club"
// leave a note here and go to My club, which opens that editor once the club's places load.

export interface EditIntent {
  kind: 'stand' | 'zone';
  /** The stand or zone to edit; null adds a new one. */
  id: string | null;
}

let pending: EditIntent | null = null;

/** Leaves the editor to open for My club's map (the caller then goes there). */
export function requestEdit(intent: EditIntent): void {
  pending = intent;
}

/** The editor asked for, once: My club takes it when its places have loaded. */
export function takeEditIntent(): EditIntent | null {
  const intent = pending;
  pending = null;
  return intent;
}
