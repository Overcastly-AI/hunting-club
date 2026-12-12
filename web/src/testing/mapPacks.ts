// Drives the Map packs page the way an admin does: the header's Build map pack opens the build
// Dialog, whose Start building asks for the pack; and reads each pack's Card.
import { fireEvent, screen, within } from '@testing-library/react';
import { BUILD_MAP_PACK, START_BUILD } from '../pages/MapPackBuild';
import { PACK_LIST } from '../pages/PackGrid';
import { findLoaded } from './app';

/** The header's Build map pack. */
export const buildButton = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: BUILD_MAP_PACK });

/** Opens the build Dialog; resolves to it. */
export async function openBuildDialog(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole('button', { name: BUILD_MAP_PACK }));
  return screen.findByRole('dialog', { name: BUILD_MAP_PACK });
}

/** Opens the build Dialog and asks for the pack (the basemap chosen first, if given). */
export async function startBuild(basemap?: string): Promise<HTMLElement> {
  const dialog = await openBuildDialog();
  if (basemap) fireEvent.click(within(dialog).getByRole('radio', { name: basemap }));
  fireEvent.click(within(dialog).getByRole('button', { name: START_BUILD }));
  return dialog;
}

/** The pack list, once it shows loaded (not the last list while it loads again, as after a build). */
export const packList = () => findLoaded(() => screen.getByRole('list', { name: PACK_LIST }));

/** Each pack's Card as its name, Badge, meta line and (a failed build) the reason. */
export async function packCards(): Promise<(string | null)[][]> {
  return within(await packList())
    .getAllByRole('listitem')
    .map((li) =>
      [...li.querySelectorAll('[data-slot="card-title"], [data-slot="badge"], p')].map(
        (e) => e.textContent,
      ),
    );
}
