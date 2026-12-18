// Stands close together: every stand reachable with a 48 px target, its own or its group's
// picker, at every zoom. The grouping: mapPicker.test.ts.
import {
  mapChrome,
  placeMapLabels,
  rectsOverlap,
  standGroups,
  standTarget,
} from '../../src/mapChrome';
import { at } from './helpers/mapChrome';

describe('stands close together share a picker', () => {
  it("reaches every stand with a target at least 48 px: its own, or its group's picker", () => {
    // A dense cluster of stands at a low zoom.
    const points = Array.from({ length: 12 }, (_, i) =>
      at(`s${i}`, 100 + ((i * 37) % 90), 100 + ((i * 53) % 70)),
    );
    const groups = standGroups(points);
    for (const p of points) {
      const others = points.filter((o) => o.id !== p.id);
      const clashes = others.filter((o) =>
        rectsOverlap(standTarget(p.x, p.y), standTarget(o.x, o.y)),
      );
      if (clashes.length === 0) expect(groups.has(p.id)).toBe(false);
      // Any tap on its target lists it, and every stand its target overlaps, in the picker.
      else for (const o of clashes) expect(groups.get(p.id)).toContain(o.id);
    }
  });

  it('comes with the names (placeMapLabels), at every zoom', () => {
    const stands = [at('oak', 300, 200), at('blind', 320, 222)];
    for (const zoom of [12, mapChrome.labels.minZoom + 1]) {
      expect(placeMapLabels({ stands, zones: [], mapWidth: 852, zoom }).groups.get('oak')).toEqual([
        'oak',
        'blind',
      ]);
    }
  });
});
