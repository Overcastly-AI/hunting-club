import { expect, jobFixme } from '../fixtures';

/**
 * Three corners in the property's open east end, clear of North 40 and Creek Bottom, as fractions
 * of the map's box (the editor opens fitted to the property, at both sizes).
 */
const CORNERS = [
  { x: 0.76, y: 0.58 },
  { x: 0.86, y: 0.58 },
  { x: 0.81, y: 0.66 },
];

jobFixme(
  'A07',
  'Drawing a zone takes 7 clicks (budget 6): Stands and zones, Draw zone, three corners, then Close shape (or the first corner again) before Done; Done does not close a shape of three or more corners.',
  async (journey, page) => {
    await journey.openPage('stands');
    await journey.click(page.getByRole('button', { name: 'Draw zone' }));
    const name = page.getByRole('textbox', { name: 'Zone name' });
    await journey.started(name);
    const map = page.getByRole('application', { name: /^Map of / });
    const box = (await map.boundingBox())!;
    for (const corner of CORNERS)
      await journey.clickAt(map, { x: box.width * corner.x, y: box.height * corner.y });
    await name.fill('Hollow');
    // Done closes the shape and saves it (what the budget asks for).
    await journey.click(
      page.getByRole('group', { name: 'Drawing zone' }).getByRole('button', { name: 'Done' }),
    );
    const places = page.getByRole('region', { name: 'Stands and zones' });
    await expect(places.getByRole('button', { name: 'Edit Hollow' })).toBeVisible();
  },
);
