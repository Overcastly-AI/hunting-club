// A phone download saves what the map draws (shared `savedServicesDrawn`: the aerial, the
// elevation for the shading, the vector roads, water and names) with the chosen basemaps, each
// once, in its size, and never an export (contours, public land), which is live only.
import {
  DEFAULT_LAYER_CHOICES,
  estimatePack,
  savedServicesDrawn,
  STYLE_TILES,
  TILE_SERVICES,
  type Bounds,
} from '@huntclub/shared';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { DownloadAreaSheet, overlaysNote } from '../components/DownloadAreaSheet';
import { NotEnoughSpaceError } from '../../storage/diskSpace';
import type { DownloadRequest } from '../offline';
import {
  DETAIL_LEVELS,
  DOWNLOAD_LIMITS,
  downloadServices,
  estimateForLayers,
  formatBytes,
} from '../tiles';

const AREA: Bounds = [-94.01, 45.99, -93.99, 46.01];
const FULL = DETAIL_LEVELS.at(-1)!;

it('saves the basemaps, then only the cached services drawn, each once', () => {
  expect(downloadServices({ basemaps: ['aerial'] })).toEqual(['aerial']);
  expect(
    downloadServices({
      basemaps: ['vectors', 'dem'],
      overlays: ['aerial', 'contours', 'vectors', 'publicLand'],
    }),
  ).toEqual(['vectors', 'dem', 'aerial']);
  // Hunt Hybrid draws the aerial, the elevation and the vectors.
  expect(savedServicesDrawn(DEFAULT_LAYER_CHOICES).sort()).toEqual(['aerial', 'dem', 'vectors']);
  expect(overlaysNote(['aerial'], ['aerial'])).toBeNull();
  expect(overlaysNote(['aerial', 'dem'], ['aerial'])).toBe(
    `Also saves ${STYLE_TILES.dem.label}, which is on.`,
  );
  expect(overlaysNote(['aerial', 'dem', 'vectors'], ['aerial'])).toBe(
    `Also saves ${STYLE_TILES.dem.label} and ${STYLE_TILES.vectors.label}, which are on.`,
  );
});

it('sizes each service by its own tiles, each within the download limits', () => {
  const all = estimateForLayers(AREA, FULL, ['aerial', 'dem', 'vectors']);
  const each = (id: 'aerial' | 'dem' | 'vectors') =>
    estimatePack(AREA, FULL.minZoom, FULL.maxZoom, id).bytes;
  expect(all.bytes).toBe(each('aerial') + each('dem') + each('vectors'));
  expect(all.tooBig).toBe(false);
  // The vectors are small beside the photo.
  expect(each('vectors')).toBeLessThan(each('aerial'));
  // A state-sized area is still refused.
  expect(estimateForLayers([-100, 30, -80, 45], FULL, ['vectors']).tooBig).toBe(true);
  expect(TILE_SERVICES.vectors.averageTileBytes * DOWNLOAD_LIMITS.maxTiles).toBeLessThan(
    DOWNLOAD_LIMITS.maxBytes,
  );
});

it('saves both grounds by default, counts what the map draws and sends it with the request', async () => {
  const onStart = jest.fn<Promise<void>, [DownloadRequest]>().mockResolvedValue(undefined);
  await render(
    <DownloadAreaSheet
      visible
      bounds={AREA}
      overlays={savedServicesDrawn(DEFAULT_LAYER_CHOICES)}
      onStart={onStart}
      onClose={jest.fn()}
    />,
  );
  // Both grounds already hold everything Hybrid draws: no "Also saves" line.
  expect(screen.queryByText(/^Also saves/)).toBeNull();
  const size = formatBytes(estimateForLayers(AREA, FULL, ['aerial', 'vectors', 'dem']).bytes);
  await fireEvent.press(screen.getByRole('button', { name: `Download. About ${size}` }));
  expect(onStart.mock.calls[0]![0]).toMatchObject({ basemaps: ['aerial', 'vectors', 'dem'] });
  // Aerial alone: the shading and names Hybrid draws are saved too, and said so.
  await fireEvent.press(screen.getByRole('radio', { name: 'Aerial' }));
  expect(
    screen.getByText(
      `Also saves ${STYLE_TILES.dem.label} and ${STYLE_TILES.vectors.label}, which are on.`,
    ),
  ).toBeTruthy();
});

it('says so, and stays open, when the phone has no room for the download', async () => {
  const refused = new NotEnoughSpaceError(80_000_000);
  const onStart = jest.fn<Promise<void>, [DownloadRequest]>().mockRejectedValue(refused);
  const onClose = jest.fn();
  await render(<DownloadAreaSheet visible bounds={AREA} onStart={onStart} onClose={onClose} />);
  await fireEvent.press(screen.getByRole('button', { name: /^Download/ }));
  expect(await screen.findByText(refused.message)).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
});
