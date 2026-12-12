import { asksToFindLand, FIND_YOUR_LAND, type PlaceResult } from '@huntclub/shared';
import type { CameraRef } from '@maplibre/maplibre-react-native';
import { useState, type RefObject } from 'react';

import { flyToPlace, flyToPosition } from '../../map/resetCamera';
import type { ClubPlan } from '../store';
import type { EditorDispatch } from './useEditorState';
import type { EditorState } from './editorState';
import type { EditorCamera } from './useEditorCamera';

/**
 * Search for a place, and Find your land: asked while the editor knows nowhere to open, until
 * closed or answered.
 */
export function useFindLand(
  state: EditorState,
  dispatch: EditorDispatch,
  plan: ClubPlan | null,
  camera: EditorCamera,
  cameraRef: RefObject<CameraRef | null>,
) {
  const [findLandClosed, setFindLandClosed] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const searching =
    !state.edit &&
    (state.overMap === 'search' || (!!plan && asksToFindLand(camera.opensOn) && !findLandClosed));
  const closeSearch = () => {
    dispatch({ type: 'overMap', overMap: null });
    setFindLandClosed(true);
    setLocationNote(null);
  };
  const goToYou = async () => {
    setLocating(true);
    setLocationNote(null);
    const position = await camera.locate();
    setLocating(false);
    if (!position) return setLocationNote(FIND_YOUR_LAND.noLocation);
    flyToPosition(cameraRef.current, position);
    closeSearch();
  };
  const goToPlace = (result: PlaceResult) => {
    flyToPlace(cameraRef.current, result, camera.fitPadding());
    closeSearch();
  };
  return { searching, locating, locationNote, closeSearch, goToYou, goToPlace };
}

export type FindLand = ReturnType<typeof useFindLand>;
