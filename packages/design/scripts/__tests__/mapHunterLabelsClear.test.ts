// Hunters' names clear of each other (RK over On the move). Their side, and stands' and zones' names
// off them: mapHunterLabels.test.ts.
import { placeHunterLabels, placeMapLabels, rectsOverlap } from '../../src/mapChrome';
import { deep } from './helpers/mapChrome';
import { circle, drawn } from './helpers/hunterLabels';

describe("hunters' names (placeHunterLabels, placeMapLabels)", () => {
  it('keeps every hunter label clear of every other hunter (RK over On the move)', () => {
    const hunters = [0, 1, 2, 3].map((i) => ({
      id: `h${i}`,
      name: `Hunter ${i}`,
      detail: 'Just now',
      x: 200 + i * 12,
      y: 100 + i * 6,
    }));
    const { hunters: shown } = placeMapLabels([], [], 1000, deep, null, [], hunters);
    const rects = placeHunterLabels(hunters, 1000, hunters.map(drawn));
    expect(shown.size).toBe(rects.size);
    const list = [...rects.values()].map((r) => r.rect);
    for (const [i, a] of list.entries()) {
      for (const b of list.slice(i + 1)) expect(rectsOverlap(a, b)).toBe(false);
      for (const h of hunters) {
        if (rects.get(h.id)?.rect !== a) expect(rectsOverlap(a, circle(h))).toBe(false);
      }
    }
  });
});
