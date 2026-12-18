// What our pre-built archives cover (tileCoverage.ts) and the regions they are built from
// (tileRegions.ts): Alabama and the dev clubs now, the lower 48 ready behind one line.
import { CONTOURS } from '../../map/contours';
import { PUBLIC_LAND } from '../../map/publicLand';
import { SAMPLE_PACK } from '../../sample';
import {
  LOWER_48_STATES,
  stateRegionId,
  TILE_COVERAGE,
  TILE_COVERAGES,
  type CoverageStateCode,
} from '../tileCoverage';
import { regionsNamed, TILE_REGIONS } from '../tileRegions';

const codes = Object.keys(LOWER_48_STATES) as CoverageStateCode[];

describe('the coverage', () => {
  it('is Alabama and the dev clubs (stay free), at the versions the style reads', () => {
    expect(TILE_COVERAGE).toBe(TILE_COVERAGES.starter);
    expect(TILE_COVERAGE.regions).toEqual(['alabama', 'dev-clubs']);
    expect(CONTOURS.version).toBe(TILE_COVERAGE.versions.contours);
    expect(PUBLIC_LAND.version).toBe(TILE_COVERAGE.versions.publicLand);
  });

  it('has the lower 48 ready: every state and DC, Alabama and the dev clubs first, new keys', () => {
    const { lower48, starter } = TILE_COVERAGES;
    expect(codes).toHaveLength(49);
    expect(lower48.regions.slice(0, 2)).toEqual(starter.regions);
    expect(new Set(lower48.regions)).toEqual(new Set([...codes.map(stateRegionId), 'dev-clubs']));
    expect(lower48.regions).toHaveLength(50);
    // A wider coverage never reuses a key the edge caches.
    expect(lower48.versions.contours).not.toBe(starter.versions.contours);
    expect(lower48.versions.publicLand).not.toBe(starter.versions.publicLand);
  });
});

describe('the regions', () => {
  it('are each state, by its hyphenated name, and the dev clubs (the sample property)', () => {
    expect(stateRegionId('NY')).toBe('new-york');
    expect(stateRegionId('DC')).toBe('district-of-columbia');
    expect(TILE_REGIONS.alabama).toEqual({
      label: 'Alabama',
      bounds: [...LOWER_48_STATES.AL.bounds],
      states: ['AL'],
    });
    expect(TILE_REGIONS['dev-clubs']).toMatchObject({ bounds: SAMPLE_PACK.bounds, states: ['IL'] });
    for (const code of codes) {
      const [w, s, e, n] = LOWER_48_STATES[code].bounds;
      expect(w < e && s < n && w > -125 && e < -66 && s > 24 && n < 50).toBe(true);
    }
    expect(regionsNamed(TILE_COVERAGES.lower48.regions)).toHaveLength(50);
    expect(() => regionsNamed(['atlantis'])).toThrow('unknown region atlantis');
  });
});
