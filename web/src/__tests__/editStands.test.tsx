// Stands on My club (admins): placed with a tap or the keyboard, saved through the club API,
// edited from their details and deleted after a confirm step. Zones: editZones.test.tsx.
import { STAND_PROBLEMS, STAND_TYPE_LABELS } from '@huntclub/shared';
import { PILL_BOTTOM } from '@huntclub/design';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { SAVING } from '../map/MapPill';
import { sampleData } from '../testing/fakeClubApi';
import {
  addToMap,
  crossAt,
  drag,
  ground,
  MAP_W,
  tap,
  translateOf,
  stubPointerEvents,
} from '../testing/mapPointer';
import { slot } from '../map/slots';
import { myClub, nameField, placing, standButtons } from '../testing/editPlaces';

stubPointerEvents();

describe('stands on My club (admins): a new stand', () => {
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
});

describe('stands on My club (admins): saving', () => {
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
});

describe('stands on My club (admins): the keyboard and the confirm step', () => {
  it('places a stand from the keyboard, refuses a blank name with the shared rule, and cancels', async () => {
    const { spy } = await myClub();
    await addToMap('stand');
    // The cross is in the middle of the open map: under the pill, above the sheet or footer.
    const cross = crossAt();
    expect(cross[0]).toBe(MAP_W / 2);
    expect(cross[1]).toBeGreaterThan(PILL_BOTTOM);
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

describe('stands on My club (admins): editing', () => {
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
});
