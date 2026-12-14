// @vitest-environment jsdom
// The home page below the hero: four real captures, the numbered setup steps, and sunrise and
// sunset only. The hero: home.test.ts.
import { FRESHNESS_THRESHOLDS_MS, MINUTE_MS } from '@huntclub/shared';
import { STEPS, TILES } from '../pages/Home';
import { bodyText, classesOf, homeDoc as doc, homeHtml as html } from './pages';

describe('home page', () => {
  it('shows the product in four real captures (spans 4 + 2, then 2 + 4), each with one sentence', () => {
    const tiles = [...doc.querySelectorAll('[data-slot="card"]')].filter((c) =>
      c.querySelector('img'),
    );
    expect(tiles).toHaveLength(TILES.length);
    expect(TILES.map((t) => (t.wide ? 4 : 2))).toEqual([4, 2, 2, 4]);
    tiles.forEach((tile, i) => {
      expect(tile.querySelector('h3')!.textContent).toBe(TILES[i]!.title);
      expect(classesOf(tile)).toContain(TILES[i]!.wide ? 'lg:col-span-4' : 'lg:col-span-2');
    });
    expect(TILES[0]!.text).toContain(`${FRESHNESS_THRESHOLDS_MS.fresh / MINUTE_MS} minutes`);
  });

  it('numbers the three setup steps, a real sequence', () => {
    const steps = [...doc.querySelectorAll('main ol > li')];
    expect(steps.map((li) => li.querySelector('h3')!.textContent)).toEqual(
      STEPS.map((s) => s.title),
    );
  });

  it('says sunrise and sunset only: no legal or derived shooting times', () => {
    expect(bodyText(html)).not.toMatch(/first light|last light|legal hunting|shooting/i);
  });
});
