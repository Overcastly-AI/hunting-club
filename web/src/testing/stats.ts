// Reads a named list of readouts (the Harvests summary Cards, a FactList) the way a person
// reads it, so a test asserts a readout inside its own list, never a word the shell also shows.
import { screen, within } from '@testing-library/react';

/** The named list of readouts, once it shows. */
export const statGrid = (name: string) => screen.findByRole('list', { name });

/** The named list's items as "Label value" (and hint), once it shows. */
export async function statCells(name: string) {
  return within(await statGrid(name))
    .getAllByRole('listitem')
    .map((li) => li.textContent);
}
