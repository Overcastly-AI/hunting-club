// The theme of the shell round a map page (the sidebar, the topbar, the inset's edge and corners
// and the phone's tab bar round My club's map), given by the map page showing.
import type { ThemeName } from '@huntclub/design';
import { createContext, useContext, useEffect } from 'react';

/**
 * Sets the map's surfaces' theme on the whole shell (design `surfaceTheme`: Red light's reds,
 * Night Scout's dark; the page's on the other styles), or null where no map page shows. The
 * shell provides it; outside a shell it does nothing.
 */
export const ShellMapSurface = createContext<(theme: ThemeName | null) => void>(() => undefined);

/**
 * While the calling map page shows, the shell round it takes its surfaces' theme, so no light
 * tab bar strip, corner, topbar or sidebar sits against a night map (UI Director's reviews of PR
 * 370 and PR 371, 2026-12-11); it goes back to the page's theme when the page goes.
 */
export function useShellMapSurface(theme: ThemeName) {
  const set = useContext(ShellMapSurface);
  useEffect(() => {
    set(theme);
    return () => set(null);
  }, [set, theme]);
}
