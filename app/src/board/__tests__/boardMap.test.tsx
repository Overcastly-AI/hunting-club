// The clubhouse board's map draws the club as the Map tab does: the property line, the zones,
// the open stands and everyone out, framed on the club's ground (docs/SPEC.md screen 6).
import { polygonBounds } from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { mapChrome } from '@huntclub/design';
import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { ClubGroundContext } from '../../club/ClubProvider';
import { ClubEntitlementContext } from '../../club/entitlement';
import { fixClock } from '../../screenshot/mode';
import { standInBoard } from '../../screenshot/standIns';
import {
  SCREENSHOT_CHECK_IN_STAND,
  SCREENSHOT_ENTITLEMENT,
  SCREENSHOT_GROUND,
  SCREENSHOT_NOW,
} from '../../screenshot/sample';
import { screenshotMapData } from '../../screenshot/sampleRadio';
import { fakeCamera } from '../../test-utils/fakeMapLibre';
import { BoardRadioContext } from '../BoardRadio';
import { BoardScreen } from '../BoardScreen';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);

const HUNTERS = screenshotMapData(SCREENSHOT_NOW).hunters.map((h) => h.position);

async function renderBoard(ground = SCREENSHOT_GROUND) {
  await render(
    <ClubEntitlementContext.Provider value={SCREENSHOT_ENTITLEMENT}>
      <ClubGroundContext.Provider value={ground}>
        <BoardRadioContext.Provider value={standInBoard(SCREENSHOT_NOW)}>
          <BoardScreen onLeave={() => undefined} />
        </BoardRadioContext.Provider>
      </ClubGroundContext.Provider>
    </ClubEntitlementContext.Provider>,
  );
  return within(await screen.findByTestId('board-map'));
}

/** The box the board's camera frames last. */
const framed = () => fakeCamera.rendered.mock.calls.at(-1)?.[0].bounds as number[] | undefined;

/** Whether box `outer` holds box `inner`. */
const holds = (outer: number[], inner: number[]) =>
  outer[0]! <= inner[0]! &&
  outer[1]! <= inner[1]! &&
  outer[2]! >= inner[2]! &&
  outer[3]! >= inner[3]!;
/** Whether box `outer` holds every hunter out. */
const holdsHunters = (outer: number[]) =>
  HUNTERS.every((p) => holds(outer, [p.lon, p.lat, p.lon, p.lat]));

let restore: () => void;
beforeEach(() => {
  restore = fixClock();
  fakeCamera.rendered.mockClear();
});
afterEach(() => restore());

it("draws the club's property line and zones, as the Map tab does", async () => {
  const map = await renderBoard();
  expect(map.getByTestId('source:club-line')).toBeTruthy();
  expect(map.getByTestId('source:club-zones')).toBeTruthy();
});

it('draws the open stands the list beside it names, and everyone out', async () => {
  const map = await renderBoard();
  expect(map.getAllByTestId('stand-square')).toHaveLength(1);
  expect(map.getByLabelText(new RegExp(`^${SCREENSHOT_CHECK_IN_STAND.name}, `))).toBeTruthy();
  for (const initials of ['DB', 'RK', 'SL']) expect(map.getByText(initials)).toBeTruthy();
});

it("frames the club's whole ground with everyone out on it, clear of the safe area", async () => {
  await renderBoard();
  const bounds = framed()!;
  expect(holds(bounds, polygonBounds(SAMPLE_PROPERTY.boundary))).toBe(true);
  expect(holdsHunters(bounds)).toBe(true);
  const { padding } = fakeCamera.rendered.mock.calls.at(-1)![0] as {
    padding: Record<string, number>;
  };
  for (const side of ['top', 'right', 'bottom', 'left']) expect(padding[side]).toBeGreaterThan(0);
});

it("names the open stand and the club's zones at the zoom it frames the ground at", async () => {
  const map = await renderBoard();
  const [west, south, east, north] = polygonBounds(SAMPLE_PROPERTY.boundary);
  // The board's map pane on a 1280 x 800 tablet, framed on the square-mile sample (zoom 14.3).
  await fireEvent(screen.getByTestId('board-map'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 616, height: 800 } },
  });
  const zoom = 14.3;
  expect(zoom).toBeGreaterThanOrEqual(mapChrome.labels.minZoom);
  await fireEvent(screen.getByTestId('board-map'), 'regionDidChange', {
    nativeEvent: { center: [(west + east) / 2, (south + north) / 2], zoom, bearing: 0 },
  });
  // The label's text, once over its halo's copies.
  expect(map.getByTestId('stand-label')).toHaveTextContent(
    new RegExp(`^(${SCREENSHOT_CHECK_IN_STAND.name})+$`),
  );
  expect(map.getAllByTestId('zone-label')).toHaveLength(2);
  expect(map.getByText('North 40')).toBeTruthy();
  expect(map.getByText('Creek Bottom')).toBeTruthy();
  for (const initials of ['DB', 'RK', 'SL']) expect(map.getByText(initials)).toBeTruthy();
});

it('lists everyone out in two-line cards: the name and time on one line, the place under', async () => {
  await renderBoard();
  const heads = screen.getAllByTestId('out-entry-head');
  expect(heads).toHaveLength(3);
  for (const head of heads) {
    expect(within(head).getByText(/^Since /)).toBeTruthy();
    expect(head.props.style).toMatchObject({ flexDirection: 'row' });
  }
  // The open stands follow straight after, in the same scrolling column.
  expect(screen.getByRole('header', { name: /^Available stands \(1\)$/ })).toBeTruthy();
});

it('with no club ground yet, frames everyone out as before', async () => {
  const map = await renderBoard({ properties: [], zones: [] });
  expect(map.queryByTestId('source:club-line')).toBeNull();
  // Around the club's stands (propertyBounds), holding everyone out.
  expect(holdsHunters(framed()!)).toBe(true);
});
