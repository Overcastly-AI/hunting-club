import { REDUCED_MOTION_MEDIA } from '@huntclub/design';
import { useMediaQuery } from '@huntclub/ui/hooks/use-media-query';
import { useState, type RefObject } from 'react';
import { useElementSize, type Size } from '../components/useElementSize';
import { useColorTheme } from '../theme/useColorTheme';
import { useMapDrawing } from './basemap';
import { useSurfaceTheme } from './storedMapStyle';
import { type ClubMapProps } from './clubMapProps';
import { FALLBACK_SIZE } from './clubMapLayout';
import { type GroundMap } from './engine';
import { type View } from './plan';
import { useClubGround } from './useClubGround';
import { useEscapeKey } from './useEscapeKey';
import { useFitAndFocus } from './useFitAndFocus';
import { useYouFix } from './useLocate';
import { useAutoHide, useLayersOpen } from './useMapChrome';
import { useMapGestures } from './useMapGestures';
import { useMapLayers } from './useMapLayers';
import { useMapSearch } from './useMapSearch';
import { useMapTilt } from './useMapTilt';
import { useMapView } from './useMapView';
import { usePlacedLabels, useStandPicking } from './usePlacedLabels';
import { usePlanExtent } from './usePlanExtent';

/** What the map draws: its layers, its view, its ground and the names on it. */
function useMapScene(props: ClubMapProps, size: Size) {
  const layers = useMapLayers(props);
  const [layersOpen, setLayersOpen] = useLayersOpen(props.editing, props.covered);
  const autoHide = useAutoHide();
  const extent = usePlanExtent(props, size, layers.choices);
  const { insets } = extent;
  const camera = useMapView({
    fitTo: extent.fitTo,
    size,
    insets,
    interactive: props.interactive ?? false,
    // While something is drawn by tapping, the map holds still where it was.
    pin: Boolean(props.onMapClick),
    selectedPropertyId: props.selectedPropertyId,
  });
  const { shown, setView } = camera;
  const settled = useFitAndFocus(props, extent.footerRoom, { shown, setView, size, insets });
  // The map's theme: the chosen style's own (Night Scout, Red light), else the page's. Its page
  // theme hook stays subscribed, so a page theme change still renders the map again.
  useColorTheme();
  const drawing = useMapDrawing(layers.choices);
  // The surfaces floating over it (the stack, the pill and its card, Layers, a legend, and what
  // they portal out) in the night styles' own theme, else the page's (UI Director, 2026-12-11).
  const surfaces = useSurfaceTheme(layers.choices);
  const tilt = useMapTilt(props, layers.choices, drawing.theme);
  const reduceMotion = useMediaQuery(REDUCED_MOTION_MEDIA);
  const [groundMap, setGroundMap] = useState<GroundMap | null>(null);
  const { projection } = camera;
  const ground = { projection, tilted: tilt.tilted, map: groundMap, width: size.width };
  const placed = usePlacedLabels(props, extent, ground);
  const look = { theme: drawing.theme, tilted: tilt.tilted };
  const club = useClubGround(props, layers.choices, extent, look);
  const chrome = { layersOpen, setLayersOpen, autoHide, drawing, surfaces, reduceMotion };
  return {
    ...chrome,
    layers,
    extent,
    camera,
    settled,
    tilt,
    groundMap,
    setGroundMap,
    placed,
    club,
  };
}

/** What the admin does on the map: pick a stand, search, find themselves, and move it. */
function useMapActions(
  props: ClubMapProps,
  size: Size,
  frame: () => DOMRect | undefined,
  scene: ReturnType<typeof useMapScene>,
) {
  const { projection, view, setView } = scene.camera;
  const { insets, bounds } = scene.extent;
  const picking = useStandPicking(scene.placed.labels.groups, scene.extent.stands);
  useEscapeKey(!!props.standMenu, () => props.standMenu?.onClose());
  const move = (next: View) => {
    picking.setPicking(null);
    setView(next);
  };
  const search = useMapSearch(props, { projection, view, bounds, move, size, insets });
  const you = useYouFix(move, search.closeSearch);
  const gestures = useMapGestures(
    {
      interactive: props.interactive ?? false,
      onMapClick: props.onMapClick,
      projection,
      size,
      frame,
      move,
      moved: scene.autoHide.moved,
      still: scene.autoHide.still,
      closeLayers: () => scene.setLayersOpen(false),
      closePicker: () => picking.setPicking(null),
      closeMenu: () => props.standMenu?.onClose(),
    },
    scene.tilt.tilted,
  );
  return { picking, move, search, you, gestures };
}

/** Everything ClubMap draws and does, from its props and its box (`box`, measured). */
export function useClubMap(props: ClubMapProps, box: RefObject<HTMLDivElement | null>) {
  const size = useElementSize(box, FALLBACK_SIZE);
  const frame = (): DOMRect | undefined => box.current?.getBoundingClientRect();
  const scene = useMapScene(props, size);
  const actions = useMapActions(props, size, frame, scene);
  return { ...scene, ...actions, size, frame };
}

export type ClubMapModel = ReturnType<typeof useClubMap>;

/** What each part of ClubMap draws from: the page's props and the map's state. */
export interface ClubMapParts {
  props: ClubMapProps;
  map: ClubMapModel;
}
