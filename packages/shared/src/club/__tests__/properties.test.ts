import { PropertyCreateSchema, PropertyUpdateSchema } from '../club';
import { startDrawing } from '../../map/draw';
import { PROPERTIES_PER_CLUB_MAX, PROPERTY_ACRES_MAX } from '../../limits';
import type { Ring } from '../../tiles/maps';
import {
  canAddProperty,
  checkProperty,
  clubAcres,
  clubWithProperties,
  parseAcres,
  PROPERTY_ACRES,
  PROPERTY_NAME_PROBLEM,
  PROPERTY_PROBLEMS,
  propertyAcres,
  propertyLabel,
  propertyProblem,
  propertyProblemWords,
  suggestedPropertyName,
} from '../properties';
import {
  PROPERTY_LINE_PROBLEMS,
  propertyLinePolygon,
  shapeAcres,
  shapesOverlap,
  shapeWithin,
} from '../../map/propertyLine';
import { TEXT_PROBLEMS } from '../../fields';
import { NOT_ONE_LINE_NAMES } from '../../testing';

/** A box from (west, south), `w` by `h` degrees, as a closed polygon. */
const box = (west: number, south: number, w: number, h = w) =>
  propertyLinePolygon([
    [west, south],
    [west + w, south],
    [west + w, south + h],
    [west, south + h],
  ] satisfies Ring);

const home = box(-90, 40, 0.01);
const named = (name: string, boundary = home) => ({ name, boundary });

describe('two shapes sharing ground (shapesOverlap)', () => {
  it('finds a crossing side, a corner inside, one inside the other, and the same line', () => {
    expect(shapesOverlap(home, box(-89.995, 40.005, 0.01))).toBe(true); // corners inside
    expect(shapesOverlap(home, box(-89.995, 39.995, 0.002, 0.02))).toBe(true); // a strip across
    expect(shapesOverlap(home, box(-89.998, 40.002, 0.004))).toBe(true); // wholly inside
    expect(shapesOverlap(box(-89.998, 40.002, 0.004), home)).toBe(true);
    expect(shapesOverlap(home, box(-90, 40, 0.01))).toBe(true); // the same line
  });

  it('allows neighbours that share a side or a corner, and ground apart', () => {
    expect(shapesOverlap(home, box(-89.99, 40, 0.01))).toBe(false); // shared east side
    expect(shapesOverlap(home, box(-89.99, 40.01, 0.01))).toBe(false); // shared corner
    expect(shapesOverlap(home, box(-89.99, 40.004, 0.01, 0.002))).toBe(false); // part of a side
    expect(shapesOverlap(home, box(-88, 41, 0.01))).toBe(false); // two counties over
  });

  it('compares at 1e-7 degree, the mesh resolution', () => {
    // A neighbour drawn 1e-8 degree into the line reads as touching, as it would on a phone.
    expect(shapesOverlap(home, box(-89.99 - 1e-8, 40, 0.01))).toBe(false);
    expect(shapesOverlap(home, box(-89.99 - 2e-7, 40, 0.01))).toBe(true);
  });
});

describe('a shape inside another (shapeWithin)', () => {
  it('counts a shape on the line as inside, and refuses one that leaves it', () => {
    expect(shapeWithin(box(-89.998, 40.002, 0.004), home)).toBe(true);
    expect(shapeWithin(box(-90, 40, 0.005), home)).toBe(true); // two sides on the line
    expect(shapeWithin(home, home)).toBe(true);
    expect(shapeWithin(box(-89.995, 40.005, 0.01), home)).toBe(false);
    expect(shapeWithin(box(-88, 41, 0.001), home)).toBe(false);
  });
});

describe('the property rule (propertyProblem)', () => {
  it('is the property-line rule first', () => {
    expect(propertyProblem({ boundary: box(-90, 40, 0.0001) }, [], [])).toEqual({
      problem: 'tooSmall',
    });
    expect(PROPERTY_PROBLEMS.tooSmall()).toBe(PROPERTY_LINE_PROBLEMS.tooSmall);
  });

  it('refuses ground another property has, naming it; a neighbour is fine', () => {
    const lease = named('Creek Lease', box(-89.995, 40.005, 0.01));
    const found = propertyProblem({ boundary: home }, [lease], []);
    expect(found).toEqual({ problem: 'overlapsProperty', name: 'Creek Lease' });
    expect(propertyProblemWords(found!)).toContain('Creek Lease');
    expect(propertyProblem({ boundary: home }, [named('East', box(-89.99, 40, 0.01))], [])).toBe(
      null,
    );
  });

  it('refuses a redrawn line that leaves one of its zones outside, naming the zone', () => {
    const zone = named('North 40', box(-89.998, 40.006, 0.003));
    expect(propertyProblem({ boundary: home }, [], [zone])).toBeNull();
    const smaller = box(-90, 40, 0.01, 0.005);
    const found = propertyProblem({ boundary: smaller }, [], [zone]);
    expect(found).toEqual({ problem: 'leavesZoneOutside', name: 'North 40' });
    expect(propertyProblemWords(found!)).toBe(
      'The line leaves the zone “North 40” outside the property. Draw the line around it, or change that zone first.',
    );
  });

  it('caps the properties of a club', () => {
    expect(canAddProperty(PROPERTIES_PER_CLUB_MAX - 1)).toBe(true);
    expect(canAddProperty(PROPERTIES_PER_CLUB_MAX)).toBe(false);
    expect(PROPERTY_PROBLEMS.tooMany()).toBe(
      `A club can have up to ${PROPERTIES_PER_CLUB_MAX} properties.`,
    );
  });
});

describe('acreage', () => {
  it('is the typed deeded figure, else the line’s; a club’s is the sum of its active ones', () => {
    expect(propertyAcres({ boundary: home })).toBeCloseTo(shapeAcres(home));
    expect(propertyAcres({ boundary: home, acreage: 160 })).toBe(160);
    expect(
      clubAcres([
        { boundary: home, acreage: 160 },
        { boundary: home, acreage: 40 },
        { boundary: home, acreage: 999, active: false },
      ]),
    ).toBe(200);
    expect(clubAcres([])).toBe(0);
    expect(propertyLabel({ name: 'Home Farm', boundary: home, acreage: 1320.4 })).toBe(
      'Home Farm · 1,320 acres',
    );
  });

  it('reads a typed figure: blank is the line’s, a bad one is a problem', () => {
    expect(parseAcres('')).toBeUndefined();
    expect(parseAcres(' 1,280 ')).toBe(1280);
    expect(parseAcres('40.5')).toBe(40.5);
    expect(parseAcres('forty')).toBeNull();
    expect(parseAcres('-3')).toBeNull();
    // Up to the cap the club API takes, so a club's summed acres stay finite.
    expect(parseAcres('1,000,000')).toBe(PROPERTY_ACRES_MAX);
    expect(parseAcres(String(PROPERTY_ACRES_MAX + 1))).toBeNull();
    expect(parseAcres('1e308')).toBeNull();
    expect(parseAcres('Infinity')).toBeNull();
  });

  it('is cleared with null on an update, and never negative', () => {
    expect(PropertyUpdateSchema.parse({ acreage: null })).toEqual({ acreage: null });
    expect(PropertyCreateSchema.safeParse({ name: 'A', boundary: home, acreage: -1 }).success).toBe(
      false,
    );
  });

  it('is at most PROPERTY_ACRES_MAX when sent (a huge one summed to Infinity, sent as null)', () => {
    const over = PROPERTY_ACRES_MAX + 1;
    expect(
      PropertyCreateSchema.safeParse({ name: 'A', boundary: home, acreage: over }).success,
    ).toBe(false);
    expect(PropertyUpdateSchema.safeParse({ acreage: 1e308 }).success).toBe(false);
    expect(PropertyUpdateSchema.parse({ acreage: PROPERTY_ACRES_MAX })).toEqual({
      acreage: PROPERTY_ACRES_MAX,
    });
  });
});

describe('a property as the editors save it (checkProperty)', () => {
  const draw = startDrawing(home);
  it('names it first, then its acres, then its line among the club’s ground', () => {
    expect(checkProperty({ name: ' ', acres: '', draw }, [], [])).toBe(PROPERTY_NAME_PROBLEM);
    for (const name of NOT_ONE_LINE_NAMES) {
      expect(checkProperty({ name, acres: '', draw }, [], [])).toBe(TEXT_PROBLEMS.singleLine);
    }
    expect(checkProperty({ name: 'Home', acres: 'x', draw }, [], [])).toBe(PROPERTY_ACRES.problem);
    expect(checkProperty({ name: 'Home', acres: '', draw }, [named('Home')], [])).toBe(
      PROPERTY_PROBLEMS.overlapsProperty('Home'),
    );
    expect(checkProperty({ name: ' Home ', acres: '160', draw }, [], [])).toEqual({
      name: 'Home',
      boundary: home,
      acreage: 160,
    });
  });

  it('suggests the club’s name for its first property', () => {
    expect(suggestedPropertyName('Oak Ridge', 0)).toBe('Oak Ridge');
    expect(suggestedPropertyName('Oak Ridge', 1)).toBe('');
  });
});

describe('a club as the club API sends it (clubWithProperties)', () => {
  const club = {
    id: '0b9c4b6e-6a43-4c55-9a1e-2f6a8f0c1a01',
    name: 'Oak Ridge',
    region: 'US',
    overdueGraceMinutes: 30,
    createdAt: '2026-11-01T12:00:00.000Z',
    updatedAt: '2026-11-01T12:00:00.000Z',
  };

  it("sums the active properties' acres and gives the first one's line to older apps", () => {
    const east = box(-89.99, 40, 0.01);
    expect(
      clubWithProperties(club, [
        { boundary: home, acreage: 100, active: true },
        { boundary: east, acreage: 50, active: true },
        { boundary: east, acreage: 999, active: false },
      ]),
    ).toEqual({ ...club, acreage: 150, boundary: home });
    expect(clubWithProperties({ ...club, acreage: 5, boundary: home }, [])).toEqual(club);
  });
});
