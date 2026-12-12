import {
  asksToFindLand,
  mapOpening,
  placeSearchNear,
  placeView,
  type Bounds,
  type PlaceResult,
} from '@huntclub/shared';
import { useState } from 'react';
import { type Size } from '../components/useElementSize';
import { type ClubMapProps } from './clubMapProps';
import { fitView, type Insets, type Projection, type View } from './plan';
import { useEscapeKey } from './useEscapeKey';

interface SearchArgs {
  projection: Projection | null;
  /** The view the admin moved to (null: not moved yet). */
  view: View | null;
  /** The club's ground, null with none yet. */
  bounds: Bounds | null;
  move: (view: View) => void;
  size: Size;
  insets: Insets;
}

/**
 * Search for a place, and Find your land (the shared asksToFindLand, as the app's club map editor
 * asks it): an interactive map with no ground to open on, not yet moved, asks where the land is
 * instead of showing its regional default in silence; Search (the stack's) asks the same at any
 * time. `searchMode` is what PlaceSearch shows (null: none). Esc closes it.
 */
export function useMapSearch(props: ClubMapProps, args: SearchArgs) {
  const [searching, setSearching] = useState(false);
  const [findClosed, setFindClosed] = useState(false);
  const findLand =
    !!props.findLand &&
    !findClosed &&
    !args.view &&
    !props.empty &&
    asksToFindLand(mapOpening({ ground: args.bounds }));
  const searchMode: Parameters<typeof placeSearchNear>[2] | null =
    props.interactive && !props.editing && !props.covered && args.projection
      ? searching
        ? 'search'
        : findLand
          ? 'findLand'
          : null
      : null;
  const closeSearch = () => {
    setSearching(false);
    setFindClosed(true);
  };
  const goToPlace = (result: PlaceResult) => {
    const to = placeView(result);
    const { width, height } = args.size;
    args.move(
      to.kind === 'bounds'
        ? fitView(to.bounds, width, height, args.insets)
        : { lon: to.center.lon, lat: to.center.lat, zoom: to.tileZoom },
    );
    closeSearch();
  };
  useEscapeKey(!!searchMode, closeSearch);
  return { searchMode, openSearch: () => setSearching(true), closeSearch, goToPlace };
}
