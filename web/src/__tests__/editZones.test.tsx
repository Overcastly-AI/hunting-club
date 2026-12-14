// Zones on My club (admins): drawn with the polygon tool under the shared shape rules, saved
// through the club API, and opened again from the map or the Stands and zones list.
import {
  ZONE_NAME_PROBLEM,
  ZONE_SHAPE_PROBLEMS,
  zoneShapeProblem,
  type Stand,
  suggestedZoneName,
  FIX_THIS_ZONE,
  fixThisZoneNote,
  zoneProblemWords,
} from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderSignedIn } from '../testing/app';
import { asMember, sampleData } from '../testing/fakeClubApi';
import { addToMap, ground, onMap, tap, stubPointerEvents } from '../testing/mapPointer';
import { corners, myClub, nameField, zoneButtons } from '../testing/editPlaces';

stubPointerEvents();

describe('zones on My club (admins): drawing', () => {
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
    expect(zoneShapeProblem(sent.boundary)).toBeNull();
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
});

describe('zones on My club (admins): the shape rules', () => {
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
});

describe('zones on My club (admins): a saved area', () => {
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

describe('the Stands and zones list (admins)', () => {
  it('opens a saved area for editing from its row, as the map does', async () => {
    await myClub();
    const list = within(screen.getByRole('list', { name: 'Stands and zones' }));
    fireEvent.click(list.getByRole('button', { name: 'Edit Creek Bottom' }));
    expect((nameField('Zone name') as HTMLInputElement).value).toBe('Creek Bottom');
    expect(corners().getAllByRole('button')).toHaveLength(5);
    // While one is open, the others wait.
    expect(list.getByRole<HTMLButtonElement>('button', { name: 'Edit North 40' }).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('group', { name: 'Zone corners' })).toBeNull();
  });
});

describe('a member on My club', () => {
  it('cannot add or edit stands or zones', async () => {
    const data = sampleData();
    asMember(data);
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
