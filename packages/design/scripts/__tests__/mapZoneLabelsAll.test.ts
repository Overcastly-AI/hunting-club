// Zone labels placed all at once: clear of stands and of each other, none below the label zoom, and
// with every other name (placeMapLabels). One label past one stand: mapZoneLabelsPlaced.test.ts.
import {
  zoneLabelBox,
  placeZoneLabels,
  placeMapLabels,
  rectsOverlap,
  standLabelCandidate,
  standLabelLayout,
} from '../../src/mapChrome';
import { deep, deepMap, rect, stand } from './helpers/mapChrome';

describe('zone labels give way to stands', () => {
  it('places zone labels clear of stands and of each other, and none below the label zoom', () => {
    const labels = [
      { id: 'a', rect: rect(100, 100, 80, 21) },
      { id: 'b', rect: rect(110, 105, 80, 21) },
      { id: 'c', rect: rect(400, 400, 80, 21) },
    ];
    const stands = [stand(140, 112)];
    expect(placeZoneLabels(labels, stands, deep - 0.5).size).toBe(0);
    const placed = placeZoneLabels(labels, stands, deep);
    expect(placed.get('c')).toEqual(labels[2]!.rect);
    const shown = [...placed.values()];
    for (const r of shown) {
      expect(stands.some((s) => rectsOverlap(s, r))).toBe(false);
      expect(shown.filter((o) => o !== r).some((o) => rectsOverlap(o, r))).toBe(false);
    }
    expect(placed.has('a')).toBe(true);
    expect(placed.get('a')!.y).not.toBe(100);
  });

  it("places every name at once (placeMapLabels): a zone's gives way to a stand and its name", () => {
    const oak = { id: 'oak', name: 'Big Oak Ladder', x: 200, y: 100 };
    const north = { id: 'n40', name: 'North 40', x: 200, y: 100 };
    const far = { id: 'far', name: 'Far Field', x: 600, y: 400 };
    const oakNorth = { ...deepMap, stands: [oak], zones: [north, far] };
    expect(placeMapLabels({ ...oakNorth, zoom: deep - 0.5 }).zones.size).toBe(0);
    const { stands, zones } = placeMapLabels(oakNorth);
    expect(stands.get('oak')).toEqual(
      standLabelLayout({ name: oak.name, x: oak.x, mapWidth: 1000 }),
    );
    expect(zones.get('far')).toEqual(zoneLabelBox(far.name, far.x, far.y));
    const { marker, label } = standLabelCandidate({ ...oak, mapWidth: 1000 });
    const n40 = zones.get('n40')!;
    expect(n40.text).toBe('North 40');
    expect(rectsOverlap(n40.rect, marker) || rectsOverlap(n40.rect, label)).toBe(false);
    expect(n40.rect.y).not.toBe(zoneLabelBox(north.name, north.x, north.y).rect.y);
  });
});
