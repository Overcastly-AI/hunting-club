// A stand's label: its cut, its side of the marker, off a hunter beside it, and its target.
import { fitText } from '../../src/textFit';
import {
  LABEL_FROM_CENTRE,
  LABEL_HEIGHT,
  mapChrome,
  standLabelCandidate,
  standLabelLayout,
  type Rect,
} from '../../src/mapChrome';
import { rect } from './helpers/mapChrome';

const { marker, maxWidth, text } = mapChrome.labels;

/** Big Oak Ladder's label at (`x`, 200) on a 1000 px map, clear of `avoid` where it can be. */
const sideOf = (avoid: Rect[], x = 300) =>
  standLabelLayout({ name: 'Big Oak Ladder', x, y: 200, mapWidth: 1000, avoid });

describe('stand label layout', () => {
  it('cuts a long name with an ellipsis within the 140 px cap, and keeps a short one', () => {
    expect(fitText('Creek', 100, 15, 86)).toBe('Creek');
    const name = 'East Ridge Box Blind by the Creek Bottom';
    const long = standLabelLayout({ name, x: 100, mapWidth: 1000 });
    expect(long.text).toMatch(/…$/);
    expect(long.width).toBeLessThanOrEqual(maxWidth);
    expect(LABEL_HEIGHT).toBeLessThanOrEqual(mapChrome.labels.maxHeight);
    expect(LABEL_HEIGHT).toBeGreaterThanOrEqual(text.size + 2 * text.halo);
  });

  it('sits 10 px from the 28 px marker, on the right unless that crosses the edge', () => {
    // Clear of the pin and a zone's edge beside it (UI review 2026-12-09); hunters keep 6.
    expect(mapChrome.labels.standGap).toBe(10);
    expect(LABEL_FROM_CENTRE).toBe(marker / 2 + mapChrome.labels.standGap);
    const right = standLabelLayout({ name: 'Creek', x: 100, mapWidth: 1000 });
    expect([right.side, right.offset]).toEqual(['right', LABEL_FROM_CENTRE]);
    const left = standLabelLayout({ name: 'Creek', x: 990, mapWidth: 1000 });
    expect(left.side).toBe('left');
    expect(left.offset + left.width).toBe(-LABEL_FROM_CENTRE);
  });

  it('moves the name off a hunter beside the stand: the other side, else under, else over it', () => {
    // A hunter's target just right of the stand.
    const east = rect(330, 176, 48, 48);
    expect(sideOf([east]).side).toBe('left');
    // Near the west edge the left runs off the map: under it, centred.
    const hunter = rect(130, 182, 48, 34);
    const under = sideOf([hunter], 100);
    expect(under.side).toBe('below');
    expect(under.offset).toBe(-under.width / 2);
    expect(under.dy - under.height / 2).toBe(LABEL_FROM_CENTRE);
    // Under it taken too: over it.
    const over = sideOf([hunter, rect(60, 230, 80, 40)], 100);
    expect(over.side).toBe('above');
    expect(over.dy + over.height / 2).toBe(-LABEL_FROM_CENTRE);
    // Nowhere clear: the first side, which visibleLabels then drops.
    expect(sideOf([rect(0, 0, 1000, 400)]).side).toBe('right');
    // With nothing beside it, the right as before.
    expect(sideOf([]).side).toBe('right');
  });

  it("gives visibleLabels the stand's 48 px target and its label's rect", () => {
    const c = standLabelCandidate({ id: 's', name: 'Creek', x: 100, y: 200, mapWidth: 1000 });
    expect(c.marker).toEqual(rect(76, 176, 48, 48));
    expect(c.label.x).toBe(100 + LABEL_FROM_CENTRE);
    expect(c.label.y + c.label.height / 2).toBe(200);
  });
});
