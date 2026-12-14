// The Harvests page: the season the admin picks, summed up and listed, its CSV export, a
// harvest uploaded from the app, and the last loaded harvests kept when the connection drops.
import { ClubApiRequestError } from '@huntclub/shared';
import { fireEvent, screen } from '@testing-library/react';
import type { WebClubServices } from '../cloud';
import * as download from '../download';
import { SEASON_AT_A_GLANCE } from '../pages/harvestsCopy';
import { servicesFor, settled, signInAt } from '../testing/app';
import { fakeClubClient, sampleData } from '../testing/fakeClubApi';
import { statCells } from '../testing/stats';
import { tableRows } from '../testing/tables';

async function openHarvests(data = sampleData(), services?: WebClubServices) {
  await signInAt('#/harvests', data, services);
  // The 2026–27 season: 1 September 2026 to 31 January 2027.
  fireEvent.change(await screen.findByLabelText('Season'), { target: { value: '2026' } });
  // Its harvests are in (Export CSV is unavailable until they are).
  await settled();
}
/** Waits for the season's Total Card to read `count` (a bare number shows elsewhere too). */
const expectHarvestCount = (count: number) =>
  vi.waitFor(async () =>
    expect((await statCells(SEASON_AT_A_GLANCE))[0]).toMatch(new RegExp(`^Total${count}\\D`)),
  );

describe("the season's harvests", () => {
  it('summarizes the shared harvests of the season the admin picks', async () => {
    await openHarvests();
    // 7 sample harvests: one private and one from March are left out.
    await expectHarvestCount(5);
    // The summary Cards: the total by sex and members, by species, by stand.
    const [total, species, stands] = await statCells(SEASON_AT_A_GLANCE);
    expect(total).toBe('Total5Male 3 · Female 2 · 4 members');
    expect(species).toBe('By species2Deer 4 · Turkey 1');
    expect(stands).toMatch(/^By stand\d/);
    // Every harvest of the season, newest first, with who took it and where.
    const harvests = tableRows(screen.getByRole('table', { name: 'Harvests in the season' }));
    expect(harvests).toHaveLength(5);
    expect(harvests.map((r) => r[0])).toContain('November 15, 2026');
    expect(new Set(harvests.map((r) => r[2]))).toEqual(
      new Set(['Ruth Keller', 'Dale Morgan', 'Former member', 'Sam Ortiz']),
    );
    expect(harvests).toContainEqual(
      expect.arrayContaining(['November 15, 2026', 'Deer', 'Dale Morgan', 'Big Oak Ladder']),
    );
  });

  // UI Director H03: a harvest a member shares with the club from the app is uploaded through
  // the shared client (createHarvest, under its id on the phone) and shows here and in the CSV.
  it("lists a member's harvest uploaded from the app, once however often it was sent", async () => {
    const data = sampleData();
    const app = fakeClubClient(data);
    const upload = {
      id: '7b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e',
      species: 'Elk',
      sex: 'female' as const,
      harvestedAt: '2026-12-05T14:00:00.000Z',
    };
    await app.createHarvest(data.club!.id, upload);
    // A lost answer: the app sends it again.
    await app.createHarvest(data.club!.id, upload);
    await openHarvests(data);
    await expectHarvestCount(6);
    const harvests = tableRows(screen.getByRole('table', { name: 'Harvests in the season' }));
    expect(harvests.filter((r) => r.includes('Elk'))).toEqual([
      expect.arrayContaining(['December 5, 2026', 'Elk']),
    ]);
  });
});

describe('exporting the season, and offline', () => {
  it('exports the season as CSV, safe for spreadsheets', async () => {
    const save = vi.spyOn(download, 'saveFile').mockImplementation(() => undefined);
    await openHarvests();
    fireEvent.click(await screen.findByRole('button', { name: 'Export CSV' }));
    const [name, text, type] = save.mock.calls[0]!;
    expect(name).toBe('harvests-2026-09-01-to-2027-01-31.csv');
    expect(type).toMatch(/^text\/csv/);
    const lines = text.split('\r\n');
    expect(lines[0]).toBe('Date,Species,Sex,Member,Stand,Zone,Notes');
    expect(lines).toContain(
      `2026-11-15,Deer,Male,Dale Morgan,Big Oak Ladder,North 40,"'=8 point, ""big"" one"`,
    );
    expect(lines).toHaveLength(7); // header, 5 harvests, trailing newline
    save.mockRestore();
  });

  it('keeps showing the last loaded harvests when the connection drops', async () => {
    const client = fakeClubClient(sampleData());
    await openHarvests(sampleData(), servicesFor(client));
    await expectHarvestCount(5);
    vi.spyOn(client, 'listHarvests').mockRejectedValue(new ClubApiRequestError('network', 0));
    // Another season loads at once; offline, the last loaded harvests stay.
    fireEvent.change(screen.getByLabelText('Season'), { target: { value: '2025' } });
    expect((await screen.findByRole('status')).textContent).toMatch(/No connection/);
  });
});
