// The Map tab's floating controls (docs/DESIGN.md "Map chrome"): the top pill and its card,
// the icon stack and the compass.
import { darkTheme, UI_FONT_FACES, UI_MIN_TEXT, uiThemes, mapChrome } from '@huntclub/design';
import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { processColor } from 'react-native';
import { radioCopy } from '../../radio/copy';
import { PAIR_RADIO_ROUTE } from '../../radio/routes';
import { hitHeight } from '../../test-utils/a11yAudit';
import { fakeCamera } from '../../test-utils/fakeMapLibre';
import { num, byId, compassRect, stackRect } from '../../test-utils/mapChromeRects';
import { heard, showMap, region, map, mapScreenHooks } from '../../test-utils/showMap';
import { nodeStyle as flat } from '../../test-utils/styles';
import { sizes } from '../../theme';
import {
  COMPASS_HEIGHT,
  COMPASS_INSET,
  COMPASS_WIDTH,
  COMPASS_WORDS,
} from '../components/MapCompass';
import { CONTROL_LABELS, GROUP_CELL, groupSurface } from '../components/MapControls';
import { PARTY_LINK } from '../components/MapPillCard';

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

describe('the top pill', () => {
  it('shows the mesh dot, the club and one next time, and drops the card on a tap', async () => {
    await showMap();
    const pill = screen.getByRole('button', { name: /^Pine Ridge Hunt Club\./ });
    expect(screen.getByText(/^Sunset (in \d|\d)/)).toBeTruthy();
    expect(flat(screen.getByTestId('mesh-dot')).backgroundColor).toBe(darkTheme.colors.fresh);
    // Sunset shows once: in the pill, not in the sheet too.
    expect(screen.queryAllByText(/sunset/i)).toHaveLength(1);
    await fireEvent.press(pill);
    expect(screen.getByTestId('map-pill-card')).toBeTruthy();
    for (const label of ['Sunrise', 'Sunset', 'Wind from', 'Temp']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByText('NW 6 mph')).toBeTruthy();
    expect(screen.getByText(/Mesh: 3 radios/)).toBeTruthy();
    expect(screen.getByRole('button', { name: PARTY_LINK })).toBeTruthy();
    // No legal shooting hours, no first or last light, anywhere.
    expect(screen.queryByText(/shooting|first light|last light/i)).toBeNull();
    await fireEvent.press(map());
    expect(screen.queryByTestId('map-pill-card')).toBeNull();
  });

  it('shows the overdue time while checked in, and Overdue at in the card', async () => {
    await showMap({ checkedIn: true });
    expect(screen.getByText(/^Overdue at \d/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Pine Ridge Hunt Club\./ }));
    expect(screen.getByLabelText(/^Overdue at \d/)).toBeTruthy();
  });

  it('turns the dot to a gold ring when the mesh goes quiet, with no banner', async () => {
    await showMap({ mesh: heard(15) });
    // A ring, not a dot: quiet reads without colour too (MeshDot).
    const dot = flat(screen.getByTestId('mesh-dot'));
    expect([dot.borderColor, dot.backgroundColor]).toEqual([darkTheme.colors.warning, undefined]);
    expect(screen.queryByText(/where they were last heard/)).toBeNull();
  });

  it('sits on the HUD surface (the card at 92%), its hairline edge and a shadow', async () => {
    await showMap();
    const pill = flat(byId('map-pill'));
    expect([pill.backgroundColor, pill.borderColor, pill.boxShadow]).toEqual([
      uiThemes.dark.colors.hud,
      uiThemes.dark.colors['hud-border'],
      uiThemes.dark.effects['ui-shadow-lg'],
    ]);
    expect(pill.minHeight).toBe(uiThemes.dark.control.pill);
  });
});

describe('the top pill', () => {
  it('keeps the club name to one line, cut with an ellipsis, and speaks it whole', async () => {
    await showMap();
    const name = screen.getByText('Pine Ridge Hunt Club');
    expect([name.props.numberOfLines, name.props.ellipsizeMode]).toEqual([1, 'tail']);
    expect(screen.getByRole('button', { name: /^Pine Ridge Hunt Club\./ })).toBeTruthy();
  });

  it('has no duplicate chips: one pill, and Party only from its card', async () => {
    await showMap();
    expect(screen.queryAllByRole('button', { name: /^Pine Ridge Hunt Club/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: PARTY_LINK })).toBeNull();
  });
});

describe("the pill card's mesh row", () => {
  it('with no radio, offers Pair your radio, which opens pairing', async () => {
    await showMap({ mesh: { radioConnected: false, radioCount: 0, lastHeardAt: null } });
    await fireEvent.press(screen.getByTestId('map-pill'));
    expect(screen.getByText('No radio connected')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: radioCopy.pair.title }));
    expect(router.push).toHaveBeenCalledWith(PAIR_RADIO_ROUTE);
  });

  it('with a radio, has no Pair your radio', async () => {
    await showMap();
    await fireEvent.press(screen.getByTestId('map-pill'));
    expect(screen.queryByRole('button', { name: radioCopy.pair.title })).toBeNull();
  });
});

describe('the icon stack', () => {
  const stackNames = () =>
    byId('map-chrome-stack')
      .queryAll((n) => n.props.accessibilityRole === 'button' && typeof n.type === 'string')
      .map((n) => n.props.accessibilityLabel);

  it('is Layers, Reset the map and Fit property with spoken names, and no zoom buttons', async () => {
    await showMap();
    expect(stackNames()).toEqual([
      CONTROL_LABELS.layers,
      CONTROL_LABELS.reset,
      CONTROL_LABELS.fitProperty,
    ]);
    expect(screen.queryByRole('button', { name: /zoom/i })).toBeNull();
    // The compass sits under all three.
    expect(num(flat(byId('map-chrome-compass')).top)).toBeGreaterThanOrEqual(
      num(flat(byId('map-chrome-stack')).top) + 3 * GROUP_CELL.height,
    );
  });

  it('sits on the HUD surface with its hairline edge and a shadow', async () => {
    await showMap();
    const surface = byId('map-chrome-stack').queryAll(
      (n) => typeof n.type === 'string' && flat(n).backgroundColor === uiThemes.dark.colors.hud,
    );
    expect(surface.length).toBeGreaterThan(0);
    const box = flat(surface[0]!);
    expect([box.borderColor, box.boxShadow]).toEqual([
      uiThemes.dark.colors['hud-border'],
      uiThemes.dark.effects['ui-shadow-lg'],
    ]);
  });

  it('opens Layers with the basemaps and stands, hunters and scent; Fit property is not in it', async () => {
    await showMap();
    await fireEvent.press(screen.getByRole('button', { name: CONTROL_LABELS.layers }));
    expect(await screen.findByText('Map layers')).toBeTruthy();
    for (const name of ['Aerial', 'Topo']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    // Only the map control's.
    expect(screen.getAllByRole('button', { name: CONTROL_LABELS.fitProperty })).toHaveLength(1);
    for (const name of ['Stands', 'Hunters checked in']) {
      expect(screen.getByRole('switch', { name })).toBeTruthy();
    }
    // This club's zones have no outlines on the phone, so there is nothing to show or hide.
    expect(screen.queryByRole('switch', { name: 'Club zones' })).toBeNull();
  });
});

const compass = () => screen.getByRole('button', { name: COMPASS_WORDS.label });
const dialTurn = () =>
  (
    flat(screen.getByTestId('map-compass-dial', { includeHiddenElements: true })).transform as {
      rotate: string;
    }[]
  )[0]!.rotate;

describe('the compass', () => {
  it('shows north up too, under the icon group, and says which way the map faces', async () => {
    await showMap();
    expect(compass().props.accessibilityHint).toBe(COMPASS_WORDS.hint);
    expect(compass().props.accessibilityValue).toEqual({ text: 'Facing north' });
    expect(dialTurn()).toBe('0deg');
    // Clear of the group: its top is under the group's bottom edge.
    const group = stackRect();
    expect(compassRect().y).toBeGreaterThan(group.y + group.height);
    // Centred under the group (its square dial is narrower than the named cells).
    expect(compassRect().x).toBe(group.x + COMPASS_INSET);
  });

  it('turns its N against the map, and says the bearing', async () => {
    await showMap();
    await fireEvent(map(), 'regionDidChange', region({ bearing: 40 }));
    expect(dialTurn()).toBe('-40deg');
    expect(compass().props.accessibilityValue).toEqual({ text: 'Facing northeast, 40 degrees' });
  });

  it('follows the fingers while the map is still turning', async () => {
    await showMap();
    await fireEvent(map(), 'regionIsChanging', region({ bearing: 90 }));
    expect(dialTurn()).toBe('-90deg');
  });

  it('turns the map north up and flat where it is on a tap', async () => {
    await showMap();
    await fireEvent(map(), 'regionDidChange', region({ bearing: 200, center: [-77.85, 40.81] }));
    fakeCamera.easeTo.mockClear();
    await fireEvent.press(compass());
    expect(fakeCamera.easeTo).toHaveBeenCalledWith({
      center: [-77.85, 40.81],
      bearing: 0,
      pitch: 0,
    });
  });

  it('stays while the map moves (the group fades), and hides under a full sheet', async () => {
    await showMap();
    await fireEvent(map(), 'regionWillChange', region());
    expect(num(flat(byId('map-chrome-stack')).opacity)).toBe(0);
    expect(flat(byId('map-chrome-compass')).opacity).toBe(1);
    expect(compass()).toBeTruthy();
  });
});

describe('the compass', () => {
  it('is one more cell of the icon group: its surface, a 48 px target', async () => {
    await showMap();
    const cell = compass();
    expect(hitHeight(cell)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    expect(flat(cell)).toMatchObject({
      ...groupSurface(uiThemes.dark),
      width: COMPASS_WIDTH,
      height: COMPASS_HEIGHT,
    });
  });

  it('draws a two-toned needle under an Archivo N, from theme tokens', async () => {
    await showMap();
    // react-native-svg hands its native paths a processed colour.
    const mark = (id: string) => screen.getByTestId(id, { includeHiddenElements: true }).props;
    const drawn = (color: string) => ({ type: 0, payload: processColor(color) });
    const { colors } = uiThemes.dark;
    // North filled in the north arrow's red; south a muted outline, so it differs by shape too.
    expect(mark('map-compass-north').fill).toEqual(drawn(colors.alert));
    expect(mark('map-compass-south')).toMatchObject({
      stroke: drawn(colors['muted-foreground']),
      strokeWidth: mapChrome.compass.needle.outline,
    });
    expect(mark('map-compass-south').fill).not.toEqual(drawn(colors['muted-foreground']));
    const letter = screen.getByTestId('map-compass-letter', { includeHiddenElements: true });
    expect(letter.props.children).toBe(COMPASS_WORDS.north);
    expect(flat(letter)).toMatchObject({
      fontFamily: UI_FONT_FACES[uiThemes.dark.text.mapLabel.weight],
      fontSize: uiThemes.dark.text.mapLabel.size,
      color: colors.foreground,
    });
    expect(num(flat(letter).fontSize)).toBeGreaterThanOrEqual(UI_MIN_TEXT);
  });
});
