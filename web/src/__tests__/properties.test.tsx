// A club's several properties on the web admin (docs/SPEC.md Milestone 15): added, named,
// drawn, renamed and deleted on My club's map with the shared property rules; every one drawn
// and named on the map, Fit fitting them all or the one picked; and a map pack per property.
import {
  APP_LABELS,
  clubAcres,
  clubPackSourceId,
  CLUB_PACK_SOURCE,
  DELETE_CONFIRM,
  formatAcres,
  propertyLabel,
  PROPERTY_ACRES,
  PROPERTY_NAME_LABEL,
  PROPERTY_PICK,
  PROPERTY_PROBLEMS,
  propertyLineProblem,
} from '@huntclub/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ClubMap } from '../map/ClubMap';
import { SAMPLE_PLAN } from '../map/sampleProperty';
import { renderSignedIn } from '../testing/app';
import { groundLoaded, liveGround } from '../testing/fakeGround';
import {
  fakeClubClient,
  sampleData,
  SECOND_PROPERTY,
  withSecondProperty,
} from '../testing/fakeClubApi';
import { openBuildDialog, packCards } from '../testing/mapPacks';
import {
  addToMap,
  ground,
  openAddMenu,
  openPropertyEditor,
  propertyRow,
  tap,
  stubPointerEvents,
} from '../testing/mapPointer';
import { packSource, type ReadyPack } from '../map/packProtocol';
import { START_BUILD } from '../pages/MapPackBuild';
import { SAMPLE_PACK } from '@huntclub/shared/sample';

stubPointerEvents();

const FIRST = sampleData().properties[0]!.name;
const zoom = () => Number(ground().getAttribute('data-zoom'));
/** The box of every property line drawn, in map px: [left, top, right, bottom]. */
const linesBox = () => ground().getAttribute('data-line')!.split(' ').map(Number);
const field = (label: string) => screen.getByRole<HTMLInputElement>('textbox', { name: label });
const done = () => fireEvent.click(screen.getByRole('button', { name: 'Done' }));

/** Draws a square on the map, `w` px wide, its top-left at (x, y), and closes it. */
function drawSquare(x: number, y: number, w: number) {
  tap(x, y);
  tap(x + w, y);
  tap(x + w, y + w);
  tap(x, y + w);
  fireEvent.click(screen.getByRole('button', { name: 'Close shape' }));
}

describe('adding and editing properties on My club: adding', () => {
  it('adds a second named property beside the first, with its deeded acres, and refuses one that overlaps it', async () => {
    const view = await renderSignedIn();
    await screen.findByRole('button', { name: propertyRow(FIRST) });
    const create = vi.spyOn(view.client, 'createProperty');
    fireEvent.keyDown(ground(), { key: '-' });
    await addToMap('property');
    // Only the club's first property is offered the club's name.
    expect(field(PROPERTY_NAME_LABEL).value).toBe('');
    const [, top, right, bottom] = linesBox();
    const side = (bottom! - top!) / 3;
    // Over the first property's lower east corner: the shared rule refuses it, naming it.
    drawSquare(right! - side / 2, bottom! - side, side);
    fireEvent.change(field(PROPERTY_NAME_LABEL), { target: { value: 'Pine Lease' } });
    done();
    expect((await screen.findByRole('alert')).textContent).toBe(
      PROPERTY_PROBLEMS.overlapsProperty(FIRST),
    );
    expect(create).not.toHaveBeenCalled();
    // Beside it, off its line: saved, with the acres typed (commas and all).
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    drawSquare(right! + 2, bottom! - side, side);
    fireEvent.change(field(PROPERTY_ACRES.label), { target: { value: '1,200' } });
    done();
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const [, created] = create.mock.calls[0]!;
    expect(created).toMatchObject({ name: 'Pine Lease', acreage: 1200 });
    expect(propertyLineProblem(created.boundary)).toBeNull();
    // Both are the club's: each its row, and the club's acres their sum.
    expect(await screen.findByRole('button', { name: propertyRow('Pine Lease') })).toBeTruthy();
    expect(screen.getByRole('button', { name: propertyRow(FIRST) })).toBeTruthy();
    const sum = clubAcres([
      ...sampleData().properties,
      { boundary: created.boundary, acreage: 1200 },
    ]);
    expect(screen.getByText(new RegExp(`^${formatAcres(sum)}, `))).toBeTruthy();
  });
});

describe('adding and editing properties on My club: editing and the cap', () => {
  it('renames a property, clears its deeded acres, and deletes it after a confirm', async () => {
    const view = await renderSignedIn(withSecondProperty());
    const update = vi.spyOn(view.client, 'updateProperty');
    const remove = vi.spyOn(view.client, 'deleteProperty');
    await openPropertyEditor(SECOND_PROPERTY.name);
    expect(field(PROPERTY_NAME_LABEL).value).toBe(SECOND_PROPERTY.name);
    fireEvent.change(field(PROPERTY_NAME_LABEL), { target: { value: 'Home Farm' } });
    // Its deeded acres show to change; cleared, it takes its line's.
    expect(field(PROPERTY_ACRES.label).value).toBe(String(SECOND_PROPERTY.acreage));
    fireEvent.change(field(PROPERTY_ACRES.label), { target: { value: '' } });
    done();
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    // A blank acreage goes back to the line's (null clears a deeded figure).
    expect(update.mock.calls[0]![2]).toMatchObject({ name: 'Home Farm', acreage: null });
    await openPropertyEditor('Home Farm');
    const del = DELETE_CONFIRM.action('property');
    fireEvent.click(screen.getByRole('button', { name: del }));
    expect(screen.getByText(DELETE_CONFIRM.question('property', 'Home Farm'))).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: del }).at(-1)!);
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: propertyRow('Home Farm') })).toBeNull(),
    );
    expect(screen.getByRole('button', { name: propertyRow(FIRST) })).toBeTruthy();
  });

  it('stops offering Add property at the cap, and says why', async () => {
    const data = sampleData();
    const [first] = data.properties;
    // Twenty properties, each a copy of the first moved a mile further north.
    data.properties = Array.from({ length: 20 }, (_, i) => ({
      ...first!,
      id: `${first!.id.slice(0, -2)}${String(i + 10)}`,
      meshId: i + 1,
      name: `Lease ${i + 1}`,
      boundary: {
        type: 'Polygon' as const,
        coordinates: (first!.boundary.coordinates as [number, number][][]).map((ring) =>
          ring.map(([lon, lat]): [number, number] => [lon, lat + i * 0.02]),
        ),
      },
    }));
    await renderSignedIn(data);
    expect(await screen.findByText(PROPERTY_PROBLEMS.tooMany())).toBeTruthy();
    const menu = within(await openAddMenu());
    expect(menu.queryByRole('menuitem', { name: 'Add property' })).toBeNull();
  });
});

describe('several properties on the club map', () => {
  it('draws and names every property; Fit fits them all, or the one picked by its name', async () => {
    const data = withSecondProperty();
    await renderSignedIn(data);
    const [first, second] = data.properties.map(propertyLabel);
    const pine = await screen.findByRole('button', { name: PROPERTY_PICK.pick(second!) });
    expect(screen.getByRole('button', { name: PROPERTY_PICK.pick(first!) })).toBeTruthy();
    const all = zoom();
    // Picked: the map fits Pine Lease alone, a small lease, so it comes in closer.
    fireEvent.click(pine);
    await waitFor(() => expect(zoom()).toBeGreaterThan(all + 1));
    const picked = screen.getByRole('button', { name: PROPERTY_PICK.picked(second!) });
    expect(picked.getAttribute('aria-pressed')).toBe('true');
    const one = zoom();
    // Fit property fits the one picked, however the map moved.
    fireEvent.keyDown(ground(), { key: '-' });
    fireEvent.keyDown(ground(), { key: '-' });
    fireEvent.click(screen.getByRole('button', { name: APP_LABELS.fitProperty }));
    await waitFor(() => expect(zoom()).toBeCloseTo(one, 1));
    // Picked again: every property, and Fit fits them all.
    fireEvent.click(picked);
    await waitFor(() => expect(zoom()).toBeCloseTo(all, 1));
    fireEvent.click(screen.getByRole('button', { name: APP_LABELS.fitProperty }));
    await waitFor(() => expect(zoom()).toBeCloseTo(all, 1));
  });

  it("draws each property's pack, each its own source", async () => {
    const second = { ...SAMPLE_PACK, ...withSecondProperty().mapPacks.at(-1)! } as ReadyPack;
    render(<ClubMap {...SAMPLE_PLAN} label="Plan" packs={[SAMPLE_PACK, second]} />);
    await groundLoaded();
    const sources = liveGround()!.style.sources;
    expect(sources[CLUB_PACK_SOURCE]).toEqual(packSource(SAMPLE_PACK));
    expect(sources[clubPackSourceId(1)]).toEqual(packSource(second));
  });
});

describe('a map pack per property', () => {
  it('names each pack by its property, and builds the property picked', async () => {
    const data = withSecondProperty();
    const client = fakeClubClient(data);
    const request = vi.spyOn(client, 'requestMapPack');
    await renderSignedIn(data, '#/maps', client);
    expect((await packCards()).map((card) => card[0])).toEqual([
      `${SECOND_PROPERTY.name}, Aerial`,
      `${FIRST}, Aerial`,
      `${FIRST}, Topo`,
    ]);
    const dialog = within(await openBuildDialog());
    fireEvent.click(dialog.getByRole('radio', { name: SECOND_PROPERTY.name }));
    fireEvent.click(dialog.getByRole('button', { name: START_BUILD }));
    const [second] = data.properties.slice(1);
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(data.club!.id, {
        propertyId: second!.id,
        basemap: expect.any(String),
      }),
    );
  });
});
