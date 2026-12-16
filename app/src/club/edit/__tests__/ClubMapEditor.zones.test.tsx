// The club map editor: drawing, opening, moving, snapping and deleting zones on the property.
import {
  ZONE_NAME_LABEL,
  ZONE_NAME_PROBLEM,
  DELETE_CONFIRM,
  DRAW_SUBJECTS,
  DRAW_TOOLS,
  EDIT_MENU,
  EDIT_PILL,
  polygonBounds,
  polygonRings,
  propertyLinePolygon,
  shapeAcres,
  shapeCentre,
  shapeHandleLabel,
  suggestedZoneName,
  zoneProblemWords,
} from '@huntclub/shared';
import { sheetLayout } from '@huntclub/design';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { groundPoint } from '../../../map/geo';
import { fakeCamera } from '../../../test-utils/fakeMapLibre';
import { CLUB_ID } from '../../../test-utils/fakeClubApi';
import { loadOutbox } from '../../outbox';
import { openMapCross } from '../ShapeTools';
import { editCopy } from '../copy';

import { fakeClockHooks } from '../../../test-utils/fakeClock';
import { fakeYourLocationHooks } from '../../../test-utils/fakeYourLocation';
import {
  fromMenu,
  type LonLat,
  mapReady,
  NOW,
  openEditor,
  ON_HOME,
  PLOT,
  raiseSheet,
  SIZE,
  SQUARE,
  tapMap,
  VIEW,
  warmEditorHooks,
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
fakeClockHooks(NOW);
warmEditorHooks();

const PLOT_ROW = EDIT_MENU.edit(PLOT.name);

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
