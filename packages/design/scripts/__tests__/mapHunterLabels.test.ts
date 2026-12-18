// Hunters' names (placeHunterLabels, placeMapLabels): the side they take, clear of stands, zones
// and each other.
import {
  HUNTER_LABEL_HEIGHT,
  placeHunterLabels,
  placeMapLabels,
  rectsOverlap,
  standTarget,
} from '../../src/mapChrome';
import { deepMap, standLabelRectAt } from './helpers/mapChrome';
import { drawn } from './helpers/hunterLabels';

const dale = { id: 'dale', name: 'Dale', detail: '1 min ago', x: 200, y: 100 };

describe("hunters' names (placeHunterLabels, placeMapLabels)", () => {
  it('puts a hunter on the right, else the left; under the sheet, the ring only', () => {
    expect(placeHunterLabels([dale], 1000, []).get('dale')!.side).toBe('right');
    // A second hunter just right of Dale: Dale's name goes left.
    const rk = { id: 'rk', name: 'RK', detail: '2 min ago', x: 260, y: 100 };
    const placed = placeHunterLabels([dale, rk], 1000, [drawn(dale), drawn(rk)]);
    expect(placed.get('dale')!.side).toBe('left');
    expect(placed.get('dale')!.rect.height).toBe(HUNTER_LABEL_HEIGHT);
    const sheet = [{ x: 0, y: 80, width: 1000, height: 100 }];
    expect(placeHunterLabels([dale], 1000, [], sheet).size).toBe(0);
  });

  it("never draws a stand's or a zone's name over a hunter's (Creek Bottom over Dale)", () => {
    const creekBottom = { id: 'cb', name: 'Creek Bottom', x: 200, y: 118 };
    const north = { id: 'n', name: 'North 40', x: 240, y: 90 };
    const alone = placeMapLabels({ ...deepMap, stands: [creekBottom], zones: [north] });
    expect(alone.stands.has('cb')).toBe(true);
    const placed = placeMapLabels({
      ...deepMap,
      stands: [creekBottom],
      zones: [north],
      hunters: [dale],
    });
    expect(placed.hunters.get('dale')).toBe('right');
    const hunterLabel = placeHunterLabels([dale], 1000, []).get('dale')!.rect;
    const target = standTarget(dale.x, dale.y);
    // On the right its name would sit on Dale's: 10 px out from its marker (labels.standGap) it
    // goes left, clear of him, and the zone's moves.
    const cb = placed.stands.get('cb')!;
    expect(cb.side).toBe('left');
    const cbRect = standLabelRectAt(cb, creekBottom);
    expect(rectsOverlap(cbRect, hunterLabel) || rectsOverlap(cbRect, target)).toBe(false);
    for (const { rect } of placed.zones.values()) {
      expect(rectsOverlap(rect, hunterLabel) || rectsOverlap(rect, target)).toBe(false);
    }
  });
});
