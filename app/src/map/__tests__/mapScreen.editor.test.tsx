// The club map editor's chrome on a phone held upright and on its side: the same budget.
import { formatCoverage, mapChrome, measureCoverage, type CoverageReport } from '@huntclub/design';
import { EDIT_MENU } from '@huntclub/shared';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ClubMapEditor } from '../../club/edit/ClubMapEditor';
import { editCopy } from '../../club/edit/copy';
import { joinClubFromLink, syncClub } from '../../club/sync';
import { clubWrapper } from '../../test-utils/clubFixture';
import {
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
} from '../../test-utils/fakeClubApi';
import { clubJoinUrl } from '../../test-utils/joinLinks';
import {
  layout,
  hold,
  num,
  byId,
  stackRect,
  sheetRect,
  coverageTable,
} from '../../test-utils/mapChromeRects';
import { NOW } from '../../test-utils/mapFixtures';
import { phoneInsets, UPRIGHT, ON_ITS_SIDE } from '../../test-utils/mapScreenModules';
import { mapScreenHooks } from '../../test-utils/showMap';
import { nodeStyle as flat } from '../../test-utils/styles';
import { inTheme } from '../../test-utils/themeAudit';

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

/**
 * The club map editor (club admins; "Map chrome" 7) keeps the same budget: its pill (Done and
 * Cancel while editing) and the same sheet, at its peek in every mode. It is a screen of its
 * own, so its map runs from the status bar to the bottom of the screen (no tab bar), and its
 * sheet sits above the home indicator.
 */
async function showEditor() {
  const cloud = fakeClubApi({ featuresUntil: '2099-01-01T00:00:00.000Z', admin: true });
  const { db, wrap } = await clubWrapper({
    session: fakeSession(true),
    api: cloud,
    secrets: memorySecureStorage(),
  });
  const me = { displayName: 'Max', initials: 'MX' };
  await joinClubFromLink(db, memorySecureStorage(), { url: clubJoinUrl(), profile: me, now: NOW });
  await syncClub(db, cloud, CLUB_ID, NOW);
  await render(await inTheme(wrap(<ClubMapEditor clubId={CLUB_ID} onClose={jest.fn()} />), 'dark'));
  await screen.findByLabelText(EDIT_MENU.open.name);
  await fireEvent(screen.getByTestId('club-map-editor'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, ...layout.screen } },
  });
  await act(async () => undefined);
}

/** The editor's pill (inset from both edges, one tap target tall), its icon group and its sheet. */
function editorCoverage(): CoverageReport {
  const pill = flat(byId('edit-pill'));
  const pillRect = {
    x: num(pill.left),
    y: num(pill.top),
    width: layout.screen.width - num(pill.left) - num(pill.right),
    height: num(pill.minHeight),
  };
  const editorMap = {
    x: 0,
    y: phoneInsets.top,
    ...layout.screen,
    height: layout.screen.height - phoneInsets.top,
  };
  const sheet = sheetRect('edit-sheet', layout.screen.height - phoneInsets.bottom);
  // At rest its icon group too: Layers, Find me / Reset and Search for a place.
  const stack = screen.queryByTestId('map-chrome-stack') ? [stackRect()] : [];
  return measureCoverage(editorMap, [pillRect, sheet, ...stack], layout.screen.width);
}

const modes: [string, () => Promise<void>][] = [
  ['at rest', async () => undefined],
  ['drawing a property', () => fromMenu(editCopy.addProperty)],
  ['placing a stand', () => fromMenu(editCopy.addStand)],
  ['drawing a zone', () => fromMenu(editCopy.addZone)],
];

/** Opens the Add menu (raising the sheet), then one of its rows: the editor opens at peek. */
async function fromMenu(item: string) {
  await fireEvent.press(screen.getByLabelText(EDIT_MENU.open.name));
  await fireEvent.press(screen.getByText(item));
}

/** The hooks every 'the club map editor' group runs. */
function clubMapEditorHooks() {
  afterAll(() => hold(UPRIGHT));
}

describe('the club map editor', () => {
  clubMapEditorHooks();

  describe.each([
    ['upright', UPRIGHT],
    ['on its side', ON_ITS_SIDE],
  ] as const)('%s', (way, phone) => {
    beforeAll(() => hold(phone));

    it.each(modes)('keeps the budget %s, the sheet at its peek', async (mode, open) => {
      await showEditor();
      await open();
      expect(byId('map-sheet-handle').props.accessibilityValue).toEqual({ text: 'Peek' });
      if (way === 'on its side') {
        expect(sheetRect('edit-sheet').width).toBe(mapChrome.sheet.side.width);
      }
      // The icon group shows at rest only (editing hides it, as on the web).
      expect(!!screen.queryByTestId('map-chrome-stack')).toBe(mode === 'at rest');
      const report = editorCoverage();
      measured[`club map editor, ${way}, ${mode}`] = formatCoverage(report.fraction);
      expect(report.budget).toBe(mapChrome.budget.phone);
      expect(report.withinBudget).toBe(true);
    });
  });
});
