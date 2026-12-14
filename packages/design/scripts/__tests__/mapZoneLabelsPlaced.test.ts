// Zone labels placed among stands: put, moved down or up past one, or hidden. All at once:
// mapZoneLabelsAll.test.ts; their text: mapZoneLabels.test.ts.
import { giveWay } from '../../src/mapChrome';
import { sizes } from '../../src/sizes';
import { gap, rect, stand, zone } from './helpers/mapChrome';

describe('zone labels give way to stands', () => {
  it('stays put when nothing is in the way', () => {
    const label = rect(100, 100, 80, 21);
    expect(giveWay(label, [stand(400, 400)])).toBe(label);
  });

  it('moves down past a stand it would cover, the gap to spare, before trying up', () => {
    const label = rect(100, 100, 80, 21);
    // The stand's top edge is 10 px under the label's top: down needs 48 - 10 + 6 = 44 px,
    // up needs 21 - 10 + 6 = 17 px. The smaller move wins.
    const moved = giveWay(label, [rect(120, 110, 48, 48)])!;
    expect(moved.y).toBe(110 - gap - 21);
    expect(moved.x).toBe(label.x);
    // Equal moves either way: down first (into the zone, away from its edge).
    const centred = rect(100, 100, 80, 20);
    const down = giveWay(centred, [rect(120, 100, 48, 20)])!;
    expect(down.y).toBe(100 + 20 + gap);
  });

  it('hides where no move within one tap target clears every stand', () => {
    const label = rect(100, 100, 80, 21);
    // Stands stacked above, on and below the label: every way out is too far.
    const wall = [stand(140, 60), stand(140, 110), stand(140, 160)];
    expect(giveWay(label, wall)).toBeNull();
    expect(zone.maxShift).toBe(sizes.minTapTarget);
  });
});
