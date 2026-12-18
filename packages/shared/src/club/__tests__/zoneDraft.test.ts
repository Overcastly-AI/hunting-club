// A zone as an admin draws and names it, shared by the web admin and the app.
import { ZONE_NAME_PROBLEM, checkZone, checkZoneName } from '../zoneDraft';
import {
  DELETE_CONFIRM,
  deletedTitle,
  DRAW_OPEN,
  DRAW_SUBJECTS,
  drawnPolygon,
  drawReducer,
  EDIT_MENU,
  propertyLinePolygon,
  startDrawing,
  type DrawState,
} from '../../index';
import { ZONE_SHAPE_PROBLEMS } from '../../map/propertyLine';
import { ZONE_PROBLEMS } from '../zones';
import { NOT_ONE_LINE_NAMES, TEST_SQUARE } from '../../testing';
import { TEXT_PROBLEMS } from '../../fields';

const drawn = (corners: [number, number][], close: boolean): DrawState => {
  const open = corners.reduce<DrawState>(
    (s, at) => drawReducer(s, { type: 'add', at }),
    startDrawing(),
  );
  return close ? drawReducer(open, { type: 'close' }) : open;
};

describe("a zone's name", () => {
  it('passes a name of 1 to 60 characters, trimmed, and says what to fix otherwise', () => {
    expect(checkZoneName('North 40')).toBeNull();
    expect(checkZoneName('   ')).toBe(ZONE_NAME_PROBLEM);
    expect(checkZoneName('x'.repeat(61))).toBe(ZONE_NAME_PROBLEM);
    expect(ZONE_NAME_PROBLEM).toBe('Enter the zone name, up to 60 characters.');
    for (const name of NOT_ONE_LINE_NAMES)
      expect(checkZoneName(name)).toBe(TEXT_PROBLEMS.singleLine);
  });
});

/** A property around TEST_SQUARE (a hair bigger on every side). */
const home = {
  id: 'home',
  meshId: 1,
  name: 'Home Farm',
  boundary: propertyLinePolygon([
    [-90.005, 40.005],
    [-89.999, 40.005],
    [-89.999, 39.999],
    [-90.005, 39.999],
  ]),
};
const ground = { properties: [home], zones: [] };

describe('a zone to save', () => {
  it('needs a name first, then a closed shape, then the shared zone rule', () => {
    const square = drawn(TEST_SQUARE, true);
    expect(checkZone('', square, ground)).toBe(ZONE_NAME_PROBLEM);
    expect(checkZone('Creek Bottom', drawn(TEST_SQUARE, false), ground)).toBe(DRAW_OPEN);
    expect(checkZone('Creek Bottom', drawn(TEST_SQUARE.slice(0, 2), false), ground)).toBe(
      ZONE_SHAPE_PROBLEMS.tooFewPoints,
    );
    expect(checkZone('  Creek Bottom ', square, ground)).toEqual({
      name: 'Creek Bottom',
      boundary: propertyLinePolygon(TEST_SQUARE),
      propertyId: 'home',
    });
  });

  it('is refused off every property, and on top of another zone of it', () => {
    const square = drawn(TEST_SQUARE, true);
    expect(checkZone('North 40', square, { properties: [], zones: [] })).toBe(
      ZONE_PROBLEMS.noProperty(),
    );
    const far = { ...home, boundary: propertyLinePolygon(TEST_SQUARE.map(([x, y]) => [x + 1, y])) };
    expect(checkZone('North 40', square, { properties: [far], zones: [] })).toBe(
      ZONE_PROBLEMS.outsideProperty(),
    );
    const north = {
      id: 'n',
      meshId: 2,
      name: 'North 40',
      boundary: drawnPolygon(square),
      propertyId: 'home',
    };
    expect(checkZone('Creek', square, { properties: [home], zones: [north] })).toBe(
      ZONE_PROBLEMS.overlapsZone('North 40'),
    );
    // Editing North 40 itself: it is not its own neighbour.
    expect(
      checkZone('North 40', square, { properties: [home], zones: [north], editingId: 'n' }),
    ).toMatchObject({
      name: 'North 40',
    });
  });

  it("starts from a saved zone's shape, closed, to edit its corners", () => {
    const saved = startDrawing(propertyLinePolygon(TEST_SQUARE));
    expect(saved.closed).toBe(true);
    expect(checkZone('North 40', saved, ground)).toMatchObject({ name: 'North 40' });
  });
});

describe('the words both editors share', () => {
  it('names the corners of each shape, the menu and the delete step', () => {
    expect(DRAW_SUBJECTS.zone.corners).toBe('Zone corners');
    expect(DRAW_SUBJECTS.property.corners).toBe('Property line corners');
    expect(EDIT_MENU.addProperty).toBe('Add property');
    expect(EDIT_MENU.edit('North 40')).toBe('Edit North 40');
    expect(EDIT_MENU.open.name.startsWith(EDIT_MENU.open.label)).toBe(true);
    expect(deletedTitle('zone')).toBe('Zone deleted');
    expect(DELETE_CONFIRM.action('zone')).toBe('Delete zone');
    expect(DELETE_CONFIRM.question('zone', 'North 40')).toBe(
      'Delete North 40? This cannot be undone.',
    );
    expect(DELETE_CONFIRM.question('zone', ' ')).toBe('Delete this zone? This cannot be undone.');
  });
});
