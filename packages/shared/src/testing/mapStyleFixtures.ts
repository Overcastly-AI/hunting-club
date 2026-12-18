// Set-up shared by the MapLibre style tests. Not for production code.

import { basemapStyle, type MapStyle } from '../map/mapStyle';

export const ids = (style: MapStyle) => style.layers.map((l) => l.id);

export const urls = (style: MapStyle) =>
  Object.values(style.sources).flatMap((s) => [
    ...((s.tiles as string[] | undefined) ?? []),
    ...(typeof s.url === 'string' ? [s.url] : []),
  ]);

export const hybrid = basemapStyle('hybrid', { theme: 'dark' });

export const tilted = basemapStyle('hybrid', { theme: 'dark', tilted: true });
