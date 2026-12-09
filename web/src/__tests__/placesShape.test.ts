// Stands and zones' kept shape (UI review 2026-12-09, round 4): only the role and the counts,
// per club in the one shape cache (clubShape.ts), and nothing it cannot read.
import { CLUB_SHAPE_CLUB, clubShapeKey } from '../clubShape';
import {
  parsePlacesShape,
  placesPartShown,
  rememberedPlacesShape,
  rememberPlacesShape,
} from '../placesShape';

describe("Stands and zones' shape", () => {
  it("keeps the role and the counts under the club's id, and reads the club opened last", () => {
    rememberPlacesShape('a', { admin: true, stands: 5, zones: 1 });
    rememberPlacesShape('b', { admin: false, stands: 0, zones: 2 });
    expect(localStorage.getItem(CLUB_SHAPE_CLUB)).toBe('b');
    expect(JSON.parse(localStorage.getItem(clubShapeKey('places', 'a'))!)).toEqual({
      admin: true,
      stands: 5,
      zones: 1,
    });
    expect(rememberedPlacesShape()).toEqual({ admin: false, stands: 0, zones: 2 });
  });

  it('knows no shape for anything it cannot read', () => {
    for (const value of [
      null,
      'admin',
      { admin: 'yes', stands: 1, zones: 1 },
      { admin: true, stands: -1, zones: 1 },
      { admin: true, stands: 1.5, zones: 1 },
      { admin: true, stands: 1 },
    ])
      expect(parsePlacesShape(value)).toBeNull();
    expect(rememberedPlacesShape()).toBeNull();
  });

  it("draws an admin's actions for an admin alone, and each table's empty state at none", () => {
    const member = { admin: false, stands: 0, zones: 3 };
    expect(placesPartShown('add-stand', member)).toBe(false);
    expect(placesPartShown('draw-zone', member)).toBe(false);
    expect(placesPartShown('stands-empty-member', member)).toBe(true);
    expect(placesPartShown('stands-empty-admin', member)).toBe(false);
    expect(placesPartShown('stands-table', member)).toBe(false);
    expect(placesPartShown('zones-table', member)).toBe(true);
    expect(placesPartShown('add-stand', { ...member, admin: true })).toBe(true);
  });
});
