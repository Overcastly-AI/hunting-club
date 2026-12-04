// The clubhouse board's map draws the club as the Map tab does: the property line, the areas,
// the open stands and everyone out, framed on the club's ground (docs/SPEC.md screen 6).
import { polygonBounds } from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { render, screen, within } from '@testing-library/react-native';

import { ClubGroundContext } from '../../club/ClubProvider';
import { ClubEntitlementContext } from '../../club/entitlement';
import { fixClock, standInBoard } from '../../screenshot/mode';
import {
  SCREENSHOT_CHECK_IN_STAND,
  SCREENSHOT_ENTITLEMENT,
  SCREENSHOT_GROUND,
  SCREENSHOT_NOW,
  screenshotMapData,
} from '../../screenshot/sample';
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
          <BoardScreen />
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

it("draws the club's property line and areas, as the Map tab does", async () => {
  const map = await renderBoard();
  expect(map.getByTestId('source:club-line')).toBeTruthy();
  expect(map.getByTestId('source:club-areas')).toBeTruthy();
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

it('with no club ground yet, frames everyone out as before', async () => {
  const map = await renderBoard({ boundary: null, areas: [] });
  expect(map.queryByTestId('source:club-line')).toBeNull();
  // Around the club's stands (propertyBounds), holding everyone out.
  expect(holdsHunters(framed()!)).toBe(true);
});
