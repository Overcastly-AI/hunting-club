// The shape editor's state, shared by the web admin and the app (moved here from the web's tests).
import {
  canClose,
  closedForDone,
  canMoveShape,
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
  DRAW_TOOLS,
  MOVE_SHAPE_HOW,
  moveShape,
  shapeCentre,
  shapeHandleLabel,
  showsShapeHandle,
  startDrawing,
  type DrawState,
  refusedTitle,
} from '../draw';
import {
  zoneShapeProblem,
  propertyLinePolygon,
  propertyLineProblem,
  PROPERTY_LINE_PROBLEMS,
  ringAcres,
} from '../propertyLine';
import { SAMPLE_PROPERTY } from '../../sample';
import { TEST_SQUARE } from '../../testing';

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
});

describe('drawing state', () => {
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
    expect(drawStillNeeded(DRAW_SUBJECTS.property, 'open')).toBe(DRAW_OPEN);
    expect(drawStillNeeded(DRAW_SUBJECTS.property, 'crosses')).toBe(PROPERTY_LINE_PROBLEMS.crosses);
    expect(drawTitle(DRAW_SUBJECTS.property)).toBe('Drawing property');
  });
});

describe('a refused change', () => {
  it('names what did not save, and a delete as not deleted', () => {
    expect(refusedTitle('stand', 'Creek Ladder')).toBe('Stand “Creek Ladder” not saved');
    expect(refusedTitle('zone', 'North 40', true)).toBe('Zone “North 40” not deleted');
    expect(refusedTitle('property line', null)).toBe('Property line not saved');
  });
});

/** The square, closed, as an editor opens a saved shape. */
const closedSquare = () => drawReducer(drawn(...SQUARE), { type: 'close' });

describe('moving the whole shape', () => {
  it('moves every corner with its middle, one Undo step per drag', () => {
    const state = closedSquare();
    const [lon, lat] = shapeCentre(state.corners)!;
    expect(lon).toBeCloseTo(-90.002, 9);
    expect(lat).toBeCloseTo(40.002, 9);
    const first = drawReducer(state, { type: 'moveShape', to: [-90.001, 40.003], record: true });
    const dragged = drawReducer(first, { type: 'moveShape', to: [-90, 40.004], record: false });
    expect(shapeCentre(dragged.corners)![0]).toBeCloseTo(-90, 9);
    expect(shapeCentre(dragged.corners)![1]).toBeCloseTo(40.004, 9);
    // Still closed and the same shape: each corner as far from the middle as before.
    expect(dragged.closed).toBe(true);
    // (East and west a hair wider, a little further north: the same metres on the ground.)
    dragged.corners.forEach(([lon, lat], i) => {
      expect(lon - -90).toBeCloseTo(SQUARE[i]![0] - -90.002, 6);
      expect(lat - 40.004).toBeCloseTo(SQUARE[i]![1] - 40.002, 9);
    });
    expect(drawReducer(dragged, { type: 'undo' }).corners).toEqual(state.corners);
  });

  it('keeps its size on the ground however far it goes (another farm, a state north)', () => {
    const state = closedSquare();
    const acres = ringAcres(state.corners);
    const far = moveShape(state.corners, [-93.5, 45.1]);
    expect(ringAcres(far)).toBeCloseTo(acres, 3);
    expect(shapeCentre(far)![0]).toBeCloseTo(-93.5, 9);
    expect(shapeCentre(far)![1]).toBeCloseTo(45.1, 9);
    // A shape the rules took where it was, they take where it went: nothing ties it to a place.
    expect(propertyLineProblem(propertyLinePolygon(far))).toBe(
      propertyLineProblem(propertyLinePolygon(state.corners)),
    );
    expect(zoneShapeProblem(propertyLinePolygon(far))).toBeNull();
  });

  it('moves nothing with no corners, and an open shape stays open', () => {
    const empty = startDrawing();
    expect(canMoveShape(empty)).toBe(false);
    expect(drawReducer(empty, { type: 'moveShape', to: [-91, 41], record: true })).toBe(empty);
    expect(shapeCentre([])).toBeNull();
    const open = drawn(SQUARE[0]!, SQUARE[1]!);
    const moved = drawReducer(open, { type: 'moveShape', to: [-91, 41], record: true });
    expect(moved.closed).toBe(false);
    expect(moved.corners).toHaveLength(2);
    // Its handle shows once the shape is closed; until then a tap adds a corner.
    expect(showsShapeHandle(open)).toBe(false);
    expect(showsShapeHandle(closedSquare())).toBe(true);
  });
});

describe('moving the whole shape', () => {
  it('starts over: every corner goes, the shape opens, and Undo brings it back', () => {
    const state = closedSquare();
    const cleared = drawReducer(state, { type: 'clear' });
    expect(cleared.corners).toEqual([]);
    expect(cleared.closed).toBe(false);
    expect(cleared.selected).toBeNull();
    // Drawn again somewhere else from there.
    const redrawn = drawn(...moveShape(SQUARE, [-91, 41]));
    expect(redrawn.corners).toHaveLength(4);
    const back = drawReducer(cleared, { type: 'undo' });
    expect(back.corners).toEqual(state.corners);
    expect(back.closed).toBe(true);
    expect(drawReducer(startDrawing(), { type: 'clear' }).history).toHaveLength(0);
  });

  it('names its tools and handle the same on the web and in the app', () => {
    expect(DRAW_TOOLS.moveShape).toBe('Move shape to the cross');
    expect(DRAW_TOOLS.clear).toBe('Start over');
    expect(MOVE_SHAPE_HOW).toContain(DRAW_TOOLS.moveShape);
    expect(shapeHandleLabel(DRAW_SUBJECTS.zone)).toBe(
      'Move the whole zone: drag it, or use the arrow keys',
    );
  });
});

describe('Done on an open shape (UI Director, A07)', () => {
  it('closes three or more corners itself, and leaves fewer (or a closed shape) as they are', () => {
    const open = drawn(...SQUARE.slice(0, 3));
    const done = closedForDone(open);
    expect(done.closed).toBe(true);
    expect(done.corners).toEqual(open.corners);
    expect(drawProblem(done)).toBeNull();
    const two = drawn(...SQUARE.slice(0, 2));
    expect(closedForDone(two)).toBe(two);
    const closed = closedSquare();
    expect(closedForDone(closed)).toBe(closed);
  });
});
