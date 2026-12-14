// Drawing a club's first property line on My club: by tap and drag, from the keyboard, a line
// that crosses itself, Cancel, and from the Needs you row. Editing a saved line:
// editPropertyLine.test.tsx; the draw mode's chrome: drawMode.test.tsx.
import {
  ClubApiRequestError,
  NO_CONNECTION,
  PROPERTY_LINE_PROBLEMS,
  propertyLineProblem,
} from '@huntclub/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { CLUB_LAYER_IDS } from '../map/clubLayers';
import { slot } from '../map/slots';
import { renderSignedIn } from '../testing/app';
import { sampleData } from '../testing/fakeClubApi';
import { liveGround } from '../testing/fakeGround';
import {
  ground,
  openAddMenu,
  propertyRow,
  stubPointerEvents,
  tap,
  tapTriangle,
} from '../testing/mapPointer';
import { cornerAt, corners, noLineYet, PROPERTY } from '../testing/propertyLine';

stubPointerEvents();

it('adds corners by tap, drags one, undoes, closes the shape and saves it through the club API', async () => {
  const { save } = await noLineYet();
  tapTriangle();
  expect(corners().getAllByRole('button')).toHaveLength(3);
  // A press that drags moves the map, not a new corner.
  fireEvent.pointerDown(ground(), { clientX: 100, clientY: 100, pointerId: 1 });
  fireEvent.pointerMove(ground(), { clientX: 110, clientY: 100, pointerId: 1 });
  fireEvent.pointerMove(ground(), { clientX: 100, clientY: 100, pointerId: 1 });
  fireEvent.pointerUp(ground(), { clientX: 100, clientY: 100, pointerId: 1 });
  expect(corners().getAllByRole('button')).toHaveLength(3);
  tap(330, 470);
  const fourth = corners().getByRole('button', { name: 'Corner 4 of 4' });
  // Drag the fourth corner 40 px right, then Undo puts it back.
  const [x, y] = cornerAt(fourth);
  fireEvent.pointerDown(fourth, { clientX: x, clientY: y, pointerId: 2 });
  fireEvent.pointerMove(fourth, { clientX: x + 20, clientY: y, pointerId: 2 });
  fireEvent.pointerMove(fourth, { clientX: x + 40, clientY: y, pointerId: 2 });
  fireEvent.pointerUp(fourth, { clientX: x + 40, clientY: y, pointerId: 2 });
  expect(cornerAt(corners().getByRole('button', { name: 'Corner 4 of 4' }))[0]).toBeCloseTo(
    x + 40,
    0,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(cornerAt(corners().getByRole('button', { name: 'Corner 4 of 4' }))[0]).toBeCloseTo(x, 0);
  // Tapping the first corner closes the shape.
  const first = corners().getByRole('button', { name: 'Corner 1 of 4, closes the shape' });
  fireEvent.pointerDown(first, { clientX: 330, clientY: 170, pointerId: 3 });
  fireEvent.pointerUp(first, { clientX: 330, clientY: 170, pointerId: 3 });
  expect(screen.queryByRole('button', { name: 'Close shape' })).toBeNull();
  expect(document.querySelector(slot('drawCount'))!.textContent).toMatch(/^4 corners, \d+ acres$/);
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  const [, created] = save.mock.calls[0]!;
  // A new club's first property is named after the club, its acres its line's.
  expect(created.name).toBe(PROPERTY);
  expect(created.acreage).toBeUndefined();
  const boundary = created.boundary;
  expect(boundary.type).toBe('Polygon');
  expect((boundary.coordinates[0] as unknown[]).length).toBe(5);
  expect(propertyLineProblem(boundary)).toBeNull();
  // Saved: the property is the club's, and its row in Stands and zones opens it again.
  expect(await screen.findByRole('button', { name: propertyRow(PROPERTY) })).toBeTruthy();
  expect(screen.getByText('Property saved')).toBeTruthy();
  // MapLibre draws it, where the ground says.
  expect(liveGround()!.style.layers.map((l) => l.id)).toContain(`${CLUB_LAYER_IDS.line}-stroke`);
  expect(ground().getAttribute('data-line')).toMatch(/^[-\d.]+ [-\d.]+ [-\d.]+ [-\d.]+$/);
  expect(screen.queryByText(/^Draw your property line/)).toBeNull();
});

describe('drawing a new property line from the keyboard', () => {
  it('draws from the keyboard: Add corner at the cross, arrows move the selected corner, Delete removes it', async () => {
    const { save } = await noLineYet();
    const add = () => fireEvent.click(screen.getByRole('button', { name: 'Add corner' }));
    add();
    fireEvent.keyDown(ground(), { key: 'ArrowLeft', shiftKey: true }); // the map moves 640 px
    add();
    fireEvent.keyDown(ground(), { key: 'ArrowUp', shiftKey: true });
    add();
    expect(corners().getAllByRole('button')).toHaveLength(3);
    const third = corners().getByRole('button', { name: 'Corner 3 of 3' });
    third.focus();
    const [x, y] = cornerAt(third);
    fireEvent.keyDown(third, { key: 'ArrowRight' });
    fireEvent.keyDown(third, { key: 'ArrowDown', shiftKey: true });
    const [x2, y2] = cornerAt(corners().getByRole('button', { name: 'Corner 3 of 3' }));
    expect(x2).toBeCloseTo(x + 4, 0);
    expect(y2).toBeCloseTo(y + 40, 0);
    fireEvent.keyDown(corners().getByRole('button', { name: 'Corner 3 of 3' }), { key: 'Delete' });
    expect(corners().getAllByRole('button')).toHaveLength(2);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Close shape' }).disabled).toBe(
      true,
    );
    add();
    fireEvent.click(screen.getByRole('button', { name: 'Close shape' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  });
});

describe('a new property line refused or cancelled', () => {
  it('refuses a line that crosses itself, with the shared words, and sends nothing', async () => {
    const { save } = await noLineYet();
    // A bow tie: the second and third sides cross.
    tap(330, 170);
    tap(630, 470);
    tap(630, 170);
    tap(330, 470);
    fireEvent.click(screen.getByRole('button', { name: 'Close shape' }));
    expect(screen.getByText(PROPERTY_LINE_PROBLEMS.crosses)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect((await screen.findByRole('alert')).textContent).toBe(PROPERTY_LINE_PROBLEMS.crosses);
    // Said once, not once as what is still needed and again as the error.
    expect(screen.getAllByText(PROPERTY_LINE_PROBLEMS.crosses)).toHaveLength(1);
    expect(save).not.toHaveBeenCalled();
    // Opened again, Done closes it itself (closedForDone) and checks it the same way.
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('alert').textContent).toBe(PROPERTY_LINE_PROBLEMS.crosses);
    expect(save).not.toHaveBeenCalled();
  });

  it('cancels with nothing saved, back to the club (no sun pill while nothing is on the map)', async () => {
    const { save } = await noLineYet();
    tapTriangle();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(save).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'Property line corners' })).toBeNull();
    await openAddMenu();
    expect(screen.getByRole('menuitem', { name: 'Add property' })).toBeTruthy();
    // Nothing on the map yet: no sun times, so no pill of dashes (UI Director, 2026-12-11).
    expect(document.querySelector(slot('pill'))).toBeNull();
    expect(ground().querySelectorAll(slot('propertyLine'))).toHaveLength(0);
  });
});

it("edits the club's line from the Needs you row too, and says why the club service refused a save", async () => {
  const data = sampleData();
  const view = await renderSignedIn({ ...data, properties: [], zones: [], stands: [] });
  const needs = (await screen.findByRole('heading', { level: 2, name: /^Needs you/ })).closest(
    'section',
  )!;
  const row = within(needs)
    .getByText(/^Draw your property line/)
    .closest('li')!;
  fireEvent.click(within(row).getByRole('button', { name: 'Draw' }));
  expect(screen.getByRole('group', { name: 'Property line corners' })).toBeTruthy();
  for (let i = 0; i < 12; i++) fireEvent.keyDown(ground(), { key: '+' });
  tapTriangle();
  fireEvent.click(screen.getByRole('button', { name: 'Close shape' }));
  vi.spyOn(view.client, 'createProperty').mockRejectedValueOnce(
    new ClubApiRequestError('network', 0),
  );
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  });
  expect((await screen.findByRole('alert')).textContent).toBe(NO_CONNECTION);
  // Still drawing: nothing is lost.
  expect(corners().getAllByRole('button')).toHaveLength(3);
});
