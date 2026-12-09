import {
  ZONE_NAME_PROBLEM,
  ZONE_SHAPE_PROBLEMS,
  zoneShapeProblem,
  STAND_PROBLEMS,
  STAND_TYPE_LABELS,
  type Polygon,
  type Stand,
  suggestedZoneName,
  FIX_THIS_ZONE,
  fixThisZoneNote,
  zoneProblemWords,
} from '@huntclub/shared';
import { mapChrome } from '@huntclub/design';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { SAVING } from '../map/MapPill';
import { renderSignedIn } from '../testing/app';
import { CLUB_LAYER_IDS } from '../map/clubLayers';
import { liveGround } from '../testing/fakeGround';
import { sampleData, type FakeClubData } from '../testing/fakeClubApi';
import {
  ADD_MENU,
  addToMap,
  crossAt,
  drag,
  ground,
  MAP_H,
  MAP_W,
  onMap,
  tap,
  translateOf,
  usePointerEvents,
} from '../testing/mapPointer';
import { slot } from '../map/slots';

usePointerEvents();

/** My club for the sample club, signed in as its admin, with the club API calls watched. */
async function myClub(data: FakeClubData = sampleData()) {
  const view = await renderSignedIn(data);
  await screen.findByRole('button', { name: ADD_MENU });
  const spy = {
    createStand: vi.spyOn(view.client, 'createStand'),
    updateStand: vi.spyOn(view.client, 'updateStand'),
    deleteStand: vi.spyOn(view.client, 'deleteStand'),
    createZone: vi.spyOn(view.client, 'createZone'),
    updateZone: vi.spyOn(view.client, 'updateZone'),
    deleteZone: vi.spyOn(view.client, 'deleteZone'),
  };
  return { ...view, spy };
}

/** The stands and zones' names on the map (a zone's name ends ", zone"). */
const standButtons = onMap;
const placing = () => within(screen.getByRole('group', { name: 'Stand being placed' }));
const zoneButtons = onMap;
const corners = () => within(screen.getByRole('group', { name: 'Zone corners' }));
const nameField = (label: string) => screen.getByRole('textbox', { name: label });

describe('stands on My club (admins)', () => {
  it('places a new stand with a tap, names it, sets its type and saves it through the club API', async () => {
    const { spy } = await myClub();
    await addToMap('stand');
    // Not placed yet: Save says where to put it, and nothing is sent.
    fireEvent.change(nameField('Stand name'), { target: { value: 'Fence Row' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect((await screen.findByRole('alert')).textContent).toBe(STAND_PROBLEMS.place);
    tap(400, 300);
    const marker = placing().getByRole('button', { name: /^Fence Row: drag it/ });
    expect(translateOf(marker)).toEqual([400, 300]);
    fireEvent.change(screen.getByRole('combobox', { name: 'Type' }), {
      target: { value: 'ladder' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(spy.createStand).toHaveBeenCalledTimes(1));
    const [, sent] = spy.createStand.mock.calls[0]!;
    expect(sent).toMatchObject({ name: 'Fence Row', type: 'ladder' });
    expect(typeof sent.lat).toBe('number');
    // Saved: the editor closes and the stand is on the map with the others.
    expect(
      await standButtons().findByRole('button', {
        name: `Fence Row, Available, ${STAND_TYPE_LABELS.ladder}`,
      }),
    ).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Stand being placed' })).toBeNull();
  });

  it('shows Saving… with a spinner on a disabled Done while the club service saves, then Stand saved', async () => {
    const { spy, client } = await myClub();
    // The first save waits until `finish`, then goes through to the fake club service.
    let finish = () => undefined as void;
    const held = new Promise<void>((resolve) => (finish = resolve));
    spy.createStand.mockImplementationOnce(async (...args) => {
      await held;
      return client.createStand(...args);
    });
    await addToMap('stand');
    fireEvent.change(nameField('Stand name'), { target: { value: 'Fence Row' } });
    tap(400, 300);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    const saving = await screen.findByRole('button', { name: SAVING });
    expect(saving.getAttribute('aria-busy')).toBe('true');
    expect(saving.getAttribute('aria-disabled')).toBe('true');
    expect(saving.querySelector('[data-slot="spinner"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' }).hasAttribute('disabled')).toBe(true);
    // A second click while it saves sends nothing more.
    fireEvent.click(saving);
    expect(spy.createStand).toHaveBeenCalledTimes(1);
    finish();
    expect(await screen.findByText('Stand saved')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Stand being placed' })).toBeNull();
  });

  it('places a stand from the keyboard, refuses a blank name with the shared rule, and cancels', async () => {
    const { spy } = await myClub();
    await addToMap('stand');
    // The cross is in the middle of the open map: under the pill, above the sheet or footer.
    const cross = crossAt();
    expect(cross[0]).toBe(MAP_W / 2);
    expect(cross[1]).toBeGreaterThan(mapChrome.inset + mapChrome.pill.height);
    fireEvent.click(screen.getByRole('button', { name: 'Put at the cross' }));
    const marker = placing().getByRole('button', { name: /^New stand: drag it/ });
    expect(translateOf(marker)[0]).toBeCloseTo(cross[0], 6);
    expect(translateOf(marker)[1]).toBeCloseTo(cross[1], 6);
    fireEvent.keyDown(marker, { key: 'ArrowRight', shiftKey: true });
    expect(translateOf(placing().getByRole('button'))[0]).toBeCloseTo(MAP_W / 2 + 40, 0);
    fireEvent.change(nameField('Stand name'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByText(STAND_PROBLEMS.name)).toBeTruthy();
    expect(spy.createStand).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('group', { name: 'Stand being placed' })).toBeNull();
    expect(spy.createStand).not.toHaveBeenCalled();
  });

  it('edits a placed stand from its details: drag to move, rename, and save', async () => {
    const data = sampleData();
    const oak = data.stands.find((s) => s.name === 'Big Oak Ladder')!;
    const { spy } = await myClub(data);
    fireEvent.click(standButtons().getByRole('button', { name: /^Big Oak Ladder,/ }));
    const drawer = await screen.findByRole('dialog', { name: 'Big Oak Ladder' });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Edit stand' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const marker = placing().getByRole('button', { name: /^Big Oak Ladder: drag it/ });
    const [x, y] = translateOf(marker);
    drag(marker, 30, -20);
    const [x2, y2] = translateOf(placing().getByRole('button'));
    expect(x2).toBeCloseTo(x + 30, 0);
    expect(y2).toBeCloseTo(y - 20, 0);
    // The stand being edited is drawn by the editor alone, not also as part of the plan
    // (one level closer, past the zoom where stands show their names).
    fireEvent.keyDown(ground(), { key: '+' });
    const names = [...ground().querySelectorAll(slot('standLabel'))].map((t) => t.textContent);
    expect(names).not.toContain('Big Oak Ladder');
    expect(names).toContain('Creek Stand');
    fireEvent.change(nameField('Stand name'), { target: { value: 'Big Oak' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(spy.updateStand).toHaveBeenCalledTimes(1));
    const [, id, patch] = spy.updateStand.mock.calls[0]!;
    expect(id).toBe(oak.id);
    expect(patch).toMatchObject({ name: 'Big Oak', type: oak.type });
    expect(patch.lon).toBeGreaterThan(oak.lon);
    expect(patch.lat).toBeGreaterThan(oak.lat);
    expect(await standButtons().findByRole('button', { name: /^Big Oak,/ })).toBeTruthy();
  });

  it('deletes a stand only after the confirm step', async () => {
    const data = sampleData();
    const creek = data.stands.find((s) => s.name === 'Creek Stand')!;
    const { spy } = await myClub(data);
    fireEvent.click(standButtons().getByRole('button', { name: /^Creek Stand,/ }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Edit stand' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Delete stand' }));
    const confirm = within(screen.getByRole('group', { name: 'Delete stand' }));
    expect(confirm.getByText('Delete Creek Stand? This cannot be undone.')).toBeTruthy();
    fireEvent.click(confirm.getByRole('button', { name: 'Keep it' }));
    expect(spy.deleteStand).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete stand' }));
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Delete stand' })).getByRole('button', {
        name: 'Delete stand',
      }),
    );
    await waitFor(() => expect(spy.deleteStand).toHaveBeenCalledWith(data.club!.id, creek.id));
    await waitFor(() =>
      expect(standButtons().queryByRole('button', { name: /^Creek Stand,/ })).toBeNull(),
    );
  });
});

describe('zones on My club (admins)', () => {
  it('draws a new zone with the polygon tool, names it and saves it through the club API', async () => {
    // A club whose property has no zones yet, so the new one has its ground to itself.
    const { spy } = await myClub({ ...sampleData(), zones: [] });
    await addToMap('zone');
    // A new zone is offered the next free "Zone N".
    expect((nameField('Zone name') as HTMLInputElement).value).toBe(suggestedZoneName([]));
    fireEvent.change(nameField('Zone name'), { target: { value: '' } });
    tap(300, 300);
    tap(500, 300);
    tap(500, 450);
    fireEvent.click(screen.getByRole('button', { name: 'Close shape' }));
    // A name first (the shared schema's rule), then the shape.
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect((await screen.findByRole('alert')).textContent).toBe(ZONE_NAME_PROBLEM);
    fireEvent.change(nameField('Zone name'), { target: { value: 'Food Plot' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(spy.createZone).toHaveBeenCalledTimes(1));
    const [, sent] = spy.createZone.mock.calls[0]!;
    expect(sent.name).toBe('Food Plot');
    expect(zoneShapeProblem(sent.boundary as Polygon)).toBeNull();
    expect(await zoneButtons().findByRole('button', { name: 'Food Plot, zone' })).toBeTruthy();
  });

  it('refuses a zone on ground another zone has, in the rule’s own words, and sends nothing', async () => {
    const { spy } = await myClub();
    await addToMap('zone');
    tap(300, 300);
    tap(500, 300);
    tap(500, 450);
    fireEvent.click(screen.getByRole('button', { name: 'Close shape' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      zoneProblemWords({ problem: 'overlapsZone', name: 'Creek Bottom' }),
    );
    expect(spy.createZone).not.toHaveBeenCalled();
  });

  it('flags a zone saved before the rule with Fix this zone, and keeps it', async () => {
    const data = sampleData();
    const north = data.zones.find((z) => z.name === 'North 40')!;
    data.zones = [
      ...data.zones,
      { ...north, id: crypto.randomUUID(), meshId: 99, name: 'Old Lease' },
    ];
    await myClub(data);
    // A small red Fix this zone over what is wrong in muted words (UI review 2026-12-09).
    for (const name of ['North 40', 'Old Lease']) {
      const words = await screen.findByText(zoneProblemWords({ problem: 'overlapsZone', name }));
      expect(words.className).toMatch(/text-muted-foreground/);
      const note = words.closest('[data-slot="zone-fix"]')!;
      expect(note.textContent).toBe(
        fixThisZoneNote({ problem: 'overlapsZone', name }).replace(': ', ''),
      );
      expect(within(note as HTMLElement).getByText(FIX_THIS_ZONE).className).toMatch(
        /text-small.*text-destructive/,
      );
    }
  });

  it('refuses a zone that crosses itself, with the shared words, and sends nothing', async () => {
    const { spy } = await myClub();
    await addToMap('zone');
    fireEvent.change(nameField('Zone name'), { target: { value: 'Bow Tie' } });
    tap(300, 300);
    tap(500, 450);
    tap(500, 300);
    tap(300, 450);
    fireEvent.click(screen.getByRole('button', { name: 'Close shape' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect((await screen.findByRole('alert')).textContent).toBe(ZONE_SHAPE_PROBLEMS.crosses);
    expect(spy.createZone).not.toHaveBeenCalled();
  });

  it('opens a saved area from its name on the map: redraw, rename, save, and delete after a confirm', async () => {
    const data = sampleData();
    const north = data.zones.find((a) => a.name === 'North 40')!;
    const { spy } = await myClub(data);
    // Zone names show from the label zoom (as in the app): zoom in until North 40's does.
    const map = screen.getByRole('application', { name: /Arrow keys move the map/ });
    for (let i = 0; i < 4 && !zoneButtons().queryByRole('button', { name: 'North 40, zone' }); i++)
      fireEvent.keyDown(map, { key: '+' });
    fireEvent.click(zoneButtons().getByRole('button', { name: 'North 40, zone' }));
    // Its shape, closed, ready to change.
    expect(corners().getAllByRole('button')).toHaveLength(4);
    expect(screen.queryByRole('button', { name: 'Close shape' })).toBeNull();
    fireEvent.keyDown(corners().getByRole('button', { name: /^Corner 2 of 4/ }), {
      key: 'ArrowRight',
      shiftKey: true,
    });
    fireEvent.change(nameField('Zone name'), { target: { value: 'North Forty' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(spy.updateZone).toHaveBeenCalledTimes(1));
    const [, id, patch] = spy.updateZone.mock.calls[0]!;
    expect(id).toBe(north.id);
    expect(patch.name).toBe('North Forty');
    expect(patch.boundary).not.toEqual(north.boundary);
    // Delete it.
    fireEvent.click(await zoneButtons().findByRole('button', { name: 'North Forty, zone' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete zone' }));
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Delete zone' })).getByRole('button', {
        name: 'Delete zone',
      }),
    );
    await waitFor(() => expect(spy.deleteZone).toHaveBeenCalledWith(data.club!.id, north.id));
    await waitFor(() =>
      expect(zoneButtons().queryByRole('button', { name: 'North Forty, zone' })).toBeNull(),
    );
  });
});

/**
 * Opens North 40 from its name on the map (zone names show from the label zoom, as in the app:
 * zoom in until its name does).
 */
function openNorth40() {
  const map = screen.getByRole('application', { name: /Arrow keys move the map/ });
  for (let i = 0; i < 4 && !zoneButtons().queryByRole('button', { name: 'North 40, zone' }); i++)
    fireEvent.keyDown(map, { key: '+' });
  fireEvent.click(zoneButtons().getByRole('button', { name: 'North 40, zone' }));
}

/** Delete zone (or stand), then its confirm step's own Delete. */
function confirmDelete(noun: 'zone' | 'stand') {
  const label = `Delete ${noun}`;
  fireEvent.click(screen.getByRole('button', { name: label }));
  fireEvent.click(
    within(screen.getByRole('group', { name: label })).getByRole('button', { name: label }),
  );
}

describe('after a change, on a slow connection (UAT 2026-12-05, iPhone)', () => {
  // The club's lists load again after every change. Until they do, the page used to show what it
  // had cached before the change: a deleted zone or stand came back, and stayed if the reload
  // failed. Here the reload never answers: what the page shows is the change alone.
  const stall = (view: Awaited<ReturnType<typeof myClub>>) => {
    vi.spyOn(view.client, 'listZones').mockReturnValue(new Promise(() => {}));
    vi.spyOn(view.client, 'listStands').mockReturnValue(new Promise(() => {}));
  };

  it('a deleted zone stays deleted and its stands leave it', async () => {
    const data = sampleData();
    const north = data.zones.find((a) => a.name === 'North 40')!;
    const view = await myClub(data);
    openNorth40();
    stall(view);
    confirmDelete('zone');
    await waitFor(() => expect(view.spy.deleteZone).toHaveBeenCalledWith(data.club!.id, north.id));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Zone corners' })).toBeNull());
    expect(zoneButtons().queryByRole('button', { name: 'North 40, zone' })).toBeNull();
    expect(await screen.findByText('Zone deleted')).toBeTruthy();
  });

  it('a deleted stand stays deleted', async () => {
    const data = sampleData();
    const creek = data.stands.find((s) => s.name === 'Creek Stand')!;
    const view = await myClub(data);
    fireEvent.click(standButtons().getByRole('button', { name: /^Creek Stand,/ }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Edit stand' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    stall(view);
    confirmDelete('stand');
    await waitFor(() => expect(view.spy.deleteStand).toHaveBeenCalledWith(data.club!.id, creek.id));
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Stand being placed' })).toBeNull(),
    );
    expect(standButtons().queryByRole('button', { name: /^Creek Stand,/ })).toBeNull();
    expect(await screen.findByText('Stand deleted')).toBeTruthy();
  });

  it('a moved zone shows where it was moved to, not where it was', async () => {
    const view = await myClub();
    // The zones MapLibre draws (clubLayers.ts), each as its boundary's words.
    const edges = () =>
      (
        liveGround()!.style.sources[CLUB_LAYER_IDS.zones]!.data as {
          features: { geometry: unknown }[];
        }
      ).features
        .map((f) => JSON.stringify(f.geometry))
        .sort();
    // Where North 40 is drawn in its editor's view: opened, then cancelled.
    openNorth40();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    const shown = edges();
    fireEvent.click(zoneButtons().getByRole('button', { name: 'North 40, zone' }));
    const handle = screen.getByRole('button', { name: /^Move the whole zone/ });
    const before = translateOf(handle);
    fireEvent.keyDown(handle, { key: 'ArrowRight', shiftKey: true });
    expect(
      translateOf(screen.getByRole('button', { name: /^Move the whole zone/ }))[0],
    ).toBeGreaterThan(before[0]);
    stall(view);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(view.spy.updateZone).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Zone corners' })).toBeNull());
    // Both zones are drawn again: Creek Bottom where it was, North 40 where it was moved to.
    const now = edges();
    expect(now).toHaveLength(shown.length);
    expect(now.filter((d) => shown.includes(d))).toHaveLength(shown.length - 1);
  });
});

describe('the Stands and zones list (admins)', () => {
  it('opens a saved area for editing from its row, as the map does', async () => {
    await myClub();
    const list = within(screen.getByRole('list', { name: 'Stands and zones' }));
    fireEvent.click(list.getByRole('button', { name: 'Edit Creek Bottom' }));
    expect((nameField('Zone name') as HTMLInputElement).value).toBe('Creek Bottom');
    expect(corners().getAllByRole('button')).toHaveLength(5);
    // While one is open, the others wait.
    expect(
      (list.getByRole('button', { name: 'Edit North 40' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('group', { name: 'Zone corners' })).toBeNull();
  });
});

describe('a member on My club', () => {
  it('cannot add or edit stands or zones', async () => {
    const data = sampleData();
    data.members[0] = { ...data.members[0]!, role: 'member' };
    data.members[1] = { ...data.members[1]!, role: 'admin' };
    await renderSignedIn(data);
    const stand: Stand = data.stands[0]!;
    fireEvent.click(
      await within(await screen.findByRole('application', { name: /^Map of / })).findByRole(
        'button',
        {
          name: new RegExp(`^${stand.name},`),
        },
      ),
    );
    const drawer = await screen.findByRole('dialog', { name: stand.name });
    expect(within(drawer).queryByRole('button', { name: 'Edit stand' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add stand' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add zone' })).toBeNull();
    expect(onMap().queryByRole('button', { name: /, zone$/ })).toBeNull();
    expect(ground()).toBeTruthy();
  });
});
