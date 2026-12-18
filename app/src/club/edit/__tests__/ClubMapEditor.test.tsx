// The club map editor in the app (club admins only): drawing properties and placing,
// moving and renaming stands, on an in-memory database, a fake club API and a stand-in map.
import {
  DRAW_TOOLS,
  DRAW_TOOL_SHORT,
  EDIT_MENU,
  EDIT_PILL,
  FIND_YOUR_LAND,
  PROPERTY_LINE_PROBLEMS,
  propertyLinePolygon,
} from '@huntclub/shared';
import { uiThemes } from '@huntclub/design';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { ChevronRight } from 'lucide-react-native';
import { StyleSheet, Text } from 'react-native';

import { CENTER_ON_ME_ZOOM } from '../../../map/geo';
import { CONTROL_LABELS } from '../../../map/components/MapControls';
import { FIND_ME_HINT } from '../../../map/components/FindMeControl';
import { iconsOf } from '../../../test-utils/icons';
import { fakeCamera } from '../../../test-utils/fakeMapLibre';
import { clubWrapper } from '../../../test-utils/clubFixture';
import {
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
  PROPERTY_ID,
} from '../../../test-utils/fakeClubApi';
import { clubJoinUrl } from '../../../test-utils/joinLinks';
import { ClubSection } from '../../ClubSection';
import { usePropertySelection } from '../../ClubProvider';
import { clubCopy } from '../../copy';
import { loadOutbox } from '../../outbox';
import { joinClubFromLink, syncClub } from '../../sync';
import { editCopy } from '../copy';

import { fakeYourLocation, fakeYourLocationHooks } from '../../../test-utils/fakeYourLocation';
import {
  fromMenu,
  mapReady,
  NOW,
  openEditor,
  PAID,
  SQUARE,
  tapMap,
} from '../../../test-utils/clubMapEditor';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn() },
}));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));
jest.mock(
  '../../../map/useYourLocation',
  () => jest.requireActual('../../../test-utils/fakeYourLocation').fakeYourLocationModule,
);
fakeYourLocationHooks();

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
    await joinClubFromLink(db, memorySecureStorage(), {
      url: clubJoinUrl(),
      profile: { displayName: 'Max', initials: 'MX' },
      now: NOW,
    });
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
    await joinClubFromLink(db, memorySecureStorage(), {
      url: clubJoinUrl(),
      profile: { displayName: 'Max', initials: 'MX' },
      now: NOW,
    });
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
    fakeYourLocation.locate.mockResolvedValue(null);
    await fireEvent.press(findMe);
    await waitFor(() => expect(fakeYourLocation.locate).toHaveBeenCalled());
    expect(fakeCamera.flyTo).not.toHaveBeenCalled();
    // Found (GPS needs no signal): the map flies there, still drawing.
    fakeYourLocation.locate.mockResolvedValue({ lat: 32.84, lon: -83.63 });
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
    fakeYourLocation.locate.mockResolvedValue({ lat: 32.84, lon: -83.63 });
    fakeCamera.flyTo.mockClear();
    await fromMenu(editCopy.addProperty);
    await waitFor(() =>
      expect(fakeCamera.flyTo).toHaveBeenCalledWith(
        expect.objectContaining({ center: [-83.63, 32.84], zoom: CENTER_ON_ME_ZOOM }),
      ),
    );
    await fireEvent.press(screen.getByText(EDIT_PILL.cancel));
    await fromMenu(editCopy.addProperty);
    expect(fakeYourLocation.locate).toHaveBeenCalledTimes(1);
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
