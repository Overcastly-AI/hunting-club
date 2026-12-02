// Stands and areas: each row in the list and its place on the map are one thing. Hovering or
// selecting either lights up the other; a row selected moves the map to its place, and a place
// selected either way brings its row into view. Pure, so the rules are tested on their own.

export type PlaceKind = 'stand' | 'area';
export interface PlaceRef {
  kind: PlaceKind;
  id: string;
}
/** Where the pointer or the tap was: a row in the list, or a marker or name on the map. */
export type LinkSource = 'list' | 'map';

export interface PlaceLinks {
  selected: PlaceRef | null;
  hovered: PlaceRef | null;
  /**
   * Move the map to this place: fitted to it (an area's row selected) or centred on it (a stand's),
   * or only into view when it is off the map (a row hovered). `seq` makes each request new, so a row centres again.
   */
  focus: { ref: PlaceRef; centre: boolean; seq: number } | null;
  /** Bring this place's row into view (a place picked on the map or its row selected); `seq` as for focus. */
  reveal: { ref: PlaceRef; seq: number } | null;
  seq: number;
}

export type PlaceLinkAction =
  | { type: 'hover'; ref: PlaceRef | null; from: LinkSource }
  | { type: 'select'; ref: PlaceRef; from: LinkSource };

export const NO_LINKS: PlaceLinks = {
  selected: null,
  hovered: null,
  focus: null,
  reveal: null,
  seq: 0,
};

export const samePlace = (a: PlaceRef | null, b: PlaceRef | null) =>
  a !== null && b !== null && a.kind === b.kind && a.id === b.id;

export function placeLinks(state: PlaceLinks, action: PlaceLinkAction): PlaceLinks {
  const seq = state.seq + 1;
  if (action.type === 'hover') {
    // The map never moves under a pointer on it, nor when the pointer leaves a row.
    const { ref } = action;
    const focus = action.from === 'list' && ref ? { ref, centre: false, seq } : state.focus;
    return { ...state, hovered: ref, focus, seq };
  }
  const { ref, from } = action;
  if (from === 'map') return { ...state, selected: ref, reveal: { ref, seq }, seq };
  // A row selected again is cleared, as a toggle button is.
  if (samePlace(state.selected, ref)) return { ...state, selected: null, seq };
  // The row stays in view too: one tapped half under a sticky map band scrolls clear of it.
  return { ...state, selected: ref, focus: { ref, centre: true, seq }, reveal: { ref, seq }, seq };
}

/** The stand and the area lit up now: the one under the pointer, else the selected one. */
export function hotPlaces(state: PlaceLinks): Record<PlaceKind, string | null> {
  const hot = state.hovered ?? state.selected;
  return {
    stand: hot?.kind === 'stand' ? hot.id : null,
    area: hot?.kind === 'area' ? hot.id : null,
  };
}
