// The club map editor in the app (club admins only): drawing properties and placing,
// moving and renaming stands, on an in-memory database, a fake club API and a stand-in map.
import {
  ZONE_NAME_LABEL,
  ZONE_NAME_PROBLEM,
  DELETE_CONFIRM,
  DRAW_SUBJECTS,
  DRAW_TOOLS,
  DRAW_TOOL_SHORT,
  drawTitle,
  EDIT_MENU,
  EDIT_PILL,
  polygonBounds,
  polygonRings,
  type Zone,
  type Polygon,
  type Stand,
  BASEMAP_LAYERS,
  BASEMAPS,
  CLUB_MAP_LAYER_CHOICES,
  FIND_YOUR_LAND,
  MAP_RESET_CAMERA,
  PLACE_SEARCH_WORDS,
  PLACE_TILE_ZOOM,
  SEARCH_CONTROL,
  TILE_ZOOM_OFFSET,
  PUT_AT_CROSS,
  PROPERTY_ACRES,
  PROPERTY_NAME_LABEL,
  PROPERTY_LINE_PROBLEMS,
  PROPERTY_PROBLEMS,
  STAND_PLACE_STEP,
  STAND_PROBLEMS,
  STAND_TYPE_LABELS,
  propertyLabel,
  propertyLinePolygon,
  shapeAcres,
  shapeCentre,
  shapeHandleLabel,
  standEditTitle,
  newStand,
  STAND_MOVE,
  ClubApiRequestError,
  fixThisZoneNote,
  suggestedZoneName,
  zoneProblemWords,
  RESET_LAYERS,
} from '@huntclub/shared';
import { mapChrome, sheetLayout, uiThemes, type SheetDetent, PILL_BOTTOM } from '@huntclub/design';
import {
  BIBB_COUNTY,
  MACON_GA,
  placeSearchFetch,
  TEST_SQUARE,
  type PlaceSearchAnswers,
} from '@huntclub/shared/testing';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { ChevronRight } from 'lucide-react-native';
import { StyleSheet, Text } from 'react-native';

import { CENTER_ON_ME_ZOOM, groundPoint } from '../../../map/geo';
import { yourAccessibilityLabel } from '../../../map/labels';
import { REGION_START } from '../../../map/useMapOpening';
import { CONTROL_LABELS } from '../../../map/components/MapControls';
import { FIND_ME_HINT } from '../../../map/components/FindMeControl';
import { iconsOf } from '../../../test-utils/icons';
import { fakeCamera } from '../../../test-utils/fakeMapLibre';
import { a11yProblems, setLargeText } from '../../../test-utils/a11yAudit';
import { claimsMove, dragSlide } from '../../../test-utils/slideGesture';
import { clubWrapper } from '../../../test-utils/clubFixture';
import {
  zone,
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
  PROPERTY_ID,
  stand,
  USER_ID,
} from '../../../test-utils/fakeClubApi';
import { clubJoinUrl } from '../../../test-utils/joinLinks';
import { ClubSection } from '../../ClubSection';
import { useClub, usePropertySelection } from '../../ClubProvider';
import { clubCopy } from '../../copy';
import { sendQueuedEdits } from '../../edits';
import { NOT_KEPT, REFUSAL_DISMISS } from '../../refusals';
import { TONES } from '../../../ui/tones';
import { loadOutbox } from '../../outbox';
import { joinClubFromLink, syncClub } from '../../sync';
import { ClubMapEditor, type EditorOpening } from '../ClubMapEditor';
import { openMapCross } from '../ShapeTools';
import { draggedTo } from '../useMapDrag';
import { editCopy } from '../copy';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn() },
}));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));
// Your position on this phone: none by default (location off, or no fix yet), for a test to set.
const mockLocation = {
  position: null as { lat: number; lon: number } | null,
  accuracy: null as number | null,
  locate: jest.fn<Promise<{ lat: number; lon: number } | null>, []>(),
};
jest.mock('../../../map/useYourLocation', () => ({ useYourLocation: () => mockLocation }));
beforeEach(() => {
  mockLocation.position = null;
  mockLocation.accuracy = null;
  mockLocation.locate.mockReset().mockResolvedValue(null);
});

const NOW = Date.parse('2026-12-02T12:00:00Z');
const PAID = { featuresUntil: '2027-09-01T00:00:00.000Z' };
type LonLat = [number, number];
const SQUARE: LonLat[] = TEST_SQUARE;
const SIZE = { width: 390, height: 844 };
const VIEW = { center: { lon: -90.002, lat: 40.002 }, zoom: 16, bearing: 0 };

type EditorSetup = {
  offline?: boolean;
  zones?: Zone[];
  opening?: EditorOpening;
  demoted?: boolean;
  /** The club's stands (fakeClubApi's two by default; none for a club not set up yet). */
  stands?: Stand[];
  boundary?: Polygon;
};

/**
 * A phone that synced CLUB_ID (with `zones`) as `role`, then opens the editor with the club API
 * (signed in): online unless `offline`; `demoted`: the club has made the admin a member since.
 */
async function openEditor(
  role: 'admin' | 'member',
  { offline = false, zones = [], opening, demoted = false, stands, boundary }: EditorSetup = {},
) {
  const admin = role === 'admin';
  const ground = { ...(stands ? { stands } : {}), ...(boundary ? { boundary } : {}) };
  const cloud = fakeClubApi({
    ...PAID,
    admin: admin && !demoted,
    onRoster: true,
    offline,
    zones,
    ...ground,
  });
  // Demoted since the last sync that reached this phone: the role it shows is the old one, so
  // the club list does not come through (else the sync would bring the new role first).
  if (demoted) cloud.listMyClubs.mockRejectedValue(new ClubApiRequestError('network', 0));
  const synced = fakeClubApi({ ...PAID, admin, zones, ...ground });
  const { db, wrap } = await clubWrapper(
    { session: fakeSession(true), api: cloud, secrets: memorySecureStorage() },
    () => NOW,
  );
  await joinClubFromLink(
    db,
    memorySecureStorage(),
    clubJoinUrl(),
    { displayName: 'Max', initials: 'MX' },
    NOW,
  );
  await syncClub(db, synced, CLUB_ID, NOW);
  const onClose = jest.fn();
  const view = await render(
    wrap(
      <>
        <ClubMapEditor clubId={CLUB_ID} onClose={onClose} now={() => NOW} opening={opening} />
        <RadioStands />
      </>,
    ),
  );
  return { db, cloud, onClose, view };
}

/**
 * The club's stands as the radio has them: the one list the Map tab's open stands and check-in's
 * stand list are drawn from (RadioServices, from ClubProvider's radioClub).
 */
function RadioStands() {
  const stands = useClub().radioClub?.stands ?? [];
  return <Text testID="radio-stands">{stands.map((s) => s.name).join(', ')}</Text>;
}
const radioStands = () => screen.getByTestId('radio-stands').props.children as string;

/** The map has laid out and reported where it looks (the cross and drags need both). */
async function mapReady() {
  await fireEvent(screen.getByTestId('club-map-editor'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, ...SIZE } },
  });
  await fireEvent(await screen.findByTestId('map'), 'regionDidChange', {
    nativeEvent: { center: [VIEW.center.lon, VIEW.center.lat], zoom: VIEW.zoom, bearing: 0 },
  });
}

/** Opens the Add menu (its button in the peek raises the sheet), then one of its rows. */
async function fromMenu(item: string | RegExp) {
  await fireEvent.press(await screen.findByLabelText(EDIT_MENU.open.name));
  await fireEvent.press(screen.getByText(item));
}

const tapMap = (at: LonLat) =>
  fireEvent(screen.getByTestId('map'), 'press', { nativeEvent: { lngLat: at, point: [0, 0] } });

/** Where the cross is on the ground with the sheet at `detent` (the editor's own rule). */
const crossGround = (detent: SheetDetent) =>
  groundPoint(
    openMapCross(SIZE, sheetLayout(SIZE, detent, 'editor', false), { top: 0, left: 0 }),
    VIEW,
    SIZE,
  );

/** Raises the sheet a detent, as a screen reader's swipe up on its handle does. */
const raiseSheet = () =>
  act(() =>
    screen
      .getByTestId('map-sheet-handle')
      .props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }),
  );

describe('who sees it', () => {
  it('gives a member no way to edit, on the Club tab or the editor', async () => {
    await openEditor('member');
    expect(await screen.findByText(editCopy.adminsOnly)).toBeTruthy();
    const hidden = { includeHiddenElements: true };
    expect(screen.queryByText(editCopy.addProperty, hidden)).toBeNull();
    expect(screen.queryByText(editCopy.addStand, hidden)).toBeNull();
    expect(screen.queryByText(editCopy.addZone, hidden)).toBeNull();
    expect(screen.queryByLabelText(EDIT_MENU.open.name, hidden)).toBeNull();
    expect(screen.queryByTestId('map')).toBeNull();
  });

  it('offers a club admin the editor on the Club tab', async () => {
    const synced = fakeClubApi({ ...PAID, admin: true });
    const { db, wrap } = await clubWrapper(
      { session: fakeSession(true), api: synced, secrets: memorySecureStorage() },
      () => NOW,
    );
    await joinClubFromLink(
      db,
      memorySecureStorage(),
      clubJoinUrl(),
      { displayName: 'Max', initials: 'MX' },
      NOW,
    );
    await syncClub(db, synced, CLUB_ID, NOW);
    await render(wrap(<ClubSection now={() => NOW} />));
    const row = await screen.findByRole('button', { name: new RegExp(editCopy.entry) });
    // A 48 list row (the web's listRow): icon, title, a muted 13 line and a chevron, no button edge.
    const box = StyleSheet.flatten(row.props.style) as Record<string, unknown>;
    expect([box.minHeight, box.borderWidth]).toEqual([uiThemes.dark.control.listRow, undefined]);
    const hint = StyleSheet.flatten(screen.getByText(editCopy.entryHint).props.style);
    expect([hint.fontSize, hint.color]).toEqual([13, uiThemes.dark.colors['muted-foreground']]);
    expect(iconsOf(row, ChevronRight)).toHaveLength(1);
  });
});

describe('who sees it', () => {
  it("lists the club's properties on the Club tab, and shows one on the map", async () => {
    const synced = fakeClubApi({ ...PAID, boundary: propertyLinePolygon(SQUARE) });
    const { db, wrap } = await clubWrapper(
      { session: fakeSession(true), api: synced, secrets: memorySecureStorage() },
      () => NOW,
    );
    await joinClubFromLink(
      db,
      memorySecureStorage(),
      clubJoinUrl(),
      { displayName: 'Max', initials: 'MX' },
      NOW,
    );
    await syncClub(db, synced, CLUB_ID, NOW);
    function Picked() {
      return <Text testID="picked">{usePropertySelection().propertyId ?? 'none'}</Text>;
    }
    await render(
      wrap(
        <>
          <ClubSection now={() => NOW} />
          <Picked />
        </>,
      ),
    );
    const row = await screen.findByRole('button', {
      name: new RegExp(`^${clubCopy.section.showOnMap('Oak Ridge')}\\. Oak Ridge · `),
    });
    expect(screen.getByText(clubCopy.section.noPackOnPhone)).toBeTruthy();
    await fireEvent.press(row);
    expect(screen.getByTestId('picked')).toHaveTextContent(PROPERTY_ID);
    expect(router.navigate).toHaveBeenCalledWith('/');
  });
});

describe('who sees it', () => {
  it('shows a member no editor on the Club tab', async () => {
    const synced = fakeClubApi(PAID);
    const { db, wrap } = await clubWrapper(
      { session: fakeSession(true), api: synced, secrets: memorySecureStorage() },
      () => NOW,
    );
    await joinClubFromLink(
      db,
      memorySecureStorage(),
      clubJoinUrl(),
      { displayName: 'Max', initials: 'MX' },
      NOW,
    );
    await syncClub(db, synced, CLUB_ID, NOW);
    await render(wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText('Oak Ridge')).toBeTruthy();
    expect(screen.queryByText(editCopy.entry)).toBeNull();
  });
});

/** A saved property's row in the resting sheet ("Oak Ridge · 3 acres"), which opens it. */
const PROPERTY_ROW = /^Oak Ridge · /;

describe('a property', () => {
  it('draws corners with map taps, closes on the first corner and saves through the club API', async () => {
    const { cloud } = await openEditor('admin');
    await fromMenu(editCopy.addProperty);
    for (const corner of SQUARE) await tapMap(corner);
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
    // Every corner takes a 48 px tap.
    for (const corner of screen.getAllByTestId('corner')) {
      expect(corner).toHaveStyle({ width: 48, height: 48 });
    }
    await fireEvent.press(screen.getByLabelText('Corner 1 of 4, closes the shape'));
    expect(screen.getByText(/^4 corners, \d+ acres$/)).toBeTruthy();
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    // The club's first property is named after the club unless the admin types another.
    await waitFor(() =>
      expect(cloud.createProperty).toHaveBeenCalledWith(CLUB_ID, {
        name: 'Oak Ridge',
        boundary: propertyLinePolygon(SQUARE),
        id: expect.any(String),
        meshId: expect.any(Number),
      }),
    );
    expect(await screen.findByText(editCopy.saved('property'))).toBeTruthy();
    expect(screen.getByText(PROPERTY_ROW, { includeHiddenElements: true })).toBeTruthy();
  });

  it('removes a selected corner, undoes, and says what a short line still needs', async () => {
    const { cloud } = await openEditor('admin');
    await fromMenu(editCopy.addProperty);
    for (const corner of SQUARE) await tapMap(corner);
    await fireEvent.press(screen.getByLabelText('Corner 2 of 4'));
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.remove));
    expect(screen.getAllByTestId('corner')).toHaveLength(3);
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.undo));
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
    // Done closes a line of three or more corners itself (closedForDone); two cannot, and say so.
    for (const corner of ['Corner 2 of 4', 'Corner 2 of 3']) {
      await fireEvent.press(screen.getByLabelText(corner));
      await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.remove));
    }
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    expect(await screen.findByText(PROPERTY_LINE_PROBLEMS.tooFewPoints)).toBeTruthy();
    expect(cloud.createProperty).not.toHaveBeenCalled();
  });
});

describe('a property', () => {
  it('adds a corner and moves the selected one at the cross', async () => {
    await openEditor('admin');
    await fromMenu(editCopy.addProperty);
    await mapReady();
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.add));
    expect(screen.getAllByTestId('corner')).toHaveLength(1);
    await tapMap(SQUARE[0]!);
    await fireEvent.press(screen.getByLabelText('Corner 2 of 2'));
    await fireEvent.press(screen.getByLabelText(editCopy.moveToCross));
    expect(screen.getAllByTestId('corner')).toHaveLength(2);
  });

  it('names every draw tool under its icon, not only aloud (owner, 2026-12-08)', async () => {
    await openEditor('admin');
    await fromMenu(editCopy.addProperty);
    const shown = screen
      .getAllByTestId('tool-short-label', { includeHiddenElements: true })
      .map((t) => t.props.children);
    expect(shown).toEqual([
      DRAW_TOOL_SHORT.add,
      editCopy.moveToCrossShort,
      DRAW_TOOL_SHORT.undo,
      DRAW_TOOL_SHORT.remove,
      DRAW_TOOL_SHORT.moveShape,
      DRAW_TOOL_SHORT.close,
    ]);
    // Each short name is the start of the name said aloud.
    const said = [
      DRAW_TOOLS.add,
      editCopy.moveToCross,
      DRAW_TOOLS.undo,
      DRAW_TOOLS.remove,
      DRAW_TOOLS.moveShape,
      DRAW_TOOLS.close,
    ];
    shown.forEach((short, i) => expect(said[i]!.startsWith(short)).toBe(true));
  });
});

describe('a property', () => {
  it('keeps Find me while drawing: it centres on you, and stays put when location is refused', async () => {
    await openEditor('admin');
    await fromMenu(editCopy.addProperty);
    const findMe = screen.getByRole('button', { name: CONTROL_LABELS.findMe });
    expect(findMe.props.accessibilityHint).toBe(FIND_ME_HINT);
    fakeCamera.flyTo.mockClear();
    // Refused (or no fix in time): the map stays where it is.
    mockLocation.locate.mockResolvedValue(null);
    await fireEvent.press(findMe);
    await waitFor(() => expect(mockLocation.locate).toHaveBeenCalled());
    expect(fakeCamera.flyTo).not.toHaveBeenCalled();
    // Found (GPS needs no signal): the map flies there, still drawing.
    mockLocation.locate.mockResolvedValue({ lat: 32.84, lon: -83.63 });
    await fireEvent.press(findMe);
    await waitFor(() =>
      expect(fakeCamera.flyTo).toHaveBeenCalledWith(
        expect.objectContaining({ center: [-83.63, 32.84], zoom: CENTER_ON_ME_ZOOM }),
      ),
    );
    expect(screen.getByText(EDIT_PILL.done)).toBeTruthy();
  });

  it('with only the region to go on, looks for the admin once as drawing starts', async () => {
    await openEditor('admin', { stands: [] });
    await fireEvent.press(await screen.findByLabelText(FIND_YOUR_LAND.dismiss));
    mockLocation.locate.mockResolvedValue({ lat: 32.84, lon: -83.63 });
    fakeCamera.flyTo.mockClear();
    await fromMenu(editCopy.addProperty);
    await waitFor(() =>
      expect(fakeCamera.flyTo).toHaveBeenCalledWith(
        expect.objectContaining({ center: [-83.63, 32.84], zoom: CENTER_ON_ME_ZOOM }),
      ),
    );
    await fireEvent.press(screen.getByText(EDIT_PILL.cancel));
    await fromMenu(editCopy.addProperty);
    expect(mockLocation.locate).toHaveBeenCalledTimes(1);
  });

  it('cancels without saving', async () => {
    const { cloud } = await openEditor('admin');
    await fromMenu(editCopy.addProperty);
    for (const corner of SQUARE) await tapMap(corner);
    await fireEvent.press(screen.getByText(EDIT_PILL.cancel));
    expect(screen.queryAllByTestId('corner')).toHaveLength(0);
    expect(screen.getByText(editCopy.addProperty, { includeHiddenElements: true })).toBeTruthy();
    expect(cloud.createProperty).not.toHaveBeenCalled();
  });
});

describe('a property', () => {
  it('saves offline on the phone and queues the line for when there is signal', async () => {
    const { db } = await openEditor('admin', { offline: true });
    await fromMenu(editCopy.addProperty);
    for (const corner of SQUARE) await tapMap(corner);
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.close));
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    expect(await screen.findByText(editCopy.saved('property'))).toBeTruthy();
    expect(await loadOutbox(db, ['property'])).toHaveLength(1);
    // The saved property is listed, and opens to edit with its line.
    await fromMenu(PROPERTY_ROW);
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
  });
});

const HOME_LINE = propertyLinePolygon(SQUARE);
/** A second square of the same size, its west side the first one's east side. */
const east = (shift: number): LonLat[] => {
  const width = Math.max(...SQUARE.map(([lon]) => lon)) - Math.min(...SQUARE.map(([lon]) => lon));
  return SQUARE.map(([lon, lat]) => [lon + width * shift, lat]);
};

describe('several properties', () => {
  it('adds a second named property touching the first, and refuses one that overlaps it', async () => {
    const { cloud } = await openEditor('admin', { boundary: HOME_LINE });
    // Overlapping the first: the shared rule says so before anything is sent.
    await fromMenu(editCopy.addProperty);
    for (const corner of east(0.5)) await tapMap(corner);
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.close));
    await raiseSheet();
    await fireEvent.changeText(screen.getByLabelText(PROPERTY_NAME_LABEL), 'Pine Lease');
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    expect(await screen.findByText(PROPERTY_PROBLEMS.overlapsProperty('Oak Ridge'))).toBeTruthy();
    expect(cloud.createProperty).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText(EDIT_PILL.cancel));
    // Touching it along a side is fine, with the deeded acres typed.
    await fromMenu(editCopy.addProperty);
    for (const corner of east(1)) await tapMap(corner);
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.close));
    await raiseSheet();
    // Only the club's first property is offered the club's name.
    expect(screen.getByLabelText(PROPERTY_NAME_LABEL).props.value).toBe('');
    await fireEvent.changeText(screen.getByLabelText(PROPERTY_NAME_LABEL), 'Pine Lease');
    await fireEvent.changeText(screen.getByLabelText(PROPERTY_ACRES.label), '1,200');
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    await waitFor(() =>
      expect(cloud.createProperty).toHaveBeenCalledWith(CLUB_ID, {
        name: 'Pine Lease',
        boundary: propertyLinePolygon(east(1)),
        acreage: 1200,
        id: expect.any(String),
        meshId: expect.any(Number),
      }),
    );
    expect(
      await screen.findByText('Pine Lease · 1,200 acres', { includeHiddenElements: true }),
    ).toBeTruthy();
  });
});

describe('several properties', () => {
  it('opens a property from its name on the map, renames it and deletes it after a confirm', async () => {
    const { cloud } = await openEditor('admin', { boundary: HOME_LINE });
    await mapReady();
    await fireEvent.press(
      await screen.findByLabelText(editCopy.propertyName('Oak Ridge'), {
        includeHiddenElements: true,
      }),
    );
    expect(screen.getByTestId('edit-pill')).toHaveProp(
      'accessibilityLabel',
      drawTitle(DRAW_SUBJECTS.property),
    );
    await raiseSheet();
    await fireEvent.changeText(screen.getByLabelText(PROPERTY_NAME_LABEL), 'Home Farm');
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    await waitFor(() =>
      expect(cloud.updateProperty).toHaveBeenCalledWith(CLUB_ID, expect.any(String), {
        name: 'Home Farm',
        boundary: HOME_LINE,
        acreage: null,
      }),
    );
    await fireEvent.press(await screen.findByLabelText(EDIT_MENU.open.name));
    await fireEvent.press(
      screen.getByLabelText(
        EDIT_MENU.edit(propertyLabel({ name: 'Home Farm', boundary: HOME_LINE })),
      ),
    );
    await raiseSheet();
    await fireEvent.press(screen.getByText(DELETE_CONFIRM.action('property')));
    expect(screen.getByText(DELETE_CONFIRM.question('property', 'Home Farm'))).toBeTruthy();
    await fireEvent.press(screen.getAllByLabelText(DELETE_CONFIRM.action('property'))[0]!);
    await waitFor(() => expect(cloud.deleteProperty).toHaveBeenCalled());
    expect(await screen.findByText(editCopy.deleted('property'))).toBeTruthy();
  });
});

describe('a change the club refuses', () => {
  const REFUSED = 'Property “Oak Ridge” not saved';
  it('says what did not save and why, in the warning note with OK, not as saved', async () => {
    const { cloud, db } = await openEditor('admin', { demoted: true });
    await fromMenu(editCopy.addProperty);
    for (const corner of SQUARE) await tapMap(corner);
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.close));
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    const title = await screen.findByText(REFUSED);
    expect(cloud.createProperty).toHaveBeenCalledTimes(1);
    expect(screen.getByText(`Only club admins can change the property. ${NOT_KEPT}`)).toBeTruthy();
    expect(screen.queryByText(editCopy.saved('property'))).toBeNull();
    expect(screen.queryByText(editCopy.saved('property'))).toBeNull();
    // In the theme's warning tone (never red), spoken when it appears.
    const { colors } = uiThemes.dark;
    expect(StyleSheet.flatten(title.props.style).color).toBe(colors[TONES.warning.color]);
    // Discarded, not queued to try again.
    expect(await loadOutbox(db, ['property'])).toEqual([]);
    await fireEvent.press(screen.getByLabelText(REFUSAL_DISMISS.spoken(REFUSED)));
    await waitFor(() => expect(screen.queryByText(REFUSED)).toBeNull());
  });
});

describe('stands', () => {
  it('says where to put a stand before it has a place, and sends nothing', async () => {
    const { cloud } = await openEditor('admin');
    await fromMenu(editCopy.addStand);
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    expect(await screen.findByText(STAND_PROBLEMS.place)).toBeTruthy();
    expect(cloud.createStand).not.toHaveBeenCalled();
  });

  it('opens at the peek with Put at the cross, then raises the name when Done needs it', async () => {
    const { cloud } = await openEditor('admin');
    await fromMenu(editCopy.addStand);
    await mapReady();
    // At the peek: the next step and Put at the cross; the fields are a Show more away.
    expect(screen.getByText(STAND_PLACE_STEP.unplaced)).toBeTruthy();
    expect(screen.queryByLabelText(editCopy.standName)).toBeNull();
    await fireEvent.press(screen.getByLabelText(PUT_AT_CROSS));
    expect(screen.getByTestId('stand-draft')).toBeTruthy();
    expect(screen.getByText(STAND_PLACE_STEP.placed)).toBeTruthy();
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    expect(await screen.findByText(STAND_PROBLEMS.name)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(editCopy.standName), 'Field Blind');
    await fireEvent.press(screen.getByLabelText(STAND_TYPE_LABELS.ground_blind));
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    const at = crossGround('peek');
    await waitFor(() => expect(cloud.createStand).toHaveBeenCalled());
    const [clubId, sent] = cloud.createStand.mock.calls[0]!;
    expect(clubId).toBe(CLUB_ID);
    expect(sent).toMatchObject({ name: 'Field Blind', type: 'ground_blind' });
    expect(sent.lat).toBeCloseTo(at.lat, 9);
    expect(sent.lon).toBeCloseTo(at.lon, 9);
    expect(await screen.findByText(editCopy.saved('stand'))).toBeTruthy();
  });
});

describe('stands', () => {
  it('moves and renames a saved stand', async () => {
    const { cloud } = await openEditor('admin');
    const creek = stand(1, 'Creek Stand');
    await fireEvent.press(await screen.findByLabelText(editCopy.standMarker(creek.name)));
    await raiseSheet();
    expect(screen.getByDisplayValue('Creek Stand')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(editCopy.standName), 'Creek Ladder');
    await tapMap([-90.001, 40.003]);
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    await waitFor(() =>
      expect(cloud.updateStand).toHaveBeenCalledWith(CLUB_ID, creek.id, {
        name: 'Creek Ladder',
        type: creek.type,
        lat: 40.003,
        lon: -90.001,
      }),
    );
    expect(await screen.findByLabelText(editCopy.standMarker('Creek Ladder'))).toBeTruthy();
  });
});

const CREEK = stand(1, 'Creek Stand');
const RIDGE = stand(2, 'Ridge Ladder');

const DELETE = DELETE_CONFIRM.action('stand');
const QUESTION = DELETE_CONFIRM.question('stand', CREEK.name);
/** Opens Creek Stand from its marker and raises the sheet to half, where Delete is. */
const openCreek = async () => {
  await fireEvent.press(await screen.findByLabelText(editCopy.standMarker(CREEK.name)));
  await raiseSheet();
};
const confirmDelete = async () => {
  await fireEvent.press(screen.getByLabelText(DELETE));
  expect(screen.getByText(QUESTION)).toBeTruthy();
  // The confirm step's own Delete stand (filled), first; Keep it after.
  await fireEvent.press(screen.getAllByLabelText(DELETE)[0]!);
};

describe('stands', () => {
  describe('deleting a saved stand', () => {
    it('offers no delete for a new stand', async () => {
      await openEditor('admin');
      await fromMenu(editCopy.addStand);
      await raiseSheet();
      expect(screen.queryByLabelText(DELETE)).toBeNull();
    });

    it('deletes after a confirm step, and Keep it keeps it', async () => {
      const { cloud } = await openEditor('admin');
      await openCreek();
      await fireEvent.press(screen.getByLabelText(DELETE));
      expect(screen.getByText(QUESTION)).toBeTruthy();
      await fireEvent.press(screen.getByText(DELETE_CONFIRM.keep));
      expect(screen.queryByText(QUESTION)).toBeNull();
      expect(cloud.deleteStand).not.toHaveBeenCalled();

      await confirmDelete();
      await waitFor(() => expect(cloud.deleteStand).toHaveBeenCalledWith(CLUB_ID, CREEK.id));
      expect(await screen.findByText(editCopy.deleted('stand'))).toBeTruthy();
    });
  });
});

describe('stands', () => {
  describe('deleting a saved stand', () => {
    it('is gone from the map and from check-in at once', async () => {
      await openEditor('admin', { offline: true });
      await waitFor(() => expect(radioStands()).toBe('Creek Stand, Ridge Ladder'));
      await openCreek();
      await confirmDelete();
      expect(await screen.findByText(editCopy.deleted('stand'))).toBeTruthy();
      expect(screen.queryByLabelText(editCopy.standMarker(CREEK.name))).toBeNull();
      expect(screen.getByLabelText(editCopy.standMarker('Ridge Ladder'))).toBeTruthy();
      // The Map tab's open stands and check-in's stand list are drawn from this one list.
      expect(radioStands()).toBe('Ridge Ladder');
    });

    it('deletes offline on the phone, queued, then sends it when there is signal', async () => {
      const { db, cloud } = await openEditor('admin', { offline: true });
      await openCreek();
      await confirmDelete();
      expect(await screen.findByText(editCopy.deleted('stand'))).toBeTruthy();
      expect(cloud.deleteStand).toHaveBeenCalledTimes(1); // tried, no signal
      expect(await loadOutbox(db, ['stand'])).toHaveLength(1);

      const online = fakeClubApi({ ...PAID, admin: true, onRoster: true });
      await sendQueuedEdits(db, online, USER_ID, NOW + 1);
      expect(online.deleteStand).toHaveBeenCalledWith(CLUB_ID, CREEK.id);
      expect(await loadOutbox(db, ['stand'])).toEqual([]);
    });

    it('says a delete the club refuses did not happen, in the warning note', async () => {
      const { db, cloud } = await openEditor('admin', { demoted: true });
      await openCreek();
      await confirmDelete();
      expect(await screen.findByText('Stand “Creek Stand” not deleted')).toBeTruthy();
      expect(cloud.deleteStand).toHaveBeenCalledTimes(1);
      expect(screen.getByText(`Only club admins can change the stand. ${NOT_KEPT}`)).toBeTruthy();
      expect(screen.queryByText(editCopy.deleted('stand'))).toBeNull();
      expect(await loadOutbox(db, ['stand'])).toEqual([]);
    });
  });
});

const creekMarker = () => screen.getByLabelText(editCopy.standMarker(CREEK.name));
/** Holds Creek Stand until it is picked up. */
const hold = async () => {
  await mapReady();
  await fireEvent(await screen.findByLabelText(editCopy.standMarker(CREEK.name)), 'longPress');
};
/** Drags the stand in hand by (dx, dy) and lets go, as a finger does after the hold. */
const dragBy = (dx: number, dy: number) =>
  dragSlide(creekMarker().parent!, dx, { dy, direct: true });
const landing = (dx: number, dy: number) => draggedTo(CREEK, dx, dy, { view: VIEW, size: SIZE });
const expectSentAt = (
  cloud: ReturnType<typeof fakeClubApi>,
  call: number,
  at: { lat: number; lon: number },
) => {
  const [clubId, id, sent] = cloud.updateStand.mock.calls[call]!;
  expect([clubId, id]).toEqual([CLUB_ID, CREEK.id]);
  expect(sent).toMatchObject({ name: CREEK.name, type: CREEK.type });
  expect(sent.lat).toBeCloseTo(at.lat, 9);
  expect(sent.lon).toBeCloseTo(at.lon, 9);
};

describe('picking a stand up (hold to move, owner request 2026-12-05)', () => {
  it('draws a held stand lifted, drops it where it is let go, and Undo puts it back', async () => {
    const { cloud } = await openEditor('admin');
    await hold();
    // In hand: the selected ring, a little larger, and what to do next in the peek.
    expect(screen.getByText(STAND_MOVE.lifted)).toBeTruthy();
    const square = creekMarker().children[0] as ReturnType<typeof screen.getByTestId>;
    const lifted = StyleSheet.flatten(square.props.style);
    expect(lifted.transform).toEqual([{ scale: mapChrome.markers.lifted.scale }]);
    await dragBy(40, -60);
    // Saved through the same queued stand edit as Done, then the confirmation and Undo.
    await waitFor(() => expect(cloud.updateStand).toHaveBeenCalledTimes(1));
    expectSentAt(cloud, 0, landing(40, -60));
    expect(await screen.findByText(editCopy.moved(CREEK.name))).toBeTruthy();
    expect(screen.queryByText(STAND_MOVE.lifted)).toBeNull();
    // The confirmation is in the peek, not a dialog: the map and the stands still take taps.
    expect(screen.getByLabelText(editCopy.standMarker(RIDGE.name))).toBeTruthy();

    await fireEvent.press(screen.getByLabelText(STAND_MOVE.undo));
    await waitFor(() => expect(cloud.updateStand).toHaveBeenCalledTimes(2));
    expectSentAt(cloud, 1, CREEK);
    expect(await screen.findByText(editCopy.undone(CREEK.name))).toBeTruthy();
    // Undo is offered once.
    expect(screen.queryByLabelText(STAND_MOVE.undo)).toBeNull();
  });

  it('moves a stand offline: on the phone at once, queued, and sent when there is signal', async () => {
    const { db, cloud } = await openEditor('admin', { offline: true });
    await hold();
    await dragBy(0, 80);
    expect(await screen.findByText(editCopy.moved(CREEK.name))).toBeTruthy();
    expect(cloud.updateStand).toHaveBeenCalledTimes(1); // tried, no signal
    expect(await loadOutbox(db, ['stand'])).toHaveLength(1);
    const online = fakeClubApi({ ...PAID, admin: true, onRoster: true });
    await sendQueuedEdits(db, online, USER_ID, NOW + 1);
    const [, , sent] = online.updateStand.mock.calls[0]!;
    expect(sent.lat).toBeCloseTo(landing(0, 80).lat, 9);
    expect(await loadOutbox(db, ['stand'])).toEqual([]);
  });
});

describe('picking a stand up (hold to move, owner request 2026-12-05)', () => {
  it('opens its menu when let go without moving: Move, Edit and Delete', async () => {
    const { cloud } = await openEditor('admin');
    await hold();
    await fireEvent(creekMarker(), 'pressOut');
    expect(screen.getByText(STAND_MOVE.menu(CREEK.name))).toBeTruthy();
    for (const action of ['move', 'edit', 'delete'] as const)
      expect(screen.getByLabelText(STAND_MOVE.actions[action])).toBeTruthy();
    expect(cloud.updateStand).not.toHaveBeenCalled();
    // Close leaves it be.
    await fireEvent.press(screen.getByText(editCopy.close));
    expect(screen.queryByText(STAND_MOVE.menu(CREEK.name))).toBeNull();
  });

  it("opens the stand editor from the menu's Edit, and its confirm step from Delete", async () => {
    const { cloud } = await openEditor('admin');
    await hold();
    await fireEvent(creekMarker(), 'pressOut');
    await fireEvent.press(screen.getByLabelText(STAND_MOVE.actions.edit));
    expect(screen.getByDisplayValue(CREEK.name)).toBeTruthy();
    await fireEvent.press(screen.getByText(EDIT_PILL.cancel));

    await hold();
    await fireEvent(creekMarker(), 'pressOut');
    await fireEvent.press(screen.getByLabelText(STAND_MOVE.actions.delete));
    expect(screen.getByText(DELETE_CONFIRM.question('stand', CREEK.name))).toBeTruthy();
    expect(cloud.deleteStand).not.toHaveBeenCalled();
    await fireEvent.press(screen.getAllByLabelText(DELETE_CONFIRM.action('stand'))[0]!);
    await waitFor(() => expect(cloud.deleteStand).toHaveBeenCalledWith(CLUB_ID, CREEK.id));
  });
});

describe('picking a stand up (hold to move, owner request 2026-12-05)', () => {
  it("moves it from the menu's Move: Put at the cross, a tap on the map, or Cancel", async () => {
    const { cloud } = await openEditor('admin');
    // A screen reader's hold action opens the same menu.
    await mapReady();
    await act(() =>
      creekMarker().props.onAccessibilityAction({ nativeEvent: { actionName: 'longpress' } }),
    );
    await fireEvent.press(screen.getByLabelText(STAND_MOVE.actions.move));
    expect(screen.getByText(STAND_MOVE.title(CREEK.name))).toBeTruthy();
    expect(screen.getByText(STAND_MOVE.step)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(PUT_AT_CROSS));
    await waitFor(() => expect(cloud.updateStand).toHaveBeenCalledTimes(1));
    expectSentAt(cloud, 0, crossGround('peek'));
    expect(await screen.findByText(editCopy.moved(CREEK.name))).toBeTruthy();

    await fireEvent(creekMarker(), 'longPress');
    await fireEvent(creekMarker(), 'pressOut');
    await fireEvent.press(screen.getByLabelText(STAND_MOVE.actions.move));
    await tapMap([-90.003, 40.001]);
    await waitFor(() => expect(cloud.updateStand).toHaveBeenCalledTimes(2));
    expectSentAt(cloud, 1, { lat: 40.001, lon: -90.003 });

    await fireEvent(creekMarker(), 'longPress');
    await fireEvent(creekMarker(), 'pressOut');
    await fireEvent.press(screen.getByLabelText(STAND_MOVE.actions.move));
    await fireEvent.press(screen.getByText(EDIT_PILL.cancel));
    expect(screen.queryByText(STAND_MOVE.title(CREEK.name))).toBeNull();
    expect(cloud.updateStand).toHaveBeenCalledTimes(2);
  });

  it('leaves a drag to the map until the stand is picked up', async () => {
    await openEditor('admin');
    await mapReady();
    expect(claimsMove(creekMarker().parent!, 40, -60)).toBe(false);
    await hold();
    expect(claimsMove(creekMarker().parent!, 40, -60)).toBe(true);
  });

  it("opens the stand from a screen reader's activate, as a tap does", async () => {
    await openEditor('admin');
    await mapReady();
    await act(() =>
      creekMarker().props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }),
    );
    expect(screen.getByText(standEditTitle({ ...newStand(), id: CREEK.id }))).toBeTruthy();
  });
});

describe('picking a stand up (hold to move, owner request 2026-12-05)', () => {
  it('keeps a quick tap opening the stand, and picks nothing up while another edit is open', async () => {
    await openEditor('admin');
    await mapReady();
    await fireEvent.press(await screen.findByLabelText(editCopy.standMarker(CREEK.name)));
    expect(screen.getByText(standEditTitle({ ...newStand(), id: CREEK.id }))).toBeTruthy();
    // The other stands have no hold while Creek Stand is open.
    expect(
      screen.getByLabelText(editCopy.standMarker(RIDGE.name)).props.onLongPress,
    ).toBeUndefined();
  });
});

describe('Delete in the raised sheet (WP report)', () => {
  /** The sheet's words in the order they are laid out, top first. */
  const sheetWords = () =>
    screen.getAllByText(/./).map((node) => [node.props.children].flat().join(''));

  it.each([
    ['stand', editCopy.standHow.placed],
    ['zone', editCopy.lineHow.closed],
  ] as const)('puts Delete %s above the how-to, in view at half', async (noun, how) => {
    const PLOT = zone(101, { name: 'Food Plot', boundary: propertyLinePolygon(SQUARE) });
    await openEditor('admin', { zones: [PLOT] });
    if (noun === 'stand')
      await fireEvent.press(
        await screen.findByLabelText(editCopy.standMarker(stand(1, 'Creek Stand').name)),
      );
    else {
      await fireEvent.press(await screen.findByLabelText(EDIT_MENU.open.name));
      await fireEvent.press(screen.getByLabelText(EDIT_MENU.edit(PLOT.name)));
    }
    await raiseSheet();
    const words = sheetWords();
    const at = words.indexOf(DELETE_CONFIRM.action(noun));
    expect(at).toBeGreaterThanOrEqual(0);
    expect(at).toBeLessThan(words.indexOf(how));
  });
});

/** A saved area on the square in the middle of the editor's view. */
const PLOT = zone(101, { name: 'Food Plot', boundary: propertyLinePolygon(SQUARE) });
const PLOT_ROW = EDIT_MENU.edit(PLOT.name);
/** The club's property, around the editor's view: every zone here must lie in it. */
const HOME: LonLat[] = [
  [-90.01, 39.99],
  [-89.99, 39.99],
  [-89.99, 40.01],
  [-90.01, 40.01],
];
const ON_HOME = { boundary: propertyLinePolygon(HOME) };

/** Opens a saved area from its row in the resting sheet. */
async function openFromRow(name: string) {
  await fireEvent.press(await screen.findByLabelText(EDIT_MENU.open.name));
  await fireEvent.press(screen.getByLabelText(EDIT_MENU.edit(name)));
}

describe('zones', () => {
  it('draws a new zone with the corner tools, names it and saves it through the club API', async () => {
    const { cloud } = await openEditor('admin', ON_HOME);
    await fromMenu(editCopy.addZone);
    expect(screen.getByTestId('edit-pill')).toHaveProp('accessibilityLabel', 'Drawing zone');
    for (const corner of SQUARE) await tapMap(corner);
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
    expect(screen.getAllByTestId('corner')[0]).toHaveProp('accessibilityHint', 'Zone corners');
    await fireEvent.press(screen.getByLabelText('Corner 1 of 4, closes the shape'));
    // A new zone is offered the next free "Zone N"; Done with no name: the shared name rule, with
    // the name field brought into view.
    await raiseSheet();
    expect(screen.getByDisplayValue(suggestedZoneName([]))).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(ZONE_NAME_LABEL), '');
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    expect(await screen.findByText(ZONE_NAME_PROBLEM)).toBeTruthy();
    expect(cloud.createZone).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText(ZONE_NAME_LABEL), ' Bean Field ');
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    await waitFor(() =>
      expect(cloud.createZone).toHaveBeenCalledWith(CLUB_ID, {
        name: 'Bean Field',
        boundary: propertyLinePolygon(SQUARE),
        // Where it lies is the club's to work out (a property made offline has another id there).
        // The mesh id it has on this phone already (the shared rule), proposed to the club.
        id: expect.any(String),
        meshId: expect.any(Number),
      }),
    );
    expect(await screen.findByText(editCopy.saved('zone'))).toBeTruthy();
    // The new zone is in the resting sheet's list, ready to edit again.
    expect(
      screen.getByLabelText(EDIT_MENU.edit('Bean Field'), { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it('says what an open zone still needs, and offers no delete for a new one', async () => {
    const { cloud } = await openEditor('admin', ON_HOME);
    await fromMenu(editCopy.addZone);
    for (const corner of SQUARE.slice(0, 2)) await tapMap(corner);
    await raiseSheet();
    expect(screen.queryByText(DELETE_CONFIRM.action('zone'))).toBeNull();
    await fireEvent.changeText(screen.getByLabelText(ZONE_NAME_LABEL), 'Bean Field');
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    expect(await screen.findByText(/A zone needs at least 3 corners/)).toBeTruthy();
    expect(cloud.createZone).not.toHaveBeenCalled();
  });
});

describe('zones', () => {
  it('opens a saved area fitted to the open map, renames it and moves a corner', async () => {
    const { cloud } = await openEditor('admin', { ...ON_HOME, zones: [PLOT] });
    await mapReady();
    fakeCamera.fitBounds.mockClear();
    await openFromRow(PLOT.name);
    expect(fakeCamera.fitBounds).toHaveBeenCalledWith(polygonBounds(PLOT.boundary), {
      padding: expect.objectContaining({ top: expect.any(Number) }),
    });
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
    await raiseSheet();
    expect(screen.getByDisplayValue('Food Plot')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(ZONE_NAME_LABEL), 'Bean Field');
    await fireEvent.press(screen.getByLabelText('Corner 2 of 4'));
    await fireEvent.press(screen.getByLabelText(editCopy.moveToCross));
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    await waitFor(() => expect(cloud.updateZone).toHaveBeenCalled());
    const [clubId, id, sent] = cloud.updateZone.mock.calls[0]!;
    expect([clubId, id, sent.name]).toEqual([CLUB_ID, PLOT.id, 'Bean Field']);
    expect(sent.boundary).not.toEqual(PLOT.boundary);
    expect(cloud.createZone).not.toHaveBeenCalled();
  });

  it('opens a saved area from its name on the map (admins at rest)', async () => {
    await openEditor('admin', { ...ON_HOME, zones: [PLOT] });
    await mapReady();
    const name = await screen.findByLabelText(editCopy.zoneName(PLOT.name));
    expect(name).toHaveStyle({ minHeight: 48, minWidth: 48 });
    await fireEvent.press(name);
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
    // While editing, names are names only.
    expect(screen.queryByTestId('zone-button')).toBeNull();
  });
});

describe('zones', () => {
  it('deletes a saved area after a confirm step, and Keep it keeps it', async () => {
    const { cloud } = await openEditor('admin', { ...ON_HOME, zones: [PLOT] });
    await openFromRow(PLOT.name);
    await raiseSheet();
    await fireEvent.press(screen.getByLabelText(DELETE_CONFIRM.action('zone')));
    expect(screen.getByText(DELETE_CONFIRM.question('zone', PLOT.name))).toBeTruthy();
    await fireEvent.press(screen.getByText(DELETE_CONFIRM.keep));
    expect(screen.queryByText(DELETE_CONFIRM.question('zone', PLOT.name))).toBeNull();
    expect(cloud.deleteZone).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText(DELETE_CONFIRM.action('zone')));
    await fireEvent.press(screen.getAllByLabelText(DELETE_CONFIRM.action('zone'))[0]!);
    await waitFor(() => expect(cloud.deleteZone).toHaveBeenCalledWith(CLUB_ID, PLOT.id));
    expect(await screen.findByText(editCopy.deleted('zone'))).toBeTruthy();
    expect(screen.queryByLabelText(PLOT_ROW, { includeHiddenElements: true })).toBeNull();
  });
});

describe('zones', () => {
  it('moves the whole zone to the cross, far from where it was, keeping its acres (UAT 2026-12-05)', async () => {
    // A property that reaches where it goes: a zone must stay on one.
    const wide: LonLat[] = [
      [-92, 39.5],
      [-89.5, 39.5],
      [-89.5, 42],
      [-92, 42],
    ];
    const { cloud } = await openEditor('admin', {
      boundary: propertyLinePolygon(wide),
      zones: [PLOT],
    });
    await mapReady();
    await openFromRow(PLOT.name);
    // A closed shape has its move handle at its middle, a 48 px target named for what it moves.
    const handle = screen.getByTestId('shape-handle');
    expect(handle).toHaveStyle({ width: 48, height: 48 });
    expect(handle).toHaveProp('accessibilityLabel', shapeHandleLabel(DRAW_SUBJECTS.zone));
    // The map moved a long way (the hunter's own place), then Move shape to the cross.
    const far = { lon: -91.5, lat: 41.25 };
    await fireEvent(screen.getByTestId('map'), 'regionDidChange', {
      nativeEvent: { center: [far.lon, far.lat], zoom: VIEW.zoom, bearing: 0 },
    });
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.moveShape));
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    await waitFor(() => expect(cloud.updateZone).toHaveBeenCalled());
    const sent = cloud.updateZone.mock.calls[0]![2].boundary!;
    const cross = groundPoint(
      openMapCross(SIZE, sheetLayout(SIZE, 'peek', 'editor', false), { top: 0, left: 0 }),
      { ...VIEW, center: far },
      SIZE,
    );
    const [lon] = shapeCentre(SQUARE)!;
    const [movedLon, movedLat] = shapeCentre(polygonRings(sent)[0]!)!;
    expect(movedLon).toBeCloseTo(cross.lon, 6);
    expect(movedLat).toBeCloseTo(cross.lat, 6);
    expect(Math.abs(movedLon - lon)).toBeGreaterThan(1);
    expect(shapeAcres(sent)).toBeCloseTo(shapeAcres(PLOT.boundary), 2);
  });
});

describe('zones', () => {
  it('starts the zone over to draw it again, and Undo brings it back', async () => {
    await openEditor('admin', { ...ON_HOME, zones: [PLOT] });
    await openFromRow(PLOT.name);
    await raiseSheet();
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.clear));
    expect(screen.queryAllByTestId('corner')).toHaveLength(0);
    expect(screen.queryByTestId('shape-handle')).toBeNull();
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.undo));
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
    expect(screen.getByTestId('shape-handle')).toBeTruthy();
  });

  it('saves and deletes offline on the phone, queued for when there is signal', async () => {
    const { db } = await openEditor('admin', { ...ON_HOME, offline: true, zones: [PLOT] });
    await fromMenu(editCopy.addZone);
    // Beside the plot, not on it (zones never share ground).
    for (const [lon, lat] of SQUARE) await tapMap([lon + 0.005, lat]);
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.close));
    await raiseSheet();
    await fireEvent.changeText(screen.getByLabelText(ZONE_NAME_LABEL), 'Bean Field');
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    expect(await screen.findByText(editCopy.saved('zone'))).toBeTruthy();

    await openFromRow(PLOT.name);
    await raiseSheet();
    await fireEvent.press(screen.getByLabelText(DELETE_CONFIRM.action('zone')));
    await fireEvent.press(screen.getAllByLabelText(DELETE_CONFIRM.action('zone'))[0]!);
    expect(await screen.findByText(editCopy.deleted('zone'))).toBeTruthy();
    expect(await loadOutbox(db, ['zone'])).toHaveLength(2);
    expect(
      screen.getByLabelText(EDIT_MENU.edit('Bean Field'), { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.queryByLabelText(PLOT_ROW, { includeHiddenElements: true })).toBeNull();
  });
});

describe('zones', () => {
  it('refuses a zone off the property in the rule’s own words, and never sends it', async () => {
    const { cloud } = await openEditor('admin', { boundary: propertyLinePolygon(SQUARE) });
    await fromMenu(editCopy.addZone);
    // One corner on the property (so it is that property's zone), the rest off it.
    const crossing: LonLat[] = [
      [-90.002, 40.002],
      [-89.995, 40.002],
      [-89.995, 39.995],
      [-90.002, 39.995],
    ];
    for (const corner of crossing) await tapMap(corner);
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.close));
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    expect(
      await screen.findByText(zoneProblemWords({ problem: 'outsideProperty', name: 'Oak Ridge' }), {
        exact: false,
      }),
    ).toBeTruthy();
    expect(cloud.createZone).not.toHaveBeenCalled();
  });

  it("snaps a corner tapped near a neighbour's corner onto it, so zones meet without overlap", async () => {
    const { cloud } = await openEditor('admin', { ...ON_HOME, zones: [PLOT] });
    await fromMenu(editCopy.addZone);
    // About a metre off the plot's north-east corner, then a box east of it.
    const [east, north] = [SQUARE[1]![0], SQUARE[0]![1]];
    const corners: LonLat[] = [
      [east + 0.00001, north + 0.00001],
      [east + 0.003, north],
      [east + 0.003, north - 0.003],
      [east + 0.00001, north - 0.003],
    ];
    for (const corner of corners) await tapMap(corner);
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.close));
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    await waitFor(() => expect(cloud.createZone).toHaveBeenCalled());
    const sent = cloud.createZone.mock.calls[0]![1].boundary;
    expect(polygonRings(sent)[0]![0]).toEqual([east, north]);
  });
});

describe('zones', () => {
  it('flags a zone saved before the rule with Fix this zone, and keeps it', async () => {
    const OVER = zone(102, { name: 'Over', boundary: propertyLinePolygon(SQUARE) });
    await openEditor('admin', { ...ON_HOME, zones: [PLOT, OVER] });
    await fireEvent.press(await screen.findByLabelText(EDIT_MENU.open.name));
    expect(
      screen.getByText(fixThisZoneNote({ problem: 'overlapsZone', name: 'Over' }), {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(EDIT_MENU.edit('Over'), { includeHiddenElements: true }),
    ).toBeTruthy();
  });
});

describe('the open map (openMapInsets, as on the web)', () => {
  it('on a phone on its side puts the cross beside the side sheet, under the pill', () => {
    const map = { width: 734, height: 300 };
    const side = sheetLayout(map, 'peek', 'editor', true);
    const { x, y } = openMapCross(map, side, { top: 0, left: 0 });
    expect(x).toBeGreaterThan(side.rect.width);
    expect(y).toBeGreaterThan(PILL_BOTTOM);
    // Upright, above the sheet at its peek and its footer row.
    const upright = sheetLayout(SIZE, 'peek', 'editor', false);
    expect(openMapCross(SIZE, upright, { top: 0, left: 0 }).y).toBeLessThan(upright.rect.y);
  });
});

describe('accessibility', () => {
  it('keeps 48 px targets, spoken names and growing text at 200 % in every mode', async () => {
    setLargeText();
    const { view } = await openEditor('admin');
    await screen.findByLabelText(EDIT_MENU.open.name);
    expect(a11yProblems(view.container)).toEqual([]);
    await fromMenu(editCopy.addProperty);
    for (const corner of SQUARE) await tapMap(corner);
    expect(a11yProblems(view.container)).toEqual([]);
    await fireEvent.press(screen.getByText(EDIT_PILL.cancel));
    await fromMenu(editCopy.addStand);
    expect(a11yProblems(view.container)).toEqual([]);
    await fireEvent.press(screen.getByText(EDIT_PILL.cancel));
    await fromMenu(editCopy.addZone);
    for (const corner of SQUARE) await tapMap(corner);
    await raiseSheet();
    expect(a11yProblems(view.container)).toEqual([]);
  });
});

describe('opening on an editor (the screenshot mode shots)', () => {
  const pillTitle = () => screen.getByTestId('edit-pill').props.accessibilityLabel as string;
  const PLOT = zone(101, { name: 'Food Plot', boundary: propertyLinePolygon(SQUARE) });

  it('opens on the property, as a tap on its row does', async () => {
    await openEditor('admin', {
      boundary: propertyLinePolygon(SQUARE),
      opening: { kind: 'property' },
    });
    await waitFor(() => expect(pillTitle()).toBe(drawTitle(DRAW_SUBJECTS.property)));
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
  });

  it('opens on a new stand with Put at the cross, as Add stand does', async () => {
    await openEditor('admin', { opening: { kind: 'stand' } });
    await mapReady();
    await waitFor(() => expect(pillTitle()).toBe(standEditTitle(newStand())));
    expect(screen.getByLabelText(PUT_AT_CROSS)).toBeTruthy();
  });

  it('opens on a saved area by its name, as a tap on it does', async () => {
    await openEditor('admin', { zones: [PLOT], opening: { kind: 'zone', name: PLOT.name } });
    await waitFor(() => expect(pillTitle()).toBe(drawTitle(DRAW_SUBJECTS.zone)));
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
  });

  it('stays at rest with no opening, and for a member opens nothing', async () => {
    await openEditor('member', { opening: { kind: 'property' } });
    expect(await screen.findByText(editCopy.adminsOnly)).toBeTruthy();
    expect(screen.queryByTestId('edit-pill')).toBeNull();
  });
});

const LINE = propertyLinePolygon(SQUARE);
/** The view the editor's camera first rendered with. */
const opened = () =>
  fakeCamera.rendered.mock.calls.find((call) => call[0].initialViewState)![0].initialViewState as {
    bounds?: unknown;
    center?: unknown;
    zoom?: unknown;
  };
const mapStyle = () =>
  screen.getByTestId('map').props.mapStyle as {
    sources: Record<string, unknown>;
    layers: { id: string }[];
  };
const realFetch = global.fetch;
/** The public search services, answering as `answers` says; their requests are recorded. */
function services(answers: PlaceSearchAnswers) {
  const stand = placeSearchFetch(answers);
  global.fetch = jest.fn(stand.fetch) as unknown as typeof fetch;
  return stand.calls;
}

/**
 * The hooks every 'finding the land (UAT 2026-12-05: "How am I supposed to find my land on
 * this?")' group runs.
 */
function findingLandHooks() {
  beforeEach(() => {
    fakeCamera.rendered.mockClear();
    fakeCamera.fitBounds.mockClear();
    fakeCamera.flyTo.mockClear();
  });
  afterEach(() => {
    global.fetch = realFetch;
  });
}

describe('finding the land (UAT 2026-12-05: "How am I supposed to find my land on this?")', () => {
  findingLandHooks();

  it("opens on the club's ground with no fix: its property line", async () => {
    await openEditor('admin', { boundary: LINE });
    await screen.findByTestId('map');
    expect(opened().bounds).toEqual(polygonBounds(LINE));
    expect(screen.queryByText(FIND_YOUR_LAND.title)).toBeNull();
  });

  it('opens on the property line even with a fix, as the web club map does (UI Director 2026-12-06)', async () => {
    mockLocation.position = { lat: 32.84, lon: -83.63 };
    await openEditor('admin', { boundary: LINE });
    await screen.findByTestId('map');
    expect(opened().bounds).toEqual(polygonBounds(LINE));
    expect(fakeCamera.flyTo).not.toHaveBeenCalled();
  });

  it('opens on you when there is no ground and location is already allowed with a fix', async () => {
    mockLocation.position = { lat: 32.84, lon: -83.63 };
    await openEditor('admin', { stands: [] });
    await screen.findByTestId('map');
    expect(opened()).toEqual({ center: [-83.63, 32.84], zoom: CENTER_ON_ME_ZOOM });
    expect(mockLocation.locate).not.toHaveBeenCalled(); // it never asks
  });

  // UI review 2026-12-08: Find me moved the map but drew no one there.
  it('draws your dot, in its accuracy ring, where the phone found you', async () => {
    mockLocation.position = { lat: 32.84, lon: -83.63 };
    mockLocation.accuracy = 20;
    await openEditor('admin', { boundary: LINE });
    await screen.findByTestId('map');
    expect(screen.getByLabelText(yourAccessibilityLabel(false))).toBeTruthy();
    expect(screen.getByTestId('layer:your-accuracy-fill')).toBeTruthy();
  });
});

describe('finding the land (UAT 2026-12-05: "How am I supposed to find my land on this?")', () => {
  findingLandHooks();

  it('asks to find the land with no ground and no fix, never the whole US in silence', async () => {
    await openEditor('admin', { stands: [] });
    await screen.findByTestId('map');
    expect(opened()).toEqual(REGION_START);
    expect(screen.getByText(FIND_YOUR_LAND.title)).toBeTruthy();
    expect(screen.getByText(FIND_YOUR_LAND.line)).toBeTruthy();
    expect(screen.getByLabelText(PLACE_SEARCH_WORDS.field)).toBeTruthy();
    // Use my location asks (the first time) and flies there.
    mockLocation.locate.mockResolvedValue({ lat: MACON_GA.lat, lon: MACON_GA.lon });
    await fireEvent.press(screen.getByText(FIND_YOUR_LAND.useLocation));
    await waitFor(() =>
      expect(fakeCamera.flyTo).toHaveBeenCalledWith({
        center: [MACON_GA.lon, MACON_GA.lat],
        zoom: CENTER_ON_ME_ZOOM,
        ...MAP_RESET_CAMERA,
      }),
    );
    expect(screen.queryByText(FIND_YOUR_LAND.title)).toBeNull();
  });

  it('says so when location gives nothing, and Close puts it away', async () => {
    await openEditor('admin', { stands: [] });
    await fireEvent.press(await screen.findByText(FIND_YOUR_LAND.useLocation));
    expect(await screen.findByText(FIND_YOUR_LAND.noLocation)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(FIND_YOUR_LAND.dismiss));
    expect(screen.queryByText(FIND_YOUR_LAND.title)).toBeNull();
    // Search for a place, at rest, opens it again (without Use my location).
    await fireEvent.press(screen.getByLabelText(SEARCH_CONTROL));
    expect(
      screen.getByText(PLACE_SEARCH_WORDS.label, { includeHiddenElements: true }),
    ).toBeTruthy();
  });
});

describe('finding the land (UAT 2026-12-05: "How am I supposed to find my land on this?")', () => {
  findingLandHooks();

  it('searches public services from the phone, lists what it found and flies to a pick', async () => {
    const calls = services({
      gnis: [MACON_GA],
      counties: [BIBB_COUNTY],
    });
    await openEditor('admin', { stands: [] });
    await fireEvent.changeText(await screen.findByLabelText(PLACE_SEARCH_WORDS.field), 'Macon');
    await fireEvent.press(screen.getByLabelText(PLACE_SEARCH_WORDS.submit));
    expect(await screen.findByText('Macon')).toBeTruthy();
    expect(screen.getByText('Bibb County, GA')).toBeTruthy();
    expect(screen.getByText('Bibb County')).toBeTruthy();
    // Public USGS services only: never the club API.
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((url) => url.startsWith('https://carto.nationalmap.gov/'))).toBe(true);
    await fireEvent.press(screen.getByText('Macon'));
    expect(fakeCamera.flyTo).toHaveBeenCalledWith({
      center: [MACON_GA.lon, MACON_GA.lat],
      zoom: PLACE_TILE_ZOOM.place - TILE_ZOOM_OFFSET,
      ...MAP_RESET_CAMERA,
    });
    expect(screen.queryByTestId('place-search')).toBeNull();
    // A county fills the map.
    await fireEvent.press(screen.getByLabelText(SEARCH_CONTROL));
    await fireEvent.changeText(screen.getByLabelText(PLACE_SEARCH_WORDS.field), 'Bibb County');
    await fireEvent.press(screen.getByLabelText(PLACE_SEARCH_WORDS.submit));
    await fireEvent.press(await screen.findByText('Bibb County'));
    expect(fakeCamera.fitBounds.mock.calls.at(-1)![0]).toEqual(BIBB_COUNTY.bounds);
  });

  it('says search needs signal offline, and when nothing was found', async () => {
    services({ offline: true });
    await openEditor('admin', { stands: [] });
    const field = await screen.findByLabelText(PLACE_SEARCH_WORDS.field);
    await fireEvent.changeText(field, 'Macon');
    await fireEvent.press(screen.getByLabelText(PLACE_SEARCH_WORDS.submit));
    expect(await screen.findByText(PLACE_SEARCH_WORDS.offline)).toBeTruthy();
    services({});
    await fireEvent.press(screen.getByLabelText(PLACE_SEARCH_WORDS.submit));
    expect(await screen.findByText(PLACE_SEARCH_WORDS.none('Macon'))).toBeTruthy();
  });
});

describe('finding the land (UAT 2026-12-05: "How am I supposed to find my land on this?")', () => {
  findingLandHooks();

  it('opens on Hybrid with place names, and offers the shared layer picker', async () => {
    await openEditor('admin', { boundary: LINE });
    await screen.findByTestId('map');
    // Hunt Hybrid: the aerial with the state and county lines and the names of places over it.
    expect(Object.keys(mapStyle().sources)).toContain(BASEMAPS.aerial.source);
    expect(mapStyle().layers.map((l: { id: string }) => l.id)).toContain('labels-place');
    await fireEvent.press(screen.getByLabelText(CONTROL_LABELS.layers));
    const hybrid = screen.getByLabelText(BASEMAP_LAYERS.hybrid.label);
    expect(hybrid.props.accessibilityState).toMatchObject({ selected: true });
    // The editor always draws its stands and zones, and has no hunters or wind.
    expect(screen.getByText('Places and boundaries')).toBeTruthy();
    expect(screen.queryByText('Hunters checked in')).toBeNull();
    expect(screen.queryByText('Wind and your scent')).toBeNull();
    await fireEvent.press(screen.getByLabelText(BASEMAP_LAYERS.topo.label));
    expect(Object.keys(mapStyle().sources)).not.toContain(BASEMAPS.aerial.source);
    // Reset to default is the club map's Hybrid.
    await fireEvent.press(screen.getByText(RESET_LAYERS));
    expect(Object.keys(mapStyle().sources)).toContain(BASEMAPS.aerial.source);
    expect(CLUB_MAP_LAYER_CHOICES.basemap).toBe('hybrid');
  });

  it('resets to the ground with Find me / Reset, north up and flat', async () => {
    await openEditor('admin', { boundary: LINE });
    await screen.findByTestId('map');
    fakeCamera.fitBounds.mockClear();
    await fireEvent.press(screen.getByLabelText(CONTROL_LABELS.reset));
    const [bounds, options] = fakeCamera.fitBounds.mock.calls.at(-1)!;
    expect(bounds).toEqual(polygonBounds(LINE));
    expect(options).toMatchObject(MAP_RESET_CAMERA);
    // With no fix it then looks for you, as Find me did.
    expect(mockLocation.locate).toHaveBeenCalled();
  });

  it('hides its icon group while editing, as the web does', async () => {
    await openEditor('admin', { boundary: LINE });
    expect(await screen.findByLabelText(CONTROL_LABELS.layers)).toBeTruthy();
    await fromMenu(EDIT_MENU.addStand);
    expect(screen.queryByLabelText(CONTROL_LABELS.layers)).toBeNull();
  });
});
