// Stands close together share a picker: every stand reachable with a 48 px target.
import { standGroups, standLabelCandidate, standTarget } from '../../src/mapChrome';
import { sizes } from '../../src/sizes';
import { at, rect } from './helpers/mapChrome';

const hit = sizes.minTapTarget;

describe('stands close together share a picker', () => {
  it('gives each stand a 48 px target centred on its marker', () => {
    expect(standTarget(100, 50)).toEqual(rect(100 - hit / 2, 50 - hit / 2, hit, hit));
    expect(standLabelCandidate({ ...at('a', 100, 50), mapWidth: 1000 }).marker).toEqual(
      standTarget(100, 50),
    );
  });

  it('leaves a stand alone where its target overlaps no other', () => {
    const groups = standGroups([at('a', 100, 100), at('b', 100 + hit, 100), at('c', 400, 400)]);
    expect(groups.size).toBe(0);
  });

  it('groups stands whose targets overlap, however close (one on top of another too)', () => {
    // Big Oak Ladder under Field Blind at the fit in iPhone 15 landscape: 30 px apart.
    const oak = at('oak', 300, 200);
    const blind = at('blind', 320, 222);
    const twin = at('twin', 600, 300);
    const same = at('same', 600, 300);
    const groups = standGroups([oak, blind, twin, same, at('far', 900, 300)]);
    expect(groups.get('oak')).toEqual(['oak', 'blind']);
    expect(groups.get('blind')).toBe(groups.get('oak'));
    expect(groups.get('twin')).toEqual(['twin', 'same']);
    expect(groups.has('far')).toBe(false);
  });

  it('chains: a stand overlapping any of a group joins it', () => {
    const groups = standGroups([at('a', 100, 100), at('c', 180, 100), at('b', 140, 100)]);
    expect(groups.get('a')).toEqual(['a', 'c', 'b']);
  });
});
