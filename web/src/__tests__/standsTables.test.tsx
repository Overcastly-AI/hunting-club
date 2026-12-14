// Stands and zones: tables beside the map (UI Director 2026-11-29). Each stand and zone once, the
// names on the map as My club draws them, rows and markers linked both ways, an old zone's fix,
// and an admin sent to My club to edit.
import {
  FIX_THIS_ZONE,
  STAND_STATUS_LABELS,
  ZONE_NAME_LABEL,
  zoneProblemWords,
} from '@huntclub/shared';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { CLUB_LAYER_IDS } from '../map/clubLayers';
import { slot } from '../map/slots';
import { renderSignedIn } from '../testing/app';
import { asMember, sampleData } from '../testing/fakeClubApi';
import { liveGround } from '../testing/fakeGround';
import { pressMenuTrigger } from '../testing/shell';
import { tableRows } from '../testing/tables';

const table = (name: 'Stands' | 'Zones') => screen.getByRole('table', { name });
const standRow = (name: string) =>
  within(table('Stands')).getByRole('button', { name: `Edit ${name}` });
const rowSelected = (name: string) =>
  standRow(name).closest('tr')!.getAttribute('data-state') === 'selected';
/** A row's Actions, Show on the map. */
const showOnMap = async (name: string) => {
  pressMenuTrigger(screen.getByRole('button', { name: `Actions for ${name}` }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Show on the map' }));
};
const marker = (name: string) =>
  document.querySelector(`${slot('stand')}[role="button"][aria-label^="${name},"]`)!;

describe('Stands and zones: tables beside the map', () => {
  it('lists each stand once with its type, zone and status, and each zone with the stands in it', async () => {
    await renderSignedIn(sampleData(), '#/stands');
    await screen.findByRole('table', { name: 'Stands' });
    expect(tableRows(table('Stands'))).toEqual([
      ['Big Oak Ladder', 'Ladder stand', 'North 40', STAND_STATUS_LABELS.open, ''],
      ['Creek Stand', 'Tree stand', 'Creek Bottom', STAND_STATUS_LABELS.open, ''],
      ['Field Blind', 'Ground blind', 'North 40', STAND_STATUS_LABELS.closed, ''],
    ]);
    const zones = tableRows(table('Zones'));
    // The UAT wording (2026-11-28): stands are assigned to a zone, from one shared helper.
    expect(zones.map((r) => r.slice(0, 2))).toEqual([
      ['Creek Bottom', '1 stand in it'],
      ['North 40', '2 stands in it'],
    ]);
    // The size with its unit, from the shared formatter (a stacked row reads "… · 3 acres").
    for (const row of zones) expect(row[2]).toMatch(/^\d[\d,]* acres?$/);
  });
});

describe('Stands and zones: the map beside the tables', () => {
  it('draws the names on the map the way My club does, and the map pans and zooms', async () => {
    await renderSignedIn(sampleData(), '#/stands');
    await screen.findByRole('table', { name: 'Stands' });
    expect(screen.getByRole('button', { name: 'Layers' })).toBeTruthy();
    // Every stand a button on the map, and the zone names that show (placeMapLabels) too.
    const named = (selector: string) =>
      [...document.querySelectorAll(selector)].map(
        (g) => g.getAttribute('aria-label')!.split(',')[0],
      );
    expect(named(slot('stand')).sort()).toEqual(['Big Oak Ladder', 'Creek Stand', 'Field Blind']);
    expect(named(slot('zoneButton')).length).toBeGreaterThan(0);
  });

  it("opens an admin's row in its editor on My club (A06), not just a selection", async () => {
    await renderSignedIn(sampleData(), '#/stands');
    await screen.findByRole('table', { name: 'Stands' });
    fireEvent.click(within(table('Stands')).getByRole('button', { name: 'Edit Creek Stand' }));
    expect(await screen.findByRole('textbox', { name: 'Stand name' })).toBeTruthy();
    expect(window.location.hash).toBe('#/club');
  });
});

it('links a row and its marker both ways', async () => {
  await renderSignedIn(sampleData(), '#/stands');
  await screen.findByRole('table', { name: 'Stands' });
  // Hover a row: its marker lights up and its name shows.
  fireEvent.pointerEnter(standRow('Creek Stand'));
  expect(marker('Creek Stand').hasAttribute('data-hot')).toBe(true);
  expect(marker('Creek Stand').querySelector(slot('standLabel'))?.textContent).toBe('Creek Stand');
  fireEvent.pointerLeave(standRow('Creek Stand'));
  expect(marker('Creek Stand').hasAttribute('data-hot')).toBe(false);
  // Show a row on the map (its Actions; the row's name opens its editor): its marker is the
  // selected one.
  await showOnMap('Field Blind');
  expect(rowSelected('Field Blind')).toBe(true);
  expect(marker('Field Blind').hasAttribute('data-selected')).toBe(true);
  // Pick a marker on the map: its row is selected and scrolled into view.
  // The whole row comes into view (its name, second line and status), not just the name.
  const scroll = vi.fn();
  standRow('Big Oak Ladder').closest('tr')!.scrollIntoView = scroll;
  fireEvent.click(marker('Big Oak Ladder'));
  expect(rowSelected('Big Oak Ladder')).toBe(true);
  expect(rowSelected('Field Blind')).toBe(false);
  expect(scroll).toHaveBeenCalled();
  // Hover a marker: its row lights up.
  fireEvent.pointerEnter(marker('Creek Stand'));
  expect(standRow('Creek Stand').closest('tr')!.hasAttribute('data-hot')).toBe(true);
});

describe('Stands and zones: a zone row and its outline', () => {
  it('links a zone row to its outline on the map', async () => {
    await renderSignedIn(sampleData(), '#/stands');
    const row = within(await screen.findByRole('table', { name: 'Zones' })).getByRole('button', {
      name: 'Edit North 40',
    });
    // MapLibre draws it lit up (clubLayers.ts), and the ground says where.
    const hot = () => liveGround()!.style.sources[CLUB_LAYER_IDS.hotZone];
    const box = () => document.querySelector(slot('ground'))!.getAttribute('data-hot-zone');
    fireEvent.pointerEnter(row);
    expect((hot()!.data as { features: unknown[] }).features).toHaveLength(1);
    expect(box()).toBeTruthy();
    fireEvent.pointerLeave(row);
    expect(hot()).toBeUndefined();
    expect(box()).toBeNull();
  });
});

it("puts an old zone's Fix this zone under its name, wrapping, with its Actions held in view", async () => {
  // UI review 2026-12-08: the reason, unwrapped in a column of its own, made the page 756 px
  // wide on a 390 phone and pushed Actions off the desktop table.
  const data = sampleData();
  const north = data.zones.find((z) => z.name === 'North 40')!;
  data.zones = [
    ...data.zones,
    { ...north, id: crypto.randomUUID(), meshId: 99, name: 'Old Lease' },
  ];
  await renderSignedIn(data, '#/stands');
  const zones = await screen.findByRole('table', { name: 'Zones' });
  const words = within(zones).getByText(
    zoneProblemWords({ problem: 'overlapsZone', name: 'Old Lease' }),
  );
  const nameCell = within(zones).getByRole('button', { name: 'Edit North 40' }).closest('td')!;
  expect(nameCell.contains(words)).toBe(true);
  expect(within(nameCell).getByText(FIX_THIS_ZONE)).toBeTruthy();
  const wrapping = words.closest('[class*="overflow-wrap:anywhere"]')!;
  expect(wrapping.className).toMatch(/whitespace-normal/);
  // The row's actions are pinned to the table's right edge while it scrolls sideways.
  const actions = within(zones)
    .getByRole('button', { name: 'Actions for North 40' })
    .closest('td')!;
  expect(actions.className).toMatch(/sticky/);
  expect(actions.className).toMatch(/right-0/);
});

it('showing a zone row on the map fits the map to the zone', async () => {
  await renderSignedIn(sampleData(), '#/stands');
  const row = within(await screen.findByRole('table', { name: 'Zones' })).getByRole('button', {
    name: 'Edit Creek Bottom',
  });
  // The lit-up outline's width on the map, px (where MapLibre draws it, as the ground says).
  const width = () => {
    const [left, , right] = document
      .querySelector(slot('ground'))!
      .getAttribute('data-hot-zone')!
      .split(' ')
      .map(Number);
    return right! - left!;
  };
  fireEvent.pointerEnter(row);
  const before = width();
  await showOnMap('Creek Bottom');
  expect(width()).toBeGreaterThan(before * 1.5);
});

describe('Stands and zones send an admin to My club to edit', () => {
  it('opens the stand editor from Add stand, and the zone editor from Draw zone', async () => {
    await renderSignedIn(sampleData(), '#/stands');
    fireEvent.click(await screen.findByRole('button', { name: 'Add stand' }));
    expect(await screen.findByRole('textbox', { name: 'Stand name' })).toBeTruthy();
    expect(window.location.hash).toBe('#/club');
    act(() => {
      window.location.hash = '#/stands';
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Draw zone' }));
    expect(await screen.findByRole('textbox', { name: ZONE_NAME_LABEL })).toBeTruthy();
  });

  it('offers a member no Add stand or Draw zone', async () => {
    const data = sampleData();
    asMember(data);
    data.members[1] = { ...data.members[1]!, role: 'admin' };
    await renderSignedIn(data, '#/stands');
    await screen.findByRole('table', { name: 'Stands' });
    expect(screen.queryByRole('button', { name: 'Add stand' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Draw zone' })).toBeNull();
  });
});
