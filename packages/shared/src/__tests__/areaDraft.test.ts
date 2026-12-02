// An area as an admin draws and names it, shared by the web admin and the app.
import { AREA_NAME_PROBLEM, checkArea, checkAreaName } from '../areaDraft';
import {
  DELETE_CONFIRM,
  deletedTitle,
  DRAW_OPEN,
  DRAW_SUBJECTS,
  drawReducer,
  EDIT_MENU,
  propertyLinePolygon,
  startDrawing,
  type DrawState,
} from '../index';
import { AREA_PROBLEMS } from '../propertyLine';
import { TEST_SQUARE } from '../testing';

const drawn = (corners: [number, number][], close: boolean): DrawState => {
  const open = corners.reduce<DrawState>(
    (s, at) => drawReducer(s, { type: 'add', at }),
    startDrawing(),
  );
  return close ? drawReducer(open, { type: 'close' }) : open;
};

describe("an area's name", () => {
  it('passes a name of 1 to 60 characters, trimmed, and says what to fix otherwise', () => {
    expect(checkAreaName('North 40')).toBeNull();
    expect(checkAreaName('   ')).toBe(AREA_NAME_PROBLEM);
    expect(checkAreaName('x'.repeat(61))).toBe(AREA_NAME_PROBLEM);
    expect(AREA_NAME_PROBLEM).toBe('Enter the area name, up to 60 characters.');
  });
});

describe('an area to save', () => {
  it('needs a name first, then a closed shape the shared area rule passes', () => {
    const square = drawn(TEST_SQUARE, true);
    expect(checkArea('', square)).toBe(AREA_NAME_PROBLEM);
    expect(checkArea('Creek Bottom', drawn(TEST_SQUARE, false))).toBe(DRAW_OPEN);
    expect(checkArea('Creek Bottom', drawn(TEST_SQUARE.slice(0, 2), false))).toBe(
      AREA_PROBLEMS.tooFewPoints,
    );
    expect(checkArea('  Creek Bottom ', square)).toEqual({
      name: 'Creek Bottom',
      boundary: propertyLinePolygon(TEST_SQUARE),
    });
  });

  it("starts from a saved area's shape, closed, to edit its corners", () => {
    const saved = startDrawing(propertyLinePolygon(TEST_SQUARE));
    expect(saved.closed).toBe(true);
    expect(checkArea('North 40', saved)).toMatchObject({ name: 'North 40' });
  });
});

describe('the words both editors share', () => {
  it('names the corners of each shape, the menu and the delete step', () => {
    expect(DRAW_SUBJECTS.area.corners).toBe('Area corners');
    expect(DRAW_SUBJECTS.line.corners).toBe('Property line corners');
    expect(EDIT_MENU.line(false)).toBe('Draw property line');
    expect(EDIT_MENU.line(true)).toBe('Edit property line');
    expect(EDIT_MENU.edit('North 40')).toBe('Edit North 40');
    expect(EDIT_MENU.open.name.startsWith(EDIT_MENU.open.label)).toBe(true);
    expect(deletedTitle('area')).toBe('Area deleted');
    expect(DELETE_CONFIRM.action('area')).toBe('Delete area');
    expect(DELETE_CONFIRM.question('area', 'North 40')).toBe(
      'Delete North 40? This cannot be undone.',
    );
    expect(DELETE_CONFIRM.question('area', ' ')).toBe('Delete this area? This cannot be undone.');
  });
});
