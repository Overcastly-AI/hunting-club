// Stand labels on the Map tab: icons below the label zoom, names from it, a picker where
// targets overlap.
import { stylePictures, UI_FONT_FACES, mapChrome, STAND_PICKER } from '@huntclub/design';
import { fireEvent, screen } from '@testing-library/react-native';
import { num, byId } from '../../test-utils/mapChromeRects';
import { openStandFixture, STANDS } from '../../test-utils/mapFixtures';
import { showMap, region, map, mapScreenHooks } from '../../test-utils/showMap';
import { nodeStyle as flat } from '../../test-utils/styles';
import { sizes } from '../../theme';
import { HALO_STEPS } from '../components/MapLabel';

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

const labelled = () => screen.queryAllByText(/Ridge Stand|Big Oak Ladder/);

describe('stand labels', () => {
  it('are icons only below the zoom threshold, and a tap shows the name', async () => {
    await showMap({ stands: [openStandFixture] });
    expect(labelled()).toHaveLength(0);
    await fireEvent.press(screen.getByRole('button', { name: /^Ridge Stand, ladder stand/ }));
    expect(screen.queryByText(STAND_PICKER.title)).toBeNull();
    expect(screen.getAllByText('Ridge Stand')).toHaveLength(1);
  });

  it('ask which stand where their 48 px targets overlap, a 48 px row each (standGroups)', async () => {
    // A few metres apart: at the map's opening zoom one target covers the other.
    await showMap({ stands: STANDS });
    await fireEvent.press(screen.getByRole('button', { name: /^Ridge Stand, ladder stand/ }));
    expect(screen.queryByTestId('stand-label')).toBeNull();
    expect(screen.getByText(STAND_PICKER.title)).toBeTruthy();
    const rows = screen.getAllByTestId('stand-picker-row');
    expect(rows.map((row) => row.props.accessibilityLabel)).toEqual([
      expect.stringMatching(/^Ridge Stand,/),
      expect.stringMatching(/^Big Oak Ladder,/),
    ]);
    for (const row of rows) expect(flat(row).minHeight).toBeGreaterThanOrEqual(sizes.minTapTarget);
    await fireEvent.press(rows[1]!);
    expect(screen.queryByText(STAND_PICKER.title)).toBeNull();
    expect(screen.getByTestId('stand-label')).toHaveTextContent(/^(Big Oak Ladder)+$/);
  });

  it('show from the label zoom, one line within the 140 px cap, dropping one that would overlap', async () => {
    await showMap({ stands: STANDS });
    await fireEvent(map(), 'regionDidChange', region({ zoom: mapChrome.labels.minZoom + 1 }));
    // The two stands are about 15 px apart at zoom 16: only one name fits.
    expect(labelled()).toHaveLength(1);
    const text = labelled()[0]!;
    // One line as drawn (mapLabelText cuts the words to fit), never clipped at large text.
    expect(text.props.numberOfLines).toBeUndefined();
    expect(flat(byId('stand-label')).maxWidth).toBe(mapChrome.labels.maxWidth);
    expect(screen.queryByText('Available')).toBeNull();
    // Zoomed in with both on screen, each name fits beside its stand.
    await fireEvent(map(), 'regionDidChange', region({ zoom: 19, center: [-77.84985, 40.8] }));
    expect(labelled()).toHaveLength(2);
  });
});

describe('stand labels', () => {
  it('hide just below the label zoom and show at it', async () => {
    await showMap({ stands: [openStandFixture] });
    const at = (zoom: number) =>
      fireEvent(map(), 'regionDidChange', region({ zoom, center: [-77.8501, 40.8] }));
    await at(mapChrome.labels.minZoom - 0.01);
    expect(labelled()).toHaveLength(0);
    expect(screen.queryByTestId('stand-label')).toBeNull();
    await at(mapChrome.labels.minZoom);
    expect(labelled()).toHaveLength(1);
    await at(mapChrome.labels.minZoom - 1);
    expect(labelled()).toHaveLength(0);
  });

  it("draw no box: 13 px semibold text on the map style's 3 px halo, beside a 28 px marker, in a 48 px target", async () => {
    await showMap({ stands: [openStandFixture] });
    await fireEvent(map(), 'regionDidChange', region({ zoom: 16, center: [-77.8501, 40.8] }));
    const { text, marker, halo } = { ...mapChrome.labels, halo: mapChrome.labels.text.halo };
    const name = flat(screen.getByText('Ridge Stand'));
    expect([name.fontSize, name.color]).toEqual([text.size, stylePictures.hybrid.text]);
    expect(name.fontFamily).toBe(UI_FONT_FACES[text.weight]);
    expect(name.fontSize).toBeGreaterThanOrEqual(13);
    // The halo: the name again in the plate colour, filling the 3 px around it (two rings of
    // copies, at half the halo and at the halo), hidden from screen readers.
    const copies = byId('stand-label').queryAll(
      (n) => n.type === 'Text' && flat(n).color === stylePictures.hybrid.halo,
    );
    const radii = copies.map((copy) => Math.hypot(num(flat(copy).left), num(flat(copy).top)));
    expect(copies).toHaveLength(HALO_STEPS.length);
    for (const r of radii) expect(r).toBeLessThanOrEqual(halo + 0.01);
    expect(Math.max(...radii)).toBeCloseTo(halo, 1);
    expect(Math.min(...radii)).toBeCloseTo(halo / 2, 1);
    // No plate behind it.
    expect(flat(byId('stand-label')).backgroundColor).toBeUndefined();
    expect(flat(byId('stand-square')).width).toBe(marker);
    const target = screen.getByRole('button', { name: /^Ridge Stand, ladder stand/ });
    expect(flat(target).minHeight).toBe(sizes.minTapTarget);
  });
});
