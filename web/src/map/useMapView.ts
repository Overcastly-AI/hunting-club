import { type Bounds } from '@huntclub/shared';
import { useEffect, useRef, useState } from 'react';
import { type Size } from '../components/useElementSize';
import { fitOnce, type OwnFit } from './clubMapLayout';
import { DEFAULT_VIEW, viewProjection, type Insets, type View } from './plan';

interface ViewArgs {
  fitTo: Bounds | null;
  size: Size;
  insets: Insets;
  interactive: boolean;
  pin: boolean;
  selectedPropertyId: string | null | undefined;
}

/**
 * Where the map looks: the view the admin moved to; until then, the plan's own fit (`fitTo`, or
 * the lower 48 on an `interactive` map). While something is drawn by tapping (`pin`) the map
 * holds still where it was. `shown` is the view drawn now, for a fit or focus to start from.
 */
export function useMapView(args: ViewArgs) {
  const { fitTo, size, insets, pin } = args;
  const { width, height } = size;
  const [view, setView] = useState<View | null>(null);
  // The plan's own fit, kept while the map's size and what it draws stay the same: a sheet
  // rising over the map (or a panel growing) moves the chrome, never the map (fitOnce).
  const ownFit = useRef<OwnFit | null>(null);
  // Fit property asks for it again, into the open map as it is then.
  const [fitRound, setFitRound] = useState(0);
  // While something is drawn by tapping, the map holds still where it was (what it draws may
  // change, and a plate may resize, but it never refits).
  const shown = useRef<View | null>(null);
  const held = pin && !view ? shown.current : null;
  const projection = view
    ? viewProjection(view, width, height)
    : held
      ? viewProjection(held, width, height)
      : fitTo
        ? viewProjection(
            (ownFit.current = fitOnce(ownFit.current, fitTo, size, insets, fitRound)).view,
            width,
            height,
          )
        : args.interactive
          ? viewProjection(DEFAULT_VIEW, width, height)
          : null;
  shown.current = projection?.view ?? null;
  useEffect(() => {
    if (pin && !view && shown.current) setView(shown.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- holds the map still only when drawing by tapping starts, not on each later move
  }, [pin]);
  // A property picked (on the map or in a list beside it): the map fits it at once.
  useEffect(() => {
    if (args.selectedPropertyId) setView(null);
  }, [args.selectedPropertyId]);
  /** Fit property: the plan's own fit again, into the open map as it is now. */
  const refit = () => {
    setFitRound((n) => n + 1);
    setView(null);
  };
  return { view, setView, projection, shown, refit };
}
