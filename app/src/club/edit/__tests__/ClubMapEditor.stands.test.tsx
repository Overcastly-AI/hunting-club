// The club map editor: several properties, and placing, renaming and deleting stands.
import {
  DELETE_CONFIRM,
  DRAW_SUBJECTS,
  DRAW_TOOLS,
  drawTitle,
  EDIT_MENU,
  EDIT_PILL,
  PUT_AT_CROSS,
  PROPERTY_ACRES,
  PROPERTY_NAME_LABEL,
  PROPERTY_PROBLEMS,
  STAND_PLACE_STEP,
  STAND_PROBLEMS,
  STAND_TYPE_LABELS,
  propertyLabel,
  propertyLinePolygon,
} from '@huntclub/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { CLUB_ID, fakeClubApi, USER_ID } from '../../../test-utils/fakeClubApi';
import { sendQueuedEdits } from '../../edits';
import { NOT_KEPT } from '../../refusals';
import { loadOutbox } from '../../outbox';
import { editCopy } from '../copy';

import { fakeYourLocationHooks } from '../../../test-utils/fakeYourLocation';
import {
  CREEK,
  crossGround,
  fromMenu,
  type LonLat,
  mapReady,
  NOW,
  openEditor,
  PAID,
  radioStands,
  raiseSheet,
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
    await fireEvent.press(await screen.findByLabelText(editCopy.standMarker(CREEK.name)));
    await raiseSheet();
    expect(screen.getByDisplayValue('Creek Stand')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(editCopy.standName), 'Creek Ladder');
    await tapMap([-90.001, 40.003]);
    await fireEvent.press(screen.getByText(EDIT_PILL.done));
    await waitFor(() =>
      expect(cloud.updateStand).toHaveBeenCalledWith(CLUB_ID, CREEK.id, {
        name: 'Creek Ladder',
        type: CREEK.type,
        lat: 40.003,
        lon: -90.001,
      }),
    );
    expect(await screen.findByLabelText(editCopy.standMarker('Creek Ladder'))).toBeTruthy();
  });
});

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
