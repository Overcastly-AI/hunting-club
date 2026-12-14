// After a change to a stand or zone, on a slow connection (UAT 2026-12-05, iPhone): the club's
// lists load again after every change. Until they do, the page used to show what it had cached
// before the change: a deleted zone or stand came back, and stayed if the reload failed. Here the
// reload never answers: what the page shows is the change alone.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { CLUB_LAYER_IDS } from '../map/clubLayers';
import { liveGround } from '../testing/fakeGround';
import { sampleData } from '../testing/fakeClubApi';
import { translateOf, stubPointerEvents } from '../testing/mapPointer';
import {
  confirmDelete,
  myClub,
  openNorth40,
  standButtons,
  zoneButtons,
} from '../testing/editPlaces';

stubPointerEvents();

const stall = (view: Awaited<ReturnType<typeof myClub>>) => {
  vi.spyOn(view.client, 'listZones').mockReturnValue(new Promise(() => {}));
  vi.spyOn(view.client, 'listStands').mockReturnValue(new Promise(() => {}));
};

describe('after a change, on a slow connection (UAT 2026-12-05, iPhone): deleting', () => {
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
});

describe('after a change, on a slow connection (UAT 2026-12-05, iPhone): moving', () => {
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
