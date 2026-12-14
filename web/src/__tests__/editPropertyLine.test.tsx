// Editing a club's saved property line on My club: the property filling the open map, moving the
// whole line by a finger or to the cross, a line moved off its zones, and redrawing it.
import { PROPERTY_PROBLEMS, propertyLineProblem, shapeAcres, type Polygon } from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { PILL_BOTTOM, sizes } from '@huntclub/design';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { DRAW_PADDING } from '../map/clubMapLayout';
import { renderSignedIn } from '../testing/app';
import { sampleData } from '../testing/fakeClubApi';
import {
  ADD_MENU,
  crossAt,
  drag,
  ground,
  MAP_W,
  openPropertyEditor,
  stubPointerEvents,
  tapTriangle,
  touchTap,
  translateOf,
} from '../testing/mapPointer';
import { cornerAt, corners, editLine, points, PROPERTY } from '../testing/propertyLine';

stubPointerEvents();

const W = MAP_W;
const handle = () => screen.getByRole('button', { name: /^Move the whole property/ });
const tool = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

it("edits the club's own line with the property filling the open map, however far out it was", async () => {
  const view = await renderSignedIn();
  await screen.findByRole('button', { name: ADD_MENU });
  // Far out first (the audit's refit to 1,000 ft): the editor brings the property back.
  for (let i = 0; i < 3; i++) fireEvent.keyDown(ground(), { key: '-' });
  const save = vi.spyOn(view.client, 'updateProperty');
  await openPropertyEditor(PROPERTY);
  // The line is closed, and its corners fill the open map: within the padding under the pill
  // and at the sides, touching it on the side that binds, never closer than a 48 px target.
  const points = corners()
    .getAllByRole('button')
    .map((c) => cornerAt(c));
  expect(points).toHaveLength(SAMPLE_PROPERTY.boundary.coordinates[0]!.length - 1);
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const top = PILL_BOTTOM + DRAW_PADDING;
  expect(Math.min(...xs)).toBeGreaterThanOrEqual(DRAW_PADDING - 0.5);
  expect(Math.max(...xs)).toBeLessThanOrEqual(W - DRAW_PADDING + 0.5);
  expect(Math.min(...ys)).toBeGreaterThanOrEqual(top - 0.5);
  const fills =
    Math.abs(Math.min(...xs) - DRAW_PADDING) < 0.5 || Math.abs(Math.min(...ys) - top) < 0.5;
  expect(fills).toBe(true);
  for (const [i, a] of points.entries())
    for (const b of points.slice(i + 1))
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThanOrEqual(sizes.minTapTarget);
  expect(screen.queryByRole('button', { name: 'Close shape' })).toBeNull();
  // Remove a corner of the L: still a good line, saved without it.
  fireEvent.keyDown(corners().getByRole('button', { name: /^Corner 4 of 6/ }), { key: 'Delete' });
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect((save.mock.calls[0]![2].boundary as Polygon).coordinates[0]).toHaveLength(6);
});

// Moving and redrawing the property line by touch (UAT 2026-12-05, iPhone).
describe('moving the whole property line', () => {
  it('drags the whole line by its middle handle with a finger, and one Undo puts it back', async () => {
    await editLine();
    const before = points();
    drag(handle(), 120, 60, 'touch');
    const after = points();
    after.forEach(([x, y], i) => {
      expect(x).toBeCloseTo(before[i]![0] + 120, 0);
      expect(y).toBeCloseTo(before[i]![1] + 60, 0);
    });
    fireEvent.click(tool('Undo'));
    points().forEach(([x, y], i) => {
      expect(x).toBeCloseTo(before[i]![0], 0);
      expect(y).toBeCloseTo(before[i]![1], 0);
    });
    // The arrow keys move it too, from the handle.
    fireEvent.keyDown(handle(), { key: 'ArrowDown', shiftKey: true });
    expect(points()[0]![1]).toBeCloseTo(before[0]![1] + 40, 0);
  });

  it('moves the whole line far away with Move shape to the cross, keeping its acres, and saves it there', async () => {
    const { save } = await editLine(true);
    // Pan a long way (the hunter's own place): the map moves, the line stays where it is.
    for (let i = 0; i < 6; i++) fireEvent.keyDown(ground(), { key: 'ArrowRight', shiftKey: true });
    fireEvent.click(tool('Move shape to the cross'));
    const [hx, hy] = translateOf(handle());
    // Its middle is on the cross (drawn once the shape is open: Start over shows it, Undo is back).
    fireEvent.click(tool('Start over'));
    const [cx, cy] = crossAt();
    expect(hx).toBeCloseTo(cx, 0);
    expect(hy).toBeCloseTo(cy, 0);
    fireEvent.click(tool('Undo'));
    expect(translateOf(handle())[0]).toBeCloseTo(hx, 0);
    fireEvent.click(tool('Done'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const moved = save.mock.calls[0]![2].boundary as Polygon;
    expect(propertyLineProblem(moved)).toBeNull();
    expect(moved).not.toEqual(SAMPLE_PROPERTY.boundary);
    expect(shapeAcres(moved)).toBeCloseTo(shapeAcres(SAMPLE_PROPERTY.boundary), 0);
  });
});

describe('refusing or redrawing a moved property line', () => {
  it('refuses a line moved off its zones, naming the zone it leaves outside, and sends nothing', async () => {
    const { save } = await editLine();
    for (let i = 0; i < 6; i++) fireEvent.keyDown(ground(), { key: 'ArrowRight', shiftKey: true });
    fireEvent.click(tool('Move shape to the cross'));
    fireEvent.click(tool('Done'));
    const [zone] = sampleData().zones;
    expect((await screen.findByRole('alert')).textContent).toBe(
      PROPERTY_PROBLEMS.leavesZoneOutside(zone!.name),
    );
    expect(save).not.toHaveBeenCalled();
  });

  it('removes a corner with a finger tap and Remove corner, and starts over to draw a new line', async () => {
    const { save } = await editLine(true);
    const n = points().length;
    expect(tool('Remove corner').disabled).toBe(true);
    touchTap(corners().getByRole('button', { name: new RegExp(`^Corner 2 of ${n}`) }));
    expect(tool('Remove corner').disabled).toBe(false);
    fireEvent.click(tool('Remove corner'));
    expect(points()).toHaveLength(n - 1);
    // Start over: every corner goes, and taps draw the new line.
    fireEvent.click(tool('Start over'));
    expect(screen.queryAllByRole('button', { name: /^Corner / })).toHaveLength(0);
    tapTriangle();
    fireEvent.click(tool('Close shape'));
    fireEvent.click(tool('Done'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect((save.mock.calls[0]![2].boundary as Polygon).coordinates[0]).toHaveLength(4);
  });
});
