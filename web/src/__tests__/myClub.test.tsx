import {
  BASEMAPS,
  DAY_MS,
  polygonBounds,
  READOUT_LABELS,
  type MapPack,
  type Member,
} from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { OVERDUE_ALERT_LABEL } from '@huntclub/shared';
import { SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import { DOWNLOAD_PATH } from '@huntclub/shared/app';
import { BASEMAP_STORAGE_KEY } from '../map/basemap';
import { MAP_EMPTY, NEEDS_YOU_EMPTY, NO_LINE, OUT_NOW_EMPTY, overdueLine } from '../pages/MyClub';
import { renderSignedIn } from '../testing/app';
import { sampleData } from '../testing/fakeClubApi';
import { ADD_MENU } from '../testing/mapPointer';
import { packArchive, packFetch } from '../testing/packArchive';

const iso = (ms: number) => new Date(ms).toISOString();

/** The Needs you list's rows: title, detail and where its button goes ("In the app" if none). */
async function needsYou() {
  const section = (await screen.findByRole('heading', { level: 2, name: /^Needs you/ })).closest(
    'section',
  )!;
  return within(section)
    .queryAllByRole('listitem')
    .map((row) => ({
      text: row.querySelector('.row-item__text')!.textContent,
      to:
        row.querySelector('a')?.getAttribute('href') ?? row.textContent!.match(/In the app$/)?.[0],
    }));
}

/** The conditions strip's cells as "Label value" (in the card the top pill drops). */
const strip = () =>
  within(screen.getByRole('list', { name: 'Conditions today' }))
    .getAllByRole('listitem')
    .map((cell) => cell.textContent);

/** The map's stands: buttons that open each stand's details. */
const stands = () => screen.getByRole('group', { name: 'Stands' });

describe('My club', () => {
  it('lists what needs the admin, most urgent first, each with the page that deals with it', async () => {
    const data = sampleData();
    const now = Date.now();
    const guest: Member = { ...data.members[2]!, expiresAt: iso(now + 3 * DAY_MS) };
    data.members = [data.members[0]!, data.members[1]!, guest];
    data.subscription = {
      ...data.subscription!,
      status: 'trialing',
      paidThrough: iso(now + 2 * DAY_MS),
    };
    data.invites.push({
      id: '7b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d01',
      clubId: data.club!.id,
      token: '0f'.repeat(16),
      role: 'member',
      uses: 0,
      expiresAt: iso(now + 10 * DAY_MS),
      createdAt: iso(now),
      updatedAt: iso(now),
    });
    await renderSignedIn(data);
    expect(await needsYou()).toEqual([
      { text: 'The free trial ends in 2 daysBilling starts then.', to: '#/billing' },
      { text: 'A map pack did not buildUSGS did not answer', to: '#/maps' },
      { text: 'A guest pass ends in 3 daysSam Ortiz', to: '#/roster' },
      { text: '1 invite not used yetNobody has joined with them.', to: '#/roster' },
    ]);
    expect(screen.getByRole('heading', { level: 2, name: 'Needs you 4' })).toBeTruthy();
  });

  it('offers an admin the draw tool when there is no property line, and that nothing else needs them', async () => {
    const data = sampleData();
    const { boundary: _none, ...club } = data.club!;
    await renderSignedIn({ ...data, club, areas: [], stands: [] });
    expect(await needsYou()).toEqual([
      { text: expect.stringMatching(/^Draw your property line/), to: undefined },
    ]);
    const needs = screen.getByRole('heading', { level: 2, name: /^Needs you/ }).closest('section')!;
    const row = within(needs)
      .getByText(/^Draw your property line/)
      .closest('li')!;
    expect(within(row).getByRole('button', { name: 'Draw' })).toBeTruthy();
    // The map goes anywhere, under the club's pill, with no empty plate in the way.
    expect(screen.getByText(NO_LINE)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: ADD_MENU }));
    expect(screen.getByRole('button', { name: 'Draw property line' })).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 3, name: MAP_EMPTY.title })).toBeNull();
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeTruthy();
  });

  it('tells a member the map is empty, with no way to draw', async () => {
    const data = sampleData();
    const { boundary: _none, ...club } = data.club!;
    // The signed-in person is a member; the club's admin is someone else.
    data.members[0] = { ...data.members[0]!, role: 'member' };
    data.members[1] = { ...data.members[1]!, role: 'admin' };
    await renderSignedIn({ ...data, club, areas: [], stands: [] });
    const map = (await screen.findByRole('heading', { level: 3, name: MAP_EMPTY.title })).closest(
      '.plan__empty',
    )!;
    // The empty map uses the EmptyState pattern: an icon, a title and one line, on a plate.
    expect(map.querySelector('.ui-empty__icon svg')).toBeTruthy();
    expect(within(map as HTMLElement).getByText(MAP_EMPTY.line)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /property line|^Draw$/ })).toBeNull();
    expect(await needsYou()).toEqual([
      { text: expect.stringMatching(/^Draw your property line/), to: 'In the app' },
    ]);
  });

  it('shows nothing to do when nothing needs the admin', async () => {
    const data = sampleData();
    await renderSignedIn({ ...data, mapPacks: data.mapPacks.filter((p) => p.status === 'ready') });
    const empty = await screen.findByRole('heading', { level: 3, name: NEEDS_YOU_EMPTY.title });
    expect(empty.closest('.ui-empty')!.querySelector('.ui-empty__icon svg')).toBeTruthy();
    expect(screen.getByText(NEEDS_YOU_EMPTY.line)).toBeTruthy();
    expect(await needsYou()).toEqual([]);
  });

  it('reads out sunrise, sunset and the overdue alert time at the property, never shooting hours, and no wind or temperature', async () => {
    await renderSignedIn();
    await screen.findByRole('heading', { level: 1, name: 'Oak Ridge Hunt Club' });
    // Not on the map until asked for: a tap on the pill drops the card.
    expect(screen.queryByRole('list', { name: 'Conditions today' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Today at the property/ }));
    const cells = strip();
    expect(cells.map((c) => c!.replace(/\d.*$/, ''))).toEqual([
      READOUT_LABELS.sunrise,
      READOUT_LABELS.sunset,
      OVERDUE_ALERT_LABEL,
    ]);
    for (const cell of cells) expect(cell).toMatch(/\d{1,2}:\d{2} (AM|PM)$/);
    // The alert is sunset plus the club's grace (30 minutes).
    const minutes = (cell: string) => {
      const [, h, m, ampm] = cell.match(/(\d{1,2}):(\d{2}) (AM|PM)$/)!;
      return ((Number(h) % 12) + (ampm === 'PM' ? 12 : 0)) * 60 + Number(m);
    };
    expect(minutes(cells[2]!) - minutes(cells[1]!)).toBe(30);
    expect(document.body.textContent).not.toMatch(
      new RegExp(`${READOUT_LABELS.wind}|${READOUT_LABELS.temperature}`),
    );
    // One line in the panel; its details button gives the whole rule.
    const words = overdueLine(30);
    expect(words.line).toBe('Overdue alert at sunset + 30 min.');
    expect(await screen.findByText(words.line)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: words.label }));
    expect(
      within(screen.getByRole('group', { name: words.label })).getByText(
        /overdue alert goes to the club .* at sunset plus 30 minutes\./,
      ),
    ).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/shooting|first light|last light/i);
  });

  it('says in one line that live positions are in the app, never a blank or made-up Out now list', async () => {
    await renderSignedIn();
    const section = (await screen.findByRole('heading', { level: 2, name: 'Out now' })).closest(
      'section',
    )!;
    const lines = section.querySelectorAll('p');
    expect(lines).toHaveLength(1);
    expect(lines[0]!.textContent).toBe(`${OUT_NOW_EMPTY.line} ${OUT_NOW_EMPTY.link}`);
    expect(
      within(section).getByRole('link', { name: OUT_NOW_EMPTY.link }).getAttribute('href'),
    ).toBe(DOWNLOAD_PATH);
    expect(within(section).queryByRole('listitem')).toBeNull();
  });

  it("draws the club's ready map pack under the plan, read from its own origin", async () => {
    const data = sampleData();
    const pack = data.mapPacks.find(
      (p): p is Extract<MapPack, { status: 'ready' }> => p.status === 'ready',
    )!;
    const fetch = packFetch(pack, packArchive(polygonBounds(SAMPLE_PROPERTY.boundary)));
    vi.stubGlobal('fetch', fetch);
    try {
      await renderSignedIn(data);
      const map = await screen.findByRole('img', { name: /^Map of Oak Ridge Hunt Club/ });
      // The pack is topo: it shows under live tiles of its own basemap.
      fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
      fireEvent.click(screen.getByRole('radio', { name: 'Topo' }));
      const packImages = () =>
        map.querySelectorAll('.plan__basemap:not(.plan__basemap--live) image');
      await waitFor(() => expect(packImages().length).toBeGreaterThan(0));
      expect(map.querySelector('.plan__credit')!.textContent).toBe(BASEMAPS.topo.credit);
      for (const [url] of fetch.mock.calls) expect(url).toBe(`/${pack.s3Key}`);
      for (const image of packImages()) {
        expect(image.getAttribute('href')).toMatch(/^data:image\/jpeg;base64,/);
      }
      // Live tiles go over it (it shows where they cannot load).
      const live = map.querySelector('.plan__basemap--live')!;
      expect(live.compareDocumentPosition(packImages()[0]!)).toBe(Node.DOCUMENT_POSITION_PRECEDING);
    } finally {
      vi.unstubAllGlobals();
      localStorage.removeItem(BASEMAP_STORAGE_KEY); // the Topo choice is remembered
    }
  });

  it('draws the plan alone when the pack cannot be read (offline)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
    );
    try {
      await renderSignedIn();
      const map = await screen.findByRole('img', { name: /^Map of Oak Ridge Hunt Club/ });
      await waitFor(() => expect(stands().querySelectorAll('.plan__stand')).toHaveLength(3));
      // The grid under the live tiles, which a browser with no connection cannot load.
      expect(map.querySelector('.plan__grid')).toBeTruthy();
      for (const image of map.querySelectorAll('image')) {
        expect(image.getAttribute('href')).toMatch(/^https:\/\/basemap\.nationalmap\.gov\//);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('draws the property line, areas and stands, and names the club and what it holds', async () => {
    await renderSignedIn();
    const map = await screen.findByRole('img', { name: /^Map of Oak Ridge Hunt Club/ });
    expect(map.getAttribute('aria-label')).toBe(
      'Map of Oak Ridge Hunt Club: the property line, 2 areas and 3 stands. Arrow keys move the map; plus and minus zoom in and out.',
    );
    // Stands open their details, so they are buttons on the layer over the picture.
    await waitFor(() => expect(stands().querySelectorAll('.plan__stand')).toHaveLength(3));
    expect(map.querySelectorAll('.plan__area')).toHaveLength(2);
    expect(map.querySelectorAll('.plan__line')).toHaveLength(1);
    expect(screen.getByText('640 acres, 3 stands, 2 areas')).toBeTruthy();
    // No positions: nobody's location reaches the club service.
    expect(map.querySelectorAll('.plan__hunter, circle')).toHaveLength(0);
  });
});
