import { useLatest } from '@huntclub/shared/useLatest';
import { useEffect } from 'react';

/**
 * Esc anywhere on the page calls `onEscape` while `active` (an open popover, picker, menu or
 * search on the map). The listener is added only while active; it always calls the latest
 * `onEscape`, so a caller need not keep it stable.
 */
export function useEscapeKey(active: boolean, onEscape: () => void) {
  const latest = useLatest(onEscape);
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') latest.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active, latest]);
}
