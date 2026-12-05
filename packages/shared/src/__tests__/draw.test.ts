// The shape editor's state, shared by the web admin and the app (moved here from the web's tests).
import {
  canClose,
  closesShape,
  cornerLabel,
  cornerTap,
  DRAW_OPEN,
  DRAW_SUBJECTS,
  drawProblem,
  drawReducer,
  drawStillNeeded,
  drawMaxPoints,
  drawTitle,
  startDrawing,
  type DrawState,
  refusedTitle,
} from '../draw';
import { propertyLineProblem, PROPERTY_LINE_PROBLEMS } from '../propertyLine';
import { SAMPLE_PROPERTY } from '../sample';
import { TEST_SQUARE } from '../testing';

type LonLat = [number, number];
const SQUARE: LonLat[] = TEST_SQUARE;

const drawn = (...corners: LonLat[]) =>
  corners.reduce<DrawState>((s, at) => drawReducer(s, { type: 'add', at }), startDrawing());

describe('drawing state', () => {
  it('adds corners, closes the shape, moves a corner and undoes each step', () => {
    let state = drawn(...SQUARE);
    expect(state.corners).toHaveLength(4);
    expect(state.selected).toBe(3);
    expect(canClose(state)).toBe(true);
    expect(drawProblem(state)).toBe('open');
    state = drawReducer(state, { type: 'close' });
    expect(state.closed).toBe(true);
    expect(drawProblem(state)).toBeNull();
    // Closed: a tap on the map adds nothing.
    expect(drawReducer(state, { type: 'add', at: [-91, 41] })).toBe(state);
    const moved = drawReducer(state, {
      type: 'move',
      index: 1,
      to: [-89.999, 40.005],
      record: true,
    });
    expect(moved.corners[1]).toEqual([-89.999, 40.005]);
    // A drag records once, at its start: one Undo puts the corner back.
    const dragged = drawReducer(moved, {
      type: 'move',
      index: 1,
      to: [-89.998, 40.006],
      record: false,
    });
    expect(drawReducer(dragged, { type: 'undo' }).corners).toEqual(state.corners);
    // Undo walks back through closing and every corner.
    let back = drawReducer(state, { type: 'undo' });
    expect(back.closed).toBe(false);
    for (let i = 0; i < 4; i++) back = drawReducer(back, { type: 'undo' });
    expect(back.corners).toEqual([]);
    expect(drawReducer(back, { type: 'undo' })).toBe(back);
  });

  it('keeps a drawing to its own corner limit, through undo and remove', () => {
    const add = (s: DrawState, at: LonLat) => drawReducer(s, { type: 'add', at });
    let state = SQUARE.reduce(add, startDrawing(undefined, { maxPoints: 3 }));
    expect(drawMaxPoints(state)).toBe(3);
    expect(state.corners).toEqual(SQUARE.slice(0, 3));
    state = drawReducer(state, { type: 'undo' });
    state = drawReducer(state, { type: 'remove', index: 0 });
    expect(state.options).toEqual({ maxPoints: 3 });
    expect(drawMaxPoints(startDrawing())).toBe(500);
  });

  it('an open drawing (a line) never closes, by the tool or the first corner', () => {
    let state = SQUARE.reduce<DrawState>(
      (s, at) => drawReducer(s, { type: 'add', at }),
      startDrawing(undefined, { open: true }),
    );
    expect(canClose(state)).toBe(false);
    expect(closesShape(state, 0)).toBe(false);
    expect(cornerTap(state, 0)).toEqual({ type: 'select', index: 0 });
    state = drawReducer(state, { type: 'close' });
    expect(state.closed).toBe(false);
  });

  it('removes a corner, opening the shape when too few are left', () => {
    let state = drawReducer(drawn(...SQUARE.slice(0, 3)), { type: 'close' });
    state = drawReducer(state, { type: 'remove', index: 0 });
    expect(state.corners).toEqual(SQUARE.slice(1, 3));
    expect(state.closed).toBe(false);
    expect(canClose(state)).toBe(false);
    expect(drawReducer(state, { type: 'close' })).toBe(state);
  });

  it("starts from the club's line, closed, and refuses a shape the shared rule refuses", () => {
    const state = startDrawing(SAMPLE_PROPERTY.boundary);
    expect(state.closed).toBe(true);
    expect(state.corners).toHaveLength(6);
    expect(drawProblem(state)).toBeNull();
    const bowTie = drawReducer(drawn(SQUARE[0]!, SQUARE[2]!, SQUARE[1]!, SQUARE[3]!), {
      type: 'close',
    });
    expect(drawProblem(bowTie)).toBe('crosses');
    expect(drawProblem(bowTie)).toBe(
      propertyLineProblem({
        type: 'Polygon',
        coordinates: [[...bowTie.corners, bowTie.corners[0]!]],
      }),
    );
  });
});

describe('the corner handles', () => {
  it('closes the shape from a tap on the first corner once it can close, else selects', () => {
    const open = drawn(...SQUARE);
    expect(closesShape(open, 0)).toBe(true);
    expect(cornerTap(open, 0)).toEqual({ type: 'close' });
    expect(cornerTap(open, 2)).toEqual({ type: 'select', index: 2 });
    // Two corners cannot close; a closed shape has nothing to close.
    expect(cornerTap(drawn(...SQUARE.slice(0, 2)), 0)).toEqual({ type: 'select', index: 0 });
    const closed = drawReducer(open, { type: 'close' });
    expect(cornerTap(closed, 0)).toEqual({ type: 'select', index: 0 });
  });

  it('names each corner, and says which one closes the shape', () => {
    const open = drawn(...SQUARE);
    expect(cornerLabel(open, 0)).toBe('Corner 1 of 4, closes the shape');
    expect(cornerLabel(open, 3)).toBe('Corner 4 of 4');
  });

  it('says what an unsaveable shape still needs, in the subject words', () => {
    expect(drawStillNeeded(DRAW_SUBJECTS.line, 'open')).toBe(DRAW_OPEN);
    expect(drawStillNeeded(DRAW_SUBJECTS.line, 'crosses')).toBe(PROPERTY_LINE_PROBLEMS.crosses);
    expect(drawTitle(DRAW_SUBJECTS.line)).toBe('Drawing property line');
  });
});

describe('a refused change', () => {
  it('names what did not save, and a delete as not deleted', () => {
    expect(refusedTitle('stand', 'Creek Ladder')).toBe('Stand “Creek Ladder” not saved');
    expect(refusedTitle('area', 'North 40', true)).toBe('Area “North 40” not deleted');
    expect(refusedTitle('property line', null)).toBe('Property line not saved');
  });
});
