// The club map editor's test setup: a phone that synced the club opens the editor on an in-memory
// database, a fake club API and a stand-in map; and the taps and drags on it.
import {
  EDIT_MENU,
  type Zone,
  type Polygon,
  type Stand,
  propertyLinePolygon,
  ClubApiRequestError,
} from '@huntclub/shared';
import { sheetLayout, type SheetDetent } from '@huntclub/design';
import { TEST_SQUARE } from '@huntclub/shared/testing';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { Text } from 'react-native';

import { groundPoint } from '../map/geo';
import { clubWrapper } from './clubFixture';
import { zone, CLUB_ID, fakeClubApi, fakeSession, memorySecureStorage, stand } from './fakeClubApi';
import { clubJoinUrl } from './joinLinks';
import { useClub } from '../club/ClubProvider';
import { joinClubFromLink, syncClub } from '../club/sync';
import { ClubMapEditor, type EditorOpening } from '../club/edit/ClubMapEditor';
import { openMapCross } from '../club/edit/ShapeTools';
import { warmUpHooks } from './warmUp';

export const NOW = Date.parse('2026-12-02T12:00:00Z');
export const PAID = { featuresUntil: '2027-09-01T00:00:00.000Z' };
export type LonLat = [number, number];
export const SQUARE: LonLat[] = TEST_SQUARE;
export const SIZE = { width: 390, height: 844 };
export const VIEW = { center: { lon: -90.002, lat: 40.002 }, zoom: 16, bearing: 0 };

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
export async function openEditor(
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
  await joinClubFromLink(db, memorySecureStorage(), {
    url: clubJoinUrl(),
    profile: { displayName: 'Max', initials: 'MX' },
    now: NOW,
  });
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

/** The file's editor drawn once before its tests, an admin's on the property (warmUpHooks). */
export const warmEditorHooks = () =>
  warmUpHooks(async () => (await openEditor('admin', ON_HOME)).view);

/**
 * The club's stands as the radio has them: the one list the Map tab's open stands and check-in's
 * stand list are drawn from (RadioServices, from ClubProvider's radioClub).
 */
function RadioStands() {
  const stands = useClub().radioClub?.stands ?? [];
  return <Text testID="radio-stands">{stands.map((s) => s.name).join(', ')}</Text>;
}
export const radioStands = () => screen.getByTestId('radio-stands').props.children as string;

/** The map has laid out and reported where it looks (the cross and drags need both). */
export async function mapReady() {
  await fireEvent(screen.getByTestId('club-map-editor'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, ...SIZE } },
  });
  await fireEvent(await screen.findByTestId('map'), 'regionDidChange', {
    nativeEvent: { center: [VIEW.center.lon, VIEW.center.lat], zoom: VIEW.zoom, bearing: 0 },
  });
}

/** Opens the Add menu (its button in the peek raises the sheet), then one of its rows. */
export async function fromMenu(item: string | RegExp) {
  await fireEvent.press(await screen.findByLabelText(EDIT_MENU.open.name));
  await fireEvent.press(screen.getByText(item));
}

export const tapMap = (at: LonLat) =>
  fireEvent(screen.getByTestId('map'), 'press', { nativeEvent: { lngLat: at, point: [0, 0] } });

/** Where the cross is on the ground with the sheet at `detent` (the editor's own rule). */
export const crossGround = (detent: SheetDetent) =>
  groundPoint(
    openMapCross(SIZE, sheetLayout(SIZE, detent, 'editor', false), { top: 0, left: 0 }),
    VIEW,
    SIZE,
  );

/** Raises the sheet a detent, as a screen reader's swipe up on its handle does. */
export const raiseSheet = () =>
  act(() =>
    screen
      .getByTestId('map-sheet-handle')
      .props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }),
  );

/** fakeClubApi's first stand. */
export const CREEK = stand(1, 'Creek Stand');
/** A saved area on the square in the middle of the editor's view. */
export const PLOT = zone(101, { name: 'Food Plot', boundary: propertyLinePolygon(SQUARE) });
/** The club's property, around the editor's view: every zone here must lie in it. */
const HOME: LonLat[] = [
  [-90.01, 39.99],
  [-89.99, 39.99],
  [-89.99, 40.01],
  [-90.01, 40.01],
];
export const ON_HOME = { boundary: propertyLinePolygon(HOME) };
