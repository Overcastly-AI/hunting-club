import {
  zoneOutline,
  boundary,
  colors,
  mapPictures,
  publicLand,
  sharedMark,
  stylePictures,
} from '../../src/colors';
import { BASEMAP_STYLE_IDS } from '../../src/basemaps';
import {
  DARK_GROUNDS,
  footerContrast,
  footerMatchesStyle,
  over,
  TOPO_GROUNDS,
} from '../../src/testing';
import { blendOver, contrastRatio, MIN_TEXT_CONTRAST } from '../../src/contrast';
import { rootVariablesCss } from '../../src/css';
import { mapChromeVariables } from '../../src/mapChromeCss';
import { SHORT_MEDIA } from '../../src/cssTokens';
import { HUD_ALPHA, MAP_BACKING_ALPHA, themes } from '../../src/theme';
import { THEME_NAMES } from '../../src/themeNames';
import { fitText } from '../../src/textFit';
import { fontSize, fontWeight, textScale } from '../../src/type';
import {
  chromePinned,
  coverageBudget,
  coveredFraction,
  zoneLabelBox,
  ZONE_LABEL_SPACING,
  formatCoverage,
  giveWay,
  HUNTER_LABEL_HEIGHT,
  LABEL_FROM_CENTRE,
  LABEL_HEIGHT,
  labelBlockHeight,
  mapChrome,
  EDIT_PADDING,
  FOOTER_ROW,
  footerLineWidth,
  mapLabelText,
  measureCoverage,
  openMapInsets,
  placeZoneLabels,
  placeHunterLabels,
  placeMapLabels,
  PLATE_EDGE_ROOM,
  plateClear,
  plateSide,
  rectsOverlap,
  sheetCovers,
  sheetDetentHeights,
  sheetLayout,
  sheetPeek,
  sheetWidth,
  snapDetent,
  standGroups,
  standLabelCandidate,
  standTarget,
  standLabelLayout,
  visibleLabels,
  wrappedLines,
  type Rect,
} from '../../src/mapChrome';
import { PHONE_VIEWPORTS } from '../../src/phones';
import { uiControl } from '../../src/ui';
import {
  breakpoints,
  isShortWindow,
  radii,
  MOBILE_TAB_BAR_HEIGHT,
  SHORT_WINDOW,
  sizes,
} from '../../src/sizes';

/** A `#RRGGBBAA` colour. */
const HEX_ALPHA = /^#[0-9A-F]{8}$/i;

const viewport: Rect = { x: 0, y: 0, width: 100, height: 100 };
/** A stand's label rect, laid out by `layout` around the stand at (`x`, `y`). */
const standLabelRectAt = (
  layout: { offset: number; dy: number; width: number; height: number },
  at: { x: number; y: number },
): Rect => ({
  x: at.x + layout.offset,
  y: at.y + layout.dy - layout.height / 2,
  width: layout.width,
  height: layout.height,
});

const rect = (x: number, y: number, width: number, height: number): Rect => ({
  x,
  y,
  width,
  height,
});

describe('coveredFraction', () => {
  it('is 0 with no overlays and for an empty viewport', () => {
    expect(coveredFraction(viewport, [])).toBe(0);
    expect(coveredFraction(rect(0, 0, 0, 100), [rect(0, 0, 10, 10)])).toBe(0);
  });

  it('measures one overlay', () => {
    expect(coveredFraction(viewport, [rect(0, 0, 50, 20)])).toBeCloseTo(0.1);
  });

  it('counts overlapping overlays once', () => {
    expect(coveredFraction(viewport, [rect(0, 0, 50, 50), rect(25, 25, 50, 50)])).toBeCloseTo(
      0.4375,
    );
    expect(coveredFraction(viewport, [rect(10, 10, 20, 20), rect(10, 10, 20, 20)])).toBeCloseTo(
      0.04,
    );
    // One inside another.
    expect(coveredFraction(viewport, [rect(0, 0, 60, 60), rect(10, 10, 5, 5)])).toBeCloseTo(0.36);
  });

  it('adds disjoint overlays, including two in the same column', () => {
    expect(
      coveredFraction(viewport, [rect(0, 0, 10, 10), rect(0, 50, 10, 10), rect(80, 0, 20, 5)]),
    ).toBeCloseTo(0.03);
  });

  it('clips overlays to the viewport and ignores ones outside or of zero size', () => {
    expect(coveredFraction(viewport, [rect(-50, -50, 100, 100)])).toBeCloseTo(0.25);
    expect(coveredFraction(viewport, [rect(200, 0, 10, 10), rect(5, 5, 0, 40)])).toBe(0);
  });

  it('works with an offset viewport (the map below an app bar)', () => {
    const map = rect(0, 56, 390, 644);
    // A pill 300x48 at the 12px inset: inside the map, so 14400 px out of 251160.
    const pill = rect(12, 68, 300, 48);
    expect(coveredFraction(map, [pill])).toBeCloseTo(14400 / (390 * 644));
    // The app bar itself is not part of the map.
    expect(coveredFraction(map, [rect(0, 0, 390, 56)])).toBe(0);
  });
});

describe('budget', () => {
  it('is 25% on phones (26% at 375 and below) and 15% from the desktop breakpoint', () => {
    // 48 px tap targets set a 26% floor at the iPhone SE's 375; every other phone width keeps 25%.
    expect(coverageBudget(320)).toBe(0.26);
    expect(coverageBudget(375)).toBe(0.26);
    expect(coverageBudget(376)).toBe(0.25);
    expect(coverageBudget(390)).toBe(0.25);
    expect(coverageBudget(500)).toBe(0.25);
    expect(coverageBudget(breakpoints.desktop)).toBe(0.15);
    expect(coverageBudget(1280)).toBe(0.15);
  });

  it('reports a measurement against the budget', () => {
    // On a 390 px phone's screen (the 100 px square is the map's share of it).
    expect(measureCoverage(viewport, [rect(0, 0, 50, 50)], 390)).toEqual({
      fraction: 0.25,
      budget: 0.25,
      withinBudget: true,
    });
    expect(measureCoverage(viewport, [rect(0, 0, 51, 50)], 390).withinBudget).toBe(false);
    // A desktop map is narrower than the screen it is on: the screen's budget applies.
    expect(measureCoverage(rect(232, 0, 648, 860), [], 1280).budget).toBe(0.15);
    expect(formatCoverage(0.1834)).toBe('18.3%');
  });

  it('leaves room in the phone budget for the spec at rest (390 wide)', () => {
    // The rest layout the spec itself draws, on the smallest map it allows (390x600).
    const map = rect(0, 0, 390, 600);
    const { inset, pill, stack, sheet, footer } = mapChrome;
    const overlays = [
      rect(inset, inset, pill.maxWidth, pill.height),
      rect(390 - inset - stack.button, inset, stack.button, stack.button * 2 + stack.gap),
      rect(0, 600 - sheet.detents.peek, 390, sheet.detents.peek),
      rect(inset, 600 - sheet.detents.peek - footer.height, 390 - inset * 2, footer.height),
    ];
    expect(coveredFraction(map, overlays)).toBeLessThan(mapChrome.budget.phone);
  });
});

describe('mapChrome spec', () => {
  it('keeps every target at the 48px minimum', () => {
    expect(mapChrome.pill.height).toBeGreaterThanOrEqual(sizes.minTapTarget);
    expect(mapChrome.stack.button).toBeGreaterThanOrEqual(sizes.minTapTarget);
    expect(mapChrome.sheet.handleZone).toBeGreaterThanOrEqual(sizes.minTapTarget);
    expect(mapChrome.sheet.detents.peek).toBeGreaterThanOrEqual(mapChrome.sheet.handleZone);
  });

  it('orders the detents', () => {
    const { half, full } = mapChrome.sheet.detents;
    expect(half).toBeGreaterThan(0);
    expect(full).toBeGreaterThan(half);
    expect(full).toBeLessThan(1);
  });

  it('is in the generated CSS, with the fade instant under reduced motion', () => {
    expect(mapChromeVariables()['--map-chrome-pill-max-width']).toBe('300px');
    expect(mapChromeVariables()['--map-chrome-fade']).toBe('150ms');
    const css = rootVariablesCss();
    expect(css).toContain('--map-chrome-sheet-peek: 56px;');
    // A phone on its side takes the short peek, and the side sheet's full, from the same constants.
    expect(css).toContain(
      `@media ${SHORT_MEDIA} { :root { --map-chrome-sheet-peek: 48px; --map-chrome-sheet-half: 75%; --map-chrome-sheet-full: 100%; } }`,
    );
    expect(mapChromeVariables()['--map-chrome-sheet-side-width']).toBe('360px');
    expect(css).toMatch(/prefers-reduced-motion[^}]*--map-chrome-fade: 0ms/);
  });

  it('draws stand labels as 13px semibold text on a 3px halo, 6px from a 28px marker', () => {
    const { marker, gap, text, maxHeight } = mapChrome.labels;
    expect(text.size).toBe(fontSize.mapLabelMin);
    expect(text.size).toBeGreaterThanOrEqual(13);
    expect(text.weight).toBe(fontWeight.semiBold);
    // Redesign spec 2: a 3 px halo, the one value the app's text shadow uses too.
    expect(text.halo).toBe(3);
    expect(text.halo).toBe(sizes.mapHaloWidth);
    expect([marker, gap]).toEqual([mapChrome.markers.stand.size, 6]);
    expect(marker).toBe(28);
    expect(marker).toBeLessThan(sizes.minTapTarget);
    expect(text.size + 2 * text.halo).toBeLessThanOrEqual(maxHeight);
    // No theme colour of its own: the map style's picture draws it (`stylePictures`, below).
    expect(mapChrome.labels.text).not.toHaveProperty('color');
  });
});

describe("a legend's head (its name and the safety note)", () => {
  const { head } = mapChrome.legend;

  it('is the HUD, the theme plate at HUD_ALPHA, so the app and the web draw one surface', () => {
    expect(head.surface).toBe('hud');
    for (const theme of [themes.dark, themes.light])
      expect(over(theme.effects[head.surface], '#000000')).toBe(
        blendOver(theme.colors.plate, '#000000', HUD_ALPHA),
      );
    expect(mapChromeVariables()['--map-chrome-legend-head-pad']).toBe(`${head.pad}px`);
  });

  it.each(['dark', 'light'] as const)(
    'reads at 4.5:1 or better over every basemap, light and dark, in the %s theme',
    (name) => {
      const theme = themes[name];
      for (const ground of [...TOPO_GROUNDS, ...DARK_GROUNDS])
        expect(
          contrastRatio(theme.colors[head.ink], over(theme.effects[head.surface], ground)),
        ).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    },
  );
});

describe("the footer's scale backing (UI Director's review, 2026-12-10)", () => {
  const { backing } = mapChrome.scale;
  const alpha = (rgba: string) => parseInt(rgba.slice(7, 9), 16) / 255;

  it('pads the bar and its length 4 px on a small radius, the credit 8 px clear of it', () => {
    expect(backing.pad).toBe(4);
    expect(backing.radius).toBe(radii.sm);
    expect(mapChrome.footer.gap).toBeGreaterThanOrEqual(8);
  });

  it.each(BASEMAP_STYLE_IDS)(
    "is translucent on %s: the style picture's halo at MAP_BACKING_ALPHA",
    (style) => {
      expect(MAP_BACKING_ALPHA).toBeLessThan(HUD_ALPHA);
      const picture = stylePictures[style];
      expect(picture.backing).toMatch(HEX_ALPHA);
      expect(picture.backing.slice(0, 7)).toBe(picture.halo);
      expect(alpha(picture.backing)).toBeCloseTo(MAP_BACKING_ALPHA, 2);
    },
  );

  // UI Director's review of #367 (2026-12-11): the web drew the daylight theme's light plate
  // and white halo on Night Scout and Red light. The footer follows the style, not the theme.
  it.each(BASEMAP_STYLE_IDS)(
    'draws a backing and halo of its own lightness on %s, its words 4.5:1 over every ground',
    (style) => {
      const picture = stylePictures[style];
      expect(footerMatchesStyle(picture, style)).toBe(true);
      expect(footerContrast(picture, style)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      expect(contrastRatio(picture.text, picture.halo)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    },
  );

  it("keeps the theme's own map picture where no style is given (the app off a map)", () => {
    for (const name of THEME_NAMES) {
      const picture = mapPictures[name];
      expect(picture.backing.slice(0, 7)).toBe(picture.halo);
      expect(alpha(picture.backing)).toBeCloseTo(MAP_BACKING_ALPHA, 2);
    }
  });

  // UI Director's review, 2026-12-11: stand names in Red light by day kept daylight's white
  // halo. Every word drawn on a map (stand, zone and property names, legend stops) is the
  // style's text on its halo, so it reads wherever the halo is.
  it.each(BASEMAP_STYLE_IDS)('draws the names on %s at 7:1 or better on their halo', (style) => {
    const picture = stylePictures[style];
    expect(contrastRatio(picture.text, picture.halo)).toBeGreaterThanOrEqual(
      style === 'redLight' ? MIN_TEXT_CONTRAST : 7,
    );
  });

  it.each(BASEMAP_STYLE_IDS)("draws a closed stand's quieter name on %s at 4.5:1", (style) => {
    const { quiet, halo } = stylePictures[style];
    expect(contrastRatio(quiet, halo)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
  });
});

describe('the property line', () => {
  const line = mapPictures.dark.line;
  const { width, casing } = mapChrome.lines.property;

  it('is heavy, over a casing at least 1.5 px wider each side', () => {
    expect(width).toBeGreaterThanOrEqual(4);
    expect(casing).toBeGreaterThanOrEqual(width + 2 * 1.5);
  });

  it('reads on its casing, and the casing on the paper and the aerial alike', () => {
    expect(contrastRatio(line.stroke, line.casing)).toBeGreaterThanOrEqual(7);
    for (const ground of [...TOPO_GROUNDS, ...DARK_GROUNDS])
      expect(
        Math.max(contrastRatio(line.casing, ground), contrastRatio(line.stroke, ground)),
      ).toBeGreaterThanOrEqual(3);
  });

  it('is its own bright colour: never white like a road, nor any other mark', () => {
    for (const other of [
      '#FFFFFF',
      boundary.stroke,
      zoneOutline.color,
      sharedMark.color,
      colors.accent,
      colors.alert,
      colors.help,
      colors.wind,
      ...Object.values(publicLand.colors),
    ])
      expect(line.stroke.toUpperCase()).not.toBe(other.toUpperCase());
    // Bright: far from white yet as light as a highlight.
    expect(contrastRatio(line.stroke, '#000000')).toBeGreaterThanOrEqual(15);
    expect(mapPictures.light.line).toEqual(line);
  });
});

describe('a club zone outline', () => {
  it('is one 2 px dashed line over a wider light halo, with a 10 to 15% wash', () => {
    expect(zoneOutline.width).toBe(2);
    expect(zoneOutline.dash).toBeGreaterThan(zoneOutline.width);
    expect(zoneOutline.gap).toBeGreaterThan(0);
    expect(zoneOutline.halo.width).toBeGreaterThan(zoneOutline.width);
    expect(zoneOutline.fillOpacity).toBeGreaterThanOrEqual(0.1);
    expect(zoneOutline.fillOpacity).toBeLessThanOrEqual(0.15);
  });

  it('reads against its halo, and on Topo paper where the halo vanishes', () => {
    expect(contrastRatio(zoneOutline.color, zoneOutline.halo.color)).toBeGreaterThanOrEqual(3);
    for (const ground of TOPO_GROUNDS)
      expect(contrastRatio(zoneOutline.color, ground)).toBeGreaterThanOrEqual(3);
  });

  it('is not the property line', () => {
    expect(zoneOutline.color).not.toBe(mapPictures.dark.line.stroke);
    expect(zoneOutline.color).not.toBe(boundary.stroke);
  });

  it('lays its dashes over the zooms a club is framed and named at', () => {
    const { min, max } = zoneOutline.dashZooms;
    expect(Number.isInteger(min) && Number.isInteger(max)).toBe(true);
    // A club's whole ground is framed at zoom 13.5 to 14.5, and names show from labels.minZoom.
    expect(min).toBeLessThan(mapChrome.labels.minZoom);
    expect(max).toBeGreaterThan(14.5);
  });
});

describe('chromePinned', () => {
  const overdueAt = Date.UTC(2026, 10, 28, 23, 8);
  const minutes = (n: number) => n * 60 * 1000;

  it('pins during an alert and while the mesh is quiet', () => {
    expect(chromePinned({ now: 0, alertActive: true })).toBe(true);
    expect(chromePinned({ now: 0, meshQuiet: true })).toBe(true);
    expect(chromePinned({ now: 0 })).toBe(false);
  });

  it('pins from 30 minutes before the overdue time until it passes', () => {
    expect(chromePinned({ now: overdueAt - minutes(31), overdueAt })).toBe(false);
    expect(chromePinned({ now: overdueAt - minutes(30), overdueAt })).toBe(true);
    expect(chromePinned({ now: overdueAt, overdueAt })).toBe(true);
    expect(chromePinned({ now: overdueAt + 1, overdueAt })).toBe(false);
    expect(chromePinned({ now: overdueAt, overdueAt: undefined })).toBe(false);
  });
});

describe('visibleLabels', () => {
  const marker = (x: number, y: number) => rect(x - 24, y - 24, 48, 48);
  const label = (x: number, y: number) => rect(x + 25, y - 14, 120, 28);
  const at = (id: string, x: number, y: number) => ({
    id,
    marker: marker(x, y),
    label: label(x, y),
  });
  const deep = mapChrome.labels.minZoom;

  it('shows no labels below the zoom threshold, except the selected one', () => {
    const stands = [at('a', 100, 100), at('b', 400, 400)];
    expect([...visibleLabels(stands, deep - 1)]).toEqual([]);
    expect([...visibleLabels(stands, deep - 1, 'b')]).toEqual(['b']);
    expect([...visibleLabels(stands, deep)].sort()).toEqual(['a', 'b']);
  });

  it('drops a label that would overlap another label or marker, keeping the selected one', () => {
    // b sits just right of a: a's label would cover b's marker.
    const stands = [at('a', 100, 100), at('b', 200, 100), at('c', 100, 300)];
    expect([...visibleLabels(stands, deep)].sort()).toEqual(['b', 'c']);
    expect([...visibleLabels(stands, deep, 'a')].sort()).toEqual(['a', 'c']);
  });

  it('knows touching rects do not overlap', () => {
    expect(rectsOverlap(rect(0, 0, 10, 10), rect(10, 0, 10, 10))).toBe(false);
    expect(rectsOverlap(rect(0, 0, 10, 10), rect(9, 9, 10, 10))).toBe(true);
  });
});

describe('plateSide', () => {
  it('is right unless that crosses the edge and the left fits; then the side with more room', () => {
    expect(plateSide(100, 25, 120, 1000)).toBe('right');
    expect(plateSide(900, 25, 120, 1000)).toBe('left');
    // Exactly at the edge room still fits on the right.
    expect(plateSide(1000 - PLATE_EDGE_ROOM - 145, 25, 120, 1000)).toBe('right');
    // Too wide for either side of a narrow map.
    expect(plateSide(60, 25, 300, 200)).toBe('right');
    expect(plateSide(150, 25, 300, 200)).toBe('left');
  });
});

describe('stand label layout', () => {
  const { marker, maxWidth, text } = mapChrome.labels;

  it('cuts a long name with an ellipsis within the 140 px cap, and keeps a short one', () => {
    expect(fitText('Creek', 100, 15, 86)).toBe('Creek');
    const long = standLabelLayout('East Ridge Box Blind by the Creek Bottom', 100, 1000);
    expect(long.text).toMatch(/…$/);
    expect(long.width).toBeLessThanOrEqual(maxWidth);
    expect(LABEL_HEIGHT).toBeLessThanOrEqual(mapChrome.labels.maxHeight);
    expect(LABEL_HEIGHT).toBeGreaterThanOrEqual(text.size + 2 * text.halo);
  });

  it('sits 10 px from the 28 px marker, on the right unless that crosses the edge', () => {
    // Clear of the pin and a zone's edge beside it (UI review 2026-12-09); hunters keep 6.
    expect(mapChrome.labels.standGap).toBe(10);
    expect(LABEL_FROM_CENTRE).toBe(marker / 2 + mapChrome.labels.standGap);
    const right = standLabelLayout('Creek', 100, 1000);
    expect([right.side, right.offset]).toEqual(['right', LABEL_FROM_CENTRE]);
    const left = standLabelLayout('Creek', 990, 1000);
    expect(left.side).toBe('left');
    expect(left.offset + left.width).toBe(-LABEL_FROM_CENTRE);
  });

  it('moves the name off a hunter beside the stand: the other side, else under, else over it', () => {
    const name = 'Big Oak Ladder';
    const sideOf = (avoid: Rect[], x = 300) => standLabelLayout(name, x, 1000, 200, [], 1, avoid);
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
    const c = standLabelCandidate({ id: 's', name: 'Creek' }, 100, 200, 1000);
    expect(c.marker).toEqual(rect(76, 176, 48, 48));
    expect(c.label.x).toBe(100 + LABEL_FROM_CENTRE);
    expect(c.label.y + c.label.height / 2).toBe(200);
  });
});

describe('zone labels give way to stands', () => {
  const { gap, zone } = mapChrome.labels;
  const deep = mapChrome.labels.minZoom;
  /** A stand's 48 px tap target centred on (x, y). */
  const stand = (x: number, y: number) => rect(x - 24, y - 24, 48, 48);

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
    expect(placeMapLabels([oak], [north, far], 1000, deep - 0.5).zones.size).toBe(0);
    const { stands, zones } = placeMapLabels([oak], [north, far], 1000, deep);
    expect(stands.get('oak')).toEqual(standLabelLayout(oak.name, oak.x, 1000));
    expect(zones.get('far')).toEqual(zoneLabelBox(far.name, far.x, far.y));
    const { marker, label } = standLabelCandidate(oak, oak.x, oak.y, 1000);
    const n40 = zones.get('n40')!;
    expect(n40.text).toBe('North 40');
    expect(rectsOverlap(n40.rect, marker) || rectsOverlap(n40.rect, label)).toBe(false);
    expect(n40.rect.y).not.toBe(zoneLabelBox(north.name, north.x, north.y).rect.y);
  });
});

describe("hunters' names (placeHunterLabels, placeMapLabels)", () => {
  const deep = mapChrome.labels.minZoom;
  const dale = { id: 'dale', name: 'Dale', detail: '1 min ago', x: 200, y: 100 };
  const { size } = mapChrome.markers.hunter;
  /** A hunter's circle as drawn. */
  const circle = (h: { x: number; y: number }): Rect => ({
    x: h.x - size / 2,
    y: h.y - size / 2,
    width: size,
    height: size,
  });
  const drawn = (h: { id: string; x: number; y: number }) => ({ id: h.id, rect: circle(h) });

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
    const alone = placeMapLabels([creekBottom], [north], 1000, deep);
    expect(alone.stands.has('cb')).toBe(true);
    const placed = placeMapLabels([creekBottom], [north], 1000, deep, null, [], [dale]);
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

describe('names at large text (200%: the app follows the system text size)', () => {
  const deep = mapChrome.labels.minZoom;
  const { maxWidth, text } = mapChrome.labels;
  const room = maxWidth - 2 * text.halo;
  const LONG = 'East Ridge Box Blind by the Creek Bottom';

  it('is one line at 100%, and wraps word by word within the 140 px at 200%', () => {
    for (const name of ['Creek', 'Big Oak Ladder', LONG]) {
      expect(mapLabelText(name).lines).toBe(1);
      expect(mapLabelText(name).height).toBe(LABEL_HEIGHT);
    }
    expect(mapLabelText('Creek', 0, 2).lines).toBe(1);
    // "Big Oak Ladder" is about 204 px at 26 px: "Big Oak" over "Ladder".
    expect(mapLabelText('Big Oak Ladder', 0, 2).lines).toBe(2);
    const long = mapLabelText(LONG, 0, 2);
    expect(long.lines).toBeGreaterThanOrEqual(2);
    expect(long.width).toBeLessThanOrEqual(maxWidth);
    expect(long.height).toBe(labelBlockHeight(long.lines, 2));
    expect(labelBlockHeight(2, 2)).toBeGreaterThan(2 * LABEL_HEIGHT);
  });

  it('breaks a word wider than a whole line, and counts the words after it', () => {
    expect(wrappedLines('', room)).toBe(1);
    expect(wrappedLines('Ridge', room, 2)).toBe(1);
    // One unbroken word about 2.5 lines wide at 200%, then a short one on its last line.
    const word = 'W'.repeat(Math.ceil((2.5 * room) / (text.size * 2 * 0.56)));
    expect(wrappedLines(word, room, 2)).toBe(3);
    expect(wrappedLines(`${word} 4`, room, 2)).toBe(3);
    expect(wrappedLines(`4 ${word}`, room, 2)).toBe(4);
  });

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

describe('names give way to the sheet (sheetCovers)', () => {
  const deep = mapChrome.labels.minZoom;
  const { side } = mapChrome.sheet;
  // An iPhone 15 on its side, the app's Map tab: 851 by 345, the side sheet at its peek.
  const map = { width: 851, height: 345 };
  const peek = sheetPeek('app', true);
  const covered = sheetCovers(sheetLayout(map, 'peek', 'app', true), map);
  const footerRow = FOOTER_ROW;

  it("is the sheet and the footer line's row, as openMapInsets keeps them clear", () => {
    expect(covered).toEqual([
      { x: 0, y: map.height - peek, width: side.width, height: peek },
      {
        x: side.width,
        y: map.height - footerRow,
        width: map.width - side.width,
        height: footerRow,
      },
    ]);
    // Upright, over a bottom sheet: the sheet and the footer line's row above it.
    const upright = { width: 390, height: 701 };
    const bottom = sheetCovers(sheetLayout(upright, 'peek', 'app'), upright, { x: 0, y: 47 });
    expect(bottom).toEqual([
      { x: 0, y: 47 + 701 - sheetPeek('app'), width: 390, height: sheetPeek('app') },
      { x: 0, y: 47 + 701 - sheetPeek('app') - footerRow, width: 390, height: footerRow },
    ]);
  });

  it("hides a stand's name that would sit on the sheet, the selected one too", () => {
    // Creek Stand under the sheet's edge: its name, either side, is on the sheet.
    const creek = { id: 'creek', name: 'Creek Stand', x: side.width - 30, y: map.height - 40 };
    expect(placeMapLabels([creek], [], map.width, deep).stands.has('creek')).toBe(true);
    expect(placeMapLabels([creek], [], map.width, deep, null, covered).stands.size).toBe(0);
    expect(placeMapLabels([creek], [], map.width, deep, 'creek', covered).stands.size).toBe(0);
    // Its target still joins a picker with a stand close to it.
    const near = { ...creek, id: 'near', x: creek.x + 10 };
    expect(placeMapLabels([creek, near], [], map.width, deep, null, covered).groups.size).toBe(2);
    // Above the peek the map is open beside nothing: the name shows there.
    const above = { ...creek, id: 'above', y: 100 };
    expect(placeMapLabels([above], [], map.width, deep, null, covered).stands.has('above')).toBe(
      true,
    );
  });

  it('puts a name on the side clear of the sheet', () => {
    // Just right of the sheet, where the right would run off a narrow map: right, clear of it.
    const narrow = { width: side.width + 120, height: 345 };
    const besideSheet = sheetCovers(sheetLayout(narrow, 'full', 'app', true), narrow);
    const east = { id: 'east', name: 'Big Oak Ladder', x: side.width + 40, y: 200 };
    expect(standLabelLayout(east.name, east.x, narrow.width).side).toBe('left');
    expect(standLabelLayout(east.name, east.x, narrow.width, east.y, besideSheet).side).toBe(
      'right',
    );
    const label = standLabelCandidate(east, east.x, east.y, narrow.width, besideSheet).label;
    expect(besideSheet.some((r) => rectsOverlap(r, label))).toBe(false);
  });

  it("moves a zone's name up off the footer line's row, or hides it on the sheet", () => {
    const low = { id: 'low', name: 'Bottom Field', x: 600, y: map.height - footerRow - 30 };
    // Its name in the middle of the peek: no move within one tap target clears it.
    const under = { id: 'under', name: 'North 40', x: 150, y: map.height - peek / 2 - 20 };
    const { zones } = placeMapLabels([], [low, under], map.width, deep, null, covered);
    expect(zones.has('under')).toBe(false);
    expect(covered.some((r) => rectsOverlap(r, zones.get('low')!.rect))).toBe(false);
  });

  it("keeps a hunter's plate only while the hunter's marker is clear of the sheet", () => {
    expect(plateClear(side.width + 30, 200, covered)).toBe(true);
    expect(plateClear(side.width - 30, map.height - 40, covered)).toBe(false);
    expect(plateClear(600, map.height - 10, covered)).toBe(false);
    expect(plateClear(600, map.height - 10, [])).toBe(true);
  });
});

describe('stands close together share a picker', () => {
  const hit = sizes.minTapTarget;
  const at = (id: string, x: number, y: number) => ({ id, name: id, x, y });

  it('gives each stand a 48 px target centred on its marker', () => {
    expect(standTarget(100, 50)).toEqual(rect(100 - hit / 2, 50 - hit / 2, hit, hit));
    expect(standLabelCandidate(at('a', 100, 50), 100, 50, 1000).marker).toEqual(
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
      expect(placeMapLabels(stands, [], 852, zoom).groups.get('oak')).toEqual(['oak', 'blind']);
    }
  });
});

describe('the sheet', () => {
  const heights = sheetDetentHeights(700);

  it('has a fixed peek and half and full of the map', () => {
    expect(heights).toEqual({ peek: mapChrome.sheet.detents.peek, half: 350, full: 616 });
    expect(sheetDetentHeights(50).half).toBe(mapChrome.sheet.detents.peek);
  });

  it("has one peek per surface: the app's is the grabber band over its one 48 px row (88)", () => {
    const { peekBySurface, handleZone, grabber, actionRow, editorToolRow, detents } =
      mapChrome.sheet;
    expect(detents.peek).toBe(sheetPeek('web'));
    expect(sheetPeek('web')).toBe(peekBySurface.web.tall);
    // Redesign spec 6.8: grabber 6 from the top, 10 to the row, the 48 row, 20 under it.
    expect(sheetPeek('app')).toBe(88);
    expect(grabber.top + sizes.grabberHeight + grabber.gap + actionRow).toBeLessThan(88);
    expect(actionRow).toBe(sizes.minTapTarget);
    // The club map editor keeps its grabber zone over its tool row.
    expect(sheetPeek('editor')).toBe(handleZone + editorToolRow);
    // The web's editors: the draw bar's count line over its tools, the touch Show more beside them.
    const { drawBar, drawTool } = mapChrome;
    expect(sheetPeek('webEditor')).toBe(drawBar.pad + drawBar.count + drawTool.height);
    // The count's one label line, at the row's foot, clears the grabber.
    expect(drawBar.pad + drawBar.count - textScale.label.lineHeight).toBeGreaterThan(
      grabber.top + sizes.grabberHeight,
    );
    // Show more is in the peek, every target 48 px or more.
    expect(drawBar.pad + uiControl.controlIconSm.touch).toBeLessThanOrEqual(sheetPeek('webEditor'));
    expect(drawTool.height).toBeGreaterThanOrEqual(sizes.minTapTarget);
    expect(sheetDetentHeights(700, 'app')).toEqual({
      peek: sheetPeek('app'),
      half: 350,
      full: 616,
    });
  });

  it('on a short window: the web takes a shorter peek, the app the same one row', () => {
    const { handleZone, side } = mapChrome.sheet;
    // The web: just the grabber zone with its one line.
    expect(sheetPeek('web', true)).toBe(handleZone);
    expect(sheetPeek('web', true)).toBeLessThan(sheetPeek('web'));
    // The app: the same 88 px peek, its row in the 360 px side sheet.
    expect(sheetPeek('app', true)).toBe(sheetPeek('app'));
    expect(sheetPeek('editor', true)).toBe(sheetPeek('editor'));
    // Still under a tenth of an iPhone 15 on its side's map (851 by 345 above a 48 px tab bar).
    expect((side.width * sheetPeek('app', true)) / (851 * 345)).toBeLessThan(0.15);
    expect(sheetPeek('webEditor', true)).toBe(sheetPeek('webEditor'));
    for (const surface of ['web', 'app', 'editor', 'webEditor'] as const) {
      expect(sheetPeek(surface, true)).toBeGreaterThanOrEqual(sizes.minTapTarget);
      // Half is three quarters of the map, full the whole of it, beside the open map.
      expect(sheetDetentHeights(289, surface, true)).toEqual({
        peek: sheetPeek(surface, true),
        half: 217,
        full: 289,
      });
    }
  });
});

describe('a peek measured taller (UAT 2026-12-11: checked in, the status on two lines)', () => {
  const grown = sheetPeek('app') + 36;

  it('takes the measured peek, never cut, and never less than the spec', () => {
    const heights = sheetDetentHeights(700, 'app', false, grown);
    expect(heights.peek).toBe(grown);
    expect(heights.half).toBe(350);
    expect(sheetDetentHeights(700, 'app', false, 40).peek).toBe(sheetPeek('app'));
    // Above a short map's half the peek still wins.
    expect(sheetDetentHeights(150, 'app', false, grown).half).toBe(grown);
  });

  it('lifts the footer line and the open map by the measured peek (sheetLayout, openMapInsets)', () => {
    const map = { width: 390, height: 701 };
    const heights = sheetDetentHeights(map.height, 'app', false, grown);
    const layout = sheetLayout(map, 'peek', 'app', false, heights.peek);
    expect(layout.footer.lift).toBe(grown);
    expect(layout.rect.y).toBe(map.height - grown);
    const room = openMapInsets(layout, { top: 0, pad: 0 });
    expect(room.bottom).toBe(grown + FOOTER_ROW);
    // The footer line's row sits wholly above the sheet's top edge.
    const [, row] = sheetCovers(layout, map);
    expect(row!.y + row!.height).toBe(layout.rect.y);
  });
});

describe('the footer line beside a side sheet (footerLineWidth)', () => {
  it("runs inside the inset, less the side sheet's column (UAT 2026-12-11, landscape)", () => {
    expect(footerLineWidth(390)).toBe(390 - 2 * mapChrome.inset);
    for (const [width, height] of [
      [667, 375],
      [852, 393],
      [734, 343],
    ] as const) {
      const { footer } = sheetLayout({ width, height }, 'peek', 'web', true);
      expect(footer.shift).toBe(mapChrome.sheet.side.width);
      expect(footerLineWidth(width, footer.shift)).toBe(
        width - mapChrome.sheet.side.width - 2 * mapChrome.inset,
      );
      // Inside the map from where the line starts beside the sheet.
      expect(mapChrome.inset + footer.shift + footerLineWidth(width, footer.shift)).toBe(
        width - mapChrome.inset,
      );
    }
    expect(footerLineWidth(100, 360)).toBe(0);
  });
});

describe('the open map (openMapInsets)', () => {
  const top = mapChrome.inset + mapChrome.pill.height;
  const row = FOOTER_ROW;

  it("over a bottom sheet keeps the footer line's row clear above it, and pad from the rest", () => {
    const peek = sheetLayout({ width: 390, height: 724 }, 'peek');
    expect(openMapInsets(peek, { top, pad: 36 })).toEqual({
      top: top + 36,
      right: 36,
      bottom: peek.rect.height + row,
      left: 36,
    });
  });

  it('beside a desktop panel (no sheet) keeps only the footer line clear, and pad', () => {
    expect(openMapInsets(null, { top: 0, pad: 48 })).toEqual({
      top: 48,
      right: 48,
      bottom: 48,
      left: 48,
    });
    expect(openMapInsets(null, { top: 0, pad: 12 }).bottom).toBe(row);
  });

  it("keeps an editor's corner handles off the footer line at every layout (UAT 2026-12-10, SE)", () => {
    const se = PHONE_VIEWPORTS.sePortrait;
    const pad = EDIT_PADDING;
    const layouts = [
      null,
      ...(['peek', 'half'] as const).map((d) => sheetLayout(se, d, 'webEditor')),
      ...(['peek', 'half'] as const).map((d) => sheetLayout(se, d, 'editor')),
      sheetLayout({ width: 734, height: 239 }, 'peek', 'webEditor', true),
    ];
    for (const layout of layouts) {
      const lift = layout?.footer.lift ?? 0;
      const bottom = openMapInsets(layout, { top, pad, handles: true }).bottom;
      // The fitted bottom keeps the footer's whole height (scale bar, backing, credit) and pad.
      expect(bottom).toBeGreaterThanOrEqual(lift + row + pad);
      expect(bottom - lift).toBeGreaterThanOrEqual(mapChrome.footer.height);
      // A bottom corner's 48 px target ends above the footer line's row.
      expect(bottom - sizes.minTapTarget / 2).toBeGreaterThanOrEqual(lift + row);
    }
    // Pad above the footer row as below the pill: the fit centres on the cross (pad 0).
    const peek = sheetLayout(se, 'peek', 'webEditor');
    const fit = openMapInsets(peek, { top, pad, handles: true });
    const cross = openMapInsets(peek, { top, pad: 0 });
    expect(fit.bottom - cross.bottom).toBe(fit.top - cross.top);
  });

  it('keeps sheetGap beside a side sheet, pad elsewhere', () => {
    const layout = sheetLayout({ width: 734, height: 239 }, 'peek', 'web', true);
    expect(openMapInsets(layout, { top, pad: 48, sheetGap: 12 }).left).toBe(
      mapChrome.sheet.side.width + 12,
    );
  });
});

describe('the sheet on a short window: a side sheet', () => {
  const { side } = mapChrome.sheet;
  // iPhone 15 on its side in Safari with its bars showing: My club's map under the web's bars.
  const map = { width: 734, height: 239 };

  it('runs the width of the map, or on a short window takes the side width', () => {
    expect(sheetWidth(390)).toBe(390);
    expect(sheetWidth(734, true)).toBe(side.width);
    // Never wider than the map.
    expect(sheetWidth(300, true)).toBe(300);
  });

  it('below a short window: along the bottom, lifting the footer line, covering the map at full', () => {
    const peek = sheetLayout({ width: 390, height: 724 }, 'peek');
    const tall = sheetPeek('web');
    expect(peek).toEqual({
      rect: { x: 0, y: 724 - tall, width: 390, height: tall },
      side: false,
      covers: false,
      // The footer line rides it, and the map keeps that line's row clear above it.
      room: { left: 0, bottom: 0 },
      footer: { lift: tall, shift: 0 },
      pillShift: 0,
    });
    expect(sheetLayout({ width: 390, height: 724 }, 'full').covers).toBe(true);
  });

  it('at its peek: bottom left, the footer line beside it, under a tenth of the map', () => {
    const peek = sheetLayout(map, 'peek', 'web', true);
    expect(peek.rect).toEqual({ x: 0, y: 239 - 48, width: side.width, height: 48 });
    expect(peek).toMatchObject({ side: true, covers: false, pillShift: 0 });
    // The map keeps the sheet's column clear: the open map is beside it, the map's whole height.
    expect(peek.room).toEqual({ left: side.width, bottom: 0 });
    expect(peek.footer).toEqual({ lift: 0, shift: side.width });
    expect(coveredFraction({ x: 0, y: 0, ...map }, [peek.rect])).toBeLessThan(0.1);
    // The full-width peek it replaces took a fifth.
    expect(48 / map.height).toBeGreaterThan(0.2);
    // The app's peek (the status beside Ask for a Hand and Check In) too.
    const app = sheetLayout({ width: 734, height: 314 }, 'peek', 'app', true);
    expect(app.rect.width).toBe(side.width);
    expect(app.rect.height).toBe(sheetPeek('app', true));
  });

  it('taller than its peek, the map keeps the same room (it never refits) and the pill moves once it reaches it', () => {
    const half = sheetLayout(map, 'half', 'web', true);
    // Three quarters of the map at half (half of 239 px showed two rows), the whole map at full.
    expect(half.rect.height).toBe(Math.round(239 * side.half));
    expect(side.half).toBe(0.75);
    expect(half.room).toEqual(sheetLayout(map, 'peek', 'web', true).room);
    // It reaches the pill's row, so the pill moves beside it.
    expect(half.pillShift).toBe(side.width);
    const full = sheetLayout(map, 'full', 'web', true);
    expect(full.rect).toEqual({ x: 0, y: 0, width: side.width, height: map.height });
    expect(full).toMatchObject({ covers: false, pillShift: side.width });
    // While dragged: the pill moves as soon as the sheet's top passes the pill's bottom.
    const pillRoom = 2 * mapChrome.inset + mapChrome.pill.height;
    expect(sheetLayout(map, 'half', 'web', true, map.height - pillRoom).pillShift).toBe(0);
    expect(sheetLayout(map, 'half', 'web', true, map.height - pillRoom + 1).pillShift).toBe(
      side.width,
    );
  });

  it('leaves the open map beside it, the whole height, the pill over its column (openMapInsets)', () => {
    const top = mapChrome.inset + mapChrome.pill.height;
    const pad = 36;
    // The pill fits in the sheet's column, so the open map beside it runs from the top.
    expect(mapChrome.inset + mapChrome.pill.maxWidth).toBeLessThan(side.width);
    expect(openMapInsets(sheetLayout(map, 'peek', 'web', true), { top, pad })).toEqual({
      top: pad,
      right: pad,
      bottom: pad,
      left: side.width + pad,
    });
    // A pill as wide as the map (the app editor's) keeps the top clear at the peek too.
    expect(
      openMapInsets(sheetLayout(map, 'peek', 'web', true), { top, pad, pillWidth: map.width }).top,
    ).toBe(top + pad);
    // Raised, it reaches the pill, which moves beside it: the map keeps clear under the pill.
    for (const detent of ['half', 'full'] as const)
      expect(openMapInsets(sheetLayout(map, detent, 'web', true), { top, pad }).top).toBe(
        top + pad,
      );
    // A 239 px map keeps 167 px open for the property, not the 59 above the peek row.
    const open = openMapInsets(sheetLayout(map, 'peek', 'web', true), { top, pad });
    expect(map.height - open.top - open.bottom).toBe(167);
  });

  it('leaves the cross most of the map beside it', () => {
    for (const phone of [PHONE_VIEWPORTS.iphone15Landscape, PHONE_VIEWPORTS.proMaxLandscape])
      expect(side.width).toBeLessThan(phone.width / 2);
  });
});

describe('a short window', () => {
  it('is a phone on its side: under the desktop width and under the short height', () => {
    expect(isShortWindow(852, 393)).toBe(true);
    expect(isShortWindow(932, 430)).toBe(true);
    for (const phone of [PHONE_VIEWPORTS.iphone15Landscape, PHONE_VIEWPORTS.proMaxLandscape])
      expect(isShortWindow(phone.width, phone.height)).toBe(true);
    for (const phone of [PHONE_VIEWPORTS.sePortrait, PHONE_VIEWPORTS.iphone15Portrait])
      expect(isShortWindow(phone.width, phone.height)).toBe(false);
    expect(isShortWindow(breakpoints.desktop, 400)).toBe(false);
    expect(isShortWindow(800, breakpoints.shortHeight)).toBe(false);
    expect(isShortWindow(SHORT_WINDOW.maxWidth, SHORT_WINDOW.maxHeight)).toBe(true);
  });

  it('is the same rule as SHORT_MEDIA', () => {
    expect(SHORT_MEDIA).toBe(
      `(max-width: ${SHORT_WINDOW.maxWidth}px) and (max-height: ${SHORT_WINDOW.maxHeight}px)`,
    );
    expect(SHORT_MEDIA).toBe('(max-width: 1023px) and (max-height: 479px)');
  });

  it('takes the one tap target tall tab bar, on the app and the web alike', () => {
    expect(MOBILE_TAB_BAR_HEIGHT.short).toBe(sizes.minTapTarget);
    expect(MOBILE_TAB_BAR_HEIGHT.short).toBeLessThan(MOBILE_TAB_BAR_HEIGHT.tall);
  });
});

describe('the sheet, snapping', () => {
  const heights = sheetDetentHeights(700);

  it('snaps a slow release to the nearest detent', () => {
    expect(snapDetent(heights, 'peek', 100, 0)).toBe('peek');
    expect(snapDetent(heights, 'peek', 300, 0.1)).toBe('half');
    expect(snapDetent(heights, 'half', 560, -0.2)).toBe('full');
  });

  it('moves a flick one detent its way, never past the ends', () => {
    const flick = mapChrome.sheet.flickVelocity + 0.1;
    expect(snapDetent(heights, 'peek', 90, -flick)).toBe('half');
    expect(snapDetent(heights, 'half', 340, -flick)).toBe('full');
    expect(snapDetent(heights, 'full', 600, flick)).toBe('half');
    expect(snapDetent(heights, 'peek', 64, flick)).toBe('peek');
    expect(snapDetent(heights, 'full', 616, -flick)).toBe('full');
  });
});

describe('a shape shared in a direct message', () => {
  it('reads against its dark halo and on Topo paper', () => {
    expect(contrastRatio(sharedMark.color, sharedMark.halo.color)).toBeGreaterThanOrEqual(3);
    for (const ground of TOPO_GROUNDS)
      expect(contrastRatio(sharedMark.color, ground)).toBeGreaterThanOrEqual(3);
    expect(sharedMark.halo.width).toBeGreaterThan(sharedMark.width);
  });

  it('is never a club symbol: not the zone violet, the property line, you or an alert', () => {
    for (const club of [
      zoneOutline.color,
      mapPictures.dark.line.stroke,
      colors.accent,
      colors.alert,
      colors.help,
    ])
      expect(sharedMark.color).not.toBe(club);
    // Solid over a dark halo, where a club zone is dashed over a light one.
    expect(sharedMark.halo.color).not.toBe(zoneOutline.halo.color);
    expect(sharedMark.width).not.toBe(zoneOutline.width);
  });
});
