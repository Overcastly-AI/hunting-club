// The club map editor in the app (club admins only): drawing the property line and placing,
// moving and renaming stands, on an in-memory database, a fake club API and a stand-in map.
import {
  AREA_NAME_LABEL,
  AREA_NAME_PROBLEM,
  DELETE_CONFIRM,
  DRAW_SUBJECTS,
  DRAW_TOOLS,
  drawTitle,
  EDIT_MENU,
  EDIT_PILL,
  polygonBounds,
  polygonRings,
  type Area,
  PUT_AT_CROSS,
  STAND_PLACE_STEP,
  STAND_PROBLEMS,
  STAND_TYPE_LABELS,
  propertyLinePolygon,
  shapeAcres,
  shapeCentre,
  shapeHandleLabel,
  standEditTitle,
  newStand,
} from '@huntclub/shared';
import { mapChrome, sheetLayout, uiThemes, type SheetDetent } from '@huntclub/design';
import { TEST_SQUARE } from '@huntclub/shared/testing';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ChevronRight } from 'lucide-react-native';
import { StyleSheet, Text } from 'react-native';

import { groundPoint } from '../../../map/geo';
import { iconsOf } from '../../../test-utils/icons';
import { fakeCamera } from '../../../test-utils/fakeMapLibre';
import { a11yProblems, setLargeText } from '../../../test-utils/a11yAudit';
import { clubWrapper } from '../../../test-utils/clubFixture';
import {
  area,
  CLUB_ID,
  clubJoinUrl,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
  stand,
} from '../../../test-utils/fakeClubApi';
import { ClubSection } from '../../ClubSection';
import { useClub } from '../../ClubProvider';
import { sendQueuedEdits } from '../../edits';
import { NOT_KEPT, REFUSAL_DISMISS } from '../../refusals';
import { TONES } from '../../../ui/tones';
import { loadOutbox } from '../../outbox';
import { joinClubFromLink, syncClub } from '../../sync';
import { ClubMapEditor, type EditorOpening } from '../ClubMapEditor';
import { openMapCross } from '../ShapeTools';
import { editCopy } from '../copy';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

const NOW = Date.parse('2026-12-02T12:00:00Z');
const PAID = { featuresUntil: '2027-09-01T00:00:00.000Z' };
type LonLat = [number, number];
const SQUARE: LonLat[] = TEST_SQUARE;
const SIZE = { width: 390, height: 844 };
const VIEW = { center: { lon: -90.002, lat: 40.002 }, zoom: 16, bearing: 0 };

/**
 * A phone that synced CLUB_ID (with `areas`) as `role`, then opens the editor with the club API
 * (signed in): online unless `offline`; `demoted`: the club has made the admin a member since.
 */
async function openEditor(
  role: 'admin' | 'member',
  {
    offline = false,
    areas = [],
    opening,
    demoted = false,
  }: { offline?: boolean; areas?: Area[]; opening?: EditorOpening; demoted?: boolean } = {},
) {
  const admin = role === 'admin';
  const cloud = fakeClubApi({ ...PAID, admin: admin && !demoted, offline, areas });
  const synced = fakeClubApi({ ...PAID, admin, areas });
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
async function fromMenu(item: string) {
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
    expect(screen.queryByText(editCopy.drawLine, hidden)).toBeNull();
    expect(screen.queryByText(editCopy.addStand, hidden)).toBeNull();
    expect(screen.queryByText(editCopy.addArea, hidden)).toBeNull();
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

describe('the property line', () => {
  it('draws corners with map taps, closes on the first corner and saves through the club API', async () => {
    const { cloud } = await openEditor('admin');
    await fromMenu(editCopy.drawLine);
    for (const corner of SQUARE) await tapMap(corner);
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
    // Every corner takes a 48 px tap.
    for (const corner of screen.getAllByTestId('corner')) {
      expect(corner).toHaveStyle({ width: 48, height: 48 });
    }
    await fireEvent.press(screen.getByLabelText('Corner 1 of 4, closes the shape'));
    expect(screen.getByText(/^4 corners, \d+ acres$/)).toBeTruthy();
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    await waitFor(() =>
      expect(cloud.updateClub).toHaveBeenCalledWith(CLUB_ID, {
        boundary: propertyLinePolygon(SQUARE),
      }),
    );
    expect(await screen.findByText(editCopy.saved('property line', 'sent'))).toBeTruthy();
    expect(screen.getByText(editCopy.editLine, { includeHiddenElements: true })).toBeTruthy();
  });

  it('removes a selected corner, undoes, and says what an open line still needs', async () => {
    const { cloud } = await openEditor('admin');
    await fromMenu(editCopy.drawLine);
    for (const corner of SQUARE) await tapMap(corner);
    await fireEvent.press(screen.getByLabelText('Corner 2 of 4'));
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.remove));
    expect(screen.getAllByTestId('corner')).toHaveLength(3);
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.undo));
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    expect(await screen.findByText(/Close the shape to save it/)).toBeTruthy();
    expect(cloud.updateClub).not.toHaveBeenCalled();
  });

  it('adds a corner and moves the selected one at the cross', async () => {
    await openEditor('admin');
    await fromMenu(editCopy.drawLine);
    await mapReady();
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.add));
    expect(screen.getAllByTestId('corner')).toHaveLength(1);
    await tapMap(SQUARE[0]!);
    await fireEvent.press(screen.getByLabelText('Corner 2 of 2'));
    await fireEvent.press(screen.getByLabelText(editCopy.moveToCross));
    expect(screen.getAllByTestId('corner')).toHaveLength(2);
  });

  it('cancels without saving', async () => {
    const { cloud } = await openEditor('admin');
    await fromMenu(editCopy.drawLine);
    for (const corner of SQUARE) await tapMap(corner);
    await fireEvent.press(screen.getByText(EDIT_PILL.cancel));
    expect(screen.queryAllByTestId('corner')).toHaveLength(0);
    expect(screen.getByText(editCopy.drawLine, { includeHiddenElements: true })).toBeTruthy();
    expect(cloud.updateClub).not.toHaveBeenCalled();
  });

  it('saves offline on the phone and queues the line for when there is signal', async () => {
    const { db } = await openEditor('admin', { offline: true });
    await fromMenu(editCopy.drawLine);
    for (const corner of SQUARE) await tapMap(corner);
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.close));
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    expect(await screen.findByText(editCopy.saved('property line', 'queued'))).toBeTruthy();
    expect(await loadOutbox(db, ['propertyLine'])).toHaveLength(1);
    // The saved line is the one the editor now opens to edit.
    await fromMenu(editCopy.editLine);
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
  });
});

describe('a change the club refuses', () => {
  it('says what did not save and why, in the warning note with OK, not as saved', async () => {
    const { cloud, db } = await openEditor('admin', { demoted: true });
    await fromMenu(editCopy.drawLine);
    for (const corner of SQUARE) await tapMap(corner);
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.close));
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    const title = await screen.findByText('Property line not saved');
    expect(cloud.updateClub).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText(`Only club admins can change the property line. ${NOT_KEPT}`),
    ).toBeTruthy();
    expect(screen.queryByText(editCopy.saved('property line', 'sent'))).toBeNull();
    expect(screen.queryByText(editCopy.saved('property line', 'queued'))).toBeNull();
    // In the theme's warning tone (never red), spoken when it appears.
    const { colors } = uiThemes.dark;
    expect(StyleSheet.flatten(title.props.style).color).toBe(colors[TONES.warning.color]);
    // Discarded, not queued to try again.
    expect(await loadOutbox(db, ['propertyLine'])).toEqual([]);
    await fireEvent.press(screen.getByLabelText(REFUSAL_DISMISS.spoken('Property line not saved')));
    await waitFor(() => expect(screen.queryByText('Property line not saved')).toBeNull());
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
    expect(await screen.findByText(editCopy.saved('stand', 'sent'))).toBeTruthy();
  });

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

  describe('deleting a saved stand', () => {
    const CREEK = stand(1, 'Creek Stand');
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
      expect(await screen.findByText(editCopy.deleted('stand', 'sent'))).toBeTruthy();
    });

    it('is gone from the map and from check-in at once', async () => {
      await openEditor('admin', { offline: true });
      await waitFor(() => expect(radioStands()).toBe('Creek Stand, Ridge Ladder'));
      await openCreek();
      await confirmDelete();
      expect(await screen.findByText(editCopy.deleted('stand', 'queued'))).toBeTruthy();
      expect(screen.queryByLabelText(editCopy.standMarker(CREEK.name))).toBeNull();
      expect(screen.getByLabelText(editCopy.standMarker('Ridge Ladder'))).toBeTruthy();
      // The Map tab's open stands and check-in's stand list are drawn from this one list.
      expect(radioStands()).toBe('Ridge Ladder');
    });

    it('deletes offline on the phone, queued, then sends it when there is signal', async () => {
      const { db, cloud } = await openEditor('admin', { offline: true });
      await openCreek();
      await confirmDelete();
      expect(await screen.findByText(editCopy.deleted('stand', 'queued'))).toBeTruthy();
      expect(cloud.deleteStand).toHaveBeenCalledTimes(1); // tried, no signal
      expect(await loadOutbox(db, ['stand'])).toHaveLength(1);

      const online = fakeClubApi({ ...PAID, admin: true, onRoster: true });
      await sendQueuedEdits(db, online, NOW + 1);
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
      expect(screen.queryByText(editCopy.deleted('stand', 'sent'))).toBeNull();
      expect(await loadOutbox(db, ['stand'])).toEqual([]);
    });
  });
});

describe('Delete in the raised sheet (WP report)', () => {
  /** The sheet's words in the order they are laid out, top first. */
  const sheetWords = () =>
    screen.getAllByText(/./).map((node) => [node.props.children].flat().join(''));

  it.each([
    ['stand', editCopy.standHow.placed],
    ['area', editCopy.lineHow.closed],
  ] as const)('puts Delete %s above the how-to, in view at half', async (noun, how) => {
    const PLOT = area(101, { name: 'Food Plot', boundary: propertyLinePolygon(SQUARE) });
    await openEditor('admin', { areas: [PLOT] });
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

describe('areas', () => {
  /** A saved area on the square in the middle of the editor's view. */
  const PLOT = area(101, { name: 'Food Plot', boundary: propertyLinePolygon(SQUARE) });
  const PLOT_ROW = EDIT_MENU.edit(PLOT.name);

  /** Opens a saved area from its row in the resting sheet. */
  async function openFromRow(name: string) {
    await fireEvent.press(await screen.findByLabelText(EDIT_MENU.open.name));
    await fireEvent.press(screen.getByLabelText(EDIT_MENU.edit(name)));
  }

  it('draws a new area with the corner tools, names it and saves it through the club API', async () => {
    const { cloud } = await openEditor('admin');
    await fromMenu(editCopy.addArea);
    expect(screen.getByTestId('edit-pill')).toHaveProp('accessibilityLabel', 'Drawing area');
    for (const corner of SQUARE) await tapMap(corner);
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
    expect(screen.getAllByTestId('corner')[0]).toHaveProp('accessibilityHint', 'Area corners');
    await fireEvent.press(screen.getByLabelText('Corner 1 of 4, closes the shape'));
    // Done with no name: the shared name rule, with the name field brought into view.
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    expect(await screen.findByText(AREA_NAME_PROBLEM)).toBeTruthy();
    expect(cloud.createArea).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText(AREA_NAME_LABEL), ' Bean Field ');
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    await waitFor(() =>
      expect(cloud.createArea).toHaveBeenCalledWith(CLUB_ID, {
        name: 'Bean Field',
        boundary: propertyLinePolygon(SQUARE),
        // The mesh id it has on this phone already (the shared rule), proposed to the club.
        meshId: expect.any(Number),
      }),
    );
    expect(await screen.findByText(editCopy.saved('area', 'sent'))).toBeTruthy();
    // The new area is in the resting sheet's list, ready to edit again.
    expect(
      screen.getByLabelText(EDIT_MENU.edit('Bean Field'), { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it('says what an open area still needs, and offers no delete for a new one', async () => {
    const { cloud } = await openEditor('admin');
    await fromMenu(editCopy.addArea);
    for (const corner of SQUARE.slice(0, 2)) await tapMap(corner);
    await raiseSheet();
    expect(screen.queryByText(DELETE_CONFIRM.action('area'))).toBeNull();
    await fireEvent.changeText(screen.getByLabelText(AREA_NAME_LABEL), 'Bean Field');
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    expect(await screen.findByText(/An area needs at least 3 corners/)).toBeTruthy();
    expect(cloud.createArea).not.toHaveBeenCalled();
  });

  it('opens a saved area fitted to the open map, renames it and moves a corner', async () => {
    const { cloud } = await openEditor('admin', { areas: [PLOT] });
    await mapReady();
    fakeCamera.fitBounds.mockClear();
    await openFromRow(PLOT.name);
    expect(fakeCamera.fitBounds).toHaveBeenCalledWith(polygonBounds(PLOT.boundary), {
      padding: expect.objectContaining({ top: expect.any(Number) }),
    });
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
    await raiseSheet();
    expect(screen.getByDisplayValue('Food Plot')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(AREA_NAME_LABEL), 'Bean Field');
    await fireEvent.press(screen.getByLabelText('Corner 2 of 4'));
    await fireEvent.press(screen.getByLabelText(editCopy.moveToCross));
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    await waitFor(() => expect(cloud.updateArea).toHaveBeenCalled());
    const [clubId, id, sent] = cloud.updateArea.mock.calls[0]!;
    expect([clubId, id, sent.name]).toEqual([CLUB_ID, PLOT.id, 'Bean Field']);
    expect(sent.boundary).not.toEqual(PLOT.boundary);
    expect(cloud.createArea).not.toHaveBeenCalled();
  });

  it('opens a saved area from its name on the map (admins at rest)', async () => {
    await openEditor('admin', { areas: [PLOT] });
    await mapReady();
    const name = await screen.findByLabelText(editCopy.areaName(PLOT.name));
    expect(name).toHaveStyle({ minHeight: 48, minWidth: 48 });
    await fireEvent.press(name);
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
    // While editing, names are names only.
    expect(screen.queryByTestId('area-button')).toBeNull();
  });

  it('deletes a saved area after a confirm step, and Keep it keeps it', async () => {
    const { cloud } = await openEditor('admin', { areas: [PLOT] });
    await openFromRow(PLOT.name);
    await raiseSheet();
    await fireEvent.press(screen.getByLabelText(DELETE_CONFIRM.action('area')));
    expect(screen.getByText(DELETE_CONFIRM.question('area', PLOT.name))).toBeTruthy();
    await fireEvent.press(screen.getByText(DELETE_CONFIRM.keep));
    expect(screen.queryByText(DELETE_CONFIRM.question('area', PLOT.name))).toBeNull();
    expect(cloud.deleteArea).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText(DELETE_CONFIRM.action('area')));
    await fireEvent.press(screen.getAllByLabelText(DELETE_CONFIRM.action('area'))[0]!);
    await waitFor(() => expect(cloud.deleteArea).toHaveBeenCalledWith(CLUB_ID, PLOT.id));
    expect(await screen.findByText(editCopy.deleted('area', 'sent'))).toBeTruthy();
    expect(screen.queryByLabelText(PLOT_ROW, { includeHiddenElements: true })).toBeNull();
  });

  it('moves the whole area to the cross, far from where it was, keeping its acres (UAT 2026-12-05)', async () => {
    const { cloud } = await openEditor('admin', { areas: [PLOT] });
    await mapReady();
    await openFromRow(PLOT.name);
    // A closed shape has its move handle at its middle, a 48 px target named for what it moves.
    const handle = screen.getByTestId('shape-handle');
    expect(handle).toHaveStyle({ width: 48, height: 48 });
    expect(handle).toHaveProp('accessibilityLabel', shapeHandleLabel(DRAW_SUBJECTS.area));
    // The map moved a long way (the hunter's own place), then Move shape to the cross.
    const far = { lon: -91.5, lat: 41.25 };
    await fireEvent(screen.getByTestId('map'), 'regionDidChange', {
      nativeEvent: { center: [far.lon, far.lat], zoom: VIEW.zoom, bearing: 0 },
    });
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.moveShape));
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    await waitFor(() => expect(cloud.updateArea).toHaveBeenCalled());
    const sent = cloud.updateArea.mock.calls[0]![2].boundary!;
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

  it('starts the area over to draw it again, and Undo brings it back', async () => {
    await openEditor('admin', { areas: [PLOT] });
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
    const { db } = await openEditor('admin', { offline: true, areas: [PLOT] });
    await fromMenu(editCopy.addArea);
    for (const corner of SQUARE) await tapMap(corner);
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.close));
    await raiseSheet();
    await fireEvent.changeText(screen.getByLabelText(AREA_NAME_LABEL), 'Bean Field');
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    expect(await screen.findByText(editCopy.saved('area', 'queued'))).toBeTruthy();

    await openFromRow(PLOT.name);
    await raiseSheet();
    await fireEvent.press(screen.getByLabelText(DELETE_CONFIRM.action('area')));
    await fireEvent.press(screen.getAllByLabelText(DELETE_CONFIRM.action('area'))[0]!);
    expect(await screen.findByText(editCopy.deleted('area', 'queued'))).toBeTruthy();
    expect(await loadOutbox(db, ['area'])).toHaveLength(2);
    expect(
      screen.getByLabelText(EDIT_MENU.edit('Bean Field'), { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.queryByLabelText(PLOT_ROW, { includeHiddenElements: true })).toBeNull();
  });
});

describe('the open map (openMapInsets, as on the web)', () => {
  it('on a phone on its side puts the cross beside the side sheet, under the pill', () => {
    const map = { width: 734, height: 300 };
    const side = sheetLayout(map, 'peek', 'editor', true);
    const { x, y } = openMapCross(map, side, { top: 0, left: 0 });
    expect(x).toBeGreaterThan(side.rect.width);
    expect(y).toBeGreaterThan(mapChrome.inset + mapChrome.pill.height);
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
    await fromMenu(editCopy.drawLine);
    for (const corner of SQUARE) await tapMap(corner);
    expect(a11yProblems(view.container)).toEqual([]);
    await fireEvent.press(screen.getByText(EDIT_PILL.cancel));
    await fromMenu(editCopy.addStand);
    expect(a11yProblems(view.container)).toEqual([]);
    await fireEvent.press(screen.getByText(EDIT_PILL.cancel));
    await fromMenu(editCopy.addArea);
    for (const corner of SQUARE) await tapMap(corner);
    await raiseSheet();
    expect(a11yProblems(view.container)).toEqual([]);
  });
});

describe('opening on an editor (the screenshot mode shots)', () => {
  const pillTitle = () => screen.getByTestId('edit-pill').props.accessibilityLabel as string;
  const PLOT = area(101, { name: 'Food Plot', boundary: propertyLinePolygon(SQUARE) });

  it('opens on the property line, as Edit property line does', async () => {
    await openEditor('admin', { opening: { kind: 'line' } });
    await waitFor(() => expect(pillTitle()).toBe(drawTitle(DRAW_SUBJECTS.line)));
  });

  it('opens on a new stand with Put at the cross, as Add stand does', async () => {
    await openEditor('admin', { opening: { kind: 'stand' } });
    await mapReady();
    await waitFor(() => expect(pillTitle()).toBe(standEditTitle(newStand())));
    expect(screen.getByLabelText(PUT_AT_CROSS)).toBeTruthy();
  });

  it('opens on a saved area by its name, as a tap on it does', async () => {
    await openEditor('admin', { areas: [PLOT], opening: { kind: 'area', name: PLOT.name } });
    await waitFor(() => expect(pillTitle()).toBe(drawTitle(DRAW_SUBJECTS.area)));
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
  });

  it('stays at rest with no opening, and for a member opens nothing', async () => {
    await openEditor('member', { opening: { kind: 'line' } });
    expect(await screen.findByText(editCopy.adminsOnly)).toBeTruthy();
    expect(screen.queryByTestId('edit-pill')).toBeNull();
  });
});
