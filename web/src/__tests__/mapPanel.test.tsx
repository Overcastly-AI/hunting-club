// My club's panel (docs/DESIGN.md "Map chrome"): beside the map on a desktop, the bottom sheet's
// body elsewhere (mapSheet.test.tsx): Today, the explainers, Stands and zones, the map key.
import { propertyLabel } from '@huntclub/shared';
import { fireEvent, screen, within } from '@testing-library/react';
import { PLACES_MENU_LABEL } from '../club/myClubCopy';
import { slot } from '../map/slots';
import { renderSignedIn } from '../testing/app';
import { sampleData } from '../testing/fakeClubApi';
import { desktop, detentOf, plan, sheet } from '../testing/mapChrome';
import { ADD_MENU, addToMap, openAddMenu, stubPointerEvents } from '../testing/mapPointer';

stubPointerEvents();

describe('on a desktop', () => {
  it('keeps the conditions in the side panel, always shown, and no pill over the map beside it', async () => {
    desktop();
    await renderSignedIn();
    const panel = within(screen.getByRole('complementary', { name: 'Club panel' }));
    expect(panel.getByRole('heading', { level: 2, name: 'Today' })).toBeTruthy();
    expect(panel.getByRole('list', { name: 'Conditions today' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Club panel' })).toBeNull();
    // While Today shows in the side panel, the map has no sunset pill (UI Director, 2026-12-03).
    expect(plan().querySelector(slot('pill'))).toBeNull();
    expect(screen.queryByRole('button', { name: /^Today at the property/ })).toBeNull();
    // Editing still puts Done and Cancel in the pill.
    await addToMap('stand');
    expect(plan().querySelector(slot('editPill'))).toBeTruthy();
  });

  it('keeps the pill where the panel is a sheet (phones, tablets), at its peek or raised', async () => {
    // No desktop media: the panel is the bottom sheet, folded to its peek.
    await renderSignedIn();
    expect(screen.queryByRole('complementary', { name: 'Club panel' })).toBeNull();
    expect(detentOf()).toBe('peek');
    expect(plan().querySelector(slot('pill'))).toBe(
      screen.getByRole('button', { name: /^Today at the property/ }),
    );
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Show more' }));
    expect(detentOf()).toBe('half');
    expect(plan().querySelector(slot('pill'))).toBeTruthy();
  });
});

it('keeps each explainer to one line: Out now with its link, the overdue alert with details', async () => {
  desktop();
  await renderSignedIn();
  const outNow = (await screen.findByRole('heading', { level: 2, name: 'Out now' })).closest(
    'section',
  )!;
  const line = outNow.querySelector('p')!;
  expect(line.classList.contains('truncate')).toBe(true);
  expect(within(line).getByRole('link', { name: 'Get the app' })).toBeTruthy();
  const overdue = screen.getByText(/^Overdue alert at sunset \+ \d+ min\.$/);
  expect(overdue.closest('.truncate')).toBeTruthy();
});

describe('the panel (and the sheet body)', () => {
  it('heads Stands and zones with one row: the title and one "+" menu, Add property in it', async () => {
    desktop();
    await renderSignedIn();
    const title = await screen.findByRole('heading', { level: 2, name: 'Stands and zones' });
    const head = within(title.parentElement!);
    expect(
      head.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent),
    ).toEqual([ADD_MENU]);
    // "+ Add": its word shows, and starts its name.
    expect(head.getByRole('button', { name: ADD_MENU }).textContent).toBe(PLACES_MENU_LABEL);
    expect(ADD_MENU.startsWith(PLACES_MENU_LABEL)).toBe(true);
    const menu = within(await openAddMenu());
    expect(menu.getAllByRole('menuitem').map((b) => b.textContent)).toEqual([
      'Add stand',
      'Add zone',
      'Add property',
    ]);
    // The club summary keeps Members, never the stand and zone counts again.
    const summary = within(screen.getByRole('list', { name: 'Club summary' }));
    expect(summary.queryByText(/^(Stands|Zones)$/)).toBeNull();
    expect(summary.getByText('Members')).toBeTruthy();
    // A row per stand and zone: its icon, its name and a chevron.
    const rows = within(screen.getByRole('list', { name: 'Stands and zones' })).getAllByRole(
      'button',
    );
    expect(rows.map((r) => r.textContent)).toEqual([
      // The club's properties first, each with its acres.
      propertyLabel(sampleData().properties[0]!),
      'Creek Stand',
      'Big Oak Ladder',
      // A closed stand says so on its row.
      'Field BlindClosed',
      'North 40',
      'Creek Bottom',
    ]);
    for (const row of rows) expect(row.querySelectorAll('svg')).toHaveLength(2);
    // A stand's row opens its details, as the map does.
    fireEvent.click(rows[2]!);
    expect(await screen.findByRole('dialog', { name: 'Big Oak Ladder' })).toBeTruthy();
  });
});

it('folds the map key away under one line, off the map', async () => {
  desktop();
  await renderSignedIn();
  const key = (await screen.findByText('Map key')).closest('details')!;
  expect(key.open).toBe(false);
  expect(key.closest(slot('map'))).toBeNull();
  expect([...key.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
    'Property line',
    'Club zone',
    'Stand',
    'Stand you opened',
  ]);
  expect(key.querySelector(slot('propertyLine'))).toBeTruthy();
  expect(key.querySelector(slot('zone'))).toBeTruthy();
});
