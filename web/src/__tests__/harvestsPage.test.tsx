// The Harvests page: the season the admin picks (a season preset or a custom range), summed up
// and listed, refreshed, its CSV export, a harvest uploaded from the app, and the last loaded
// harvests kept when the connection drops.
import {
  ClubApiRequestError,
  DATE_PROBLEMS,
  defaultSeason,
  localDay,
  localTimeZone,
  SEASON_BOUNDS,
  seasonName,
  seasonOf,
} from '@huntclub/shared';
import { fireEvent, screen } from '@testing-library/react';
import { onTestFinished } from 'vitest';
import type { WebClubServices } from '../cloud';
import * as download from '../download';
import {
  CUSTOM_RANGE,
  EXPORT_CSV,
  EXPORT_UNAVAILABLE,
  NO_HARVESTS,
  NO_RANGE,
  rangeLabel,
  REFRESH,
  SEASON_AT_A_GLANCE,
  SEASON_DATES,
} from '../pages/harvestsCopy';
import { afterKeptReads, renderSignedIn, servicesFor, settled, signInAt } from '../testing/app';
import { atTime, SAMPLE_TIME_ZONE } from '../testing/clock';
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
    afterKeptReads();
    // Another season loads at once; offline, the last loaded harvests stay.
    fireEvent.change(screen.getByLabelText('Season'), { target: { value: '2025' } });
    expect((await screen.findByRole('status')).textContent).toMatch(/No connection/);
  });
});

describe("harvest days in the club's time zone", () => {
  // An admin away from the club (here in Berlin, the club in Illinois): days are the club's.
  it("counts days in the club's time zone, not the admin's: Jan 31 23:30 Central stays Jan 31", async () => {
    vi.stubEnv('TZ', 'Europe/Berlin');
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    const save = vi.spyOn(download, 'saveFile').mockImplementation(() => undefined);
    const data = sampleData();
    data.club = { ...data.club!, timeZone: SAMPLE_TIME_ZONE };
    const lateNight = { ...data.harvests.find((h) => h.shared)!, id: crypto.randomUUID() };
    // 23:30 on 31 January in Chicago: already 1 February (06:30) in Berlin and in UTC.
    data.harvests.push({
      ...lateNight,
      species: 'Coyote',
      harvestedAt: '2027-02-01T05:30:00.000Z',
    });
    await openHarvests(data);
    // Still in the 2026–27 season, which closes on 31 January.
    await expectHarvestCount(6);
    const harvests = tableRows(screen.getByRole('table', { name: 'Harvests in the season' }));
    expect(harvests.filter((r) => r.includes('Coyote'))).toEqual([
      expect.arrayContaining(['January 31, 2027', 'Coyote']),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Export CSV' }));
    const lines = save.mock.calls[0]![1].split('\r\n');
    expect(lines.filter((l) => l.includes('Coyote'))).toEqual([
      expect.stringMatching(/^2027-01-31,Coyote,/),
    ]);
    save.mockRestore();
  });
});

describe("the default season where the club is (#519's follow-up)", () => {
  // 10 PM on 31 August in Illinois, where the admin's browser is (atTime): already 1 September,
  // the 2026–27 season, at a club in Berlin.
  const LAST_EVENING_OF_AUGUST = '2026-09-01T03:00:00.000Z';
  const clubIn = (timeZone: string) => {
    const data = sampleData();
    data.club = { ...data.club!, timeZone };
    return data;
  };

  it.each([
    ['already September at the club: its new season', 'Europe/Berlin', '2026'],
    ['still August at the club: the season before', SAMPLE_TIME_ZONE, '2025'],
  ])('opens on the season under way at the club once it loads (%s)', async (_, zone, season) => {
    atTime(LAST_EVENING_OF_AUGUST);
    await renderSignedIn(clubIn(zone), '#/harvests');
    await vi.waitFor(async () => expect((await seasonField()).value).toBe(season));
  });

  it('keeps a season the admin picked before the club loaded', async () => {
    atTime(LAST_EVENING_OF_AUGUST);
    const data = clubIn('Europe/Berlin');
    await signInAt('#/harvests', data, servicesFor(fakeClubClient(data, { slow: true })));
    // Picked while the club is still loading (the browser's default is 2025–26).
    fireEvent.change(await seasonField(), { target: { value: '2024' } });
    await settled();
    expect((await seasonField()).value).toBe('2024');
  });
});

// Harvests by season preset (UI Director 2026-11-29).
const today = localDay(new Date().toISOString(), localTimeZone());
const current = Number(defaultSeason(today).from.slice(0, 4));
const seasonField = () => screen.findByLabelText<HTMLSelectElement>('Season');

describe('Harvests by season: the season and its dates', () => {
  it('opens on the season under way, offers earlier ones and a custom range', async () => {
    await renderSignedIn(sampleData(), '#/harvests');
    const select = await seasonField();
    expect(select.value).toBe(String(current));
    const options = [...select.options].map((o) => o.textContent);
    expect(options[0]).toBe(seasonName(current));
    expect(options).toContain(seasonName(current - 1));
    expect(options.at(-1)).toBe(CUSTOM_RANGE.label);
    // The season's dates on the range trigger; their fields only once it is opened.
    expect(screen.queryByLabelText('Season starts')).toBeNull();
    expect(screen.getByRole('button', { name: new RegExp(`^${SEASON_DATES}`) }).textContent).toBe(
      `${SEASON_DATES}: ${rangeLabel(seasonOf(current))}`,
    );
  });

  it('names a range in short tabular dates, with the years only across a new year', () => {
    expect(rangeLabel({ from: '2026-11-01', to: '2026-12-03' })).toBe('Nov 1 to Dec 3');
    expect(rangeLabel({ from: '2026-09-01', to: '2027-01-31' })).toBe(
      'Sep 1, 2026 to Jan 31, 2027',
    );
    expect(rangeLabel({ from: '', to: '2026-12-03' })).toBe(NO_RANGE);
  });
});

it('opens the dates in a Popover; changing one makes the range custom', async () => {
  await renderSignedIn(sampleData(), '#/harvests');
  await seasonField();
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${SEASON_DATES}`) }));
  const start = await screen.findByLabelText<HTMLInputElement>('Season starts');
  expect(start.value).toBe(seasonOf(current).from);
  fireEvent.change(start, { target: { value: `${current}-11-01` } });
  expect((await seasonField()).value).toBe(CUSTOM_RANGE.value);
  expect(screen.getByRole('button', { name: new RegExp(`^${SEASON_DATES}`) }).textContent).toBe(
    `${SEASON_DATES}: ${rangeLabel({ from: `${current}-11-01`, to: seasonOf(current).to })}`,
  );
});

describe('Harvests by season: loading it', () => {
  it('refreshes the harvests from the toolbar and says when they were loaded', async () => {
    const { client } = await renderSignedIn(sampleData(), '#/harvests');
    await vi.waitFor(async () =>
      expect((await statCells('Season at a glance')).length).toBeGreaterThan(0),
    );
    expect(screen.getByText('Updated just now')).toBeTruthy();
    const loads = vi.spyOn(client, 'listHarvests');
    fireEvent.click(screen.getByRole('button', { name: REFRESH }));
    await vi.waitFor(() => expect(loads).toHaveBeenCalledTimes(1));
  });
});

it('loads the season picked, and offers Export CSV only once there is data', async () => {
  const { client } = await renderSignedIn(sampleData(), '#/harvests');
  const loads = vi.spyOn(client, 'listHarvests');
  fireEvent.change(await seasonField(), { target: { value: String(current - 2) } });
  expect(await screen.findByText(NO_HARVESTS.title)).toBeTruthy();
  // Still in the header (it keeps its shape), but disabled, and it says why.
  const unavailable = screen.getByRole<HTMLButtonElement>('button', { name: EXPORT_CSV });
  expect(unavailable.disabled).toBe(true);
  expect(unavailable.getAttribute('aria-describedby')).toBeTruthy();
  expect(document.getElementById(unavailable.getAttribute('aria-describedby')!)!.textContent).toBe(
    EXPORT_UNAVAILABLE.none,
  );
  // The club's harvests as they were just read: no request for another season (job X04).
  expect(loads).not.toHaveBeenCalled();
  afterKeptReads();
  fireEvent.change(await seasonField(), { target: { value: '2026' } });
  await vi.waitFor(async () =>
    expect((await statCells('Season at a glance'))[0]).toMatch(/^Total5/),
  );
  const available = screen.getByRole<HTMLButtonElement>('button', { name: EXPORT_CSV });
  expect(available.disabled).toBe(false);
  expect(available.hasAttribute('aria-describedby')).toBe(false);
  expect(loads).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/September 1, 2026 to/)).toBeNull();
});

describe('Harvests by season: a custom range', () => {
  it('a custom range starts from the season shown, and its dates are the admin’s', async () => {
    await renderSignedIn(sampleData(), '#/harvests');
    fireEvent.change(await seasonField(), { target: { value: CUSTOM_RANGE.value } });
    const start = await screen.findByLabelText<HTMLInputElement>('Season starts');
    expect(start.value).toBe(seasonOf(current).from);
    fireEvent.change(screen.getByLabelText('Season ends'), { target: { value: '2000-01-01' } });
    expect((await screen.findByRole('alert')).textContent).toMatch(/on or after its start/);
  });

  it('a custom range stays within the shared season bounds (min, max and its words)', async () => {
    await renderSignedIn(sampleData(), '#/harvests');
    fireEvent.change(await seasonField(), { target: { value: CUSTOM_RANGE.value } });
    const start = await screen.findByLabelText<HTMLInputElement>('Season starts');
    expect([start.min, start.max]).toEqual([SEASON_BOUNDS.earliest, SEASON_BOUNDS.latest]);
    fireEvent.change(start, { target: { value: '2001-01-01' } });
    expect((await screen.findByRole('alert')).textContent).toBe(DATE_PROBLEMS.seasonRange);
  });
});
