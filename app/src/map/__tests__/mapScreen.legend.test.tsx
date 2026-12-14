// Public land (PAD-US) on the Map tab, and its legend chip over the footer line.
import { formatCoverage, uiColorName, uiThemes, mapChrome } from '@huntclub/design';
import {
  buildMapStyle,
  chooseBasemap,
  DEFAULT_LAYER_CHOICES,
  creditWords,
  CREDIT_WORDS,
  mapCredits,
  LEGEND_WORDS,
  NEEDS_SIGNAL_BADGE,
  PUBLIC_LAND_LAYERS,
  switchOverlay,
  OPACITY_STEPS,
  OPACITY_STEP_LABELS,
} from '@huntclub/shared';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { hitHeight } from '../../test-utils/a11yAudit';
import { byId, coverage, coverageTable } from '../../test-utils/mapChromeRects';
import { GROUND } from '../../test-utils/mapFixtures';
import {
  PUBLIC_LAND,
  chip,
  toggle,
  turnOnPublicLand,
  expectLegendOverTheFooter,
} from '../../test-utils/publicLandLegend';
import {
  showMap,
  region,
  map,
  footerCredit,
  openLayers,
  mapScreenHooks,
} from '../../test-utils/showMap';
import { nodeStyle as flat } from '../../test-utils/styles';
import { sizes } from '../../theme';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock('expo-router', () => jest.requireActual('../../test-utils/mapScreenModules').router);
jest.mock('expo-sqlite', () => jest.requireActual('../../test-utils/mapScreenModules').sqlite);
jest.mock('../useMapPacks', () => jest.requireActual('../../test-utils/mapScreenModules').mapPacks);
jest.mock(
  '../useYourLocation',
  () => jest.requireActual('../../test-utils/fakeYourLocation').fakeYourLocationModule,
);
jest.mock(
  '../../weather/useConditions',
  () => jest.requireActual('../../test-utils/mapScreenModules').conditions,
);
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('../../test-utils/mapScreenModules').safeArea,
);
jest.mock(
  'react-native/Libraries/Utilities/useWindowDimensions',
  () => jest.requireActual('../../test-utils/mapScreenModules').windowDimensions,
);
mapScreenHooks();

/** Measured in each state, for the PR's coverage table. */
const measured = coverageTable();

const legend = PUBLIC_LAND.legend!;

describe('public land and its legend', () => {
  it('draws PAD-US under the club, live only at Medium, and credits USGS PAD-US', async () => {
    await showMap({ ground: GROUND });
    await openLayers();
    const row = screen.getByRole('switch', { name: PUBLIC_LAND.label });
    expect(within(row).getByText('USGS PAD-US')).toBeTruthy();
    expect(within(row).getByText(NEEDS_SIGNAL_BADGE.label)).toBeTruthy();
    expect(chip()).toBeNull();
    await fireEvent.press(row);
    const style = map().props.mapStyle as { layers: { id: string }[] };
    expect(style.layers.map((l) => l.id)).toEqual(
      buildMapStyle(switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true), {
        theme: 'dark',
      }).layers.map((l) => l.id),
    );
    expect(style.layers.map((l) => l.id)).toContain(PUBLIC_LAND_LAYERS.fill);
    expect(
      screen.getByTestId('layer:club-line-stroke', { includeHiddenElements: true }),
    ).toBeTruthy();
    // Its opacity starts at Medium (club zones, also on, at Full), and its row offers Legend.
    expect(screen.getAllByRole('tab', { name: 'Medium', selected: true })).toHaveLength(1);
    expect(screen.getByRole('button', { name: LEGEND_WORDS.show }).props.accessibilityHint).toBe(
      LEGEND_WORDS.showHint(PUBLIC_LAND.label),
    );
    // Too long for the phone's footer beside the scale on one line: "©" and an info button that
    // lists every credit, PAD-US among them.
    expect(footerCredit()).toBe('');
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await fireEvent.press(
      screen.getByRole('button', { name: CREDIT_WORDS.button, includeHiddenElements: true }),
    );
    expect(alert).toHaveBeenCalledWith(
      CREDIT_WORDS.title,
      creditWords(
        mapCredits(switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true)),
        'full',
      ).join('\n'),
    );
    expect(alert.mock.calls[0]![1]).toContain('USGS PAD-US');
    alert.mockRestore();
  });
});

describe('public land and its legend', () => {
  // UAT 2026-12-11 (runs 209-215): on Hybrid with public land on, Legend beside the steps
  // squeezed them until "Medium" broke as "Mediu / m". The steps take the row's whole width, each
  // label on one line, and Legend sits on its own line under them, every target 48 px.
  it("lays out public land's steps across the row, Legend under them, no step wrapping", async () => {
    const layers = switchOverlay(
      chooseBasemap(DEFAULT_LAYER_CHOICES, 'hybrid'),
      'publicLand',
      true,
    );
    await showMap({ ground: GROUND, layers });
    await openLayers();
    const steps = screen.getByTestId('layer-opacity-publicLand');
    const legend = screen.getByTestId('layer-legend-publicLand');
    // A column: the steps stretched across it, Legend at its start under them.
    const column = flat(steps.parent!);
    expect(column.flexDirection ?? 'column').toBe('column');
    expect(column.alignItems).toBe('stretch');
    expect(flat(steps).alignSelf).toBe('stretch');
    expect(flat(steps).flex).toBeUndefined();
    expect(flat(legend).alignSelf).toBe('flex-start');
    expect(steps.parent!.children.indexOf(legend)).toBeGreaterThan(
      steps.parent!.children.indexOf(steps),
    );
    // The steps share the row's whole width, nothing beside them, each an equal share (no
    // line cap: text outside the map may still grow and wrap at the largest text sizes, the
    // accessibility rule); every target 48 px, Legend's too.
    const tabs = OPACITY_STEPS.map((step) =>
      within(steps).getByRole('tab', { name: OPACITY_STEP_LABELS[step] }),
    );
    for (const tab of tabs) {
      expect(flat(tab).flex).toBe(1);
      expect(hitHeight(tab)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    }
    const [list] = steps.queryAll(
      (n) => n.props.accessibilityRole === 'tablist' && typeof n.type === 'string',
    );
    expect(flat(list!).alignSelf).toBe('stretch');
    const button = within(legend).getByRole('button', { name: LEGEND_WORDS.show });
    expect(hitHeight(button)).toBeGreaterThanOrEqual(sizes.minTapTarget);
  });
});

describe('public land and its legend', () => {
  it('shows the legend folded to one line: its colours, its name and not a right to hunt', async () => {
    await showMap();
    await turnOnPublicLand();
    const shown = chip()!;
    const line = toggle(false);
    expect(within(line).getByText(PUBLIC_LAND.label)).toBeTruthy();
    expect(within(line).getByText('Not a right to hunt')).toBeTruthy();
    // One line drawn, a 48 px target, its colours a strip of small squares, no stops and no X
    // until opened.
    expect(flat(line).minHeight).toBe(mapChrome.legend.line);
    expect(hitHeight(line)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    const strip = within(line).getAllByTestId('legend-swatch', { includeHiddenElements: true });
    expect(strip.map((s) => flat(s))).toEqual(
      legend.stops.map((stop) => ({
        width: mapChrome.legend.strip,
        height: mapChrome.legend.strip,
        backgroundColor: stop.color,
      })),
    );
    expect(within(shown).queryAllByTestId('legend-stop', { includeHiddenElements: true })).toEqual(
      [],
    );
    expect(
      within(shown).queryByRole('button', { name: LEGEND_WORDS.hide(PUBLIC_LAND.label) }),
    ).toBeNull();
    // 13 px on the HUD (mapChrome.legend.head), not left to a halo, so it reads over every
    // basemap in both themes (UAT 2026-12-05; its contrast is held in packages/design).
    const { head } = mapChrome.legend;
    const ui = uiThemes.dark;
    expect(flat(line)).toMatchObject({
      backgroundColor: ui.colors[head.surface],
      paddingHorizontal: head.pad,
    });
    const note = flat(within(line).getByText('Not a right to hunt'));
    expect(note).toMatchObject({ fontSize: 13, color: ui.colors[uiColorName(head.ink)] });
    expect(note.textShadowRadius).toBeUndefined();
    await expectLegendOverTheFooter();
  });
});

describe('public land and its legend', () => {
  it('opens to every class in words beside its colour, and folds again', async () => {
    await showMap();
    await turnOnPublicLand();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent.press(toggle(false));
    const shown = chip()!;
    expect(toggle(true)).toBeTruthy();
    expect(within(shown).getByText('Not a right to hunt')).toBeTruthy();
    const rows = within(shown).getAllByTestId('legend-stop', { includeHiddenElements: true });
    expect(rows).toHaveLength(legend.stops.length);
    for (const [i, stop] of legend.stops.entries()) {
      // Its words beside its swatch: colour is never the only cue.
      const words = within(rows[i]!).getByText(stop.label);
      const swatch = within(rows[i]!).getByTestId('legend-swatch', { includeHiddenElements: true });
      expect(flat(swatch)).toMatchObject({
        backgroundColor: stop.color,
        width: mapChrome.legend.swatch,
        height: mapChrome.legend.swatch,
      });
      // 13 px, on the map halo.
      expect(flat(words)).toMatchObject({ fontSize: 13, textShadowRadius: sizes.mapHaloWidth });
    }
    // Past its height the stops scroll, so the chip stays small.
    const list = shown.queryAll((n) => flat(n).maxHeight === mapChrome.legend.listHeight);
    expect(list.length).toBeGreaterThan(0);
    // Its X is a full tap target.
    const hide = within(shown).getByRole('button', { name: LEGEND_WORDS.hide(PUBLIC_LAND.label) });
    expect(flat(hide)).toMatchObject({ width: sizes.minTapTarget, height: sizes.minTapTarget });
    await fireEvent.press(toggle(true));
    expect(
      within(chip()!).queryAllByTestId('legend-stop', { includeHiddenElements: true }),
    ).toEqual([]);
  });

  it('opens on the layers asked for (a screenshot shot), its legend folded', async () => {
    await showMap({ layers: switchOverlay(DEFAULT_LAYER_CHOICES, 'publicLand', true) });
    const style = map().props.mapStyle as { layers: { id: string }[] };
    expect(style.layers.map((l) => l.id)).toContain(PUBLIC_LAND_LAYERS.fill);
    expect(toggle(false)).toBeTruthy();
  });
});

describe('public land and its legend', () => {
  it('keeps the map within its budget with the folded chip; open, it is reported', async () => {
    await showMap();
    await turnOnPublicLand();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    const folded = coverage();
    measured['public land on, legend folded'] = formatCoverage(folded.fraction);
    expect(folded.withinBudget).toBe(true);
    await fireEvent.press(toggle(false));
    const open = coverage();
    measured['public land on, legend open (not budgeted)'] = formatCoverage(open.fraction);
    expect(open.fraction).toBeGreaterThan(folded.fraction);
  });

  it('hides the legend with its X; Legend in the row puts it back open and shows the map', async () => {
    await showMap();
    await turnOnPublicLand();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent.press(toggle(false));
    await fireEvent.press(
      screen.getByRole('button', { name: LEGEND_WORDS.hide(PUBLIC_LAND.label) }),
    );
    expect(chip()).toBeNull();
    await openLayers();
    await fireEvent.press(screen.getByRole('button', { name: LEGEND_WORDS.show }));
    expect(chip()).toBeTruthy();
    expect(toggle(true)).toBeTruthy();
    expect(screen.queryByText('Map layers')).toBeNull();
    // Hidden, then the layer turned off and on again: the legend shows again, folded.
    await fireEvent.press(
      screen.getByRole('button', { name: LEGEND_WORDS.hide(PUBLIC_LAND.label) }),
    );
    await openLayers();
    await fireEvent.press(screen.getByRole('switch', { name: PUBLIC_LAND.label }));
    expect(screen.queryByRole('button', { name: LEGEND_WORDS.show })).toBeNull();
    expect(chip()).toBeNull();
    await fireEvent.press(screen.getByRole('switch', { name: PUBLIC_LAND.label }));
    expect(toggle(false)).toBeTruthy();
  });

  it('fades the legend with the footer while the hunter moves the map', async () => {
    await showMap();
    await turnOnPublicLand();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent(map(), 'regionWillChange', region());
    expect(flat(byId('map-chrome-legend')).opacity).toBe(0);
    expect(flat(byId('map-chrome-footer')).opacity).toBe(0);
  });
});
