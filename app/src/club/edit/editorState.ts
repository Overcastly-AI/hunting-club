import type { SheetDetent } from '@huntclub/design';
import type { LatLon } from '@huntclub/mesh';
import {
  acresText,
  carryStand,
  DRAW_SUBJECTS,
  drawReducer,
  dropStand,
  liftStand,
  standDraft,
  STAND_NOUN,
  startDrawing,
  type DrawAction,
  type DrawState,
  type StandDraft,
  type StandDrop,
  type StandLift,
  type StandMenuAction,
  type StandMove,
} from '@huntclub/shared';

import type { PlanProperty, PlanStand, PlanZone } from '../store';

/**
 * What the admin is changing: one property, one stand or one zone (new or saved). A property has
 * its name and its deeded acres (typed, or blank for its line's); a zone its name; a saved one
 * its Delete step (DeleteStep).
 */
export type Edit =
  | { kind: 'property'; propertyId?: string; name: string; acres: string; draw: DrawState }
  /** `deleting`: opened by its menu's Delete, at the confirm step. */
  | { kind: 'stand'; draft: StandDraft; deleting?: boolean }
  | { kind: 'zone'; zoneId?: string; name: string; draw: DrawState };

/**
 * What the editor can open on, as an admin would reach it from the editor at rest: a property (a
 * saved one by its name, as a tap on its name opens it; else the first, or a new one when the
 * club has none, as Add property), a new stand (Add stand: placed at the cross or by a tap), a
 * saved area by its name (a tap on its name) or Search for a place (its control). The dev-only
 * screenshot mode opens each.
 */
export type EditorOpening =
  | { kind: 'property'; name?: string }
  | { kind: 'stand' }
  | { kind: 'zone'; name: string }
  | { kind: 'search' };

/** The editor's panels over the map at rest: Layers, or Search for a place. */
export type EditorPanel = 'layers' | 'search' | null;

/**
 * Starts the zone editor: a new zone (with its suggested name, the next free "Zone N"), or a
 * saved one with its name and corners.
 */
export const zoneEdit = (zone: PlanZone | undefined, suggestedName: string): Edit => ({
  kind: 'zone',
  ...(zone ? { zoneId: zone.id } : {}),
  name: zone?.name ?? suggestedName,
  draw: startDrawing(zone?.boundary),
});

/** Starts the property editor: a new property (with its suggested name), or a saved one. */
export const propertyEdit = (property: PlanProperty | undefined, suggestedName: string): Edit => ({
  kind: 'property',
  ...(property ? { propertyId: property.id } : {}),
  name: property?.name ?? suggestedName,
  acres: acresText(property?.acreage),
  draw: startDrawing(property?.boundary),
});

/**
 * The club map editor's state (ClubMapEditor). Its modes: at rest (`edit`, `menuId` and `lift`
 * all null), a stand's menu open (`menuId`), a stand picked up (`lift`: held, or its menu's
 * Move), or editing a property, zone or stand (`edit`, a saved one with its Delete step). The
 * rest is what the sheet says and how high it is.
 */
export type EditorState = {
  edit: Edit | null;
  /** The stand whose menu is open (Move, Edit, Delete). */
  menuId: string | null;
  /** A stand picked up at rest (held, or its menu's Move). */
  lift: StandLift | null;
  /** A stand put down, drawn where it went until its save shows. */
  placing: { id: string; at: LatLon } | null;
  /** The last move, while Undo is offered (UNDO_WINDOW_MS). */
  undo: StandMove | null;
  error: string | null;
  /** A stand's missing name, under its field. */
  nameError: string | null;
  /** What the last change did. */
  message: string | null;
  detent: SheetDetent;
  overMap: EditorPanel;
};

export const EDITOR_AT_REST: EditorState = {
  edit: null,
  menuId: null,
  lift: null,
  placing: null,
  undo: null,
  error: null,
  nameError: null,
  message: null,
  detent: 'peek',
  overMap: null,
};

export type EditorAction =
  /** Opens an editor (or closes it, with null) at the sheet's peek. */
  | { type: 'begin'; edit: Edit | null }
  /** Its name, acres or stand fields typed. */
  | { type: 'change'; edit: Edit }
  /** A drawing step (already snapped) on the property or zone. */
  | { type: 'draw'; step: DrawAction }
  | { type: 'placeStand'; at: LatLon }
  /** Done refused, or a save failed: what to fix, raised into view. */
  | { type: 'fail'; error: string | null; reveal?: boolean }
  | { type: 'nameError'; nameError: string | null }
  /** Done or Delete saved: back at rest, saying what it did. */
  | { type: 'saved'; message: string }
  | { type: 'openMenu'; id: string }
  | { type: 'closeMenu' }
  | { type: 'menuAction'; action: StandMenuAction; stand: PlanStand }
  /** A hold picked a stand up. */
  | { type: 'hold'; stand: PlanStand }
  | { type: 'carry'; to: LatLon }
  /** Move's Cancel: the stand stays where it was. */
  | { type: 'cancelLift' }
  /** A picked-up stand let go (`letGo`): moved, its menu, or still in hand. */
  | { type: 'dropped'; drop: StandDrop }
  | { type: 'moveSaving'; move: StandMove }
  | { type: 'moveSaved'; message: string; undo: StandMove | null }
  | { type: 'moveFailed'; error: string }
  | { type: 'moveDone' }
  | { type: 'undoExpired' }
  /** The club refused a change after Done: its own note says so (RefusedEdits). */
  | { type: 'refused' }
  | { type: 'detent'; detent: SheetDetent }
  /** Brings the fields and what to fix into view. */
  | { type: 'reveal' }
  | { type: 'overMap'; overMap: EditorPanel };

const revealed = (detent: SheetDetent): SheetDetent => (detent === 'peek' ? 'half' : detent);

/** Every editor opens with the sheet at its peek: placing comes first, the cross keeps the map. */
function begin(state: EditorState, edit: Edit | null): EditorState {
  return {
    ...state,
    edit,
    menuId: null,
    lift: null,
    error: null,
    nameError: null,
    detent: 'peek',
    ...(edit ? { overMap: null, undo: null, message: null } : {}),
  };
}

const openMenu = (state: EditorState, id: string): EditorState => ({
  ...state,
  menuId: id,
  message: null,
  error: null,
  detent: 'peek',
});

function onMenu(state: EditorState, action: StandMenuAction, stand: PlanStand): EditorState {
  if (action === 'move') return { ...state, menuId: null, lift: liftStand(stand, 'move') };
  const edit: Edit = { kind: 'stand', draft: standDraft(stand), deleting: action === 'delete' };
  // Edit's fields and Delete's confirm step are in the raised sheet.
  return { ...begin(state, edit), detent: 'half' };
}

function onDrop(state: EditorState, drop: StandDrop): EditorState {
  const next = { ...state, lift: drop.kind === 'still' ? drop.lift : null };
  return drop.kind === 'menu' ? openMenu(next, drop.id) : next;
}

/** Edits the drawing of a property or zone; a stand (or no editor) is left as it is. */
function draw(edit: Edit | null, step: DrawAction): Edit | null {
  return edit && edit.kind !== 'stand' ? { ...edit, draw: drawReducer(edit.draw, step) } : edit;
}

/** The club map editor's reducer: pure, so every mode change is unit-tested. */
export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'begin':
      return begin(state, action.edit);
    case 'change':
      return { ...state, edit: action.edit };
    case 'draw':
      return { ...state, error: null, edit: draw(state.edit, action.step) };
    case 'placeStand': {
      const { edit } = state;
      if (edit?.kind !== 'stand') return state;
      return { ...state, edit: { ...edit, draft: { ...edit.draft, ...action.at } } };
    }
    case 'fail': {
      const reveal = action.reveal ?? action.error !== null;
      return {
        ...state,
        error: action.error,
        detent: reveal ? revealed(state.detent) : state.detent,
      };
    }
    case 'nameError':
      return { ...state, nameError: action.nameError };
    case 'saved':
      return { ...begin(state, null), message: action.message };
    case 'openMenu':
      return openMenu(state, action.id);
    case 'closeMenu':
      return { ...state, menuId: null };
    case 'menuAction':
      return onMenu(state, action.action, action.stand);
    case 'hold':
      return { ...state, menuId: null, lift: liftStand(action.stand, 'hold') };
    case 'carry':
      return state.lift ? { ...state, lift: carryStand(state.lift, action.to) } : state;
    case 'cancelLift':
      return { ...state, lift: null };
    case 'dropped':
      return onDrop(state, action.drop);
    case 'moveSaving':
      return { ...state, placing: { id: action.move.id, at: action.move.to }, undo: null };
    case 'moveSaved':
      // Undo is offered after a move, not after an Undo.
      return { ...state, message: action.message, undo: action.undo ?? state.undo };
    case 'moveFailed':
      return { ...state, message: null, error: action.error, detent: revealed(state.detent) };
    case 'moveDone':
      return { ...state, placing: null };
    case 'undoExpired':
      return { ...state, undo: null };
    case 'refused':
      return { ...state, message: null, undo: null, detent: revealed(state.detent) };
    case 'detent':
      return { ...state, detent: action.detent };
    case 'reveal':
      return { ...state, detent: revealed(state.detent) };
    case 'overMap':
      return { ...state, overMap: action.overMap };
  }
}

/** A picked-up stand let go, at `to` (or where it is carried). */
export const dropOf = (held: StandLift, to: LatLon | null): StandDrop =>
  dropStand(to ? carryStand(held, to) : held);

/**
 * Which panel the sheet shows, in this order: a stand being moved by its menu's Move, a stand's
 * menu, a stand held, at rest, or the property, zone or stand being edited.
 */
export type EditorMode = 'move' | 'menu' | 'lifted' | 'rest' | 'shape' | 'stand';

export function editorMode(state: EditorState, stands: readonly { id: string }[]): EditorMode {
  if (state.lift?.via === 'move') return 'move';
  if (state.menuId && stands.some((s) => s.id === state.menuId)) return 'menu';
  if (state.lift) return 'lifted';
  if (!state.edit) return 'rest';
  return state.edit.kind === 'stand' ? 'stand' : 'shape';
}

/** What each kind of edit is called in its Delete step and its save's words. */
export const EDIT_NOUNS: Record<Edit['kind'], string> = {
  stand: STAND_NOUN,
  zone: DRAW_SUBJECTS.zone.noun,
  property: DRAW_SUBJECTS.property.noun,
};

/** A saved stand, zone or property being edited: what its Delete step removes. */
export type DeleteTarget = { kind: Edit['kind']; id: string; noun: string; name: string };

const target = (kind: Edit['kind'], id: string, name: string): DeleteTarget => ({
  kind,
  id,
  noun: EDIT_NOUNS[kind],
  name,
});

export function deleteTarget(edit: Edit | null): DeleteTarget | null {
  if (edit?.kind === 'stand' && edit.draft.id)
    return target('stand', edit.draft.id, edit.draft.name);
  if (edit?.kind === 'zone' && edit.zoneId) return target('zone', edit.zoneId, edit.name);
  if (edit?.kind === 'property' && edit.propertyId)
    return target('property', edit.propertyId, edit.name);
  return null;
}
