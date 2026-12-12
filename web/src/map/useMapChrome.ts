import { mapChrome } from '@huntclub/design';
import { useEffect, useRef, useState } from 'react';
import { useEscapeKey } from './useEscapeKey';

/**
 * The Layers popover's open state: a tap on the map or Esc anywhere closes it, and so does
 * editing starting or a sheet covering the map.
 */
export function useLayersOpen(editing: boolean | undefined, covered: boolean | undefined) {
  const [open, setOpen] = useState(false);
  useEscapeKey(open, () => setOpen(false));
  useEffect(() => {
    if (editing || covered) setOpen(false);
  }, [editing, covered]);
  return [open, setOpen] as const;
}

/**
 * Auto-hide (docs/DESIGN.md "Map chrome" 5): moving the map fades the chrome (`moved`); it comes
 * back once the map has been still a moment, or at once on a tap or when focus reaches it
 * (`still`).
 */
export function useAutoHide() {
  const [moving, setMoving] = useState(false);
  const idle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const moved = () => {
    clearTimeout(idle.current);
    setMoving(true);
    idle.current = setTimeout(() => setMoving(false), mapChrome.autoHide.idleMs);
  };
  const still = () => {
    clearTimeout(idle.current);
    setMoving(false);
  };
  useEffect(() => () => clearTimeout(idle.current), []);
  return { moving, moved, still };
}
