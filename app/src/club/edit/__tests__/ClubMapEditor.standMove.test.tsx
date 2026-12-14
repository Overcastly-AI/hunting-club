// The club map editor: picking a stand up to move it, and Delete in the raised sheet.
import {
  DELETE_CONFIRM,
  EDIT_MENU,
  EDIT_PILL,
  PUT_AT_CROSS,
  standEditTitle,
  newStand,
  STAND_MOVE,
} from '@huntclub/shared';
import { mapChrome } from '@huntclub/design';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { StyleSheet } from 'react-native';

import { claimsMove, dragSlide } from '../../../test-utils/slideGesture';
import { CLUB_ID, fakeClubApi, stand, USER_ID } from '../../../test-utils/fakeClubApi';
import { sendQueuedEdits } from '../../edits';
import { loadOutbox } from '../../outbox';
import { draggedTo } from '../useMapDrag';
import { editCopy } from '../copy';

import { fakeYourLocationHooks } from '../../../test-utils/fakeYourLocation';
import {
  CREEK,
  crossGround,
  mapReady,
  NOW,
  openEditor,
  PAID,
  PLOT,
  raiseSheet,
  SIZE,
  tapMap,
  VIEW,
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

const RIDGE = stand(2, 'Ridge Ladder');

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
    await openEditor('admin', { zones: [PLOT] });
    if (noun === 'stand')
      await fireEvent.press(await screen.findByLabelText(editCopy.standMarker(CREEK.name)));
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
