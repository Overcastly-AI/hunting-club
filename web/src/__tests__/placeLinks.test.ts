// Linking Stands and zones' rows and the map's markers (placeLinks, UI Director 2026-11-29): a
// row selected or hovered lights its marker and moves the map; a marker picked lights its row.
import {
  hotPlaces,
  NO_LINKS,
  placeLinks,
  type PlaceLinkAction,
  type PlaceLinks,
} from '../pages/placeLinks';

const BIG_OAK = { kind: 'stand' as const, id: 'big-oak' };
const FIELD = { kind: 'stand' as const, id: 'field' };
const NORTH = { kind: 'zone' as const, id: 'north-40' };

/** The links after `actions`, from none. */
const run = (...actions: PlaceLinkAction[]) => actions.reduce<PlaceLinks>(placeLinks, NO_LINKS);

describe('linking rows and markers (placeLinks)', () => {
  it('selecting a row selects its marker, centres the map on it and keeps the row in view', () => {
    const state = run({ type: 'select', ref: BIG_OAK, from: 'list' });
    expect(state.selected).toEqual(BIG_OAK);
    expect(state.focus).toMatchObject({ ref: BIG_OAK, centre: true });
    // A row tapped half under a sticky map band scrolls clear of it.
    expect(state.reveal?.ref).toEqual(BIG_OAK);
    expect(hotPlaces(state)).toEqual({ stand: 'big-oak', zone: null });
  });

  it('selecting the same row again clears it; selecting another moves the focus', () => {
    expect(run(...twice({ type: 'select', ref: BIG_OAK, from: 'list' })).selected).toBeNull();
    const moved = run(
      { type: 'select', ref: BIG_OAK, from: 'list' },
      { type: 'select', ref: FIELD, from: 'list' },
    );
    expect(moved.selected).toEqual(FIELD);
    expect(moved.focus?.ref).toEqual(FIELD);
  });

  it('every request to centre is new, so the same row centres again after the map moved', () => {
    const a = run({ type: 'select', ref: BIG_OAK, from: 'list' });
    const b = placeLinks(placeLinks(a, { type: 'select', ref: BIG_OAK, from: 'list' }), {
      type: 'select',
      ref: BIG_OAK,
      from: 'list',
    });
    expect(b.focus!.seq).toBeGreaterThan(a.focus!.seq);
  });
});

describe('linking rows and markers on hover (placeLinks)', () => {
  it('hovering a row highlights its marker, and brings it into view only when it is off the map', () => {
    const state = run(
      { type: 'select', ref: BIG_OAK, from: 'list' },
      { type: 'hover', ref: FIELD, from: 'list' },
    );
    expect(hotPlaces(state)).toEqual({ stand: 'field', zone: null });
    expect(state.focus).toMatchObject({ ref: FIELD, centre: false });
    // Leaving the row: the selection is what shows again, and the map stays put.
    const left = placeLinks(state, { type: 'hover', ref: null, from: 'list' });
    expect(hotPlaces(left)).toEqual({ stand: 'big-oak', zone: null });
    expect(left.focus).toBe(state.focus);
  });

  it('a marker picked or hovered on the map highlights its row; picking scrolls the row into view', () => {
    const hovered = run({ type: 'hover', ref: NORTH, from: 'map' });
    expect(hotPlaces(hovered)).toEqual({ stand: null, zone: 'north-40' });
    expect(hovered.focus).toBeNull(); // the map never moves under the pointer
    const picked = placeLinks(hovered, { type: 'select', ref: BIG_OAK, from: 'map' });
    expect(picked.selected).toEqual(BIG_OAK);
    expect(picked.reveal?.ref).toEqual(BIG_OAK);
    expect(picked.focus).toBeNull();
    // A second tap on the same marker keeps it selected (the map has no toggle).
    expect(placeLinks(picked, { type: 'select', ref: BIG_OAK, from: 'map' }).selected).toEqual(
      BIG_OAK,
    );
  });
});

function twice(action: PlaceLinkAction): PlaceLinkAction[] {
  return [action, action];
}
