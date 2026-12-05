// A phone download saves the cached overlays that are on (hillshade, water) with the basemaps,
// in its size, and never an export (contours, roads), which is live only.
import { estimatePack, OVERLAY_TILES, type Bounds } from '@huntclub/shared';
import { fireEvent, render, screen } from '@testing-library/react-native';

import {
  DownloadAreaSheet,
  estimateForLayers,
  overlaysNote,
} from '../components/DownloadAreaSheet';
import type { DownloadRequest } from '../offline';
import { DETAIL_LEVELS, DOWNLOAD_LIMITS, downloadServices, formatBytes } from '../tiles';

const AREA: Bounds = [-94.01, 45.99, -93.99, 46.01];
const FULL = DETAIL_LEVELS.at(-1)!;

it('saves the basemaps, then only the cached overlays', () => {
  expect(downloadServices({ basemaps: ['aerial'] })).toEqual(['aerial']);
  expect(
    downloadServices({
      basemaps: ['topo', 'aerial'],
      overlays: ['hillshade', 'contours', 'water'],
    }),
  ).toEqual(['topo', 'aerial', 'hillshade', 'water']);
  expect(overlaysNote(['aerial'])).toBeNull();
  expect(overlaysNote(['aerial', 'hillshade'])).toBe('Also saves Hillshade, which is on.');
  expect(overlaysNote(['aerial', 'hillshade', 'water'])).toBe(
    'Also saves Hillshade and Water, which are on.',
  );
});

it('sizes the overlays by their own tiles, each layer within the download limits', () => {
  const both = estimateForLayers(AREA, FULL, ['aerial', 'hillshade', 'water']);
  const each = (id: 'aerial' | 'hillshade' | 'water') =>
    estimatePack(AREA, FULL.minZoom, FULL.maxZoom, id).bytes;
  expect(both.bytes).toBe(each('aerial') + each('hillshade') + each('water'));
  expect(both.tooBig).toBe(false);
  // The overlays are small beside the photo.
  expect(each('hillshade') + each('water')).toBeLessThan(each('aerial'));
  // A state-sized area is still refused, overlays or not.
  expect(estimateForLayers([-100, 30, -80, 45], FULL, ['hillshade']).tooBig).toBe(true);
  expect(OVERLAY_TILES.hillshade.averageTileBytes * DOWNLOAD_LIMITS.maxTiles).toBeLessThan(
    DOWNLOAD_LIMITS.maxBytes,
  );
});

it('names the overlays it saves, counts them in the size and sends them with the request', async () => {
  const onStart = jest.fn<Promise<void>, [DownloadRequest]>().mockResolvedValue(undefined);
  await render(
    <DownloadAreaSheet
      visible
      bounds={AREA}
      overlays={['hillshade', 'water']}
      onStart={onStart}
      onClose={jest.fn()}
    />,
  );
  expect(screen.getByText('Also saves Hillshade and Water, which are on.')).toBeTruthy();
  const size = formatBytes(
    estimateForLayers(AREA, FULL, ['topo', 'aerial', 'hillshade', 'water']).bytes,
  );
  await fireEvent.press(screen.getByRole('button', { name: `Download. About ${size}` }));
  expect(onStart.mock.calls[0]![0]).toMatchObject({
    basemaps: ['topo', 'aerial'],
    overlays: ['hillshade', 'water'],
  });
});
