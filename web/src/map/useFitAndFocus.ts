import { useEffect, useRef, useState, type RefObject } from 'react';
import { type Size } from '../components/useElementSize';
import { type ClubMapProps } from './clubMapProps';
import { fitView, panView, viewProjection, type Insets, type View } from './plan';

/** What a fit or a focus moves: the view drawn now, and the view to move to. */
interface Camera {
  shown: RefObject<View | null>;
  setView: (view: View) => void;
  size: Size;
  insets: Insets;
}

/**
 * Fits `fit.bounds` once per `fit.key` (ClubMapProps.fit). Says whether the fit asked for is
 * carried out: the key is committed with the view it made.
 */
function useFitOnce(fit: ClubMapProps['fit'], camera: Camera): boolean {
  const fitted = useRef<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    if (!fit) {
      fitted.current = null;
      setDone(null);
      return;
    }
    if (fitted.current === fit.key) return;
    fitted.current = fit.key;
    // Shown at once, so a focus on the same opening starts from it.
    camera.shown.current = fitView(
      fit.bounds,
      camera.size.width,
      camera.size.height,
      camera.insets,
    );
    camera.setView(camera.shown.current);
    setDone(fit.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fits once per fit key; a resize or inset change must not refit the map
  }, [fit?.key]);
  return !fit || done === fit.key;
}

/**
 * Brings `focus.at` into the open map once per `focus.key` (ClubMapProps.focus), between its
 * `top` and the footer (`footerRoom`); after a fit (`hasFit`) or with `ifHidden`, only when it is
 * not in the open map already. Says whether the focus asked for is carried out (or found in view).
 */
function useFocusOnce(
  focus: ClubMapProps['focus'],
  hasFit: boolean,
  footerRoom: number,
  camera: Camera,
): boolean {
  const focused = useRef<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    const { shown, size, insets } = camera;
    if (!focus) {
      focused.current = null;
      setDone(null);
      return;
    }
    if (focus.top <= 0 || focused.current === focus.key || !shown.current) return;
    focused.current = focus.key;
    setDone(focus.key);
    const bottom = size.height - footerRoom;
    const [x, y] = viewProjection(shown.current, size.width, size.height).project(...focus.at);
    const open =
      x >= insets.left && x <= size.width - insets.right && y >= focus.top && y <= bottom;
    if ((hasFit || focus.ifHidden) && open) return;
    const centred = { ...shown.current, lon: focus.at[0], lat: focus.at[1] };
    camera.setView(panView(centred, 0, (focus.top + bottom) / 2 - size.height / 2));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pans once per focus key (or when the sheet's top moves); a resize must not pan again
  }, [focus?.key, focus?.top]);
  return !focus || done === focus.key;
}

/**
 * An editor's fit and focus (ClubMapProps.fit, .focus), each carried out once per key. Says
 * whether the view they ask for is drawn: it moves in an effect after the render that asked
 * (`data-settled`).
 */
export function useFitAndFocus(
  props: Pick<ClubMapProps, 'fit' | 'focus'>,
  footerRoom: number,
  camera: Camera,
): boolean {
  const fitDone = useFitOnce(props.fit, camera);
  const focusDone = useFocusOnce(props.focus, !!props.fit, footerRoom, camera);
  return fitDone && focusDone;
}
