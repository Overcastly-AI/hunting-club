import { type MapPack } from '@huntclub/shared';
import { useClubBasemap, useMapDrawing } from '../map/basemap';
import { useSurfaceTheme } from '../map/storedMapStyle';
import { useShellMapSurface } from '../shell/mapSurface';

/** How My club's map looks: its layers and map packs, and the theme of what sits round it. */
export function useClubMapLook(mapPacks: readonly MapPack[] | undefined) {
  // The shared club-map picture: the layer choices this browser made last, kept across reloads.
  const { layers, setLayers, packs, saved: savedBasemaps } = useClubBasemap(mapPacks);
  // The sheet and a stand's drawer rise over the map, and the desktop's side panel (Today) sits
  // beside it: all in its night style's theme, as the map's own chrome is (UI Director,
  // 2026-12-11, and on PR 370: a light panel beside a Red light map). The page's on the rest.
  const surfaces = useSurfaceTheme(layers).theme;
  // The whole shell round the map (the sidebar, the topbar, the inset, the phone's tab bar) too.
  useShellMapSurface(surfaces);
  // How the map draws, for the map key's marks.
  const drawing = useMapDrawing(layers);
  return { layers, setLayers, packs, savedBasemaps, surfaces, drawing };
}
