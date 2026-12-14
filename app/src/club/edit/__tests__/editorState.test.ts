import {
  DRAW_SUBJECTS,
  newStand,
  propertyLinePolygon,
  STAND_NOUN,
  standDraft,
  startDrawing,
  undoMove,
} from '@huntclub/shared';
import { TEST_SQUARE } from '@huntclub/shared/testing';

import type { PlanStand, PlanZone } from '../../store';
import {
  dropOf,
  EDITOR_AT_REST,
  editorMode,
  editorReducer,
  propertyEdit,
  zoneEdit,
  type EditorAction,
  type EditorState,
} from '../editorState';
import { deleteTarget } from '../deleteTarget';

const STAND: PlanStand = {
  id: 'stand-1',
  name: 'Big Oak',
  type: 'tree_stand',
  lat: 40,
  lon: -90,
  synced: true,
};
const SQUARE = propertyLinePolygon(TEST_SQUARE);
const ZONE: PlanZone = { id: 'zone-1', name: 'North', boundary: SQUARE, synced: true };
const ELSEWHERE = { lat: 40.001, lon: -90.001 };

/** Runs the actions in order from `state` (at rest unless given). */
const run = (actions: EditorAction[], state: EditorState = EDITOR_AT_REST) =>
  actions.reduce(editorReducer, state);

describe('editorReducer', () => {
  it('opens an editor at the peek, clearing the menu, the stand in hand and what was said', () => {
    const busy: EditorState = {
      ...EDITOR_AT_REST,
      menuId: STAND.id,
      error: 'old',
      nameError: 'old name',
      message: 'Saved',
      undo: { id: STAND.id, name: STAND.name, from: STAND, to: ELSEWHERE },
      detent: 'full',
      overMap: 'layers',
    };
    const state = run([{ type: 'begin', edit: zoneEdit(ZONE, '') }], busy);
    expect(state).toEqual({
      ...EDITOR_AT_REST,
      edit: zoneEdit(ZONE, ''),
      detent: 'peek',
    });
  });

  it('closing an editor keeps the message, Undo and the panel over the map', () => {
    const open: EditorState = {
      ...EDITOR_AT_REST,
      edit: zoneEdit(ZONE, ''),
      message: 'Moved',
      overMap: 'search',
      error: 'x',
      detent: 'half',
    };
    const state = run([{ type: 'begin', edit: null }], open);
    expect(state).toEqual({ ...EDITOR_AT_REST, message: 'Moved', overMap: 'search' });
  });

  it('saved: back at rest, saying what it did', () => {
    const state = run([
      { type: 'begin', edit: propertyEdit(undefined, 'Property 1') },
      { type: 'detent', detent: 'full' },
      { type: 'saved', message: 'Property saved' },
    ]);
    expect(state).toEqual({ ...EDITOR_AT_REST, message: 'Property saved' });
  });
});

describe('editorReducer', () => {
  it('draws on a property or zone and clears the error; a stand is left as it is', () => {
    const zone = run([
      { type: 'begin', edit: zoneEdit(undefined, 'Zone 1') },
      { type: 'fail', error: 'Too small' },
      { type: 'draw', step: { type: 'add', at: [-90, 40] } },
    ]);
    expect(zone.error).toBeNull();
    expect(zone.edit?.kind === 'zone' && zone.edit.draw.corners).toEqual([[-90, 40]]);

    const stand = run([
      { type: 'begin', edit: { kind: 'stand', draft: newStand() } },
      { type: 'draw', step: { type: 'add', at: [-90, 40] } },
    ]);
    expect(stand.edit).toEqual({ kind: 'stand', draft: newStand() });
  });

  it('places a stand being edited, and nothing else', () => {
    const placed = run([
      { type: 'begin', edit: { kind: 'stand', draft: newStand() } },
      { type: 'placeStand', at: ELSEWHERE },
    ]);
    expect(placed.edit).toEqual({ kind: 'stand', draft: { ...newStand(), ...ELSEWHERE } });
    expect(run([{ type: 'placeStand', at: ELSEWHERE }])).toBe(EDITOR_AT_REST);
  });

  it('fail raises the sheet to half for a problem, and only when asked for none', () => {
    expect(run([{ type: 'fail', error: 'Name it' }]).detent).toBe('half');
    expect(run([{ type: 'fail', error: null }]).detent).toBe('peek');
    expect(run([{ type: 'fail', error: null, reveal: true }]).detent).toBe('half');
    const full = run([
      { type: 'detent', detent: 'full' },
      { type: 'fail', error: 'x' },
    ]);
    expect(full.detent).toBe('full');
  });
});

describe('editorReducer', () => {
  it('a hold picks a stand up and closes its menu; carry moves it; Cancel puts it back', () => {
    const held = run([
      { type: 'openMenu', id: 'other' },
      { type: 'hold', stand: STAND },
    ]);
    expect(held.menuId).toBeNull();
    expect(held.lift?.via).toBe('hold');
    const carried = run([{ type: 'carry', to: ELSEWHERE }], held);
    expect(carried.lift?.at).toEqual(ELSEWHERE);
    expect(run([{ type: 'cancelLift' }], carried).lift).toBeNull();
    expect(run([{ type: 'carry', to: ELSEWHERE }])).toBe(EDITOR_AT_REST);
  });

  it('a held stand let go where it was opens its menu at the peek', () => {
    const held = run([
      { type: 'moveSaved', message: 'Moved', undo: null },
      { type: 'detent', detent: 'half' },
      { type: 'hold', stand: STAND },
    ]);
    const state = run([{ type: 'dropped', drop: dropOf(held.lift!, null) }], held);
    expect(state).toMatchObject({ lift: null, menuId: STAND.id, message: null, detent: 'peek' });
    expect(editorMode(state, [STAND])).toBe('menu');
  });

  it('a stand let go somewhere new is a move to save; Move keeps it in hand where it was', () => {
    const held = run([{ type: 'hold', stand: STAND }]);
    const drop = dropOf(held.lift!, ELSEWHERE);
    expect(drop).toEqual({
      kind: 'move',
      move: { id: STAND.id, name: STAND.name, from: { lat: 40, lon: -90 }, to: ELSEWHERE },
    });
    expect(run([{ type: 'dropped', drop }], held).lift).toBeNull();

    const moving = run([{ type: 'menuAction', action: 'move', stand: STAND }]);
    const still = run([{ type: 'dropped', drop: dropOf(moving.lift!, null) }], moving);
    expect(still.lift).toEqual(moving.lift);
    expect(editorMode(still, [STAND])).toBe('move');
  });
});

describe('editorReducer', () => {
  it("the menu's Edit and Delete open the stand's editor in the raised sheet", () => {
    const edit = run([
      { type: 'openMenu', id: STAND.id },
      { type: 'menuAction', action: 'edit', stand: STAND },
    ]);
    expect(edit).toEqual({
      ...EDITOR_AT_REST,
      edit: { kind: 'stand', draft: standDraft(STAND), deleting: false },
      detent: 'half',
    });
    const del = run([{ type: 'menuAction', action: 'delete', stand: STAND }]);
    expect(del.edit).toEqual({ kind: 'stand', draft: standDraft(STAND), deleting: true });
    expect(run([{ type: 'closeMenu' }], { ...EDITOR_AT_REST, menuId: 'x' }).menuId).toBeNull();
  });

  it('a move saving shows the stand where it went, then offers Undo', () => {
    const move = { id: STAND.id, name: STAND.name, from: STAND, to: ELSEWHERE };
    const saving = run([{ type: 'moveSaving', move }], { ...EDITOR_AT_REST, undo: move });
    expect(saving).toMatchObject({ placing: { id: STAND.id, at: ELSEWHERE }, undo: null });
    const saved = run(
      [{ type: 'moveSaved', message: 'Moved Big Oak', undo: move }, { type: 'moveDone' }],
      saving,
    );
    expect(saved).toMatchObject({ placing: null, undo: move, message: 'Moved Big Oak' });
    expect(run([{ type: 'undoExpired' }], saved).undo).toBeNull();
    // An Undo saved offers no Undo of its own.
    const undone = run([{ type: 'moveSaved', message: 'Put back', undo: null }], saving);
    expect(undone.undo).toBeNull();
    expect(undoMove(move).to).toEqual(move.from);
  });

  it('a move that fails says why, raised', () => {
    const state = run([
      { type: 'moveSaved', message: 'Moved', undo: null },
      { type: 'moveFailed', error: 'No room' },
    ]);
    expect(state).toMatchObject({ message: null, error: 'No room', detent: 'half' });
  });

  it('a refusal drops the message and Undo and raises the sheet', () => {
    const move = { id: STAND.id, name: STAND.name, from: STAND, to: ELSEWHERE };
    const state = run([{ type: 'refused' }], { ...EDITOR_AT_REST, message: 'Saved', undo: move });
    expect(state).toEqual({ ...EDITOR_AT_REST, detent: 'half' });
  });
});

describe('editorReducer', () => {
  it('sets the name error, the detent, the panel over the map and its fields', () => {
    const edit = { kind: 'zone' as const, zoneId: ZONE.id, name: 'North', draw: startDrawing() };
    const state = run([
      { type: 'nameError', nameError: 'Name it' },
      { type: 'overMap', overMap: 'layers' },
      { type: 'reveal' },
      { type: 'change', edit: { ...edit, name: 'South' } },
    ]);
    expect(state).toMatchObject({ nameError: 'Name it', overMap: 'layers', detent: 'half' });
    expect(state.edit).toEqual({ ...edit, name: 'South' });
  });
});

describe('editorMode', () => {
  it('reads the mode in the order the sheet shows its panels', () => {
    expect(editorMode(EDITOR_AT_REST, [])).toBe('rest');
    const lifted = run([{ type: 'hold', stand: STAND }]);
    expect(editorMode(lifted, [STAND])).toBe('lifted');
    // A menu on a stand no longer in the plan falls through.
    expect(editorMode({ ...EDITOR_AT_REST, menuId: 'gone' }, [STAND])).toBe('rest');
    const zone = run([{ type: 'begin', edit: zoneEdit(undefined, 'Zone 1') }]);
    expect(editorMode(zone, [])).toBe('shape');
    const stand = run([{ type: 'begin', edit: { kind: 'stand', draft: newStand() } }]);
    expect(editorMode(stand, [])).toBe('stand');
  });
});

describe('deleteTarget', () => {
  it('is a saved stand, zone or property; never a new one', () => {
    expect(deleteTarget(null)).toBeNull();
    expect(deleteTarget({ kind: 'stand', draft: newStand() })).toBeNull();
    expect(deleteTarget(zoneEdit(undefined, 'Zone 1'))).toBeNull();
    expect(deleteTarget(propertyEdit(undefined, 'Property 1'))).toBeNull();
    expect(deleteTarget({ kind: 'stand', draft: standDraft(STAND) })).toEqual({
      kind: 'stand',
      id: STAND.id,
      noun: STAND_NOUN,
      name: STAND.name,
    });
    expect(deleteTarget(zoneEdit(ZONE, ''))).toEqual({
      kind: 'zone',
      id: ZONE.id,
      noun: DRAW_SUBJECTS.zone.noun,
      name: 'North',
    });
    const property = { id: 'p1', name: 'Home', boundary: SQUARE, synced: true };
    expect(deleteTarget(propertyEdit(property, ''))).toEqual({
      kind: 'property',
      id: 'p1',
      noun: DRAW_SUBJECTS.property.noun,
      name: 'Home',
    });
  });

  it('starts drawing from a saved shape', () => {
    expect(zoneEdit(ZONE, '')).toMatchObject({ draw: startDrawing(ZONE.boundary) });
  });
});
