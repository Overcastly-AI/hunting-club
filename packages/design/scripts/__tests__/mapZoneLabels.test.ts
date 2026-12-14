// Zone labels give way to stands: centred, wrapped, moved past a stand or hidden.
import { fontWeight } from '../../src/type';
import {
  zoneLabelBox,
  ZONE_LABEL_SPACING,
  LABEL_HEIGHT,
  labelBlockHeight,
  mapChrome,
  mapLabelText,
} from '../../src/mapChrome';
import { zone } from './helpers/mapChrome';

describe('zone labels give way to stands', () => {
  it('centres a zone name below the point it is given', () => {
    const { text, rect: r } = zoneLabelBox('North 40', 200, 100);
    expect(text).toBe('North 40');
    expect(r.x + r.width / 2).toBeCloseTo(200);
    expect(r.y + r.height / 2).toBe(100 + zone.drop);
    expect(r.height).toBe(LABEL_HEIGHT);
  });

  it('is 13 px semibold on a 3 px halo, letter-spaced 0.06 em, its box as wide as its spacing', () => {
    expect(mapChrome.labels.text).toMatchObject({ size: 13, weight: fontWeight.semiBold, halo: 3 });
    expect(zone.letterSpacing).toBe(0.06);
    expect(ZONE_LABEL_SPACING).toBeCloseTo(0.78);
    const plain = mapLabelText('North 40');
    const spaced = mapLabelText('North 40', ZONE_LABEL_SPACING);
    expect(spaced.width - plain.width).toBeCloseTo(8 * ZONE_LABEL_SPACING);
    expect(zoneLabelBox('North 40', 0, 0).rect.width).toBe(spaced.width);
    // A long name is still cut to the 140 px cap, spacing and all.
    const long = mapLabelText('The Long Creek Bottom Hardwoods', ZONE_LABEL_SPACING);
    expect(long.text.endsWith('…')).toBe(true);
    expect(long.width).toBeLessThanOrEqual(mapChrome.labels.maxWidth);
  });

  // UI review 2026-12-08: the property's name on the map was cut ("Oak Ridge Hunt…").
  it('wraps a long zone or property name onto two lines before cutting it', () => {
    expect(zone.maxLines).toBe(2);
    const name = 'Oak Ridge Hunt Club, 640 acres';
    const box = zoneLabelBox(name, 200, 100);
    expect(box.rows).toHaveLength(2);
    expect(box.rows.join(' ')).toBe(name);
    expect(box.text).toBe(name);
    expect(box.rect.height).toBe(labelBlockHeight(2));
    expect(box.rect.width).toBeLessThanOrEqual(mapChrome.labels.maxWidth);
    // A short one stays one line; a longer one than two lines hold is cut on the second.
    expect(zoneLabelBox('North 40', 0, 0).rows).toEqual(['North 40']);
    const longer = zoneLabelBox(`${name} along the Big Muddy River bottoms`, 0, 0);
    expect(longer.rows).toHaveLength(2);
    expect(longer.rows[1]!.endsWith('…')).toBe(true);
  });
});
