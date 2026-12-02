// The club map editor in the app (club admins only): drawing the property line and placing,
// moving and renaming stands, on an in-memory database, a fake club API and a stand-in map.
import {
  DRAW_TOOLS,
  EDIT_PILL,
  PUT_AT_CROSS,
  STAND_PROBLEMS,
  STAND_TYPE_LABELS,
  propertyLinePolygon,
} from '@huntclub/shared';
import { mapChrome } from '@huntclub/design';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { groundPoint } from '../../../map/geo';
import { a11yProblems, setLargeText } from '../../../test-utils/a11yAudit';
import { clubWrapper } from '../../../test-utils/clubFixture';
import {
  CLUB_ID,
  clubJoinUrl,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
  stand,
} from '../../../test-utils/fakeClubApi';
import { ClubSection } from '../../ClubSection';
import { loadOutbox } from '../../outbox';
import { joinClubFromLink, syncClub } from '../../sync';
import { ClubMapEditor } from '../ClubMapEditor';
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
/** About a quarter mile on a side at 40° N, clockwise from the north-west. */
const SQUARE: LonLat[] = [
  [-90.004, 40.004],
  [-90, 40.004],
  [-90, 40],
  [-90.004, 40],
];
const SIZE = { width: 390, height: 844 };
const VIEW = { center: { lon: -90.002, lat: 40.002 }, zoom: 16, bearing: 0 };

/**
 * A phone that synced CLUB_ID as `role`, then opens the editor with `cloud` as its club API
 * (signed in): the admin's online API unless a test says otherwise.
 */
async function openEditor(
  role: 'admin' | 'member',
  cloud = fakeClubApi({ ...PAID, admin: role === 'admin' }),
) {
  const synced = fakeClubApi({ ...PAID, admin: role === 'admin' });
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
    wrap(<ClubMapEditor clubId={CLUB_ID} onClose={onClose} now={() => NOW} />),
  );
  return { db, cloud, onClose, view };
}

/** The map has laid out and reported where it looks (the cross and drags need both). */
async function mapReady() {
  await fireEvent(screen.getByTestId('club-map-editor'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, ...SIZE } },
  });
  await fireEvent(await screen.findByTestId('map'), 'regionDidChange', {
    nativeEvent: { center: [VIEW.center.lon, VIEW.center.lat], zoom: VIEW.zoom, bearing: 0 },
  });
}

const tapMap = (at: LonLat) =>
  fireEvent(screen.getByTestId('map'), 'press', { nativeEvent: { lngLat: at, point: [0, 0] } });

/** Where the cross is on the ground: the middle of the map between the pill and the plate. */
const crossGround = () =>
  groundPoint(
    { x: SIZE.width / 2, y: (mapChrome.inset + mapChrome.pill.height + SIZE.height) / 2 },
    VIEW,
    SIZE,
  );

describe('who sees it', () => {
  it('gives a member no way to edit, on the Club tab or the editor', async () => {
    await openEditor('member');
    expect(await screen.findByText(editCopy.adminsOnly)).toBeTruthy();
    expect(screen.queryByText(editCopy.drawLine)).toBeNull();
    expect(screen.queryByText(editCopy.addStand)).toBeNull();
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
    expect(await screen.findByRole('button', { name: new RegExp(editCopy.entry) })).toBeTruthy();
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
    await fireEvent.press(await screen.findByText(editCopy.drawLine));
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
    expect(screen.getByText(editCopy.editLine)).toBeTruthy();
  });

  it('removes a selected corner, undoes, and says what an open line still needs', async () => {
    const { cloud } = await openEditor('admin');
    await fireEvent.press(await screen.findByText(editCopy.drawLine));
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
    await fireEvent.press(await screen.findByText(editCopy.drawLine));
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
    await fireEvent.press(await screen.findByText(editCopy.drawLine));
    for (const corner of SQUARE) await tapMap(corner);
    await fireEvent.press(screen.getByText(EDIT_PILL.cancel));
    expect(screen.queryAllByTestId('corner')).toHaveLength(0);
    expect(screen.getByText(editCopy.drawLine)).toBeTruthy();
    expect(cloud.updateClub).not.toHaveBeenCalled();
  });

  it('saves offline on the phone and queues the line for when there is signal', async () => {
    const { db } = await openEditor('admin', fakeClubApi({ ...PAID, admin: true, offline: true }));
    await fireEvent.press(await screen.findByText(editCopy.drawLine));
    for (const corner of SQUARE) await tapMap(corner);
    await fireEvent.press(screen.getByLabelText(DRAW_TOOLS.close));
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    expect(await screen.findByText(editCopy.saved('property line', 'queued'))).toBeTruthy();
    expect(await loadOutbox(db, ['propertyLine'])).toHaveLength(1);
    // The saved line is the one the editor now opens to edit.
    await fireEvent.press(screen.getByText(editCopy.editLine));
    expect(screen.getAllByTestId('corner')).toHaveLength(4);
  });
});

describe('stands', () => {
  it('adds a stand at the cross, named and typed, as on the web', async () => {
    const { cloud } = await openEditor('admin');
    await fireEvent.press(await screen.findByText(editCopy.addStand));
    await mapReady();
    // Done before it has a place says where to put it, and sends nothing.
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    expect(await screen.findByText(STAND_PROBLEMS.place)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(PUT_AT_CROSS));
    expect(screen.getByTestId('stand-draft')).toBeTruthy();
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    expect(await screen.findByText(STAND_PROBLEMS.name)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(editCopy.standName), 'Field Blind');
    await fireEvent.press(screen.getByLabelText(STAND_TYPE_LABELS.ground_blind));
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    const at = crossGround();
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

describe('accessibility', () => {
  it('keeps 48 px targets, spoken names and growing text at 200 % in every mode', async () => {
    setLargeText();
    const { view } = await openEditor('admin');
    await screen.findByText(editCopy.drawLine);
    expect(a11yProblems(view.container)).toEqual([]);
    await fireEvent.press(screen.getByText(editCopy.drawLine));
    for (const corner of SQUARE) await tapMap(corner);
    expect(a11yProblems(view.container)).toEqual([]);
    await fireEvent.press(screen.getByText(EDIT_PILL.cancel));
    await fireEvent.press(screen.getByText(editCopy.addStand));
    expect(a11yProblems(view.container)).toEqual([]);
  });
});
