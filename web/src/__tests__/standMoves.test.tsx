// Picking a stand up on My club's map (owner request 2026-12-05: "long holds on the stands so I
// can move them, like a right click"): hold or right-click, drag and drop with Undo, and the
// menu's Move, Edit and Delete, saved through the club API. Club admins only.
import { DELETE_CONFIRM, PUT_AT_CROSS, STAND_HOLD_MS, STAND_MOVE } from '@huntclub/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderSignedIn } from '../testing/app';
import { asMember, sampleData } from '../testing/fakeClubApi';
import type { MemoryClubData } from '@huntclub/shared/testing';
import {
  crossAt,
  expectAt,
  ground,
  onMap,
  tap,
  translateOf,
  stubPointerEvents,
} from '../testing/mapPointer';

stubPointerEvents();

const OAK = 'Big Oak Ladder';

/** My club for `data` (the sample club, its admin signed in), with the stand calls watched. */
async function myClub(data: MemoryClubData = sampleData()) {
  const view = await renderSignedIn(data);
  await screen.findByRole('application', { name: /^Map of / });
  const spy = {
    updateStand: vi.spyOn(view.client, 'updateStand'),
    deleteStand: vi.spyOn(view.client, 'deleteStand'),
  };
  const oak = { ...data.stands.find((s) => s.name === OAK)! };
  return { ...view, spy, oak, clubId: data.club!.id };
}

const stands = onMap;
const marker = (name = OAK) => stands().getByRole('button', { name: new RegExp(`^${name},`) });
const finger = (x: number, y: number) => ({
  clientX: x,
  clientY: y,
  pointerId: 5,
  pointerType: 'touch',
});

/** Holds a finger on the stand until it is picked up; returns where the finger is. */
function hold(el = marker()): [number, number] {
  const [x, y] = translateOf(el);
  vi.useFakeTimers();
  fireEvent.pointerDown(el, finger(x, y));
  act(() => {
    vi.advanceTimersByTime(STAND_HOLD_MS);
  });
  vi.useRealTimers();
  return [x, y];
}

/** The club API's last saved place for the stand, as [lon, lat]. */
const sentAt = (spy: ReturnType<typeof vi.fn>, call = 0) => {
  const [, , patch] = spy.mock.calls[call] as [string, string, { lat: number; lon: number }];
  return [patch.lon, patch.lat];
};

describe('hold a stand to move it (admins): lifting it', () => {
  it('lifts it on a hold, drops it where the finger lets go, and Undo puts it back', async () => {
    const { spy, oak } = await myClub();
    const [x, y] = hold();
    // Lifted: ringed and larger, under the finger.
    expect(marker().getAttribute('data-lifted')).toBe('true');
    fireEvent.pointerMove(marker(), finger(x + 30, y + 10));
    fireEvent.pointerMove(marker(), finger(x + 60, y + 20));
    expectAt(marker(), [x + 60, y + 20]);
    fireEvent.pointerUp(marker(), finger(x + 60, y + 20));
    fireEvent.click(marker()); // the click that follows the hold opens nothing
    await waitFor(() => expect(spy.updateStand).toHaveBeenCalledTimes(1));
    expect(spy.updateStand.mock.calls[0]![1]).toBe(oak.id);
    expect(sentAt(spy.updateStand)).not.toEqual([oak.lon, oak.lat]);
    // A toast, not a dialog: the details stay closed and the map keeps its taps.
    const toast = await screen.findByText(STAND_MOVE.moved(OAK));
    expect(screen.queryByRole('dialog', { name: OAK })).toBeNull();
    expect(marker().hasAttribute('data-lifted')).toBe(false);
    expectAt(marker(), [x + 60, y + 20]);

    const undo = within(toast.closest('li')!).getByRole('button', { name: STAND_MOVE.undo });
    fireEvent.click(undo);
    await waitFor(() => expect(spy.updateStand).toHaveBeenCalledTimes(2));
    expect(spy.updateStand.mock.calls[1]!.slice(1)).toEqual([
      oak.id,
      { lat: oak.lat, lon: oak.lon },
    ]);
    expect(await screen.findByText(STAND_MOVE.undone(OAK))).toBeTruthy();
    expectAt(marker(), [x, y]);
  });

  it('keeps a quick tap opening the stand, and a pan never picks it up', async () => {
    const { spy } = await myClub();
    const [x, y] = translateOf(marker());
    vi.useFakeTimers();
    fireEvent.pointerDown(marker(), finger(x, y));
    fireEvent.pointerMove(marker(), finger(x + 20, y)); // moved before the hold
    act(() => {
      vi.advanceTimersByTime(STAND_HOLD_MS);
    });
    vi.useRealTimers();
    expect(marker().hasAttribute('data-lifted')).toBe(false);
    fireEvent.pointerUp(marker(), finger(x + 20, y));
    fireEvent.click(marker(), { detail: 1 });
    expect(await screen.findByRole('dialog', { name: OAK })).toBeTruthy();
    expect(spy.updateStand).not.toHaveBeenCalled();
  });
});

describe('hold a stand to move it (admins): pinches and the menu', () => {
  it('picks nothing up when a second finger pinches the map', async () => {
    await myClub();
    const [x, y] = translateOf(marker());
    vi.useFakeTimers();
    fireEvent.pointerDown(marker(), finger(x, y));
    fireEvent.pointerDown(ground(), {
      clientX: 100,
      clientY: 100,
      pointerId: 6,
      pointerType: 'touch',
    });
    act(() => {
      vi.advanceTimersByTime(STAND_HOLD_MS);
    });
    vi.useRealTimers();
    expect(marker().hasAttribute('data-lifted')).toBe(false);
  });

  it('opens its menu when let go without moving, or on a right-click; Esc or a map tap closes it', async () => {
    await myClub();
    const [x, y] = hold();
    fireEvent.pointerUp(marker(), finger(x, y));
    const menu = screen.getByRole('menu', { name: STAND_MOVE.menu(OAK) });
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Move', 'Edit', 'Delete']);
    // Focus starts on Move; the arrow keys go between the items.
    expect(document.activeElement?.textContent).toBe('Move');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement?.textContent).toBe('Delete');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.contextMenu(marker());
    expect(screen.getByRole('menu', { name: STAND_MOVE.menu(OAK) })).toBeTruthy();
    tap(20, 20);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('hold a stand to move it (admins): Edit, Delete and Move', () => {
  it("opens the stand editor from Edit, and Delete's confirm step from Delete", async () => {
    const { spy, oak, clubId } = await myClub();
    fireEvent.contextMenu(marker());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    expect(screen.getByRole('textbox', { name: 'Stand name' })).toHaveProperty('value', OAK);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    fireEvent.contextMenu(marker());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(screen.getByText(DELETE_CONFIRM.question('stand', OAK))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: DELETE_CONFIRM.keep }));
    expect(spy.deleteStand).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: DELETE_CONFIRM.action('stand') }));
    fireEvent.click(screen.getByRole('button', { name: DELETE_CONFIRM.action('stand') }));
    await waitFor(() => expect(spy.deleteStand).toHaveBeenCalledWith(clubId, oak.id));
    await waitFor(() =>
      expect(stands().queryByRole('button', { name: /^Big Oak Ladder,/ })).toBeNull(),
    );
  });

  it("moves it with the menu's Move: Put at the cross, a click on the map, or Cancel", async () => {
    const { spy } = await myClub();
    fireEvent.contextMenu(marker());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Move' }));
    expect(screen.getByRole('group', { name: STAND_MOVE.title(OAK) })).toBeTruthy();
    const cross = crossAt();
    fireEvent.click(screen.getByRole('button', { name: PUT_AT_CROSS }));
    await waitFor(() => expect(spy.updateStand).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(STAND_MOVE.moved(OAK))).toBeTruthy();
    const [cx, cy] = translateOf(marker());
    expect(cx).toBeCloseTo(cross[0], 6);
    expect(cy).toBeCloseTo(cross[1], 6);

    fireEvent.contextMenu(marker());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Move' }));
    tap(300, 200);
    await waitFor(() => expect(spy.updateStand).toHaveBeenCalledTimes(2));
    await waitFor(() => expectAt(marker(), [300, 200]));

    fireEvent.contextMenu(marker());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Move' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('group', { name: STAND_MOVE.title(OAK) })).toBeNull();
    expect(spy.updateStand).toHaveBeenCalledTimes(2);
    expect(ground()).toBeTruthy();
  });
});

describe('hold a stand to move it (admins): a refused move', () => {
  it('says a move the club API refused, and leaves the stand where it was', async () => {
    const { spy } = await myClub();
    spy.updateStand.mockRejectedValueOnce(new Error('offline'));
    const [x, y] = hold();
    fireEvent.pointerMove(marker(), finger(x + 40, y));
    fireEvent.pointerUp(marker(), finger(x + 40, y));
    expect(await screen.findByText('Could not save the stand. Try again.')).toBeTruthy();
    await waitFor(() => expectAt(marker(), [x, y]));
  });
});

describe('members', () => {
  it('get nothing new: a hold picks nothing up and a right-click opens no menu', async () => {
    const data = sampleData();
    // The signed-in person is a member; the club's admin is someone else.
    asMember(data);
    data.members[1] = { ...data.members[1]!, role: 'admin' };
    const { spy } = await myClub(data);
    const [x, y] = hold();
    expect(marker().hasAttribute('data-lifted')).toBe(false);
    fireEvent.pointerMove(marker(), finger(x + 40, y));
    fireEvent.pointerUp(marker(), finger(x + 40, y));
    fireEvent.contextMenu(marker());
    expect(screen.queryByRole('menu')).toBeNull();
    expect(spy.updateStand).not.toHaveBeenCalled();
  });
});
