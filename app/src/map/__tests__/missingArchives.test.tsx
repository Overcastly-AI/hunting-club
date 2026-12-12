// An overlay whose hosted archive is not on the tile host yet (its build has not run): the Layers
// sheet says so on its row (the shared NOT_AVAILABLE_YET_NOTE) instead of the map drawing
// nothing. The real hook (useMissingArchives) against a stand-in host.
import {
  CONTOUR_ARCHIVE,
  hostedArchiveUrl,
  NOT_AVAILABLE_YET_NOTE,
  OVERLAY_LAYERS,
} from '@huntclub/shared';
import { fetchedUrl } from '@huntclub/shared/testing';
import { render, screen } from '@testing-library/react-native';

import { LayersSheet } from '../components/LayersSheet';
import { layersSheetChoices, layersSheetSaving } from '../../test-utils/mapFixtures';

jest.unmock('@huntclub/shared/useMissingArchives');

const sheet = (visible: boolean) => (
  <LayersSheet
    visible={visible}
    {...layersSheetChoices()}
    packs={[]}
    progress={{}}
    saving={layersSheetSaving()}
    onClose={jest.fn()}
  />
);

afterEach(() => jest.restoreAllMocks());

it('says the contours are not available yet while the host has no archive, and asks only when open', async () => {
  // The contours are a 404; public land is up.
  const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(
    async (input) =>
      new Response(fetchedUrl(input) === hostedArchiveUrl(CONTOUR_ARCHIVE) ? null : 'P', {
        status: fetchedUrl(input) === hostedArchiveUrl(CONTOUR_ARCHIVE) ? 404 : 206,
      }),
  );
  const view = await render(sheet(false));
  expect(fetch).not.toHaveBeenCalled();
  await view.rerender(sheet(true));
  const contours = await screen.findByRole('switch', { name: OVERLAY_LAYERS.contours.label });
  expect(await screen.findByText(NOT_AVAILABLE_YET_NOTE)).toBeTruthy();
  expect(contours.props.accessibilityState).toMatchObject({ disabled: true, checked: false });
  expect(screen.getAllByText(NOT_AVAILABLE_YET_NOTE)).toHaveLength(1);
  expect(fetch).toHaveBeenCalledTimes(2);
});
