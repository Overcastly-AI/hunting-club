import type { MemoryClubData } from '@huntclub/shared/testing';
import { fireEvent, screen, within } from '@testing-library/react';
import { renderSignedIn } from './app';
import { sampleData } from './fakeClubApi';
import { ADD_MENU, onMap } from './mapPointer';

/** My club for the sample club, signed in as its admin, with the club API calls watched. */
export async function myClub(data: MemoryClubData = sampleData()) {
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
export const standButtons = onMap;
export const placing = () => within(screen.getByRole('group', { name: 'Stand being placed' }));
export const zoneButtons = onMap;
export const corners = () => within(screen.getByRole('group', { name: 'Zone corners' }));
export const nameField = (label: string) => screen.getByRole('textbox', { name: label });

/**
 * Opens North 40 from its name on the map (zone names show from the label zoom, as in the app:
 * zoom in until its name does).
 */
export function openNorth40() {
  const map = screen.getByRole('application', { name: /Arrow keys move the map/ });
  for (let i = 0; i < 4 && !zoneButtons().queryByRole('button', { name: 'North 40, zone' }); i++)
    fireEvent.keyDown(map, { key: '+' });
  fireEvent.click(zoneButtons().getByRole('button', { name: 'North 40, zone' }));
}

/** Delete zone (or stand), then its confirm step's own Delete. */
export function confirmDelete(noun: 'zone' | 'stand') {
  const label = `Delete ${noun}`;
  fireEvent.click(screen.getByRole('button', { name: label }));
  fireEvent.click(
    within(screen.getByRole('group', { name: label })).getByRole('button', { name: label }),
  );
}
