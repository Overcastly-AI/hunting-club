// Drawing and editing a club's property line on My club, in tests.
import { fireEvent, screen, within } from '@testing-library/react';
import { renderSignedIn } from './app';
import { sampleData } from './fakeClubApi';
import { ADD_MENU, addToMap, ground, openPropertyEditor, translateOf } from './mapPointer';

/** The open line's corners (each a button on the map). */
export const corners = () => within(screen.getByRole('group', { name: 'Property line corners' }));

/** Where a corner is, in map px. */
export const cornerAt = translateOf;

/** Every corner of the open line, in map px. */
export const points = () =>
  corners()
    .getAllByRole('button')
    .map((c) => cornerAt(c));

/** The sample property's name (the migration names a club's first property after the club). */
export const PROPERTY = sampleData().properties[0]!.name;

/** My club for a club with no property yet, zoomed in to about 2 m per px, adding one. */
export async function noLineYet() {
  const data = sampleData();
  const view = await renderSignedIn({ ...data, properties: [], zones: [], stands: [] });
  for (let i = 0; i < 12; i++) fireEvent.keyDown(ground(), { key: '+' });
  const save = vi.spyOn(view.client, 'createProperty');
  await addToMap('property');
  return { ...view, save, data };
}

/**
 * My club with the sample property, its line open in the editor and the club API watched; with
 * `noZones`, a club with no zones yet (a line moved or redrawn away from its zones is refused).
 */
export async function editLine(noZones = false) {
  const data = sampleData();
  const view = await renderSignedIn(noZones ? { ...data, zones: [], stands: [] } : data);
  await screen.findByRole('button', { name: ADD_MENU });
  const save = vi.spyOn(view.client, 'updateProperty');
  await openPropertyEditor(PROPERTY);
  return { ...view, save };
}
