import { sheetDetentHeights, snapDetent, type SheetDetent } from '@huntclub/design';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder } from 'react-native';

/** A press that moves less than this is not a drag. */
const DRAG_SLOP = 4;

/** What the sheet's drag depends on: its surface, the map's size, the peek and the detent. */
interface DetentDragInput {
  surface: 'app' | 'editor';
  mapHeight: number;
  measuredPeek: number;
  short: boolean;
  detent: SheetDetent;
  onDetent: (detent: SheetDetent) => void;
  reduceMotion: boolean;
}

/**
 * DetentSheet's detents and drag: the detents' heights, the sheet's offset down from full, and
 * the peek's pan handlers. A release snaps to the nearest detent, and a flick moves one detent its
 * way (snapDetent). Built on React Native's own PanResponder and Animated: no gesture library.
 */
export function useDetentDrag(sheet: DetentDragInput) {
  const { surface, mapHeight, measuredPeek, short, detent, onDetent, reduceMotion } = sheet;
  // A peek measured taller (two status lines, large text) is never cut (sheetDetentHeights).
  const heights = useMemo(
    () => sheetDetentHeights(mapHeight, surface, short, measuredPeek),
    [mapHeight, surface, measuredPeek, short],
  );
  const [translate] = useState(() => new Animated.Value(heights.full - heights[detent]));

  const settle = (to: SheetDetent, animate = true) => {
    const toValue = heights.full - heights[to];
    if (reduceMotion || !animate) translate.setValue(toValue);
    else
      Animated.spring(translate, {
        toValue,
        useNativeDriver: true,
        bounciness: 0,
        speed: 18,
      }).start();
  };
  // A new detent slides there; a new map size (or the first layout) just moves it.
  const shownDetent = useRef(detent);
  useEffect(() => {
    settle(detent, shownDetent.current !== detent);
    shownDetent.current = detent;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- settle is new each render; this moves only on a new detent, map size or motion setting
  }, [detent, heights, reduceMotion]);

  // Made again when the detent or the map's size changes (never during a drag).
  const pan = useMemo(
    () => detentPan({ heights, detent, translate, settle, onDetent }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- settle is new each render; the responder is made again only on a new detent or map size, never mid-drag
    [translate, heights, detent, onDetent, reduceMotion],
  );

  return { heights, translate, pan };
}

/** The peek's drag: it follows the finger between peek and full, and snaps on release. */
function detentPan({
  heights,
  detent,
  translate,
  settle,
  onDetent,
}: {
  heights: Record<SheetDetent, number>;
  detent: SheetDetent;
  translate: Animated.Value;
  settle: (to: SheetDetent) => void;
  onDetent: (detent: SheetDetent) => void;
}) {
  // A drag starts from the detent the sheet is at: its offset down from full.
  const from = heights.full - heights[detent];
  return PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > DRAG_SLOP,
    onPanResponderGrant: () => translate.stopAnimation(),
    onPanResponderMove: (_e, g) => {
      translate.setValue(Math.min(heights.full - heights.peek, Math.max(0, from + g.dy)));
    },
    onPanResponderRelease: (_e, g) => {
      const height = heights.full - (from + g.dy);
      // PanResponder's vy is px per ms, positive downward, as snapDetent takes it.
      const next = snapDetent(heights, detent, height, g.vy);
      if (next === detent) settle(detent);
      onDetent(next);
    },
    onPanResponderTerminate: () => settle(detent),
  });
}
