// Names at large text (200%): each label's box as tall as its lines, a stand's and a hunter's. The
// wrapping itself: mapLargeText.test.ts.
import {
  zoneLabelBox,
  HUNTER_LABEL_HEIGHT,
  LABEL_HEIGHT,
  labelBlockHeight,
  mapLabelText,
  placeHunterLabels,
  placeMapLabels,
  rectsOverlap,
  standLabelCandidate,
  standTarget,
  standLabelLayout,
} from '../../src/mapChrome';
import { deep, standLabelRectAt } from './helpers/mapChrome';

describe('names at large text (200%: the app follows the system text size)', () => {
  it("sizes each label's box to its lines, so a wrapped name never sits on another", () => {
    const oak = { id: 'oak', name: 'Big Oak Ladder', x: 200, y: 200 };
    expect(standLabelLayout(oak.name, oak.x, 1000).height).toBe(LABEL_HEIGHT);
    const big = standLabelLayout(oak.name, oak.x, 1000, oak.y, [], 2);
    expect(big.height).toBe(labelBlockHeight(2, 2));
    expect(standLabelCandidate(oak, oak.x, oak.y, 1000, [], 2).label.height).toBe(big.height);
    expect(zoneLabelBox('The Long Creek Bottom', 0, 0, 2).rect.height).toBeGreaterThan(
      LABEL_HEIGHT,
    );
    // A stand just below Oak: one line clears it at 100%; Oak's two lines at 200% would reach
    // it, so Oak's name moves off it (over Oak) and none sits on another or on a stand.
    const below = { id: 'below', name: 'Creek', x: 250, y: 252 };
    const at1 = placeMapLabels([oak, below], [], 1000, deep);
    expect([...at1.stands.keys()].sort()).toEqual(['below', 'oak']);
    expect(at1.stands.get('oak')!.side).toBe('right');
    const at2 = placeMapLabels([oak, below], [], 1000, deep, null, [], [], 2);
    expect(at2.stands.get('oak')!.side).not.toBe('right');
    const stands = [oak, below];
    for (const s of stands) {
      const layout = at2.stands.get(s.id);
      if (!layout) continue;
      const r = standLabelRectAt(layout, s);
      for (const o of stands.filter((o) => o.id !== s.id)) {
        expect(rectsOverlap(r, standTarget(o.x, o.y))).toBe(false);
        const other = at2.stands.get(o.id);
        if (other) expect(rectsOverlap(r, standLabelRectAt(other, o))).toBe(false);
      }
    }
  });

  it("makes a hunter's name and age as tall as their lines (Dale Brubaker over 12 min ago)", () => {
    const dale = { id: 'd', name: 'Dale Brubaker', detail: '12 min ago', x: 200, y: 100 };
    expect(placeHunterLabels([dale], 1000, []).get('d')!.rect.height).toBe(HUNTER_LABEL_HEIGHT);
    const lines = mapLabelText(dale.name, 0, 2).lines + mapLabelText(dale.detail, 0, 2).lines;
    expect(lines).toBeGreaterThan(2);
    const big = placeHunterLabels([dale], 1000, [], [], 2).get('d')!.rect;
    expect(big.height).toBe(labelBlockHeight(lines, 2));
    expect(big.y + big.height / 2).toBe(dale.y);
    // A stand just under Dale's two lines on the right: at 200% his four lines would cover its
    // marker there, so his name goes on the left and both names show.
    const creek = { id: 'c', name: 'Creek', x: 240, y: 150 };
    const at1 = placeMapLabels([creek], [], 1000, deep, null, [], [dale]);
    expect([at1.hunters.get('d'), at1.stands.has('c')]).toEqual(['right', true]);
    const at2 = placeMapLabels([creek], [], 1000, deep, null, [], [dale], 2);
    expect([at2.hunters.get('d'), at2.stands.has('c')]).toEqual(['left', true]);
  });
});
